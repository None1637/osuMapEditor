// 编辑器核心状态: 谱面数据 + 撤销/重做 + 剪贴板 + 选择 + 音频时钟
import { useSyncExternalStore } from 'react';
import { parseOsu, type Beatmap, type HitObject, type TimingPoint } from './parser'; // v707: parseOsu 用于备份预览
import { genId, timingAt, serializeOsu, snapAcrossRedLine, stableTimestamp } from './parser'; // v335b: stableTimestamp (复制文本 = lazer "mm:ss:fff (combo号) - ")
import { invalidatePath, computeCombos } from './renderer'; // v335b: computeCombos (复制文本 combo 序号)
import { selectionCenter, rotateObjects, flipObjects, scaleObjects, reflectObjectsAcrossLine, type Pt } from './transform';
import { reverseSelection } from './reverse';
import { GRID_ORIGIN } from './gridSnap';
import { AudioClock } from './clock/AudioClock';
import { BassPlaybackDriver } from './clock/BassPlaybackDriver'; // v649: 原生 BASS 驱动独立
import { HitSoundScheduler, type HitSoundEvent } from './clock/HitSoundScheduler';
import { TempoRateNodes } from './clock/TempoRateNodes'; // v650: tempo/rate 节点生命周期独立
import { parseHitSample, setNumFromGeneral, soundsForHitSound, stemCandidates, planSliderSounds, objectVolume, buildHitSampleRaw, hitSampleFilename, DEFAULT_SAMPLE_STEMS, DEFAULT_SLIDER_STEMS, type SliderSoundPlan, type HitSample } from './clock/hitSounds';
import { SAMPLE_CONCURRENCY, VoiceLimiter } from './clock/voiceLimiter';
import { saveBeatmap, mapFileName, createDifficultyCopy, type MapSource, type SaveOutcome } from './saveMap';
import { DEFAULT_GROUP, instantiatePattern, loadPatternGroups, loadPatterns, makePattern, newPatternId, savePatternGroups, savePatterns, type StoredPattern } from './patternLibrary';
import { reportMenuState, reportDirtyState } from './electronMenuState'; // v644: 上报适配器不依赖 store，解除菜单循环
import { getElectronAPI } from './electronBridge'; // v185: 谱面备份 IPC
import { defaultNewPoint, effectivePointAt, activePointAt, snapTimeToRedBeat, metronomeBeats, rangeTimes, setEffectBit, EFFECT_KIAI, EFFECT_OMIT_BARLINE } from './timingEdit'; // v156; v372: rangeTimes; v728: 批量只改指定效果位
import { resnapSliderLength, snapPlacementTime, placementLength, pendingSliderTimeline, sliderLengthSnapDivisor, snapSliderLength, parseBSplineType, resolveSliderCurveType, splitSliderAtAnchors, deleteSliderPoints, sliderTailIsRed } from './sliderPath'; // v156: 重新计算滑条长度; v357: 粘贴锚点节拍吸附; v364: 调试暴露吸附纯函数; v388: 选中集 B4 判定; v409: 锚点处分割; v424: 批量删锚点; v490: 锚点粘贴改建新滑条 (v408 插入管线引用随之移除); v732: 尾端红锚点判断
import { sliderVelocityAt, svPointAt } from './parser'; // v366: 调试暴露 (SV 绿线边界验证)
import { snapshotNodes, withRedPartners, transformNodesFromSnapshot, nodeSelectionEquals, setNodePoint } from './nodeSelection';
import { lockDistanceAfterTransform } from './spacing'; // v583/v635 // v304: F08 节点选区快捷键变换; v462: 无差别 emit 守卫
import { setDisplayFlag as applyDisplayFlag, setDisplayNumber as applyDisplayNumber, setDisplayString as applyDisplayString, type BoolDisplayKey, type DisplaySettings, type StrDisplayKey } from './displaySettings'; // v132: 显示设置
import { setEditorPref as applyEditorPref, type EditorPrefKey } from './editorPrefs'; // v381: 通用编辑器偏好
import { setVolume as applyVolume, musicGain, effectsGain, type VolumeSettings } from './volumeSettings'; // v144: 音量设置
import {
  platformAudioOffsetForRuntime, totalAppliedOffsetMs, getUserAudioOffsetMs, setUserAudioOffsetMs as applyUserAudioOffsetMs,
  getBeatmapOffsetMs, setBeatmapOffsetMs as applyBeatmapOffsetMs, beatmapOffsetKey,
} from './playbackOffsets'; // v726: lazer 结构平台/用户/每图偏移层
import { dirtyFingerprint } from './dirtyFingerprint'; // v140: 脏标记内容指纹
import { BeatmapDocument, deepCopy, type BeatmapSnapshot } from './beatmapDocument'; // v647: 谱面文档数据与历史存储
import { EditorNotifier } from './editorNotifier'; // v648: 通知与版本号管理
import { diagnostics } from './diagnostics'; // v658: 统一 CDP 暴露
import { countBSplineSliders, convertBSplineSlidersToBezier, convertBezierSlidersToBSpline } from './convert/convertB4'; // v387: B4 警告条计数 + 一键全图转贝塞尔; v464: 反向 (贝塞尔转 B4)
import { seekByBeats, wheelSteps, playingWheelStepMs, type WheelAccum } from './seekSnapping'; // v193: 滚轮 seek
import { beginLifecycleFrame } from './lifecycle'; // v197: 每帧推进滑条时长 memo 帧号
import { toggleEdgesHitSound, setEdgeSoundBitAll } from './edgeSounds'; // v213: 滑条 per-edge hitsound
import { dropSpectroCols } from './waveformData'; // v447: 离开频谱模式释放 mono+列缓存
import { tNow } from '@/i18n'; // v346: 多语言
import { analyzeAlignment, analyzeAlignmentEnds, applyAlignment, applyAlignmentEnds, type AlignmentReport } from './alignAll'; // v711: 一键对齐全部; v715: 只对齐物件尾
import { adjustObjectsForBpmChange } from './timingAdjust'; // v713: 编辑红线 BPM 时按 lazer 默认行为重算区间内物件
import { normalizeStableTimes, stableMs } from './stableTime'; // v718: 对齐后把时间归一化到旧格式整数毫秒; v727: stableMs 放置取整
import { sliderToBezierSegments, segmentsToPoints } from './convert/bezierPath'; // v727: 尾端转红锚点 (形状不变) 的贝塞尔转换

type Snapshot = BeatmapSnapshot; // v647: 类型移至 beatmapDocument，store 内部签名不变

/** 变换原点: 'selection' 选区点集质心 (v511) / 'playfield' 游玩区中心 (256,192) / {x,y} 自定义位置 */
export type TransformOrigin = 'selection' | 'playfield' | Pt;

export type Tool = 'select' | 'circle' | 'slider' | 'spinner';

// v656: 删除无引用 PLAYBACK_RATES 常量；实际倍率选项由时间轴 UI 直接提供。
const WHEEL_GESTURE_END_MS = 16; // v514/v577: 短滚轮补步仅等到下一帧, 避免暂停时轻滚产生 90ms 延迟

/** v101: hitsound 总线增益 (留余量防削波; 所有 hitsound 经此总线再到 destination) */
export const HITSOUND_BUS_GAIN = 0.8;

// v96: 辅助线开关持久化 (默认关, 记忆上次)
const LS_GEO_ENABLED = 'osu-editor:geo-enabled';
function loadGeoEnabled(): boolean {
  try { return localStorage.getItem(LS_GEO_ENABLED) === '1'; } catch { return false; }
}

// v103: 波形/频谱显示开关持久化; v127: 默认开 (波形画在上方时间轴背景, 不再是独立窗口)
const LS_WAVE_PANEL_OPEN = 'osu-editor:wavepanel-open';
function loadWavePanelOpen(): boolean {
  try { const v = localStorage.getItem(LS_WAVE_PANEL_OPEN); return v === null ? true : v === '1'; } catch { return true; }
}

// v278: 网格吸附设置持久化 (旋转角度 + 自定义网格中心) — 关闭 exe 后下次打开恢复上次设置
interface GridSettingsPersist { rotation: number; origin: Pt; custom: boolean; type?: 'square' | 'triangle' | 'circle' | 'none' } // v321: type 一并持久化 (F25)
const LS_GRID_SETTINGS = 'osu-editor:grid-settings';
function loadGridSettings(): GridSettingsPersist {
  const def: GridSettingsPersist = { rotation: 0, origin: { x: 256, y: 192 }, custom: false };
  try {
    const raw = localStorage.getItem(LS_GRID_SETTINGS);
    if (!raw) return def;
    const p = JSON.parse(raw) as Partial<GridSettingsPersist>;
    return {
      rotation: typeof p.rotation === 'number' && isFinite(p.rotation) ? Math.max(-180, Math.min(180, p.rotation)) : def.rotation,
      origin: p.origin && isFinite(p.origin.x) && isFinite(p.origin.y)
        ? { x: Math.max(0, Math.min(512, Math.round(p.origin.x))), y: Math.max(0, Math.min(384, Math.round(p.origin.y))) } : def.origin,
      custom: !!p.custom,
      type: p.type === 'triangle' || p.type === 'circle' || p.type === 'none' ? p.type : 'square', // v321 (F25)
    };
  } catch { return def; }
}
const persistedGrid = loadGridSettings();
/** 在 setGridRotation/setGridOrigin/setGridOriginCustom 内调用 (运行时 store 已初始化, TDZ 无碍) */
function saveGridSettings() {
  try {
    localStorage.setItem(LS_GRID_SETTINGS, JSON.stringify({ rotation: store.gridRotation, origin: store.gridOrigin, custom: store.gridOriginCustom, type: store.gridType })); // v321: type 一并保存 (F25)
  } catch { /* 隐私模式等忽略 */ }
}

// v127: 波形显示模式 (波形图/频谱图) 与层级 (背景/上层) 持久化 (原 WaveformPanel 组件内状态, 面板废弃后入 store)
const LS_WAVE_MODE = 'osu-editor:wavepanel:mode';
const LS_WAVE_ON_TOP = 'osu-editor:wavepanel:ontop';
function loadWaveMode(): 'wave' | 'spectro' {
  try { return localStorage.getItem(LS_WAVE_MODE) === 'spectro' ? 'spectro' : 'wave'; } catch { return 'wave'; }
}
function loadWaveOnTop(): boolean {
  try { return localStorage.getItem(LS_WAVE_ON_TOP) === '1'; } catch { return false; }
}

/**
 * v727: 返回把滑条尾端变成红锚点的贝塞尔控制点列 (含头), 路径形状不变; 已经是红尾返回 null.
 *  - B: 控制点原样保留, 末尾追加两份重复尾点;
 *  - L / P / C / B<n>: 先经 sliderToBezierSegments (与稳定版转换同一路径) 无损转成贝塞尔段,
 *    再由 segmentsToPoints 合并; 各原分段接缝以重复点 (红锚点) 保持分段形状, 最后追加重复尾点.
 *  - 中间白锚点在 B 格式下需要红锚点重复对才能保持原分段形状, 因此这些接缝也会成为红锚点.
 *  - 末尾为什么要追加两份: stable/lazer 的 convertPoints 不允许最后一个控制点开启新段, 只追加一份时
 *    重复点会留在同一贝塞尔段内 (阶数升高, 形状改变). 追加两份后前一份开启红锚点分段, 后一份构成
 *    退化尾段, 原段控制点与形状保持不变.
 */
export function sliderPointsWithRedTail(o: HitObject): { x: number; y: number }[] | null {
  const pts: { x: number; y: number }[] = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
  if (pts.length < 2) return null;
  if (sliderTailIsRed(o)) return null; // 已经是红尾
  let base: { x: number; y: number }[];
  if (o.curveType === 'B') base = pts.map(p => ({ x: p.x, y: p.y }));
  else base = segmentsToPoints(sliderToBezierSegments(o));
  if (base.length < 2) return null;
  const bLast = base[base.length - 1], bPrev = base[base.length - 2];
  if (!(bLast.x === bPrev.x && bLast.y === bPrev.y)) {
    base.push({ x: bLast.x, y: bLast.y });
    base.push({ x: bLast.x, y: bLast.y });
  }
  return base;
}

class EditorStore {
  beatmap: Beatmap | null = null;
  selected = new Set<number>();
  /** v102: 选中的绿线 (按 time 键); 与物件选区并列, 非加选的 select/clearSelection 会一并清空 */
  selectedGreenLines = new Set<number>();
  /** v729: 选中的红线时刻 — 与绿线分开保存, 同一时刻的红/绿线可独立选中 */
  selectedRedLines = new Set<number>();
  currentTime = 0;
  playing = false;
  /** v445: 测试游玩覆盖层打开中 — 编辑器画布/上下时间轴 rAF 循环据此暂停底层渲染
   *  (覆盖层 z-80 不透明全屏接管, 底层渲染不可见纯属浪费; 由 TestPlayOverlay 挂载/卸载置位,
   *   非响应式普通字段, 渲染循环每帧直接读) */
  testPlayOpen = false;
  /** v261: 恢复播放渲染位置下限 (暂停点); play() 记录, positionMs 钳制到时钟超过后自清, pause() 清除 */
  resumeFloorMs: number | null = null;
  tool: Tool = 'select';
  distanceLock = false; // 是否启用 DistanceSpacing 锁定间距 (lazer ComposerDistanceSnapProvider.DistanceSnapToggle 默认 TernaryState.False)
  /** v115: 锁定物件 (stable 「编辑 > Lock Notes」): 开启后无法移动/修改/删除任何已有物件;
      放置新物件/粘贴/绿线编辑不受影响。各物件变更入口统一检查此标志 */
  lockNotes = false;
  // v223: 游玩区平移/缩放 (视图辅助, 不写入谱面): 开关 + 偏移 (osu px) + 缩放倍率 (默认 1.0);
  // 关闭时变换不生效 (回到默认适配视图), 已设值保留
  playfieldPanEnabled = false;
  playfieldPanX = 0;
  playfieldPanY = 0;
  playfieldScale = 1.0;
  playfieldRotation = 0; // v391: 旋转角度 (度, 绕游玩区中心 256,192; 同为视图辅助不入谱面)
  // v235: 吸附到物件总开关 (默认开) — 关闭后物件中心/滑条尾吸附、几何辅助吸附、间距辅助线吸附、拖拽整体吸附全部停用
  objectSnapEnabled = true;
  // v241: 放置态 — 放置工具 (circle/slider/spinner) 下 Q/W/E/R 预设下次放下物件的 newCombo/hitsound;
  // NC 仅一次 (放置一个物件后自动复位), W/E/R 音效位放置后保持; select 工具下 Q/W/E/R 仍作用于选中物件
  placeNewCombo = false;
  placeHitSound = 0;
  togglePlaceNewCombo() { this.placeNewCombo = !this.placeNewCombo; this.emitSelection(); }
  togglePlaceHitSound(bit: number) { this.placeHitSound ^= bit; this.emitSelection(); }
  // v56: 位置网格 (lazer OsuGridToolboxGroup + rectangularGridSnapToggle)
  gridSnap = false; // Grid Snap 开关 (lazer 默认 False); 网格线始终显示 (lazer LayerBelowRuleset)
  gridType: 'square' | 'triangle' | 'circle' | 'none' = persistedGrid.type ?? 'square'; // v119: none = 无网格 (渲染与吸附同时停); v321: 持久化恢复 (F25)
  gridSpacing: number | null = null; // null = 跟随谱面 [Editor] GridSize (lazer 初始值); 修改时写回 editor.gridSize
  gridRotation = persistedGrid.rotation; // 度; 圆形禁用 (lazer GridLinesRotation.Disabled); v278: 持久化恢复
  // v78: 自定义网格中心 (lazer OsuGridToolboxGroup 的 StartPositionX/Y 可配; 默认 = 游玩区中心 GRID_ORIGIN)
  // 与自定义变换原点同款逻辑: UI 状态不入 undo/谱面, 画布标记可拖拽 (吸附规则与物件同级)
  gridOrigin: Pt = persistedGrid.origin; // v278: 持久化恢复
  gridOriginCustom = persistedGrid.custom; // v278: 持久化恢复
  setGridOrigin(p: Pt) { this.gridOrigin = { x: Math.round(p.x), y: Math.round(p.y) }; saveGridSettings(); this.emitSelection(); } // v278: 持久化
  setGridOriginCustom(b: boolean) { this.gridOriginCustom = b; saveGridSettings(); this.emitSelection(); } // v278
  /** v278: 网格旋转角度设置入口 (原 App.tsx 直接字段赋值) — 统一在此持久化 */
  setGridRotation(deg: number) { this.gridRotation = deg; saveGridSettings(); this.emit(); }
  /** v321 (F25): 网格类型设置入口 — 与旋转/原点同款持久化 (原 App.tsx 直接字段赋值) */
  setGridType(t: 'square' | 'triangle' | 'circle' | 'none') { this.gridType = t; saveGridSettings(); this.emit(); }
  // v163: 限制物件在游玩区域内 (默认开 = 既有行为); 关闭后放置/拖动/网格吸附均不钳制到 0..512/0..384
  limitToPlayfield = true;
  setLimitToPlayfield(b: boolean) { this.limitToPlayfield = b; this.emitSelection(); }
  setObjectSnapEnabled(b: boolean) { this.objectSnapEnabled = b; this.emitSelection(); } // v235
  /** 当前生效的网格原点 (自定义 or lazer 默认 GRID_ORIGIN) */
  currentGridOrigin(): Pt { return this.gridOriginCustom ? this.gridOrigin : GRID_ORIGIN; }
  // v84: 几何辅助 (Mapping Tools Geometry Dashboard 三种): 圆心点 / 三点圆 / 直线延伸线; 全部默认开 (mapping tools 默认启用)
  geoCenter = true;
  geoCircle = true;
  geoLines = true;
  // v126: 视觉间距辅助线 (物件边缘外扩等距轮廓): 默认关 (覆盖物件多, 避免默认干扰), 距离可调
  geoDist = false;
  geoDistValue = 50; // osu px, 物件边缘向外距离
  setGeoDistValue(v: number) {
    this.geoDistValue = Math.max(0, Math.min(500, Math.round(Number.isFinite(v) ? v : 0)));
    this.emitSelection();
  }
  geoPanelOpen = false;
  setGeoFlag(k: 'geoCenter' | 'geoCircle' | 'geoLines' | 'geoDist', v: boolean) { this[k] = v; this.emitSelection(); }
  // v702: 当前放置 note 的预览也作为辅助线来源 (几何辅助 + 视觉间距辅助线); 辅助线面板可单独关闭
  geoPreview = true;
  setGeoPreview(b: boolean) { this.geoPreview = b; this.emitSelection(); }
  setGeoPanelOpen(b: boolean) { this.geoPanelOpen = b; this.emitSelection(); }

  // v716: AiMod 独立浮动检查窗口
  aiModOpen = false;
  setAiModOpen(b: boolean) { this.aiModOpen = b; this.emit(); }
  // v88: 辅助显示范围 (面板互斥勾选项): all = 当前可见所有物件; selection = 当前选中 + 上次选中
  // v90: 显示/隐藏总开关移到工具栏「辅助线」按钮 (none 勾选项撤销)
  // v96: 默认关, localStorage 记忆上次开关
  geoScope: 'all' | 'selection' = 'selection';
  geoEnabled = loadGeoEnabled();
  prevGeoIds = new Set<number>(); // 上次非空选择集 (selection 范围下并入显示/吸附)
  setGeoScope(s: 'all' | 'selection') { this.geoScope = s; this.emitSelection(); }
  setGeoEnabled(b: boolean) {
    this.geoEnabled = b;
    try { localStorage.setItem(LS_GEO_ENABLED, b ? '1' : '0'); } catch { /* 隐私模式等忽略 */ }
    this.emitSelection();
  }
  private rememberGeoSelection() { if (this.selected.size) this.prevGeoIds = new Set(this.selected); }
  // v103: 波形/频谱显示开关 (入 store 供工具栏切换); v127: 默认开, 画在上方时间轴 (WaveformPanel 悬浮窗已废弃)
  wavePanelOpen = loadWavePanelOpen();
  setWavePanelOpen(b: boolean) {
    this.wavePanelOpen = b;
    try { localStorage.setItem(LS_WAVE_PANEL_OPEN, b ? '1' : '0'); } catch { /* 隐私模式等忽略 */ }
    this.emitSelection();
  }
  // v127: 波形模式 (wave=波形图 / spectro=频谱图) 与层级 (false=时间轴背景 / true=时间轴上层)
  waveMode: 'wave' | 'spectro' = loadWaveMode();
  waveOnTop = loadWaveOnTop();
  setWaveMode(m: 'wave' | 'spectro') {
    // v447: 离开频谱模式即释放该 buffer 的 mono 混合+LRU 列缓存 (~35MB/130s@48k), 重进现算
    if (this.waveMode === 'spectro' && m !== 'spectro') dropSpectroCols(this.audioBuffer);
    this.waveMode = m;
    try { localStorage.setItem(LS_WAVE_MODE, m); } catch { /* 隐私模式等忽略 */ }
    this.emitSelection();
  }
  setWaveOnTop(b: boolean) {
    this.waveOnTop = b;
    try { localStorage.setItem(LS_WAVE_ON_TOP, b ? '1' : '0'); } catch { /* 隐私模式等忽略 */ }
    this.emitSelection();
  }
  // v132: 显示设置面板 (页签栏右侧「显示设置」按钮; 开关值在 displaySettings 模块单例, 渲染循环直读)
  displayPanelOpen = false;
  setDisplayPanelOpen(b: boolean) { this.displayPanelOpen = b; this.emitSelection(); }
  setDisplayFlag(k: BoolDisplayKey, v: boolean) { applyDisplayFlag(k, v); this.emitSelection(); }
  /** v168: 显示设置数值项 (背景亮度) */
  setDisplayNumber(k: 'bgBrightness', v: number) { applyDisplayNumber(k, v); this.emitSelection(); }
  /** v231/v232: 显示设置字符串枚举项 (滑条控制点样式 / 物件选中效果) */
  setDisplayString<K extends StrDisplayKey>(k: K, v: DisplaySettings[K]) { applyDisplayString(k, v); this.emitSelection(); }
  // v144: 音量设置面板 (显示设置左侧「音量」按钮; 值在 volumeSettings 模块单例)
  volumePanelOpen = false;
  setVolumePanelOpen(b: boolean) { this.volumePanelOpen = b; this.emitSelection(); }
  // v726: 播放偏移层 (lazer FramedBeatmapClock: 平台/用户全局按真实时间 × rate, 每图直接加谱面时间)
  beatmapOffsetMs = 0;
  private beatmapOffsetStorageKey: string | null = null;
  get userAudioOffsetMs(): number { return getUserAudioOffsetMs(); }
  /** 当前是否由 BASS Tempo 承担慢放 — lazer 的 Windows 平台偏移针对 BASS 时间, 只在该引擎应用 */
  usesBassTempo(): boolean {
    return this.playbackRate !== 1 && !this.rateAdjustPitch && !this.bassUnavailable && !!this.audioUrl && !!getElectronAPI();
  }
  /** 平台偏移 (真实时间 ms): Windows 15, 实验性 WASAPI 再加 -25; Web Audio 通道不使用 BASS 平台偏移 */
  platformOffsetMs(): number { return this.usesBassTempo() ? platformAudioOffsetForRuntime(false) : 0; }
  /** lazer TotalAppliedOffset: (平台 + 用户) × rate + 每图偏移 */
  appliedPlaybackOffsetMs(): number {
    return totalAppliedOffsetMs(this.platformOffsetMs(), getUserAudioOffsetMs(), this.beatmapOffsetMs, this.playbackRate);
  }
  setUserAudioOffset(ms: number) {
    const before = this.appliedPlaybackOffsetMs();
    applyUserAudioOffsetMs(ms);
    this.reanchorAfterOffsetChange(before);
    this.emitSelection();
  }
  setBeatmapOffset(ms: number) {
    const before = this.appliedPlaybackOffsetMs();
    this.beatmapOffsetMs = applyBeatmapOffsetMs(this.beatmapOffsetStorageKey ?? 'current', ms);
    this.reanchorAfterOffsetChange(before);
    this.emitSelection();
  }
  /** 播放中调整偏移: 保持 Track 不动, 只移动谱面时钟并重排 hitsound/循环 (lazer 偏移时钟的即时生效语义) */
  private reanchorAfterOffsetChange(beforeOffset: number) {
    if (!this.playing) return;
    const afterOffset = this.appliedPlaybackOffsetMs();
    const delta = afterOffset - beforeOffset;
    if (Math.abs(delta) < 1e-9) return;
    if (this.clock && this.actx && this.audioBuffer && !this.htmlAudioActive) {
      const newBeatmapMs = this.clock.rawNowMs() + delta;
      this.clock.onStartedAtCtxTime(this.actx.currentTime, newBeatmapMs);
      this.currentTime = newBeatmapMs;
      this.stopAllHitVoices();
      this.rebuildEventsIfDirty();
      this.scheduler?.resync();
      this.resyncLoops();
    } else if (this.audio) {
      this.currentTime = this.audio.currentTime * 1000 + afterOffset;
    } else {
      this.currentTime += delta;
    }
    this.emitPlayback();
  }
  // v286: 快捷键设置面板 (显示设置左侧「快捷键」按钮; 动作注册表/覆盖在 hotkeys 模块)
  hotkeyPanelOpen = false;
  setHotkeyPanelOpen(b: boolean) { this.hotkeyPanelOpen = b; this.emitSelection(); }
  /** v381: 通用编辑器偏好 (v386: UI 挪到菜单栏「设置」菜单; 值在 editorPrefs 模块单例, 交互代码直读) */
  setEditorPref(k: EditorPrefKey, v: boolean) { applyEditorPref(k, v); this.emitSelection(); }
  setVolume(k: keyof VolumeSettings, v: number) { applyVolume(k, v); this.applyVolumeBuses(); this.emitSelection(); }
  /** v103: 解码后的整曲 PCM (波形/频谱数据源); 解码失败降级时为 null */
  getAudioBuffer(): AudioBuffer | null { return this.audioBuffer; }
  // v86: Pattern 库 (规格见 patternLibrary.ts 头注释): 收藏选中物件, 拖到游玩区落盘
  patterns: StoredPattern[] = [];
  patternGroups: string[] = [];           // 空分类名 (有 pattern 的分类从 patterns 聚合)
  patternPanelOpen = false;
  patternDrag: StoredPattern | null = null; // 拖拽中的 pattern (EditorCanvas 读它画幻影/落盘)
  patternAlign: 'none' | 'greenline' | 'scale' = 'none'; // 两个勾选框 (互斥)
  patternNoHitsound = false; // v393: 收藏时不记录物件音效
  patternsLoaded = false;
  loadPatternsIfNeeded() {
    if (this.patternsLoaded) return;
    this.patternsLoaded = true;
    this.patterns = loadPatterns();
    this.patternGroups = loadPatternGroups();
  }
  private persistPatterns() { savePatterns(this.patterns); savePatternGroups(this.patternGroups); }
  setPatternPanelOpen(b: boolean) { this.patternPanelOpen = b; this.emitSelection(); }
  setPatternAlign(a: 'none' | 'greenline' | 'scale') { this.patternAlign = a; this.emitSelection(); }
  setPatternNoHitsound(b: boolean) { this.patternNoHitsound = b; this.emitSelection(); } // v393
  /** 收藏当前选中物件为 pattern (≥1 个), 归入 group (缺省未分类); 返回新 pattern */
  addPatternFromSelection(name: string, group?: string): StoredPattern | null {
    if (!this.beatmap || !this.selected.size) return null;
    const objs = this.beatmap.hitObjects.filter(o => this.selected.has(o.id));
    if (!objs.length) return null;
    const p = makePattern(newPatternId(), name || `pattern ${this.patterns.length + 1}`, this.beatmap, objs, group,
      { noHitsound: this.patternNoHitsound }); // v393
    this.patterns = [...this.patterns, p];
    this.persistPatterns();
    this.emitSelection();
    return p;
  }
  deletePattern(id: string) {
    this.patterns = this.patterns.filter(p => p.id !== id);
    this.persistPatterns(); this.emitSelection();
  }
  renamePattern(id: string, name: string) {
    const p = this.patterns.find(p => p.id === id);
    if (p && name.trim()) { p.name = name.trim(); this.persistPatterns(); this.emitSelection(); }
  }
  movePattern(id: string, group: string) {
    const p = this.patterns.find(p => p.id === id);
    if (p) { p.group = group; this.persistPatterns(); this.emitSelection(); }
  }
  addPatternGroup(name: string) {
    const n = name.trim();
    if (n && n !== DEFAULT_GROUP && !this.allPatternGroups().includes(n)) {
      this.patternGroups = [...this.patternGroups, n];
      this.persistPatterns(); this.emitSelection();
    }
  }
  renamePatternGroup(oldName: string, newName: string) {
    const n = newName.trim();
    if (!n || n === oldName || this.allPatternGroups().includes(n)) return;
    this.patternGroups = this.patternGroups.map(g => g === oldName ? n : g);
    for (const p of this.patterns) if (p.group === oldName) p.group = n;
    this.persistPatterns(); this.emitSelection();
  }
  /** 删除分类: 其中 pattern 移到未分类 (不连删) */
  deletePatternGroup(name: string) {
    if (name === DEFAULT_GROUP) return;
    this.patternGroups = this.patternGroups.filter(g => g !== name);
    for (const p of this.patterns) if (p.group === name) p.group = DEFAULT_GROUP;
    this.persistPatterns(); this.emitSelection();
  }
  allPatternGroups(): string[] {
    const s = new Set<string>([DEFAULT_GROUP, ...this.patternGroups]);
    for (const p of this.patterns) s.add(p.group);
    return [...s];
  }
  startPatternDrag(id: string) {
    const p = this.patterns.find(p => p.id === id);
    if (p) { this.patternDrag = p; this.emitSelection(); }
  }
  cancelPatternDrag() { if (this.patternDrag) { this.patternDrag = null; this.emitSelection(); } }
  /** 落盘: 首物件落在 pos (已吸附), 起点时间 startMs (已吸附节拍); 一次 undo, 选中新物件 */
  dropPattern(pos: Pt, startMs: number) {
    const p = this.patternDrag;
    if (!p || !this.beatmap) { this.patternDrag = null; return; }
    this.patternDrag = null;
    const r = instantiatePattern(p, this.beatmap, pos, startMs,
      { greenlineAlign: this.patternAlign === 'greenline', scaleAlign: this.patternAlign === 'scale' });
    this.pushUndo();
    if (r.greenlines.length) {
      // 同时间点已有绿线直接替换 (规格确认)
      const times = new Set(r.greenlines.map(g => g.time));
      this.beatmap.timingPoints = this.beatmap.timingPoints.filter(t => t.uninherited || !times.has(t.time));
      this.beatmap.timingPoints.push(...r.greenlines);
      this.beatmap.timingPoints.sort((a, b) => a.time - b.time);
    }
    this.beatmap.hitObjects.push(...r.objects);
    this.beatmap.hitObjects.sort((a, b) => a.time - b.time);
    this.selected = new Set(r.objects.map(o => o.id));
    this.emit();
  }
  get beatSnap(): number { return this.beatmap?.editor.beatDivisor ?? 4; }
  set beatSnap(v: number) { this.setEditorField('beatDivisor', v); }

