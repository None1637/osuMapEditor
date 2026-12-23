// v690: 滑条控制点后插入图形 — 选中滑条上的一个点，在该点后面插入一段回到该点的
//   正圆弧（整圆环，贝塞尔近似 + 中间白点可拖调大小）或正多边形（可 n 角星）环。
//   用户确认 (soulten 2026-12-22 18:30 + 21:55): 保留原滑条前后的所有锚点，插入后继续原路径。
// v700: soulten 澄清尺寸来源 — 选中锚点到「下一个锚点」的距离 d：
//   - 正多边形/星形：d = 生成路径的一条边的长度 (外接半径按步长换算)
//   - 正圆弧 (整圆环)：d = 直径 (半径 = d/2)
//   - 选中的是最后一个锚点 (没有下一个锚点)：退化为原行为，使用弹窗 Radius (px) 手动半径。
// 技术: 任一种原曲线先统一成贝塞尔段 (sliderToBezierSegments, 形状/锚点保留)，
//   在选中点的段边界处插入一个闭合的 Bezier 环，再由 segmentsToPoints 写回 B 控制点。
//   —— B 原样直接插 (红锚点重复对/白点均可)；P 的中间白点在弧上用 de Casteljau 分割出新边界。
import { genId, type HitObject, type Vec2 } from '../parser';
import { parseBSplineType, sliderGeometryLength } from '../sliderPath';
import { sliderToBezierSegments, segmentsToPoints, splitBezier, deCasteljau, type BezierSeg } from './bezierPath';

export type ShapeKind = 'arc' | 'polygon';
export type ShapeDirection = 1 | -1; // +1 = 屏幕坐标顺时针 (向右转), -1 = 逆时针

export interface ShapeGenParams {
  kind: ShapeKind;
  /** 圆弧半径 / 正多边形外接圆半径 (osu px) */
  radius: number;
  /** 正多边形顶点数 3-32 */
  sides: number;
  /** v592/v690: 生成 n 角星 (按 starStep+1 隔点连接) */
  star: boolean;
  starStep: number;
  direction: ShapeDirection;
  /** 第一边的切线相对原行进方向的偏转 (度, 0 = 平滑续接) — 两类图形共用 */
  rotate: number;
}
export const DEFAULT_SHAPE_GEN_PARAMS: ShapeGenParams = {
  kind: 'arc', radius: 60, sides: 6, star: false, starStep: 1, direction: 1, rotate: 0,
};
export const SHAPE_GEN_LIMITS = {
  radius: [5, 2000] as const,
  sides: [3, 32] as const,
  starStep: [1, 31] as const,
  rotate: [-180, 180] as const,
};

export type ShapeGenError = 'invalid_node' | 'bspline' | 'no_path' | 'degenerate' | 'invalid_params' | 'invalid_shape';
export interface ShapeGenOptions {
  /** v700: true = 优先使用「当前选中点到沿路径下一个锚点」的距离作为尺寸；末点自动回退手动 radius */
  useAnchorEdge?: boolean;
}
export interface ShapeGenResult {
  object: HitObject | null;
  error: ShapeGenError | null;
  /** 新滑条完整控制点数组下标 (0=头): 圆弧中间可拖动的大小控制点 (白点) */
  handleIndex: number | null;
  insertedPoints: number;
}

const samePt = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;

/** 连续同坐标段 (B 的红锚点重复对/头尾) → 每段的起止下标与该坐标 */
function boundaryRuns(pts: Vec2[]): { start: number; end: number; p: Vec2 }[] {
  const out: { start: number; end: number; p: Vec2 }[] = [];
  let i = 0;
  while (i < pts.length) {
    let j = i;
    while (j + 1 < pts.length && samePt(pts[j + 1], pts[i])) j++;
    out.push({ start: i, end: j, p: pts[i] });
    i = j + 1;
  }
  return out;
}

const origPoints = (o: HitObject): Vec2[] => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? []).map(p => ({ x: p.x, y: p.y }))];

/**
 * v700: 选中锚点 → 下一个锚点的直线距离 (无下一个锚点 → null，调用方回退手动半径)。
 * B 滑条的红锚点重复对/同坐标点视为同一个锚点 (跳过白点手柄找下一个红锚点)；
 * L/C/P 等取按路径顺序的下一个不同坐标控制点。
 */
