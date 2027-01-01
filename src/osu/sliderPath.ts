// 滑条编辑与节拍吸附 — v645: 纯路径求值移至 sliderGeometry.ts，本文件保留编辑/缓存/吸附并 re-export 几何 API。
import { sliderVelocityAt, timingAt, snapAcrossRedLine } from './parser';
import type { Beatmap, HitObject, TimingPoint, Vec2 } from './model';
import { SliderPath, bsplineRawPath, parseBSplineType, sliderGeometryLength } from './sliderGeometry';
import { convertCircleToBezierAnchors } from './freehand/freehandFit';
import { editorPrefs } from './editorPrefs'; // v406: 滑条尾吸附节拍开关
import { cacheObject, clearCacheIds, forgetCacheObject, registerCacheObject } from './objectCache'; // v655: 物件弱引用缓存
import { stableMs } from './stableTime'; // v727: 放置时刻与左下角 stable 显示统一向下取整

export { SliderPath, bsplineRawPath, flattenBezier, parseBSplineType, sliderGeometryLength } from './sliderGeometry'; // v645: 兼容既有调用方

// ---------- 已放置滑条的路径缓存 (v655: 按物件弱引用，避免同 ID 旧几何与预览缓存常驻) ----------
let pathCache = new WeakMap<HitObject, SliderPath>();

export function getSliderPath(_bm: Beatmap, o: HitObject): SliderPath {
  void _bm;
  let p = pathCache.get(o);
  if (!p) {
    const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
    const curveType = o.curveType ?? 'L';
    // v283: length 缺失 (lazer ExpectedDistance = null) 用几何全长, 不再 ?? 100 截到 100px
    //   (解析层 parser.ts v283 加载时已填几何全长, 此处兜底程序化构造的无 length 对象)
    p = new SliderPath(curveType, pts, o.length ?? sliderGeometryLength(curveType, pts));
    pathCache.set(o, p);
    registerCacheObject(o); // 保留数字 id 失效入口，不强持有物件
  }
  return p;
}

export function invalidateSliderPath(id?: number) {
  if (id === undefined) { pathCache = new WeakMap(); clearCacheIds(); }
  else {
    const o = cacheObject(id);
    if (o) pathCache.delete(o);
    forgetCacheObject(id);
  }
}

// ---------- 已建滑条的节点编辑 (纯函数; 点列含头部 pts[0], 红锚点 = 连续相同坐标对) ----------
// 数据规则 (.osu 惯例): 红锚点在文件里是"连续两个相同坐标的点"; 渲染时该对的第二个点画红色手柄

const samePt = (a: Vec2, b: Vec2) => a.x === b.x && a.y === b.y;

/** pts[i] 是否属于红锚点重复对 (与相邻点同坐标) */
export function isRedPairPoint(pts: Vec2[], i: number): boolean {
  return (i > 0 && samePt(pts[i], pts[i - 1])) || (i < pts.length - 1 && samePt(pts[i], pts[i + 1]));
}

/** 红锚点重复对的配对下标: i 属于某个重复对时返回对中另一个点的下标, 否则 null (拖拽红点时成对移动用) */
export function redPairPartner(pts: Vec2[], i: number): number | null {
  if (i > 0 && samePt(pts[i], pts[i - 1])) return i - 1;
  if (i < pts.length - 1 && samePt(pts[i], pts[i + 1])) return i + 1;
  return null;
}

/** 点列中是否存在红锚点重复对 */
export function hasRedPair(pts: Vec2[]): boolean {
  for (let i = 1; i < pts.length; i++) if (samePt(pts[i], pts[i - 1])) return true;
  return false;
}

/**
 * v732: 滑条尾端是否已经是红锚点 — 头 + curvePoints 的最后两个控制点坐标相同
 * (与 sliderPointsWithRedTail 的「已经是红尾」跳过条件一致)。
 */
export function sliderTailIsRed(o: Pick<HitObject, 'x' | 'y' | 'curvePoints'>): boolean {
  const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
  if (pts.length < 2) return false;
  const last = pts[pts.length - 1]!, prev = pts[pts.length - 2]!;
  return last.x === prev.x && last.y === prev.y;
}

