// v712: 一键对齐全部 (新语义)
//   - 物件起点固定对齐到 1/48 拍 (不使用当前 BeatSnapDivisor)
//   - 转盘终点对齐到当前节拍细分网格 (1/16、1/12 等)
//   - 滑条尾对齐到当前节拍细分网格: 不改滑条长度, 在滑条头自动计算/写入/更新绿线 SV
//   - timing 点 (红/绿线时间) 不移动; 原有对齐检测只检查物件起点、转盘终点与滑条尾
//   - 检测与执行使用同一公式; applyAlignment 一次完成后由 store 统一 pushUndo / emit
// v714:
//   - 滑条头时刻上的绿线随头部一起迁移到新时刻: 否则头部左移后会读到上一条绿线,
//     滑条速度在尾部重算前就改变, 尾部可能多移一整格; 旧绿线也会悬空在原时刻
import type { Beatmap, HitObject, TimingPoint } from './model';
import { sliderVelocityAt, snapAcrossRedLine, timingAt } from './parser';
import { effectivePointAt, snapTimeToRedBeat } from './timingEdit';
import { stableMs, compareTimingPoints } from './stableTime'; // v718: stable 整数毫秒口径
import { sliderLengthSnapDivisor } from './sliderPath'; // v729: 滑条尾对齐与 Alt 拖尾同用滑条长度细分

/** 物件起点的固定对齐细分: 1/48 拍 */
export const OBJECT_ALIGN_DIVISOR = 48;

export interface AlignmentReport {
  beatSnap: number;
  objects: number;   // 起点不在 1/48 网格上的物件数
  spinnerEnds: number; // 终点未对齐到节拍网格的转盘数
  sliders: number;   // 尾部未对齐到节拍网格 (可调整 SV) 的滑条数
  aligned: boolean;
}

export interface AlignmentCounts {
  objects: number;
  spinnerEnds: number;
  sliders: number;
  greenLines: number; // 新增或更新 SV 的绿线数
}

const TIME_EPS = 1e-4;
const near = (a: number, b: number, eps = TIME_EPS) => Math.abs(a - b) <= eps;

/** 有效红线列表 (按时间排序, 只含可用于节拍网格的条目) */
function validReds(points: TimingPoint[]): TimingPoint[] {
  return points.filter(p => p.uninherited && Number.isFinite(p.time) && p.beatLength > 0)
    .sort((a, b) => a.time - b.time);
}

/** 把时间对齐到生效红线的节拍网格 (跨红线就近规则与 timingResnap 一致) */
export function alignedObjectTime(points: TimingPoint[], time: number, beatSnap: number): number {
  const red = effectivePointAt(points, time, true);
  if (!red || !(red.beatLength > 0) || !(beatSnap > 0)) return time;
  return snapAcrossRedLine(points, time, snapTimeToRedBeat(red, time, beatSnap));
}

/** 滑条自然尾时间 (按滑条头生效的 SV; 与播放/星级/嵌套音效同一公式) */
export function sliderTailTime(bm: Beatmap, o: HitObject): number {
  const len = o.length ?? 0;
  const slides = o.slides ?? 1;
  if (!(len > 0) || !(slides > 0)) return o.time;
  const vel = sliderVelocityAt(bm.timingPoints, o.time, bm.difficulty.sliderMultiplier);
  if (!(vel > 0) || !Number.isFinite(vel)) return o.time;
  return o.time + (len / vel) * slides;
}

/** 把滑条尾对齐到目标节拍网格所需的 SV (返回绿线 beatLength; null = 无法用 SV 调整) */
function requiredGreenBeatLength(bm: Beatmap, o: HitObject, targetTail: number): number | null {
  const len = o.length ?? 0;
  const slides = o.slides ?? 1;
  const { red } = timingAt(bm.timingPoints, o.time);
  const sm = bm.difficulty.sliderMultiplier;
  const duration = targetTail - o.time;
  // 滑条时长 = 长度 × 重复段数 × 红线拍长 / (100 × SliderMultiplier × SV)
  if (!(len > 0) || !(slides > 0) || !(sm > 0) || !(red.beatLength > 0) || !(duration > 0)) return null;
  const sv = (len * slides * red.beatLength) / (100 * sm * duration);
  if (!(sv > 0) || !Number.isFinite(sv) || sv < 1e-4 || sv > 1e4) return null;
  return -100 / sv;
}