export function shapeAnchorEdgeLength(o: HitObject, nodeIndex: number): number | null {
  if (o.type !== 'slider') return null;
  const orig = origPoints(o);
  if (!Number.isInteger(nodeIndex) || nodeIndex < 0 || nodeIndex >= orig.length) return null;
  let next: Vec2 | null = null;
  if ((o.curveType ?? 'L') === 'B') {
    const runs = boundaryRuns(orig);
    const here = runs.findIndex(r => nodeIndex >= r.start && nodeIndex <= r.end);
    const nextRun = here >= 0 ? here + 1 : runs.findIndex(r => r.start > nodeIndex);
    if (nextRun >= 0 && nextRun < runs.length) next = runs[nextRun].p;
  } else {
    let j = nodeIndex + 1;
    while (j < orig.length && samePt(orig[j], orig[nodeIndex])) j++;
    if (j < orig.length) next = orig[j];
  }
  if (!next) return null;
  const d = Math.hypot(next.x - orig[nodeIndex].x, next.y - orig[nodeIndex].y);
  return d > 1e-6 ? d : null;
}

/** 贝塞尔曲线段上离 q 最近的点 (粗采样 + 逐步二分); 返回段下标/参数 t/距离 */
function closestOnSegs(segs: BezierSeg[], q: Vec2): { seg: number; t: number; dist: number } {
  let best = { seg: 0, t: 0, dist: Infinity };
  for (let si = 0; si < segs.length; si++) {
    const seg = segs[si];
    let bt = 0, bd = Infinity;
    const N = 48;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = deCasteljau(seg, t);
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < bd) { bd = d; bt = t; }
    }
    // 在最佳采样点附近细化 (三段二分, 足够定位到子像素)
    let lo = Math.max(0, bt - 1 / N), hi = Math.min(1, bt + 1 / N);
    for (let k = 0; k < 24; k++) {
      const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
      const d1 = Math.hypot(deCasteljau(seg, m1).x - q.x, deCasteljau(seg, m1).y - q.y);
      const d2 = Math.hypot(deCasteljau(seg, m2).x - q.x, deCasteljau(seg, m2).y - q.y);
      if (d1 < d2) hi = m2; else lo = m1;
    }
    const t = (lo + hi) / 2, p = deCasteljau(seg, t);
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.dist) best = { seg: si, t, dist: d };
  }
  return best;
}

/** 把任意曲线的控制点准备成可插入的 B 点列 + 插入槽位 (选中点所在红锚点组的末尾下标) */
function prepareInsertion(o: HitObject, k: number): { points: Vec2[]; insertAfter: number } | { error: ShapeGenError } {
  const type = o.curveType ?? 'L';
  const orig = origPoints(o);
  if (!Number.isInteger(k) || k < 0 || k >= orig.length) return { error: 'invalid_node' };
  if (parseBSplineType(type) !== null) return { error: 'bspline' };
  if (type === 'B') {
    const runs = boundaryRuns(orig);
    const ri = runs.findIndex(r => k >= r.start && k <= r.end);
    if (ri < 0) return { error: 'invalid_node' };
    return { points: orig, insertAfter: runs[ri].end };
  }
  const segs = sliderToBezierSegments(o);
  if (!segs.length) return { error: 'no_path' };
  let pts = segmentsToPoints(segs);
  let runs = boundaryRuns(pts);

  if (type === 'P') {
    if (k === 0) return { points: pts, insertAfter: runs[0].end };
    if (k === orig.length - 1) return { points: pts, insertAfter: runs[runs.length - 1].end };
    // 中间白点 (通常正好在弧上): 先找已有边界; 不是分段边界就在弧上分割出新的贝塞尔边界
    const q = orig[k];
    const exact = runs.findIndex(r => samePt(r.p, q));
    if (exact >= 0) return { points: pts, insertAfter: runs[exact].end };
    const hit = closestOnSegs(segs, q);
    if (!(hit.dist < 3)) return { error: 'invalid_node' };
    const [left, right] = splitBezier(segs[hit.seg], hit.t);
    const nextSegs = [...segs.slice(0, hit.seg), left, right, ...segs.slice(hit.seg + 1)];
    pts = segmentsToPoints(nextSegs);
    runs = boundaryRuns(pts);
    const b = hit.seg + 1;
    if (b < 0 || b >= runs.length) return { error: 'invalid_node' };
    return { points: pts, insertAfter: runs[b].end };
  }

  if (type === 'L' || type === 'C') {
    const origRuns = boundaryRuns(orig);
    const ri = origRuns.findIndex(r => k >= r.start && k <= r.end);
    if (ri < 0) return { error: 'invalid_node' };
    if (runs.length === origRuns.length) return { points: pts, insertAfter: runs[ri].end };
    // 极少数退化分组不一致的兜底: 找同坐标最近边界, 找不到就按弧上最近点分割
    const q = orig[k];
    const exact = runs.findIndex(r => samePt(r.p, q));
    if (exact >= 0) return { points: pts, insertAfter: runs[exact].end };
    const hit = closestOnSegs(segs, q);
    if (!(hit.dist < 1.5)) return { error: 'invalid_node' };
    const [left, right] = splitBezier(segs[hit.seg], hit.t);
    const nextSegs = [...segs.slice(0, hit.seg), left, right, ...segs.slice(hit.seg + 1)];
    pts = segmentsToPoints(nextSegs);
    runs = boundaryRuns(pts);
    const b = hit.seg + 1;
    if (b < 0 || b >= runs.length) return { error: 'invalid_node' };
    return { points: pts, insertAfter: runs[b].end };
  }
  return { error: 'no_path' };
}