/**
 * v732: 尾端还能转换为红锚点 — 至少有头 + 1 个控制点, 且尾端还不是红锚点。
 * 用于 Inspector 的「把尾端改为红锚点」按钮: 已经是红尾时不再显示。
 */
export function sliderTailCanBeRed(o: Pick<HitObject, 'x' | 'y' | 'curvePoints'>): boolean {
  return (o.curvePoints?.length ?? 0) >= 1 && !sliderTailIsRed(o);
}

/**
 * v401: Alt 点选锚点的切换组 — 与 pts[idx] 同坐标的全部下标视为一个锚点 (红锚点重复对 /
 * 三连以上 / 多对重合的太密红锚点都覆盖)。返回需要 toggle 的下标:
 * 整组已全选 → 全部取消; 否则补齐整组选中 (先补全, 再点即可整组取消)。
 * 修复 v309 只切 redPairPartner 一个配对: 同坐标剩余下标仍选中, 再点又加回 = 永远取消不掉。
 */
export function altNodeToggleGroup(pts: Vec2[], idx: number, isSel: (j: number) => boolean): number[] {
  const group: number[] = [];
  for (let j = 0; j < pts.length; j++) if (samePt(pts[j], pts[idx])) group.push(j);
  const allSel = group.every(isSel);
  return group.filter(j => (allSel ? isSel(j) : !isSel(j)));
}

/** 点 p 到线段 a->b 的最近点: 返回投影参数 t (钳制 [0,1])、最近点坐标与距离 */
export function nearestOnSegment(a: Vec2, b: Vec2, p: Vec2): { t: number; x: number; y: number; dist: number } {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const x = a.x + dx * t, y = a.y + dy * t;
  return { t, x, y, dist: Math.hypot(p.x - x, p.y - y) };
}

// v656: 删除已被原位置插入管线取代的 insertSliderPoint/insertAnchorGroup。


/**
 * 删除节点: 删到少于 2 个点不可删;
 * 红点 (重复对) 删除时成对删除 (无论命中对中哪一个), 返回新点列, 不可删返回 null
 * v400: 头部 (index 0) 可删 — lazer 语义: 删头 = 下一个控制点变成新头 (滑条起点移到该点);
 *   头部只删单点 (即使 pts[0]==pts[1] 成对, 留下 pts[1] 作新头, 几何起点不变)
 */
export function deleteSliderPoint(pts: Vec2[], index: number): Vec2[] | null {
  if (index < 0 || index >= pts.length) return null;
  if (index === 0) {
    if (pts.length - 1 < 2) return null;
    return pts.slice(1);
  }
  let from = index, count = 1;
  if (index > 0 && samePt(pts[index], pts[index - 1])) { from = index - 1; count = 2; }
  else if (index < pts.length - 1 && samePt(pts[index], pts[index + 1])) { from = index; count = 2; }
  if (pts.length - count < 2) return null;
  return [...pts.slice(0, from), ...pts.slice(from + count)];
}

/**
 * v424: 批量删除选中锚点 (Delete 键, 节点选区非空时) — 与右键单点删除 (deleteSliderPoint) 口径差异:
 *  - indices 按「同坐标配对组」整组删 (调用方用 withRedPartners 展开, v401 选中语义一致:
 *    红锚点对选其一等于选整组, 删也整组删; 含头部成对时头对整组删, 与 v400 右键头部只删单点不同,
 *    取舍: 批量语义以选区为准, 用户框选整串红对时预期整串消失);
 *  - 头/尾被删: 剩余首/尾点自然成为新头/尾 (数组平移, v400 同款, 无特殊处理);
 *  - 删后剩余 <2 → null (调用方删整个滑条物件, 避免非法物件);
 *  - 不改入参 (返回新数组)。
 */
export function deleteSliderPoints(pts: Vec2[], indices: Iterable<number>): Vec2[] | null {
  const del = new Set<number>();
  for (const i of indices) if (i >= 0 && i < pts.length) del.add(i);
  if (!del.size) return pts.slice();
  const next = pts.filter((_, i) => !del.has(i));
  return next.length >= 2 ? next : null;
}