/** 用给定 SV 计算滑条尾 (不修改 timing 点; 同一头时刻的多个滑条共用一条绿线时用于验证) */
function tailWithSv(bm: Beatmap, o: HitObject, sv: number): number | null {
  const len = o.length ?? 0;
  const slides = o.slides ?? 1;
  const { red } = timingAt(bm.timingPoints, o.time);
  const sm = bm.difficulty.sliderMultiplier;
  if (!(len > 0) || !(slides > 0) || !(sm > 0) || !(red.beatLength > 0) || !(sv > 0)) return null;
  return o.time + (len * slides * red.beatLength) / (100 * sm * sv);
}

function sliderTailAligned(bm: Beatmap, o: HitObject, beatSnap: number): boolean {
  const tail = sliderTailTime(bm, o);
  // v729: 与 Alt 拖滑条尾同一细分口径 (开启滑条长度 1/2 细分时同样 ×2), 避免校准与手动拖动结果不一致
  const divisor = sliderLengthSnapDivisor(beatSnap);
  // v718: 对象/滑条尾落在同一整数毫秒即视为对齐 (stable 旧格式粒度)
  return stableMs(tail) === stableMs(alignedObjectTime(bm.timingPoints, tail, divisor));
}

/**
 * 同一滑条头时刻的多个滑条共用一条绿线:
 *   已全部对齐 → { aligned:true, beatLength:null }
 *   可同时对齐 → { aligned:false, beatLength:共同绿线 beatLength }
 *   长度不同导致无法共用 → { aligned:false, beatLength:null } (检测忽略, 反复点击不再来回改写)
 */
function sliderGroupState(bm: Beatmap, group: readonly HitObject[], beatSnap: number): { aligned: boolean; beatLength: number | null } {
  const divisor = sliderLengthSnapDivisor(beatSnap); // v729: 尾对齐统一滑条长度细分
  if (group.every(o => sliderTailAligned(bm, o, beatSnap))) return { aligned: true, beatLength: null };
  const candidates: number[] = [];
  for (const o of group) {
    const tail = sliderTailTime(bm, o);
    const target = alignedObjectTime(bm.timingPoints, tail, divisor);
    const bl = requiredGreenBeatLength(bm, o, target);
    if (bl !== null) candidates.push(bl);
  }
  for (const beatLength of candidates) {
    const sv = -100 / beatLength;
    if (!(sv > 0) || !Number.isFinite(sv)) continue;
    const allAlign = group.every(o => {
      const tail = tailWithSv(bm, o, sv);
      return tail !== null && stableMs(tail) === stableMs(alignedObjectTime(bm.timingPoints, tail, divisor));
    });
    if (allAlign) return { aligned: false, beatLength };
  }
  return { aligned: false, beatLength: null };
}

/** 按滑条头时刻分组 (同一时刻多个滑条共用一条绿线 SV) */
function sliderGroups(bm: Beatmap): HitObject[][] {
  const groups = new Map<string, HitObject[]>();
  for (const o of bm.hitObjects) {
    if (o.type !== 'slider') continue;
    const key = o.time.toFixed(4);
    const g = groups.get(key);
    if (g) g.push(o); else groups.set(key, [o]);
  }
  return [...groups.values()].sort((a, b) => a[0]!.time - b[0]!.time);
}

