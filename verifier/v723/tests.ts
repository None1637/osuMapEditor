// v723 纯函数: 圆弧改为经 A/M/B 的三点圆弧; 默认 M 仍为半圆顶点; 拖动 M 可改变圆弧大小, AB 不再强制为直径
import {
  DEFAULT_SHAPE_GEN_PARAMS, generateShapeBetweenAnchors, semicircleArcPoints, semicircleMidPoint, threePointArcPoints,
  type ShapeGenParams,
} from '../../src/osu/convert/shapeGen';
import { SliderPath, sliderGeometryLength } from '../../src/osu/sliderPath';
import type { HitObject, Vec2 } from '../../src/osu/parser';
import { findArcDragContext, refitArcSpan, isArcMidSelection } from '../../src/osu/convert/arcEdit';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const P = (patch: Partial<ShapeGenParams> = {}): ShapeGenParams => ({ ...DEFAULT_SHAPE_GEN_PARAMS, ...patch });
const same = (a: Vec2, b: Vec2, eps = 1e-7) => Math.hypot(a.x - b.x, a.y - b.y) <= eps;
const ptsOf = (o: HitObject): Vec2[] => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? []).map(p => ({ x: p.x, y: p.y }))];
const mk = (id: number, pts: Vec2[]): HitObject => ({
  id, type: 'slider', x: pts[0].x, y: pts[0].y, time: 1000, curveType: 'L', curvePoints: pts.slice(1).map(p => ({ ...p })),
  slides: 1, length: sliderGeometryLength('L', pts), newCombo: false, comboSkip: 0, hitSound: 0,
});
function circleThrough(a: Vec2, m: Vec2, b: Vec2): { cx: number; cy: number; r: number } {
  const d = 2 * (a.x * (m.y - b.y) + m.x * (b.y - a.y) + b.x * (a.y - m.y));
  const a2 = a.x * a.x + a.y * a.y, m2 = m.x * m.x + m.y * m.y, b2 = b.x * b.x + b.y * b.y;
  const cx = (a2 * (m.y - b.y) + m2 * (b.y - a.y) + b2 * (a.y - m.y)) / d;
  const cy = (a2 * (b.x - m.x) + m2 * (a.x - b.x) + b2 * (m.x - a.x)) / d;
  return { cx, cy, r: Math.hypot(a.x - cx, a.y - cy) };
}
function maxRadialError(pts: Vec2[], c: { cx: number; cy: number; r: number }): number {
  let max = 0;
  for (const p of SliderPath.computeRawPath('B', pts)) max = Math.max(max, Math.abs(Math.hypot(p.x - c.cx, p.y - c.cy) - c.r));
  return max;
}
const redPairs = (pts: Vec2[]): number[][] => {
  const out: number[][] = [];
  for (let i = 1; i < pts.length; i++) {
    if (same(pts[i], pts[i - 1])) {
      const start = i - 1; let j = i;
      while (j + 1 < pts.length && same(pts[j + 1], pts[i])) j++;
      out.push(Array.from({ length: j - start + 1 }, (_, k) => start + k));
      i = j + 1;
    }
  }
  return out;
};

// 1) 默认 M = 半圆弧顶点: 三点圆弧与旧 semicircleArcPoints 一致
{
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 };
  for (const dir of [1, -1] as const) {
    const m = semicircleMidPoint(a, b, dir);
    const oldPts = semicircleArcPoints(a, b, dir);
    const newPts = threePointArcPoints(a, m, b);
    assert(newPts.length === oldPts.length && newPts.every((p, i) => same(p, oldPts[i], 1e-9)),
      `dir=${dir}: 默认半圆弧与旧 2 段三次贝塞尔一致 (${newPts.length} 个控制点)`);
    assert(m.x === 50 && near(m.y, dir === 1 ? -50 : 50, 1e-9), `dir=${dir}: 默认 M 为半圆顶点 (${m.x},${m.y})`);
    assert(redPairs(newPts).some(g => g.length === 2 && same(newPts[g[0]], m)), `dir=${dir}: M 是红锚点重复对`);
  }
}