/**
 * 切换白/红: 头部不可切换; 白->红 在该点后复制一个相同坐标点 (形成重复对);
 * 红->白 把重复对合并成一个点 (命中对中任意一个均可), 返回新点列, 不可切换返回 null
 */
export function toggleSliderPointRed(pts: Vec2[], index: number): Vec2[] | null {
  if (index <= 0 || index >= pts.length) return null;
  if (index > 0 && samePt(pts[index], pts[index - 1])) {
    // 命中对中第二个: 去掉自己即合并
    return [...pts.slice(0, index), ...pts.slice(index + 1)];
  }
  if (index < pts.length - 1 && samePt(pts[index], pts[index + 1])) {
    // 命中对中第一个: 去掉后一个
    return [...pts.slice(0, index + 1), ...pts.slice(index + 2)];
  }
  const dup = { x: pts[index].x, y: pts[index].y };
  return [...pts.slice(0, index + 1), dup, ...pts.slice(index + 1)];
}

/**
 * 节点增删后的 curveType 解析: 红点存在 -> 'B' (v15 放置规则同款);
 * 原类型仍合法则保持 ('P' 恰好 3 点合法, 'L'/'B'/'C' 任意 >=2 点合法), 否则按 inferSegmentType 降级
 * v387: 'B<n>' (B 样条) 编辑锚点后保持原类型 — 红锚点重复对即 B 样条段边界, 天然合法
 *   (lazer 编辑器拖动 BSpline 控制点同样不改变 PathType)
 */
export function resolveSliderCurveType(pts: Vec2[], current: string): string {
  if (parseBSplineType(current) !== null) return current;
  if (hasRedPair(pts)) return 'B';
  if (current === 'P' && pts.length !== 3) return inferSegmentType(pts.length);
  return current;
}

// ---------- 放置中的滑条 (lazer SliderPlacementBlueprint 对齐) ----------
export interface PendingPoint extends Vec2 { redAnchor?: boolean; bspline?: boolean }

export interface PendingPathResult {
  /** 逐段推断类型后拼接的原始路径点 (供预览绘制) */
  raw: Vec2[];
  /** 几何全长 (px) */
  length: number;
  /** 导出用单字母类型 (stable 规则: 无红点 2点L/3点P/4+B, 有红点 B); v362: 点数含 cursor 幻影点 */
  curveType: string;
  /** 含红点加倍的控制点; v362: 并入 cursor 幻影点 (放置幽灵按 头→…→光标 渲染滑条身,
   *  此前只含 pend — 仅头点时幽灵退化为 1 控制点, 路径零长, 滑条身完全不渲染) */
  controlPoints: Vec2[];
  /** v686: stable 语义 — 放置中只要出现过红锚点, 整条曲线强制按贝塞尔求值 (含后续新锚点之后的段);
   *  此时落盘也不做 v75 的「3 点段转圆预设锚点」(那段圆弧推断只属于无红锚点的 3 点 P 预览) */
  anchorForcesBezier: boolean;
}

/** 单段类型推断: lazer updatePathType — 段内 1~2 点 L, 3 点 P, 4+ B */
export function inferSegmentType(len: number): string {
  return len <= 2 ? 'L' : len === 3 ? 'P' : 'B';
}

/**
 * v76: 放置预览的幻影尾点 (当前光标处的滑条尾控制点): cursor 距末点 >2 才计入
 * (computePendingPath 的路径幻影点与渲染的手柄/连线共用同一判定, 保证所见一致)
 */
export function pendingPhantomPoint(pend: Vec2[], cursor: Vec2 | null): Vec2 | null {
  if (!cursor) return null;
  if (pend.length === 0) return { x: cursor.x, y: cursor.y };
  const last = pend[pend.length - 1];
  return Math.hypot(cursor.x - last.x, cursor.y - last.y) > 2 ? { x: cursor.x, y: cursor.y } : null;
}

/**
 * 计算放置中滑条的路径: 按红点分段, 每段独立推断类型计算后拼接 (预览所见即最终形状)
 */
