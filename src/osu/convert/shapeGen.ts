// v690: 滑条控制点后插入图形 — 选中滑条上的一个点，在该点后面插入一段回到该点的
//   正圆弧（整圆环，贝塞尔近似 + 中间白点可拖调大小）或正多边形（可 n 角星）环。
//   用户确认 (soulten 2026-12-22 18:30 + 21:55): 保留原滑条前后的所有锚点，插入后继续原路径。
// v700: soulten 澄清尺寸来源 — 选中锚点到「下一个锚点」的距离 d：
//   - 正多边形/星形：d = 生成路径的一条边的长度 (外接半径按步长换算)
//   - 正圆弧 v701 更正: 不是额外插整圆环 — 把 A→B 这段直线替换为以 AB 为直径的半圆弧 (其他线段保持原样);
//   - 选中的是最后一个锚点 (没有下一个锚点)：退化为原行为，使用弹窗 Radius (px) 手动半径。
// 技术: 任一种原曲线先统一成贝塞尔段 (sliderToBezierSegments, 形状/锚点保留)，
//   在选中点的段边界处插入一个闭合的 Bezier 环，再由 segmentsToPoints 写回 B 控制点。
//   —— B 原样直接插 (红锚点重复对/白点均可)；P 的中间白点在弧上用 de Casteljau 分割出新边界。
// v719: 用户要求圆弧与正多边形都必须选中两个点才生效 (红锚点重复对算同一个锚点)，并把两个选中点
//   A→B 之间的既有滑条段替换成图形: 圆弧 = 以 AB 为直径的半圆弧; 正多边形 = 以 AB 为一边的正多边形,
//   路径从 A 沿其余 n-1 条边走回 B。新增 shapeAnchorGroupsForSelection + generateShapeBetweenAnchors；
//   旧的单点插入 generateShapeAfterNode 保留给既有测试/兼容调用, 弹窗不再使用。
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
  /** v704: 正多边形取两个选中锚点的直线距离作为一条边长 (A=插入点, B=尺寸参照点) */
  useAnchorPair?: [number, number];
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
export function shapeAnchorEdgeTarget(o: HitObject, nodeIndex: number): Vec2 | null {
  if (o.type !== 'slider') return null;
  const orig = origPoints(o);
  if (!Number.isInteger(nodeIndex) || nodeIndex < 0 || nodeIndex >= orig.length) return null;
  // 同坐标的红锚点重复对/重复点跳过；下一个不同坐标的点就是目标锚点 B
  let j = nodeIndex + 1;
  while (j < orig.length && samePt(orig[j], orig[nodeIndex])) j++;
  return j < orig.length ? { x: orig[j].x, y: orig[j].y } : null;
}

export function shapeAnchorEdgeLength(o: HitObject, nodeIndex: number): number | null {
  if (o.type !== 'slider') return null;
  const orig = origPoints(o);
  if (!Number.isInteger(nodeIndex) || nodeIndex < 0 || nodeIndex >= orig.length) return null;
  const next = shapeAnchorEdgeTarget(o, nodeIndex);
  if (!next) return null;
  const d = Math.hypot(next.x - orig[nodeIndex].x, next.y - orig[nodeIndex].y);
  return d > 1e-6 ? d : null;
}

/** v704: 两个选中锚点的直线距离 (正多边形边长); 任一点无效/重合返回 null */
export function shapeAnchorPairLength(o: HitObject, firstIndex: number, secondIndex: number): number | null {
  if (o.type !== 'slider') return null;
  const orig = origPoints(o);
  if (!Number.isInteger(firstIndex) || !Number.isInteger(secondIndex)
    || firstIndex < 0 || secondIndex < 0 || firstIndex >= orig.length || secondIndex >= orig.length
    || firstIndex === secondIndex) return null;
  const a = orig[firstIndex], b = orig[secondIndex];
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  return d > 1e-6 ? d : null;
}

/** v719: 选中下标归一成「锚点组」— 同坐标的控制点 (B 的红锚点重复对/头尾重复/多对重合) 算一个锚点。
 *  只保留至少含一个选中下标的组; 组内按路径下标升序, 返回按首个下标升序 (即 A 在前、B 在后)。 */