// 2) M 向 AB 靠近: 圆弧变浅, 不再是 AB 直径; 仍精确过 A/M/B 的圆
{
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 }, m = { x: 50, y: -20 };
  const pts = threePointArcPoints(a, m, b);
  assert(pts.length === 8 && same(pts[0], a) && same(pts[pts.length - 1], b), '浅弧: 2 段三次贝塞尔, 首 A 末 B');
  assert(redPairs(pts).some(g => g.length === 2 && same(pts[g[0]], m)), '浅弧: M=(50,-20) 为红锚点重复对');
  const circle = circleThrough(a, m, b);
  const err = maxRadialError(pts, circle);
  assert(err < 0.2, `浅弧: 采样点在同一圆周上 (最大径向误差 ${err.toFixed(4)}px)`);
  const maxBulge = pts.reduce((s, p) => Math.min(s, p.y), 0);
  assert(near(maxBulge, -20, 0.15), `浅弧: 弧顶在 M 的 y=-20, 不是半圆的 -50 (实际 ${maxBulge.toFixed(3)})`);
  assert(sliderGeometryLength('B', pts) < Math.PI * 50 - 20, `浅弧长度明显小于半圆 πR (${sliderGeometryLength('B', pts).toFixed(2)} < ${(Math.PI * 50).toFixed(2)})`);
}

// 3) M 向外拉远: 超过半圆弧 (大弧) 时自动拆多段, 仍过 M
{
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 }, m = { x: 50, y: -80 };
  const pts = threePointArcPoints(a, m, b);
  assert(pts.length > 8, `大弧 (>180°): 自动增加三次段保证精度 (${pts.length} 个控制点)`);
  assert(redPairs(pts).some(g => g.length === 2 && same(pts[g[0]], m)), '大弧: M 仍为红锚点重复对');
  const circle = circleThrough(a, m, b);
  const err = maxRadialError(pts, circle);
  assert(err < 0.25, `大弧: 采样点仍在同一圆周上 (最大径向误差 ${err.toFixed(4)}px)`);
  assert(sliderGeometryLength('B', pts) > Math.PI * circle.r * 0.9, `大弧长度随 M 拉远增大 (${sliderGeometryLength('B', pts).toFixed(2)}px)`);
}

// 4) M 落在 AB 上 (共线): 退化为 A→M→B 直线, M 仍是红锚点
{
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 }, m = { x: 50, y: 0 };
  const pts = threePointArcPoints(a, m, b);
  assert(pts.length === 4 && same(pts[0], a) && same(pts[1], m) && same(pts[2], m) && same(pts[3], b),
    '共线: A→M→B 两段直线 + M 重复对');
  assert(near(sliderGeometryLength('B', pts), 100, 0.05), `共线: 长度 = AB = 100 (实际 ${sliderGeometryLength('B', pts).toFixed(2)})`);
}

// 5) generateShapeBetweenAnchors 使用 M (不再强制 AB 为直径), 旧调用仍默认半圆
{
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 }, c = { x: 200, y: 0 };
  const o = mk(723001, [a, b, c]);
  const defaultArc = generateShapeBetweenAnchors(o, 0, 1, P({ kind: 'arc', direction: 1 }));
  const shaped = generateShapeBetweenAnchors(o, 0, 1, P({ kind: 'arc', direction: 1 }), { arcMid: { x: 50, y: -20 } });
  assert(!!defaultArc.object && near(defaultArc.object.length ?? 0, Math.PI * 50 + 100, 0.1),
    `未传 arcMid 时仍是 AB 为直径半圆弧 (总长 ${defaultArc.object?.length?.toFixed(2)})`);
  assert(!!shaped.object && shaped.error === null, `传 arcMid 可生成三点圆弧 (${shaped.error})`);
  const fin = ptsOf(shaped.object!);
  assert(fin.some(p => same(p, { x: 50, y: -20 }, 1e-6)) && fin.some(p => same(p, { x: 200, y: 0 })), '结果经过用户指定的 M 并保留后缀 C');
  assert((shaped.object!.length ?? 0) < (defaultArc.object!.length ?? 0) - 20,
    `拖动 M 改变圆弧大小: 浅弧总长 ${shaped.object!.length?.toFixed(2)} < 默认半圆 ${defaultArc.object!.length?.toFixed(2)}`);
  const tooFar = ptsOf(shaped.object!).reduce((s, p) => Math.min(s, p.y), 0);
  assert(near(tooFar, -20, 0.15), '结果弧顶在 M 的 y=-20');
}