export function computePendingPath(pend: PendingPoint[], cursor: Vec2 | null): PendingPathResult {
  // 点列 = pend + (远离末点的 cursor 幻影点)
  const pts: PendingPoint[] = [...pend];
  const phantom = pendingPhantomPoint(pend, cursor);
  if (phantom) pts.push(phantom);
  // 按红点分段 (红点为段间共享点)
  const segments: Vec2[][] = [];
  let seg: Vec2[] = [];
  for (const p of pts) {
    seg.push({ x: p.x, y: p.y });
    if (p.redAnchor && seg.length > 1) { segments.push(seg); seg = [{ x: p.x, y: p.y }]; }
  }
  if (seg.length > 1 || segments.length === 0) segments.push(seg);

  const raw: Vec2[] = [];
  let length = 0;
  const bspline = pend.some(p => p.bspline); // v74: 手绘进行中预览 => 段按 B 样条直接求值 (v377: 不经 curveType, 落盘时拟合转 'B')
  const hasRed = pend.some(p => p.redAnchor);
  // v686: stable 放置滑条 — 一旦出现红锚点, 整条滑条强制为贝塞尔, 新放锚点也保持贝塞尔
  //   (旧实现按段推断: 锚点后要放满 2 个白点凑 4 点才变 B, 弧段 3 点还是 P; 新锚点又重置为 L)
  //   手绘预览走 bsplineRawPath 自身语义, 不参与强制 B。
  const anchorForcesBezier = hasRed && !bspline;
  for (const s of segments) {
    if (s.length < 2) continue;
    const segRaw = bspline ? bsplineRawPath(s) : SliderPath.computeRawPath(anchorForcesBezier ? 'B' : inferSegmentType(s.length), s);
    for (let i = 0; i < segRaw.length; i++) {
      if (raw.length > 0 && i === 0) continue;
      if (raw.length > 0) length += Math.hypot(segRaw[i].x - raw[raw.length - 1].x, segRaw[i].y - raw[raw.length - 1].y);
      raw.push(segRaw[i]);
    }
  }

  // v362: 控制点列并入 cursor 幻影点 (pts = pend + 幻影) — 幽灵滑条身随光标延伸, 与落盘同形;
  //   红点只在非末位加倍, 幻影点永远是末位普通点 (finishSlider 传 cursor=null, 行为不变)
  const controlPoints: Vec2[] = [];
  for (let i = 0; i < pts.length; i++) {
    controlPoints.push({ x: pts[i].x, y: pts[i].y });
    if (pts[i].redAnchor && i < pts.length - 1) controlPoints.push({ x: pts[i].x, y: pts[i].y });
  }
  const curveType = hasRed ? 'B' : inferSegmentType(Math.max(2, pts.length));
  return { raw, length, curveType, controlPoints, anchorForcesBezier };
}

/**
 * v75: 落盘前把 'B' 控制点列中恰为 3 点的段转换为圆预设贝塞尔锚点
 * (lazer BezierConverter.ConvertCircleToBezierAnchors; lazer 导出 stable 时对 PERFECT_CURVE 段同款处理)。
 * 放置预览按段推断类型, 3 点段以 'P' 圆弧渲染; 落盘 'B' 若原样保留 3 点段会被 de Casteljau 当二次贝塞尔,
 * 形状塌掉 — 转换后渲染形状与预览一致 (WYSIWYG)。
 * 非 'B' 原样返回; 共线 3 点段 convertCircleToBezierAnchors 原样返回 (退化为直线, 形状亦不变);
 * 2 点/4+ 点段不动; 段间红锚点重复对保留; 输出坐标取整 (.osu 惯例)。
 */
export function preserveArcsForBezier(curveType: string, controlPoints: Vec2[]): Vec2[] {
  if (curveType !== 'B') return controlPoints;
  // 按红锚点 (连续重复点) 分段, 段间共享点 (与 bezierPath 同款切法)
  const segments: Vec2[][] = [];
  let seg: Vec2[] = [];
  for (const p of controlPoints) {
    if (seg.length > 0 && p.x === seg[seg.length - 1].x && p.y === seg[seg.length - 1].y) {
      segments.push(seg);
      seg = [];
    }
    seg.push({ x: p.x, y: p.y });
  }
  segments.push(seg);
  const out: Vec2[] = [];
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i].length === 3 ? convertCircleToBezierAnchors(segments[i]) as Vec2[] : segments[i];
    // 相邻段共享边界点, 直接拼接即自动形成红锚点重复对 (段尾 + 段首同一坐标)
    for (const p of s) out.push({ x: Math.round(p.x), y: Math.round(p.y) });
  }
  return out;
}