export interface ShapeAnchorGroup {
  point: Vec2;
  indices: number[];
}
export function shapeAnchorGroupsForSelection(o: HitObject, selectedIndices: Iterable<number>): ShapeAnchorGroup[] {
  if (o.type !== 'slider') return [];
  const orig = origPoints(o);
  const sel = new Set<number>();
  for (const i of selectedIndices) {
    if (Number.isInteger(i) && i >= 0 && i < orig.length) sel.add(i);
  }
  if (!sel.size) return [];
  const out: ShapeAnchorGroup[] = [];
  for (let i = 0; i < orig.length; i++) {
    if (!sel.has(i)) continue;
    if (out.some(g => samePt(g.point, orig[i]))) continue;
    const indices: number[] = [];
    for (let j = 0; j < orig.length; j++) if (samePt(orig[j], orig[i])) indices.push(j);
    out.push({ point: { x: orig[i].x, y: orig[i].y }, indices });
  }
  out.sort((a, b) => a.indices[0] - b.indices[0]);
  return out;
}

/**
 * v701: A→B 半圆弧 (AB 为直径) 的 B 曲线控制点 — 两段 90° 三次贝塞尔 (κ=4/3·tan π/8),
 * 比单段 180° 三次近似误差小得多; 返回 [A, 手柄..., M, M, 手柄..., B] (含起点)。
 * direction=+1 从 A 绕圆心顺时针到 B (向右行进时在上侧), -1 反向 (下侧)。
 */
export function semicircleArcPoints(a: Vec2, b: Vec2, direction: ShapeDirection): Vec2[] {
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const R = Math.hypot(b.x - a.x, b.y - a.y) / 2;
  if (!(R > 1e-9)) return [];
  const dir: 1 | -1 = direction === -1 ? -1 : 1;
  const th0 = Math.atan2(a.y - cy, a.x - cx);
  const thm = th0 + dir * Math.PI / 2;
  const th1 = th0 + dir * Math.PI;
  const k = (4 / 3) * Math.tan(Math.PI / 8);
  const pt = (th: number): Vec2 => ({ x: cx + R * Math.cos(th), y: cy + R * Math.sin(th) });
  const tan = (th: number): Vec2 => ({ x: -Math.sin(th) * R * k * dir, y: Math.cos(th) * R * k * dir });
  const p0 = pt(th0), m = pt(thm), p3 = pt(th1);
  const t0 = tan(th0), tm = tan(thm), t1 = tan(th1);
  const seg1: Vec2[] = [p0, { x: p0.x + t0.x, y: p0.y + t0.y }, { x: m.x - tm.x, y: m.y - tm.y }, m];
  const seg2: Vec2[] = [m, { x: m.x + tm.x, y: m.y + tm.y }, { x: p3.x - t1.x, y: p3.y - t1.y }, p3];
  const pts = segmentsToPoints([seg1, seg2]);
  pts[pts.length - 1] = { x: b.x, y: b.y };
  return pts;
}

/** v723: 默认半圆弧顶点 M (AB 为直径, 位于 direction 决定的一侧) */
export function semicircleMidPoint(a: Vec2, b: Vec2, direction: ShapeDirection): Vec2 {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (!(len > 1e-9)) return { x: a.x, y: a.y };
  const nx = dy / len, ny = -dx / len; // A→B 左侧法线 (屏幕 y 向下时 A→B 向右 → 向上)
  const dir: 1 | -1 = direction === -1 ? -1 : 1;
  return { x: (a.x + b.x) / 2 + dir * (len / 2) * nx, y: (a.y + b.y) / 2 + dir * (len / 2) * ny };
}

/**
 * v723: 过 A、M、B 三点的正圆弧 -> B 控制点列 (首 A, 末 B, M 在中间为红锚点重复对).
 *   - 默认 M 为半圆弧顶点时, 与 semicircleArcPoints 的 2 段三次贝塞尔完全一致;
 *   - 拖动 M 可改变圆弧大小/弧度 (不再强制 AB 为直径);
 *   - 单段圆心角超过 90° 时拆成多段三次贝塞尔 (内部转折点也是红锚点), 保证圆弧形状精度;
 *   - A、M、B 共线时退化为 A→M→B 两段直线 (M 仍为红锚点)。
 */
