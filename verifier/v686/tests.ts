// v686 纯函数断言: stable 放置语义 — 红锚点出现后整条滑条强制 Bezier, 新锚点不重置
import { computePendingPath, SliderPath, type PendingPoint } from '../../src/osu/sliderPath';

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
}
const P = (x: number, y: number, redAnchor = false): PendingPoint => ({ x, y, redAnchor });

/** 点到折线集合的最近距离 */
function distToPolyline(p: { x: number; y: number }, line: { x: number; y: number }[]): number {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    const d = Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
    if (d < best) best = d;
  }
  return best;
}
/** 两条折线的最大 Hausdorff 偏差 (两边采样点互为最近距离取最大) */
function maxDeviation(a: { x: number; y: number }[], b: { x: number; y: number }[]): number {
  let m = 0;
  for (const p of a) m = Math.max(m, distToPolyline(p, b));
  for (const p of b) m = Math.max(m, distToPolyline(p, a));
  return m;
}

// ---- 1. 红锚点后只放 1 个白点 + 光标幻影 (3 点段) 也必须是 Bezier, 不能退回 P 圆弧 ----
{
  const pend = [P(0, 0), P(60, 30, true), P(100, 30)];
  const r = computePendingPath(pend, { x: 60, y: 80 });
  assert(r.curveType === 'B' && r.anchorForcesBezier, '红锚点后 3 点段: curveType=B 且 anchorForcesBezier=true');
  const expected = SliderPath.computeRawPath('B', r.controlPoints);
  assert(maxDeviation(r.raw, expected) < 1e-6, '预览 raw 与整条 Bezier(含红点分段) 完全一致');
  // 旧实现这一段推断为 P 圆弧: 外接圆圆心 (80,55) r=32, 弧顶 (80,23); 贝塞尔中点 (80,42.5) — 相差 ~19.5px
  const oldArcMid = { x: 80, y: 23 };
  assert(distToPolyline(oldArcMid, r.raw) > 8, '不再沿旧 P 圆弧走 (弧顶 (80,23) 已远离预览曲线)');
  const bezMid = { x: 80, y: 42.5 };
  assert(distToPolyline(bezMid, r.raw) < 2.5, '预览曲线经过二次贝塞尔中点 (80,42.5) 附近');
  // 长度从旧「直线+圆弧」改为「直线+二次贝塞尔」全长
  assert(Number.isFinite(r.length) && r.length > 120, `长度有限且非零 (${r.length.toFixed(2)})`);
}

// ---- 2. 再放一个新红锚点不重置: 锚点后的 3 点段仍是 Bezier ----
{
  const pend = [P(0, 0), P(60, 30, true), P(100, 30), P(60, 80, true), P(100, 80), P(60, 120)];
  const r = computePendingPath(pend, null);
  assert(r.curveType === 'B' && r.anchorForcesBezier, '多个红锚点: 整条仍为 Bezier');
  const expected = SliderPath.computeRawPath('B', r.controlPoints);
  assert(maxDeviation(r.raw, expected) < 1e-6, '新锚点后的段也按 Bezier 求值 (不再重置为 P/L)');
  // 只取最后一段 (最后红锚点 → 尾) 与旧 P 圆弧对照
  const lastSeg = SliderPath.computeRawPath('B', r.controlPoints.slice(-3));
  const lastRawTail = r.raw.slice(-lastSeg.length);
  assert(maxDeviation(lastRawTail, lastSeg) < 1e-6, '最后一段 raw = 3 点二次贝塞尔');
  const oldP = SliderPath.computeRawPath('P', r.controlPoints.slice(-3));
  assert(maxDeviation(lastSeg, oldP) > 2, '最后一段与旧 3 点 P 圆弧有可测差异 (证明未走旧推断)');
}

// ---- 3. 无红锚点时旧推断保持: 3点 P / 4+ B / 2点 L ----
{
  const p3 = computePendingPath([P(0, 0), P(50, 50), P(100, 0)], null);
  assert(p3.curveType === 'P' && !p3.anchorForcesBezier, '无红 3 点仍为 P 圆弧');
  assert(maxDeviation(p3.raw, SliderPath.computeRawPath('P', p3.controlPoints)) < 1e-6, '无红 3 点 raw 仍按圆弧');
  const p4 = computePendingPath([P(0, 0), P(30, 40), P(70, 40), P(100, 0)], null);
  assert(p4.curveType === 'B' && !p4.anchorForcesBezier, '无红 4 点仍为 B');
  const p2 = computePendingPath([P(0, 0), P(100, 0)], null);
  assert(p2.curveType === 'L' && !p2.anchorForcesBezier, '无红 2 点仍为 L');
}

// ---- 4. 红锚点加倍与控制点列不变 ----
{
  const r = computePendingPath([P(0, 0), P(60, 30, true), P(100, 30)], null);
  assert(r.curveType === 'B', '有红点 curveType=B');
  assert(r.controlPoints.length === 4 && r.controlPoints[1].x === 60 && r.controlPoints[2].x === 60
    && r.controlPoints[1].y === 30 && r.controlPoints[2].y === 30, '红锚点仍加倍为连续重复点');
}

// ---- 5. 手绘 B 样条预览不受强制 B 影响 ----
{
  const r = computePendingPath([
    { x: 0, y: 0, redAnchor: true, bspline: true },
    { x: 50, y: 50, bspline: true },
    { x: 100, y: 0, bspline: true },
  ], null);
  assert(!r.anchorForcesBezier, '手绘 B 样条不被 anchorForcesBezier 接管');
}

if (failures) { console.error(`v686 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v686 tests.ts: 全部断言通过');