// ---------- 长度节拍吸附 (lazer SliderPathExtensions.SnapTo + FindSnappedDistance 对齐) ----------

/** v218/v334: 节拍细分配置项 (节拍吸附下拉框可选值; App.tsx 下拉框与本模块共用同一常量, 即「配置中有的节拍细分」)。
 *  v334: 对齐 stable 全集 1,2,3,4,5,6,7,8,9,12,16 (补 5/7/9)。 */
export const BEAT_SNAP_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 16];

/**
 * v718: 滚轮调整节拍吸附细分 — 上滚 (deltaY<0) ×2 更密, 下滚 ÷2 更疏;
 *   目标不在配置中时, 上滚取最近更大值, 下滚取最近更小值 (与游玩区 v334 原逻辑一致)。
 */
export function nextBeatSnapDivisor(cur: number, up: boolean): number {
  const target = up ? cur * 2 : cur / 2;
  return up
    ? (BEAT_SNAP_OPTIONS.find(v => v >= target) ?? BEAT_SNAP_OPTIONS[BEAT_SNAP_OPTIONS.length - 1])
    : ([...BEAT_SNAP_OPTIONS].reverse().find(v => v <= target) ?? BEAT_SNAP_OPTIONS[0]);
}

/**
 * v218: 滑条长度吸附细分 = 当前节拍细分的 1/2 (分母 ×2, 如 1/4 -> 1/8);
 * 仅当 ×2 后的细分存在于配置项 (BEAT_SNAP_OPTIONS) 中, 否则退回当前细分 (如 1/12 -> 1/12, 1/16 -> 1/16)。
 * 仅作用于长度吸附; 放置时刻 (snapPlacementTime) 与控制点位置仍按原规则, 不参与此对齐。
 * v443: ×2 改为开关 (editorPrefs.sliderHalfSnap, 设置菜单 checkbox), 默认关 = 按当前细分整格吸附。
 */
export function sliderLengthSnapDivisor(beatSnap: number): number {
  if (!editorPrefs.sliderHalfSnap) return beatSnap; // v443
  const half = beatSnap * 2;
  return BEAT_SNAP_OPTIONS.includes(half) ? half : beatSnap;
}

/** v83: 放置时间吸附 — 当前时间按 beatSnap 就近 tick (finishSlider/finishFreehand/时间轴预览共用) */
export function snapPlacementTime(points: TimingPoint[], currentTime: number, beatSnap: number): number {
  const { red } = timingAt(points, currentTime);
  const div = red.beatLength / beatSnap;
  const snapped = red.time + Math.round((currentTime - red.time) / div) * div;
  return snapAcrossRedLine(points, currentTime, snapped); // v285: lazer 跨红线就近规则
}

/** v180: 转盘放置终点 — lazer SpinnerPlacementBlueprint.updateEndTimeFromCurrent:
 *  EndTime = max(StartTime + 最短时长, 当前时间按 beatSnap 吸附); 即放置中终点实时跟随编辑器时间。
 *  v320: F22 — 最短时长 1 拍 → 1 个吸附 tick (beatLength/beatSnap; 用户反馈"放置时有最短时长限制") */
export function spinnerPlacementEnd(points: TimingPoint[], startTime: number, currentTime: number, beatSnap: number): number {
  const { red } = timingAt(points, startTime);
  return Math.max(startTime + red.beatLength / beatSnap, snapPlacementTime(points, currentTime, beatSnap));
}