export function threePointArcPoints(a: Vec2, middle: Vec2, b: Vec2): Vec2[] {
  const d = 2 * (a.x * (middle.y - b.y) + middle.x * (b.y - a.y) + b.x * (a.y - middle.y));
  if (Math.abs(d) < 1e-9) {
    const segs: BezierSeg[] = [];
    if (!samePt(a, middle)) segs.push([{ ...a }, { ...middle }]);
    if (!samePt(middle, b)) segs.push([{ ...middle }, { ...b }]);
    return segs.length ? segmentsToPoints(segs) : [];
  }
  const a2 = a.x * a.x + a.y * a.y, m2 = middle.x * middle.x + middle.y * middle.y, b2 = b.x * b.x + b.y * b.y;
  const cx = (a2 * (middle.y - b.y) + m2 * (b.y - a.y) + b2 * (a.y - middle.y)) / d;
  const cy = (a2 * (b.x - middle.x) + m2 * (a.x - b.x) + b2 * (middle.x - a.x)) / d;
  const R = Math.hypot(a.x - cx, a.y - cy);
  if (!(R > 1e-9)) return [];
  const angA = Math.atan2(a.y - cy, a.x - cx);
  const angM = Math.atan2(middle.y - cy, middle.x - cx);
  const angB = Math.atan2(b.y - cy, b.x - cx);
  const TAU = Math.PI * 2;
  const mod = (x: number) => ((x % TAU) + TAU) % TAU;
  const ccwAB = mod(angB - angA);
  const ccwAM = mod(angM - angA);
  // 按 y 向下坐标系的角度方向: 取经过 M 的那段弧 (从 A 到 B)
  const onCcw = ccwAM <= ccwAB + 1e-9;
  const totalSweep = onCcw ? ccwAB : -(TAU - ccwAB);
  const firstSweep = onCcw ? ccwAM : -(TAU - ccwAM);
  const makeSegs = (start: number, sweep: number): BezierSeg[] => {
    if (!(Math.abs(sweep) > 1e-9)) return [];
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const step = sweep / n;
    const k = (4 / 3) * Math.tan(step / 4) * R; // 带符号手柄长度
    const out: BezierSeg[] = [];
    for (let i = 0; i < n; i++) {
      const a0 = start + step * i, a1 = a0 + step;
      const p0 = { x: cx + R * Math.cos(a0), y: cy + R * Math.sin(a0) };
      const p3 = { x: cx + R * Math.cos(a1), y: cy + R * Math.sin(a1) };
      const t0 = { x: -Math.sin(a0), y: Math.cos(a0) };
      const t1 = { x: -Math.sin(a1), y: Math.cos(a1) };
      out.push([
        p0,
        { x: p0.x + k * t0.x, y: p0.y + k * t0.y },
        { x: p3.x - k * t1.x, y: p3.y - k * t1.y },
        p3,
      ]);
    }
    return out;
  };
  const seg1 = makeSegs(angA, firstSweep);
  const seg2 = makeSegs(angA + firstSweep, totalSweep - firstSweep);
  if (!seg1.length || !seg2.length) {
    // M 与 A/B 重合到几乎同一点: 退化为 A→M→B 直线, 仍保留 M 红锚点
    const segs: BezierSeg[] = [];
    if (!samePt(a, middle)) segs.push([{ ...a }, { ...middle }]);
    if (!samePt(middle, b)) segs.push([{ ...middle }, { ...b }]);
    return segs.length ? segmentsToPoints(segs) : [];
  }
  const pts = segmentsToPoints([...seg1, ...seg2]);
  // 三次段每段 4 个控制点; 第一半的最后一个是 M, 第二半的第一个是 M 的重复对
  const mLast = seg1.length * 4 - 1;
  pts[0] = { x: a.x, y: a.y };
  if (pts[mLast] && pts[mLast + 1]) {
    pts[mLast] = { x: middle.x, y: middle.y };
    pts[mLast + 1] = { x: middle.x, y: middle.y };
  }
  pts[pts.length - 1] = { x: b.x, y: b.y };
  return pts;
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
 * v719: 以 A→B 为一条边的正多边形 (或 n 角星) 的另一路径 — 从 A 出发沿其余 n-1 条边依次经过
 * 各顶点后回到 B; 加上被替换掉的 AB 边正好是完整的闭合正多边形。direction 决定图形鼓向 AB 哪一侧
 * (与圆弧同约定: 屏幕坐标 y 向下, A→B 向右时 direction=+1 鼓向上侧)。
 * 返回 B 曲线控制点 (直线边; 内部顶点为红锚点重复对), 首点 A、末点 B。 */
export function regularPolygonSpanPoints(a: Vec2, b: Vec2, p: Pick<ShapeGenParams, 'sides' | 'direction' | 'star' | 'starStep'>): Vec2[] {
  const n = Math.max(3, Math.round(p.sides));
  const stepRaw = p.star ? Math.max(1, Math.round(p.starStep)) + 1 : 1;
  const step = stepRaw % n;
  if (step === 0) return [];
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-9)) return [];
  const dir: 1 | -1 = p.direction === -1 ? -1 : 1;
  const phi = 2 * Math.PI * step / n;
  const R = d / (2 * Math.sin(phi / 2));
  const h = Math.sqrt(Math.max(0, R * R - d * d / 4));
  const ux = dx / d, uy = dy / d;
  const nx = uy, ny = -ux; // A→B 的左侧法线 (屏幕 y 向下时 A→B 向右 → 向上)
  const cx = (a.x + b.x) / 2 + dir * h * nx;
  const cy = (a.y + b.y) / 2 + dir * h * ny;
  let vx = a.x - cx, vy = a.y - cy;
  const cos = Math.cos(dir * phi), sin = Math.sin(dir * phi);
  const seq: Vec2[] = [{ x: a.x, y: a.y }];
  for (let k = 1; k < n - 1; k++) {
    const nvx = vx * cos - vy * sin, nvy = vx * sin + vy * cos;
    vx = nvx; vy = nvy;
    seq.push({ x: cx + vx, y: cy + vy });
  }
  seq.push({ x: b.x, y: b.y }); // 旋转 n-1 步后应到达 B; 用精确 B 保证端点固定
  const segs: BezierSeg[] = [];
  for (let i = 0; i + 1 < seq.length; i++) segs.push([{ ...seq[i] }, { ...seq[i + 1] }]);
  return segmentsToPoints(segs);
}

