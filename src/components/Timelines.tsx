import { useEffect, useRef, useState } from 'react';
import { AudioWaveform, ChevronLeft, ChevronRight, Layers, Pause, Play, X, ZoomIn, ZoomOut } from 'lucide-react'; // v181; v537: 时间轴可配置图标; v728: 节点前后切换箭头
import { store, useEditor, usePlaybackFrame } from '@/osu/store';
import { timingAt, sliderVelocityAt, snapAcrossRedLine, stableTimestamp, type TimingPoint, type Beatmap, type HitObject } from '@/osu/parser'; // v322: stableTimestamp (F27 跳转时间)
import { computeCombos, comboColor, invalidatePath, mergedWithPreview, objectEndAt } from '@/osu/renderer';
import { beatTicks, TICK_COLORS, type TickLevel } from '@/osu/beatTicks';
import { defaultNewPoint } from '@/osu/timingEdit';
import { selectionSpacingInfo, previewSpacingInfo } from '@/osu/spacing';
import { timelineMarkerHit, timelineBarHit, timelineNodeHit, timelineHeadHit, stackInfo, stackLayout } from '@/osu/timelineHit'; // v463: +timelineHeadHit (头尾重叠头优先)
import { parseEdgeSounds, resizeEdgeStrings } from '@/osu/edgeSounds'; // v213: 滑条节点音效
import {
  edgeScrollVelocity, edgeScrollRamp, marqueeObjectIds, marqueeGreenTimes, marqueeRedTimes, bandHit,
  GREEN_PILL_TOP, PILL_HEIGHT,
} from '@/osu/timelineSelect';
import { pendingSliderTimeline, spinnerPlacementEnd, sliderLengthSnapDivisor, nextBeatSnapDivisor } from '@/osu/sliderPath'; // v188: spinnerPlacementEnd 转盘幻影; v463: sliderLengthSnapDivisor (Alt 拖滑条尾 ×2 精度); v718: nextBeatSnapDivisor
import { beatLengthForSv, svAt, greenLineAt, svRestoreTargetAt, svForDurationRaw, svRedlineBoost, svBoostWindowAt, SV_MIN, SV_MAX } from '@/osu/timingSv'; // v407: Alt+拖尾改绿线 SV; v454: svRestoreTargetAt; v455: 红线扩程; v466: 1ms 窗口; v730: 已有窗口检测
import { editorPrefs } from '@/osu/editorPrefs'; // v455: svRedlineBoost 开关
import { getSkin } from '@/osu/skin';
import { displaySettings } from '@/osu/displaySettings'; // v132: 显示设置 (皮肤颜色)
import { drawWave, drawSpectro, type SpectroScroll } from '@/osu/waveformDraw';
import { zoomRect, zoomClientX, zoomClientY, fitCanvas, textZoomComp, uiZoom } from '@/osu/uiZoom'; // v217: 布局空间绘制/命中; v246: fitCanvas; v351: 药丸字号补偿
import { matchesHotkeyWheel } from '@/osu/hotkeys'; // v330: 锁定间距滚轮可改键
import { nextTimelineZoom } from '@/osu/timelineZoom'; // v712: 物件时间轴缩放 (上限 40 + 等比曲线)
import { stableMs } from '@/osu/stableTime'; // v718: stable 整数毫秒时间
import { migrateSliderHeadGreenLines } from '@/osu/alignAll'; // v718: 时间轴拖动滑条头时迁移旧绿线
import {
  bpmPillText, svPoints, svPillText, samplePill, pillLayout,
  PILL_RED, PILL_LIME, PILL_PINK, PILL_PINK_ALT, PILL_TEXT,
} from '@/osu/timelinePills';
import { UiControl, UiIcon, UiText } from '@/components/uiLayout/UiControl'; // v524: 时间轴控件布局覆盖
import { useT } from '@/i18n';
import { recordDiagnosticSample } from '@/osu/diagnostics'; // v658
import { anchorGroupAt, logicalAnchorAt, logicalAnchorGroups } from '@/osu/anchorIndex'; // v728: 逻辑锚点编号 (红锚点重复对算一个, 1 起)

// v390: fmt 删除 — 底栏时间显示改用 stableTimestamp (mm:ss:fff, lazer 布局)

/** v322 (F27): stable Jump to time 解析 — "mm:ss:ms" (分钟可省 = ss:ms; ms 分隔符 : 或 . 均可);
 *  v335: 支持纯毫秒数字 (stable 可打数字不用冒号, 如 "126666" -> 02:06:666); 非法返回 null */
function parseJumpTime(s: string): number | null {
  const plain = /^\s*(\d+)\s*$/.exec(s); // v335: 纯 ms
  if (plain) return parseInt(plain[1]);
  const m = /^\s*(?:(\d+):)?(\d{1,2})[:.](\d{1,3})\s*$/.exec(s);
  if (!m) return null;
  const min = m[1] ? parseInt(m[1]) : 0, sec = parseInt(m[2]), ms = parseInt(m[3]);
  if (sec >= 60 || ms >= 1000) return null;
  return min * 60000 + sec * 1000 + ms;
}

/** v455: timingPoints 排序 — 时刻升序, 同刻红线 (uninherited) 排在绿线前
 *  (svPointAt 顺序语义: 红重置→绿再生效, 同刻绿线才压得住; 也是 .osu 文件红先绿后的惯例) */
const sortTps = (tps: TimingPoint[]) =>
  tps.sort((a, b) => a.time - b.time || Number(b.uninherited) - Number(a.uninherited));

/** v407: Alt+拖滑条尾 (SV 模式) 单帧应用 — 增/改滑条头处绿线 SV 使持续时间 = targetEnd - o.time
 *  (长度/折返数不变)。全程在一次 beginDrag/commitDrag 快照内 = 一步 undo。
 *  v454 (用户要求): SV 恢复绿线不再插到当前滑条尾, 改插到后续滑条头 — 仅当存在后续滑条且
 *  (o.time, 后续滑条头] 内没有其他红/绿线 (都是硬 SV 边界, 红线也重置 SV 见 svPointAt v227) 时插入;
 *  后续滑条头处恰已有线同样不插; 无后续滑条则完全不插。
 *  v455/v466: editorPrefs.svRedlineBoost 开时, 反解 svReq 超界 (>10 / <0.1) 用红线扩程 — 绿线 sv = svReq/2^n,
 *  红线 beatLength = redOld/2^n (BPM×2^n; sv<0.1 时 ×2^n) (svRedlineBoost)。
 *  v466 (Mapping Tools SliderVelocityFixer 同款 1ms 窗口, 取代 v455 头处改红线 + 后续滑条头还原红线):
 *  变速红线插 T0-1, 还原红线插 T0 (拷贝拖拽前红线参数 tr.redOldTp; T0 已有红线则直接利用不另建),
 *  滑条与头绿线前移 1ms 落入 [T0-1, T0) 窗口 — 确保滑条吃到变速红线; BPM 在 T0 即还原,
 *  节拍网格锚回 T0 不泄漏 (故撤销 v455 的后续滑条头还原红线决策, timingSv 对应函数已删);
 *  两红线 effects|8 = 省略首小节线 (MT OmitFirstBarLine)。还原红线是 1ms 窗口收口的必要部分,
 *  不受 svTailRestore 门控 (那开关只管后续滑条头 svOld 绿线)。
 *  拖回原时长 (按未钳制 svReq 对 T0 基准判定) / 回到范围内时: 滑条退回 T0, 新建线摘除, 被改的已有线还原原值。
 *  已知限制: 滑条跨度内已有其他红/绿线时, 时长按头时刻 SV 口径计算 (与 osu 本体 duration 口径一致)。 */
function applySvTailDrag(bm: Beatmap, o: HitObject, tr: {
  svOld: number; redOld: number; redOldTp: TimingPoint; headGreen: TimingPoint | null; headCreated: boolean;
  restore: TimingPoint | null; lastEnd: number; moved: boolean;
  boostShifted: boolean; boostGreen: TimingPoint | null; boostGreenCreated: boolean; boostGreenOrig: number;
  boostRedOn: TimingPoint | null; boostRedOnCreated: boolean; redOnOrig: number; boostRedRestore: TimingPoint | null;
}, targetEnd: number): void {
  const tps = bm.timingPoints;
  // v455/v466: svReq 恒按拖拽前原始红节拍 tr.redOld + 原始头时刻 headOrig 反解 (不钳制) —
  //   扩程会改 o.time 附近 beatLength 并把滑条前移 1ms, 若再读 timingAt/o.time 会拿到自己改过的值, 反解失真
  const headOrig = o.time + (tr.boostShifted ? 1 : 0); // v466: boost 期间滑条已前移 1ms, T0 = 原始头
  const svReq = svForDurationRaw(o.length ?? 0, o.slides ?? 1, tr.redOld, bm.difficulty.sliderMultiplier, targetEnd - headOrig);
  if (svReq === null) return; // 尾拖到头之前等非法目标 — 跳过本帧
  tr.moved = true; tr.lastEnd = targetEnd;
  const restored = Math.abs(svReq - tr.svOld) < 1e-9; // v455: 拖回原时长按未钳制 svReq 判定 (旧 sameSv 钳制后判定在 svOld 超界时永不还原)
  // v455: 设置开 → 超界红线扩程 (BPM×2^n + sv/2^n); 关 = 钳制 [0.1, 10] (v407 行为)
  const boost = (!restored && editorPrefs.svRedlineBoost) ? svRedlineBoost(svReq) : null;
  // v466: 滑条前移/退回 1ms (MT: 滑条须落在变速红线窗口 [T0-1, T0) 内才吃得到变速)
  if (boost && !tr.boostShifted) { o.time -= 1; tr.boostShifted = true; }
  else if (!boost && tr.boostShifted) { o.time += 1; tr.boostShifted = false; }
  // v466: 绿线 sv 按本帧实际头时刻反解 (尾落点精确落在吸附目标); 超界时 /redScale 后钳回边界 (仅边界附近 ≤1ms 误差)
  const svReqA = svForDurationRaw(o.length ?? 0, o.slides ?? 1, tr.redOld, bm.difficulty.sliderMultiplier, targetEnd - o.time) ?? svReq;
  const svNew = Math.min(SV_MAX, Math.max(SV_MIN, boost ? svReqA / boost.redScale : svReqA));
  if (boost) {
    // v466: 扩程期绿线 — 本次新建的头绿线 (在 T0) 摘除, 由跟滑条的 boostGreen (T0-1) 接替;
    //   T0 已有绿线不搬 (用户线): 还原 svOld 留在 T0 (T0 还原红线重置 SV 后由它恢复后续 SV)
    if (tr.headGreen && tr.headCreated) {
      const i = tps.indexOf(tr.headGreen); if (i >= 0) tps.splice(i, 1);
      tr.headGreen = null; tr.headCreated = false;
    }
    if (tr.headGreen) tr.headGreen.beatLength = beatLengthForSv(tr.svOld);
    if (!tr.boostGreen) {
      const exist = greenLineAt(tps, o.time);
      if (exist) { tr.boostGreen = exist; tr.boostGreenCreated = false; tr.boostGreenOrig = exist.beatLength; }
      else {
        const cur = timingAt(tps, o.time);
        const src = cur.green ?? cur.red;
        const g: TimingPoint = { time: o.time, beatLength: -100, meter: src.meter, sampleSet: src.sampleSet, sampleIndex: src.sampleIndex, volume: src.volume, uninherited: false, effects: 0 };
        tps.push(g); sortTps(tps);
        tr.boostGreen = g; tr.boostGreenCreated = true;
      }
    }
    tr.boostGreen.beatLength = beatLengthForSv(svNew);
  } else {
    // v466: 扩程收尾 — boostGreen 摘除 (本次新建) / 还原原值 (已有线)
    if (tr.boostGreen) {
      if (tr.boostGreenCreated) { const i = tps.indexOf(tr.boostGreen); if (i >= 0) tps.splice(i, 1); }
      else tr.boostGreen.beatLength = tr.boostGreenOrig;
      tr.boostGreen = null;
    }
    // 头绿线: 已有则改, 否则插入 (meter/sampleSet/sampleIndex/volume 继承该时刻现有点, effects=0)
    if (!tr.headGreen) {
      const exist = greenLineAt(tps, o.time);
      if (exist) tr.headGreen = exist;
      else {
        const cur = timingAt(tps, o.time);
        const src = cur.green ?? cur.red;
        const g: TimingPoint = { time: o.time, beatLength: -100, meter: src.meter, sampleSet: src.sampleSet, sampleIndex: src.sampleIndex, volume: src.volume, uninherited: false, effects: 0 };
        tps.push(g); sortTps(tps);
        tr.headGreen = g; tr.headCreated = true;
      }
    }
    if (restored && tr.headCreated) {
      // 拖回原时长且头绿线是本次新建的 — 摘除, 不留多余绿线
      const i = tps.indexOf(tr.headGreen); if (i >= 0) tps.splice(i, 1);
      tr.headGreen = null; tr.headCreated = false;
    } else {
      tr.headGreen.beatLength = beatLengthForSv(restored ? tr.svOld : svNew); // 已存在的绿线拖回原时长 = 还原其原值
    }
  }
  // 恢复线/扩程还原红线: 先摘上一帧的 (遮挡查询之前 — 这些线本身会被误判为遮挡), 需要时重插。
  //   v454 绿线 (决策 svRestoreTargetAt, 遮挡含红绿); v466 还原红线 (T0, 逐帧重建见下)
  //   v457: editorPrefs.svTailRestore 关 = 不插后续滑条头还原绿线 (SV 改动自然泄漏, 用户自行打理)
  if (tr.restore) { const i = tps.indexOf(tr.restore); if (i >= 0) tps.splice(i, 1); tr.restore = null; }
  if (tr.boostRedRestore) { const i = tps.indexOf(tr.boostRedRestore); if (i >= 0) tps.splice(i, 1); tr.boostRedRestore = null; }
  const restoreAt = svRestoreTargetAt(tps, bm.hitObjects, o.time);
  // v466: 扩程红线对 (MT SliderVelocityFixer) — 变速红线 T0-1 (= 本帧 o.time; 已有红线则改不新建),
  //   还原红线 T0 (= headOrig; 拷贝 redOldTp, effects|8 省略首小节线; T0 已有红线则直接利用)
  if (boost) {
    if (!tr.boostRedOn) {
      const exist = tps.find(p => p.uninherited && p.time === o.time);
      if (exist) { tr.boostRedOn = exist; tr.boostRedOnCreated = false; tr.redOnOrig = exist.beatLength; }
      else {
        const rp = tr.redOldTp;
        const r: TimingPoint = { time: o.time, beatLength: rp.beatLength, meter: rp.meter, sampleSet: rp.sampleSet, sampleIndex: rp.sampleIndex, volume: rp.volume, uninherited: true, effects: rp.effects | 8 };
        tps.push(r); sortTps(tps);
        tr.boostRedOn = r; tr.boostRedOnCreated = true;
      }
    }
    tr.boostRedOn.beatLength = tr.redOld / boost.redScale;
    if (!tps.some(p => p.uninherited && p.time === headOrig)) {
      const rp = tr.redOldTp;
      const r: TimingPoint = { time: headOrig, beatLength: rp.beatLength, meter: rp.meter, sampleSet: rp.sampleSet, sampleIndex: rp.sampleIndex, volume: rp.volume, uninherited: true, effects: rp.effects | 8 };
      tps.push(r); sortTps(tps);
      tr.boostRedRestore = r;
    }
  } else if (tr.boostRedOn) {
    if (tr.boostRedOnCreated) { const i = tps.indexOf(tr.boostRedOn); if (i >= 0) tps.splice(i, 1); }
    else tr.boostRedOn.beatLength = tr.redOnOrig;
    tr.boostRedOn = null;
  }
  // v454/v457: 后续滑条头 svOld 还原绿线 (开关门控)
  if (!restored && editorPrefs.svTailRestore) {
    if (restoreAt !== null) {
      const cur = timingAt(tps, restoreAt);
      const src = cur.green ?? cur.red;
      const g: TimingPoint = { time: restoreAt, beatLength: beatLengthForSv(tr.svOld), meter: src.meter, sampleSet: src.sampleSet, sampleIndex: src.sampleIndex, volume: src.volume, uninherited: false, effects: 0 };
      tps.push(g); sortTps(tps);
      tr.restore = g;
    }
  }
  store.emit(); // 时长派生链 (sliderDurationMemo) 与 SV 药丸随 emit 重建
}