/**
 * v83: 放置长度规则 — 几何全长 -> 锁定间距吸细分网格×倍率 / v95: 非锁定走 snapSliderLength 节拍吸附 (lazer updateSlider 的
 * FindSnappedDistance: 尾端落在节拍 tick 上且不超几何全长; v218 起 tick 细分 = 当前细分的 1/2) -> 下限 20px
 * (finishSlider/finishFreehand/时间轴预览共用)
 * v160: 长度永不超几何全长 (末控制点位置) — lazer SliderPlacementBlueprint.updateSlider:
 *   ExpectedDistance = FindSnappedDistance(Path.CalculatedDistance), 吸附源即几何全长,
 *   超出 1ms 行程退一格 (ComposerDistanceSnapProvider.cs:298); 最后硬钳到几何全长。
 *   锁定间距分支原 Math.round 直接向上入 (可超几何近半拍, 触发 v148 末端切线延长), 现同样退一格+钳制。
 * v219 例外: 几何不足 1 个长度细分 tick 时对齐到 1 tick (允许超几何全长, 否则永远无法对齐)。
 * v365: 锁定间距 (distanceLock) 不再粗暴吸整拍 — 用户确认症状后要求统一按节拍细分吸附:
 *   网格 = 细分步长 (normal 分支同一 sliderLengthSnapDivisor 网格, 与间距倍率无关;
 *   v610 修复误乘 distanceSpacing 导致尾端偏离节拍)。v218/v219 规则 (退一格/亚步长对齐 1 步) 同样适用。
 * v366: 基准时间先吸附+取整 (t = 落盘 o.time 同公式) — SV/timing/长度吸附全部以落盘时刻为准;
 *   修复前用 currentTime 取 SV, 绿线/红线落在吸附 tick 与 currentTime 之间时预览 ≠ 落盘
 *   (用户反馈: 当前时间正好在改变 SV 的绿线上时, 预览异常使用上一根绿线的 SV)。
 */
export function placementLength(
  points: TimingPoint[], currentTime: number, sliderMultiplier: number,
  geometryLength: number, distanceLock: boolean, distanceSpacing: number, beatSnap: number,
): number {
  // v406: 滑条尾吸附关闭 — 直通几何全长 (放置幽灵预览与落盘同走本函数, 天然一致)
  if (!editorPrefs.sliderTailSnap) return Math.max(1, Math.floor(geometryLength));
  // v366: 与 finishSlider/finishFreehandSlider 落盘时刻同一公式 (就近吸附可落到 currentTime 之前)
  const t = stableMs(snapPlacementTime(points, currentTime, beatSnap)); // v727: stableMs — 与左下角 stable 显示同为 floor
  const { red } = timingAt(points, t);
  const vel = sliderVelocityAt(points, t, sliderMultiplier);
  const tickPx = vel * red.beatLength / sliderLengthSnapDivisor(beatSnap);
  const geoCap = Math.max(1, Math.floor(geometryLength)); // v160: floor — round 会四舍五入回超几何全长
  if (distanceLock && distanceSpacing > 0 && tickPx > 0) {
    // v365/v610: 步长只取节拍细分 tick, 不乘间距倍率; 否则尾端会偏离节拍网格
    const stepPx = tickPx;
    let steps = Math.round(geometryLength / stepPx);
    if (steps * stepPx > geometryLength + vel * 1) steps -= 1; // lazer: 超出 1ms 行程退一格
    steps = Math.max(1, steps);
    const snapped = Math.round(steps * stepPx);
    // v219 同款例外: 几何不足 1 步 — 仍对齐 1 步, 允许超几何全长 (否则亚步长长度退化为不对齐的 floor(几何))
    if (steps === 1 && stepPx > geometryLength + vel * 1) return Math.max(1, snapped);
    return Math.min(Math.max(20, snapped), geoCap);
  }
  const snapped = snapSliderLength(points, t, sliderMultiplier, geometryLength, beatSnap);
  // v219: 亚 tick (几何不足 1 个长度细分 tick) — snapped 已对齐 1 tick, 不再受 20px 下限/geoCap 钳制 (否则预览/落盘长度退化为不对齐的 floor(几何))
  if (tickPx > geometryLength + vel * 1) return snapped;
  return Math.min(Math.max(20, snapped), geoCap);
}