/**
 * v719: 两选中锚点 A/B (同坐标重复对归为一个锚点; 下标先后无关, 按路径顺序取 A 在前、B 在后)
 * 把 A→B 之间的既有滑条段替换成图形:
 *   arc     — 以 AB 为直径的半圆弧 (两段三次贝塞尔);
 *   polygon — 以 AB 为一边的正多边形 (或 n 角星), 路径走其余 n-1 条边从 A 回到 B。
 * 其他原有前缀/后缀锚点保持原样; 结果统一写成 B 曲线。
 * 选中点无效/重合/不是恰好两个锚点 → invalid_node; 两点不在同一路径段上 → invalid_shape。 */
export interface ShapeGenTwoAnchorOptions {
  /** v723: 圆弧中间控制点 M (绝对 osu 坐标); 缺省时使用以 AB 为直径的半圆弧 (兼容旧调用) */
  arcMid?: Vec2;
}

export function generateShapeBetweenAnchors(o: HitObject, firstIndex: number, secondIndex: number, params: ShapeGenParams, opts: ShapeGenTwoAnchorOptions = {}): ShapeGenResult {
  const none = (error: ShapeGenError): ShapeGenResult => ({ object: null, error, handleIndex: null, insertedPoints: 0 });
  if (o.type !== 'slider') return none('invalid_node');
  if (params.kind !== 'arc' && params.kind !== 'polygon') return none('invalid_shape');
  if (params.kind === 'polygon') {
    if (!Number.isFinite(params.sides) || params.sides < SHAPE_GEN_LIMITS.sides[0] || params.sides > SHAPE_GEN_LIMITS.sides[1]) return none('invalid_params');
    if (!Number.isFinite(params.starStep) || params.starStep < SHAPE_GEN_LIMITS.starStep[0] || params.starStep > SHAPE_GEN_LIMITS.starStep[1]) return none('invalid_params');
  }
  const groups = shapeAnchorGroupsForSelection(o, [firstIndex, secondIndex]);
  if (groups.length !== 2) return none('invalid_node');
  const [ga, gb] = groups;
  if (shapeAnchorPairLength(o, ga.indices[0], gb.indices[0]) === null) return none('invalid_node');
  const a = ga.point, b = gb.point;
  const prep = prepareInsertion(o, ga.indices[0]);
  if ('error' in prep) return none(prep.error);
  const { points, insertAfter } = prep;
  let endIdx = -1;
  for (let i = insertAfter + 1; i < points.length; i++) if (samePt(points[i], b)) { endIdx = i; break; }
  if (endIdx < 0) return none('invalid_shape');
  let span = params.kind === 'arc'
    ? semicircleArcPoints(a, b, params.direction)
    : regularPolygonSpanPoints(a, b, params);
  if (params.kind === 'arc' && opts.arcMid) {
    if (!Number.isFinite(opts.arcMid.x) || !Number.isFinite(opts.arcMid.y)) return none('invalid_params');
    span = threePointArcPoints(a, opts.arcMid, b);
  }
  if (span.length < 3 || span.some(pnt => !Number.isFinite(pnt.x) || !Number.isFinite(pnt.y))) return none('invalid_shape');
  const finalPts: Vec2[] = [...points.slice(0, insertAfter + 1), ...span.slice(1), ...points.slice(endIdx + 1)];
  const length = sliderGeometryLength('B', finalPts);
  if (!Number.isFinite(length) || length <= 0) return none('invalid_shape');
  const object: HitObject = {
    ...o, id: genId(), curveType: 'B', x: finalPts[0].x, y: finalPts[0].y,
    curvePoints: finalPts.slice(1), length,
  };
  return { object, error: null, handleIndex: null, insertedPoints: finalPts.length - points.length };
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
  // v704: 正多边形两锚点模式 — 尺寸取两选中锚点的直线距离; 无效选择直接失败, 不回退手动半径
  const pairEdge = opts.useAnchorPair ? shapeAnchorPairLength(o, opts.useAnchorPair[0], opts.useAnchorPair[1]) : undefined;
  if (opts.useAnchorPair && pairEdge === null) return none('invalid_node');
  const edgeForSize = pairEdge !== undefined ? pairEdge : edge;
  let R = Rmanual;
  if (edgeForSize !== null && edgeForSize !== undefined) {
    if (!Number.isFinite(edgeForSize) || edgeForSize < 0.5 || edgeForSize > 20000) return none('invalid_params');
    if (params.kind === 'arc') {
      R = edgeForSize / 2; // 半圆弧半径 = AB/2 (AB 为直径)
    } else {
      const n = Math.max(3, Math.round(params.sides));
      const stepRaw = params.star ? Math.max(1, Math.round(params.starStep)) + 1 : 1;
      const step = stepRaw % n;
      if (step === 0) return none('invalid_shape');
      // 相邻生成顶点 (n k) 的弦长 = 2R sin(stepπ/n) = edge
      R = edgeForSize / (2 * Math.abs(Math.sin(step * Math.PI / n)));
    }
  }
  const { points, insertAfter } = prep;
  const start = points[insertAfter];
  // v701: 有下一个锚点时「圆弧」= 只替换 A→B 这一直线段为以 AB 为直径的半圆弧, 其余原线段保持原样
  if (edge !== null && params.kind === 'arc') {
    const target = shapeAnchorEdgeTarget(o, nodeIndex);
    if (!target) return none('invalid_shape');
    let endIdx = -1;
    for (let i = insertAfter + 1; i < points.length; i++) if (samePt(points[i], target)) { endIdx = i; break; }
    if (endIdx < 0) return none('invalid_shape');
    const arc = semicircleArcPoints(start, target, params.direction);
    if (arc.length < 3 || arc.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return none('invalid_shape');
    const finalPts: Vec2[] = [...points.slice(0, insertAfter + 1), ...arc.slice(1), ...points.slice(endIdx + 1)];
    const length = sliderGeometryLength('B', finalPts);
    if (!Number.isFinite(length) || length <= 0) return none('invalid_shape');
    const object: HitObject = {
      ...o, id: genId(), curveType: 'B', x: finalPts[0].x, y: finalPts[0].y,
      curvePoints: finalPts.slice(1), length,
    };
    return { object, error: null, handleIndex: null, insertedPoints: finalPts.length - points.length };
  }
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