/** v335: 解析粘贴进跳转框的物件文本 — lazer 格式 (纯 .osu 物件行, 每行 "x,y,time,flags,...") 与
 *  stable/旧版格式 ("mm:ss:ms (物件行)") 均支持; 括号内非物件行 (如 stable 组合号) 只取时间戳 (x/y = NaN)。
 *  返回 null = 不是物件文本 (走普通时间跳转)。 */
function parseClipboardObjects(text: string): { time: number; x: number; y: number }[] | null {
  const out: { time: number; x: number; y: number }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^\d+:\d{1,2}[:.]\d{1,3}\s*\((.*)\)$/.exec(line); // stable 前缀 "mm:ss:ms (...)"
    const body = (m ? m[1] : line).trim();
    const f = body.split(',');
    if (f.length >= 4 && f.slice(0, 4).every(v => /^-?\d+(\.\d+)?$/.test(v.trim()))) {
      out.push({ x: parseFloat(f[0]), y: parseFloat(f[1]), time: parseFloat(f[2]) }); // x,y,time,flags,...
    } else if (m) {
      const t = parseJumpTime(line.slice(0, line.indexOf('(')));
      if (t !== null) out.push({ x: NaN, y: NaN, time: t }); // 仅时间戳可跳转, 无坐标不参与选中
      else return null;
    } else return null; // 无法识别的行 → 整体按非物件文本处理
  }
  return out.length ? out : null;
}

// v245: 药丸文本测宽缓存 — measureText 每帧每药丸一次是 CDP 实测热点; 同 font+text 宽度恒定
const textWidthCache = new Map<string, number>();
function measureCached(g: CanvasRenderingContext2D, text: string): number {
  const key = g.font + '|' + text;
  let w = textWidthCache.get(key);
  if (w === undefined) {
    if (textWidthCache.size > 4096) textWidthCache.clear(); // 兜底防膨胀 (药丸文本种类很少)
    w = g.measureText(text).width;
    textWidthCache.set(key, w);
  }
  return w;
}

// 上方时间轴 (stable 风格): 物件大圆行 (combo 染色/数字/滑条连体) + 节拍 tick 行
// (小节长白线 / 1/1 白 / 1/2 红 / 1/3 紫 / 1/4 蓝 / 1/6+ 黄) + 红绿 timing 线旗标
const OBJ_H = 60; // 物件行高 (css px)
const RAD = 24;   // 物件圆半径 (stable 大圆)

const hexRgb = (c: string): [number, number, number] => {
  const m = c.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/); // 解析器存的是 rgb(r,g,b) 串
  if (m) return [+m[1], +m[2], +m[3]];
  const n = parseInt(c.slice(1), 16); // '#rrggbb'
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** combo 色与深底 (#2e2e38) 混合: 圆/尾端填充 — 比行背景略亮, 白环白数字对比清晰 */
const mixDark = (hex: string, k = 0.55) => {
  const [r, g, b] = hexRgb(hex);
  const m = (c: number, d: number) => Math.round(c * k + d * (1 - k));
  return `rgb(${m(r, 0x2e)},${m(g, 0x2e)},${m(b, 0x38)})`;
};
// v327: 转盘在时间轴固定灰 (spinner 不参与 combo 染色)
const SPINNER_GRAY = '#8f8f8f';
// v246: 时间轴数字文本位图缓存 — fillText 每帧每物件一次 (密集谱面 6s 窗口 600+ 物件) 是 CDP 实测热点
//   (软件光栅下字形每帧重新光栅化); 同 font+text 渲染结果恒定, 预渲染成离屏位图后 drawImage 居中。
//   内容仅 1~16 combo 序号 × 有限字号, 缓存天然有界; 超 512 项清空防内存膨胀。
//   (位图上下 pad 对称 → 墨迹垂直居中于位图, drawImage 中心对齐即等价原 middle 基线, 误差 ≤1px)
const textSpriteCache = new Map<string, HTMLCanvasElement>();
function fillTextCached(g: CanvasRenderingContext2D, text: string, x: number, y: number) {
  const key = g.font + '|' + g.fillStyle + '|' + text;
  let c = textSpriteCache.get(key);
  if (!c) {
    if (textSpriteCache.size > 512) textSpriteCache.clear();
    const m = g.measureText(text);
    const asc = m.actualBoundingBoxAscent || 10, desc = m.actualBoundingBoxDescent || 2, pad = 2;
    c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(m.width) + pad * 2);
    c.height = Math.max(1, Math.ceil(asc + desc) + pad * 2);
    const cg = c.getContext('2d')!;
    cg.font = g.font; cg.fillStyle = g.fillStyle as string;
    cg.fillText(text, pad, pad + asc);
    textSpriteCache.set(key, c);
  }
  g.drawImage(c, x - c.width / 2, y - c.height / 2);
}

// v351: 时间轴药丸字号 — 与 CSS 文本同规则的缩放补偿 (index.css v225/v339):
//   布局字号 = max(base × textZoomComp, 12/uiZoom) → 视觉 max(base×textZoom, 12px), 缩放后不低于 12px
//   (用户反馈: 分辨率缩小后样本药丸 $xx / SV 药丸 0.00x 文字超小; 绘制与命中测试必须用同一字号)
const pillFont = (base: number) => `bold ${Math.max(base * textZoomComp(), 12 / uiZoom())}px sans-serif`;

// v358: 上方时间轴缩放 (lazer ZoomableScrollContainer.AdjustZoomRelatively 同款滚轮键位)
// v712: 用户反馈最大 8x 不够 → 上限 40x (可见 150ms); 缩放曲线改为等比 (每刻度同一比例),
//   视觉倍率变化均匀; units 正 = 放大, 支持触控板小数值连续缩放。
function adjustTimelineZoom(units: number) {
  const bm = store.beatmap;
  if (!bm) return;
  const z = bm.editor.timelineZoom || 1;
  store.setEditorField('timelineZoom', nextTimelineZoom(z, units)); // v345: 入 undo (滚轮连写自动合并)
}

