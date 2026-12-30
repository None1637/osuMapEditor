// v723: 插入后的三点圆弧保持圆弧形状 — 拖动圆弧中间红锚点 M 时,
//   用 A、新的 M、B 重新生成 A→B 这段三点圆弧 (拖动 M 调整圆弧大小/弧度, AB 不再强制为直径).
//   只对「当前路径确实等于 threePointArcPoints(A, M, B) 生成结果」的滑条生效, 其他红锚点仍走普通拖拽.
import type { HitObject, Vec2 } from '../parser';
import { sliderGeometryLength } from '../sliderPath';
import { threePointArcPoints } from './shapeGen';

export interface ArcDragContext {
  /** 被拖动的中间红锚点 M 在路径点 (含头部) 中的全部下标 (红锚点重复对) */
  mIndices: number[];
  /** A 之前 (含 A 重复组的最后一点) 的完整前缀 */
  prefix: Vec2[];
  /** B 之后 (含 B 重复组的全部点) 的完整后缀 */
  suffix: Vec2[];
  /** 拖动开始时该圆弧段对应的 A / B 坐标 (保持不动) */
  a: Vec2;
  b: Vec2;
}

interface Run { start: number; end: number; p: Vec2 }
const samePt = (a: Vec2, b: Vec2, eps = 1e-6) => Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
const pointsOf = (o: HitObject): Vec2[] => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? []).map(p => ({ x: p.x, y: p.y }))];

function runsOf(pts: Vec2[]): Run[] {
  const out: Run[] = [];
  let i = 0;
  while (i < pts.length) {
    let j = i;
    while (j + 1 < pts.length && samePt(pts[j + 1], pts[i], 1e-9)) j++;
    out.push({ start: i, end: j, p: { x: pts[i].x, y: pts[i].y } });
    i = j + 1;
  }
  return out;
}

/**
 * idx (路径点下标) 若是某段「三点圆弧生成结果」的中间红锚点 M, 返回该圆弧的 A→B 段上下文.
 * 判定: 结果为 B 曲线; M 所在组为重复对 (红锚点); 存在左右锚点组 A、B 使 A→B 之间的全部
 * 控制点与 threePointArcPoints(A, M, B) 的生成结果一致 (优先取最宽的 A→B 段 = 整段圆弧).
 */
export function findArcDragContext(o: HitObject, idx: number): ArcDragContext | null {
  if (o.type !== 'slider' || o.curveType !== 'B') return null;
  const pts = pointsOf(o);
  const runs = runsOf(pts);
  const ri = runs.findIndex(r => idx >= r.start && idx <= r.end);
  if (ri <= 0 || ri >= runs.length - 1) return null;
  const mRun = runs[ri]!;
  if (mRun.end === mRun.start) return null; // M 必须是红锚点重复对
  const m = mRun.p;
  let best: ArcDragContext | null = null;
  let bestSpan = 0;
  for (let li = ri - 1; li >= 0; li--) {
    const l = runs[li]!;
    for (let bi = ri + 1; bi < runs.length; bi++) {
      const r = runs[bi]!;
      const start = l.end, end = r.start; // 生成段: A 组最后一点 .. B 组第一点
      const actual = pts.slice(start, end + 1);
      const gen = threePointArcPoints(l.p, m, r.p);
      if (gen.length !== actual.length || gen.length < 3) continue;
      if (!gen.every((p, i) => p.x === actual[i]!.x && p.y === actual[i]!.y)) continue;
      if (gen.length > bestSpan) {
        bestSpan = gen.length;
        best = {
          mIndices: Array.from({ length: mRun.end - mRun.start + 1 }, (_, k) => mRun.start + k),
          prefix: pts.slice(0, start + 1).map(p => ({ x: p.x, y: p.y })),
          suffix: pts.slice(end).map(p => ({ x: p.x, y: p.y })),
          a: { x: l.p.x, y: l.p.y },
          b: { x: r.p.x, y: r.p.y },
        };
      }
    }
  }
  return best;
}

/** 用拖动中的 M 新位置重建 A→B 圆弧; 返回是否改写成功 (退化/无效参数时不改). */
export function refitArcSpan(o: HitObject, ctx: ArcDragContext, m: Vec2): boolean {
  if (o.type !== 'slider' || o.curveType !== 'B') return false;
  if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return false;
  const span = threePointArcPoints(ctx.a, m, ctx.b);
  if (span.length < 3 || !span.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) return false;
  const finalPts: Vec2[] = [...ctx.prefix, ...span.slice(1), ...ctx.suffix.slice(1)];
  const length = sliderGeometryLength('B', finalPts);
  if (!Number.isFinite(length) || length <= 0) return false;
  o.curveType = 'B';
  o.x = finalPts[0]!.x; o.y = finalPts[0]!.y;
  o.curvePoints = finalPts.slice(1);
  o.length = length;
  return true;
}

/** 节点选区 (含红点配对后) 是否恰好只含该圆弧的 M 红锚点组 — 只有这时整组拖拽才按圆弧重构. */
export function isArcMidSelection(ctx: ArcDragContext, selectedWithPartners: Iterable<number>): boolean {
  const s = new Set(selectedWithPartners);
  if (s.size !== ctx.mIndices.length) return false;
  return ctx.mIndices.every(i => s.has(i));
}