/**
 * v82: 放置中滑条的时间轴预览区间 (与 EditorCanvas finishSlider 落盘同规则; v83 起共用上面两个纯函数)
 * - 时间 = round(snapPlacementTime) (= 落盘 o.time; v366 起取整且 vel 也用该时刻 — 修复前用 currentTime
 *   取 SV, 绿线/红线落在吸附 tick 与 currentTime 之间时预览时长 ≠ 落盘时长)
 * - 长度 = computePendingPath 几何全长 (含幻影光标点) 过 placementLength (v366 起内部同一吸附基准)
 * - end = time + len / vel (slides 恒 1)
 */
export function pendingSliderTimeline(
  points: TimingPoint[], sliderMultiplier: number,
  pend: PendingPoint[], cursor: Vec2 | null, currentTime: number, beatSnap: number,
  distanceLock: boolean, distanceSpacing: number,
): { time: number; end: number } {
  const time = stableMs(snapPlacementTime(points, currentTime, beatSnap)); // v727: stableMs — 与落盘/左下角显示一致
  const vel = sliderVelocityAt(points, time, sliderMultiplier);
  const len = placementLength(points, currentTime, sliderMultiplier,
    computePendingPath(pend, cursor).length, distanceLock, distanceSpacing, beatSnap);
  return { time, end: time + len / vel };
}

/**
 * v219: 折线路径按弧长截断 (末段线性插值出切点) — 放置预览滑条身只画到节拍吸附后的预期长度
 * (lazer SliderPlacementBlueprint: 滑条身 = ExpectedDistance 截断); length ≥ 全长时返回原路径
 */
export function truncatePathAtLength(raw: Vec2[], length: number): Vec2[] {
  if (raw.length < 2) return raw.slice();
  const out: Vec2[] = [{ x: raw[0].x, y: raw[0].y }];
  let acc = 0;
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1], b = raw[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + d >= length) {
      const t = d > 1e-6 ? (length - acc) / d : 0;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      return out;
    }
    acc += d;
    out.push({ x: b.x, y: b.y });
  }
  return out;
}

/**
 * lazer FindSnappedDistance: 把几何全长吸附到节拍分割 tick
 * - v218: 吸附细分 = 当前节拍细分的 1/2 (sliderLengthSnapDivisor, 如 1/4 -> 1/8; 配置中无 ×2 细分则退回当前细分)
 * - tick 长 = vel * beatLength / div px (= lazer GetBeatSnapDistance = 100*sv*sliderMultiplier/divisor)
 * - tick 数就近取整 (SnapTime round-to-nearest), 但绝不超过几何全长: 超出 1ms 容差则退一个 tick
 *   (lazer: snappedTime > actualDuration + 1ms -> snappedTime -= beatLength/divisor)
 * - 下限 1 个 tick (lazer 用 HasValidLengthForPlacement 回滚整次拖拽, 这里取钳制从简)
 * - v160: 最终硬钳到几何全长 (末控制点位置) — 1ms 容差内仍可能微超, 用户规则要求始终 ≤
 */
export function snapSliderLength(points: TimingPoint[], time: number, sliderMultiplier: number, geometryLength: number, beatSnap: number): number {
  const { red } = timingAt(points, time);
  const vel = sliderVelocityAt(points, time, sliderMultiplier); // px/ms
  const div = sliderLengthSnapDivisor(beatSnap); // v218: 长度按当前细分的 1/2 对齐
  if (vel <= 0 || red.beatLength <= 0 || div < 1) return Math.max(1, Math.round(geometryLength));
  const tickPx = vel * red.beatLength / div;
  let ticks = Math.round(geometryLength / tickPx);
  if (ticks * tickPx > geometryLength + vel * 1) ticks -= 1; // 1ms 容差换算成 px = vel * 1ms
  ticks = Math.max(1, ticks);
  const snapped = Math.round(ticks * tickPx);
  // v219: 几何不足 1 tick (1 tick 连 1ms 容差都放不下) — 仍对齐到 1 tick, 允许超几何全长;
  // 否则亚细分长度退回 floor(几何) 永远无法对齐 (时间轴上尾端不在 tick 网格)
  if (ticks === 1 && tickPx > geometryLength + vel * 1) return Math.max(1, snapped);
  return Math.max(1, snapped <= geometryLength ? snapped : Math.floor(geometryLength)); // v160: 严格 ≤ 几何全长 (末控制点)
}