// 6) 两端红锚点仍作为红锚点组接受; M 不改变 A/B 选择语义
{
  const bPts = [
    { x: 60, y: 120 }, { x: 70, y: 120 }, { x: 80, y: 120 }, { x: 100, y: 120 },
    { x: 100, y: 120 }, { x: 130, y: 120 }, { x: 170, y: 160 }, { x: 200, y: 160 },
    { x: 200, y: 160 }, { x: 250, y: 200 }, { x: 280, y: 200 }, { x: 300, y: 160 },
    { x: 300, y: 160 }, { x: 320, y: 120 }, { x: 340, y: 120 }, { x: 350, y: 100 },
  ];
  const o: HitObject = { id: 723002, type: 'slider', x: bPts[0].x, y: bPts[0].y, time: 1000, curveType: 'B', curvePoints: bPts.slice(1), slides: 1, length: 700, newCombo: false, comboSkip: 0, hitSound: 0 };
  const m = { x: 150, y: 80 }; // 比默认半圆顶点更靠内
  const r = generateShapeBetweenAnchors(o, 3, 7, P({ kind: 'arc', direction: 1 }), { arcMid: m });
  assert(!!r.object && r.error === null, `B 红锚点组 + 自定义 M 可生成 (${r.error})`);
  const fin = ptsOf(r.object!);
  assert(redPairs(fin).some(g => g.length === 2 && same(fin[g[0]], m, 1e-6)), 'B 结果中 M 仍是红锚点重复对');
  assert(fin.slice(0, 5).every((p, i) => same(p, bPts[i])) && same(fin[fin.length - 1], bPts[15]), 'A 前缀与 B 后缀原样保留');
}