/** combo 色半透明: 滑条连体条填充 */
const alphaOf = (hex: string, a: number) => {  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

// v83: 时间轴物件绘制 (真实物件与放置预览幻影共用): 连体条 + 尾圆 + 折返点 + 头圆 (+combo 数字)
// v465: part 两段式 — 'body' 只画连体条/尾圆/折返点 (+尾侧节点装饰), 'head' 只画头圆/note (+数字/头侧色点);
//   物件行先全部 body 再全部 head, 滑条尾不再完全遮住 note (用户反馈; stable 层级 = 圆压条);
//   缺省 'all' = 旧行为 (放置幻影等单件绘制不变)
interface TimelineObjectStyle {
  fill: string | null;                 // 头/尾圆填充 (null = 不填充, 幻影)
  barFill: string | null;              // 连体条填充 (null = 不画条)
  barStroke: string; barWidth: number; // 连体条描边 (尾圆描边沿用条样式, 与原实现一致)
  headStroke: string; headWidth: number;
  dashed?: boolean;                    // 幻影虚线
  slides?: number;                     // >1 画折返点
  number?: string;                     // 头圆数字 (省略 = 不画)
  dur: boolean;                        // 是否画连体条/尾圆/折返点
  edgeSel?: (k: number) => boolean;    // v213: 节点选中 (k=1..slides 折返点/尾圆加黄环; 头沿用整条选中态)
  edgeSounds?: number[];               // v213: 各节点音效位 (k=0..slides; 节点圆内侧顶部画色点)
  part?: 'all' | 'body' | 'head';      // v465: 两段式 (缺省 all)
}
// v213: hitsound 位 → 色点 (Whistle 绿 / Finish 红 / Clap 蓝, stable 时间轴配色)
const HS_DOTS: [number, string][] = [[2, '#4ddb64'], [4, '#ff5544'], [8, '#55aaff']];
function drawTimelineObject(g: CanvasRenderingContext2D, sx: number, ex: number, cy: number, rad: number, st: TimelineObjectStyle) {
  const part = st.part ?? 'all'; // v465
  if (st.dashed) g.setLineDash([6, 4]);
  if (part !== 'head' && st.dur) {
    // 连体条: 矩形 (两端被头/尾圆覆盖, 圆角胶囊会在尾圆接缝处缺角)
    if (st.barFill) { g.fillStyle = st.barFill; g.fillRect(sx, cy - rad, ex - sx, rad * 2); }
    g.strokeStyle = st.barStroke; g.lineWidth = st.barWidth;
    g.strokeRect(sx, cy - rad, ex - sx, rad * 2);
    // 尾端圆: 与头圆同款 (填充 + 环), 无数字; 描边沿用条的样式
    if (st.fill) { g.fillStyle = st.fill; g.beginPath(); g.arc(ex, cy, rad, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.arc(ex, cy, rad, 0, Math.PI * 2); g.stroke();
    const n = st.slides ?? 1;
    if (st.edgeSel?.(n)) { // v213: 尾节点选中黄环
      g.strokeStyle = '#ffcc22'; g.lineWidth = 3;
      g.beginPath(); g.arc(ex, cy, rad + 2, 0, Math.PI * 2); g.stroke();
    }
    // 折返点: v142 起与滑条尾同款圆圈 (填充 + 环, 描边沿用条样式), 皮肤 reversearrow 画在圆圈上指示方向:
    // 奇数节点在尾端 -> 朝左 (转 π), 偶数节点在头端 -> 朝右 (贴图原向), 与游玩区折返箭头同图同语义
    if (n > 1) {
      const img = getSkin().reversearrow;
      const size = rad * 2; // v205: 箭头与 note 圆等大 (游玩区 reversearrow 盒子 = 2r; 原 1.3rad 偏小)
      for (let s = 1; s < n; s++) {
        const tx = sx + (ex - sx) * s / n;
        if (st.fill) { g.fillStyle = st.fill; g.beginPath(); g.arc(tx, cy, rad, 0, Math.PI * 2); g.fill(); }
        g.beginPath(); g.arc(tx, cy, rad, 0, Math.PI * 2); g.stroke();
        if (st.edgeSel?.(s)) { // v213: 折返节点选中黄环
          g.strokeStyle = '#ffcc22'; g.lineWidth = 3;
          g.beginPath(); g.arc(tx, cy, rad + 2, 0, Math.PI * 2); g.stroke();
        }
        g.save();
        g.translate(tx, cy);
        g.rotate(s % 2 === 1 ? Math.PI : 0);
        g.drawImage(img, -size / 2, -size / 2, size, size);
        g.restore();
      }
    }
  }
  // 头圆 (v465: head 段 — 全部身体之后画, 压尾圆)
  if (part !== 'body') {
    if (st.fill) { g.fillStyle = st.fill; g.beginPath(); g.arc(sx, cy, rad, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = st.headStroke; g.lineWidth = st.headWidth;
    g.beginPath(); g.arc(sx, cy, rad, 0, Math.PI * 2); g.stroke();
    if (st.dashed) g.setLineDash([]);
    if (st.number) {
      g.save();
      g.font = `bold ${rad * 0.85}px sans-serif`;
      g.fillStyle = '#ffffff';
      fillTextCached(g, st.number, sx, cy + 1); // v246: 位图缓存 (原 fillText + textAlign/Baseline 切换)
      g.restore();
    }
  } else if (st.dashed) g.setLineDash([]);
  // v213: 节点音效色点 (圆内侧顶部一排, 避开下方 sample 药丸; 位为 0 不画)
  // v465: k=0 色点跟头圆 (head 段), k>=1 跟尾/折返圆 (body 段)
  if (st.edgeSounds) {
    const n = st.dur ? (st.slides ?? 1) : 0;
    for (let k = 0; k < st.edgeSounds.length; k++) {
      const bits = st.edgeSounds[k];
      if (!bits) continue;
      if (part === 'body' && k === 0) continue;
      if (part === 'head' && k > 0) continue;
      const nx = k === 0 ? sx : k >= n ? ex : sx + (ex - sx) * k / n;
      const on = HS_DOTS.filter(([b]) => bits & b);
      on.forEach(([, col], di) => {
        g.fillStyle = col;
        g.beginPath();
        g.arc(nx + (di - (on.length - 1) / 2) * 7, cy - rad + 4, 2.5, 0, Math.PI * 2);
        g.fill();
      });
    }
  }
}

export function TopTimeline({ timingMode = false }: { timingMode?: boolean } = {}) {
  const t = useT();
  useEditor();
  const ref = useRef<HTMLCanvasElement>(null);
  void useEditor; // 订阅重渲染
  // v32: 时间轴物件拖拽 (改时间, 吸附节拍); anchor 吸附到 tick, 其余选中物件跟随同 delta
  const markerDragRef = useRef<{
    anchorId: number; startX: number; moved: boolean;
    ids: number[]; orig: Map<number, { time: number; endTime?: number }>;
    // v491: 边缘自动滚动 (stable/lazer handleScrollViaDrag, 与 v102 框选同参数) —
    //   x1 = 最近指针 (布局空间 clientX); scrollMs = 滚动累积的时间轴平移 (win 与 currentTime 无关,
    //   必须计入拖拽 delta, 物件才能越出原视窗); scrollAccum = ramp 计时; lastDelta = 帧循环去抖
    x1: number; scrollMs: number; scrollAccum: number; lastDelta: number;
  } | null>(null);
  // v35: 拖滑条尾端改折返次数 (stable/lazer: 时间轴拉长按整 repeat 伸缩, 单次时长不变)
  // v407: Alt+拖尾 = SV 模式 — 增/改绿线 SV 调滑条持续时间, 长度/折返数不变 (timingSv.ts);
  //   svOld = 按下时滑条头处生效的旧 SV; headGreen = 头处绿线 (headCreated 标记是否本次新建);
  //   restore = 恢复 svOld 的绿线 (v454: 改插后续滑条头, 不再插当前滑条尾); lastEnd = 上一帧目标尾时间 (去抖);
  //   v455: redOld = 按下时头处红节拍 (扩程反解基准);
  //   v466 (MT 1ms 窗口): redOldTp = 按下时头处红线完整参数 (扩程/还原红线的拷贝源);
  //   boostShifted = 滑条已前移 1ms; boostGreen = 跟滑条到 T0-1 的绿线 (boostGreenCreated/Orig 同绿线惯例);
  //   boostRedOn = T0-1 变速红线 (boostRedOnCreated/redOnOrig 同上); boostRedRestore = T0 还原红线 (恒本次新建)
  const tailResizeRef = useRef<{
    objId: number; dur: number; moved: boolean;
    mode: 'slides' | 'sv'; svOld: number; redOld: number; redOldTp: TimingPoint;
    headGreen: TimingPoint | null; headCreated: boolean; restore: TimingPoint | null; lastEnd: number;
    boostShifted: boolean; boostGreen: TimingPoint | null; boostGreenCreated: boolean; boostGreenOrig: number;
    boostRedOn: TimingPoint | null; boostRedOnCreated: boolean; redOnOrig: number; boostRedRestore: TimingPoint | null;
  } | null>(null);
  // v320: F22 — 拖转盘右缘改 endTime (stable 同款; 吸附节拍, 最短 1 tick 与放置同源)
  const spinnerResizeRef = useRef<{ objId: number; moved: boolean } | null>(null);
  // v45: 物件行框选 (css px 坐标; base = 按下时已有选区, Shift 追加)
  // v102: 锚定时间 (lazer TimelineDragBox: 锚边钉在 tAnchor 上, 滚动不丢); 全高度可起手;
  //       scrollAccum = 边缘滚动 ramp 累计 (lazer handleScrollViaDrag); selKey = 选区变更去抖
  const marqueeRef = useRef<{
    tAnchor: number; px0: number; y0: number; x1: number; y1: number;
    base: number[]; baseGreens: number[]; baseReds: number[]; moved: boolean; scrollAccum: number; selKey: string;
  } | null>(null);
  // v102: 绿线药丸拖拽 (按住改时间, 吸附节拍; 未移动单击 = 选中; 双击仍开编辑窗)
  const greenDragRef = useRef<{ tp: TimingPoint; startX: number; origTime: number; lastKey: number; moved: boolean } | null>(null);
  // v127: 频谱滚动缓存 (波形/频谱画在时间轴背景/上层, 面板废弃后缓存移入本组件)
  const spectroScrollRef = useRef<SpectroScroll | null>(null);
  // v138: 上层模式离屏画布 (drawWave/drawSpectro 的 clearRect 只清离屏, 下层时间轴内容不被抹掉)
  const waveTopScratchRef = useRef<HTMLCanvasElement | null>(null);

  const snapMs = (t: number, divisor?: number) => {
    const bm = store.beatmap!;
    const { red } = timingAt(bm.timingPoints, t);
    const div = red.beatLength / (divisor ?? store.beatSnap); // v463: 可选细分覆盖 (Alt 拖滑条尾走滑条长度口径 ×2)
    const snapped = red.time + Math.round((t - red.time) / div) * div;
    // v718: stable 旧格式落点 = 整数毫秒向下取整 (4816.692 → 4816), 与 stable 重拖一致
    return stableMs(snapAcrossRedLine(bm.timingPoints, t, snapped)); // v285: lazer 跨红线就近规则
  };

  /** v491: 物件拖拽应用 (onMouseMove / window 兜底 / 帧循环边缘滚动三处共用) —
   *  delta = 指针位移×win/width + scrollMs (边缘滚动累计); anchor 吸附节拍, 其余选中物件同 delta 跟随 (v32) */
  const applyMarkerDrag = () => {
    const md = markerDragRef.current;
    const bm = store.beatmap;
    if (!md || !bm || !ref.current) return;
    const r = zoomRect(ref.current); // v217: 布局空间
    const win = 6000 / (bm.editor.timelineZoom || 1);
    const dMs = ((md.x1 - md.startX) / r.width) * win + md.scrollMs;
    const anchorOrig = md.orig.get(md.anchorId);
    if (!anchorOrig) return;
    const delta = snapMs(anchorOrig.time + dMs) - anchorOrig.time;
    if (delta === md.lastDelta) return; // 帧循环重入去抖 (吸附后未变不重复 emit)
    md.lastDelta = delta;
    const movedSliders: { oldTime: number; newTime: number }[] = []; // v718
    for (const [oid, o0] of md.orig) {
      const o = bm.hitObjects.find(x => x.id === oid);
      if (!o) continue;
      const nt = stableMs(o0.time + delta);
      if (o.type === 'slider' && o.time !== nt) movedSliders.push({ oldTime: o.time, newTime: nt });
      o.time = nt;
      if (o0.endTime !== undefined && o.endTime !== undefined) o.endTime = stableMs(o0.endTime + delta);
    }
    // v718: 滑条头移到红锚点后旧绿线跟着头走, 并在同刻红线之后生效, 避免 SV 丢失导致长度变短
    if (movedSliders.length) migrateSliderHeadGreenLines(bm, movedSliders);
    bm.hitObjects.sort((a, b) => a.time - b.time);
    store.emit();
  };

  /** v491: 物件拖拽指针移动 (canvas onMouseMove 与 window 兜底共用 — 拖出边界后继续跟踪, 同 v102 越界语义) */
  const handleMarkerMove = (lx: number) => {
    const md = markerDragRef.current;
    if (!md || !store.beatmap) return;
    md.x1 = lx;
    if (!md.moved && Math.abs(lx - md.startX) <= 4) return;
    md.moved = true;
    applyMarkerDrag();
  };

  const finishMarkerDrag = () => {
    // v102: 绿线药丸拖拽收尾 (moved = 改时间一次 undo; 未移动 = 单击选中, 弹出 beginDrag 空快照)
    const gd = greenDragRef.current;
    if (gd) {
      greenDragRef.current = null;
      store.canvasDragging = false;
      if (gd.moved) { store.commitDrag(); return; }
      store.cancelDragNoop(); // v345
      return;
    }
    // v79: 单击 (未拖出矩形) = 仅清空选区; 点击时间轴一律不改变当前时间 (用户反馈: 点击不该 seek)
    const mq = marqueeRef.current;
    if (mq) {
      marqueeRef.current = null;
      store.canvasDragging = false;
      if (!mq.moved) {
        // v80: 单击落空兜底 — 点在连体条中段 = 选中该滑条/转盘 (Shift 追加);
        // 拖动仍走框选 (barHit 只在未拖动单击时查, v50 语义保持)
        const bm = store.beatmap;
        const r = ref.current ? zoomRect(ref.current) : null; // v217: 布局空间
        if (bm && r && mq.y0 <= OBJ_H) {
          const win = 6000 / (bm.editor.timelineZoom || 1);
          const barId = timelineBarHit(bm.hitObjects, objEnd, store.currentTime - win / 2, win, r.width, mq.px0, mq.y0, stackGeomOf(stackInfo(bm.hitObjects))); // v162: 堆叠几何
          if (barId !== null) { store.select([...mq.base, barId]); return; }
        }
        if (!mq.base.length && !mq.baseGreens.length && !mq.baseReds.length) store.clearSelection();
      }
      return;
    }
    // v35: 拖尾改折返收尾 (v79: 未拖动 = 单击尾端只弹出空快照, 不再 seek 到尾时间)
    // v320: F22 — 转盘右缘拖拽收尾 (同 tailResize 模式: moved = 一次 undo, 未移动弹空快照)
    const srz = spinnerResizeRef.current;
    if (srz) {
      spinnerResizeRef.current = null;
      store.canvasDragging = false;
      if (srz.moved) { store.commitDrag(); return; }
      store.cancelDragNoop(); // v345
      return;
    }
    const tr = tailResizeRef.current;
    if (tr) {
      tailResizeRef.current = null;
      store.canvasDragging = false;
      if (tr.moved) { store.commitDrag(); return; }
      store.cancelDragNoop(); // v345
      // v213: 单击尾端 (未拖动) = 选中尾节点 (stable: 时间轴点尾圆单独加音效)
      const to = store.beatmap?.hitObjects.find(x => x.id === tr.objId);
      if (to?.type === 'slider') store.selectEdges(tr.objId, [to.slides ?? 1]);
      return;
    }
    const md = markerDragRef.current;
    if (!md) return;
    markerDragRef.current = null;
    store.canvasDragging = false;
    if (md.moved) { store.commitDrag(); return; }
    store.cancelDragNoop(); // v345: 未拖动 = 点击: 弹出 beginDrag 空快照 (v79: 不再 seek 到物件时间)
  };

  /** v102: 框选/绿线拖拽共享移动逻辑 (canvas onMouseMove 与 window 兜底共用 — 拖出边界后继续跟踪, lazer ReceivePositionalInputAt 越界语义) */
  const handleDragMove = (cx: number, cy: number) => {
    const r = ref.current ? zoomRect(ref.current) : null; // v217: 布局空间
    if (!r) return;
    const mq = marqueeRef.current;
    if (mq) {
      mq.x1 = cx - r.left; mq.y1 = cy - r.top;
      if (Math.hypot(mq.x1 - mq.px0, mq.y1 - mq.y0) > 3) mq.moved = true;
    }
    const gd = greenDragRef.current;
    const bm = store.beatmap;
    if (gd && bm) {
      if (!gd.moved && Math.abs(cx - gd.startX) <= 4) return;
      gd.moved = true;
      const win = 6000 / (bm.editor.timelineZoom || 1);
      const nt = Math.round(snapMs(gd.origTime + ((cx - gd.startX) / r.width) * win));
      if (nt !== gd.tp.time) {
        gd.tp.time = nt;
        bm.timingPoints.sort((a, b) => a.time - b.time);
        if (store.selectedGreenLines.has(gd.lastKey)) {
          store.selectedGreenLines.delete(gd.lastKey);
          store.selectedGreenLines.add(nt);
        }
        gd.lastKey = nt;
        store.emit();
      }
    }
  };

  // 拖出时间轴 canvas 松开/移动时 React 事件不触发, window 兜底
  useEffect(() => {
    const up = () => finishMarkerDrag();
    const move = (e: MouseEvent) => {
      if (marqueeRef.current || greenDragRef.current) handleDragMove(zoomClientX(e.clientX), zoomClientY(e.clientY));
      if (markerDragRef.current) handleMarkerMove(zoomClientX(e.clientX)); // v491: 拖出 canvas 边界后继续跟踪 (边缘滚动需要)
    };
    window.addEventListener('mouseup', up);
    window.addEventListener('mousemove', move);
    return () => { window.removeEventListener('mouseup', up); window.removeEventListener('mousemove', move); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const objEnd = (o: { type: string; time: number; endTime?: number; length?: number; slides?: number }): number => {
    const bm = store.beatmap!;
    // v69: 滑条时长按"合并转换预览后的 timing"推导 — 批量复制勾选复制绿线时, 预览条长 = 应用后效果 (WYSIWYG)
    const prevTp = store.conversionPreview?.timingPoints;
    const tps = prevTp?.length
      ? [...bm.timingPoints, ...prevTp].sort((a, b) => a.time - b.time)
      : bm.timingPoints;
    return objectEndAt(tps, bm.difficulty.sliderMultiplier, o);
  };

  /** v518: 所有物件都返回实际显示几何 (含非堆叠) — 命中必须同时满足 x/y, 不再整行竖条误选 */
  const stackGeomOf = (stacks: Map<number, { level: number; count: number }>) => (o: { id: number }) => {
    const si = stacks.get(o.id);
    if (!si) return undefined;
    const lay = stackLayout(si.count, OBJ_H, RAD);
    return { y: lay.yOf(si.level), rad: lay.rad };
  };

  /** v127: 波形/频谱层 (背景/上层共用) — 绘制函数内部 setTransform(identity) 按设备像素作画, 完后复位 css px 坐标系;
   *  v138: 上层模式 (onTop=true) 先画到离屏再整体贴回 — drawWave/drawSpectro 内部 clearRect 只清离屏,
   *        不会抹掉下层已画好的时间轴内容 (物件/红绿线经暗化层透出, 波形半透明底 = 旧独立窗口观感);
   *        背景模式下方无内容, 直接画 (clearRect 无害) */
  const drawWaveLayer = (g: CanvasRenderingContext2D, r: { width: number; height: number }, dpr: number, t0: number, win: number, onTop = false) => {
    const buf = store.getAudioBuffer();
    if (!buf) return;
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (!onTop) {
      if (store.waveMode === 'wave') drawWave(g, buf, t0, win, W, H, dpr);
      else drawSpectro(g, buf, t0, win, W, H, spectroScrollRef);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      return;
    }
    if (!waveTopScratchRef.current) waveTopScratchRef.current = document.createElement('canvas');
    const scratch = waveTopScratchRef.current;
    if (scratch.width !== W || scratch.height !== H) { scratch.width = W; scratch.height = H; }
    const sg = scratch.getContext('2d')!;
    if (store.waveMode === 'wave') drawWave(sg, buf, t0, win, W, H, dpr);
    else drawSpectro(sg, buf, t0, win, W, H, spectroScrollRef);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(scratch, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  /** v137: 暗化层 (背景/上层两种模式共用同一层半透明暗色):
   *  波形在下层 -> 暗化波形 (物件/红绿线等内容保持正常亮度);
   *  波形在上层 -> 暗化时间轴内容 (波形全亮盖在最上层) */
  // v284: 半透明为唯一行为 (开关移除) — 减淡 (原 0.5 与波形底叠加后透过率仅 22%, 观感纯黑); v272: 0.2→0.1
  const drawDimOverlay = (g: CanvasRenderingContext2D, r: { width: number; height: number }) => {
    g.fillStyle = 'rgba(8,8,12,0.1)'; // v272: 0.2→0.1; v284: 固定
    g.fillRect(0, 0, r.width, r.height);
  };

  useEffect(() => {
    const c = ref.current; if (!c) return;
    let raf = 0;
    // v245: 帧级 memo — combo/堆叠/SV 药丸只随谱面数据 (dataVersion) 变, 播放逐帧不再重算 (CDP 实测热点)
    let memoCombos: { ver: number; bm: Beatmap; map: ReturnType<typeof computeCombos> } | null = null;
    let memoStacks: { ver: number; arr: HitObject[]; map: ReturnType<typeof stackInfo> } | null = null;
    let memoSv: { ver: number; pts: TimingPoint[]; out: ReturnType<typeof svPoints> } | null = null;
    let lastTs = 0; // v102: 帧间隔 (边缘滚动 ramp/速度积分用)
    const draw = () => {
      // v445: 测试游玩中暂停上时间轴绘制 (覆盖层全屏接管; 播放泵由覆盖层每帧 positionMs 承担, 退出即恢复)
      if (store.testPlayOpen) { raf = requestAnimationFrame(draw); return; }
      const __pt0 = performance.now(); // v340: 渲染性能采样 (CDP 读 window.__perfTlA)
      const nowTs = performance.now();
      const dtMs = lastTs ? nowTs - lastTs : 16;
      lastTs = nowTs;
      // v152: 播放泵兜底 — 播放位置推进 (currentTime = positionMs) 原本只在 EditorCanvas 的 rAF 循环里做,
      // 而 EditorCanvas 仅 edit 页签挂载; timing/song setup 页签里没人推进, 上下时间轴冻结不滚动
      // (副作用: hitsound 排程也在 positionMs 内, 这些页签里 hitsound 此前同样不响, 一并恢复)。
      // 上时间轴全页签常驻, 在此每帧推进; edit 页签与 EditorCanvas 重复推进同值, 幂等无害
      store.tickClock(); // 暂停中也维持相位跟踪, 保证播放启动即 <1ms (与 EditorCanvas 一致)
      if (store.playing) {
        store.currentTime = store.positionMs();
        if (store.currentTime >= store.songLength()) store.pause();
      }
      const bm = store.beatmap;
      const g = c.getContext('2d')!;
      const r = zoomRect(c); // v217: 布局空间
      const { sx: dpr, sy } = fitCanvas(c, r); // v246: backing 取整 (v217 zoomDpr 分数比较致每帧重建位图)
      // v274: 每帧先清画布 — backing 尺寸不变时 canvas 内容保留, 半透明底 fillRect 逐帧 source-over
      //       累积收敛成不透明黑 (= 「半透明无效/纯黑」的真根因), v272 降 alpha 后累积变慢反而拖出残影
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(dpr, 0, 0, sy, 0, 0);
      // v129: 半透明底 — 上时间轴为浮层, 能看到背后游玩的物件
      // v284: 半透明为唯一行为 (开关移除); v272: 开 alpha 0.4→0.15
      g.fillStyle = 'rgba(12,12,17,0.15)'; // v272: 0.4→0.15 (仍遮挡物件); v284: 固定
      g.fillRect(0, 0, r.width, r.height);
      if (bm) {
        const win = 6000 / (bm.editor.timelineZoom || 1);
        const t = store.currentTime;
        const t0 = t - win / 2;
        const x = (ms: number) => ((ms - t0) / win) * r.width;
        // v127: 波形/频谱画在时间轴背景 (默认) — 物件/红绿线/tick/药丸等全部时间轴内容在其上层;
        //       waveOnTop=true 时在帧尾改画到内容上层 (见 当前时间针 之后)
        // v137: 背景模式 — 波形上盖同一层半透明暗色 (波形暗化, 时间轴内容保持正常亮度)
        if (store.wavePanelOpen && !store.waveOnTop) { drawWaveLayer(g, r, dpr, t0, win); drawDimOverlay(g, r); }
        // 红/绿 timing 线 (v61: 三角旗 -> 竖线, 对齐 lazer PointVisualisation 竖条语义):
        // lazer 色 Red2 #eb4747 / Lime1 #b2ff66, 全高 2px 竖线, 同刻多条叠放更亮
        // v68: 批量复制"复制绿线"预览 — 副本绿线一并画出 (WYSIWYG)
        // v245: 合批 — 同色汇成一条路径一次 fill (原逐条 fillStyle+fillRect,
        //   1000 绿线场景每帧 1000 次状态切换+填充, CDP 实测热点)
        const convPrev = store.conversionPreview; // v44/v68: 转换预览 (源物件隐藏/绿线副本)
        {
          const tps = convPrev?.timingPoints?.length
            ? [...bm.timingPoints, ...convPrev.timingPoints]
            : bm.timingPoints;
          for (const wantRed of [true, false]) {
            g.fillStyle = wantRed ? 'rgba(235,71,71,0.55)' : 'rgba(178,255,102,0.45)';
            g.beginPath();
            for (const tp of tps) {
              if (tp.uninherited !== wantRed) continue;
              const tx = x(tp.time);
              if (tx < -4 || tx > r.width + 4) continue;
              g.rect(tx - 1, 0, 2, r.height);
            }
            g.fill();
          }
        }
        // v355: 书签细蓝线 — 全高 (与上方时间轴同高), 画在物件圆之下; 下方时间轴中线下方同款蓝线 (v155)
        {
          g.fillStyle = 'rgba(80,160,255,0.9)';
          g.beginPath();
          for (const b of bm.editor.bookmarks) {
            const bx = x(b);
            if (bx < -2 || bx > r.width + 2) continue;
            g.rect(bx - 0.5, 0, 1, r.height);
          }
          g.fill();
        }
        // v728: 预览时间点黄线 — stable 在物件时间轴也显示 [General] PreviewTime (此前只画在下方时间轴)
        if (bm.general.previewTime >= 0) {
          const px = x(bm.general.previewTime);
          if (px >= -6 && px <= r.width + 6) {
            g.fillStyle = 'rgba(255,220,60,0.95)';
            g.fillRect(px - 1, 0, 2, r.height);
            g.beginPath();
            g.moveTo(px - 5, r.height); g.lineTo(px + 5, r.height); g.lineTo(px, r.height - 7);
            g.closePath();
            g.fill();
          }
        }
        // 分隔线
        g.strokeStyle = 'rgba(255,255,255,0.12)';
        g.beginPath(); g.moveTo(0, OBJ_H + 0.5); g.lineTo(r.width, OBJ_H + 0.5); g.stroke();
        // 物件行: stable 大圆 (combo 染色 + 白环 + combo 数字), 滑条/转盘连体条与圆同宽 + 尾端圆 + 折返点
        const cy = OBJ_H / 2;
        // v44: 转换预览走合并视图 — combo 数字/颜色按合并后列表计算, 与转换应用后一致
        const bmView = mergedWithPreview(bm, convPrev);
        // v245: 帧级 memo (转换预览打开时 bmView 每帧新建 → 自然 miss, 行为同旧)
        const dataVer = store.getDataVersion();
        if (!memoCombos || memoCombos.ver !== dataVer || memoCombos.bm !== bmView)
          memoCombos = { ver: dataVer, bm: bmView, map: computeCombos(bmView) };
        const combos = memoCombos.map;
        // v40: 转换预览 — 源物件隐藏, 结果物件以选中样式 (黄环) 一并绘制
        const prevIds = new Set((convPrev?.objects ?? []).map(o => o.id));
        const drawList = bmView.hitObjects;
        // v162: 同刻物件按文件顺序从下往上堆叠 (level 0 = 文件靠前 = 最下); v189: 堆叠不再缩半径
        // v245: 帧级 memo (stackInfo 每帧 O(n) 双 Map 分配是 CDP 实测热点)
        if (!memoStacks || memoStacks.ver !== dataVer || memoStacks.arr !== drawList)
          memoStacks = { ver: dataVer, arr: drawList, map: stackInfo(drawList) };
        const stacks = memoStacks.map;
        const samplePills: { x: number; text: string; alt: boolean }[] = []; // v53
        // v189: 按时间倒序画 (晚物件先画, 早物件后画压上层, 与游玩区/stable 一致) —
        //       1ms 偏移的叠放 (Aspire) 中早物件不再被晚物件的头圆完全盖住; 同刻组内稳定排序保持文件顺序
        // v197: drawList 本就按时间升序 (parser/store 全程维护), 倒序遍历即可 — 不再每帧 [...all].sort
        //       (4299 物件每帧 nlogn 排序 + 数组分配是实测热点); 倒序迭代 + 窗口早退等价于原 filter+sort
        // v465: 两段式 — 先全部身体 (连体条/尾圆/折返点), 再全部头圆/note (stable 层级 = 圆压条;
        //       修复滑条尾圆完全遮住同刻 note 的用户反馈); 两段各自保持倒序, 头/尾相互关系不变
        for (const part of ['body', 'head'] as const) {
        for (let oi = drawList.length - 1; oi >= 0; oi--) {
          const o = drawList[oi];
          if (o.time > t0 + win) continue; // 更晚的还在窗口外 (倒序头部)
          const end = objEnd(o);
          // 注意不能用 break 早退: 长滑条/转盘的 end 可能远大于起点 (起点在窗口左外但身体仍在窗口内)
          if (end < t0) continue;
          const sx = x(o.time), ex = Math.max(sx, x(end));
          const si = stacks.get(o.id) ?? { level: 0, count: 1 };
          const lay = stackLayout(si.count, OBJ_H, RAD);
          // v53: 粉药丸 (lazer SamplePointPiece): bank 字母 + 音量, 挂在头圆下方
          // v381: 显示设置关闭时不收集 (下游排布/绘制整段跳过); v465: 只随 body 段收集一次
          if (part === 'body' && displaySettings.timelineSvSample) {
            const sp = samplePill(bm, o);
            samplePills.push({ x: sx, text: sp.text, alt: sp.alt });
          }
          // v213: 节点选区存在时整条不高亮, 只给选中节点画黄环 (stable 时间轴节点选中语义)
          const edgeSel = store.selectedEdges.get(o.id);
          const sel = (store.selected.has(o.id) || prevIds.has(o.id)) && !edgeSel?.size;
          const ci = combos.get(o.id) ?? { combo: 0, comboWithOffset: 0, index: 1 };
          // v201: 皮肤色索引用 combo (ComboIndex), 谱面色用 comboWithOffset (ComboIndexWithOffsets)
          // v327: 转盘不染色 (spinner 本身不参与 combo 染色) — 固定灰
          const col = o.type === 'spinner' ? SPINNER_GRAY
            : comboColor(bm, displaySettings.skinColors ? ci.combo : ci.comboWithOffset, displaySettings.skinColors ? getSkin().comboColors : undefined); // v31: 按 combo 染色, 不再固定灰; v132: 皮肤颜色开关
          const fill = mixDark(col);
          // v83: 绘制收敛到 drawTimelineObject (与放置预览幻影共用); v162: 堆叠位置/半径
          drawTimelineObject(g, sx, ex, lay.yOf(si.level), lay.rad, {
            fill, barFill: alphaOf(col, 0.35),
            barStroke: sel ? '#ffcc22' : 'rgba(255,255,255,0.55)', barWidth: sel ? 3 : 2,
            // v202: newCombo 不再加粗描边 (lazer/stable 时间轴 NC 无特殊粗环, 加粗看着怪); 仅选中黄环
            headStroke: sel ? '#ffcc22' : 'rgba(255,255,255,0.55)',
            headWidth: sel ? 4 : 2.5,
            slides: o.type === 'slider' ? (o.slides ?? 1) : 1,
            number: String(ci.index), dur: end - o.time > 1,
            // v213: 节点选中黄环 + 节点音效色点
            edgeSel: edgeSel?.size ? (k) => edgeSel.has(k) : undefined,
            edgeSounds: o.type === 'slider' ? parseEdgeSounds(o) : [o.hitSound ?? 0],
            part, // v465
          });
        }
        }
        g.textAlign = 'start';
        g.textBaseline = 'alphabetic';
        // v82: 放置中滑条预览 (幻影虚线条: 位置/长度与 finishSlider 落盘规则一致, 含幻影光标点; v83: 绘制走共用 drawTimelineObject)
        if (store.tool === 'slider' && store.pendingSlider.length > 0) {
          const pv = pendingSliderTimeline(bm.timingPoints, bm.difficulty.sliderMultiplier,
            store.pendingSlider, store.pendingCursor, t, store.beatSnap, store.distanceLock, bm.editor.distanceSpacing);
          const psx = x(pv.time), pex = Math.max(psx, x(pv.end));
          if (pex >= -RAD && psx <= r.width + RAD) {
            drawTimelineObject(g, psx, pex, cy, RAD, {
              fill: null, barFill: 'rgba(255,255,255,0.16)',
              barStroke: 'rgba(255,255,255,0.75)', barWidth: 2,
              headStroke: 'rgba(255,255,255,0.75)', headWidth: 2,
              dashed: true, dur: true,
            });
          }
        }
        // v188: 放置中转盘预览 (同滑条幻影: 虚线连体条, 起 = pendingSpinner, 终 = 放置落盘规则 spinnerPlacementEnd)
        if (store.tool === 'spinner' && store.pendingSpinner !== null) {
          const sStart = store.pendingSpinner;
          const sEnd = spinnerPlacementEnd(bm.timingPoints, sStart, t, store.beatSnap);
          const ssx = x(sStart), sex = Math.max(ssx, x(sEnd));
          if (sex >= -RAD && ssx <= r.width + RAD) {
            drawTimelineObject(g, ssx, sex, cy, RAD, {
              fill: null, barFill: 'rgba(255,255,255,0.16)',
              barStroke: 'rgba(255,255,255,0.75)', barWidth: 2,
              headStroke: 'rgba(255,255,255,0.75)', headWidth: 2,
              dashed: true, dur: true,
            });
          }
        }
        // v53: 粉药丸绘制 (头圆下方, 压分隔线垂入 tick 行; 过密时收缩为圆点 — lazer SamplePointContracted)
        // v381: displaySettings.timelineSvSample 关 = 不画 (收集端已跳过, 这里双保险)
        if (displaySettings.timelineSvSample) {
          g.font = pillFont(10); // v351: 缩放补偿 (原固定 10px, 缩小后超小)
          // v190: v189 起物件倒序绘制, 收集到的药丸 x 为降序; pillLayout 依赖升序, 否则全部误判重叠收缩成点
          const items = samplePills.map(p => ({ ...p, w: measureCached(g, p.text) + 10 })).sort((a, b) => a.x - b.x); // v245: 测宽走缓存
          const kinds = pillLayout(items);
          const spPh = Math.max(14, 12 / uiZoom() + 2); // v351: 药丸高度随字号下限撑高
          items.forEach((p, i) => {
            g.fillStyle = p.alt ? PILL_PINK_ALT : PILL_PINK;
            if (kinds[i] === 'dot') {
              g.beginPath(); g.arc(p.x, 57, 3, 0, Math.PI * 2); g.fill();
              return;
            }
            g.beginPath(); g.roundRect(p.x - p.w / 2, 50, p.w, spPh, spPh / 2); g.fill();
            g.fillStyle = PILL_TEXT;
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(p.text, p.x, 50 + spPh / 2 + 0.5);
            g.textAlign = 'start'; g.textBaseline = 'alphabetic';
          });
        }
        // 节拍 tick 行: 按 beatSnap 细分, 小节长白线 / 整拍白 / 1/2 红 / 1/3 紫 / 1/4 蓝 / 其他黄
        // v245: tick 合批 — 同级同色一次 stroke (原逐 tick 切 strokeStyle/globalAlpha/lineWidth)
        const tickTop = OBJ_H + 3;
        {
          const groups = new Map<TickLevel, number[]>();
          for (const tick of beatTicks(bm.timingPoints, t0, t0 + win, store.beatSnap)) {
            const tx = x(tick.time);
            if (tx < -2 || tx > r.width + 2) continue;
            let xs = groups.get(tick.level);
            if (!xs) groups.set(tick.level, (xs = []));
            xs.push(tx);
          }
          for (const [level, xs] of groups) {
            const long = level === 'measure';
            g.strokeStyle = TICK_COLORS[level];
            g.globalAlpha = level === 'beat' || long ? 0.9 : 0.8;
            g.lineWidth = long ? 2 : 1.5;
            g.beginPath();
            const y1 = long ? r.height - 2 : tickTop + (r.height - tickTop) * 0.55;
            for (const tx of xs) { g.moveTo(tx, tickTop); g.lineTo(tx, y1); }
            g.stroke();
          }
          g.globalAlpha = 1;
        }
        // v53/v61: timing 药丸 (lazer 时间轴标签): 红线 = BPM (红), 全部绿线 = SV 倍率 (绿); 画在 tick 之上
        {
          g.font = pillFont(9.5); // v351: 缩放补偿 (原固定 9.5px)
          g.textAlign = 'center'; g.textBaseline = 'middle';
          const drawPill = (px: number, py: number, text: string, bg: string, sel = false) => {
            const w = measureCached(g, text) + 10; // v245: 测宽走缓存 (lazer HitObjectPointPiece: Padding=5 两侧)
            const ph = Math.max(13, 12 / uiZoom() + 2); // v351: 药丸高度随字号下限撑高 (缩放后 visual ≥14)
            py = Math.min(py, r.height - ph - 1); // v351: 撑高后上抬, 防下缘裁出画布
            g.fillStyle = bg;
            g.beginPath(); g.roundRect(px - w / 2, py, w, ph, ph / 2); g.fill();
            if (sel) { // v102: 选中绿线 — 与选中物件同款黄色描边
              g.strokeStyle = '#ffcc22'; g.lineWidth = 2;
              g.beginPath(); g.roundRect(px - w / 2, py, w, ph, ph / 2); g.stroke();
            }
            g.fillStyle = PILL_TEXT;
            g.fillText(text, px, py + ph / 2 + 0.5);
          };
          for (const tp of bm.timingPoints) {
            if (!tp.uninherited) continue;
            const tx = x(tp.time);
            if (tx < -20 || tx > r.width + 20) continue;
            drawPill(tx, 63, bpmPillText(tp.beatLength), PILL_RED);
          }
          // v245: SV 药丸数据帧级 memo (原每帧 [...points].sort() 全表复制排序, 1000 绿线实测热点)
          // v381: displaySettings.timelineSvSample 关 = SV 药丸不画
          if (displaySettings.timelineSvSample) {
            if (!memoSv || memoSv.ver !== dataVer || memoSv.pts !== bm.timingPoints)
              memoSv = { ver: dataVer, pts: bm.timingPoints, out: svPoints(bm.timingPoints) };
            for (const p of memoSv.out) {
              const tx = x(p.time);
              if (tx < -20 || tx > r.width + 20) continue;
              drawPill(tx, 76.5, svPillText(p.sv), PILL_LIME, store.selectedGreenLines.has(p.time));
            }
          }
          g.textAlign = 'start'; g.textBaseline = 'alphabetic';
        }
        // v45/v102: 框选 — 矩形与选区更新都在帧循环里做 (边缘滚动时指针不动也要累积选区)
        const mq = marqueeRef.current;
        if (mq) {
          // v102: 边缘自动滚动 (lazer TimelineBlueprintContainer.handleScrollViaDrag:
          // 40px 容差, 速度 sign*min(10,overshoot²), 5s ramp; 播放中不滚 — 视图跟音频钟走)
          if (!store.playing) {
            const v = edgeScrollVelocity(mq.x1, r.width);
            if (v !== 0) {
              mq.scrollAccum += dtMs; // ramp 在速度非 0 时才累计 (lazer: amount==0 时 dragTimeAccumulated 清零)
              store.seek(t + v * edgeScrollRamp(mq.scrollAccum) * dtMs * (win / r.width));
            } else mq.scrollAccum = 0;
          }
          // v102: 时间锚定 (lazer TimelineDragBox): 锚边钉在 tAnchor, 跨滚动累积选中;
          // 物件要求纵跨物件行 (v45), 绿线要求纵跨 SV 药丸带
          // v518: 零宽单击不是框选, 不在物件行里凭空改选区 (尤其 Shift+空白)
          if (mq.moved) {
            const t1 = t0 + (mq.x1 / r.width) * win;
            const msA = Math.min(mq.tAnchor, t1), msB = Math.max(mq.tAnchor, t1);
            // v729: Timing 页签下框选 timing 线 — 同时选中时间区间内的红线与绿线 (同刻两类各自独立)
            const objIds = timingMode ? [] : (bandHit(mq.y0, mq.y1, 0, OBJ_H) ? marqueeObjectIds(bm.hitObjects, objEnd, msA, msB) : []);
            const greens = timingMode
              ? marqueeGreenTimes(bm.timingPoints, msA, msB)
              : (bandHit(mq.y0, mq.y1, GREEN_PILL_TOP, PILL_HEIGHT) ? marqueeGreenTimes(bm.timingPoints, msA, msB) : []);
            const reds = timingMode ? marqueeRedTimes(bm.timingPoints, msA, msB) : [];
            const selKey = objIds.join(',') + '|' + greens.join(',') + '|' + reds.join(',');
            if (selKey !== mq.selKey) {
              mq.selKey = selKey;
              store.selectTimingLines([...mq.base, ...objIds], [...mq.baseGreens, ...greens], [...mq.baseReds, ...reds]);
            }
          }
          // 矩形 (锚边 = tAnchor 的当前屏幕位置, 与游玩区同款青色虚线)
          const ax = x(mq.tAnchor);
          const rx = Math.min(ax, mq.x1), ry = Math.min(mq.y0, mq.y1);
          const rw = Math.abs(mq.x1 - ax), rh = Math.abs(mq.y1 - mq.y0);
          g.fillStyle = 'rgba(77,243,255,0.08)';
          g.strokeStyle = 'rgba(77,243,255,0.9)';
          g.lineWidth = 1.5;
          g.setLineDash([5, 4]);
          g.fillRect(rx, ry, rw, rh);
          g.strokeRect(rx, ry, rw, rh);
          g.setLineDash([]);
        }
        // v491: 拖物件到左右边缘自动滚动时间轴 (stable: 拖著物件到邊緣會讓時間軸移動;
        //   lazer handleScrollViaDrag 同 v102 框选参数: 40px 容差/平方速度/5s ramp; 播放中不滚 — 视图跟音频钟);
        //   滚动实际生效量计入 scrollMs (seek 可能被 0 钳制), applyMarkerDrag 把物件推出原视窗
        const mdk = markerDragRef.current;
        if (mdk && mdk.moved && !store.playing) {
          const v = edgeScrollVelocity(mdk.x1 - r.left, r.width);
          if (v !== 0) {
            mdk.scrollAccum += dtMs;
            const dScroll = v * edgeScrollRamp(mdk.scrollAccum) * dtMs * (win / r.width);
            const tBefore = t;
            store.seek(t + dScroll);
            mdk.scrollMs += store.currentTime - tBefore;
            applyMarkerDrag();
          } else mdk.scrollAccum = 0;
        }
        // 当前时间针
        g.strokeStyle = '#ff4d6d'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(r.width / 2, 0); g.lineTo(r.width / 2, r.height); g.stroke();
        // v127: 波形/频谱上层模式 — 盖在时间轴内容之上 (canvas 内最上层; 右侧按钮为 DOM 浮层 z-10, 仍在其上)
        // v137: 上层模式 — 先用同一层半透明暗色暗化时间轴内容 (物件/红绿线/tick 等), 波形全亮盖在最上层
        // v138: onTop=true — 波形画到离屏再贴回, 其半透明底透出下层暗化后的内容 (旧独立波形窗口观感)
        if (store.wavePanelOpen && store.waveOnTop) { drawDimOverlay(g, r); drawWaveLayer(g, r, dpr, t0, win, true); }
      }
      recordDiagnosticSample('__perfTlA', performance.now() - __pt0); // v340: 渲染性能采样
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const hitTestMarker = (e: React.MouseEvent): number | null => {
    const bm = store.beatmap;
    if (!bm) return null;
    const r = zoomRect(ref.current!); // v217: 布局空间
    if (zoomClientY(e.clientY) - r.top > OBJ_H) return null; // tick 行不选物件, 直接 seek
    const win = 6000 / (bm.editor.timelineZoom || 1);
    const t0 = store.currentTime - win / 2;
    const px = zoomClientX(e.clientX) - r.left;
    const py = zoomClientY(e.clientY) - r.top;
    // v50: 像素阈值 (marker 半径), 且去掉"时长条范围内即选中"的短路 — 旧逻辑里长滑条/转盘的
    // 连体条覆盖物件行大部分区域, 空白处点击总被某个条抢走 (选中最近物件), 框选永远进不去;
    // v79: 命中逻辑抽为纯函数 timelineMarkerHit — 尾圆与头圆同为命中目标
    // (尾圆是可见物件的一部分, 点尾圆应能选中/右键删除), 连体条中段仍不命中 (保住框选)
    // v162: 堆叠件按堆叠位置/缩小半径做 2D 命中; 非堆叠件保持旧 x-only 行为
    return timelineMarkerHit(bm.hitObjects, objEnd, t0, win, r.width, px, RAD, py, stackGeomOf(stackInfo(bm.hitObjects)));
  };

  // v79: seekFromEvent 已移除 — 点击上方时间轴不再改变当前时间 (避免点物件/空白时跳时间)

  // v463: 头圆专用命中 (头尾重叠时头优先) — 与 hitTestMarker 同几何, 只测头圆
  const hitTestHead = (e: React.MouseEvent): number | null => {
    const bm = store.beatmap;
    if (!bm) return null;
    const r = zoomRect(ref.current!); // v217: 布局空间
    if (zoomClientY(e.clientY) - r.top > OBJ_H) return null;
    const win = 6000 / (bm.editor.timelineZoom || 1);
    const t0 = store.currentTime - win / 2;
    return timelineHeadHit(bm.hitObjects, objEnd, t0, win, r.width, zoomClientX(e.clientX) - r.left, RAD, zoomClientY(e.clientY) - r.top, stackGeomOf(stackInfo(bm.hitObjects)));
  };

  // v213: 滑条节点命中 (折返点/尾端圆, 不含头) — 点节点 = 选中该节点, W/E/R 单独加音效 (stable)
  const hitTestNode = (e: React.MouseEvent): { id: number; edge: number } | null => {
    const bm = store.beatmap;
    if (!bm) return null;
    const r = zoomRect(ref.current!); // v217: 布局空间
    if (zoomClientY(e.clientY) - r.top > OBJ_H) return null;
    const win = 6000 / (bm.editor.timelineZoom || 1);
    const t0 = store.currentTime - win / 2;
    return timelineNodeHit(bm.hitObjects, objEnd, o => o.type === 'slider' ? (o.slides ?? 1) : 0,
      t0, win, r.width, zoomClientX(e.clientX) - r.left, RAD, zoomClientY(e.clientY) - r.top, stackGeomOf(stackInfo(bm.hitObjects)));
  };

  // v63: BPM/SV 药丸命中 (绘制同款几何: y=63/76.5 高 13, 宽 = 文本 + 10) — 双击开编辑弹窗
  // v102: 返回 {idx, tp} — 绿线还要支持单击选中/按住拖动 (需要对象引用与种类)
  const hitTestTimingPill = (e: React.MouseEvent): { idx: number; tp: TimingPoint } | null => {
    const bm = store.beatmap; const c = ref.current;
    if (!bm || !c) return null;
    const r = zoomRect(c); // v217: 布局空间
    const mx = zoomClientX(e.clientX) - r.left, my = zoomClientY(e.clientY) - r.top;
    const g = c.getContext('2d')!;
    g.font = pillFont(9.5); // v351: 与绘制同字号 (缩放补偿)
    const win = 6000 / (bm.editor.timelineZoom || 1);
    const t0 = store.currentTime - win / 2;
    const tx = (ms: number) => ((ms - t0) / win) * r.width;
    const inRect = (cx: number, py: number, text: string) => {
      const w = g.measureText(text).width + 10; // lazer HitObjectPointPiece: Padding=5 两侧
      const ph = Math.max(13, 12 / uiZoom() + 2); // v351: 与 drawPill 同高
      py = Math.min(py, r.height - ph - 1); // v351: 与 drawPill 同上抬
      return mx >= cx - w / 2 && mx <= cx + w / 2 && my >= py && my <= py + ph;
    };
    for (let i = 0; i < bm.timingPoints.length; i++) {
      const tp = bm.timingPoints[i];
      if (tp.uninherited && inRect(tx(tp.time), 63, bpmPillText(tp.beatLength))) return { idx: i, tp };
    }
    // v381: 显示设置关掉 SV 药丸后命中测试同步关闭 (隐形药丸不可点)
    if (displaySettings.timelineSvSample) for (const p of svPoints(bm.timingPoints)) {
      if (inRect(tx(p.time), 76.5, svPillText(p.sv))) {
        const idx = bm.timingPoints.findIndex(tp => !tp.uninherited && tp.time === p.time);
        if (idx >= 0) return { idx, tp: bm.timingPoints[idx] };
      }
    }
    return null;
  };

  // v35: 滑条尾端命中 (css px 阈值): 拖尾 = 改折返次数, 必须优先于 hitTestMarker (尾时间在物件时长范围内)
  // v320: F22 — 命中范围扩到转盘 (拖右缘改 endTime); 悬停 ew-resize 光标提示随之自动生效
  // v482: 返回距离 d — 头尾同时命中时与头圆距离裁决用 (soulten: 小滑条光标是选取到尾部了但拉不了尾段)
  const hitTestTail = (e: React.MouseEvent): { id: number; d: number } | null => {
    const bm = store.beatmap;
    if (!bm) return null;
    const r = zoomRect(ref.current!); // v217: 布局空间
    if (zoomClientY(e.clientY) - r.top > OBJ_H) return null;
    const win = 6000 / (bm.editor.timelineZoom || 1);
    const t0 = store.currentTime - win / 2;
    const px = zoomClientX(e.clientX) - r.left;
    const py = zoomClientY(e.clientY) - r.top;
    const stacks = stackInfo(bm.hitObjects); // v162
    let best: number | null = null, bestD = 8;
    for (const o of bm.hitObjects) {
      if (o.type !== 'slider' && o.type !== 'spinner') continue;
      const end = objEnd(o);
      if (end < t0 || o.time > t0 + win) continue;
      const dx = ((end - t0) / win) * r.width - px;
      // v518: 尾圆按实际显示位置做二维命中 (非堆叠也不再 x-only)
      const gm = stackGeomOf(stacks)(o);
      const d = gm ? Math.hypot(dx, gm.y - py) : Math.abs(dx);
      if (d < bestD) { bestD = d; best = o.id; }
    }
    return best === null ? null : { id: best, d: bestD };
  };

  // v482: 头圆中心距离 (与 timelineHeadHit 同几何) — 头尾热区重叠时谁近谁赢;
  //   v463 一律头优先让小滑条 (尾到头 < RAD+3) 尾段永远拉不到, 且悬停光标只看尾部 →
  //   「光标是拖尾形状却拉不动」; 改为距离裁决后点头附近仍头优先, 尾端正中拖尾生效
  const headDist = (id: number, e: React.MouseEvent): number => {
    const bm = store.beatmap!;
    const o = bm.hitObjects.find(x => x.id === id)!;
    const r = zoomRect(ref.current!);
    const win = 6000 / (bm.editor.timelineZoom || 1);
    const t0 = store.currentTime - win / 2;
    const px = zoomClientX(e.clientX) - r.left;
    const py = zoomClientY(e.clientY) - r.top;
    const dx = ((o.time - t0) / win) * r.width - px;
    const gm = stackGeomOf(stackInfo(bm.hitObjects))(o);
    return gm ? Math.hypot(dx, gm.y - py) : Math.abs(dx);
  };

  return (
    <div className="relative">
      <UiControl id="timeline.top.canvas">
      <canvas ref={ref} className="w-full h-[92px] cursor-pointer"
        onMouseDown={(e) => {
          if (e.button !== 0) return; // 右键交给 onContextMenu (删除物件), 不能走选中/拖拽预备 (会置 canvasDragging 挡住删除)
          if (store.canvasDragging) return; // 画布拖拽经过 (如拖控制点) 时不响应
          // v360: 锚点穿透 — 时间轴覆盖游玩区预留带, select 工具下按到滑条锚点/节点黄框时让给游玩区处理
          //   (soulten: 重疊到時間軸的滑條點不能點擊取消/拖動; EditorCanvas 注册的穿透回调返回 true 即已处理)
          // v404: 改锚点级穿透 (playfieldAnchorPress) — 物件本体不再穿透时间轴
          //   (None1637: 点击下方时间轴选中物件而不是跳转; 优先级 锚点 > 可交互UI > 物件)
          if (store.playfieldAnchorPress?.(e.clientX, e.clientY, e)) return;
          // v463: 头尾圆重叠头优先 (soulten: 滑條頭跟尾疊再一起 優先選擇滑條頭, 現在是優先選尾) —
          //   命中头圆时跳过拖尾 (hitTestTail) 与尾端节点 (hitTestNode), 直接落物件选中/拖动分支
          // v482: 头尾同时命中改按距离裁决 — v463 一律头优先使小滑条尾段永远拉不到
          //   (soulten: 物件時間軸上小滑条游標是選取到尾部了但拉不了尾段); 点头附近仍头优先
          const headId = hitTestHead(e);
          // v35: 拖滑条尾端 -> 改折返次数 (优先于物件拖拽; 尾端在物件时长范围内); v115: 锁定物件禁用
          const tailHit = store.lockNotes ? null : hitTestTail(e);
          const tailId = tailHit && (headId === null || tailHit.d < headDist(headId, e)) ? tailHit.id : null;
          if (tailId !== null) {
            const bm = store.beatmap!;
            const o = bm.hitObjects.find(x => x.id === tailId)!;
            // v320: F22 — 转盘右缘 = 拖 endTime (stable 同款; 滑条仍走下方折返次数分支)
            if (o.type === 'spinner') {
              if (!store.selected.has(tailId)) store.select([tailId]);
              spinnerResizeRef.current = { objId: tailId, moved: false };
              store.beginDrag();
              store.canvasDragging = true;
              return;
            }
            const vel = sliderVelocityAt(bm.timingPoints, o.time, bm.difficulty.sliderMultiplier);
            const dur = (o.length ?? 0) / vel; // 单次折返时长 (ms)
            if (dur > 0) {
              if (!store.selected.has(tailId)) store.select([tailId]);
              // v407: 按住 Alt 起手 = SV 模式 (改绿线调时长), 否则原折返模式
              // v455: redOld = 按下时头处红节拍 (扩程 svReq 反解基准, 拖拽中头红线可能被自己改过)
              // v466: redOldTp = 头处红线完整拷贝 (扩程/还原红线的参数源; MT 1ms 窗口字段一并初始化)
              const redAt = timingAt(bm.timingPoints, o.time).red;
            tailResizeRef.current = {
                objId: tailId, dur, moved: false,
                mode: e.altKey ? 'sv' : 'slides', svOld: svAt(bm.timingPoints, o.time),
                redOld: redAt.beatLength, redOldTp: { ...redAt },
                headGreen: null, headCreated: false, restore: null, lastEnd: Math.round(objEnd(o)),
                boostShifted: false, boostGreen: null, boostGreenCreated: false, boostGreenOrig: -100,
              boostRedOn: null, boostRedOnCreated: false, redOnOrig: 0, boostRedRestore: null,
            };
            // v730: 上次拖动留下的 1ms 扩程窗口 — 沿用现有红线/绿线与原始 BPM, 再次拖动不再后退 1ms/累积红线
            if (e.altKey) {
              const bw = svBoostWindowAt(bm.timingPoints, o.time);
              if (bw) {
                const tr = tailResizeRef.current!;
                tr.boostShifted = true;
                tr.boostRedOn = bw.boostRed;
                tr.boostRedOnCreated = true;
                tr.redOnOrig = bw.restoreRed.beatLength;
                tr.redOld = bw.restoreRed.beatLength;
                tr.redOldTp = { ...bw.restoreRed };
                tr.svOld = svAt(bm.timingPoints, bw.restoreRed.time);
                tr.boostGreen = bw.boostGreen;
                tr.boostGreenCreated = bw.boostGreen !== null;
                tr.boostGreenOrig = -100;
                tr.headGreen = bw.headGreen;
                tr.headCreated = false;
                tr.boostRedRestore = null;
              }
            }
            store.beginDrag();
              store.canvasDragging = true;
              return;
            }
          }
          // v213: 滑条折返点/尾端圆 (拖尾把手 8px 区之外) — 点节点选中该节点, 无拖拽; Shift/Ctrl 同物件内加选
          // v463: 命中头圆 (headId) 时跳过 — 头优先
          const nh = headId !== null ? null : hitTestNode(e);
          if (nh) {
            store.selectEdges(nh.id, [nh.edge], e.shiftKey || e.ctrlKey || e.metaKey);
            return;
          }
          const id = headId !== null ? headId : hitTestMarker(e); // v463: 头圆命中直通物件分支
          if (id !== null) {
            // v32: 选中 + 准备拖拽 (mouseup 未移动才视为点击 seek); v40: Ctrl 同 Shift 切换选中 (对齐 lazer)
            if (e.shiftKey || e.ctrlKey || e.metaKey) store.toggleSelect(id);
            else if (!store.selected.has(id)) store.select([id]);
            // v479: 尾圆/折返点选中后再点头圆 — 物件已在选区导致旧分支不动, 节点选区残留 = 「点头选不上头」
            //   (soulten: 選取滑條尾部之後再點頭沒辦法選取滑條頭); 点头 = 物件级选中, 清节点/尾选区
            //   (单选限定: 多选时保持 v32 不塌缩行为, 避免误清多选)
            else if (store.selected.size === 1 && (store.selectedEdges.size || store.selectedNodes.size)) store.select([id]);
            if (!store.lockNotes) { // v115: 锁定物件 — 可选中, 不可拖动改时间
              const bm = store.beatmap!;
              markerDragRef.current = {
                anchorId: id, startX: zoomClientX(e.clientX), moved: false,
                ids: [...store.selected],
                orig: new Map([...store.selected].map(oid => {
                  const o = bm.hitObjects.find(x => x.id === oid)!;
                  return [oid, { time: o.time, endTime: o.endTime }];
                })),
                x1: zoomClientX(e.clientX), scrollMs: 0, scrollAccum: 0, lastDelta: 0, // v491
              };
              store.beginDrag();
              store.canvasDragging = true;
            }
          }
          else {
            // v142: 连体条中段 (滑条/转盘) — 与头/尾圆同款: 选中 + 按住拖动改时间 (吸附节拍)
            // (原仅 mouseup 单击选中/右键删除; 框选仍可从物件行空白处或行下方任意高度起手, v102 全高度语义保持)
            const bmBar = store.beatmap;
            const rBar = zoomRect(ref.current!); // v217: 布局空间
            if (bmBar && zoomClientY(e.clientY) - rBar.top <= OBJ_H) {
              const winBar = 6000 / (bmBar.editor.timelineZoom || 1);
              const barId = timelineBarHit(bmBar.hitObjects, objEnd, store.currentTime - winBar / 2, winBar, rBar.width, zoomClientX(e.clientX) - rBar.left, zoomClientY(e.clientY) - rBar.top, stackGeomOf(stackInfo(bmBar.hitObjects))); // v162: 堆叠几何
              if (barId !== null) {
                if (e.shiftKey || e.ctrlKey || e.metaKey) store.toggleSelect(barId);
                else if (!store.selected.has(barId)) store.select([barId]);
                // v479: 同头圆分支 — 尾/节点选中后点连体条中段也回到物件级选中
                else if (store.selected.size === 1 && (store.selectedEdges.size || store.selectedNodes.size)) store.select([barId]);
                if (!store.lockNotes) { // v115: 锁定物件 — 可选中, 不可拖动改时间
                  markerDragRef.current = {
                    anchorId: barId, startX: zoomClientX(e.clientX), moved: false,
                    ids: [...store.selected],
                    orig: new Map([...store.selected].map(oid => {
                      const o = bmBar.hitObjects.find(x => x.id === oid)!;
                      return [oid, { time: o.time, endTime: o.endTime }];
                    })),
                    x1: zoomClientX(e.clientX), scrollMs: 0, scrollAccum: 0, lastDelta: 0, // v491
                  };
                  store.beginDrag();
                  store.canvasDragging = true;
                }
                return;
              }
            }
            // v102: 绿线药丸 — 单击选中 (Shift/Ctrl 加选/减选), 按住拖动改时间 (吸附节拍), 双击仍开编辑窗
            const pill = hitTestTimingPill(e);
            if (pill && !pill.tp.uninherited) {
              const t = pill.tp.time;
              if (e.shiftKey || e.ctrlKey || e.metaKey) {
                const s = new Set(store.selectedGreenLines);
                if (s.has(t)) s.delete(t); else s.add(t);
                store.selectGreenLines([...s], true);
              } else if (!store.selectedGreenLines.has(t)) store.selectGreenLines([t]);
              greenDragRef.current = { tp: pill.tp, startX: zoomClientX(e.clientX), origTime: t, lastKey: t, moved: false };
              store.beginDrag();
              store.canvasDragging = true;
              return;
            }
            if (pill) { // v729: Timing 页签下红线药丸可单击选中 (Shift/Ctrl 切换), 仍不进入框选
              if (timingMode && pill.tp.uninherited) {
                if (e.shiftKey || e.ctrlKey || e.metaKey) store.toggleRedLineSelected(pill.tp.time);
                else store.selectRedLines([pill.tp.time]);
              }
              return;
            }
            // v45/v102: 空白处按下 -> 框选 (Shift 在现有选区上追加), 与游玩区框选同逻辑;
            // v102: 全高度可起手 (原来仅物件行 OBJ_H 内), 锚定按下时刻 (lazer TimelineDragBox)
            const bm2 = store.beatmap;
            if (bm2) {
              const r = zoomRect(ref.current!); // v217: 布局空间
              const win = 6000 / (bm2.editor.timelineZoom || 1);
              const px = zoomClientX(e.clientX) - r.left, py = zoomClientY(e.clientY) - r.top;
              marqueeRef.current = {
                tAnchor: store.currentTime - win / 2 + (px / r.width) * win,
                px0: px, y0: py, x1: px, y1: py,
                base: e.shiftKey ? [...store.selected] : [],
                baseGreens: e.shiftKey ? [...store.selectedGreenLines] : [],
                baseReds: e.shiftKey && timingMode ? [...store.selectedRedLines] : [],
                moved: false, scrollAccum: 0, selKey: '',
              };
              store.canvasDragging = true;
            }
          }
        }}
        onMouseMove={(e) => {
          // v102: 框选/绿线拖拽走共享移动逻辑 (选区更新在帧循环, 边缘滚动时指针不动也累积)
          if (marqueeRef.current || greenDragRef.current) { handleDragMove(zoomClientX(e.clientX), zoomClientY(e.clientY)); return; }
          // v320: F22 — 拖转盘右缘改 endTime (吸附节拍; 最短 1 tick, 与放置 v320 同源)
          const sr = spinnerResizeRef.current;
          if (sr) {
            const bm = store.beatmap;
            const o = bm?.hitObjects.find(x => x.id === sr.objId);
            if (!bm || !o) return;
            const r = zoomRect(ref.current!); // v217: 布局空间
            const win = 6000 / (bm.editor.timelineZoom || 1);
            const ms = store.currentTime - win / 2 + ((zoomClientX(e.clientX) - r.left) / r.width) * win;
            const { red } = timingAt(bm.timingPoints, o.time);
            const end = Math.round(Math.max(o.time + red.beatLength / store.beatSnap, snapMs(ms)));
            if (end !== (o.endTime ?? 0)) { o.endTime = end; sr.moved = true; store.emit(); }
            return;
          }
          // v35: 拖尾改折返次数 (整 repeat 伸缩, 单次时长 dur 不变)
          const tr = tailResizeRef.current;
          if (tr) {
            const bm = store.beatmap;
            const o = bm?.hitObjects.find(x => x.id === tr.objId);
            if (!bm || !o) return;
            const r = zoomRect(ref.current!); // v217: 布局空间
            const win = 6000 / (bm.editor.timelineZoom || 1);
            const ms = store.currentTime - win / 2 + ((zoomClientX(e.clientX) - r.left) / r.width) * win;
            // v407: SV 模式 (Alt 起手) — 目标尾时间吸附节拍, 改绿线 SV 调时长; 不动折返数
            if (tr.mode === 'sv') {
              // v463: 吸附细分走滑条长度口径 — 开「滑条长度 1/2 细分」后拖尾同样 ×2 精度
              //   (soulten: 開了1/2細分 alt拉滑條尾不是雙倍精度); 关 = 当前细分整格 (原样)
              const targetEnd = Math.round(snapMs(ms, sliderLengthSnapDivisor(store.beatSnap)));
              if (targetEnd !== tr.lastEnd) applySvTailDrag(bm, o, tr, targetEnd);
              return;
            }
            const slides = Math.max(1, Math.min(100, Math.round((ms - o.time) / tr.dur)));
            if (slides !== (o.slides ?? 1)) {
              o.slides = slides; tr.moved = true;
              resizeEdgeStrings(o); // v213: edge 串段数同步 slides+1 (缺段会让播放端 ?? 回落静默错位)
              const es = store.selectedEdges.get(o.id); // v213: 丢弃超出新折返数的节点选区
              if (es) { for (const k of [...es]) if (k > slides) es.delete(k); if (!es.size) store.selectedEdges.delete(o.id); }
              store.emit();
            } // 折返音/尾时间随 slides 重建
            return;
          }
          const md = markerDragRef.current;
          if (md) {
            // v32: 时间轴拖拽改时间; v491: 逻辑抽 applyMarkerDrag (帧循环边缘滚动共用)
            handleMarkerMove(zoomClientX(e.clientX));
            return;
          }
          if (!store.canvasDragging && e.buttons === 0 && ref.current) {
            // v35: 悬停尾端提示可拖; v102: 悬停绿线药丸同样提示可拖
            // v482: 与 mousedown 同一距离裁决 — 头更近时不显示 ew-resize (原光标与行为不一致)
            const tailHit = store.lockNotes ? null : hitTestTail(e);
            const headId = tailHit ? hitTestHead(e) : null;
            const tailWins = tailHit && (headId === null || tailHit.d < headDist(headId, e));
            const pill = hitTestTimingPill(e);
            ref.current.style.cursor = tailWins || (pill && !pill.tp.uninherited) ? 'ew-resize' : 'pointer';
          }
          // v79: 移除按住拖动 scrub seek — 点击/拖动时间轴均不改变当前时间
          // v70: 鼠标下的红/绿线 (±4px) -> Timing 页签高亮对应行 (变化才 emitSelection)
          if (!store.canvasDragging && store.beatmap) {
            const bm = store.beatmap;
            const r = zoomRect(ref.current!); // v217: 布局空间
            const win = 6000 / (bm.editor.timelineZoom || 1);
            const t0 = store.currentTime - win / 2;
            const px = zoomClientX(e.clientX) - r.left;
            let best: TimingPoint | null = null, bestD = 4;
            for (const tp of bm.timingPoints) {
              const d = Math.abs(((tp.time - t0) / win) * r.width - px);
              if (d <= bestD) { bestD = d; best = tp; }
            }
            if (best !== store.timelineHoverTp) { store.timelineHoverTp = best; store.emitSelection(); }
          }
        }}
        onMouseUp={finishMarkerDrag}
        onMouseLeave={() => {
          // v70: 移出时间轴清除红/绿线悬停高亮
          if (store.timelineHoverTp) { store.timelineHoverTp = null; store.emitSelection(); }
        }}
        onDoubleClick={(e) => {
          // v63: 双击 BPM/SV 药丸 -> 弹出该线的编辑窗口 (与 +红/+绿 插入同一窗口, 显示全部参数)
          const hit = hitTestTimingPill(e);
          if (!hit) return;
          store.openTimingPointDialog('edit', hit.idx, hit.tp);
        }}
        onContextMenu={(e) => {
          // v31: 右键时间轴物件 -> 删除该物件 (与游玩区四模式右键删除一致)
          e.preventDefault();
          if (store.canvasDragging) return;
          const bm = store.beatmap;
          // v113: 右键绿线药丸 -> 删除 (点在选中绿线上则删全部选中绿线, 否则只删该线; 红线右键不动作)
          const pill = hitTestTimingPill(e);
          if (pill) {
            if (pill.tp.uninherited) return;
            const t = pill.tp.time;
            // v114: 右键已选中绿线 -> 删除整个选区 (物件+绿线); 未选中 -> 只删该线
            if (store.selectedGreenLines.has(t)) store.deleteSelected();
            else store.deleteGreenLinesAt([t]);
            return;
          }
          let id = hitTestMarker(e);
          if (id === null && bm) {
            // v80: 右键兜底 — 连体条中段也可删除 (与单击选中同款 barHit)
            const r = zoomRect(ref.current!); // v217: 布局空间
            if (zoomClientY(e.clientY) - r.top <= OBJ_H) {
              const win = 6000 / (bm.editor.timelineZoom || 1);
              id = timelineBarHit(bm.hitObjects, objEnd, store.currentTime - win / 2, win, r.width, zoomClientX(e.clientX) - r.left, zoomClientY(e.clientY) - r.top, stackGeomOf(stackInfo(bm.hitObjects))); // v162: 堆叠几何
            }
          }
          if (id === null || !bm) return;
          if (store.lockNotes) return; // v115: 锁定物件 — 右键删除物件禁用 (绿线不受影响)
          // v114: 右键已选中物件 -> 删除整个选区 (与游玩区右键一致); 未选中 -> 只删该物件
          if (store.selected.has(id)) { store.deleteSelected(); return; }
          store.pushUndo(); // 一次操作一次 undo; emit bump dataVersion (tick 事件重建)
          bm.hitObjects = bm.hitObjects.filter(o => o.id !== id);
          store.selected.delete(id);
          invalidatePath(id);
          store.emit();
        }}
        onWheel={(e) => {
          const bm = store.beatmap;
          if (!bm) return;
          // v718: 物件时间轴 Ctrl+滚轮改为调整节拍吸附细分 (stable 语义); 不再缩放时间轴
          if (matchesHotkeyWheel(e, 'beat-snap-wheel')) {
            const cur = store.beatSnap;
            const next = nextBeatSnapDivisor(cur, e.deltaY < 0);
            if (next !== cur) { store.beatSnap = next; store.emit(); }
            return;
          }
          if (matchesHotkeyWheel(e, 'timeline-zoom-wheel')) {
            // v358: 缩放时间轴 (stable 同款默认 Alt+滚轮, Ctrl+滚轮为第二默认键; 可改键)。
            // 滚轮量 → 刻度: 像素模式 100/刻度, 行模式 3 行/刻度; 上滚 (deltaY<0) = 放大
            const units = -(e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100);
            adjustTimelineZoom(units);
          } else {
            // v193: 滚轮走 store.wheelSeek (lazer 对齐: 刻度累积; 播放中不吸附大步长 + 轻量重定位, 暂停吸附 1/beatSnap)
            store.wheelSeek(e.deltaY, e.deltaMode);
          }
        }} />
      </UiControl>
      {/* v127: z-10 保证按钮浮在时间轴 canvas 最上层 — 波形/频谱切到「上层」时也不被遮挡;
          波形显示时加三个钮: 波形图/频谱图 + 背景/上层 + v135 关闭波形/频谱 */}
      <div className="absolute right-1 top-1 flex gap-1 z-10">
        {store.wavePanelOpen && (
          <>
            <UiControl id="timeline.top.wave-mode"><button data-wave="mode" className="px-1.5 text-xs rounded bg-emerald-500/40 text-white/85 hover:bg-emerald-500/60" title={t('timeline.wave_mode_title', 'Toggle waveform/spectrogram (shown on the timeline)')}
              onClick={() => store.setWaveMode(store.waveMode === 'wave' ? 'spectro' : 'wave')}>
              <UiIcon id="timeline.top.wave-mode"><AudioWaveform className="inline-block w-3 h-3 mr-0.5" /></UiIcon><UiText id="timeline.top.wave-mode" textKey={store.waveMode === 'wave' ? 'timeline.wave_mode_wave' : 'timeline.wave_mode_spectro'}>{store.waveMode === 'wave' ? 'Waveform' : 'Spectrogram'}</UiText>
            </button></UiControl>
            <UiControl id="timeline.top.wave-layer"><button data-wave="layer" className="px-1.5 text-xs rounded bg-emerald-500/40 text-white/85 hover:bg-emerald-500/60" title={t('timeline.wave_layer_title', 'Toggle waveform/spectrogram layer: timeline background / above timeline')}
              onClick={() => store.setWaveOnTop(!store.waveOnTop)}>
              <UiIcon id="timeline.top.wave-layer"><Layers className="inline-block w-3 h-3 mr-0.5" /></UiIcon><UiText id="timeline.top.wave-layer" textKey={store.waveOnTop ? 'timeline.wave_layer_top' : 'timeline.wave_layer_background'}>{store.waveOnTop ? 'On Top' : 'Background'}</UiText>
            </button></UiControl>
            {/* v135: 关闭波形/频谱 (同左侧栏「波形」开关, setWavePanelOpen 持久化记忆) */}
            <UiControl id="timeline.top.wave-close"><button data-wave="close" className="px-1.5 text-xs rounded bg-emerald-500/40 text-white/85 hover:bg-red-500/60 flex items-center" title={t('timeline.wave_close_title', 'Close waveform/spectrogram (re-enable via the Waveform toggle in the left sidebar)')}
              onClick={() => store.setWavePanelOpen(false)}><UiIcon id="timeline.top.wave-close"><X className="w-3.5 h-3.5" /></UiIcon></button></UiControl>
          </>
        )}
        {/* v63: 当前时间插入红/绿线 (默认值克隆生效点 — lazer ControlPointList.addNew) */}
        <UiControl id="timeline.top.add-red">
          <button data-tp-add="red" className="px-1.5 text-xs rounded bg-red-500/40 text-white/85 hover:bg-red-500/60" title={t('timeline.add_red_title', 'Insert a Timing Point at the current time (clones the active point defaults)')}
            onClick={() => { const bm = store.beatmap; if (bm) store.openTimingPointDialog('add', -1, defaultNewPoint(bm.timingPoints, Math.round(store.currentTime), true)); }}><UiText id="timeline.top.add-red" textKey="timeline.add_red">+Red</UiText></button>
        </UiControl>
        <UiControl id="timeline.top.add-green">
          <button data-tp-add="green" className="px-1.5 text-xs rounded bg-green-500/40 text-white/85 hover:bg-green-500/60" title={t('timeline.add_green_title', 'Insert an Inherited Timing Point at the current time (clones the active point defaults)')}
            onClick={() => { const bm = store.beatmap; if (bm) store.openTimingPointDialog('add', -1, defaultNewPoint(bm.timingPoints, Math.round(store.currentTime), false)); }}><UiText id="timeline.top.add-green" textKey="timeline.add_green">+Green</UiText></button>
        </UiControl>
        <UiControl id="timeline.top.zoom-in"><button className="px-1.5 text-xs rounded bg-black/50 text-white/70 hover:text-white" title={t('timeline.zoom_in_title', 'Zoom In (wheel binding: see Hotkey Settings)')}
          onClick={() => adjustTimelineZoom(2)}><UiIcon id="timeline.top.zoom-in"><ZoomIn className="w-3.5 h-3.5" /></UiIcon></button></UiControl>
        <UiControl id="timeline.top.zoom-out"><button className="px-1.5 text-xs rounded bg-black/50 text-white/70 hover:text-white" title={t('timeline.zoom_out_title', 'Zoom Out (wheel binding: see Hotkey Settings)')}
          onClick={() => adjustTimelineZoom(-2)}><UiIcon id="timeline.top.zoom-out"><ZoomOut className="w-3.5 h-3.5" /></UiIcon></button></UiControl>
      </div>
    </div>
  );
}

// 下方全局时间轴 + 播放控制
export function BottomTimeline({ onTestPlay }: { onTestPlay: () => void }) { // v390: 测试游玩按钮挪入底栏右下角 (lazer 布局)
  const t = useT();
  useEditor();
  usePlaybackFrame(); // v252: 播放中逐帧刷新左下角时间/百分比 (播放帧只 bump playbackFrameVersion, 不走 useEditor 的主 version, 原实现播放中时间静止不动)
  const ref = useRef<HTMLCanvasElement>(null);
  // v322 (F27): 左下角时间点击 → 输入框 (stable Jump to time); 非 null = 打开 (值为编辑中文本)
  const [jump, setJump] = useState<string | null>(null);

  useEffect(() => {
    const c = ref.current; if (!c) return;
    let raf = 0;
    // v245: 静态层缓存 — 下时间轴除播放头外全部内容 (半透明底/kiai 区/节拍刻度/红绿线/书签/预览点/中线/
    //   物件粉点) 只随谱面数据 (dataVersion) 与画布尺寸变, 原每帧全量重画 (1000 绿线 + 全曲拍点 +
    //   逐物件 arc, CDP 实测热点); 缓存到离屏位图, 键不变时每帧 1 次 drawImage + 播放头
    let layer: { key: string; c: HTMLCanvasElement } | null = null;
    const draw = () => {
      // v445: 测试游玩中暂停下时间轴绘制 (覆盖层全屏接管; 退出即恢复)
      if (store.testPlayOpen) { raf = requestAnimationFrame(draw); return; }
      const __pt0 = performance.now(); // v340: 渲染性能采样 (CDP 读 window.__perfTlB)
      const bm = store.beatmap;
      const g = c.getContext('2d')!;
      const r = zoomRect(c); // v217: 布局空间
      const { sx: dpr, sy } = fitCanvas(c, r); // v246: backing 取整 (v217 zoomDpr 分数比较致每帧重建位图)
      // v274: 每帧先清画布 (同上时间轴 — 静态层半透明, 不清帧会累积成不透明)
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(dpr, 0, 0, sy, 0, 0);
      if (bm) {
        const len = store.songLength();
        const x = (ms: number) => (ms / len) * r.width;
        const key = [store.getDataVersion(), c.width, c.height, Math.round(len)].join('|'); // v284: 半透明开关移除, 移出缓存 key
        if (!layer || layer.key !== key) {
          if (!layer) layer = { key, c: document.createElement('canvas') };
          layer.key = key;
          const lc = layer.c;
          if (lc.width !== c.width || lc.height !== c.height) { lc.width = c.width; lc.height = c.height; }
          const lg = lc.getContext('2d')!;
          lg.setTransform(1, 0, 0, 1, 0, 0);
          lg.clearRect(0, 0, lc.width, lc.height);
          lg.setTransform(dpr, 0, 0, sy, 0, 0); // v246: sy 与主画布一致 (取整后 sx/sy 微差)
          // v129: 半透明底 — 下时间轴为浮层, 能看到背后游玩的物件
          // v284: 半透明为唯一行为 (开关移除); v272: 开 alpha 0.4→0.15
          lg.fillStyle = 'rgba(16,16,24,0.15)'; // v272: 0.4→0.15; v284: 固定
          lg.fillRect(0, 0, r.width, r.height);
          // v155: stable 风格全局时间轴 —
          // kiai 橙区 (半高, 垂直居中于中线; v161) → 节拍刻度 (v158) → 红/绿 timing 线 (上半, 1px; v161) → 书签蓝线 (下半, 1px; v161)
          //   → 预览点黄线 (全高, 1px; v161) → 水平中线 (v159) → 物件粉点 (在线上, r=1; v159) → 白色播放头 (v158, 帧绘制)
          const mid = r.height * 0.5;
          const greens = bm.timingPoints.filter(tp => !tp.uninherited);
          lg.fillStyle = 'rgba(255,150,30,0.28)';
          lg.beginPath();
          for (let gi = 0; gi < greens.length; gi++) {
            const tp = greens[gi];
            if (!(tp.effects & 1)) continue; // effects bit0 = kiai
            const x0 = x(tp.time), x1 = x(greens[gi + 1]?.time ?? len);
            lg.rect(x0, mid / 2, Math.max(1, x1 - x0), mid); // v161: 半高且中心落在中线上 (y = h/4 ~ 3h/4); v245: kiai 区合批
          }
          lg.fill();
          // 节拍刻度 (v158: 对齐 stable — 每拍底部短刻度, 小节首拍更长更亮, 替代原秒刻度)
          // v245: 按 亮/暗 两级各合批一次 fill (原逐拍 fillStyle+fillRect)
          {
            const reds = bm.timingPoints.filter(tp => tp.uninherited);
            const rects: number[][] = [[], []]; // [0]=普通拍, [1]=小节首拍
            for (let ri = 0; ri < reds.length; ri++) {
              const rd = reds[ri];
              // v517: NaN/非正值红线不生成节拍, 避免无界 push 卡死主线程
              if (!Number.isFinite(rd.beatLength) || rd.beatLength <= 0 || !Number.isFinite(rd.time)) continue;
              const segEnd = reds[ri + 1]?.time ?? len;
              const meter = Math.max(1, rd.meter);
              for (let k = 0; ; k++) {
                const t = rd.time + k * rd.beatLength;
                if (t >= segEnd - 1e-6) break;
                rects[k % meter === 0 ? 1 : 0].push(t);
              }
            }
            for (let lv = 0; lv < 2; lv++) {
              if (!rects[lv].length) continue;
              lg.fillStyle = lv ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.25)';
              lg.beginPath();
              const h = lv ? 10 : 5;
              for (const t of rects[lv]) lg.rect(x(t), r.height - h, 1, h);
              lg.fill();
            }
          }
          // timing 点竖线 (红线 = BPM/拍号, 绿线 = SV/音效; v159: 只画中线上方; v161: 1px; v245: 红/绿各合批一次 fill)
          for (const wantRed of [true, false]) {
            lg.fillStyle = wantRed ? 'rgba(255,85,85,0.8)' : 'rgba(85,221,85,0.65)';
            lg.beginPath();
            for (const tp of bm.timingPoints) {
              if (tp.uninherited !== wantRed) continue;
              lg.rect(x(tp.time), 0, 1, mid);
            }
            lg.fill();
          }
          // 书签蓝线 (Ctrl+B 添加 / Ctrl+Shift+B 删除; v159: 只画中线下方; v161: 1px)
          lg.fillStyle = 'rgba(80,160,255,0.9)';
          for (const b of bm.editor.bookmarks) lg.fillRect(x(b), mid, 1, r.height - mid);
          // 预览点黄线 ([General] PreviewTime; v159: 中线上下全高; v161: 1px)
          if (bm.general.previewTime >= 0) {
            lg.fillStyle = 'rgba(255,220,60,0.9)';
            lg.fillRect(x(bm.general.previewTime), 0, 1, r.height);
          }
          // v159: 水平中线 (stable 样式 — 物件粉点都落在这根线上)
          lg.fillStyle = 'rgba(255,255,255,0.35)';
          lg.fillRect(0, mid, r.width, 1);
          // 物件粉点 (v155: 粉竖线改粉点; v158: 加亮 0.9; v159: 半径 1 且落在中线上, 对齐 stable)
          // v245: 合批为一条路径一次 fill (原逐物件 beginPath+arc+fill)
          lg.fillStyle = 'rgba(255,105,180,0.9)';
          lg.beginPath();
          for (const o of bm.hitObjects) lg.rect(x(o.time) - 1, mid - 1, 2, 2); // r=1 圆点 ≈ 2px 方块 (1px 级渲染无差)
          lg.fill();
        }
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(layer.c, 0, 0);
        g.restore();
        // 播放头 (v158: 对齐 stable — 白色竖线, 不再粉色填充已过区域)
        g.strokeStyle = '#ffffff'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x(store.currentTime), 0); g.lineTo(x(store.currentTime), r.height); g.stroke();
      } else {
        layer = null;
        // v129: 半透明底 — 下时间轴为浮层, 能看到背后游玩的物件
        // v284: 半透明为唯一行为 (开关移除); v272: 开 alpha 0.4→0.15
        g.fillStyle = 'rgba(16,16,24,0.15)'; // v272: 0.4→0.15; v284: 固定
        g.fillRect(0, 0, r.width, r.height);
      }
      recordDiagnosticSample('__perfTlB', performance.now() - __pt0); // v340: 渲染性能采样
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const seekFromEvent = (e: React.MouseEvent) => {
    const r = zoomRect(ref.current!); // v217: 布局空间
    store.seek(((zoomClientX(e.clientX) - r.left) / r.width) * store.songLength());
  };

  // v335b: lazer/stable 复制格式 "mm:ss:fff (combo号,...) - ..." → 跳转并按 combo 序号选中
  //   (对齐 lazer Editor.HandleTimestamp + OsuHitObjectComposer.SelectFromTimestamp:
  //   有选区描述时跳到时间戳之后首个物件; 序号 = combo 内 1-based 序号, 从时间戳起逐个向后匹配)
  const submitComboSelection = (text: string): boolean => {
    const m = /^\s*(?:(\d{1,3}):)?(\d{1,2})[:.](\d{1,3})\s*\((\d+(?:\s*,\s*\d+)*)\)\s*(?:-[\s\S]*)?$/.exec(text.trim());
    if (!m) return false;
    const t = (m[1] ? parseInt(m[1]) : 0) * 60000 + parseInt(m[2]) * 1000 + parseInt(m[3]);
    const nums = m[4].split(',').map(s => parseInt(s.trim()));
    const bm = store.beatmap;
    if (!bm) { store.seek(t); return true; }
    const combos = computeCombos(bm);
    const next = bm.hitObjects.find(o => o.time >= t); // lazer: 有选区时 seek 到时间戳之后首个物件
    store.seek(next ? next.time : t);
    const ids: number[] = [];
    let remaining = bm.hitObjects.filter(o => o.time >= t);
    for (const n of nums) {
      const cur = remaining.find(o => (combos.get(o.id)?.index ?? 1) === n);
      if (!cur) continue;
      ids.push(cur.id);
      remaining = remaining.filter(o => o !== cur && o.time >= cur.time);
    }
    if (ids.length) store.select(ids); // 选中复制的物件
    return true;
  };

  // v335: 跳转提交 — 物件文本 (lazer 纯物件行 / stable "mm:ss:ms (行)") → 跳转首个时间点并选中对应物件;
  //   否则按时间解析 (mm:ss:ms / 纯 ms)。返回 true = 已按物件文本处理。
  const submitJumpObjects = (text: string): boolean => {
    if (submitComboSelection(text)) return true; // v335b: lazer/stable 组合号格式优先
    const list = parseClipboardObjects(text);
    if (!list) return false;
    const bm = store.beatmap;
    const t0 = Math.min(...list.map(e => e.time));
    if (bm) {
      const ids: number[] = [];
      for (const e of list) {
        if (Number.isNaN(e.x)) continue; // 仅时间戳, 无坐标不参与选中
        const exact = bm.hitObjects.filter(o => Math.abs(o.time - e.time) <= 1 && Math.abs(o.x - e.x) <= 2 && Math.abs(o.y - e.y) <= 2);
        const pool = exact.length ? exact : bm.hitObjects.filter(o => Math.abs(o.time - e.time) <= 1); // 坐标不匹配退回仅按时间
        for (const o of pool) if (!ids.includes(o.id)) ids.push(o.id);
      }
      if (ids.length) store.select(ids); // 选中复制的物件 (stable 行为)
    }
    store.seek(t0); // 跳转到起始时间点
    return true;
  };

  // v390: 当前时间的 BPM (当前生效红线 60000/beatLength, 取整; 无谱面不显示) — lazer 底栏左侧同款
  const bmNow = store.beatmap;
  const bpmNow = bmNow ? Math.round(60000 / timingAt(bmNow.timingPoints, store.currentTime).red.beatLength) : null;

  return (
    <UiControl id="timeline.bottom.panel">
    <div className="flex items-stretch gap-2 h-20 px-2 py-1.5" style={{ background: 'rgba(21,21,32,0.1)' }}>{/* v129: 背景半透明; v271: 0.4→0.25; v272: →0.1 (仍遮挡物件); v284: 固定 (开关移除) */}
      {/* v155: 左侧当前时间 + 进度百分比 (stable 底部时间轴样式; 原右侧时间显示移到此处);
          v390: lazer 底栏布局 — 大号时间 (stableTimestamp mm:ss:fff), 下方紫色进度% + 黄色当前 BPM */}
      <div className="flex flex-col justify-center shrink-0 font-mono text-xs leading-4 select-none w-fit min-w-24" data-bottom-time>{/* v390-4: 容器宽随时间文字收缩 (w-fit), 下行 justify-between 的 BPM 右缘 = 时间右缘 (原固定 w-28 比文字宽, 差值全在右缘) */}
        {/* v322 (F27): 点击时间 → stable Jump to time 输入框 (Enter 跳转 / Esc·失焦关闭; 打开即全选, 可直接 Ctrl+C 复制 "mm:ss:ms");
            v335: 支持纯 ms 数字; 粘贴复制的物件文本 (lazer/stable 两种格式) → 跳转起始时间并选中对应物件 */}
        {jump === null ? (
          <UiControl id="timeline.bottom.jump-time">
            <span className="text-white/85 text-xl font-bold leading-6 cursor-pointer hover:text-cyan-300" data-jump-open
              title={t('timeline.jump_title', 'Click to enter a time to jump to (mm:ss:ms or plain milliseconds); you can also paste copied object text to jump to its start time and select the objects')}
              onClick={() => setJump(stableTimestamp(store.currentTime))}>{stableTimestamp(store.currentTime)}</span>
          </UiControl>
        ) : (
          <UiControl id="timeline.bottom.jump-input"><input autoFocus data-jump-input value={jump}
            className="w-24 -ml-1 bg-black/60 border border-cyan-400/50 rounded px-1 text-cyan-200 font-mono text-xs outline-none"
            onChange={e => setJump(e.target.value)}
            onFocus={e => e.target.select()}
            onBlur={() => setJump(null)}
            onPaste={e => {
              // v335: 单行 input 粘贴多行文本会被浏览器吃掉换行 — 从 clipboardData 自取原文,
              // 若解析为物件文本则立即跳转+选中并关闭; 否则走默认粘贴 (普通时间文本)
              const text = e.clipboardData?.getData('text') ?? '';
              if (submitJumpObjects(text)) { e.preventDefault(); setJump(null); }
            }}
            onKeyDown={e => {
              e.stopPropagation(); // 输入框内按键不触发全局快捷键
              if (e.key === 'Enter') { if (!submitJumpObjects(jump)) { const t = parseJumpTime(jump); if (t !== null) store.seek(t); } setJump(null); }
              else if (e.key === 'Escape') setJump(null);
            }} /></UiControl>
        )}
        <div className="flex items-center justify-between w-full text-[11px]">{/* v390-3: BPM 右缘对齐上方时间右缘 (% 居左, BPM 居右) */}
          <span className="text-purple-400">{store.songLength() > 0 ? Math.round(store.currentTime / store.songLength() * 100) : 0}%</span>{/* v390-2: 整数百分比 (对齐 lazer 截图) */}
          {bpmNow !== null && <span className="text-yellow-400 font-bold" data-bottom-bpm>{bpmNow} BPM</span>}{/* v390: 当前时间 BPM */}
        </div>
      </div>
      <UiControl id="timeline.bottom.canvas"><canvas ref={ref} className="flex-1 cursor-pointer rounded border border-white/10"
        onMouseDown={(e) => { if (!store.canvasDragging) seekFromEvent(e); }} // 画布拖拽经过时不 seek
        onMouseMove={(e) => !store.canvasDragging && e.buttons === 1 && seekFromEvent(e)}
        onWheel={(e) => {
          // v193: 滚轮走 store.wheelSeek (与游玩区/上时间轴同一入口; 原为固定 len/40 与细分无关, v179 起网格步进)
          store.wheelSeek(e.deltaY, e.deltaMode);
        }} /></UiControl>
      <div className="flex items-stretch gap-2 shrink-0">
        {/* v390: lazer 底栏布局 — 圆形播放钮在倍速左侧; 「回到开头」按钮删除 (v1338 原 Square 钮);
            v256 低调配色意图保留 (非亮色填充) */}
        <UiControl id="timeline.bottom.play">
          <button onClick={() => store.togglePlay()} className="self-center w-9 h-9 rounded-full border-2 border-white/70 hover:border-white hover:bg-white/10 flex items-center justify-center text-white" title={t('timeline.play_title', 'Space')}>
            {store.playing
              ? <UiIcon id="timeline.bottom.play" state="active"><Pause className="w-4 h-4" fill="currentColor" /></UiIcon>
              : <UiIcon id="timeline.bottom.play"><Play className="w-4 h-4 ml-0.5" fill="currentColor" /></UiIcon>}
          </button>
        </UiControl>
        {/* 倍速 (编辑器右侧栏, 25/50/75/100%, 激活加粗)
            v385: 编辑器倍速固定变速不变调 (signalsmith-stretch 保时音高拉伸,
            对齐 lazer 编辑器 PlaybackControl Tempo 语义); v382 的 sinc 变调引擎
            保留给测试游玩 DT/HT (Frequency 语义, 无编辑器 UI 入口) */}
        {/* v390-2: 倍速控件对齐 lazer 截图 — 无边框纯文本页签 (激活白色加粗, 其余半透);
            v390-3: 标签「播放速度」左缘与下方 25% 页签左缘对齐 (items-start) */}
        <UiControl id="timeline.bottom.speed"><div className="flex flex-col items-start justify-center gap-1 px-2" title={t('timeline.speed_title', 'Playback speed (tempo-preserving stretch, lazer-editor-like)')}>
          <span className="text-[10px] text-white/45 leading-3"><UiText id="timeline.bottom.speed" textKey="timeline.speed_label">Speed</UiText></span>
          <div className="flex items-baseline gap-3">
            {[0.25, 0.5, 0.75, 1].map(v => (
              <UiControl key={v} id={`timeline.bottom.speed.${v * 100}`}>
                <button data-speed-input={v} onClick={() => store.setRate(v)}
                  className={`text-[12px] ${store.playbackRate === v
                    ? 'font-bold text-white'
                    : 'text-white/45 hover:text-white/85'}`}>
                  {v * 100}%
                </button>
              </UiControl>
            ))}
          </div>
        </div></UiControl>
        {/* v390: 测试游玩按钮挪到右下角 (lazer 黄色全高按钮; 原在页签栏, F5 快捷键不变) */}
        <UiControl id="timeline.bottom.test-play">
          <button onClick={onTestPlay} data-testplay-btn
            className="self-stretch px-6 flex items-center bg-yellow-400 hover:bg-yellow-300 text-black text-base font-bold rounded-sm"
            title={t('app.test_play_title', 'Test play (F5): play the beatmap from 3s before the current time, Esc returns to the editor')}>
            <UiText id="timeline.bottom.test-play" textKey="app.test_play">Test Play</UiText>
          </button>
        </UiControl>
      </div>
    </div>
    </UiControl>
  );
}

// v45: 右上角选区信息 — 选中首件 (按时间) 坐标 + 前/后间距倍率 (单位同锁定间距 1x,
// 与上方时间轴同行, 见 App.tsx 布局)
export function SelectionInfoPanel() {
  const t = useT();
  useEditor();
  const bm = store.beatmap;
  const [xyEdit, setXyEdit] = useState<{ kind: 'node' | 'object'; text: string } | null>(null);
  const [idxEdit, setIdxEdit] = useState<string | null>(null);
  const cancelEditRef = useRef(false);
  const info = bm ? selectionSpacingInfo(bm, store.selected) : null;
  // v145: 无选区且有放置预览幽灵时, 实时显示预览间距 (time 取 currentTime, 与 snapPlacement 放置公式同源);
  // 拖动选中物件时 info 分支因 EditorCanvas 拖动末尾 emitSelection 而实时刷新
  const pv = !info && bm && store.placementPreview ? previewSpacingInfo(bm, store.placementPreview, store.currentTime) : null;

  // v728: 单个滑条点选择 (红锚点重复对算一个逻辑点) — 记录逻辑编号/总数与前后距离
  let singleNode: {
    objId: number; ctrl: { x: number; y: number }[]; group: number[];
    index: number; total: number; prevDist: number | null; nextDist: number | null; x: number; y: number;
  } | null = null;
  // v268: 节点信息改首末距离 (跨滑条时按物件时间排序取两端)
  let nodeInfo: { count: number; firstIdx: number; prevDist: number | null; lastIdx: number; nextDist: number | null; x: number | null; y: number | null } | null = null;
  if (bm && store.nodeSelectionCount) {
    const groups: { objId: number; time: number; ctrl: { x: number; y: number }[]; idxs: number[] }[] = [];
    for (const [objId, idxs] of store.selectedNodes) {
      const o = bm.hitObjects.find(x => x.id === objId);
      if (!o || o.type !== 'slider') continue;
      groups.push({ objId, time: o.time, ctrl: [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])], idxs: [...idxs].sort((a, b) => a - b) });
    }
    if (groups.length) {
      groups.sort((a, b) => a.time - b.time);
      const dist = (c: { x: number; y: number }[], a: number, b: number) =>
        c[a] && c[b] ? Math.round(Math.hypot(c[a].x - c[b].x, c[a].y - c[b].y)) : null;
      const gf = groups[0], gl = groups[groups.length - 1];
      const firstIdx = gf.idxs[0], lastIdx = gl.idxs[gl.idxs.length - 1];
      if (groups.length === 1 && gf.idxs.length) {
        const anchorGroups = logicalAnchorGroups(gf.ctrl);
        const hit = anchorGroups.find(g => gf.idxs.every(i => g.includes(i)));
        if (hit) {
          const lo = hit[0], hi = hit[hit.length - 1];
          const logical = logicalAnchorAt(gf.ctrl, lo);
          const pt = gf.ctrl[lo];
          singleNode = {
            objId: gf.objId, ctrl: gf.ctrl, group: hit,
            index: logical?.index ?? 1, total: logical?.total ?? anchorGroups.length,
            prevDist: dist(gf.ctrl, lo - 1, lo), nextDist: dist(gf.ctrl, hi, hi + 1),
            x: Math.round(pt.x), y: Math.round(pt.y),
          };
        }
      }
      nodeInfo = {
        count: groups.reduce((n, g) => n + g.idxs.length, 0),
        firstIdx, prevDist: dist(gf.ctrl, firstIdx - 1, firstIdx),
        lastIdx, nextDist: dist(gl.ctrl, lastIdx, lastIdx + 1),
        x: singleNode?.x ?? null, y: singleNode?.y ?? null,
      };
    }
  }
  // v415: 拖拽中的滑条锚点 (Ctrl 单点拖) — 最高优先级显示被拖节点实时坐标
  let dragPt: { idx: number; x: number; y: number; total: number } | null = null;
  if (bm && store.activeNodeDrag) {
    const ho = bm.hitObjects.find(x => x.id === store.activeNodeDrag!.objId);
    if (ho && ho.type === 'slider') {
      const ctrl = [{ x: ho.x, y: ho.y }, ...(ho.curvePoints ?? [])];
      const pt = ctrl[store.activeNodeDrag!.idx];
      if (pt) {
        const logical = logicalAnchorAt(ctrl, store.activeNodeDrag!.idx);
        dragPt = { idx: logical?.index ?? store.activeNodeDrag!.idx + 1, x: Math.round(pt.x), y: Math.round(pt.y), total: logical?.total ?? ctrl.length };
      }
    }
  }
  // v381/v728: hover 滑条锚点信息 — 优先于已选中节点信息, 光标移到其他滑条点时显示该点详情
  let hoverPt: { idx: number; x: number; y: number; total: number } | null = null;
  if (!dragPt && bm && store.hoverNode) {
    const ho = bm.hitObjects.find(x => x.id === store.hoverNode!.objId);
    if (ho && ho.type === 'slider') {
      const ctrl = [{ x: ho.x, y: ho.y }, ...(ho.curvePoints ?? [])];
      const pt = ctrl[store.hoverNode!.idx];
      if (pt) {
        const logical = logicalAnchorAt(ctrl, store.hoverNode!.idx);
        hoverPt = { idx: logical?.index ?? store.hoverNode!.idx + 1, x: Math.round(pt.x), y: Math.round(pt.y), total: logical?.total ?? ctrl.length };
      }
    }
  }
  // v728: 其他物件 (圆/滑条头) 的 x,y 在唯一选中时也可直接编辑
  const singleObj = bm && store.selected.size === 1 ? bm.hitObjects.find(o => store.selected.has(o.id)) ?? null : null;
  const xyValue = xyEdit?.kind === 'node' && singleNode ? { x: singleNode.x, y: singleNode.y }
    : xyEdit?.kind === 'object' && singleObj ? { x: Math.round(singleObj.x), y: Math.round(singleObj.y) } : null;
  const startXyEdit = (kind: 'node' | 'object') => {
    if (kind === 'node' && singleNode) setXyEdit({ kind, text: `${singleNode.x},${singleNode.y}` });
    else if (kind === 'object' && singleObj) setXyEdit({ kind, text: `${Math.round(singleObj.x)},${Math.round(singleObj.y)}` });
  };
  const commitXyEdit = () => {
    const e = xyEdit;
    if (!e) return;
    if (cancelEditRef.current) { cancelEditRef.current = false; setXyEdit(null); return; }
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(e.text);
    if (m) {
      const x = parseFloat(m[1]), y = parseFloat(m[2]);
      if (e.kind === 'node') store.setSelectedNodePosition(x, y);
      else store.setSelectedObjectPosition(x, y);
    }
    setXyEdit(null);
  };
  const selectAnchor = (target: number) => {
    if (!singleNode) return;
    const group = anchorGroupAt(singleNode.ctrl, target);
    if (!group) return;
    store.setSelectedNodes(group.map(i => [singleNode!.objId, i] as [number, number]));
  };
  const commitIndexEdit = () => {
    if (cancelEditRef.current) { cancelEditRef.current = false; setIdxEdit(null); return; }
    if (idxEdit !== null && singleNode) {
      const n = parseInt(idxEdit, 10);
      if (Number.isFinite(n)) selectAnchor(Math.max(1, Math.min(singleNode.total, n)));
    }
    setIdxEdit(null);
  };
  const xyInput = (
    <input data-sel-xy-input autoFocus value={xyEdit?.text ?? ''} onChange={e => setXyEdit(x => x ? { ...x, text: e.target.value } : x)}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        else if (e.key === 'Escape') { e.preventDefault(); cancelEditRef.current = true; e.currentTarget.blur(); }
      }}
      onBlur={commitXyEdit}
      className="w-24 bg-black/50 border border-white/20 rounded px-1 text-right text-white tabular-nums" />
  );
  return (
    <UiControl id="timeline.selection-info"><div className="w-40 shrink-0 border-l border-white/10 flex flex-col items-end justify-center px-2 font-mono text-[11px] leading-5 text-white/85 select-none whitespace-nowrap" style={{ background: 'rgba(12,12,17,0.15)' }}>
      {dragPt ? (
        <>
          <div className="text-white/60">{t('timeline.hover_node', 'Slider Point #{i}/{n}', { i: dragPt.idx, n: dragPt.total })}</div>
          <div>x:{dragPt.x} y:{dragPt.y}</div>
        </>
      ) : hoverPt && !xyEdit && idxEdit === null ? (
        <>
          <div className="text-white/60">{t('timeline.hover_node', 'Slider Point #{i}/{n}', { i: hoverPt.idx, n: hoverPt.total })}</div>
          <div>x:{hoverPt.x} y:{hoverPt.y}</div>
        </>
      ) : singleNode ? (
        <>
          <div className="group flex items-center gap-1" data-sel-node-nav
            onWheel={e => { e.preventDefault(); e.stopPropagation(); selectAnchor(singleNode!.index + (e.deltaY > 0 ? 1 : -1)); }}>
            <button type="button" data-sel-node-prev disabled={singleNode.index <= 1} onClick={() => selectAnchor(singleNode.index - 1)}
              title={t('timeline.prev_slider_point', 'Previous slider point')}
              className="opacity-0 group-hover:opacity-100 disabled:opacity-0 text-white/60 hover:text-white transition-opacity"><ChevronLeft className="w-3.5 h-3.5" /></button>
            {idxEdit !== null ? (
              <input data-sel-node-index-input autoFocus value={idxEdit} onChange={e => setIdxEdit(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
                  else if (e.key === 'Escape') { e.preventDefault(); cancelEditRef.current = true; e.currentTarget.blur(); }
                }}
                onBlur={commitIndexEdit}
                className="w-10 bg-black/50 border border-white/20 rounded px-1 text-center text-white" />
            ) : (
              <button type="button" data-sel-node-index onClick={() => setIdxEdit(String(singleNode.index))}
                title={t('timeline.edit_node_index_tip', 'Click to type a slider point number')} className="text-white/60 hover:text-white">
                {t('timeline.hover_node', 'Slider Point #{i}/{n}', { i: singleNode.index, n: singleNode.total })}
              </button>
            )}
            <button type="button" data-sel-node-next disabled={singleNode.index >= singleNode.total} onClick={() => selectAnchor(singleNode.index + 1)}
              title={t('timeline.next_slider_point', 'Next slider point')}
              className="opacity-0 group-hover:opacity-100 disabled:opacity-0 text-white/60 hover:text-white transition-opacity"><ChevronRight className="w-3.5 h-3.5" /></button>
          </div>
          {xyEdit?.kind === 'node' && xyValue ? xyInput : (
            <button type="button" data-sel-xy onClick={() => startXyEdit('node')} title={t('timeline.edit_xy_tip', 'Click to edit x,y')} className="hover:text-white">x:{singleNode.x} y:{singleNode.y}</button>
          )}
          <div className="text-white/60">{t('timeline.node_first', 'First #{i} ←', { i: singleNode.index })} <span className="text-cyan-300">{singleNode.prevDist === null ? '—' : `${singleNode.prevDist}px`}</span></div>
          <div className="text-white/60">{t('timeline.node_last', 'Last #{i} →', { i: singleNode.index })} <span className="text-cyan-300">{singleNode.nextDist === null ? '—' : `${singleNode.nextDist}px`}</span></div>
        </>
      ) : nodeInfo ? (
        <>
          <div className="text-white/60">{t('timeline.slider_nodes', 'Slider Points ×{n}', { n: nodeInfo.count })}</div>
          {nodeInfo.x !== null && <div>x:{nodeInfo.x} y:{nodeInfo.y}</div>}
          <div className="text-white/60">{t('timeline.node_first', 'First #{i} ←', { i: nodeInfo.firstIdx })} <span className="text-cyan-300">{nodeInfo.prevDist === null ? '—' : `${nodeInfo.prevDist}px`}</span></div>
          <div className="text-white/60">{t('timeline.node_last', 'Last #{i} →', { i: nodeInfo.lastIdx })} <span className="text-cyan-300">{nodeInfo.nextDist === null ? '—' : `${nodeInfo.nextDist}px`}</span></div>
        </>
      ) : info ? (
        <>
          {xyEdit?.kind === 'object' && xyValue ? xyInput : (
            singleObj ? <button type="button" data-sel-xy onClick={() => startXyEdit('object')} title={t('timeline.edit_xy_tip', 'Click to edit x,y')} className="hover:text-white">x:{info.x} y:{info.y}</button>
              : <div>x:{info.x} y:{info.y}</div>
          )}
          {/* v55: 倍率后括号附原始 osu 像素距离, 如 0.00x(0px) */}
          <div className="text-white/60">Prev: <span className="text-cyan-300">{info.prev === null ? '—' : `${info.prev.toFixed(2)}x(${info.prevPx}px)`}</span></div>
          <div className="text-white/60">Next: <span className="text-cyan-300">{info.next === null ? '—' : `${info.next.toFixed(2)}x(${info.nextPx}px)`}</span></div>
        </>
      ) : pv ? (
        <>
          <div>x:{pv.x} y:{pv.y}</div>
          <div className="text-white/60">Prev: <span className="text-cyan-300">{pv.prev === null ? '—' : `${pv.prev.toFixed(2)}x(${pv.prevPx}px)`}</span></div>
          <div className="text-white/60">Next: <span className="text-white/30">—</span></div>
        </>
      ) : (
        <div className="text-white/30">{t('timeline.no_selection', 'No Object Selected')}</div>
      )}
    </div></UiControl>
  );
}