/**
 * v409: 在选中锚点处分割滑条 (纯函数) — 返回子滑条片段数组, 不含 id/时间衔接/长度重吸附 (调用方负责)
 * - 下标按整条控制点数组 (0 = 头点 (x,y), 1.. = curvePoints); 排序去重, 剔除 0 与末点; 无可切点返回 null
 * - 缝点双侧各复制一份: 上段末点 = 下段首点 = 该锚点 (分割后两条子滑条端点重合)
 * - curveType: L 段保持 L; P 段恰 3 点保持 P 否则 B; B/B<n>/C 一律 B (局部段不再保留原样条/卡特姆语义)
 * - hitsound: hitSound/newCombo/comboSkip/hitSampleRaw 仅首段;
 *   edgeSoundsRaw/edgeSetsRaw 首段继承头端、末段继承尾端、中间缝填 '0'/'0:0' (仅当原串存在才写)
 */
export function splitSliderAtAnchors(o: HitObject, indices: number[]): HitObject[] | null {
  if (o.type !== 'slider') return null;
  const ctrl = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
  const n = ctrl.length;
  if (n < 3) return null; // 少于 3 个控制点没有可切的内部锚点
  const cuts = [...new Set(indices.filter(i => i > 0 && i < n - 1))].sort((a, b) => a - b);
  if (!cuts.length) return null;
  const bounds = [0, ...cuts, n - 1]; // 段 j = ctrl[bounds[j]..bounds[j+1]] (含两端, 缝点双侧各一份)
  const edgeSounds = o.edgeSoundsRaw !== undefined ? o.edgeSoundsRaw.split('|') : null;
  const edgeSets = o.edgeSetsRaw !== undefined ? o.edgeSetsRaw.split('|') : null;
  const out: HitObject[] = [];
  for (let j = 0; j + 1 < bounds.length; j++) {
    const pts = ctrl.slice(bounds[j], bounds[j + 1] + 1);
    if (pts.length < 2) return null;
    let curveType: string;
    if (o.curveType === 'L') curveType = 'L';
    else if (o.curveType === 'P') curveType = pts.length === 3 ? 'P' : 'B';
    else curveType = 'B';
    const first = j === 0, last = j + 2 === bounds.length;
    const seg: HitObject = {
      id: 0, type: 'slider', // id/时间/长度由调用方填
      x: Math.round(pts[0].x), y: Math.round(pts[0].y),
      time: o.time,
      curveType, curvePoints: pts.slice(1).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) })),
      slides: 1, length: 0,
      hitSound: first ? (o.hitSound ?? 0) : 0,
      newCombo: first && !!o.newCombo,
      comboSkip: first ? (o.comboSkip ?? 0) : 0,
    };
    if (first && o.hitSampleRaw !== undefined) seg.hitSampleRaw = o.hitSampleRaw;
    if (edgeSounds) seg.edgeSoundsRaw = `${first ? edgeSounds[0] ?? '0' : '0'}|${last ? edgeSounds[edgeSounds.length - 1] ?? '0' : '0'}`;
    if (edgeSets) seg.edgeSetsRaw = `${first ? edgeSets[0] ?? '0:0' : '0:0'}|${last ? edgeSets[edgeSets.length - 1] ?? '0:0' : '0:0'}`;
    out.push(seg);
  }
  return out;
}

/**
 * 节点编辑后重算滑条长度: 几何全长 -> 节拍吸附, 写回 o.length
 * (lazer PathControlPointVisualiser 拖拽/插入/删除控制点后均调用 hitObject.SnapTo)
 */
export function resnapSliderLength(bm: Beatmap, o: HitObject, beatSnap: number): void {
  if (o.type !== 'slider') return;
  const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
  const geo = sliderGeometryLength(o.curveType ?? 'L', pts);
  // v406: 滑条尾吸附关闭 — 长度直通几何全长, 不吸附节拍
  if (!editorPrefs.sliderTailSnap) { o.length = Math.max(1, Math.floor(geo)); return; }
  o.length = snapSliderLength(bm.timingPoints, o.time, bm.difficulty.sliderMultiplier, geo, beatSnap);
}