  // ---- v345: editor 字段写入统一入口 (修复「不能撤销到上次保存」) ----
  // editor 段在快照/脏指纹六段之内, 直写不入栈 = 改动前的值永远不进任何快照 → Ctrl+Z 到底
  //   栈底 ≠ 保存态 (soulten 反馈; 高频触发: 改节拍细分/Ctrl+滚轮时间轴缩放/Alt+滚轮间距/GridSize)。
  // 同字段 800ms 内连写 (滚轮/输入框逐字符) 合并为一条撤销 — 栈顶已保留连写前的值, 不重复入栈。
  private lastEditorPush: { field: string; t: number } | null = null;
  setEditorField(field: 'beatDivisor' | 'timelineZoom' | 'distanceSpacing' | 'gridSize', v: number) {
    const bm = this.beatmap; if (!bm) return;
    if (bm.editor[field] === v) return;
    const now = performance.now();
    if (!this.lastEditorPush || this.lastEditorPush.field !== field || now - this.lastEditorPush.t > 800) this.pushUndo();
    this.lastEditorPush = { field, t: now };
    bm.editor[field] = v;
    this.emit();
  }
  // 正在绘制的滑条控制点
  pendingSlider: { x: number; y: number; redAnchor: boolean; bspline?: boolean }[] = [];
  /** v180: 转盘放置中状态 — 已提交的起点时间 (ms); null = 未在放置 (lazer SpinnerPlacementBlueprint isPlacingEnd) */
  pendingSpinner: number | null = null;
  /** v82: 放置中光标 (osu 坐标, EditorCanvas mousemove 维护; 上方时间轴滑条预览用, 与画布预览同源) */
  pendingCursor: { x: number; y: number } | null = null;
  /** v145: 放置预览幽灵位置 (osu 坐标, 已吸附, EditorCanvas mousemove 维护; 间距面板实时预览用) */
  placementPreview: { x: number; y: number } | null = null;
  /** v381: hover 滑条锚点 (EditorCanvas refreshHover 维护; 右上角信息面板显示该锚点位置) */
  hoverNode: { objId: number; idx: number } | null = null;
  /** v415: 拖拽中的滑条锚点 (Ctrl 单点拖 nodeDragRef 起手时设置, 收尾清空) —
   *  右上角信息面板据此显示被拖节点的实时坐标 (修: 拖滑条点时显示的是物件头位置而不是节点位置);
   *  无修饰拖拽由 v410 节点选区 (nodeInfo 分支) 覆盖, 不走此字段 */
  activeNodeDrag: { objId: number; idx: number } | null = null;
  /** v381: 写 hover 锚点; 与现值相同则不发通知 (mousemove 高频调用, 防重渲染风暴) */
  setHoverNode(v: { objId: number; idx: number } | null) {
    const cur = this.hoverNode;
    if (!v && !cur) return;
    if (v && cur && v.objId === cur.objId && v.idx === cur.idx) return;
    this.hoverNode = v;
    this.emitSelection();
  }
  /** v145: 写放置预览; 圆整到整数 px 且与现值相同则不发通知 (防 mousemove/rAF 重渲染风暴) */
  setPlacementPreview(p: { x: number; y: number } | null) {
    const q = p ? { x: Math.round(p.x), y: Math.round(p.y) } : null;
    const cur = this.placementPreview;
    if (!q && !cur) return;
    if (q && cur && q.x === cur.x && q.y === cur.y) return;
    this.placementPreview = q;
    this.emitSelection();
  }
  // v167: 谱面星数 (lazer 移植, 见 starRating.ts) — App 在谱面数据变化 (getDataVersion) 后防抖 ~200ms 异步重算;
  //   UI 派生状态, 不入 undo; null = 无谱面或尚未算出 (显示时保留上一次结果, 由 App 控制)
  starRating: number | null = null;
  setStarRating(v: number | null) { this.starRating = v; this.emitSelection(); }
  audioUrl: string | null = null;
  audio: HTMLAudioElement | null = null; // 兜底(解码失败 / v509 不变调引擎未就绪; 无 1ms 保证)
  degradedSync = false;
  private htmlAudioActive = false; // v509: audioBuffer 存在但暂走 <audio> 时, 位置/暂停/seek 也切换到时钟外通道

  backgroundUrl: string | null = null;
  backgroundImg: HTMLImageElement | null = null;
  // Web Audio: 采样级时钟, 消除播放offset
  private actx: AudioContext | null = null;
  private audioBuffer: AudioBuffer | null = null;
  // v442: decodeAudioData 完成前先由 <audio preload=metadata> 探针拿到的歌曲时长 (秒), 让时间轴立刻按真实长度绘制
  private audioMetaDuration = 0;
  // v444: 音频解码缓存 (单条) — 刷新谱面/同曲换难度时文件没变就直接复用, 不再秒级重新解码
  private audioCache: { key: string; buffer: AudioBuffer } | null = null;
  private source: AudioBufferSourceNode | null = null;
  // v216: 每条播放 source 独立的淡入淡出增益 — 播放中 seek 用 per-source 交叉淡变,
  // 不再 dip 共享音乐总线 (滚轮连击时总线被反复瞬时拉零, 听感破碎/发闷如低码率)
  private sourceGain: GainNode | null = null;
  private tempoRateNodes = new TempoRateNodes(() => this.ensureMusicBus(), buf => this.audioBuffer === buf); // v650: 节点与加载代际下移
  private get tempoNode() { return this.tempoRateNodes.tempoNode; }
  private set tempoNode(v) { this.tempoRateNodes.tempoNode = v; }
  private get tempoLoading() { return this.tempoRateNodes.tempoLoading; }
  private set tempoLoading(v) { this.tempoRateNodes.tempoLoading = v; }
  get tempoActive() { return this.tempoRateNodes.tempoActive; }
  set tempoActive(v) { this.tempoRateNodes.tempoActive = v; }
  get tempoAnalyser() { return this.tempoRateNodes.tempoAnalyser; }
  set tempoAnalyser(v) { this.tempoRateNodes.tempoAnalyser = v; }
  private get tempoGain() { return this.tempoRateNodes.tempoGain; }
  private set tempoGain(v) { this.tempoRateNodes.tempoGain = v; }
  private get tempoEndTimer() { return this.tempoRateNodes.tempoEndTimer; }
  private set tempoEndTimer(v) { this.tempoRateNodes.tempoEndTimer = v; }
  private get rateNode() { return this.tempoRateNodes.rateNode; }
  private set rateNode(v) { this.tempoRateNodes.rateNode = v; }
  private get rateLoading() { return this.tempoRateNodes.rateLoading; }
  private set rateLoading(v) { this.tempoRateNodes.rateLoading = v; }
  get rateActive() { return this.tempoRateNodes.rateActive; }
  set rateActive(v) { this.tempoRateNodes.rateActive = v; }
  private get rateGain() { return this.tempoRateNodes.rateGain; }
  private set rateGain(v) { this.tempoRateNodes.rateGain = v; }
  private get rateEndTimer() { return this.tempoRateNodes.rateEndTimer; }
  private set rateEndTimer(v) { this.tempoRateNodes.rateEndTimer = v; }
  // v599/v649: 原生 BASS Tempo 支路由独立驱动拥有；store 仅保留时钟、hitsound 与公开兼容门面。
  private bassDriver = new BassPlaybackDriver({
    canAnchor: () => !!this.clock && !!this.actx,
    anchor: (seconds, resync) => {
      // v726: Track 原始位置 → 谱面时间: 加 lazer 结构偏移 (平台/用户×rate + 每图)
      this.clock!.onStartedAtCtxTime(this.actx!.currentTime, seconds * 1000 + this.appliedPlaybackOffsetMs());
      if (resync) { this.rebuildEventsIfDirty(); this.scheduler?.resync(); this.resyncLoops(); }
    },
    onFail: () => { if (this.playing) { this.pause(); this.play(); } },
    onEnded: () => { this.playing = false; this.currentTime = this.songLength(); this.emit(); },
  });
  private get bassUnavailable(): boolean { return this.bassDriver.bassUnavailable; }
  private set bassUnavailable(v: boolean) { this.bassDriver.bassUnavailable = v; }
  get bassActive(): boolean { return this.bassDriver.bassActive; }
  set bassActive(v: boolean) { this.bassDriver.bassActive = v; }
  get bassSync() { return this.bassDriver.bassSync; }
  set bassSync(v) { this.bassDriver.bassSync = v; }
  get nativeBassPosition() { return this.bassDriver.nativeBassPosition; }
  private get bassPaused(): boolean { return this.bassDriver.bassPaused; }
  get debugBassCalls() { return this.bassDriver.debugBassCalls; }
  private clock: AudioClock | null = null;
  private scheduler: HitSoundScheduler | null = null;
  private hitBuffers = new Map<string, AudioBuffer>(); // stem(如 "soft-hitnormal") -> 谱面自定义采样
  private defaultBuffers = new Map<string, AudioBuffer>(); // 默认 hitsound (回退用; 皮肤目录采样会覆盖对应 stem)
  private skinSampleStems = new Set<string>(); // 被皮肤目录覆盖的默认 stem (恢复默认时移除)
  /** v727: 皮肤显式静音的 stem (空文件/解码失败/0 时长) — 播放时不再回退内置默认 sampling */
  private silencedSkinStems = new Set<string>();
  private defaultsLoading = false;
  private samplesToken = 0;
  // sliderslide 循环音: 随事件表重建, 播放中按 lookahead 排程, 暂停/seek 时停止
  private slideLoops: NonNullable<SliderSoundPlan['slide']>[] = [];
  private loopCursor = 0;
  private activeLoopNodes = new Set<AudioBufferSourceNode>();
  // v101: hitsound 总线 (留余量防削波) + 同采样并发上限 (lazer SAMPLE_CONCURRENCY=6)
  // v122: 上限只数"发声中"的 voice (预排程未来 voice 不占名额), 超限最老淡出让位 — 修复密集段消音
  private hitBus: GainNode | null = null;
  // v144: 音乐总线 (常速 source / 变速 tempoNode 统一经此进 destination; 增益 = 主*歌曲音量)
  private musicBus: GainNode | null = null;
  private voiceLimiter = new VoiceLimiter<AudioBuffer, { src: AudioBufferSourceNode; gain: GainNode }>(SAMPLE_CONCURRENCY);
  /** v251: 全部存活 hitsound voice 主集 (含被限流器逐出的) — stopAllHitVoices 用它保证
   *  seek/暂停时所有已排程 voice 都能被立即停止, 不漏旧时间线上的幽灵 voice */
  private allHitVoices = new Set<{ src: AudioBufferSourceNode; gain: GainNode }>();
  /** 调试: 当前活跃 voice 数 / 历史峰值 (CDP 验证用) */
  debugVoiceStats = { active: 0, maxSeen: 0 };
  playbackRate: number = 1;
  /** v295/v296: 变速模式 — true=Frequency 变调 (重采样, 音高随速度变化, lazer DT/HT
   *  (ModRateAdjust.cs) 语义); false=Tempo 不变调 (signalsmith-stretch 保时音高拉伸)。
   *  v385: 编辑器慢放固定 false (不变调) — lazer 源码考据: 编辑器 PlaybackControl.cs:79
   *  走 AdjustableProperty.Tempo (BASS FX/SoundTouch 保时音高), adjustPitch=true 是 DT/HT
   *  mod 语义而非编辑器慢放 (v382 曾误判 stable 慢放=变调, 已修正);
   *  v382 的窗 sinc 变调引擎 (clock/rateWorklet.ts) 保留给测试游玩 DT/HT —
   *  比 Chromium playbackRate 线性插值干净 ~70dB (verifier/v382), 仍是升级 */
  rateAdjustPitch: boolean = false;
  private eventsVersion = -1;

  // v67: Ctrl+S 保存谱面 — 谱面来源 (曲库目录 + 原文件名), 保存结果/反馈消息
  mapSource: MapSource | null = null;
  saveMessage: string | null = null;
  saveFlashSeq = 0; // v460: stable 风「地图已保存」中央横条 — 保存成功自增, SavedFlash 据此重播动画
  private alignReportCache: { version: number; beatSnap: number; report: AlignmentReport } | null = null; // v711: 对齐检测缓存
  lastSave: SaveOutcome | null = null; // 测试挂钩: 最近一次保存的路由/文件名/全文
  // v120: 未保存改动 (脏标记) — pushUndo 时置位, load/save 成功时清除; 切换谱面/关闭前弹窗提示
  dirty = false;
  /** v120: 待执行的"废弃改动后继续"动作 (弹窗显示期间非空; 保存/废弃后由弹窗执行并清空) */
  pendingAction: (() => void) | null = null;
  /** v136: 弹窗确认后动作重入 guardUnsaved 的一次性放行标记 (resolvePendingAction 同步置位/消费) */
  private bypassUnsavedOnce = false;

  /** v120: 脏标记上报 (Electron 主进程关闭拦截用; 仅在状态翻转时发 IPC) */
  private setDirty(b: boolean) {
    if (this.dirty === b) return;
    this.dirty = b;
    reportDirtyState(b);
    this.emitPlayback(); // v124: 未保存指示器 (游玩区左下角) 即时显隐
  }

  /** v120: 有未保存改动时拦截 action, 弹保存/废弃提示; 返回 false = 已拦截 (调用方直接 return) */
  guardUnsaved(action: () => void): boolean {
    // v136: 弹窗确认 (保存/废弃) 后动作会重入本守卫 — 一次性放行, 否则仍脏被二次拦截, 弹窗重开
    // (表现为"点废弃改动没效果": 切难度/开谱面/拖入文件的重入动作在第一行 guardUnsaved 又被拦下)
    if (this.bypassUnsavedOnce) { this.bypassUnsavedOnce = false; return true; }
    if (!this.beatmap || !this.dirty) return true;
    this.pendingAction = action;
    this.emitPlayback(); // 弹窗显隐与谱面数据无关
    return false;
  }

  /** v120: 弹窗按钮回调: 清空待执行动作 (+可选先执行);
   *  v136: run=true 时动作在 bypassUnsavedOnce 下同步执行 (重入 guardUnsaved 直接放行; try/finally 保证标记不外泄) */
  resolvePendingAction(run: boolean) {
    const a = this.pendingAction;
    this.pendingAction = null;
    this.emitPlayback();
    if (run && a) {
      this.bypassUnsavedOnce = true;
      try { a(); } finally { this.bypassUnsavedOnce = false; }
    }
  }

  /** Ctrl+S (lazer Editor Save): 序列化写回来源文件; 无来源时兜底下载 .osu; 返回是否成功 (v120: 保存后清脏标记) */
  async save(): Promise<boolean> {
    if (!this.beatmap) return false;
    // v707: 备份预览期间禁止直接保存, 必须经确认写回
    if (this.backupPreviewState) {
      this.saveMessage = tNow('store.backup_preview_save_guard', 'Backup preview is open — confirm restore or cancel preview before saving');
      this.emit();
      return false;
    }
    // v345: 变换预览会话中先回滚到基准再保存 — 否则 savedFingerprint 存成预览态,
    //   关窗回滚后当前态永远 ≠ 保存指纹 (「不能撤销到上次保存」+ 脏标记卡死)
    if (this.tfBackup) this.restoreTransformBackup();
    try {
      const r = await saveBeatmap(this.beatmap, this.mapSource);
      this.lastSave = r;
      // v461: 成功不再设 saveMessage (页签栏 [已保存]/[已导出] 绿字反馈已删) — 成功反馈 = v460 中央横条;
      //   saveMessage 只剩失败红字与 B4 转换等提示在用
      this.setDirty(false); // v120
      this.savedFingerprint = this.fingerprint(); // v140: 保存内容成为新的干净基准
      this.saveFlashSeq++; // v460: 中央「地图已保存」横条 (所有保存入口 — 快捷键/原生菜单 — 都汇于此)
      this.emit();
      void this.backupNow('save', r.text); // v185: 每次 Ctrl+S 备份一次 (异步, 不阻塞保存反馈)
      return true;
    } catch (e) {
      this.saveMessage = tNow('store.save_failed', 'Save failed: {error}', { error: e instanceof Error ? e.message : String(e) });
      this.emit();
      setTimeout(() => { this.saveMessage = null; this.emitPlayback(); }, 2600);
      return false;
    }
  }

  /** v612: 另存为新难度 — 新文件写入成功后才切换当前谱面; 媒体与采样复用, 原文件不覆盖 */
  async saveAsDifficulty(draft: Beatmap, clearObjects: boolean): Promise<boolean> {
    if (this.backupPreviewState) return false; // v707
    const source = this.mapSource;
    if (!this.beatmap || !source) return false;
    const { beatmap, fileName } = createDifficultyCopy(draft, clearObjects);
    if (fileName === source.fileName) return false; // UI 已要求不同难度名; 底层仍防误覆盖原文件
    const target: MapSource = { dir: source.dir, fileName };
    try {
      const r = await saveBeatmap(beatmap, target);
      if (this.playing) this.pause();
      invalidatePath(); // 副本沿用物件 id, 几何缓存不能跨难度复用
      this.beatmap = beatmap;
      this.mapSource = target;
      this.lastSave = r;
      this.saveMessage = null;
      this.selected.clear();
      this.gridSpacing = null;
      this.manualCurveType.clear();
      this.undoStack = []; this.redoStack = [];
      this.setDirty(false);
      this.savedFingerprint = this.fingerprint();
      this.saveFlashSeq++;
      this.emit();
      this.seek(0); // 无论是否清空物件, 新难度都跳到 0:00:000
      void reportMenuState(beatmap, target);
      void this.backupNow('save', r.text);
      return true;
    } catch (e) {
      this.saveMessage = tNow('store.save_failed', 'Save failed: {error}', { error: e instanceof Error ? e.message : String(e) });
      this.emit();
      return false;
    }
  }

  // v185: 谱面自动备份 — Ctrl+S 后 / 每 10 分钟 (App 定时器) 各备份一次;
  // 主进程写 exe 同目录 backup_beatmaps/<艺术家_歌曲名>/<原名_时间戳>.osu, 内容与上次相同则改名去重
  async backupNow(_trigger: 'save' | 'auto' = 'auto', content?: string): Promise<void> {
    const bm = this.beatmap;
    if (!bm || this.backupPreviewState) return; // v707: 预览内容不能自动写入备份历史
    const api = getElectronAPI();
    if (!api?.backupBeatmap) return; // 浏览器/无备份能力 (dev)
    try {
      const m = bm.metadata;
      await api.backupBeatmap({
        artist: m.artist || m.artistUnicode,
        title: m.title || m.titleUnicode,
        origFile: this.mapSource?.fileName ?? mapFileName(bm),
        content: content ?? serializeOsu(bm),
      });
    } catch { /* 备份失败不打断编辑 */ }
  }

  /** v185: 文件菜单「查看备份」→ 主进程开当前谱面备份文件夹 */
  async openBackupFolder(): Promise<void> {
    const bm = this.beatmap;
    const api = getElectronAPI();
    if (!bm || !api?.openBackupFolder) return;
    const m = bm.metadata;
    try { await api.openBackupFolder({ artist: m.artist || m.artistUnicode, title: m.title || m.titleUnicode }); }
    catch { /* 忽略 */ }
  }

  // v707: 备份浏览器预览 — 只切换内存中的 beatmap, 当前 .osu 完全不写; 取消时恢复原编辑状态 (含撤销栈/脏标记/选区/时间)
  private backupPreviewState: {
    beatmap: Beatmap; mapSource: MapSource | null;
    dirty: boolean; savedFingerprint: string | null;
    undoStack: Snapshot[]; redoStack: Snapshot[]; lastSave: SaveOutcome | null;
    currentTime: number; selected: Set<number>; selectedNodes: Map<number, Set<number>>;
    selectedGreenLines: Set<number>; selectedRedLines: Set<number>; selectedEdges: Map<number, Set<number>>;
    gridSpacing: number | null; manualCurveType: Set<number>; historySeq: number; saveMessage: string | null;
    fileName: string;
  } | null = null;

  get backupPreviewActive(): boolean { return !!this.backupPreviewState; }
  get backupPreviewFileName(): string | null { return this.backupPreviewState?.fileName ?? null; }

  /** 只加载备份文本到编辑器预览; 不写磁盘。首份预览保存当前完整状态, 切换其他备份时保留最初状态。 */
  previewBackup(content: string, fileName: string): { ok: boolean; error?: string } {
    if (!this.beatmap || !this.mapSource) return { ok: false, error: tNow('store.backup_preview_no_map', 'Open a saved difficulty before browsing backups') };
    if (this.transformDialog || this.conversionDialog) return { ok: false, error: tNow('store.backup_preview_busy', 'Close the open tool window before previewing a backup') };
    let parsed: Beatmap;
    try { parsed = parseOsu(content); } catch { return { ok: false, error: tNow('store.backup_preview_invalid', 'This backup file cannot be parsed') }; }
    if (!this.backupPreviewState) {
      this.pause();
      this.backupPreviewState = {
        beatmap: this.beatmap, mapSource: this.mapSource,
        dirty: this.dirty, savedFingerprint: this.savedFingerprint,
        undoStack: this.undoStack, redoStack: this.redoStack, lastSave: this.lastSave,
        currentTime: this.currentTime, selected: this.selected, selectedNodes: this.selectedNodes,
        selectedGreenLines: this.selectedGreenLines, selectedRedLines: this.selectedRedLines, selectedEdges: this.selectedEdges,
        gridSpacing: this.gridSpacing, manualCurveType: this.manualCurveType,
        historySeq: this.historySeq, saveMessage: this.saveMessage, fileName,
      };
    } else this.backupPreviewState.fileName = fileName;
    invalidatePath();
    this.resetWheelGesture();
    this.beatmap = parsed;
    this.selected = new Set();
    this.selectedNodes = new Map();
    this.selectedGreenLines = new Set();
    this.selectedRedLines = new Set();
    this.selectedEdges = new Map();
    this.undoStack = []; this.redoStack = [];
    this.gridSpacing = null; this.manualCurveType = new Set();
    this.saveMessage = null;
    this.lastSave = null;
    const t = parsed.general.previewTime > 0 ? parsed.general.previewTime : (parsed.hitObjects[0]?.time ?? 0) - 1000;
    this.seek(Math.max(0, t));
    this.savedFingerprint = this.fingerprint();
    this.setDirty(false);
    this.historySeq++;
    this.emit();
    return { ok: true };
  }