/** 走行方向角 (选中点处的切线近似, 屏幕坐标 y 向下): 前一个不同点 → P; 头部则 P → 后一个不同点 */
function headingAtNode(orig: Vec2[], k: number): number | null {
  const p = orig[k];
  let j = k - 1;
  while (j >= 0 && samePt(orig[j], p)) j--;
  if (j >= 0) return Math.atan2(p.y - orig[j].y, p.x - orig[j].x);
  j = k + 1;
  while (j < orig.length && samePt(orig[j], p)) j++;
  if (j < orig.length) return Math.atan2(orig[j].y - p.y, orig[j].x - p.x);
  return null;
}

/**
 * v690: 正圆弧环的贝塞尔近似 — 一条 6 次闭合贝塞尔 (7 控制点), 起点/终点同一点, 中点 (相对局部 -1,0)
 * 正好在圆的对面 (白点大小手柄)。控制点由单位圆对称配置 (b=1.7, v=1.4, u=-29/15) 优化得到:
 * 半径最大偏差 < 1% (60px → <0.6px), 4 段三次贝塞尔 (8 控制点) 则会让中间边界全变成红锚点。
 */
export function circleLoopPoints(start: Vec2, heading: number, radius: number, dir: ShapeDirection): Vec2[] {
  const a0 = heading - dir * Math.PI / 2;
  const cx = start.x - radius * Math.cos(a0), cy = start.y - radius * Math.sin(a0);
  const co = Math.cos(a0), si = Math.sin(a0);
  const locals: [number, number][] = [[1, 0], [1, 1.7], [-29 / 15, 1.4], [-1, 0], [-29 / 15, -1.4], [1, -1.7], [1, 0]];
  return locals.map(([x, y0], i) => {
    const y = dir === -1 ? -y0 : y0;
    if (i === 0 || i === locals.length - 1) return { x: start.x, y: start.y };
    return { x: cx + radius * (x * co - y * si), y: cy + radius * (x * si + y * co) };
  });
}

/** 正多边形 (或 n 角星) 的闭合折线 —— 控制点序列已按红锚点重复对编码 (可直接拼进 B 点列) */
export function polygonLoopPoints(start: Vec2, heading: number, p: Pick<ShapeGenParams, 'sides' | 'radius' | 'star' | 'starStep' | 'direction' | 'rotate'>): Vec2[] {
  const n = Math.max(3, Math.round(p.sides));
  const R = p.radius, turn = p.direction;
  const theta = heading + (p.rotate ?? 0) * Math.PI / 180 + turn * (Math.PI / 2 - Math.PI / n);
  const cx = start.x + R * Math.cos(theta), cy = start.y + R * Math.sin(theta);
  const step = p.star ? Math.max(1, Math.round(p.starStep)) + 1 : 1;
  const seq: Vec2[] = [{ x: start.x, y: start.y }];
  for (let k = 1; k < n; k++) {
    const ang = theta + Math.PI + turn * ((k * step) % n) * (2 * Math.PI / n);
    seq.push({ x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) });
  }
  seq.push({ x: start.x, y: start.y });
  const segs: BezierSeg[] = [];
  for (let i = 0; i < seq.length - 1; i++) segs.push([{ ...seq[i] }, { ...seq[i + 1] }]);
  return segmentsToPoints(segs);
}