/** 在滑条头写入/更新绿线 SV (克隆当前生效点的采样/音量等字段) */
function setGreenAt(bm: Beatmap, time: number, beatLength: number): void {
  // v718: 同一整数毫秒的已有绿线视为同一条, 避免 alignAll 在 .692 处新建而与整数毫秒旧绿线重复;
  //   时间归到目标头的同一时刻, 保证滑条在目标时刻能读到该 SV。
  const existing = bm.timingPoints.find(p => !p.uninherited && stableMs(p.time) === stableMs(time));
  if (existing) {
    existing.beatLength = beatLength;
    existing.time = time;
    bm.timingPoints.sort(compareTimingPoints);
    return;
  }
  const { green, red } = timingAt(bm.timingPoints, time);
  const base = green ?? red;
  const np: TimingPoint = {
    ...base,
    time,
    uninherited: false,
    beatLength,
  };
  bm.timingPoints.push(np);
  bm.timingPoints.sort(compareTimingPoints); // v718: 同刻红线在前, 绿线 SV 才能生效
}

/** 统计滑条尾未对齐当前节拍网格的滑条数 (无法共用 SV 的组不计) */
function countSliderTails(bm: Beatmap, beatSnap: number): number {
  let count = 0;
  for (const group of sliderGroups(bm)) {
    const state = sliderGroupState(bm, group, beatSnap);
    if (state.aligned || state.beatLength === null) continue;
    count += group.filter(o => !sliderTailAligned(bm, o, beatSnap)).length;
  }
  return count;
}

/**
 * v714: 滑条头在起点吸附中移动时, 把恰好位于旧头时刻的绿线一起移到新头时刻。
 *   - 只迁移绿线 (SV), 红线不移动
 *   - 同一新时刻若有多条线 (迁来的或原本就在), 保留迁移前最后生效的那条
 *   - 返回是否发生迁移
 */
export function migrateSliderHeadGreenLines(
  bm: Beatmap,
  headMoves: { oldTime: number; newTime: number }[],
): boolean {
  const moves = headMoves.filter(m => !near(m.oldTime, m.newTime));
  if (!moves.length) return false;
  type Migrated = { p: TimingPoint; oldTime: number; newTime: number; order: number };
  const migrated: Migrated[] = [];
  bm.timingPoints.forEach((p, i) => {
    if (p.uninherited) return;
    const move = moves.find(m => near(m.oldTime, p.time))
      ?? moves.find(m => stableMs(m.oldTime) === stableMs(p.time)); // v718: 1ms 内旧绿线也跟随滑条头
    if (!move) return;
    migrated.push({ p, oldTime: move.oldTime, newTime: move.newTime, order: i });
    p.time = move.newTime;
  });
  if (!migrated.length) return false;
  const winners = new Map<string, Migrated>();
  for (const m of migrated) {
    const key = m.newTime.toFixed(6);
    const cur = winners.get(key);
    if (!cur || m.oldTime > cur.oldTime + 1e-9
      || (Math.abs(m.oldTime - cur.oldTime) <= 1e-9 && m.order > cur.order)) winners.set(key, m);
  }
  const remove = new Set<TimingPoint>();
  for (const win of winners.values()) {
    for (const p of bm.timingPoints) {
      if (p.uninherited || p === win.p || stableMs(p.time) !== stableMs(win.newTime)) continue;
      remove.add(p);
    }
  }
  if (remove.size) bm.timingPoints = bm.timingPoints.filter(p => !remove.has(p));
  bm.timingPoints.sort(compareTimingPoints); // v718: 迁移后的绿线排在目标时刻红线之后
  return true;
}