// 7) 应用后: 找到 A→B 圆弧段的中间红锚点 M, 拖动 M 时按三点圆弧重构该段 (前后缀与 A/B 不动)
{
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 }, c = { x: 200, y: 0 };
  const base = mk(723010, [a, b, c]);
  const r = generateShapeBetweenAnchors(base, 0, 1, P({ kind: 'arc', direction: 1 }), { arcMid: { x: 50, y: -20 } });
  assert(!!r.object && r.error === null, '生成基准浅弧对象');
  const obj = r.object!;
  const midIdx = ptsOf(obj).map((p, i) => (same(p, { x: 50, y: -20 }, 1e-6) ? i : -1)).filter(i => i >= 0);
  assert(midIdx.length === 2, `M=(50,-20) 是红锚点重复对 (下标 ${midIdx.join(',')})`);
  const ctx = findArcDragContext(obj, midIdx[0]!);
  assert(!!ctx && same(ctx.a, a) && same(ctx.b, b), 'findArcDragContext: 识别 A=(0,0) / B=(100,0) 的生成圆弧段');
  assert(!!ctx && ctx.prefix.length === 1 && ctx.suffix.length === 3 && same(ctx.suffix[0]!, b) && same(ctx.suffix[2]!, c),
    'findArcDragContext: 前缀只含 A, 后缀含 B 的红锚点重复与原子后缀 C');
  assert(!!ctx && isArcMidSelection(ctx, midIdx) && !isArcMidSelection(ctx, [midIdx[0]!, 0]) && !isArcMidSelection(ctx, [midIdx[0]!]),
    'isArcMidSelection: 只有完整 M 重复对 (含配对) 才按圆弧整体拖拽');
  assert(findArcDragContext(obj, 0) === null && findArcDragContext(obj, 1) === null && findArcDragContext(obj, midIdx[0]! + 2) === null,
    '普通控制点/白点不会被识别成圆弧中间红锚点');
  const beforeLen = obj.length ?? 0;
  const ok1 = refitArcSpan(obj, ctx!, { x: 50, y: -10 });
  const after1 = ptsOf(obj);
  const len1 = obj.length ?? 0;
  assert(ok1 && same(after1[0]!, a) && same(after1[after1.length - 1]!, c), '拖动 M → (50,-10): A 与后缀 C 不动');
  assert(after1.some(p => same(p, { x: 50, y: -10 }, 1e-6)) && after1.some(p => same(p, b, 1e-6)), '新路径经过 M=(50,-10) 与 B');
  assert((obj.length ?? 0) < beforeLen - 5, `M 靠近 AB 后圆弧变短 (${beforeLen.toFixed(2)} → ${obj.length?.toFixed(2)})`);
  {
    const circle = circleThrough(a, { x: 50, y: -10 }, b);
    const err = maxRadialError(after1.slice(0, after1.length - 2), circle); // 去掉后缀 (B 重复对 + C) 后的圆弧段
    assert(err < 0.2, `重构后的圆弧采样点都在新圆上 (最大径向误差 ${err.toFixed(4)}px)`);
    assert(maxRadialError(after1, circle) > 0.5, '后缀 C 没有被强行拉到新圆上');
  }
  // 再次拖到更远处 (>180° 大弧): 自动多段; 再拖回浅弧; 前后缀与 A/B 始终不变
  const ctx2 = findArcDragContext(obj, ptsOf(obj).findIndex(p => same(p, { x: 50, y: -10 }, 1e-6)));
  assert(!!ctx2 && same(ctx2.a, a) && same(ctx2.b, b), '再次拖动前能从已重构结果重新识别同一圆弧段');
  refitArcSpan(obj, ctx2!, { x: 50, y: -80 });
  const after2 = ptsOf(obj);
  assert(after2.length > after1.length && after2.some(p => same(p, { x: 50, y: -80 }, 1e-6)), 'M 拉远后自动增加分段, M 仍是红锚点');
  assert(same(after2[0]!, a) && same(after2[after2.length - 1]!, c) && same(after2[after2.length - 2]!, b),
    '大弧重构后 A / B / 后缀 C 仍在原位');
  const ctx3 = findArcDragContext(obj, ptsOf(obj).findIndex(p => same(p, { x: 50, y: -80 }, 1e-6)));
  assert(!!ctx3 && same(ctx3.a, a) && same(ctx3.b, b), '大弧结果仍识别为同一 A→B 圆弧段 (最宽匹配)');
  refitArcSpan(obj, ctx3!, { x: 50, y: -30 });
  const after3 = ptsOf(obj);
  assert(after3.length === 8 + 2 && same(after3[0]!, a) && redPairs(after3).some(g => g.length === 2 && same(after3[g[0]!]!, { x: 50, y: -30 }))
    && same(after3[after3.length - 2]!, b) && same(after3[after3.length - 1]!, c),
    `拖回浅弧恢复 2 段圆弧 (${after3.length} 点), A→M→B→B→C 结构正确`);
  assert((obj.length ?? 0) > len1 + 5 && Math.abs((obj.length ?? 0) - sliderGeometryLength('B', after3)) < 1e-6,
    `长度随 M 实时刷新 (M=(50,-10) 时 ${len1.toFixed(2)} → M=(50,-30) 时 ${obj.length?.toFixed(2)})`);
}

// 8) 非圆弧生成结果 (正多边形 / 普通滑条) 不会被圆弧重构逻辑接管
{
  const base = mk(723011, [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }]);
  const poly = generateShapeBetweenAnchors(base, 0, 1, P({ kind: 'polygon', sides: 6 }));
  const pts = ptsOf(poly.object!);
  const target = pts.findIndex((p, i) => i > 0 && same(p, pts[i - 1]!));
  assert(target > 0 && findArcDragContext(poly.object!, target) === null, '正多边形结果的锚点不被识别成圆弧 M');
  const straight = mk(723012, [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }]);
  assert(findArcDragContext(straight, 1) === null && findArcDragContext(straight, 2) === null, '普通带红锚点的直线滑条不被识别成圆弧');
}

if (failures) { console.error(`v723 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v723 tests.ts: 全部断言通过');