/**
 * v690: 在选中滑条控制点后插入图形 (不修改入参; 返回新滑条对象, 一次 applyConversion 替换).
 * 前后所有原锚点/控制点都按顺序保留: 前缀 → 新图形环 → 原后缀。
 * 弧: 插入闭合整圆, 回到选中点后接回原路径; handleIndex 指向中间白点 (可拖大小).
 */
export function generateShapeAfterNode(o: HitObject, nodeIndex: number, params: ShapeGenParams, opts: ShapeGenOptions = {}): ShapeGenResult {
  const none = (error: ShapeGenError): ShapeGenResult => ({ object: null, error, handleIndex: null, insertedPoints: 0 });
  if (o.type !== 'slider') return none('invalid_node');
  if (!Number.isFinite(params.rotate) || params.rotate < SHAPE_GEN_LIMITS.rotate[0] || params.rotate > SHAPE_GEN_LIMITS.rotate[1]) return none('invalid_params');
  const Rmanual = Number(params.radius);
  if (!Number.isFinite(Rmanual) || Rmanual < SHAPE_GEN_LIMITS.radius[0] || Rmanual > SHAPE_GEN_LIMITS.radius[1]) return none('invalid_params');
  if (params.kind === 'polygon') {
    if (!Number.isFinite(params.sides) || params.sides < SHAPE_GEN_LIMITS.sides[0] || params.sides > SHAPE_GEN_LIMITS.sides[1]) return none('invalid_params');
    if (!Number.isFinite(params.starStep) || params.starStep < SHAPE_GEN_LIMITS.starStep[0] || params.starStep > SHAPE_GEN_LIMITS.starStep[1]) return none('invalid_params');
  } else if (params.kind !== 'arc') return none('invalid_shape');

  const prep = prepareInsertion(o, nodeIndex);
  if ('error' in prep) return none(prep.error);
  const orig = origPoints(o);
  const heading = headingAtNode(orig, nodeIndex);
  if (heading === null) return none('degenerate');
  // v700: 两点距离作尺寸 (仅显式启用; 旧调用/v690 tests 继续用手动 radius 保持行为兼容)
  const edge = opts.useAnchorEdge ? shapeAnchorEdgeLength(o, nodeIndex) : null;
  let R = Rmanual;
  if (edge !== null) {
    if (!Number.isFinite(edge) || edge < 0.5 || edge > 20000) return none('invalid_params');
    if (params.kind === 'arc') {
      R = edge / 2; // 用户确认: 两点距离 d = 整圆直径
    } else {
      const n = Math.max(3, Math.round(params.sides));
      const stepRaw = params.star ? Math.max(1, Math.round(params.starStep)) + 1 : 1;
      const step = stepRaw % n;
      if (step === 0) return none('invalid_shape');
      // 相邻生成顶点 (n k) 的弦长 = 2R sin(stepπ/n) = edge
      R = edge / (2 * Math.abs(Math.sin(step * Math.PI / n)));
    }
  }
  const { points, insertAfter } = prep;
  const start = points[insertAfter];
  const h = heading + params.rotate * Math.PI / 180;
  const loop = params.kind === 'arc' ? circleLoopPoints(start, h, R, params.direction)
    : polygonLoopPoints(start, heading, { ...params, radius: R }); // v700: R 可能是由两点距离反算的半径, 必须传给多边形构造
  if (loop.length < 3 || loop.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return none('invalid_shape');

  const suffix = points.slice(insertAfter + 1);
  const finalPts: Vec2[] = [
    ...points.slice(0, insertAfter + 1),
    ...loop, // loop[0] 与选中点同坐标 → 形成红锚点边界; loop 末尾回到同一坐标
    ...(suffix.length ? [{ x: start.x, y: start.y }] : []), // 重复的回归点作为原后缀分段起点
    ...suffix,
  ];
  const length = sliderGeometryLength('B', finalPts);
  if (!Number.isFinite(length) || length <= 0) return none('invalid_shape');
  const object: HitObject = {
    ...o, id: genId(), curveType: 'B', x: finalPts[0].x, y: finalPts[0].y,
    curvePoints: finalPts.slice(1), length,
  };
  return {
    object, error: null,
    handleIndex: params.kind === 'arc' ? insertAfter + 4 : null,
    insertedPoints: loop.length + (suffix.length ? 1 : 0),
  };
}