/** 只读检测: 物件起点 (1/48) / 转盘终点 (当前节拍细分) / 滑条尾 (当前节拍细分, 用 SV 对齐) */
export function analyzeAlignment(bm: Beatmap, beatSnap: number): AlignmentReport {
  const out: AlignmentReport = { beatSnap, objects: 0, spinnerEnds: 0, sliders: 0, aligned: true };
  if (!(beatSnap > 0)) return out;
  if (!validReds(bm.timingPoints).length) return out; // 没有红线时没有可用的节拍网格

  // 物件起点: 固定 1/48 拍
  for (const o of bm.hitObjects) {
    if (stableMs(o.time) !== stableMs(alignedObjectTime(bm.timingPoints, o.time, OBJECT_ALIGN_DIVISOR))) out.objects++;
  }

  // 转盘终点: 当前节拍细分; 太短无法对齐时按 1 tick 计算
  for (const o of bm.hitObjects) {
    if (o.type !== 'spinner' || o.endTime === undefined) continue;
    const endTarget = alignedObjectTime(bm.timingPoints, o.endTime, beatSnap);
    const start = stableMs(alignedObjectTime(bm.timingPoints, o.time, OBJECT_ALIGN_DIVISOR));
    const minEnd = nextBeatAfter(bm, start, beatSnap);
    if (stableMs(o.endTime) !== stableMs(endTarget) || stableMs(endTarget) <= start + TIME_EPS || stableMs(endTarget) < stableMs(minEnd) - TIME_EPS) out.spinnerEnds++;
  }

  // 滑条尾: 当前节拍细分; 无法调整/同一时刻无法共用 SV 的组视为已对齐, 避免按钮无法消失
  out.sliders = countSliderTails(bm, beatSnap);

  out.aligned = out.objects === 0 && out.spinnerEnds === 0 && out.sliders === 0;
  return out;
}

/** v715: 只读检测物件尾 (转盘终点 / 滑条尾), 以当前实际起点计算转盘至少 1 tick */
export function analyzeAlignmentEnds(bm: Beatmap, beatSnap: number): AlignmentReport {
  const out: AlignmentReport = { beatSnap, objects: 0, spinnerEnds: 0, sliders: 0, aligned: true };
  if (!(beatSnap > 0)) return out;
  if (!validReds(bm.timingPoints).length) return out;
  for (const o of bm.hitObjects) {
    if (o.type !== 'spinner' || o.endTime === undefined) continue;
    const endTarget = alignedObjectTime(bm.timingPoints, o.endTime, beatSnap);
    const minEnd = nextBeatAfter(bm, o.time, beatSnap);
    if (stableMs(o.endTime) !== stableMs(endTarget) || stableMs(endTarget) <= o.time + TIME_EPS || stableMs(endTarget) < stableMs(minEnd) - TIME_EPS) out.spinnerEnds++;
  }
  out.sliders = countSliderTails(bm, beatSnap);
  out.aligned = out.spinnerEnds === 0 && out.sliders === 0;
  return out;
}

/** 从 start 之后取第一个严格大于 start 的节拍网格点 (转盘至少保留 1 tick) */
function nextBeatAfter(bm: Beatmap, start: number, beatSnap: number): number {
  let t = start + TIME_EPS;
  for (let k = 0; k < 32; k++) {
    const cand = alignedObjectTime(bm.timingPoints, t, beatSnap);
    if (cand > start + TIME_EPS) return cand;
    const red = effectivePointAt(bm.timingPoints, t, true);
    const step = red && red.beatLength > 0 ? red.beatLength / beatSnap : 1;
    t = Math.max(t, cand) + Math.max(step, 1e-3);
  }
  const red = effectivePointAt(bm.timingPoints, start, true);
  return start + Math.max((red?.beatLength ?? 500) / beatSnap, 1e-3);
}

/** 转盘终点对齐当前节拍网格, 至少 1 tick (不改起点); 返回修改数量 */
function applySpinnerEnds(bm: Beatmap, beatSnap: number): number {
  let count = 0;
  for (const o of bm.hitObjects) {
    if (o.type !== 'spinner' || o.endTime === undefined) continue;
    let end = stableMs(alignedObjectTime(bm.timingPoints, o.endTime, beatSnap));
    const minEnd = stableMs(nextBeatAfter(bm, o.time, beatSnap));
    if (end <= o.time + TIME_EPS || end < minEnd - TIME_EPS) end = minEnd;
    if (stableMs(o.endTime) !== end) { o.endTime = end; count++; }
  }
  return count;
}