  /** 取消备份预览: 精确恢复预览前的内存编辑状态, 磁盘未改 */
  cancelBackupPreview(): void {
    const p = this.backupPreviewState;
    if (!p) return;
    invalidatePath();
    this.resetWheelGesture();
    this.beatmap = p.beatmap;
    this.mapSource = p.mapSource;
    this.undoStack = p.undoStack; this.redoStack = p.redoStack;
    this.savedFingerprint = p.savedFingerprint;
    this.lastSave = p.lastSave;
    this.selected = p.selected; this.selectedNodes = p.selectedNodes;
    this.selectedGreenLines = p.selectedGreenLines; this.selectedRedLines = p.selectedRedLines; this.selectedEdges = p.selectedEdges;
    this.gridSpacing = p.gridSpacing; this.manualCurveType = p.manualCurveType;
    this.historySeq = p.historySeq;
    this.saveMessage = p.saveMessage;
    this.backupPreviewState = null;
    this.setDirty(p.dirty);
    this.seek(p.currentTime);
    this.emit();
  }

  /** 确认恢复: 先把当前编辑态备份到备份目录, 再把预览内容写回当前 .osu; 任一步失败不改磁盘 */
  async confirmBackupPreview(): Promise<{ ok: boolean; error?: string }> {
    const p = this.backupPreviewState;
    if (!p || !this.beatmap || !p.mapSource) return { ok: false, error: tNow('store.backup_preview_inactive', 'No backup preview is active') };
    const api = getElectronAPI();
    if (!api?.backupBeatmap) return { ok: false, error: tNow('store.backup_preview_unavailable', 'Backup restore is unavailable in this environment') };
    try {
      const m = p.beatmap.metadata;
      const r = await api.backupBeatmap({
        artist: m.artist || m.artistUnicode, title: m.title || m.titleUnicode,
        origFile: p.mapSource.fileName, content: serializeOsu(p.beatmap),
      });
      if (!r.ok) return { ok: false, error: r.error || tNow('store.backup_preview_safety_failed', 'Could not back up the current version; restore cancelled') };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    try {
      const r = await saveBeatmap(this.beatmap, p.mapSource);
      this.lastSave = r;
      this.backupPreviewState = null;
      this.setDirty(false);
      this.savedFingerprint = this.fingerprint();
      this.saveFlashSeq++;
      this.saveMessage = null;
      this.emit();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  private beatmapDocument = new BeatmapDocument(); // v647: 数据所有者下移，以下兼容访问器保持既有 store 内部/测试入口
  private get undoStack(): Snapshot[] { return this.beatmapDocument.undoStack; }
  private set undoStack(v: Snapshot[]) { this.beatmapDocument.undoStack = v; }
  private get redoStack(): Snapshot[] { return this.beatmapDocument.redoStack; }
  private set redoStack(v: Snapshot[]) { this.beatmapDocument.redoStack = v; }
  /** v476: 撤销/重做代数 — restore() 就地深拷贝替换 hitObjects (bm 引用不变), 各转换窗口 useMemo 依赖
   *  [bm, selected, conversionDialog] 感知不到 → 物件引用 stale (幽灵预览停留在撤销前位置, 真身被 hideIds
   *   藏掉 = 「Ctrl+Z 后选不到滑条点」); undo()/redo() 自增此计数, 窗口 memo 依赖它即可拿到新对象 */
  historySeq = 0;
  /** v140: 上次保存/载入时的内容指纹 (六段快照 JSON); dirty = 当前指纹 !== savedFingerprint */
  private get savedFingerprint(): string | null { return this.beatmapDocument.savedFingerprint; }
  private set savedFingerprint(v: string | null) { this.beatmapDocument.savedFingerprint = v; }
  /** v140: 当前谱面内容指纹 — 与 snapshot() 同六段 (撤销回保存态/无实际改动时指纹不变 → 不显示未保存) */
  private fingerprint(): string {
    return dirtyFingerprint(this.beatmap!);
  }
  /** v140: 按内容对比重算脏标记 (挂 emit() 漏斗: 所有数据变更含 undo/redo/拖拽提交都会经过) */
  private refreshDirty() {
    if (!this.beatmap || this.savedFingerprint === null) return;
    this.setDirty(this.fingerprint() !== this.savedFingerprint);
  }
  private clipboard: HitObject[] = [];
  /** v102: 绿线剪贴板 (time 相对 copy 时的共同原点, 与物件共用) */
  private clipboardGreens: TimingPoint[] = [];
  /** v408: 锚点剪贴板 — 选中滑条锚点相对首锚点的偏移序列 (Ctrl+V 插入选中滑条, 与加点同规则);
   *  物件复制会清空它 (粘贴优先级: 锚点剪贴板+单滑条选中 > 物件剪贴板) */
  private nodeClipboard: { x: number; y: number }[] | null = null;
  /** v408: 最后已知光标的 osu 坐标 (EditorCanvas toOsu 每次换算时写; Ctrl+V 锚点粘贴位置用) */
  cursorOsu: { x: number; y: number } | null = null;

  private notifier = new EditorNotifier(); // v648: 通知实现下移，以下公开字段/方法保持 useSyncExternalStore 与验证器兼容
  subscribe = this.notifier.subscribe;
  getVersion = this.notifier.getVersion;
  private get dataVersion(): number { return this.notifier.dataVersion; }
  private set dataVersion(v: number) { this.notifier.dataVersion = v; }
  getDataVersion = this.notifier.getDataVersion;
  emit() { this.notifier.emitData(() => this.refreshDirty()); } // v140/v648: 数据版本与脏检查顺序不变
  /** 播放中的高频 UI 刷新: 重建 UI 但不使 hitsound 事件表失效 (否则每帧重建+重排程 -> 音效叠爆) */
  emitPlayback() { this.notifier.emitPlayback(); }
  /** v245: 播放逐帧刷新独立通道 — 只有真正随播放时间逐帧变化的 UI 订阅 */
  subscribePlaybackFrame = this.notifier.subscribePlaybackFrame;
  getPlaybackFrameVersion = this.notifier.getPlaybackFrameVersion;
  emitPlaybackFrame() { this.notifier.emitPlaybackFrame(); }
  /** 选择集变化: 与谱面数据无关, 不使 hitsound 事件表失效 */
  emitSelection() { this.notifier.emitSelection(); }
  /** v264: 拖拽逐帧只 bump version，不失效数据缓存、不算脏；结束 mouseup 走完整 commitDrag() */
  commitDragFrame() { this.notifier.commitDragFrame(); }

  setBackground(url: string | null) {
    // v449: blob URL 所有权随参数传入 — 换新即 revoke 旧值, 否则每次刷新/换谱都钉住一份完整背景 File
    //   (旧图已解码进 backgroundImg, revoke 只释放 blob 引用, 不影响已加载像素; 同字符串守卫防误销在用 URL)
    const oldUrl = this.backgroundUrl;
    this.backgroundUrl = url;
    if (oldUrl && oldUrl !== url && oldUrl.startsWith('blob:')) URL.revokeObjectURL(oldUrl);
    this.backgroundImg = null;
    if (url) {
      const img = new Image();
      img.onload = () => { this.backgroundImg = img; this.emit(); };
      img.src = url;
    }
  }

  load(bm: Beatmap, audioUrl: string | null, backgroundUrl: string | null = null, samples?: Map<string, File>, source: MapSource | null = null, audioKey: string | null = null, initialDirty = false, preservePlayback = false) {
    this.backupPreviewState = null; // v707: 主动换谱时结束备份预览 (不写盘)
    if (this.playing && !preservePlayback) this.pause(); // v584/v600: 换图必暂停; 仅右上角刷新显式保留播放
    // v600: preservePlayback=true 时 playing 保持 true, App 随后的 seek 会在新谱面上重锚定音频/hitsound
    this.bassUnavailable = false; // v599: 单个文件/设备失败只回退当前谱面, 换图允许重试原生 BASS
    this.resetWheelGesture(); // v514: 换谱后不得补发上一张谱的滚轮余量
    invalidatePath(); // v378: 换谱几何缓存全部失效 — pathCache 按物件 id 缓存, 新谱物件 id 与旧谱滑条
    //   重合时 hitTest/渲染沿用旧几何 (点不中/画错形状); restore() 已有同款清理, load 漏了
    this.beatmap = bm;
    this.mapSource = source;
    // v726: 每图偏移 (lazer 每图 Offset 的用户设置, 按谱面来源/文件名持久化; 未保存谱面用元数据)
    this.beatmapOffsetStorageKey = beatmapOffsetKey(bm, source);
    this.beatmapOffsetMs = getBeatmapOffsetMs(this.beatmapOffsetStorageKey);
    this.lastSave = null;
    this.saveMessage = null;
    this.pendingAction = null; // v120: 新谱面已载入, 丢弃未执行的提示动作
    this.setDirty(initialDirty); // v120/v521: 普通载入干净; 新建谱面首次保存前必须提示
    this.savedFingerprint = initialDirty ? null : this.fingerprint(); // v521: 新建在首次保存前不建立干净基准
    this.selected.clear();
    this.gridSpacing = null; // v373: 载入/刷新后间距跟随新谱面 GridSize, 清除手动覆盖
    this.manualCurveType.clear(); // v394: 换谱清空「手动改过曲线类型」记录 (仅本次编辑, 不存档)
    this.undoStack = []; this.redoStack = [];
    this.currentTime = bm.general.previewTime > 0 ? bm.general.previewTime : (bm.hitObjects[0]?.time ?? 0) - 1000;
    if (this.currentTime < 0) this.currentTime = 0;
    this.hitBuffers.clear();
    this.stopSlideLoops();
    this.slideLoops = [];
    this.loopCursor = 0;
    if (samples?.size) this.decodeSamples(samples);
    this.setAudio(audioUrl, audioKey); // v444: audioKey 命中缓存则跳过重新解码
    this.setBackground(backgroundUrl);
    this.emit();
    void reportMenuState(bm, source); // v77: Electron 原生 "文件" 菜单状态 (非 Electron 无操作)
  }

  /** 异步解码谱面目录自带的 hitsound 采样 (无采样则播放时保持静音, 不再用合成音) */
  private async decodeSamples(files: Map<string, File>) {
    const token = ++this.samplesToken;
    if (!this.actx) this.actx = new AudioContext();
    const actx = this.actx;
    await Promise.all([...files].map(async ([stem, file]) => {
      try {
        const buf = await actx.decodeAudioData(await file.arrayBuffer());
        if (token === this.samplesToken) this.hitBuffers.set(stem, buf);
      } catch { /* 单个采样解码失败忽略 */ }
    }));
  }

  setAudio(url: string | null, audioKey: string | null = null) {
    this.stopSource();
    if (this.audio) { this.audio.pause(); this.audio = null; }
    this.htmlAudioActive = false; // v509
    // 歌曲更换: 旧变速节点持有旧 PCM, 销毁待重建
    this.destroyTempoNode(); // v447: 收口为销毁助手 (含在途加载令牌 + 播完定时器)
    this.destroyRateNode();
    // v444: 文件身份未变 (刷新谱面/同曲换难度) — 直接复用解码结果, 跳过 fetch+decodeAudioData 秒级耗时;
    //   时长已知 (buffer.duration), v442 的元数据探针也不必跑
    if (url && audioKey && this.audioCache?.key === audioKey) {
      // v449: 命中时新 URL 从未被消费 (不 fetch 不解码) — 立即 revoke 释放其钉住的整份 File;
      //   audioUrl 继续指旧 URL (同一文件, 旧 URL 仍有效), 否则每次刷新漏一份音频 blob (主进程 blob 存储单调上涨)
      if (url !== this.audioUrl && url.startsWith('blob:')) URL.revokeObjectURL(url);
      this.audioBuffer = this.audioCache.buffer;
      this.audioMetaDuration = this.audioBuffer.duration;
      this.degradedSync = false;
      this.ensureClock();
      // v447: 不再预热变速引擎 — 引擎各持整份 PCM 副本 (实测 ~48MB/130s@48k), 首次变速播放经 play() 既有兜底懒建
      this.emit();
      return;
    }
    // v449: blob URL 所有权随参数传入 — 换新即 revoke 旧值 (旧值所钉 File 随即可 GC);
    //   新 URL 在解码期供 fetch/探针使用, 之后仅作身份记录, 下次换新时回收 — 任意时刻至多存活 1 份
    const oldAudioUrl = this.audioUrl;
    this.audioUrl = url;
    if (oldAudioUrl && oldAudioUrl !== url && oldAudioUrl.startsWith('blob:')) URL.revokeObjectURL(oldAudioUrl);
    this.audioBuffer = null;
    this.audioMetaDuration = 0; // v442: 换歌即作废旧探针时长
    this.degradedSync = false;
    if (url) {
      // v442: 解码是秒级耗时, 先用元数据探针尽早拿到时长, 避免时间轴先按谱面长度画、解码后整体跳变
      const probe = new Audio();
      probe.preload = 'metadata';
      probe.src = url;
      probe.addEventListener('loadedmetadata', () => {
        if (this.audioUrl === url && isFinite(probe.duration) && probe.duration > 0) {
          this.audioMetaDuration = probe.duration;
          this.emit();
        }
        probe.removeAttribute('src'); // 拿到元数据即释放, 不占用连接 (v449: 过期探针也要释放, 移出匹配分支)
      });
      // 优先 Web Audio 解码 (采样级精度); 失败退回 HTMLAudio (降级模式)
      fetch(url).then(r => r.arrayBuffer()).then(buf => {
        if (this.audioUrl !== url) return;
        if (!this.actx) this.actx = new AudioContext();
        this.ensureClock(); // 尽早创建时钟, 让相位跟踪预热
        return this.actx.decodeAudioData(buf);
      }).then(decoded => {
        if (decoded && this.audioUrl === url) {
          this.audioBuffer = decoded;
          if (audioKey) this.audioCache = { key: audioKey, buffer: decoded }; // v444: 解码成功入缓存
          // v447: 不再预热变速引擎 (v382 曾预热当前模式) — 引擎节点各持整份 PCM 副本, 常驻几十~上百 MB;
          //   首次慢放走 play() 的 v509 兜底: 本次用 <audio preservesPitch>, 引擎就绪后自动重进, 全程不降调
          this.emit();
        }
      }).catch(() => {
        if (this.audioUrl !== url) return;
        this.degradedSync = true;
        this.audio = new Audio(url);
        this.audio.volume = musicGain(); // v144: 兜底 <audio> 同样受歌曲音量控制 (音量设置在 applyVolumeBuses 同步)
        // 变速 (v295: 跟随 rateAdjustPitch — 变调=原生 playbackRate 重采样; 不变调=浏览器 time-stretch)
        this.audio.preservesPitch = !this.rateAdjustPitch;
        (this.audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = !this.rateAdjustPitch;
        this.audio.addEventListener('ended', () => { this.playing = false; this.emit(); });
      });
    }
  }

  /** v382/v650: 变速变调重采样引擎节点创建与销毁由 TempoRateNodes 负责 */
  private ensureRateNode() {
    if (!this.actx || !this.audioBuffer) return;
    this.tempoRateNodes.ensureRateNode(this.actx, this.audioBuffer);
  }

  /** signalsmith-stretch 变速不变调引擎: 创建节点并送入解码后的 PCM (幂等, 异步) */
  private ensureTempoNode() {
    if (!this.actx || !this.audioBuffer) return;
    this.tempoRateNodes.ensureTempoNode(this.actx, this.audioBuffer);
  }

  /** v447/v650: 销毁不变调引擎，加载代际防复活由 TempoRateNodes 负责 */
  private destroyTempoNode() { this.tempoRateNodes.destroyTempoNode(); }

  /** v447/v650: 销毁变调重采样引擎 */
  private destroyRateNode() { this.tempoRateNodes.destroyRateNode(); }

  /** v599/v649: 用 lazer 同源 BASS FX Tempo 播放慢放音乐; 返回 false 时沿用原 Web Audio 支路 */
  private startBass(offset: number): boolean {
    const api = getElectronAPI();
    if (!api || !this.beatmap || !this.audioBuffer || !this.audioUrl || this.bassUnavailable) return false;
    return this.bassDriver.start({
      api, offset, rate: this.playbackRate, volume: musicGain(), duration: this.audioBuffer.duration,
      audioUrl: this.audioUrl, audioFilename: this.beatmap.general.audioFilename,
      folderRel: this.mapSource?.dir.serverRel, serverRoot: this.mapSource?.dir.serverRoot,
    });
  }

  private stopBass(pauseOnly = false) {
    this.bassDriver.stop(pauseOnly); // v649: 代际、IPC、轮询和位置清理均由驱动负责
  }

  // 调试: 最近排程的 hitsound 记录 (排查"音效不对"类问题用, 上限 300 条)
  debugLog: { mapTimeMs: number; soundId: string; volume: number; used: string; kind: string }[] = [];
  private debugPush(mapTimeMs: number, soundId: string, volume: number, used: string, kind: string) {
    this.debugLog.push({ mapTimeMs, soundId, volume, used, kind });
    if (this.debugLog.length > 300) this.debugLog.splice(0, this.debugLog.length - 300);
  }

  /** hitsound 总线: 所有 hitsound voice 的 GainNode 先接此总线, 再统一进 destination (v101) */
  private ensureHitBus(): GainNode {
    if (!this.actx) this.actx = new AudioContext();
    if (!this.hitBus) {
      this.hitBus = this.actx.createGain();
      this.hitBus.gain.value = HITSOUND_BUS_GAIN * effectsGain(); // v144: 主*音效音量
      this.hitBus.connect(this.actx.destination);
    }
    return this.hitBus;
  }

  /** v144: 音乐总线 (常速 source / 变速 tempoNode 统一经此进 destination; 增益 = 主*歌曲音量) */
  private ensureMusicBus(): GainNode {
    if (!this.actx) this.actx = new AudioContext();
    if (!this.musicBus) {
      this.musicBus = this.actx.createGain();
      this.musicBus.gain.value = musicGain();
      this.musicBus.connect(this.actx.destination);
    }
    return this.musicBus;
  }

  /** v144: 音量调整后同步现存总线/兜底 <audio> (新建总线在 ensure 时读单例, 无需同步) */
  private applyVolumeBuses() {
    if (this.hitBus) this.hitBus.gain.value = HITSOUND_BUS_GAIN * effectsGain();
    if (this.musicBus) this.musicBus.gain.value = musicGain();
    if (this.audio) this.audio.volume = musicGain();
    if (this.bassActive) void getElectronAPI()?.bassVolume(musicGain()); // v599
  }

  /** 登记 voice 并执行并发上限 (v122): 只数与新 voice 同时发声的旧 voice, 超限最老在新 voice 发声时刻
   *  快速淡出后停止 (防咔哒); ended 后注销。startCtx/endCtx = AudioContext 时间 (秒), endCtx 缺省 = 自然播完 */
  private trackVoice(buf: AudioBuffer, src: AudioBufferSourceNode, gain: GainNode, startCtx: number, endCtx = startCtx + buf.duration) {
    const rec = { src, gain };
    this.allHitVoices.add(rec); // v251
    for (const old of this.voiceLimiter.register(buf, rec, startCtx, endCtx)) {
      old.v.gain.gain.setTargetAtTime(0, startCtx, 0.008); // ~25ms 淡出
      try { old.v.src.stop(startCtx + 0.05); } catch { /* noop */ }
    }
    src.addEventListener('ended', () => {
      this.allHitVoices.delete(rec); // v251
      this.voiceLimiter.release(buf, rec);
      this.debugVoiceStats.active = this.voiceLimiter.totalCount();
    });
    this.debugVoiceStats.active = this.voiceLimiter.totalCount();
    if (this.debugVoiceStats.active > this.debugVoiceStats.maxSeen) this.debugVoiceStats.maxSeen = this.debugVoiceStats.active;
  }

  /** v122: 立即停止全部 hitsound voice (暂停/换谱/引擎停止; 含已预排程未发声的 — 否则暂停后音效还在响)
   *  v251: 改走 allHitVoices 主集 — 只 drain 限流器会漏掉"已被并发上限逐出"的 voice:
   *  它们已被移出限流器队列, 淡出/停止排程在旧时间线上, seek 后仍在错误时刻发声
   *  (播放中滚滚轮后退时, 同一段落的 hitsound 幽灵重播层层叠加 => 16k+ 糊掉/音质劣化) */
  private stopAllHitVoices() {
    this.voiceLimiter.drain(); // 清空限流器队列 (voice 本体由主集统一停止)
    for (const v of this.allHitVoices) { try { v.src.stop(); } catch { /* noop */ } }
    this.allHitVoices.clear();
    this.debugVoiceStats.active = 0;
  }

  private ensureClock(): AudioClock {
    if (!this.actx) this.actx = new AudioContext();
    if (!this.clock) {
      this.clock = new AudioClock({
        ctxNow: () => this.actx!.currentTime,
        perfNow: () => performance.now(),
        outputLatency: () => {
          const a = this.actx as AudioContext & { outputLatency?: number };
          return a.outputLatency ?? a.baseLatency ?? 0;
        },
      });
      this.scheduler = new HitSoundScheduler(this.clock, {
        schedule: (at, soundId, fallbacks, volume) => {
          if (!this.actx) return;
          // v251: when 吸附到采样整数 — Chromium 对非采样整数 when 的 source 走线性插值渲染
          // (实测偏移 0.5 采样: 16kHz -6dB / 22kHz -17dB, 听感 = 高频消失); 44.1kHz 设备上
          // 整数 ms 的事件时刻也天然不是采样整数 (1ms = 44.1 采样), 必须逐 voice 吸附;
          // 误差 ≤ 0.5 采样 (~10µs), 对可闻时序/相位无影响
          const sr = this.actx.sampleRate;
          at = Math.round(at * sr) / sr;
          // 回退链: 谱面自定义(含序号回退) -> 默认同 set -> 默认 normal 同音效
          let buf = this.hitBuffers.get(soundId);
          let used = soundId;
          if (!buf && fallbacks) for (const f of fallbacks) { buf = this.hitBuffers.get(f); if (buf) { used = f; break; } }
          if (!buf) {
            // v727: 皮肤显式静音 (空 sliderslide/slidertick 等) 直接静音, 不回退内置默认
            if (this.silencedSkinStems.has(soundId)) { this.debugPush(NaN, soundId, volume ?? 100, 'SILENCED', 'hit'); return; }
            buf = this.defaultBuffers.get(soundId); if (buf) used = 'def:' + soundId;
          }
          if (!buf) {
            const sound = soundId.slice(soundId.indexOf('-') + 1).replace(/\d+$/, '');
            if (this.silencedSkinStems.has(`normal-${sound}`)) { this.debugPush(NaN, soundId, volume ?? 100, 'SILENCED', 'hit'); return; }
            buf = this.defaultBuffers.get(`normal-${sound}`);
            if (buf) used = `def:normal-${sound}`;
          }
          if (!buf) { this.debugPush(NaN, soundId, volume ?? 100, 'MISS', 'hit'); return; }
          this.debugPush(NaN, soundId, volume ?? 100, used, 'hit');
          const src = this.actx.createBufferSource();
          src.buffer = buf;
          // lazer: 采样音量 (hitSample/timing point, 下限 5%) 经 GainNode 应用
          const gain = this.actx.createGain();
          gain.gain.value = (volume ?? 100) / 100;
          src.connect(gain);
          gain.connect(this.ensureHitBus()); // v101: 经 hitsound 总线 (余量), 不直接接 destination
          // v122: 发声起点 = max(排程时刻, 现在) — 已过时刻立即发声; 只把发声中的 voice 计入并发上限
          this.trackVoice(buf, src, gain, Math.max(at, this.actx.currentTime));
          src.start(at);
        },
      });
    }
    this.ensureDefaultSamples();
    return this.clock;
  }

  /** 加载 osu! 经典默认 hitsound (public/samples/, 一次性, 谱面无自定义采样时回退) */
  private ensureDefaultSamples() {
    if (this.defaultsLoading) return;
    this.defaultsLoading = true;
    if (!this.actx) this.actx = new AudioContext();
    const actx = this.actx;
    const base = import.meta.env.BASE_URL || '/';
    for (const stem of [...DEFAULT_SAMPLE_STEMS, ...DEFAULT_SLIDER_STEMS]) {
      fetch(`${base}samples/${stem}.wav`)
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then(ab => actx.decodeAudioData(ab))
        // 皮肤目录已覆盖的 stem 不被迟到的默认采样回写
        .then(buf => { if (!this.skinSampleStems.has(stem)) this.defaultBuffers.set(stem, buf); })
        .catch(() => { /* 单个默认采样加载失败忽略 */ });
    }
  }

  /**
   * 应用皮肤目录中的 hitsound 采样: 覆盖同名默认 stem (osu! 行为: 皮肤音效优先于内置默认).
   * v727: 皮肤里存在但为空/解码失败/0 时长的文件 = 显式静音 (stable 常见做法: 0 字节 sliderslide/slidertick),
   *   记入 silencedSkinStems 并移除内置缓冲, 播放时不再回退 normal-同音效; 皮肤完全缺文件的 stem 仍用内置默认.
   */
  async applySkinSamples(files: Map<string, File>): Promise<number> {
    if (!this.actx) this.actx = new AudioContext();
    const actx = this.actx;
    let loaded = 0;
    await Promise.all([...files].map(async ([stem, file]) => {
      try {
        const data = await file.arrayBuffer();
        const buf = data.byteLength > 0 ? await actx.decodeAudioData(data) : null;
        if (buf && buf.duration > 0) {
          this.defaultBuffers.set(stem, buf);
          this.silencedSkinStems.delete(stem);
          loaded++;
        } else {
          this.defaultBuffers.delete(stem);
          this.silencedSkinStems.add(stem);
        }
        this.skinSampleStems.add(stem);
      } catch {
        // v727: 损坏/空文件同样按显式静音处理, 不让内置默认采样回填
        this.defaultBuffers.delete(stem);
        this.silencedSkinStems.add(stem);
        this.skinSampleStems.add(stem);
      }
    }));
    return loaded;
  }

  /** 移除皮肤目录采样, 重新加载内置默认 hitsound */
  resetSkinSamples() {
    for (const stem of this.skinSampleStems) this.defaultBuffers.delete(stem);
    this.skinSampleStems.clear();
    this.silencedSkinStems.clear();
    this.defaultsLoading = false;
    this.ensureDefaultSamples();
  }

  private stopSource(pauseOnly = false) {
    this.stopBass(pauseOnly); // v623: 用户暂停保留原生流; 换谱/重建仍销毁
    if (this.source) { try { this.source.onended = null; this.source.stop(); } catch { /* noop */ } this.source = null; }
    if (this.sourceGain) { try { this.sourceGain.disconnect(); } catch { /* noop */ } this.sourceGain = null; } // v216
    if (this.tempoEndTimer) { clearTimeout(this.tempoEndTimer); this.tempoEndTimer = null; }
    if (this.tempoNode) { try { this.tempoNode.stop(); } catch { /* noop */ } }
    this.tempoActive = false;
    if (this.rateEndTimer) { clearTimeout(this.rateEndTimer); this.rateEndTimer = null; } // v382
    if (this.rateNode) { try { this.rateNode.stop(); } catch { /* noop */ } }
    this.rateActive = false;
    this.stopAllHitVoices(); // v122: 引擎停止时 hitsound 一起停 (暂停/换谱/变速重启都经此处)
  }

  /** 重建 hitsound 事件表 (谱面数据变更后懒重建): 按物件 hitSample/timing point/[General] 解析 sample set 与自定义序号 */
  private rebuildEventsIfDirty() {
    if (!this.scheduler || !this.beatmap || this.eventsVersion === this.dataVersion) return;
    this.eventsVersion = this.dataVersion;
    const bm = this.beatmap;
    const defSet = setNumFromGeneral(bm.general.sampleSet);
    const events: HitSoundEvent[] = [];
    const loops: NonNullable<SliderSoundPlan['slide']>[] = [];
    for (const o of bm.hitObjects) {
      if (o.type === 'slider') {
        // 滑条: 头/边缘/tick 全部由 planSliderSounds 规划 (含音量与 set 继承)
        const plan = planSliderSounds(bm, o);
        for (const e of [...plan.head, ...plan.edges, ...plan.ticks])
          events.push({ mapTimeMs: e.timeMs, soundId: e.soundId, fallbacks: e.fallbacks, volume: e.volume });
        if (plan.slide) loops.push(plan.slide);
        continue;
      }
      const hs = parseHitSample(o.hitSampleRaw);
      const tp = timingAt(bm.timingPoints, o.time);
      const tpSet = (tp.green ?? tp.red).sampleSet || defSet;
      const normalSet = hs.normalSet || tpSet;
      const additionSet = hs.additionSet || normalSet;
      // lazer: hitSample.volume > 0 覆盖, 否则 timing point volume (下限 5%)
      const volume = objectVolume(bm.timingPoints, o.time, hs.volume);
      for (const sid of soundsForHitSound(o.hitSound ?? 0)) {
        const set = sid === 'hitnormal' ? normalSet : additionSet;
        const cands = stemCandidates(sid, set, hs.customIndex);
        events.push({ mapTimeMs: o.time, soundId: cands[0], fallbacks: cands.slice(1), volume });
      }
    }
    events.sort((a, b) => a.mapTimeMs - b.mapTimeMs);
    loops.sort((a, b) => a.startMs - b.startMs);
    // v724: 事件表重建不等于滑条循环计划变化 — 仅循环计划真的变了才停/重排循环音,
    // 否则播放中 Ctrl/Alt+滚轮触发的重建会让 sliderslide 每滚一格都被重启一次.
    const loopsChanged = JSON.stringify(loops) !== JSON.stringify(this.slideLoops);
    this.slideLoops = loops;
    this.scheduler.setEvents(events);
    // v724: 事件表重建 (播放中 emit 也会触发) 只对准游标, 保留 lookahead 内已排程 voice 的去重记录;
    // 不能在这里 resync() 清空并把同一事件再排一次 — Ctrl/Alt+滚轮改细分/缩放时 hitsound 会叠响变大.
    this.scheduler.resyncKeepScheduled();
    if (loopsChanged) this.resyncLoops(true); // v724: 循环计划变化才重排; 保留已排程节拍点
    // v156: 节拍器拍点表随谱面数据重建 (v734: 提取 helper)
    this.rebuildMetronomeBeats();
    this.resyncMetro(true); // v724: 数据重建保留已排程节拍点 (Ctrl/Alt+滚轮不重排不叠响)
  }

  // ---- v156: 节拍器 (原生 Timing 菜单「节拍器」开关; 走 hitsound 总线 lookahead 排程, 与 hitsound 同精度) ----
  /** 节拍器开关 (原生菜单 checkbox 勾选状态经 timing-menu-state 回显) */
  metronome = false;
  private metroBeats: { t: number; down: boolean }[] = [];
  private metroCursor = 0;
  /** v724: 已排程的节拍点 (事件表重建时跳过, 避免 Ctrl/Alt+滚轮触发的重建把同一拍再排一次) */
  private metroScheduled: { key: string; t: number }[] = [];

  toggleMetronome() {
    this.metronome = !this.metronome;
    this.resyncMetro();
    this.emitPlayback(); // 菜单勾选状态上报依赖订阅通知
  }

  private rebuildMetronomeBeats() {
    const bm = this.beatmap;
    if (!bm) { this.metroBeats = []; return; }
    this.metroBeats = metronomeBeats(bm.timingPoints, this.songLength());
  }

  /** seek/重建后: 节拍器游标重新对准 (与 resyncLoops 同模式); keepScheduled = 非 seek 的数据重建不丢已排程记录 */
  private resyncMetro(keepScheduled = false) {
    const now = this.clock?.rawNowMs() ?? 0;
    this.metroCursor = 0;
    while (this.metroCursor < this.metroBeats.length && this.metroBeats[this.metroCursor].t < now - 5) this.metroCursor++;
    this.metroScheduled = keepScheduled ? this.metroScheduled.filter(s => s.t >= now - 5) : [];
  }

  /** 播放中每帧 (positionMs 内调用): 排程 lookahead 250ms 内的拍点 (首拍 whistle 全量, 其余 hitnormal 七成) */
  private tickMetronome() {
    if (!this.metronome || !this.actx || !this.clock || !this.clock.running) return;
    const horizon = this.clock.rawNowMs() + 250;
    while (this.metroCursor < this.metroBeats.length && this.metroBeats[this.metroCursor].t <= horizon) {
      const b = this.metroBeats[this.metroCursor++];
      const key = `${b.t}|${b.down ? 1 : 0}`; // v724
      const done = this.metroScheduled.findIndex(s => s.key === key);
      if (done >= 0) { this.metroScheduled.splice(done, 1); continue; }
      const at0 = this.clock.ctxTimeForMapTime(b.t);
      if (at0 === null) continue; // 已开始的拍不补播 (与 seek 静音一致)
      const srM = this.actx.sampleRate;
      const at = Math.round(at0 * srM) / srM; // v251: 采样网格吸附 (同 sink.schedule)
      const buf = this.defaultBuffers.get(b.down ? 'normal-hitwhistle' : 'normal-hitnormal') ?? this.defaultBuffers.get('normal-hitnormal');
      if (!buf) continue;
      const src = this.actx.createBufferSource();
      src.buffer = buf;
      const gain = this.actx.createGain();
      gain.gain.value = b.down ? 1 : 0.7;
      src.connect(gain);
      gain.connect(this.ensureHitBus());
      const startAt = Math.max(at, this.actx.currentTime);
      this.trackVoice(buf, src, gain, startAt, startAt + buf.duration);
      src.start(at);
      this.metroScheduled.push({ key, t: b.t });
    }
    const later = this.clock.rawNowMs();
    this.metroScheduled = this.metroScheduled.filter(s => s.t >= later - 5);
  }

  /** 每帧调用 (暂停中也要): 预热/维持时钟相位跟踪 */
  tickClock() { beginLifecycleFrame(); this.clock?.trackPhase(); } // v197: 每帧推进 lifecycle memo 帧号

  /** 播放中每帧: 排程 lookahead 内的 sliderslide 循环音 */
  private tickSlideLoops() {
    if (!this.actx || !this.clock || !this.clock.running) return;
    const horizon = this.clock.rawNowMs() + 250;
    while (this.loopCursor < this.slideLoops.length && this.slideLoops[this.loopCursor].startMs <= horizon) {
      const lp = this.slideLoops[this.loopCursor++];
      const srL = this.actx.sampleRate; // v251: 采样网格吸附 (同 sink.schedule)
      const at0 = this.clock.ctxTimeForMapTime(lp.startMs);
      const endAt0 = this.clock.ctxTimeForMapTime(lp.endMs);
      if (at0 === null) continue; // 已开始的循环不补播 (与 seek 静音一致)
      const at = Math.round(at0 * srL) / srL;
      const endAt = endAt0 === null ? null : Math.round(endAt0 * srL) / srL;
      // v727: 皮肤显式静音的 sliderslide 不回退内置默认
      const silenced = this.silencedSkinStems.has(lp.soundId);
      const buf = this.hitBuffers.get(lp.soundId) ?? (silenced ? undefined
        : (this.defaultBuffers.get(lp.soundId) ?? this.defaultBuffers.get('normal-sliderslide')));
      if (!buf) continue;
      this.debugPush(lp.startMs, lp.soundId, lp.volume ?? 100, 'loop:' + lp.soundId, 'loop');
      const src = this.actx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = this.actx.createGain();
      gain.gain.value = (lp.volume ?? 100) / 100;
      src.connect(gain);
      gain.connect(this.ensureHitBus()); // v101: 循环音同样走 hitsound 总线
      // v122: 循环音 end = 排程停止时刻 (无则按长时), 同样只计发声中的 voice
      this.trackVoice(buf, src, gain, Math.max(at, this.actx.currentTime), endAt ?? Math.max(at, this.actx.currentTime) + 3600);
      src.start(at);
      if (endAt !== null) src.stop(endAt);
      this.activeLoopNodes.add(src);
      src.onended = () => { this.activeLoopNodes.delete(src); };
    }
  }

  /** 立即停止全部循环音 (暂停/seek/换谱) */
  private stopSlideLoops() {
    for (const s of this.activeLoopNodes) { try { s.onended = null; s.stop(); } catch { /* noop */ } }
    this.activeLoopNodes.clear();
  }

  /** seek/重建后: 循环音指针重新对准; keepScheduled = 非 seek 的数据重建 (v724) */
  private resyncLoops(keepScheduled = false) {
    this.stopSlideLoops();
    const now = this.clock?.rawNowMs() ?? 0;
    this.loopCursor = 0;
    while (this.loopCursor < this.slideLoops.length && this.slideLoops[this.loopCursor].startMs < now - 5) this.loopCursor++;
    this.resyncMetro(keepScheduled); // v156: 节拍器游标一并对准 (seek/变速重启都经此处)
  }

  // 当前精确播放位置 (ms): 对齐人耳可闻位置, WebAudio 时钟误差 < 1ms
  positionMs(): number {
    if (this.playing && this.audioBuffer && this.clock && !this.htmlAudioActive) { // v509: HTML 慢放兜底不能读未启动的 WebAudio 时钟
      this.rebuildEventsIfDirty();
      this.scheduler?.tick();
      this.tickSlideLoops();
      this.tickMetronome(); // v156: 节拍器 (开关见原生 Timing 菜单)
      // v261: 恢复播放防闪回 — play() 锚定 20ms 后启动, heardNowMs 再减 outputLatency (~5-40ms),
      // 启动后最初几帧位置比暂停点早几十 ms, 画面瞬间跳回更早内容 (用户反馈); 钳制不低于暂停点,
      // 时钟自然超过后放行 (hitsound 排程走 rawNowMs/ctxTimeForMapTime, 不受此钳制影响)
      const bassPosition = this.bassDriver.positionMs(this.playbackRate); // v649: 最新原生样本直接外推，无高水位或校准
      // v726: BASS 为 Track 原始位置, 谱面时钟 = Track 位置 + lazer 偏移层; Web Audio 时钟已按谱面时间锚定
      const h = bassPosition !== null ? bassPosition + this.appliedPlaybackOffsetMs() : this.clock.heardNowMs();
      if (this.resumeFloorMs !== null) {
        if (this.bassActive) this.resumeFloorMs = null;
        else {
          if (h < this.resumeFloorMs) return this.resumeFloorMs;
          this.resumeFloorMs = null;
        }
      }
      return h;
    }
    if (this.playing && this.audio) return this.audio.currentTime * 1000 + this.appliedPlaybackOffsetMs();
    return this.currentTime;
  }

  snapshot(): Snapshot {
    return this.beatmapDocument.snapshot(this.beatmap!); // v647: 六段数据与 rawSections 深拷贝由文档层负责
  }

  /** v379: 入栈快照 (不含预览回滚) — pushUndo / beginDrag(预览会话起步) 共用 */
  private pushSnapshot() {
    this.beatmapDocument.pushSnapshot(this.beatmap!); // v647: 50 步上限与 redo 清理保持原实现
  }

  pushUndo() {
    // v345: 预览会话中任何快照前先无条件回滚到基准 (原 v331 只在选区变化时回滚 — 选区不变的
    //   入栈路径, 如预览中改节拍细分/按编辑快捷键, 会把预览态混进快照 = 撤销链错位,
    //   「不能撤销到上次保存」的 B 类根因); 回滚幂等 (commitTransformPreview 已先回滚一次)
    if (this.tfBackup) this.restoreTransformBackup();
    this.pushSnapshot();
  }

  restore(s: Snapshot) {
    invalidatePath(); // 几何缓存全部失效, 防止旧滑条残留
    this.beatmapDocument.restore(this.beatmap!, s); // v647: 保持 Beatmap 引用并深拷贝恢复六段数据
    this.gridSpacing = null; // v373: 撤销/重做后间距跟随恢复出的 editor.gridSize, 清除手动覆盖
  }

  undo() {
    if (!this.undoStack.length) return;
    // v379: 变换预览会话中撤销 (窗口开着时 Ctrl+Z 可用) — 先回滚未提交预览再撤销,
    //   撤销后以新状态重立预览基准 (窗口保持打开, 继续调值预览相对新基准); 重做对称
    const pv = this.tfBackup ? 'obj' : this.tfNodeBackup ? 'node' : null;
    if (pv === 'obj') this.restoreTransformBackup(); else if (pv === 'node') this.restoreNodeTransformBackup();
    this.redoStack.push(this.snapshot());
    this.restore(this.undoStack.pop()!);
    if (pv === 'obj') this.beginTransformPreview(); else if (pv === 'node') this.beginNodeTransformPreview();
    this.historySeq++; // v476
    this.emit();
  }

  redo() {
    if (!this.redoStack.length) return;
    // v379: 预览会话感知, 同 undo
    const pv = this.tfBackup ? 'obj' : this.tfNodeBackup ? 'node' : null;
    if (pv === 'obj') this.restoreTransformBackup(); else if (pv === 'node') this.restoreNodeTransformBackup();
    this.undoStack.push(this.snapshot());
    this.restore(this.redoStack.pop()!);
    if (pv === 'obj') this.beginTransformPreview(); else if (pv === 'node') this.beginNodeTransformPreview();
    this.historySeq++; // v476
    this.emit();
  }

  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  addObject(o: HitObject) {
    if (!this.beatmap) return;
    this.pushUndo();
    // v329: stable 语义 — 同时间点已存在物件时自动删除旧物件 (放置顶替, 一次 undo)
    this.beatmap.hitObjects = this.beatmap.hitObjects.filter(x => x.time !== o.time);
    this.beatmap.hitObjects.push(o);
    this.beatmap.hitObjects.sort((a, b) => a.time - b.time);
    this.emit();
  }

  deleteSelected() {
    if (!this.beatmap) return;
    const delObjs = this.selected.size > 0 && !this.lockNotes; // v115: 锁定物件时跳过物件删除 (绿线照删)
    if (!delObjs && !this.selectedGreenLines.size && !this.selectedRedLines.size) return;
    this.pushUndo();
    if (delObjs) {
      this.beatmap.hitObjects = this.beatmap.hitObjects.filter(o => !this.selected.has(o.id));
      this.selected.clear();
      this.selectedNodes.clear();
      this.selectedEdges.clear();
    }
    // v113: 选中的绿线一并删除 (按 time 键, 红线不受影响)
    if (this.selectedGreenLines.size) {
      this.beatmap.timingPoints = this.beatmap.timingPoints.filter(tp => tp.uninherited || !this.selectedGreenLines.has(tp.time));
      this.selectedGreenLines.clear();
    }
    // v729: 红线选区独立删除 (与绿线同一 undo 步)
    if (this.selectedRedLines.size) {
      this.beatmap.timingPoints = this.beatmap.timingPoints.filter(tp => !tp.uninherited || !this.selectedRedLines.has(tp.time));
      this.selectedRedLines.clear();
    }
    this.emit();
  }

  /**
   * v424: 批量删除选中滑条锚点 (Delete 键, 节点选区非空时 App 路由到这里, 见 App.tsx 'delete' 分支) —
   *  - 同坐标配对组整组删 (withRedPartners 展开, 与 v401 选中语义一致);
   *  - 头/尾被删: 剩余首/尾点成新头/尾 (v400 同款数组平移);
   *  - 删后剩余 <2 控制点 → 删整个滑条物件 (避免非法物件);
   *  - curveType 保型/重解析与右键单点删除同口径 (resolveSliderCurveType, v394 manualCurveType 例外);
   *    resnapSliderLength (遵守 v406 尾吸附开关); invalidatePath; 一次 undo;
   *  - 清空节点选区, 物件选区保留; lockNotes 时不动 (与 deleteSelected 物件层一致)。
   */
  deleteSelectedNodes() {
    const bm = this.beatmap;
    if (!bm || this.lockNotes || !this.selectedNodes.size) return;
    const sel = withRedPartners(bm, this.selectedNodes); // v401: 同坐标整组
    this.pushUndo();
    const delIds = new Set<number>();
    for (const [id, idxSet] of sel) {
      const o = bm.hitObjects.find(x => x.id === id);
      if (!o || o.type !== 'slider') continue;
      const ctrl = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
      const next = deleteSliderPoints(ctrl, idxSet);
      if (!next) { delIds.add(id); invalidatePath(id); continue; } // 剩余 <2 → 删整物件
      o.x = next[0].x; o.y = next[0].y;
      o.curvePoints = next.slice(1).map(p => ({ ...p }));
      // v394: 手动改过曲线类型的滑条不强制改型 (与 EditorCanvas applySliderPoints 同口径)
      if (!this.manualCurveType.has(o.id)) o.curveType = resolveSliderCurveType(next, o.curveType ?? 'L');
      resnapSliderLength(bm, o, this.beatSnap); // lazer: 删除控制点后 SnapTo (v406 开关在 resnap 内)
      invalidatePath(o.id);
    }
    if (delIds.size) bm.hitObjects = bm.hitObjects.filter(o => !delIds.has(o.id));
    this.selectedNodes.clear(); // 清空节点选区, 物件选区保留
    this.emit();
  }

  /** v113: 删除指定时刻的绿线 (按 time 键), 一次 undo; 时间轴右键删除用 */
  deleteGreenLinesAt(times: Iterable<number>) {
    if (!this.beatmap) return;
    const ts = new Set(times);
    if (!ts.size) return;
    this.pushUndo();
    this.beatmap.timingPoints = this.beatmap.timingPoints.filter(tp => tp.uninherited || !ts.has(tp.time));
    for (const t of ts) this.selectedGreenLines.delete(t);
    this.emit();
  }

  /** v155: 书签 (蓝线, [Editor] Bookmarks): 在当前位置添加 (Ctrl+B); 已存在同刻书签则不动作 */
  addBookmark(t: number) {
    const bm = this.beatmap; if (!bm) return;
    const ms = Math.max(0, Math.round(t));
    if (bm.editor.bookmarks.includes(ms)) return;
    this.pushUndo();
    bm.editor.bookmarks.push(ms);
    bm.editor.bookmarks.sort((a, b) => a - b);
    this.emit();
  }

  /** v155/v597: 删除离当前位置最近的书签 (Ctrl+Shift+B); lazer BookmarkController 阈值为 2000ms */
  removeBookmarkNear(t: number, threshold = 2000) {
    const bm = this.beatmap; if (!bm || !bm.editor.bookmarks.length) return;
    let bi = -1, bd = Infinity;
    bm.editor.bookmarks.forEach((b, i) => { const d = Math.abs(b - t); if (d < bd) { bd = d; bi = i; } });
    if (bd > threshold) return;
    this.pushUndo();
    bm.editor.bookmarks.splice(bi, 1);
    this.emit();
  }

  /** v712: 删除所有书签 (一次 undo; 没有书签时不产生撤销步) */
  clearBookmarks() {
    const bm = this.beatmap; if (!bm || !bm.editor.bookmarks.length) return;
    this.pushUndo();
    bm.editor.bookmarks = [];
    this.emit();
  }

  // ---- v156: 原生 Timing 菜单命令 (electronMenu.handleMenuCommand 路由至此) ----
  /** 添加红/绿线 (克隆生效点默认值, 弹编辑窗确认; 与上时间轴 +红/+绿 一致) */
  timingAddPoint(uninherited: boolean) {
    const bm = this.beatmap; if (!bm) return;
    this.openTimingPointDialog('add', -1, defaultNewPoint(bm.timingPoints, Math.round(this.currentTime), uninherited));
  }

  /** 当前生效红线的拍号 (节拍类型菜单 radio 勾选依据); 无红线 null */
  timingMeterAtCurrent(): number | null {
    const bm = this.beatmap; if (!bm) return null;
    return effectivePointAt(bm.timingPoints, this.currentTime, true)?.meter ?? null;
  }

  /** 设置当前生效红线拍号 (节拍类型子菜单); 无红线/同值不动作 */
  timingSetMeter(meter: number) {
    const bm = this.beatmap; if (!bm) return;
    const red = effectivePointAt(bm.timingPoints, this.currentTime, true);
    if (!red || red.meter === meter) return;
    this.pushUndo();
    red.meter = meter;
    this.emit();
  }

  /** 重置当前区间 (当前时间最新生效点): 红 → 500ms/4拍/set1/idx0/vol80/fx0, 绿 → 1.00x 同余项 */
  timingResetCurrent() {
    const bm = this.beatmap; if (!bm) return;
    const tp = activePointAt(bm.timingPoints, this.currentTime);
    if (!tp) return;
    this.pushUndo();
    Object.assign(tp, { beatLength: tp.uninherited ? 500 : -100, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, effects: 0 });
    this.emit();
  }

  /** 删除当前区间 (当前时间最新生效点; 绿线同时清选区键) */
  timingDeleteCurrent() {
    const bm = this.beatmap; if (!bm) return;
    const tp = activePointAt(bm.timingPoints, this.currentTime);
    if (!tp) return;
    this.pushUndo();
    bm.timingPoints = bm.timingPoints.filter(p => p !== tp);
    if (!tp.uninherited) this.selectedGreenLines.delete(tp.time);
    else this.selectedRedLines.delete(tp.time);
    this.emit();
  }

  /** 重新对齐 (stable Resnap): 'current' = 当前红线段内物件, 'all' = 全部物件,
   *  'bookmarks' = 当前书签区间内物件 (v355: 最后一个 <= 当前时间的书签 -> 下一个书签);
   *  time/endTime 吸附到物件生效红线的节拍网格 (当前节拍吸附细分), 一次 undo。
   *  v380: 书签区间边界修正 — 正好压线的物件是区间锚点, 不动 (修复「前一条线上的物件被吸到线前」);
   *  区间内部件的吸附结果不得越出区间 (修复「靠后线的物件被吸到线后」): 越界时改取靠区间内侧的
   *  相邻 tick, 区间内无 tick 则保持不动。 */
  timingResnap(scope: 'current' | 'all' | 'bookmarks') {
    const bm = this.beatmap; if (!bm || !bm.hitObjects.length) return;
    const snap = this.beatSnap;
    let lo = -Infinity, hi = Infinity;
    if (scope === 'current') {
      const red = effectivePointAt(bm.timingPoints, this.currentTime, true);
      if (!red) return;
      lo = red.time;
      hi = bm.timingPoints.find(p => p.uninherited && p.time > red.time)?.time ?? Infinity;
    } else if (scope === 'bookmarks') {
      // v355: 书签区间 — 无书签时不动作; 当前时间之前无书签则从头起, 之后无书签则到尾
      // v380: 防御性排序 — 文件载入的 [Editor] Bookmarks 保持文件顺序 (parser 不排序), 乱序会取错区间
      const marks = [...bm.editor.bookmarks].sort((a, b) => a - b);
      if (!marks.length) return;
      for (const b of marks) { if (b <= this.currentTime) lo = b; else { hi = b; break; } }
    }
    this.pushUndo();
    let n = 0;
    for (const o of bm.hitObjects) {
      if (o.time < lo || o.time >= hi) continue;
      // v380: 书签线锚点 — 正好压前/后线的物件不移动 (归属相邻区间亦然; 线即锚)
      if (scope === 'bookmarks' && (o.time === lo || o.time === hi)) continue;
      const red = effectivePointAt(bm.timingPoints, o.time, true);
      if (!red) continue;
      let nt = snapAcrossRedLine(bm.timingPoints, o.time, snapTimeToRedBeat(red, o.time, snap)); // v285: lazer 跨红线就近规则
      // v380: 吸附结果越出书签区间 -> 改取区间内贴近边界的 tick (对齐网格且不越线); 无内侧 tick 则不动
      if (scope === 'bookmarks' && (nt < lo || nt > hi)) {
        const div = red.beatLength / snap;
        const k = nt < lo ? Math.ceil((lo - red.time) / div - 1e-9) : Math.floor((hi - red.time) / div + 1e-9);
        nt = red.time + k * div;
        if (nt < lo - 1e-6 || nt > hi + 1e-6) continue;
      }
      const d = nt - o.time;
      if (!d) continue;
      o.time = nt;
      if (o.endTime !== undefined) o.endTime += d;
      n++;
    }
    if (n) bm.hitObjects.sort((a, b) => a.time - b.time);
    this.emit();
  }

  /** 整体平移所有物件的时间 (ms; endTime 同步平移), 一次 undo */
  timingShiftAll(ms: number) {
    const bm = this.beatmap; if (!bm || !isFinite(ms) || !ms) return;
    this.pushUndo();
    for (const o of bm.hitObjects) {
      o.time += ms;
      if (o.endTime !== undefined) o.endTime += ms;
    }
    this.emit();
  }

  /** 重新计算滑条长度 (全部滑条按节拍细分重吸附长度, stable 同款), 一次 undo */
  timingRecalcSliders() {
    const bm = this.beatmap; if (!bm) return;
    const sliders = bm.hitObjects.filter(o => o.type === 'slider');
    if (!sliders.length) return;
    this.pushUndo();
    for (const o of sliders) { resnapSliderLength(bm, o, bm.editor.beatDivisor); invalidatePath(o.id); }
    this.emit();
  }

  /** v711: 一键对齐检测 (同一数据版本 + 同一节拍细分只计算一次; App 用它自动显示/隐藏对齐按钮) */
  alignmentReport(): AlignmentReport | null {
    const bm = this.beatmap; if (!bm) return null;
    const version = this.dataVersion;
    const cache = this.alignReportCache;
    if (cache && cache.version === version && cache.beatSnap === this.beatSnap) return cache.report;
    const report = analyzeAlignment(bm, this.beatSnap);
    this.alignReportCache = { version, beatSnap: this.beatSnap, report };
    return report;
  }

  /**
   * v712: 一键对齐全部 — 物件起点对齐 1/48 拍；转盘终点对齐当前节拍细分；
   * 滑条尾对齐当前节拍细分 (在滑条头自动计算/写入绿线 SV，不改长度、不移动 timing 点)。
   * 合并为一次 undo；已对齐时不修改谱面、不产生撤销步。
   */
  alignAll(): boolean {
    const bm = this.beatmap; if (!bm) return false;
    const report = analyzeAlignment(bm, this.beatSnap);
    if (report.aligned) return false;
    this.pushUndo();
    applyAlignment(bm, this.beatSnap);
    normalizeStableTimes(bm); // v718/v722: 只归一化 timing 点; 物件已由 applyAlignment 落到整数毫秒
    // 绿线 SV 变化会改变滑条 tick/节点几何; 选区以 time 为键且不移动 timing 点, 无需清空
    for (const o of bm.hitObjects) if (o.type === 'slider') invalidatePath(o.id);
    this.emit();
    return true;
  }

  /**
   * v715: 只对齐物件尾 (滑条尾 / 转盘尾) — 不移动物件起点, 不移动 timing 点时间。
   * 与 alignAll 共用尾部/转盘公式; 两类尾部都已对齐时不产生撤销步。
   */
  alignObjectEnds(): boolean {
    const bm = this.beatmap; if (!bm) return false;
    const report = analyzeAlignmentEnds(bm, this.beatSnap);
    if (report.spinnerEnds === 0 && report.sliders === 0) return false;
    this.pushUndo();
    applyAlignmentEnds(bm, this.beatSnap);
    normalizeStableTimes(bm); // v718/v722: 只归一化 timing 点
    // 绿线 SV 变化会改变滑条 tick/节点几何
    for (const o of bm.hitObjects) if (o.type === 'slider') invalidatePath(o.id);
    this.emit();
    return true;
  }

  /** 删除所有 Timing 区间 (红+绿; 无红线时解析/渲染有时钟兜底) */
  timingDeleteAll() {
    const bm = this.beatmap; if (!bm || !bm.timingPoints.length) return;
    this.pushUndo();
    bm.timingPoints = [];
    this.selectedGreenLines.clear();
    this.selectedRedLines.clear();
    this.emit();
  }

  /** 把当前位置设为预览点 ([General] PreviewTime) */
  timingSetPreview() {
    const bm = this.beatmap; if (!bm) return;
    this.pushUndo();
    bm.general.previewTime = Math.round(this.currentTime);
    this.emit();
  }

  /** 将全部选中物件/绿线在时间上前移/后移 ms (endTime 同步平移; v113 起选中绿线同步移动并按新 time 重键选区; v115: 锁定物件时跳过物件), 一次 undo; J/K 快捷键用 */
  nudgeSelected(ms: number) {
    if (!this.beatmap || !ms) return;
    const moveObjs = this.selected.size > 0 && !this.lockNotes;
    if (!moveObjs && !this.selectedGreenLines.size) return;
    this.pushUndo();
    if (moveObjs) {
      for (const o of this.beatmap.hitObjects) {
        if (!this.selected.has(o.id)) continue;
        o.time += ms;
        if (o.endTime !== undefined) o.endTime += ms;
      }
      this.beatmap.hitObjects.sort((a, b) => a.time - b.time);
    }
    if (this.selectedGreenLines.size) {
      const moved = new Set<number>();
      for (const tp of this.beatmap.timingPoints) {
        if (tp.uninherited || !this.selectedGreenLines.has(tp.time)) continue;
        tp.time += ms;
        moved.add(tp.time);
      }
      this.beatmap.timingPoints.sort((a, b) => a.time - b.time);
      this.selectedGreenLines = moved;
    }
    this.emit();
  }

  /** v55: 逐 px 移动选中物件 (Ctrl+方向键, stable 同款; 滑条控制点随头平移), 一次按键一次 undo */
  nudgeSelectedPosition(dx: number, dy: number) {
    if (!this.beatmap || !this.selected.size || (!dx && !dy) || this.lockNotes) return;
    this.pushUndo();
    for (const o of this.beatmap.hitObjects) {
      if (!this.selected.has(o.id)) continue;
      o.x += dx; o.y += dy;
      if (o.type === 'slider') {
        o.curvePoints?.forEach(p => { p.x += dx; p.y += dy; });
        invalidatePath(o.id);
      }
    }
    if (this.distanceLock) for (const s of lockDistanceAfterTransform(this.beatmap, this.selectedObjects())) invalidatePath(s.id); // v633: 微调同样保持首件锁定间距
    this.transformSeq++; // v614: Ctrl+方向键微调同样是离散几何变换
    this.emit();
  }

  /** v728: Ctrl+方向键 — 微调选中滑条节点 1px (红锚点重复对一起移动; 一次按键一次 undo) */
  nudgeSelectedNodes(dx: number, dy: number) {
    if (!this.beatmap || !this.selectedNodes.size || (!dx && !dy) || this.lockNotes) return;
    this.pushUndo();
    const sel = withRedPartners(this.beatmap, this.selectedNodes);
    const snap = snapshotNodes(this.beatmap, sel);
    const ids = transformNodesFromSnapshot(this.beatmap, snap, p => ({ x: p.x + dx, y: p.y + dy }));
    for (const id of ids) invalidatePath(id);
    this.transformSeq++; // v614: 离散几何变换, 与物件微调一致
    this.emit();
  }

  /** v728: 底部节点信息面板 x/y 输入 — 把选中的滑条锚点移到指定坐标 (红锚点重复对一起移动) */
  setSelectedNodePosition(x: number, y: number) {
    const bm = this.beatmap;
    if (!bm || this.lockNotes || !this.selectedNodes.size || !Number.isFinite(x) || !Number.isFinite(y)) return;
    this.pushUndo();
    const sel = withRedPartners(bm, this.selectedNodes);
    for (const [objId, idxs] of sel) {
      const o = bm.hitObjects.find(o2 => o2.id === objId);
      if (!o || o.type !== 'slider') continue;
      for (const idx of idxs) setNodePoint(o, idx, { x, y });
      invalidatePath(o.id);
    }
    this.transformSeq++;
    this.emit();
  }

  /** v728: 底部详细资讯面板 x/y 输入 — 移动当前唯一选中物件到指定坐标 (滑条控制点同步平移) */
  setSelectedObjectPosition(x: number, y: number) {
    const bm = this.beatmap;
    if (!bm || this.lockNotes || this.selected.size !== 1 || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const o = bm.hitObjects.find(o2 => this.selected.has(o2.id));
    if (!o) return;
    const dx = x - o.x, dy = y - o.y;
    if (!dx && !dy) return;
    this.pushUndo();
    o.x = x; o.y = y;
    if (o.type === 'slider') {
      o.curvePoints?.forEach(p => { p.x += dx; p.y += dy; });
      invalidatePath(o.id);
    }
    this.transformSeq++;
    this.emit();
  }

  updateObject(o: HitObject) {
    if (!this.beatmap || this.lockNotes) return;
    const i = this.beatmap.hitObjects.findIndex(x => x.id === o.id);
    if (i >= 0) { this.beatmap.hitObjects[i] = o; this.beatmap.hitObjects.sort((a, b) => a.time - b.time); }
  }

  // 拖拽结束时调用(拖拽过程中直接改对象不存undo)
  commitDrag() {
    // v379: 预览会话起步的拖拽确已发生 — 把预览固化为独立 undo 步 (快照 = 预览前基准),
    //   插在本次拖拽快照之下: 撤销链 当前 →(undo 拖拽)→ 预览态 →(undo 预览)→ 最初谱面
    //   (修复「先旋转/缩放预览再拖曳, 关窗后撤销回不到最初」); 并以拖拽后几何重立预览基准,
    //   窗口会话不被拖曳中断 (拖完继续调值预览相对新基准; 关窗回滚到拖拽后状态, 不再抹掉拖曳)
    if (this.dragPreviewSession && this.dragUndoDepth !== null && this.undoStack.length === this.dragUndoDepth && this.undoStack.length) {
      const isObj = this.dragPreviewSession === 'obj';
      if (isObj ? !!this.tfBackup : !!this.tfNodeBackup) {
        const s2 = this.snapshot(); // 拖拽后 (当前)
        if (isObj) this.restoreTransformBackup(); else this.restoreNodeTransformBackup();
        const s0 = this.snapshot(); // 预览前基准
        this.restore(s2);
        const s1 = this.undoStack.pop()!; // beginDrag 压入的拖拽快照 (预览态)
        this.undoStack.push(s0, s1);
        if (this.undoStack.length > 50) this.undoStack.shift(); // v447: 与 pushSnapshot 同上限 (200→50)
        if (isObj) this.beginTransformPreview(); else this.beginNodeTransformPreview();
      }
    }
    this.dragPreviewSession = null;
    this.dragUndoDepth = null;
    this.emit();
  }
  /** v379: 预览会话中起步的拖拽类型 (commitDrag 固化预览 undo 步用; 见 beginDrag) */
  private dragPreviewSession: 'obj' | 'node' | null = null;
  beginDrag() {
    // v379: 变换预览会话中开始拖拽 — 快照直接取当前(预览)态, 不走 pushUndo 的先回滚
    //   (回滚会把物件瞬回预览前位置 = 「开窗时一拖曳物件就回到原点」); 预览本身的 undo 步
    //   在 commitDrag 确认拖拽发生后才固化, 纯点击(空拖拽)不产生任何快照、会话不受影响
    if (this.tfBackup) this.dragPreviewSession = 'obj';
    else if (this.tfNodeBackup) this.dragPreviewSession = 'node';
    if (this.dragPreviewSession) this.pushSnapshot(); else this.pushUndo();
    this.dragUndoDepth = this.undoStack.length;
  }
  /** v345: 空拖拽收尾 (mousedown 压栈后无任何改动) — 若 beginDrag 的快照仍在栈顶则静默弹出,
   *  不污染 redoStack (原 undo() 会把当前态塞进 redo, 且拖拽按住期间有快捷键入栈时会误弹
   *  别人的快照吞掉一步合法撤销); 栈深不匹配 (期间有其他入栈) 回退 undo() 保持旧语义 */
  private dragUndoDepth: number | null = null;
  cancelDragNoop() {
    if (this.dragUndoDepth !== null && this.undoStack.length === this.dragUndoDepth && this.undoStack.length) this.undoStack.pop();
    else this.undo();
    this.dragUndoDepth = null;
    this.dragPreviewSession = null; // v379: 纯点击(空拖拽)不固化预览, 会话原样继续
  }

  /** 画布拖拽进行中 (节点/物件移动/框选): 时间轴等外部组件此时应忽略鼠标交互, 避免拖动经过时误触 seek (非响应式标志, 不 emit) */
  canvasDragging = false;
  /** v70: 上时间轴鼠标下的红/绿线 (Timing 页签高亮对应行; 变化时经 emitSelection 通知) */
  timelineHoverTp: TimingPoint | null = null;

  // ---- 物件转换 (F1-F4: 转连打/拆分/合并/多边形/批量复制; v141: 曲线互转窗口已废弃) ----
  /** 当前打开的转换参数窗口 (null = 无) */
  conversionDialog: 'stream' | 'split' | 'merge' | 'mergeOrder' | 'polygon' | 'duplicate' | 'symSlider' | 'anchorStamp' | 'shapeGen' | null = null; // v236: +'symSlider' 对称滑条; v486: +'anchorStamp' 批量插入锚点; v690: +'shapeGen' 在选中点后插入图形; v719: +'mergeOrder' 自定义锚点顺序合并
  /** 转换实时预览: hideIds = 被替换的源物件 (渲染时隐藏), objects = 转换结果 (幽灵渲染); timingPoints = v68 绿线副本预览; 预览不碰谱面数据 */
  conversionPreview: { hideIds: number[]; objects: HitObject[]; timingPoints?: TimingPoint[] } | null = null;
  // ---- v68: 批量复制向量箭头 (DuplicateDialog 写入, 画布绘制/拖拽; 非响应式, 画布每帧读取) ----
  /** 向量箭头视图: 锚 = 第一批(源)物件结尾 (最后源物件尾端), 头 = 锚 + 每份向量 */
  dupVectorView: { anchor: { x: number; y: number }; dx: number; dy: number } | null = null;
  /** 拖动箭头头时回写参数 (由 DuplicateDialog 注册) */
  dupVectorDragHandler: ((dx: number, dy: number) => void) | null = null;
  // ---- v236: 对称滑条自定义锚点圈 (SymSliderDialog 写入, 画布绘制/拖拽; 非响应式, 画布每帧读取, dupVector 同款模式) ----
  /** 自定义锚点圈视图 (point/rotate/translate 且 anchor='custom' 时非 null) */
  symSliderAnchorView: { x: number; y: number } | null = null;
  /** 拖动锚点圈时回写弹窗参数 (由 SymSliderDialog 注册) */
  symSliderAnchorDragHandler: ((x: number, y: number) => void) | null = null;
  /** v236 二轮修正: 自定义对称轴两点视图 (axis 且 axisDir='custom' 时非 null; 同上半响应式模式) */
  symSliderAxisView: { p1: { x: number; y: number }; p2: { x: number; y: number } } | null = null;
  /** 拖动对称轴端点时回写弹窗参数 (由 SymSliderDialog 注册, which = 端点序号 1/2) */
  symSliderAxisDragHandler: ((which: 1 | 2, x: number, y: number) => void) | null = null;
  /** v360: 时间轴覆盖区锚点穿透 (soulten: 重疊到時間軸的滑條點不能點擊取消/拖動) —
      EditorCanvas 注册, TopTimeline mousedown 先询问; 返回 true = 已按画布节点按下逻辑处理
      (Alt 切换/框选, 整组拖拽; v362: + 选中单滑条拖锚点含红锚点成对 / Ctrl 加锚点;
      v378: + 旋转/缩放手柄 / 未选滑条锚点自动选中拖拽 / 物件本体拖拽), 时间轴不再响应 */
  playfieldNodePress: ((clientX: number, clientY: number, mods: { altKey: boolean; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => boolean) | null = null;
  /** v378: 锚点命中探测 (四侧覆盖区捕获拦截用) — 按下点会进入滑条锚点交互 (Alt 切换/已选节点整组拖/
      选中单滑条锚点拖拽/未选滑条非头锚点自动选中拖拽) 时返回 true; 命中锚点时连输入框/按钮也不再优先
      (用户反馈: 输入框下的锚点也要能交互)。物件/手柄命中不在此列 — 仍保持控件优先 */
  playfieldAnchorHit: ((clientX: number, clientY: number, mods: { altKey: boolean; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => boolean) | null = null;
  /** v378: 四侧覆盖区右键穿透 — 选中单滑条锚点右键 (白点删除/红锚点合并转白), 与画布 onContextMenu 同一逻辑;
      命中锚点时同样压过控件 (与左键同原则), 未命中照常放行 */
  playfieldNodeContext: ((clientX: number, clientY: number) => boolean) | null = null;
  /** v404: 可交互 UI (时间轴等) 上的锚点级穿透 — 只含滑条锚点交互 (Alt 切换/框选, 整组拖,
      选中单滑条锚点编辑, 未选滑条锚点), 不含旋转/缩放手柄与物件本体。
      交互优先级 (soulten): 滑条锚点 > 可交互UI > 物件 > 不可交互UI —
      物件穿透可交互 UI 会挡住其功能 (None1637: 点下方时间轴选中物件而不是跳转) */
  playfieldAnchorPress: ((clientX: number, clientY: number, mods: { altKey: boolean; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => boolean) | null = null;

  openConversion(d: NonNullable<EditorStore['conversionDialog']>) { this.conversionDialog = d; this.emitSelection(); }
  /** 关闭转换窗口 (清除预览; 不应用) */
  closeConversion() { this.clearConversionPreviewCache(); this.conversionDialog = null; this.conversionPreview = null; this.emitSelection(); }

  /** v399: 回收转换预览物件的渲染缓存 (预览物件用临时 genId, 不设空回收会让 pathCache/bodyCache 无限累积) */
  private clearConversionPreviewCache() {
    if (this.conversionPreview) for (const o of this.conversionPreview.objects) invalidatePath(o.id);
  }

  // ---- v63: 红线/绿线弹窗 (上时间轴 +红/+绿 插入 与 双击 BPM/SV 胶囊编辑 共用, 显示 .osu 行全部参数) ----
  timingPointDialog: { mode: 'add' | 'edit'; index: number; draft: TimingPoint } | null = null;
  openTimingPointDialog(mode: 'add' | 'edit', index: number, draft: TimingPoint) {
    this.timingPointDialog = { mode, index, draft: { ...draft } };
    this.emit();
  }
  closeTimingPointDialog() { this.timingPointDialog = null; this.emit(); }
  /** 应用弹窗草稿: edit 替换原行 / add 插入新行 (一次 undo) */
  applyTimingPointDialog(draft: TimingPoint) {
    const bm = this.beatmap; const dlg = this.timingPointDialog;
    if (!bm || !dlg) return;
    this.pushUndo();
    let volumeChanged = true;
    let redBpmChange: { tp: TimingPoint; oldBeatLength: number } | null = null;
    let replaced: TimingPoint | null = null;
    if (dlg.mode === 'edit' && dlg.index >= 0 && dlg.index < bm.timingPoints.length) {
      const old = bm.timingPoints[dlg.index]!;
      volumeChanged = old.volume !== draft.volume || old.time !== draft.time;
      replaced = { ...draft };
      if (old.uninherited && replaced.uninherited && old.time === replaced.time && old.beatLength !== replaced.beatLength) {
        redBpmChange = { tp: replaced, oldBeatLength: old.beatLength };
      }
      bm.timingPoints[dlg.index] = replaced;
    } else {
      replaced = { ...draft };
      bm.timingPoints.push(replaced);
    }
    bm.timingPoints.sort((a, b) => a.time - b.time);
    if (redBpmChange) adjustObjectsForBpmChange(bm, replaced!, redBpmChange.oldBeatLength); // v713
    if (volumeChanged) this.inheritObjectVolumeAt([draft.time]); // v712: 弹窗改音量/插入 timing 后让该区间物件跟随
    this.timingPointDialog = null;
    this.emit();
  }
  /** 弹窗内删除 (edit 模式) */
  removeTimingPointAt(index: number) {
    const bm = this.beatmap;
    if (!bm) return;
    this.pushUndo();
    bm.timingPoints.splice(index, 1);
    this.timingPointDialog = null;
    this.emit();
  }

  /** 更新转换预览 (参数变化时实时调用; 走 emitSelection 不重建 hitsound 事件表) */
  setConversionPreview(p: { hideIds: number[]; objects: HitObject[]; timingPoints?: TimingPoint[] } | null) {
    // v399: 预览物件每次重算都用新 genId, 而渲染层按 id 缓存滑条路径/滑条身贴图/描边贴图 —
    //   旧预览 id 的缓存条目永不失效会无限累积 (开着预览拖节点几千帧 = 内存暴涨页崩, soulten 崩溃反馈),
    //   换代时把上一代预览 id 的缓存立即回收
    this.clearConversionPreviewCache();
    this.conversionPreview = p; this.emitSelection();
  }
  /** 应用转换: 删除源物件 + 插入结果物件 (+ v68 可选绿线副本; v486 可选全量替换 timing [批量插锚点 SV 改线]; 一次 undo), 选中结果物件, 关闭窗口 */
  applyConversion(removeIds: number[], add: HitObject[], addTiming: TimingPoint[] = [], replaceTiming?: TimingPoint[] | null) {
    if (!this.beatmap) return;
    if (this.lockNotes && removeIds.length) return; // v115: 锁定物件 (纯新增的批量复制 removeIds 为空, 不受影响)
    this.pushUndo();
    const rm = new Set(removeIds);
    this.beatmap.hitObjects = this.beatmap.hitObjects.filter(o => !rm.has(o.id)).concat(add);
    this.beatmap.hitObjects.sort((a, b) => a.time - b.time);
    if (replaceTiming) {
      // v486: 全量替换 (调用方已构造好同刻红先绿后; 稳定排序不打乱同刻相对序)
      this.beatmap.timingPoints = replaceTiming.map(t => ({ ...t })).sort((a, b) => a.time - b.time);
    } else if (addTiming.length) {
      this.beatmap.timingPoints = this.beatmap.timingPoints.concat(addTiming.map(t => ({ ...t })));
      this.beatmap.timingPoints.sort((a, b) => a.time - b.time);
    }
    removeIds.forEach(id => invalidatePath(id));
    this.selected = new Set(add.map(o => o.id));
    this.clearConversionPreviewCache(); // v399: 应用前预览物件缓存一并回收
    this.conversionPreview = null;
    this.conversionDialog = null;
    this.emit();
  }

  /** v387: 谱面中 B 样条 ('B<n>') 滑条数量 — B4 不兼容 stable 警告条显隐依据 */
  get b4SliderCount(): number { return countBSplineSliders(this.beatmap); }

  /** v387: 一键全图 B4 转贝塞尔 (stable 兼容; 一次 undo + 2.6s toast 报告; 无 B4 时仅提示) */
  convertAllBSplineSliders() {
    const bm = this.beatmap;
    if (!bm) return;
    if (this.b4SliderCount === 0) {
      this.saveMessage = tNow('convert.b4_none', 'No B-spline (B4) sliders in this map');
      setTimeout(() => { this.saveMessage = null; this.emitPlayback(); }, 2600);
      this.emitPlayback();
      return;
    }
    this.pushUndo();
    const n = convertBSplineSlidersToBezier(bm);
    for (const o of bm.hitObjects) invalidatePath(o.id); // 转换了类型的滑条路径缓存失效 (数量少, 全量从简)
    this.saveMessage = tNow('convert.b4_converted', 'Converted {count} B4 slider(s) to Bezier (stable-compatible)', { count: n });
    setTimeout(() => { this.saveMessage = null; this.emitPlayback(); }, 2600);
    this.emit();
  }

  /** v388: 选中集中的 B<n> 滑条转贝塞尔 (Inspector 按钮; 选中无 B4 时静默不动作) */
  convertSelectedBSplineSliders() {
    const bm = this.beatmap;
    if (!bm) return;
    let has = false;
    for (const o of bm.hitObjects)
      if (this.selected.has(o.id) && o.type === 'slider' && parseBSplineType(o.curveType) !== null) { has = true; break; }
    if (!has) return;
    this.pushUndo();
    const n = convertBSplineSlidersToBezier(bm, this.selected);
    for (const o of bm.hitObjects) if (this.selected.has(o.id)) invalidatePath(o.id);
    this.saveMessage = tNow('convert.b4_converted', 'Converted {count} B4 slider(s) to Bezier (stable-compatible)', { count: n });
    setTimeout(() => { this.saveMessage = null; this.emitPlayback(); }, 2600);
    this.emit();
  }

  /** v464: 一键全图贝塞尔 ('B') 转 B4 (B 样条) — convertAllBSplineSliders 的反向 (一次 undo + 2.6s toast; 无 'B' 时仅提示) */
  convertAllBezierSlidersToB4() {
    const bm = this.beatmap;
    if (!bm) return;
    if (!bm.hitObjects.some(o => o.type === 'slider' && o.curveType === 'B')) {
      this.saveMessage = tNow('convert.bez_b4_none', 'No Bezier (B) sliders in this map');
      setTimeout(() => { this.saveMessage = null; this.emitPlayback(); }, 2600);
      this.emitPlayback();
      return;
    }
    this.pushUndo();
    const n = convertBezierSlidersToBSpline(bm);
    for (const o of bm.hitObjects) invalidatePath(o.id); // 同 v387: 全量失效从简
    this.saveMessage = tNow('convert.bez_b4_converted', 'Converted {count} Bezier slider(s) to B4 (B-spline)', { count: n });
    setTimeout(() => { this.saveMessage = null; this.emitPlayback(); }, 2600);
    this.emit();
  }

  /** v464: 选中集中的贝塞尔 ('B') 滑条转 B4 (Inspector 按钮; 选中无 'B' 时静默不动作) */
  convertSelectedBezierSlidersToB4() {
    const bm = this.beatmap;
    if (!bm) return;
    let has = false;
    for (const o of bm.hitObjects)
      if (this.selected.has(o.id) && o.type === 'slider' && o.curveType === 'B') { has = true; break; }
    if (!has) return;
    this.pushUndo();
    const n = convertBezierSlidersToBSpline(bm, this.selected);
    for (const o of bm.hitObjects) if (this.selected.has(o.id)) invalidatePath(o.id);
    this.saveMessage = tNow('convert.bez_b4_converted', 'Converted {count} Bezier slider(s) to B4 (B-spline)', { count: n });
    setTimeout(() => { this.saveMessage = null; this.emitPlayback(); }, 2600);
    this.emit();
  }

  copy() {
    if (!this.beatmap) return;
    // v408: 节点选区优先 — 单条滑条的选中锚点按下标序复制到锚点剪贴板 (相对首锚点偏移);
    //   不动物件剪贴板/系统剪贴板; 跨多条滑条的锚点复制不支持, 直接落空
    if (this.selectedNodes.size) {
      const ids = [...this.selectedNodes.keys()];
      const so = ids.length === 1 ? this.beatmap.hitObjects.find(o => o.id === ids[0]) : null;
      if (so?.type === 'slider') {
        const ctrl = [{ x: so.x, y: so.y }, ...(so.curvePoints ?? [])];
        const idxs = [...this.selectedNodes.get(ids[0])!].sort((a, b) => a - b).filter(i => i >= 0 && i < ctrl.length);
        if (idxs.length) {
          const base = ctrl[idxs[0]];
          this.nodeClipboard = idxs.map(i => ({ x: ctrl[i].x - base.x, y: ctrl[i].y - base.y }));
          this.emitSelection();
        }
      }
      return;
    }
    if (!this.selected.size && !this.selectedGreenLines.size) return;
    const objs = this.beatmap.hitObjects.filter(o => this.selected.has(o.id));
    const greens = this.beatmap.timingPoints.filter(tp => !tp.uninherited && this.selectedGreenLines.has(tp.time));
    if (!objs.length && !greens.length) return;
    // v102: 物件与绿线共用一个时间原点 (全体最早者), 粘贴时保持相对时序
    const t0 = Math.min(...objs.map(o => o.time), ...greens.map(tp => tp.time));
    // v113: endTime 同样转为相对时间 — 旧逻辑只平移 time, 复制的转盘粘贴后 endTime 仍是原绝对时刻
    this.clipboard = deepCopy(objs).map(o => {
      const c = { ...o, time: o.time - t0 };
      if (c.endTime !== undefined) c.endTime -= t0;
      return c;
    });
    this.clipboardGreens = deepCopy(greens).map(tp => ({ ...tp, time: tp.time - t0 }));
    // v322 (F27) 起写系统剪贴板; v335b: 格式对齐 lazer ComposeScreen.Copy — "mm:ss:fff (combo号,...) - "
    //   (combo号 = 物件在 combo 内的 1-based 序号, 即 lazer IndexInCurrentCombo+1 / computeCombos().index, 按时间排序;
    //   时间戳取最早选中物件; lazer 物件本体走内部 JSON 剪贴板不落系统文本 — 与我们的内部剪贴板同构)
    try {
      const sorted = objs.slice().sort((a, b) => a.time - b.time);
      const combos = computeCombos(this.beatmap);
      const nums = sorted.map(o => combos.get(o.id)?.index ?? 1);
      const text = `${stableTimestamp(sorted[0].time)} (${nums.join(',')}) - `;
      if (text) void navigator.clipboard?.writeText(text).catch(() => { /* 剪贴板权限拒绝时忽略, 内部剪贴板仍可用 */ });
    } catch { /* 非安全上下文等忽略 */ }
    this.nodeClipboard = null; // v408: 物件/绿线复制清空锚点剪贴板 (粘贴优先级互斥)
    this.emitSelection(); // v209: 编辑菜单「粘贴」置灰依赖 hasClipboard, 复制后刷新订阅者
  }

  paste(atTime: number) {
    if (!this.beatmap) return;
    // v490: 锚点剪贴板 → 在光标处创建使用这些锚点的新滑条 (优先于物件粘贴;
    //   v408 的"插进选中滑条"语义作废 — 用户反馈多选锚点粘贴应生成新滑条)
    if (this.nodeClipboard?.length && this.pasteNodesAsNewSlider(atTime)) return;
    if (!this.clipboard.length && !this.clipboardGreens.length) return;
    this.pushUndo();
    this.selected.clear();
    this.selectedGreenLines.clear();
    this.selectedRedLines.clear();
    // v357: 粘贴锚点先吸附节拍网格 (lazer ComposeScreen.Paste: SnapTime(clock.CurrentTime) - Min(StartTime)) —
    //   此前直接用未吸附的当前时刻, 播放中/节拍间暂停时粘贴的物件落在网格外, 需要重新对齐才能救回
    const at = snapPlacementTime(this.beatmap.timingPoints, atTime, this.beatSnap);
    // v380: 取整 floor → round — 与所有放置入口统一 (finishSlider/圆圈/转盘均为 Math.round(吸附值));
    // 修复「复制粘贴放置的物件与期望吸附点偏差 1ms」(非整节拍 tick 如 55749.507: 点击放置落 55750,
    // 旧粘贴 floor 落 55749)。v196 的 floor 语义 (对齐底部时间戳 floor 显示) 由此作废 — 粘贴与放置同刻优先。
    // 物件与绿线仍同一路径同一取整 (相等 => timingAt 不会取错 SV)。
    // v495: stable 语义 — 粘贴落点时刻已有物件则取代 (清掉同时间原有物件, soulten:
    //   複製滑條到同個時間 stable 會清掉原本同時間上的滑條); v115 锁定物件时不删 (锁定 = 不可删)
    const pasteTimes = new Set(this.clipboard.map(c => Math.round(c.time + at)));
    if (!this.lockNotes && pasteTimes.size) {
      const removed = this.beatmap.hitObjects.filter(o => pasteTimes.has(Math.round(o.time)));
      if (removed.length) {
        const removedIds = new Set(removed.map(o => o.id));
        this.beatmap.hitObjects = this.beatmap.hitObjects.filter(o => !removedIds.has(o.id));
        for (const id of removedIds) this.selectedNodes.delete(id); // 清残留节点选区
      }
    }
    const pasted: HitObject[] = [];
    for (const c of this.clipboard) {
      const o = deepCopy(c);
      o.id = genId();
      // v113: 物件时间与绿线同一路径取整 (v196 曾统一为 floor; v380 统一回 round, 与放置入口一致)
      o.time = Math.round(c.time + at);
      if (o.endTime !== undefined && c.endTime !== undefined) o.endTime = Math.round(c.endTime + at);
      this.beatmap.hitObjects.push(o);
      pasted.push(o);
      this.selected.add(o.id);
    }
    // v102: 绿线粘贴 — 目标时刻已有绿线则覆盖其参数 (与拖入新线替换语义一致), 否则插入
    for (const c of this.clipboardGreens) {
      const t = Math.round(c.time + at); // v357: 与物件同一吸附锚点; v380: floor → round (同物件)
      const existing = this.beatmap.timingPoints.find(tp => !tp.uninherited && Math.round(tp.time) === t);
      if (existing) Object.assign(existing, deepCopy(c), { time: t });
      else this.beatmap.timingPoints.push({ ...deepCopy(c), time: t });
      this.selectedGreenLines.add(t);
    }
    this.beatmap.hitObjects.sort((a, b) => a.time - b.time);
    this.beatmap.timingPoints.sort((a, b) => a.time - b.time);
    // v635: 粘贴只整体校正首件与前件的锁定间距，不逐件改写复制图案的内部相对位置。
    if (this.distanceLock) for (const s of lockDistanceAfterTransform(this.beatmap, pasted)) invalidatePath(s.id);
    this.emit();
  }

  /** v490: 锚点粘贴 — 用 nodeClipboard 的锚点组在光标处创建一根新滑条 (替代 v408 的插入当前滑条), 一次 undo;
   *  首锚点落光标原位置 (lazer 同款取整; 新物件无堆叠偏移), 时间 = 粘贴时刻吸附节拍网格 (v357/v380 同物件粘贴),
   *  长度 resnap (遵守尾吸附开关); 需 ≥2 锚点 (单锚点无法成滑条 → 落空走物件粘贴); 成功后选中新滑条 */
  private pasteNodesAsNewSlider(atTime: number): boolean {
    const bm = this.beatmap;
    const clip = this.nodeClipboard;
    if (!bm || !clip || clip.length < 2 || !this.cursorOsu) return false;
    this.pushUndo();
    const head = { x: Math.round(this.cursorOsu.x), y: Math.round(this.cursorOsu.y) };
    const pts = clip.map(d => ({ x: head.x + d.x, y: head.y + d.y }));
    const o: HitObject = {
      id: genId(), type: 'slider', x: pts[0].x, y: pts[0].y,
      time: stableMs(snapPlacementTime(bm.timingPoints, atTime, this.beatSnap)), // v357/v380: 与物件粘贴同一吸附锚点; v727: floor
      newCombo: false, comboSkip: 0, hitSound: 0,
      curveType: resolveSliderCurveType(pts, 'L'), curvePoints: pts.slice(1), slides: 1, length: 0,
    };
    bm.hitObjects.push(o);
    resnapSliderLength(bm, o, this.beatSnap); // lazer: 新控制点列 SnapTo (尾吸附开关同放置)
    bm.hitObjects.sort((a, b) => a.time - b.time);
    invalidatePath(o.id);
    this.selected.clear();
    this.selectedGreenLines.clear();
    this.selectedRedLines.clear();
    this.selectedNodes.clear();
    this.selected.add(o.id);
    this.emit();
    return true;
  }

  /** v409: 在选中锚点处分割滑条 — 每条带节点选区的滑条各自分割 (切点 = 选中锚点下标, 头尾锚点忽略);
   *  缝点双侧各复制一份; 子滑条时间顺序衔接 (下段开始 = 上段结束, 时长 = length/vel);
   *  每段长度 resnap (遵守 v406 尾吸附开关); 一次 undo; 完成后选中全部子滑条 */
  splitSelectedSliderNodes() {
    const bm = this.beatmap;
    if (!bm || this.lockNotes || !this.selectedNodes.size) return;
    const groups: { orig: HitObject; pieces: HitObject[] }[] = [];
    for (const [id, idxSet] of this.selectedNodes) {
      const orig = bm.hitObjects.find(o => o.id === id);
      if (orig?.type !== 'slider') continue;
      const pieces = splitSliderAtAnchors(orig, [...idxSet]);
      if (pieces && pieces.length > 1) groups.push({ orig, pieces });
    }
    if (!groups.length) return;
    this.pushUndo();
    const sm = bm.difficulty.sliderMultiplier;
    const newIds: number[] = [];
    for (const { orig, pieces } of groups) {
      let t = orig.time;
      for (const p of pieces) {
        p.id = genId();
        p.time = Math.round(t);
        resnapSliderLength(bm, p, this.beatSnap);
        const vel = sliderVelocityAt(bm.timingPoints, p.time, sm);
        if (vel > 0) t = p.time + (p.length ?? 0) / vel; // 下段开始 = 上段结束
        bm.hitObjects.push(p);
        invalidatePath(p.id);
        newIds.push(p.id);
      }
      bm.hitObjects.splice(bm.hitObjects.indexOf(orig), 1);
      invalidatePath(orig.id);
      this.manualCurveType.delete(orig.id);
    }
    bm.hitObjects.sort((a, b) => a.time - b.time);
    this.selectedNodes.clear();
    this.selected = new Set(newIds);
    this.emit();
  }

  /**
   * v727: 把选中滑条的尾端改成红锚点, 路径形状与 length 不变.
   * 选中集内滑条与节点选区所属滑条都算目标; 已是红尾的跳过; 至少一处变化时一次 undo + invalidatePath + emit.
   */
  makeSelectedSliderTailsRed() {
    const bm = this.beatmap;
    if (!bm || this.lockNotes) return;
    const targets = bm.hitObjects.filter(o => o.type === 'slider' && (this.selected.has(o.id) || this.selectedNodes.has(o.id)));
    if (!targets.length) return;
    const changes: { o: HitObject; pts: { x: number; y: number }[] }[] = [];
    for (const o of targets) {
      const pts = sliderPointsWithRedTail(o);
      if (pts) changes.push({ o, pts });
    }
    if (!changes.length) return;
    this.pushUndo();
    for (const { o, pts } of changes) {
      o.x = pts[0].x; o.y = pts[0].y;
      o.curveType = 'B';
      o.curvePoints = pts.slice(1);
      invalidatePath(o.id);
    }
    this.emit();
  }

  select(ids: number[], additive = false) {
    // v462: 无变化不 emit — 物件框选每次 mousemove 全量重算并调用, 无差别 emit 会 bump version
    //   → 选中装饰层逐帧重建 + React 全树重渲染 (框选掉帧根因之一)
    if (additive ? ids.every(i => this.selected.has(i))
      : (this.selected.size === ids.length && ids.every(i => this.selected.has(i))
        && !this.selectedGreenLines.size && !this.selectedRedLines.size && !this.selectedNodes.size && !this.selectedEdges.size)) return;
    if (!additive) { this.rememberGeoSelection(); this.selected.clear(); this.selectedGreenLines.clear(); this.selectedRedLines.clear(); this.selectedNodes.clear(); this.selectedEdges.clear(); }
    ids.forEach(i => this.selected.add(i));
    this.emitSelection();
  }

  toggleSelect(id: number) {
    this.rememberGeoSelection();
    if (this.selected.has(id)) { this.selected.delete(id); this.selectedNodes.delete(id); this.selectedEdges.delete(id); }
    else this.selected.add(id);
    this.emitSelection();
  }

  clearSelection() {
    if (this.selected.size || this.selectedGreenLines.size || this.selectedRedLines.size || this.selectedNodes.size || this.selectedEdges.size) {
      this.rememberGeoSelection(); this.selected.clear(); this.selectedGreenLines.clear(); this.selectedRedLines.clear(); this.selectedNodes.clear(); this.selectedEdges.clear(); this.emitSelection();
    }
  }

  // ---- v117: 滑条节点选区 (Alt 层; objId -> 控制点下标集, 0=头; 物件选区变更时联动清空) ----
  selectedNodes = new Map<number, Set<number>>();

  get nodeSelectionCount(): number {
    let n = 0;
    for (const s of this.selectedNodes.values()) n += s.size;
    return n;
  }

  /** 设定节点选区 (空下标集自动剔除; 节点被选中的滑条自动并入物件选区 — 节点层是物件选区的细化) */
  setSelectedNodes(entries: Iterable<[number, number]>) {
    const m = new Map<number, Set<number>>();
    for (const [objId, idx] of entries) {
      let s = m.get(objId);
      if (!s) m.set(objId, (s = new Set()));
      s.add(idx);
    }
    // v265: 不再把滑条并入物件选区 (Alt 框选只选滑条点, 忽略 hit circle/slider;
    // 原并入会让选中的滑条显示蓝框且 Delete 误删整条滑条)
    // v462: 内容相同不替换不 emit — Alt 框选每次 mousemove 全量重算, 无差别 emit 会 bump version
    //   → 选中装饰层 (键含 getVersion) 逐帧重建 (滑条路径采样) + React 全树重渲染 = 选中滑条后框选掉帧
    if (nodeSelectionEquals(this.selectedNodes, m)) return;
    this.selectedNodes = m;
    this.emitSelection();
  }

  /** Alt+点击: 加选/减选单个节点 (v266 起为 Alt 唯一点击语义; v265: 不再并入物件选区) */
  toggleSelectedNode(objId: number, idx: number) {
    const m = new Map(this.selectedNodes);
    let s = m.get(objId);
    if (s?.has(idx)) {
      s = new Set(s);
      s.delete(idx);
      if (s.size) m.set(objId, s); else m.delete(objId);
    } else {
      m.set(objId, new Set([...(s ?? []), idx]));
    }
    this.selectedNodes = m;
    this.emitSelection();
  }

  // ---- v459: v371 的 Alt 点选滑条机制 (字段/切换/清空方法) 已整体移除 —
  //   v453 只删显示后判定仍在, soulten/None1637 确认判定也不用留; 框选收窄剩 v440 已选滑条 > v371b 第一框到 ----

  // ---- v394: 手动改过曲线类型的滑条 (Inspector 下拉改型时记录; 记录后节点增删/切红不再强制改型,
  //   如 L/C 放红点或红点下放白点不再强切贝塞尔; 仅本次编辑有效, 换谱清空, 不存档) ----
  manualCurveType = new Set<number>();

  markManualCurveType(id: number) { this.manualCurveType.add(id); }

  clearNodeSelection() {
    if (!this.selectedNodes.size) return;
    this.selectedNodes.clear();
    this.emitSelection();
  }

  // ---- v213: 时间轴滑条节点 (头/折返点/尾) 音效选区 (objId -> 端点下标集, 0=头 slides=尾; stable 同款) ----
  // 与物件选区共存: 节点被选中的滑条保留在 selected 中 (J/K/删除等物件级操作照常), W/E/R 路由到节点级
  selectedEdges = new Map<number, Set<number>>();

  get edgeSelectionCount(): number {
    let n = 0;
    for (const s of this.selectedEdges.values()) n += s.size;
    return n;
  }

  isEdgeSelected(objId: number, edge: number): boolean { return this.selectedEdges.get(objId)?.has(edge) ?? false; }

  /** 选中滑条节点 (非加选 = 替换; additive = 同物件内加选/减选, 跨物件则切换)。宿主滑条自动并入物件选区 */
  selectEdges(objId: number, edges: number[], additive = false) {
    if (additive && this.selectedEdges.size === 1 && this.selectedEdges.has(objId)) {
      const s = new Set(this.selectedEdges.get(objId));
      for (const e of edges) { if (s.has(e)) s.delete(e); else s.add(e); }
      if (s.size) this.selectedEdges = new Map([[objId, s]]);
      else this.selectedEdges = new Map();
    } else {
      this.selectedEdges = new Map(edges.length ? [[objId, new Set(edges)]] : []);
      if (edges.length) { this.rememberGeoSelection(); this.selected = new Set([objId]); this.selectedGreenLines.clear(); this.selectedRedLines.clear(); this.selectedNodes.clear(); }
    }
    this.emitSelection();
  }

  clearEdgeSelection() {
    if (!this.selectedEdges.size) return;
    this.selectedEdges = new Map();
    this.emitSelection();
  }

  /** v102: 选中绿线 (非加选时清空物件选区 — 单一选择模型; additive 供框选组合) */
  selectGreenLines(times: number[], additive = false) {
    if (!additive) { this.rememberGeoSelection(); this.selected.clear(); this.selectedGreenLines.clear(); this.selectedRedLines.clear(); this.selectedNodes.clear(); this.selectedEdges.clear(); }
    times.forEach(t => this.selectedGreenLines.add(t));
    this.emitSelection();
  }

  /** v729: 选中红线 (独立于绿线选区; additive 供框选组合) */
  selectRedLines(times: number[], additive = false) {
    if (!additive) { this.rememberGeoSelection(); this.selected.clear(); this.selectedGreenLines.clear(); this.selectedRedLines.clear(); this.selectedNodes.clear(); this.selectedEdges.clear(); }
    times.forEach(t => this.selectedRedLines.add(t));
    this.emitSelection();
  }

  /** v729: timing 面板红线勾选切换 (不动物件/绿线选区) */
  toggleRedLineSelected(time: number) {
    if (this.selectedRedLines.has(time)) this.selectedRedLines.delete(time);
    else this.selectedRedLines.add(time);
    this.emitSelection();
  }

  /** v157: timing 面板勾选绿线 — 切换单条选中状态, 不动物件选区 (与上时间轴药丸选区共享同一集合) */
  toggleGreenLineSelected(time: number) {
    if (this.selectedGreenLines.has(time)) this.selectedGreenLines.delete(time);
    else this.selectedGreenLines.add(time);
    this.emitSelection();
  }

  /** v157: 批量修改选中绿线属性 (timing 面板批量编辑栏; patch 不含 time/uninherited; 一次 undo) */
  updateGreenLinesAt(times: Iterable<number>, patch: Partial<TimingPoint>, effectBits?: { kiai?: boolean; omitBar?: boolean }) {
    const bm = this.beatmap; if (!bm) return;
    const ts = new Set(times);
    if (!ts.size) return;
    this.pushUndo();
    const volumeChanged: number[] = [];
    for (const tp of bm.timingPoints) {
      if (tp.uninherited || !ts.has(tp.time)) continue;
      if (patch.volume !== undefined && tp.volume !== patch.volume) volumeChanged.push(tp.time);
      Object.assign(tp, patch);
      if (effectBits?.kiai !== undefined) tp.effects = setEffectBit(tp.effects, EFFECT_KIAI, effectBits.kiai);
      if (effectBits?.omitBar !== undefined) tp.effects = setEffectBit(tp.effects, EFFECT_OMIT_BARLINE, effectBits.omitBar);
    }
    // v712: 批量改音量后清除受影响区间内物件的逐物件音量覆盖, 让新的 timing 音量在播放时生效
    if (volumeChanged.length) this.inheritObjectVolumeAt(volumeChanged);
    this.emit();
  }

  /**
   * v712: 让 timing 点时间集合对应区间内的物件改用 timing point 音量。
   * 只处理当前生效音量来源 (绿线优先, 否则红线) 属于这些 time 的物件; 不改动其他区间。
   * 调用方负责 pushUndo / emit (通常紧跟 timing.volume 修改之后)。
   */
  inheritObjectVolumeAt(times: Iterable<number>) {
    const bm = this.beatmap; if (!bm) return;
    const ts = new Set(times); if (!ts.size) return;
    for (const o of bm.hitObjects) {
      const { green, red } = timingAt(bm.timingPoints, o.time);
      const src = green ?? red;
      if (!ts.has(src.time)) continue;
      const hs = parseHitSample(o.hitSampleRaw);
      if (hs.volume === 0) continue;
      o.hitSampleRaw = buildHitSampleRaw({ ...hs, volume: 0 }, hitSampleFilename(o.hitSampleRaw));
    }
  }

  // ---- v372: timing 面板文件管理器式多选; v729: 红绿线分别保存在 selectedRedLines / selectedGreenLines, 同刻可独立选中 ----
  tpSelAnchor: number | null = null; // Shift 范围选择锚点 (time)

  /** 行点击多选: 单击 = 单选; Ctrl = 切换单条; Shift = 锚点到本行范围 (按可见行序, 含红绿线) */
  clickTimingLine(time: number, mods: { ctrl?: boolean; shift?: boolean }, visibleTimes: number[], uninherited = false) {
    if (mods.shift && this.tpSelAnchor !== null) {
      const range = rangeTimes(visibleTimes, this.tpSelAnchor, time);
      if (range) {
        for (const t of range) {
          if (this.beatmap?.timingPoints.some(tp => !tp.uninherited && tp.time === t)) this.selectedGreenLines.add(t);
          if (this.beatmap?.timingPoints.some(tp => tp.uninherited && tp.time === t)) this.selectedRedLines.add(t);
        }
        this.emitSelection(); return;
      }
    }
    const set = uninherited ? this.selectedRedLines : this.selectedGreenLines;
    if (mods.ctrl) {
      if (set.has(time)) set.delete(time);
      else set.add(time);
    } else {
      this.selectedGreenLines.clear();
      this.selectedRedLines.clear();
      set.add(time);
    }
    this.tpSelAnchor = time;
    this.emitSelection();
  }

  /** v372/v713: 批量修改选中红线 (仅红线; 可含 BPM; 一次 undo)。绿线批量用 updateGreenLinesAt。 */
  updateTimingPointsAt(times: Iterable<number>, patch: Partial<TimingPoint>, effectBits?: { kiai?: boolean; omitBar?: boolean }) {
    const bm = this.beatmap; if (!bm) return;
    const ts = new Set(times);
    if (!ts.size) return;
    this.pushUndo();
    const volumeChanged: number[] = [];
    const redBpmChanges: { tp: TimingPoint; oldBeatLength: number; oldTime: number }[] = [];
    // v713: 红线批量修改只动红线; 同刻绿线保留自己的 SV (否则 BPM/SV 会写进正数 beatLength 互相破坏)
    for (const tp of bm.timingPoints) {
      if (!ts.has(tp.time) || !tp.uninherited) continue;
      if (patch.volume !== undefined && tp.volume !== patch.volume) volumeChanged.push(tp.time);
      if (patch.beatLength !== undefined && tp.uninherited) redBpmChanges.push({ tp, oldBeatLength: tp.beatLength, oldTime: tp.time });
      Object.assign(tp, patch);
      if (effectBits?.kiai !== undefined) tp.effects = setEffectBit(tp.effects, EFFECT_KIAI, effectBits.kiai);
      if (effectBits?.omitBar !== undefined) tp.effects = setEffectBit(tp.effects, EFFECT_OMIT_BARLINE, effectBits.omitBar);
    }
    // v713: 修改红线 BPM 后按拍位保持重算该红线区间内物件 (从后往前, 避免跨红线区间重入)
    for (const c of redBpmChanges.sort((a, b) => b.tp.time - a.tp.time)) {
      if (c.tp.time !== c.oldTime) continue; // 同时改时间时不混合处理, 避免错位
      adjustObjectsForBpmChange(bm, c.tp, c.oldBeatLength);
    }
    if (volumeChanged.length) this.inheritObjectVolumeAt(volumeChanged); // v712: 批量改音量同样清除覆盖
    this.emit();
  }

  /** v498: 应用自动 BPM 检测结果 — 一次 pushUndo 替换全部红线 (绿线保留);
   *  新红线字段 (音效集/序号/音量等) 克隆同时刻生效点, beatLength = 60000/bpm。
   *  v508: 可选 range 只替换区间内红线 (bookmark 区间测 timing, 区间外不动) */
  applyDetectedTiming(points: { time: number; bpm: number; meter?: number }[], range?: { startMs: number; endMs: number }) {
    const bm = this.beatmap; if (!bm || !points.length) return;
    this.pushUndo();
    bm.timingPoints = bm.timingPoints.filter(tp => !tp.uninherited || (range && tp.time >= range.startMs && tp.time < range.endMs));
    for (const p of points) {
      const time = Math.round(p.time);
      const np = defaultNewPoint(bm.timingPoints, time, true);
      np.beatLength = 60000 / p.bpm;
      if (p.meter) np.meter = p.meter;
      bm.timingPoints.push(np);
    }
    bm.timingPoints.sort((a, b) => a.time - b.time);
    this.emit();
  }

  // v508: 测全曲/当前 bookmark 区间 timing 入口状态
  bpmDetectOpen = false;
  bpmDetectRange: { startMs: number; endMs: number } | null = null;
  bpmDetectNoBookmark = false;
  openBpmDetect(range?: { startMs: number; endMs: number }) {
    this.bpmDetectRange = range ?? null;
    this.bpmDetectNoBookmark = false;
    this.bpmDetectOpen = true;
    this.emit();
  }
  openBpmDetectBookmark() {
    const marks = [...(this.beatmap?.editor.bookmarks ?? [])].sort((a, b) => a - b);
    if (!marks.length) {
      this.bpmDetectNoBookmark = true;
      this.bpmDetectRange = null;
      this.bpmDetectOpen = true;
      this.emit();
      return;
    }
    const t = this.currentTime;
    const start = Math.max(0, ...marks.filter(m => m <= t));
    const next = marks.find(m => m > t);
    const end = next ?? (this.audioBuffer ? this.audioBuffer.duration * 1000 : Number.MAX_SAFE_INTEGER);
    this.openBpmDetect({ startMs: start, endMs: end });
  }
  closeBpmDetect() { this.bpmDetectOpen = false; this.emit(); }

  // v585: 当前 bookmark 区间内物件的整体 hitsound 编辑
  bookmarkHitSoundOpen = false;
  openBookmarkHitSound() { this.bookmarkHitSoundOpen = true; this.emit(); }
  closeBookmarkHitSound() { this.bookmarkHitSoundOpen = false; this.emit(); }

  // v589: B4 转换参数设置窗口
  b4ConvertSettingsOpen = false;
  openB4ConvertSettings() { this.b4ConvertSettingsOpen = true; this.emit(); }
  closeB4ConvertSettings() { this.b4ConvertSettingsOpen = false; this.emit(); }

  bookmarkHitSoundObjects(): HitObject[] {
    const bm = this.beatmap;
    if (!bm) return [];
    const marks = [...bm.editor.bookmarks].sort((a, b) => a - b);
    if (!marks.length) return [];
    let lo = -Infinity, hi = Infinity;
    for (const b of marks) { if (b <= this.currentTime) lo = b; else { hi = b; break; } }
    return bm.hitObjects.filter(o => o.time >= lo && o.time < hi);
  }
  applyBookmarkHitSound(enabledBits: readonly number[], sample: Partial<HitSample>) {
    const objs = this.bookmarkHitSoundObjects();
    if (this.lockNotes || !objs.length) return;
    this.pushUndo();
    for (const o of objs) {
      for (const bit of [2, 4, 8]) {
        const on = enabledBits.includes(bit);
        o.hitSound = on ? (o.hitSound ?? 0) | bit : (o.hitSound ?? 0) & ~bit;
        if (o.edgeSoundsRaw !== undefined) setEdgeSoundBitAll(o, bit, on);
      }
      o.hitSampleRaw = buildHitSampleRaw({ ...parseHitSample(o.hitSampleRaw), ...sample }, hitSampleFilename(o.hitSampleRaw));
    }
    this.emit();
  }

  /** v372/v713: 批量删除选中红线 (同刻绿线保留; 绿线另有 deleteGreenLinesAt; 一次 undo) */
  deleteTimingPointsAt(times: Iterable<number>) {
    const bm = this.beatmap; if (!bm) return;
    const ts = new Set(times);
    if (!ts.size) return;
    this.pushUndo();
    bm.timingPoints = bm.timingPoints.filter(tp => !(tp.uninherited && ts.has(tp.time)));
    for (const t of ts) this.selectedRedLines.delete(t);
    this.emit();
  }

  /** v102: 框选同时设定物件 + 绿线选区 (两类各自的 base 已在调用方合并) */
  selectWithGreens(ids: number[], greenTimes: number[], redTimes: number[] = []) {
    this.rememberGeoSelection();
    this.selected = new Set(ids);
    this.selectedGreenLines = new Set(greenTimes);
    this.selectedRedLines = new Set(redTimes);
    this.selectedNodes.clear();
    this.selectedEdges.clear();
    this.emitSelection();
  }

  /** v729: 框选同时设定物件 + 红/绿 timing 线选区 */
  selectTimingLines(ids: number[], greenTimes: number[], redTimes: number[]) {
    this.rememberGeoSelection();
    this.selected = new Set(ids);
    this.selectedGreenLines = new Set(greenTimes);
    this.selectedRedLines = new Set(redTimes);
    this.selectedNodes.clear();
    this.selectedEdges.clear();
    this.emitSelection();
  }

  // ---- 选区几何变换 (旋转/镜像/缩放; 一次操作一次 undo) ----
  // 原点三种模式 (lazer SelectionRotationHandler 的 origin 参数语义):
  //  'selection' = 选区点集质心 (v511), 'playfield' = 游玩区中心 (256,192), {x,y} = 自定义位置
  // 原点模式与自定义点是 UI 状态 (不进 undo): Inspector 与画布标记共用, 画布上可拖拽
  originMode: 'selection' | 'playfield' | 'custom' = 'selection';
  customOrigin: Pt = { x: 256, y: 192 };

  setOriginMode(m: 'selection' | 'playfield' | 'custom') { this.originMode = m; this.emitSelection(); }
  /** 更新自定义原点 (Inspector 输入 / 画布拖拽共用; 不钳制, 允许在游玩区外) */
  setCustomOrigin(p: Pt) { this.customOrigin = { x: Math.round(p.x), y: Math.round(p.y) }; this.emitSelection(); }
  /** 当前生效的变换原点 (custom 时取 customOrigin) */
  currentOrigin(): TransformOrigin { return this.originMode === 'custom' ? this.customOrigin : this.originMode; }

  // v166: 批量复制弹窗独立原点 — 与左侧栏变换(选区)各用一套, 互不影响 (弹窗勾选自定义不再改动 originMode)
  dupOriginMode: 'selection' | 'playfield' | 'custom' = 'selection';
  dupCustomOrigin: Pt = { x: 256, y: 192 };

  setDupOriginMode(m: 'selection' | 'playfield' | 'custom') { this.dupOriginMode = m; this.emitSelection(); }
  setDupCustomOrigin(p: Pt) { this.dupCustomOrigin = { x: Math.round(p.x), y: Math.round(p.y) }; this.emitSelection(); }
  /** 批量复制当前生效原点 (custom 时取 dupCustomOrigin) */
  currentDupOrigin(): TransformOrigin { return this.dupOriginMode === 'custom' ? this.dupCustomOrigin : this.dupOriginMode; }

  private selectedObjects() {
    return this.beatmap ? this.beatmap.hitObjects.filter(o => this.selected.has(o.id)) : [];
  }

  private resolveOrigin(origin: TransformOrigin, objs: HitObject[]): Pt | null {
    if (origin === 'playfield') return { x: 256, y: 192 };
    if (origin === 'selection') return selectionCenter(objs); // 空选区或只选转盘 -> null
    return origin;
  }

  private applyTransform(fn: (objs: HitObject[], c: Pt) => HitObject[], origin: TransformOrigin = 'selection') {
    if (this.lockNotes) return; // v115: 锁定物件
    const objs = this.selectedObjects();
    const c = this.resolveOrigin(origin, objs);
    if (!c) return; // 空选区或只选了转盘 (位置固定不可变换)
    this.pushUndo();
    const changed = new Set(fn(objs, c));
    if (this.distanceLock) for (const s of lockDistanceAfterTransform(this.beatmap!, objs)) changed.add(s); // v583
    for (const s of changed) invalidatePath(s.id);
    this.transformSeq++; // v614: 旋转/镜像/缩放快捷键也需重建拖拽基准
    this.emit();
  }

  /** 旋转选区 (角度制, 顺时针为正; origin 默认选区中心) */
  rotateSelected(deg: number, origin: TransformOrigin = 'selection') { this.applyTransform((objs, c) => rotateObjects(objs, c, deg), origin); }
  /** 镜像选区: 'h' 水平 (左右) / 'v' 垂直 (上下); origin 默认选区中心 */
  flipSelected(axis: 'h' | 'v', origin: TransformOrigin = 'selection') { this.applyTransform((objs, c) => flipObjects(objs, c, axis), origin); }
  /** 等比缩放选区 (滑条 pixelLength 同步缩放); origin 默认选区中心 */
  scaleSelected(sx: number, sy: number | TransformOrigin = sx, origin: TransformOrigin = 'selection') {
    // v282: 支持 scaleSelected(sx, sy, origin) 非等比; 兼容旧调用 scaleSelected(s, origin)
    if (typeof sy !== 'number') { origin = sy; sy = sx; }
    if (sx > 0 && sy > 0) this.applyTransform((objs, c) => scaleObjects(objs, c, sx, sy as number), origin);
  }

  // ---- v301: 旋转/缩放窗口实时预览 (F05a) ----
  // 预览会话: begin 备份选中物件几何 → 改值时 previewTransform 先回滚备份再按当前参数变换
  //   (预览相对基准不叠加, 原点也从备份态解析) → commit 回滚+pushUndo(预览前)+正式应用并重置基准
  //   → end(false) 回滚到最后提交态。预览全程不碰 undo 栈。
  private tfBackup: Map<number, { x: number; y: number; length?: number; curvePoints?: HitObject['curvePoints'] }> | null = null;

  beginTransformPreview() {
    // v344: curvePoints 缺省 (单点/转盘) 时 deepCopy(undefined) → JSON.parse("undefined") 抛异常,
    //   在 useEffect 里炸掉整棵 React 树 = soulten 反馈的「单点旋转白屏」(v301 起就有)
    this.tfBackup = new Map(this.selectedObjects().map(o => [o.id,
      { x: o.x, y: o.y, length: o.length, curvePoints: o.curvePoints ? deepCopy(o.curvePoints) : undefined }]));
  }

  private restoreTransformBackup() {
    if (!this.tfBackup || !this.beatmap) return;
    for (const o of this.beatmap.hitObjects) {
      const b = this.tfBackup.get(o.id);
      if (!b) continue;
      o.x = b.x; o.y = b.y; o.length = b.length;
      if (o.type === 'slider') { o.curvePoints = deepCopy(b.curvePoints); invalidatePath(o.id); }
    }
  }

  /** 实时预览: 回滚到基准后按当前参数变换 (不入 undo); 需在 beginTransformPreview 之后调用 */
  previewTransform(fn: (objs: HitObject[], c: Pt) => HitObject[], origin: TransformOrigin = 'selection') {
    if (this.lockNotes || !this.tfBackup) return;
    this.restoreTransformBackup();
    const objs = this.selectedObjects();
    const c = this.resolveOrigin(origin, objs); // 原点按基准态选区解析 (旋转后包围盒会变)
    if (!c) return;
    const changed = new Set(fn(objs, c));
    if (this.distanceLock) for (const s of lockDistanceAfterTransform(this.beatmap!, objs)) changed.add(s); // v633: 预览与正式变换共用锁定校正
    for (const s of changed) invalidatePath(s.id);
    this.emit();
  }

  /** 提交预览: undo 快照取预览前状态 (一次应用一次 undo), 随后以已提交态为新基准继续预览 */
  commitTransformPreview(fn: (objs: HitObject[], c: Pt) => HitObject[], origin: TransformOrigin = 'selection') {
    if (this.lockNotes || !this.tfBackup) { this.applyTransform(fn, origin); return; }
    // v379: 无选区开窗 (先开窗后选物件) 时应用 = no-op — 不产生空 undo 快照/不清 redo
    if (!this.selectedObjects().length) return;
    this.restoreTransformBackup();
    this.pushUndo(); // 快照 = 预览前
    const objs = this.selectedObjects();
    const c = this.resolveOrigin(origin, objs);
    if (c) {
      const changed = new Set(fn(objs, c));
      if (this.distanceLock) for (const s of lockDistanceAfterTransform(this.beatmap!, objs)) changed.add(s); // v633: 提交预览时不得绕过锁定间距
      for (const s of changed) invalidatePath(s.id);
    }
    this.emit();
    this.beginTransformPreview();
  }

  /** 结束预览会话: 回滚到最后一次提交 (或开窗时) 的状态并清空备份 */
  endTransformPreview() {
    if (!this.tfBackup) return;
    this.restoreTransformBackup();
    this.tfBackup = null;
    this.emit();
  }

  // ---- v360: 节点选区旋转/缩放窗口预览 (soulten: 多個滑條點也能快捷鍵縮放旋轉) ----
  // 与物件版 (v301) 同构: begin 备份选中节点坐标+滑条长度 → preview 回滚后按当前参数变换
  //   (原点恒 = 锚点点集质心 (v516), F08 语义) → commit 回滚+pushUndo(预览前)+正式应用并重置基准
  //   → end 回滚到最后提交态。预览全程不碰 undo 栈。
  private tfNodeBackup: { snap: Map<number, Map<number, Pt>>; lens: Map<number, number | undefined> } | null = null;

  beginNodeTransformPreview() {
    const bm = this.beatmap;
    if (!bm || !this.selectedNodes.size) { this.tfNodeBackup = null; return; }
    const snap = snapshotNodes(bm, withRedPartners(bm, this.selectedNodes));
    this.tfNodeBackup = { snap, lens: new Map([...snap.keys()].map(id => [id, bm.hitObjects.find(o => o.id === id)?.length])) };
  }

  private restoreNodeTransformBackup() {
    const bm = this.beatmap, b = this.tfNodeBackup;
    if (!bm || !b) return;
    const ids = transformNodesFromSnapshot(bm, b.snap, p => p);
    for (const id of ids) {
      const o = bm.hitObjects.find(x => x.id === id);
      if (o) o.length = b.lens.get(id);
      invalidatePath(id);
    }
  }

  /** v516: 备份态锚点质心 (预览全程按备份态解析, 与物件版 resolveOrigin 同款稳定基准) */
  private nodeBackupCenter(): Pt | null {
    const b = this.tfNodeBackup;
    if (!b) return null;
    let sumX = 0, sumY = 0, n = 0;
    for (const m of b.snap.values()) for (const p of m.values()) {
      sumX += p.x; sumY += p.y;
      n++;
    }
    return n ? { x: sumX / n, y: sumY / n } : null;
  }

  /** 节点版实时预览: 回滚到基准后按当前参数变换 (不入 undo); 需在 beginNodeTransformPreview 之后调用 */
  previewNodeTransform(fn: (p: Pt, c: Pt) => Pt) {
    const bm = this.beatmap;
    if (this.lockNotes || !bm || !this.tfNodeBackup) return;
    this.restoreNodeTransformBackup();
    const c = this.nodeBackupCenter();
    if (!c) return;
    const ids = transformNodesFromSnapshot(bm, this.tfNodeBackup.snap, p => fn(p, c));
    for (const id of ids) {
      const o = bm.hitObjects.find(x => x.id === id);
      if (o) resnapSliderLength(bm, o, this.beatSnap); // 长度随预览几何 (回滚时由 lens 还原)
      invalidatePath(id);
    }
    this.emit();
  }

  /** 节点版提交: undo 快照取预览前状态 (一次应用一次 undo), 随后以已提交态为新基准继续预览 */
  commitNodeTransform(fn: (p: Pt, c: Pt) => Pt) {
    const bm = this.beatmap;
    if (this.lockNotes || !bm || !this.tfNodeBackup) { this.applyNodeTransform(fn); return; }
    this.restoreNodeTransformBackup();
    this.pushUndo(); // 快照 = 预览前
    const c = this.nodeBackupCenter();
    if (c) {
      const ids = transformNodesFromSnapshot(bm, this.tfNodeBackup.snap, p => fn(p, c));
      for (const id of ids) {
        const o = bm.hitObjects.find(x => x.id === id);
        if (o) resnapSliderLength(bm, o, this.beatSnap);
        invalidatePath(id);
      }
    }
    this.emit();
    this.beginNodeTransformPreview();
  }

  /** 节点版结束预览: 回滚到最后一次提交 (或开窗时) 的状态并清空备份 */
  endNodeTransformPreview() {
    if (!this.tfNodeBackup) return;
    this.restoreNodeTransformBackup();
    this.tfNodeBackup = null;
    this.emit();
  }

  // ---- v304: F08 节点选区快捷键变换 (多选滑条锚点; 原点 = 选中锚点点集质心 (v516); 一次操作一次 undo) ----
  private applyNodeTransform(fn: (p: Pt, c: Pt) => Pt) {
    if (this.lockNotes || !this.beatmap || !this.selectedNodes.size) return;
    const bm = this.beatmap;
    const snap = snapshotNodes(bm, withRedPartners(bm, this.selectedNodes));
    const pts: Pt[] = [];
    for (const m of snap.values()) pts.push(...m.values());
    if (!pts.length) return;
    // v516: 原点 = 选中锚点质心 (等边三角形转 120° 不再跑位)
    let sumX = 0, sumY = 0;
    for (const p of pts) { sumX += p.x; sumY += p.y; }
    const c = { x: sumX / pts.length, y: sumY / pts.length };
    this.pushUndo();
    const ids = transformNodesFromSnapshot(bm, snap, p => fn(p, c));
    for (const id of ids) {
      const o = bm.hitObjects.find(x => x.id === id);
      if (o) resnapSliderLength(bm, o, this.beatSnap);
      invalidatePath(id);
    }
    this.transformSeq++; // v614
    this.emit();
  }

  /** 旋转选中锚点 (角度制, 顺时针为正; 原点 = 锚点点集质心 (v516)) */
  rotateSelectedNodes(deg: number) {
    const r = (deg * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
    this.applyNodeTransform((p, c) => ({
      x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin,
      y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos,
    }));
  }

  /** 镜像选中锚点: 'h' 水平 (左右) / 'v' 垂直 (上下); 原点 = 锚点点集质心 (v516) */
  flipSelectedNodes(axis: 'h' | 'v') {
    this.applyNodeTransform((p, c) => axis === 'h' ? { x: 2 * c.x - p.x, y: p.y } : { x: p.x, y: 2 * c.y - p.y });
  }

  /** v613/v614: 离散几何变换代数 — 画布拖拽据此重建基准, 覆盖反转/旋转/镜像/节点变换与方向键微调 */
  transformSeq = 0;

  /** v75: 反转选区 (lazer Ctrl+G): 多选时间镜像 + 滑条路径反向 + newCombo 时序保持; 单选非滑条无操作; 一次 undo */
  reverseSelected() {
    const bm = this.beatmap;
    if (!bm || this.lockNotes) return; // v115: 锁定物件
    const objs = this.selectedObjects();
    if (objs.length === 0) return;
    if (objs.length === 1 && objs[0].type !== 'slider') return; // lazer CanReverse: 选中 >1 或任一滑条
    this.pushUndo();
    const changed = new Set(reverseSelection(bm, objs));
    // v636: 先重建新时间顺序，再按首件做整体 DS 投影；选区插入顺序也同步到时间顺序，
    // 与取消后重新框选再轻微拖动时的锚点一致，避免 Ctrl+G 后继续沿用反转前的首件。
    bm.hitObjects.sort((a, b) => a.time - b.time);
    this.selected = new Set(this.selectedObjects().map(o => o.id));
    if (this.distanceLock) for (const s of lockDistanceAfterTransform(bm, objs)) changed.add(s); // v635: 反转仅整体平移，保留选区内部图案
    for (const s of changed) invalidatePath(s.id);
    this.transformSeq++; // v613/v614
    this.emit();
  }

  // ---- hitsound / newCombo 编辑 (lazer/stable 同款 Q/W/E/R 快捷键与 Inspector 共用; 一次操作一次 undo) ----
  // 只改数据不改几何: emit() bump dataVersion -> hitsound 事件表自动重建, 滑条路径缓存无需失效

  private applyToSelected(fn: (o: HitObject) => void) {
    if (this.lockNotes) return; // v115: 锁定物件
    const objs = this.selectedObjects();
    if (!objs.length) return;
    this.pushUndo();
    objs.forEach(fn);
    this.emit();
  }

  /** 切换全部选中物件的 hitSound 位标志 (2=whistle 4=finish 8=clap); v114: lazer DrawableTernaryButton.Toggle 语义 — 未全有则全部置位, 全有才全部清位 (混合选区不再各自翻转) */
  toggleSelectedHitSound(bit: number) {
    const objs = this.selectedObjects();
    if (!objs.length) return;
    this.setSelectedHitSoundBit(bit, !objs.every(o => ((o.hitSound ?? 0) & bit) !== 0));
  }
  /** 切换全部选中物件的 newCombo 位 (ComboSkip 不动); v114: 同上三态语义 */
  toggleSelectedNewCombo() {
    const objs = this.selectedObjects();
    if (!objs.length) return;
    const on = !objs.every(o => !!o.newCombo);
    this.applyToSelected(o => { o.newCombo = on; });
  }
  /** 批量设置选中物件的 hitSound 位 (Inspector checkbox: 统一置位/清位) */
  setSelectedHitSoundBit(bit: number, on: boolean) {
    // v213: 滑条 edge 串已 materialize 时同步所有段 (stable: 整条选中时音效作用到所有节点;
    //       否则显式段会盖掉物件级回落, 快捷键静默失效)
    this.applyToSelected(o => {
      o.hitSound = on ? (o.hitSound ?? 0) | bit : (o.hitSound ?? 0) & ~bit;
      if (o.edgeSoundsRaw !== undefined) setEdgeSoundBitAll(o, bit, on);
    });
  }

  /** v213: 切换时间轴选中的滑条节点 (头/折返点/尾) 的 hitSound 位; 一次 undo */
  toggleEdgeHitSound(bit: number) {
    if (this.lockNotes || !this.beatmap || !this.selectedEdges.size) return;
    const targets: { o: HitObject; edge: number }[] = [];
    for (const [objId, edges] of this.selectedEdges) {
      const o = this.beatmap.hitObjects.find(x => x.id === objId);
      if (o?.type !== 'slider') continue;
      for (const edge of edges) targets.push({ o, edge });
    }
    if (!targets.length) return;
    this.pushUndo();
    toggleEdgesHitSound(targets, bit);
    this.emit();
  }
  /** 批量改选中物件的 hitSample 字段; 保留 filename; 全默认且无 filename 时省略该段 */
  applyHitSampleToSelected(patch: Partial<HitSample>) {
    this.applyToSelected(o => {
      o.hitSampleRaw = buildHitSampleRaw({ ...parseHitSample(o.hitSampleRaw), ...patch }, hitSampleFilename(o.hitSampleRaw));
    });
  }

  // ---- v209: 编辑菜单 (Electron 原生「编辑」菜单 + 配套快捷键; stable 编辑菜单对齐) ----

  /** 全选所有物件 (Ctrl+A / 编辑菜单; 绿线/节点选区一并清空) */
  selectAllObjects() {
    if (!this.beatmap) return;
    this.select(this.beatmap.hitObjects.map(o => o.id));
  }

  /** 剪切 = 复制 + 删除选中 (Ctrl+X; 一次 undo 由 deleteSelected 提供; 物件与选中绿线同剪) */
  cut() {
    if (!this.beatmap || (!this.selected.size && !this.selectedGreenLines.size)) return;
    this.copy();
    this.deleteSelected();
  }

  /** 剪贴板是否有内容 (编辑菜单「粘贴」置灰用) */
  hasClipboard(): boolean { return this.clipboard.length > 0 || this.clipboardGreens.length > 0; }

  /** J/K 前移/后移选中物件一个当前节拍吸附 (App 快捷键与编辑菜单共用同一实现) */
  nudgeSelectedBySnap(dir: -1 | 1) {
    const bm = this.beatmap; if (!bm) return;
    const { red } = timingAt(bm.timingPoints, this.currentTime);
    this.nudgeSelected(Math.round(red.beatLength / this.beatSnap) * dir);
  }

  /** 清除选中/全部物件的音效 (stable 编辑菜单): hitSound 位清零 + hitSample/滑条边缘音效回默认 (序列化省略即默认) */
  clearHitSounds(scope: 'selected' | 'all') {
    const bm = this.beatmap; if (!bm || this.lockNotes) return;
    const objs = scope === 'selected' ? this.selectedObjects() : bm.hitObjects;
    if (!objs.length) return;
    this.pushUndo();
    for (const o of objs) { o.hitSound = 0; o.hitSampleRaw = undefined; o.edgeSoundsRaw = undefined; o.edgeSetsRaw = undefined; }
    this.emit();
  }

  /** 重置 combo 组颜色 (stable): 清除全部物件的 newCombo/comboSkip 位, combo 颜色回到从头顺序循环 */
  resetComboFlags() {
    const bm = this.beatmap; if (!bm || this.lockNotes || !bm.hitObjects.length) return;
    this.pushUndo();
    for (const o of bm.hitObjects) { o.newCombo = false; o.comboSkip = 0; }
    this.emit();
  }

  /** 重置休息时段 (stable): 删除 [Events] 原文中的全部 break 行 (2,start,end / Break,start,end; 注释行保留) */
  resetBreaks() {
    const bm = this.beatmap; if (!bm) return;
    const ev = bm.rawSections?.['Events'];
    if (!ev) return;
    const filtered = ev.filter(l => !/^\s*(2|Break)\s*,/.test(l));
    if (filtered.length === ev.length) return; // 无 break 不动作 (不产生 undo/脏标记)
    this.pushUndo();
    bm.rawSections!['Events'] = filtered;
    this.emit();
  }

  /** 旋转/缩放独立窗口 (编辑菜单「旋转...」「缩放...」; 功能复制自左侧栏变换面板, 左侧栏保留) */
  transformDialog: 'rotate' | 'scale' | 'symmetry' | null = null;
  openTransformDialog(m: 'rotate' | 'scale' | 'symmetry') {
    // v360: 旋转/缩放支持仅选中滑条锚点 (节点模式); 对称仍需物件选区
    // v379: 旋转/缩放无选区也可开窗 (先开窗后选物件; 未选中时预览/应用 = no-op, 窗口开着时选中即生效)
    if (m === 'symmetry' && !this.selected.size) return;
    this.transformDialog = m; this.emitSelection();
  }
  closeTransformDialog() { if (this.transformDialog) { this.transformDialog = null; this.emitSelection(); } }

  // ---- v210: 对称窗口 (编辑菜单「对称...」, 无快捷键): 选区关于一条直线镜像 ----
  /** 对称轴模式: 选区 = 过选区中心的竖直/水平线; 中心 = 过游玩区中心 (256,192); 自定义 = symP1/symP2 两点决定的直线 */
  symAxisMode: 'selection' | 'center' | 'custom' = 'selection';
  /** 选区/中心模式的轴向: v = 竖直线 (左右镜像), h = 水平线 (上下镜像) */
  symAxisDir: 'v' | 'h' = 'v';
  /** 自定义对称轴端点 (画布渲染/拖拽共用, 与自定义原点同款模式) */
  symP1: Pt = { x: 176, y: 192 };
  symP2: Pt = { x: 336, y: 192 };
  setSymAxisMode(m: 'selection' | 'center' | 'custom') { this.symAxisMode = m; this.emitSelection(); }
  setSymAxisDir(d: 'v' | 'h') { this.symAxisDir = d; this.emitSelection(); }
  /** 自定义对称轴端点拖拽/输入: 两点最小间距 4 osu px (无法拖到同个位置 — 过近时沿拖拽方向钳到最小距离) */
  setSymPoint(i: 1 | 2, p: Pt) {
    const other = i === 1 ? this.symP2 : this.symP1;
    let dx = p.x - other.x, dy = p.y - other.y;
    let d = Math.hypot(dx, dy);
    if (d < 4) {
      if (d < 1e-6) { dx = 1; dy = 0; d = 1; } // 完全重合: 取 +x 方向顶开
      p = { x: other.x + (dx / d) * 4, y: other.y + (dy / d) * 4 };
    }
    const q = { x: Math.round(p.x), y: Math.round(p.y) };
    if (i === 1) this.symP1 = q; else this.symP2 = q;
    this.emitSelection();
  }
  /** 当前对称轴线上两点 (按模式换算; 选区模式无有效选区/只选转盘时返回 null) */
  symAxisLine(): { p1: Pt; p2: Pt } | null {
    if (this.symAxisMode === 'custom') return { p1: this.symP1, p2: this.symP2 };
    const c = this.symAxisMode === 'center' ? { x: 256, y: 192 } : selectionCenter(this.selectedObjects());
    if (!c) return null;
    return this.symAxisDir === 'v'
      ? { p1: { x: c.x, y: 0 }, p2: { x: c.x, y: 1 } }
      : { p1: { x: 0, y: c.y }, p2: { x: 1, y: c.y } };
  }
  /** 应用对称 (选区关于对称轴镜像; 一次应用一次 undo) */
  reflectSelected() {
    if (this.lockNotes) return;
    const objs = this.selectedObjects();
    if (!objs.length || !selectionCenter(objs)) return; // 空选区或只选转盘 (位置固定不参与变换)
    const line = this.symAxisLine();
    if (!line) return;
    this.pushUndo();
    const changed = new Set(reflectObjectsAcrossLine(objs, line.p1, line.p2));
    if (this.distanceLock) for (const s of lockDistanceAfterTransform(this.beatmap!, objs)) changed.add(s); // v583
    for (const s of changed) invalidatePath(s.id);
    this.transformSeq++; // v614
    this.emit();
  }

  seek(t: number) {
    this.resetWheelGesture(); // v514: 显式 seek 取消尚未补发的滚轮余量
    t = Math.max(0, t);
    const resume = this.playing;
    if (resume) this.pause();
    // v631: seek 必须重建目标位置的原生流，不能沿用普通暂停后的 resume。
    if (this.bassPaused) this.stopSource();
    if (resume) {
      this.currentTime = t;
      this.play();
      return;
    }
    this.currentTime = t;
    this.clock?.onSeekPaused(t);
    this.scheduler?.setMuted(false);
    const audioTrackMs = Math.max(0, t - this.appliedPlaybackOffsetMs()); // v726: HTML Track 定位 = 谱面时间 − 偏移
    if (this.audio && Math.abs(this.audio.currentTime * 1000 - audioTrackMs) > 40) {
      this.audio.currentTime = audioTrackMs / 1000;
    }
    // v642: seek 只改播放位置，不是谱面编辑。不能 bump dataVersion 或重算全谱脏标记，
    // 否则每次滚轮都重建 combo/stacking/时间轴缓存（2797 物件实测单步额外约 8ms）。
    this.emitPlayback();
  }

  // ---- v193: 滚轮 seek (对齐 lazer Editor.OnScroll + EditorClock.seek) ----
  private wheelAccum: WheelAccum = { acc: 0 }; // lazer Editor.scrollAccumulation (三处滚轮入口共享)
  private wheelFlushTimer: ReturnType<typeof setTimeout> | null = null; // v514
  private wheelGestureActive = false;
  private wheelGestureHadSteps = false;

  private resetWheelGesture() {
    if (this.wheelFlushTimer !== null) clearTimeout(this.wheelFlushTimer);
    this.wheelFlushTimer = null;
    this.wheelAccum.acc = 0;
    this.wheelGestureActive = false;
    this.wheelGestureHadSteps = false;
  }

  private applyWheelSteps(steps: number) {
    const bm = this.beatmap;
    if (!bm || !steps) return;
    if (this.playing) {
      const step = playingWheelStepMs(bm.timingPoints, this.currentTime);
      this.seekWhilePlaying(this.positionMs() + steps * step);
      return;
    }
    let t = this.currentTime;
    const dir = steps > 0 ? 1 : -1;
    // v728: 暂停滚轮不因下一条红线截停 (参考 291 -> 325 但 320 有红线时仍继续预览)
    for (let i = 0; i < Math.abs(steps); i++) t = seekByBeats(bm.timingPoints, this.beatSnap, t, dir, 1, false);
    this.seek(t);
  }

  private finishWheelGesture() {
    this.wheelFlushTimer = null;
    if (!this.wheelGestureActive) return;
    // v514: 只有整段手势都没凑出刻度才补一步; 已触发过则舍弃余量, 不多发
    const flush = this.beatmap && !this.wheelGestureHadSteps && this.wheelAccum.acc !== 0;
    if (flush) this.applyWheelSteps(Math.sign(this.wheelAccum.acc));
    else this.resetWheelGesture();
  }

  /**
   * 滚轮 seek 总入口 (游玩区/上时间轴/下时间轴共用):
   *  - 连续手势仍按 120px 累积; v514/v577: 静默 16ms 后, 若整段手势一步都没产生, 按余量方向补一步;
   *  - 暂停: 每步沿方向吸附一个 1/beatSnap 网格点 (seekByBeats, v179 语义);
   *  - 播放中: 不吸附, 步长 = BeatLength × BPM/120 × (1+250/(int)BeatLength), 轻量重定位 (不 pause/play)。
   */
  wheelSeek(deltaY: number, deltaMode: number) {
    const bm = this.beatmap;
    if (!bm) { this.resetWheelGesture(); return; }
    if (!this.wheelGestureActive) {
      this.wheelAccum.acc = 0;
      this.wheelGestureHadSteps = false;
      this.wheelGestureActive = true;
    }
    if (this.wheelFlushTimer !== null) clearTimeout(this.wheelFlushTimer);
    this.wheelFlushTimer = null;
    const steps = wheelSteps(this.wheelAccum, deltaY, deltaMode);
    const hadSteps = this.wheelGestureHadSteps || steps !== 0;
    const acc = this.wheelAccum.acc;
    // applyWheelSteps 内部 seek 会 resetWheelGesture; 恢复本次连续手势状态后再排结束定时器
    if (steps) this.applyWheelSteps(steps);
    this.wheelGestureActive = true;
    this.wheelGestureHadSteps = hadSteps;
    this.wheelAccum.acc = acc;
    this.wheelFlushTimer = setTimeout(() => this.finishWheelGesture(), WHEEL_GESTURE_END_MS);
  }

  /**
   * 播放中轻量 seek (lazer: 播放中 seek 不 stop/start 轨道, 直接 ChannelSetPosition):
   * WebAudio 的 AudioBufferSourceNode 无法重定位, 用即时重建模拟 — 无 20ms 启动延迟;
   * v226: 防咔哒改回硬切换 (统一切换时刻 + 2ms 防爆音斜坡) — v216 交叉淡变在滚轮
   * 连击时多份"同曲不同进度"链式重叠发声, 听感 = 持续降质 (双重曝光/响度抽动);
   * v216: 防咔哒不再 dip 共享音乐总线 (滚轮连击时总线增益被反复瞬时拉零,
   * 且 cancelScheduledValues 会截断恢复斜坡, 听感 = 全轨断续发闷);
   * v198: hitsound voices 全停 (lazer seek 期间静音采样) — 否则 lookahead 内已排程的
   * 旧区间音效会照原时刻补响, 听感 = 滚过的物件 hitsound 全部补播。
   */
  seekWhilePlaying(t: number) {
    this.resetWheelGesture(); // v514: 同 seek, 取消旧滚轮补步
    if (!this.playing) { this.seek(t); return; }
    this.resumeFloorMs = null; // v514: 显式重定位后不再被旧暂停点的防闪回下限钳回
    t = Math.max(0, Math.min(t, this.songLength()));
    const appliedOffset = this.appliedPlaybackOffsetMs(); // v726
    this.currentTime = t;
    if (this.audioBuffer && this.actx && this.clock && !this.htmlAudioActive) { // v509
      const actx = this.actx;
      const sr = actx.sampleRate;
      // v251: 采样网格吸附 — Chromium 对 when 非采样整数的 AudioBufferSourceNode 走线性插值渲染,
      // 实测 when 偏移 0.5 采样 => 16kHz -6dB / 22kHz -17dB, 听感 = 16k+ 高频消失。
      // 播放中滚滚轮时 t 来自浮点 positionMs(), 不吸附会让之后所有 hitsound (排程时刻 =
      // startW + (整数 mapMs - t)/1000) 落上小数采样相位; 点时间轴/暂停再播的位置是整数 ms 故不复现。
      // 吸附量 ≤ 0.5 采样 (~10µs), 不可闻。
      // v726: lazer FramedBeatmapClock.Seek — Track 定位到 谱面目标 − 已应用偏移; 再吸附采样网格,
      // 之后位置/时钟/物件/hitsound 都使用 谱面时间 = Track 位置 + 已应用偏移.
      const rawMs = Math.max(0, Math.round((t - appliedOffset) / 1000 * sr) / sr * 1000);
      t = rawMs + appliedOffset;
      this.currentTime = t;
      const offset = rawMs / 1000;
      if (offset >= this.audioBuffer.duration) {
        this.pause();
        this.currentTime = this.songLength();
        this.emit();
        return;
      }
      const now = actx.currentTime;
      const startW = Math.round((now + 0.003) * sr) / sr;
      const bus = this.ensureMusicBus();
      if (this.bassActive) {
        this.startBass(offset); // v599: 原生流直接按新位置重建, 时钟/hitsound 仍走下方公共锚点
      } else if (this.tempoActive && this.tempoNode) {
        // v226: 变速支路 dip 贴紧切换点单次短窗 (~5ms), 不再"立即拉零 + 延迟恢复"
        if (this.tempoGain) {
          const tg = this.tempoGain.gain;
          tg.cancelScheduledValues(now);
          tg.setValueAtTime(tg.value, now);
          tg.linearRampToValueAtTime(0, startW);
          tg.linearRampToValueAtTime(1, startW + 0.002);
        }
        this.tempoNode.schedule({ output: startW, input: offset, rate: this.playbackRate, active: true });
        if (this.tempoEndTimer) { clearTimeout(this.tempoEndTimer); this.tempoEndTimer = null; }
        const endCtx = startW + (this.audioBuffer.duration - offset) / this.playbackRate;
        this.tempoEndTimer = setTimeout(() => {
          this.tempoEndTimer = null;
          if (this.tempoNode) { try { this.tempoNode.stop(); } catch { /* noop */ } }
          if (this.tempoActive && this.playing) {
            this.playing = false;
            this.tempoActive = false;
            this.currentTime = this.songLength();
            this.emit();
          }
        }, Math.max(0, (endCtx - actx.currentTime) * 1000 + 50));
      } else if (this.rateActive && this.rateNode) {
        // v382: sinc 重采样变速支路 — dip 贴紧切换点单次短窗 (~5ms), 语义同上方 v226 tempo 支路
        if (this.rateGain) {
          const rg = this.rateGain.gain;
          rg.cancelScheduledValues(now);
          rg.setValueAtTime(rg.value, now);
          rg.linearRampToValueAtTime(0, startW);
          rg.linearRampToValueAtTime(1, startW + 0.002);
        }
        this.rateNode.schedule({ output: startW, input: offset, rate: this.playbackRate, active: true });
        if (this.rateEndTimer) { clearTimeout(this.rateEndTimer); this.rateEndTimer = null; }
        const endCtx = startW + (this.audioBuffer.duration - offset) / this.playbackRate;
        this.rateEndTimer = setTimeout(() => {
          this.rateEndTimer = null;
          if (this.rateNode) { try { this.rateNode.stop(); } catch { /* noop */ } }
          if (this.rateActive && this.playing) {
            this.playing = false;
            this.rateActive = false;
            this.currentTime = this.songLength();
            this.emit();
          }
        }, Math.max(0, (endCtx - actx.currentTime) * 1000 + 50));
      } else {
        // v226: 硬切换 — 旧源 2ms 斜降到 0 后停止, 新源 startW 启动 2ms 斜升到 1, 重叠 ~2ms
        if (this.source) {
          try { this.source.onended = null; } catch { /* noop */ }
          if (this.sourceGain) {
            const og = this.sourceGain.gain;
            og.cancelScheduledValues(now);
            og.setValueAtTime(og.value, now);
            og.linearRampToValueAtTime(0, startW + 0.002);
          }
          try { this.source.stop(startW + 0.01); } catch { /* noop */ }
        }
        const src = actx.createBufferSource();
        src.buffer = this.audioBuffer;
        src.playbackRate.value = this.playbackRate;
        const sg = actx.createGain();
        sg.gain.setValueAtTime(0, now);
        sg.gain.linearRampToValueAtTime(1, startW + 0.002);
        src.connect(sg);
        sg.connect(bus);
        src.start(startW, offset);
        src.onended = () => {
          if (this.source === src) { this.playing = false; this.source = null; this.currentTime = this.songLength(); this.emit(); }
        };
        this.source = src;
        this.sourceGain = sg;
      }
      this.clock.onStartedAtCtxTime(startW, t);
      this.clock.rate = this.playbackRate; // v385: 播放中变速走此处重锚定 (setRate 无缝支路), 时钟速率同步
      this.rebuildEventsIfDirty();
      this.stopAllHitVoices(); // v198: 停掉旧区间已预排程的 hitsound, resync 只重排 >= now 的事件
      this.scheduler?.resync();
      this.resyncLoops();
    } else if (this.audio) {
      this.audio.currentTime = Math.max(0, (t - appliedOffset) / 1000);
    }
    this.emitPlayback(); // v642: 播放中重定位同样保留谱面派生缓存与脏标记
  }

  play() {
    this.playing = true;
    // v599: exe 的编辑器慢放优先走 lazer 同源 BASS (曲库直读; 其他来源按原始字节落临时文件)
    const bassWanted = this.playbackRate !== 1 && !this.rateAdjustPitch && !this.bassUnavailable
      && !!this.audioUrl && !!getElectronAPI();
    // v509: signalsmith 尚未就绪时也不能用原生 playbackRate 冒充慢放 (那会降调)。
    // 本次先走浏览器 <audio preservesPitch>；引擎就绪后自动重进采样级时钟主路径。
    if (!bassWanted && this.audioBuffer && this.audioUrl && this.playbackRate !== 1 && !this.rateAdjustPitch && !this.tempoNode) {
      this.stopSource();
      this.ensureTempoNode();
      this.tempoLoading?.then(() => {
        if (this.playing && this.playbackRate !== 1 && !this.rateAdjustPitch && this.tempoNode && !this.tempoActive) { this.pause(); this.play(); }
      });
      if (!this.audio) {
        this.audio = new Audio(this.audioUrl);
        this.audio.addEventListener('ended', () => {
          if (this.htmlAudioActive) this.currentTime = this.songLength();
          this.playing = false;
          this.htmlAudioActive = false;
          this.emit();
        });
      }
      this.htmlAudioActive = true;
      this.audio.volume = musicGain();
      this.audio.preservesPitch = true;
      (this.audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
      this.audio.currentTime = Math.max(0, (this.currentTime - this.appliedPlaybackOffsetMs()) / 1000); // v726: Track 定位 = 谱面时间 − 已应用偏移
      this.audio.playbackRate = this.playbackRate;
      this.audio.play().catch(() => { });
      this.emitPlayback(); // v643: HTML 慢放起播同样不触发谱面星数重算
      return;
    }
    this.htmlAudioActive = false;
    if (this.audioBuffer) {
      this.audio?.pause(); // v509: 从 HTML 慢放兜底切回时不得留下第二路声音
      const clock = this.ensureClock();
      this.actx!.resume().catch(() => { });
      this.stopSource(this.bassPaused); // v623: 从原生暂停恢复时保留流, 其他重建照常清理
      // v726: lazer FramedBeatmapClock.Seek — Track 定位到 目标谱面时间 − TotalAppliedOffset;
      // 时钟/物件/hitsound 使用 谱面时间 = Track 位置 + TotalAppliedOffset.
      const appliedOffset = this.appliedPlaybackOffsetMs();
      const rawOffset0 = Math.max(0, (this.currentTime - appliedOffset) / 1000);
      if (rawOffset0 >= this.audioBuffer.duration) { this.playing = false; this.emit(); return; }
      // v251: 采样网格吸附 (机制见 seekWhilePlaying) — 引擎重建 (含变速重启) 同样保证
      // hitsound 排程时刻落在采样整数上; 吸附量 ≤ 0.5 采样 (~10µs), 不可闻
      const sr = this.actx!.sampleRate;
      const offset = Math.round(rawOffset0 * sr) / sr;
      const beatmapStartMs = offset * 1000 + appliedOffset;
      this.currentTime = beatmapStartMs;
      this.resumeFloorMs = beatmapStartMs; // v261/v726: 防闪回下限 = 实际起播谱面时间
      // 确定性锚定: 延迟 20ms 启动, W 时刻谱面位置精确 = offset
      const startW = Math.round((this.actx!.currentTime + 0.02) * sr) / sr;
      if (bassWanted && this.startBass(offset)) {
        this.destroyTempoNode(); this.destroyRateNode(); // v599: 原生 BASS 与 Web Audio 引擎互斥
      } else if (this.playbackRate !== 1 && !this.rateAdjustPitch && this.tempoNode) { // v295: 变调模式走下方重采样支路
        // 变速不变调 (lazer AudioAdjustments.Tempo): signalsmith-stretch 引擎.
        // schedule 锚点 = AudioContext 时间线, 与 source.start(startW, offset) 同一语义;
        // 节点自补偿内部延迟 (120ms), 每块按映射重定位, 无漂移
        // v385: 起播防咔哒斜坡 (同 v216 source 支路语义) — stretch 引擎从任意相位
        // 全幅起输出会有阶跃 (实测起播沿跳变 ~0.6, 见 verifier/v385)
        if (this.tempoGain) {
          const tg = this.tempoGain.gain;
          const nowT = this.actx!.currentTime;
          tg.cancelScheduledValues(nowT);
          tg.setValueAtTime(0, nowT);
          tg.setValueAtTime(0, startW);
          tg.linearRampToValueAtTime(1, startW + 0.003);
        }
        this.tempoNode.schedule({ output: startW, input: offset, rate: this.playbackRate, active: true });
        // 播完: 定时器走原播完逻辑 (signalsmith 节点无 ended 回执), 到点再 stop 节点省 CPU.
        // 注意不能提前 schedule 一个未来 stop: 其"清除其后所有排程"语义会把未来 start 一并丢弃
        const endCtx = startW + (this.audioBuffer.duration - offset) / this.playbackRate;
        this.tempoEndTimer = setTimeout(() => {
          this.tempoEndTimer = null;
          if (this.tempoNode) { try { this.tempoNode.stop(); } catch { /* noop */ } }
          if (this.tempoActive && this.playing) {
            this.playing = false;
            this.tempoActive = false;
            this.currentTime = this.songLength();
            this.emit();
          }
        }, Math.max(0, (endCtx - this.actx!.currentTime) * 1000 + 50));
        this.tempoActive = true;
        this.destroyRateNode(); // v447: 引擎互斥 — 本支路起用即销毁另一支路, 释放其整份 PCM 副本 (重建有 play() 兜底)
      } else if (this.playbackRate !== 1 && this.rateAdjustPitch && this.rateNode) { // v382
        // 变速变调 (测试游玩 DT/HT, lazer Frequency 语义): 窗 sinc 重采样引擎.
        // schedule 锚点 = AudioContext 时间线, 与 source.start(startW, offset) 同一语义;
        // 对称窗 => 零群延迟, 锚点采样级精确, 无漂移
        // v385: 起播防咔哒斜坡 (同上方 tempo 支路; v384 实测起播沿跳变 ~0.6)
        if (this.rateGain) {
          const rg = this.rateGain.gain;
          const nowR = this.actx!.currentTime;
          rg.cancelScheduledValues(nowR);
          rg.setValueAtTime(0, nowR);
          rg.setValueAtTime(0, startW);
          rg.linearRampToValueAtTime(1, startW + 0.003);
        }
        this.rateNode.schedule({ output: startW, input: offset, rate: this.playbackRate, active: true });
        // 播完: 定时器走原播完逻辑 (worklet 虽有 ended 回执, 定时器兜底统一处理)
        const endCtx = startW + (this.audioBuffer.duration - offset) / this.playbackRate;
        this.rateEndTimer = setTimeout(() => {
          this.rateEndTimer = null;
          if (this.rateNode) { try { this.rateNode.stop(); } catch { /* noop */ } }
          if (this.rateActive && this.playing) {
            this.playing = false;
            this.rateActive = false;
            this.currentTime = this.songLength();
            this.emit();
          }
        }, Math.max(0, (endCtx - this.actx!.currentTime) * 1000 + 50));
        this.rateActive = true;
        this.destroyTempoNode(); // v447: 引擎互斥 — 本支路起用即销毁另一支路, 释放其整份 PCM 副本 (重建有 play() 兜底)
      } else {
        if (this.playbackRate !== 1 && this.rateAdjustPitch && !this.rateNode) { // v382
          // worklet 未就绪: 本次退回原生 playbackRate (低质量), 就绪后自动重进 sinc 引擎
          this.ensureRateNode();
          this.rateLoading?.then(() => {
            if (this.playing && this.playbackRate !== 1 && this.rateAdjustPitch && this.rateNode && !this.rateActive) { this.pause(); this.play(); }
          });
        }
        const src = this.actx!.createBufferSource();
        src.buffer = this.audioBuffer;
        src.playbackRate.value = this.playbackRate;
        const sg = this.actx!.createGain(); // v216: per-source 增益 (seek 交叉淡变/启动防咔哒)
        sg.gain.setValueAtTime(0, this.actx!.currentTime);
        sg.gain.setTargetAtTime(1, startW, 0.003);
        src.connect(sg);
        sg.connect(this.ensureMusicBus()); // v144: 经音乐总线 (音量设置)
        src.start(startW, offset);
        src.onended = () => {
          if (this.source === src) { this.playing = false; this.source = null; this.currentTime = this.songLength(); this.emit(); }
        };
        this.source = src;
        this.sourceGain = sg;
      }
      clock.rate = this.playbackRate;
      clock.onStartedAtCtxTime(startW, beatmapStartMs); // v251/v726: 锚定到 吸附后 Track 位置 + 已应用偏移
      this.rebuildEventsIfDirty();
      this.scheduler?.resync();
      this.scheduler?.setMuted(false);
      this.resyncLoops();
    } else if (this.audio) {
      this.audio.currentTime = this.currentTime / 1000;
      this.audio.playbackRate = this.playbackRate;
      this.audio.play().catch(() => { });
    }
    // v643: play/pause 只改变传输状态。完整 emit 会在 200ms 后同步重算全谱星数，
    // 复杂谱面恢复播放时形成主线程长任务（声音继续、画面卡顿），且会使所有谱面缓存失效。
    this.emitPlayback();
  }

  pause() {
    if (this.playing && this.audioBuffer && this.clock && !this.htmlAudioActive) { // v509
      const bassPosition = this.bassActive ? this.positionMs() : null; // v619: 暂停保留 BASS 位置
      this.currentTime = this.clock.onStopped();
      if (bassPosition !== null) this.currentTime = bassPosition;
      this.scheduler?.setMuted(true);
    } else if (this.playing) {
      this.currentTime = this.positionMs();
    }
    this.resumeFloorMs = null; // v261: 暂停即失效 (下次 play 重新记录)
    this.playing = false;
    this.htmlAudioActive = false; // v509: 必须先取回 <audio> 位置再清标志
    this.stopSource(true); // v623: 用户暂停走原生 pause/resume, 不重建慢放流
    this.stopSlideLoops();
    this.audio?.pause();
    this.emitPlayback(); // v643: 暂停也不修改谱面，不重建星数与派生缓存
  }

  togglePlay() { this.playing ? this.pause() : this.play(); }

  /** 变速 (0.5 / 0.75 / 1.0); 播放中切换则重启 source 重锚定
   *  v385: 同引擎内变速 (不变调↔不变调 / 变调↔变调, 目标非 1x) 改走 seekWhilePlaying
   *  重锚定 — dip 防咔哒平滑拼接, 不再 pause/play 留 ~20ms 静音间隙与起播阶跃 */
  setRate(rate: number) {
    if (this.playbackRate === rate) return;
    // v639: 先用旧倍率取切换时刻。BASS 的位置外推使用 playbackRate，若先改倍率，
    // 旧流锚点会被按新倍率多算/少算，暂停重建后表现为跳到其他时间。
    const transitionTime = this.playing ? this.positionMs() : this.currentTime;
    const seamless = this.playing && rate !== 1 &&
      ((!this.rateAdjustPitch && this.tempoActive && this.tempoNode) ||
        (this.rateAdjustPitch && this.rateActive && this.rateNode));
    this.playbackRate = rate;
    // v631: 倍率属于流属性；即使当前暂停，也不能在下次播放时恢复旧倍率的原生流。
    if (this.bassPaused) this.stopSource();
    if (this.playing) {
      if (seamless) this.seekWhilePlaying(transitionTime);
      else { this.pause(); this.currentTime = transitionTime; this.stopSource(); this.play(); }
    }
    this.emit();
  }

  /** v295: 切换 变调(Frequency)/不变调(Tempo) 变速模式; 播放中且 rate≠1 时重启重锚定。
   *  v385: 编辑器慢放固定不变调 (lazer 编辑器 Tempo 语义); 变调 (v382 sinc 引擎) 仅
   *  测试游玩 DT/HT 内部强制使用, TestPlayOverlay 退出时恢复 */
  setRateAdjustPitch(v: boolean) {
    if (this.rateAdjustPitch === v) return;
    this.rateAdjustPitch = v;
    if (this.bassPaused) this.stopSource(); // v631: 模式变化同样不得恢复旧原生流
    // 变速引擎按模式预热 (v382: 变调=sinc 重采样, 不变调=signalsmith)
    // v447: 模式互斥 — 预热目标引擎前销毁另一引擎 (并存 = 双倍 PCM 常驻, 实测 +48MB/130s@48k)
    if (this.audioBuffer) { if (v) { this.destroyTempoNode(); this.ensureRateNode(); } else { this.destroyRateNode(); this.ensureTempoNode(); } }
    if (this.audio) { // 降级 <audio> 通道同步 (Web Audio 通道在 play() 分支生效)
      this.audio.preservesPitch = !v;
      (this.audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = !v;
    }
    if (this.playing && this.playbackRate !== 1) {
      this.pause();
      this.stopSource();
      this.play();
    }
    this.emit();
  }

  songLength(): number {
    if (this.audioBuffer) return this.audioBuffer.duration * 1000;
    if (this.audio && this.audio.duration && isFinite(this.audio.duration)) return this.audio.duration * 1000;
    // v442: 解码完成前用元数据探针的时长, 时间轴不必等 decodeAudioData (~秒级) 才变成正常大小
    if (this.audioMetaDuration > 0) return this.audioMetaDuration * 1000;
    const bm = this.beatmap;
    if (!bm) return 60000;
    const last = bm.hitObjects[bm.hitObjects.length - 1];
    return Math.max(last ? (last.endTime ?? last.time) + 2000 : 0, 10000);
  }

  /** 调试: 采样缓冲与排程状态快照 */
  debugState() {
    return {
      customBuffers: [...this.hitBuffers.keys()],
      defaultBuffers: [...this.defaultBuffers.keys()],
      silencedSkinStems: [...this.silencedSkinStems],
      defaultsLoading: this.defaultsLoading,
      playing: this.playing,
      degradedSync: this.degradedSync,
      hasAudioBuffer: !!this.audioBuffer,
      tempoReady: !!this.tempoNode,
      tempoActive: this.tempoActive,
      rateReady: !!this.rateNode, // v382: sinc 重采样引擎
      rateActive: this.rateActive,
      rateAdjustPitch: this.rateAdjustPitch,
      slideLoopCount: this.slideLoops.length,
      log: this.debugLog,
    };
  }
}

export const store = new EditorStore();

// 调试暴露 (CDP 验证器/排查用)
if (typeof window !== 'undefined') {
  diagnostics().__osuStore = store;
  // v364: 放置吸附纯函数暴露 (验证器直接断言 预览(pendingSliderTimeline)=落盘(placementLength) 同一吸附网格)
  // v366: + sliderVelocityAt/svPointAt/timingAt (SV 绿线边界复现: seek 到绿线精确时间对比预览/落盘速度)
  diagnostics().__osuSnap = { placementLength, snapPlacementTime, pendingSliderTimeline, sliderLengthSnapDivisor, snapSliderLength, sliderVelocityAt, svPointAt, timingAt };
}

export function useEditor(): EditorStore {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}

/** v245: 订阅播放逐帧刷新 (仅播放中每帧触发; 谱面数据/选区变化请用 useEditor) */
export function usePlaybackFrame(): void {
  useSyncExternalStore(store.subscribePlaybackFrame, store.getPlaybackFrameVersion);
}