/** 滑条尾对齐当前节拍网格: 不改长度与头部, 在滑条头写入/更新绿线 SV; 返回修改数量 */
function applySliderTails(bm: Beatmap, beatSnap: number): { sliders: number; greenLines: number } {
  const out = { sliders: 0, greenLines: 0 };
  for (const group of sliderGroups(bm)) {
    const state = sliderGroupState(bm, group, beatSnap);
    if (state.aligned || state.beatLength === null) continue; // 已对齐 / 无法共用 SV 的组不动
    setGreenAt(bm, group[0]!.time, state.beatLength);
    out.sliders += group.length;
    out.greenLines++;
  }
  return out;
}

/**
 * 原地执行对齐。调用方负责 pushUndo / 失效缓存 / emit。
 * 顺序: 物件起点 (1/48) 并迁移滑条头绿线 → 转盘终点 → 滑条尾 (自动写绿线 SV)。
 */
export function applyAlignment(bm: Beatmap, beatSnap: number): AlignmentCounts {
  const counts: AlignmentCounts = { objects: 0, spinnerEnds: 0, sliders: 0, greenLines: 0 };
  if (!(beatSnap > 0)) return counts;
  if (!validReds(bm.timingPoints).length) return counts;
  bm.timingPoints.sort((a, b) => a.time - b.time);

  // 1) 物件起点: 固定 1/48 拍
  const headMoves: { oldTime: number; newTime: number }[] = [];
  for (const o of bm.hitObjects) {
    // v718: 与检测同一口径 — stable 整数毫秒; 4816 这类已落整数毫秒的物件不再改写为 4816.692
    const start = stableMs(alignedObjectTime(bm.timingPoints, o.time, OBJECT_ALIGN_DIVISOR));
    if (stableMs(o.time) !== start) {
      if (o.type === 'slider' && !headMoves.some(m => near(m.oldTime, o.time))) {
        headMoves.push({ oldTime: o.time, newTime: start });
      }
      o.time = start;
      counts.objects++;
    }
  }
  migrateSliderHeadGreenLines(bm, headMoves); // v714: 头时刻绿线随头迁移, 防止 SV 丢失与重复绿线

  // 2) 转盘终点: 当前节拍细分网格, 至少 1 tick
  counts.spinnerEnds = applySpinnerEnds(bm, beatSnap);
  bm.hitObjects.sort((a, b) => a.time - b.time);

  // 3) 滑条尾: 在滑条头自动计算并写入/更新绿线 SV
  //    同一时刻的滑条共用一个 SV; 按时间顺序处理, 每次修改后后续滑条重新读取生效 SV。
  const tails = applySliderTails(bm, beatSnap);
  counts.sliders = tails.sliders;
  counts.greenLines = tails.greenLines;
  return counts;
}

/**
 * v715: 只对齐物件尾 (转盘终点 / 滑条尾), 不移动物件起点, 不移动 timing 点时间。
 *   - 转盘终点对齐当前节拍细分网格, 至少 1 tick
 *   - 滑条尾对齐当前节拍细分网格: 不改长度与头部, 在滑条头写入/更新绿线 SV
 *   - 与 applyAlignment 共用同一套转盘/滑条尾公式与限制
 */
export function applyAlignmentEnds(bm: Beatmap, beatSnap: number): AlignmentCounts {
  const counts: AlignmentCounts = { objects: 0, spinnerEnds: 0, sliders: 0, greenLines: 0 };
  if (!(beatSnap > 0)) return counts;
  if (!validReds(bm.timingPoints).length) return counts;
  bm.timingPoints.sort((a, b) => a.time - b.time);
  counts.spinnerEnds = applySpinnerEnds(bm, beatSnap);
  const tails = applySliderTails(bm, beatSnap);
  counts.sliders = tails.sliders;
  counts.greenLines = tails.greenLines;
  return counts;
}
