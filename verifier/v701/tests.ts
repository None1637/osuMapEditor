// v701 纯函数断言: 圆弧只替换 A→B 为以 AB 为直径的半圆弧; 其他原有线段/锚点不变; 方向选两侧
import { generateShapeAfterNode, semicircleArcPoints, DEFAULT_SHAPE_GEN_PARAMS, type ShapeGenParams } from '../../src/osu/convert/shapeGen';
import { SliderPath } from '../../src/osu/sliderPath';
import type { HitObject, Vec2 } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;
const P = (patch: Partial<ShapeGenParams> = {}): ShapeGenParams => ({ ...DEFAULT_SHAPE_GEN_PARAMS, ...patch });
const ptsOf = (o: HitObject): Vec2[] => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
const distToSeg = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};
function hasSubsequence(all: Vec2[], sub: Vec2[]): boolean {
  let j = 0;
  for (const p of all) if (j < sub.length && Math.hypot(p.x - sub[j].x, p.y - sub[j].y) < 1e-6) j++;
  return j === sub.length;
}

// 1) 半圆弧基本几何: 水平直径 A(0,0)→B(100,0), R=50; 两个方向分别鼓上/下
{
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 };
  for (const dir of [1, -1] as const) {
    const pts = semicircleArcPoints(a, b, dir);
    assert(pts.length === 8 && near(pts[0].x, 0, 1e-9) && near(pts[pts.length - 1].x, 100, 1e-9), `dir=${dir}: 控制点 8 个 (两段三次), 起点A 终点B`);
    const samples = SliderPath.computeRawPath('B', pts);
    let maxErr = 0, midY = 0;
    for (const p of samples) maxErr = Math.max(maxErr, Math.abs(Math.hypot(p.x - 50, p.y) - 50));
    for (const p of samples) if (Math.abs(p.x - 50) < 2) midY = Math.max(midY, Math.abs(p.y));
    assert(maxErr < 0.05, `dir=${dir}: 所有采样点在外接圆上 (最大径向误差 ${maxErr.toFixed(4)}px)`);
    assert(near(midY, 50, 1.5), `dir=${dir}: 中点为半圆顶点 |y|≈R=50 (实际 ${midY.toFixed(2)})`);
    const topP = samples.find(p => p.y < -40)?.y ?? 0;
    assert(dir === 1 ? topP < -40 : topP === 0, `dir=1 鼓向上侧(y<0); dir=-1 不往上 (${topP.toFixed(1)})`);
  }
  const down = semicircleArcPoints(a, b, -1).some(p => p.y > 40);
  assert(down, 'dir=-1 鼓向下侧 (y>40)');
}

// 2) L 折线: A(100,0) 选中, B(100,100) 下一锚点, 直径100 → 替换 A→B 为半圆弧, 前后两段直线保持
{
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }];
  const o: HitObject = { id: 701001, type: 'slider', x: 0, y: 0, time: 1000, curveType: 'L', curvePoints: pts.slice(1), slides: 1, length: 300, newCombo: false, comboSkip: 0, hitSound: 0 };
  const snap = JSON.stringify(o);
  const out = generateShapeAfterNode(o, 1, P({ kind: 'arc', direction: 1 }), { useAnchorEdge: true });
  assert(!!out.object && out.error === null, `L 中段 A→B 圆弧可生成 (${out.error})`);
  assert(JSON.stringify(o) === snap, '不修改原滑条入参');
  assert(out.handleIndex === null, '替换型半圆弧没有旧整圆环的大小手柄');
  const fin = ptsOf(out.object!);
  assert(hasSubsequence(fin, pts), '原有 4 个锚点 (含 A、B) 全部保留');
  assert(fin.length >= 10, `B 控制点含替换的半圆弧手柄 (${fin.length} 个)`);
  // 路径采样: 前段 y=0, 后段 y=100 仍为直线; 中段 A→B 鼓起 (dir=1 → 向 x 正方向, 最远 x≈150,y≈50)
  const samples = SliderPath.computeRawPath('B', fin);
  let maxX = 100;
  for (const p of samples) {
    if (p.x > maxX && p.y > 5 && p.y < 95) maxX = p.x;
  }
  const iA = samples.findIndex(p => Math.hypot(p.x - pts[1].x, p.y - pts[1].y) < 0.5);
  const iB = samples.length - 1 - [...samples].reverse().findIndex(p => Math.hypot(p.x - pts[2].x, p.y - pts[2].y) < 0.5);
  let frontDev = 0, backDev = 0;
  for (let i = 0; i < iA; i++) frontDev = Math.max(frontDev, distToSeg(samples[i], pts[0], pts[1]));
  for (let i = iB + 1; i < samples.length; i++) backDev = Math.max(backDev, distToSeg(samples[i], pts[2], pts[3]));
  assert(iA > 0 && frontDev < 0.2, `选中点之前 P0→A 直线保持 (${iA} 个采样点最大偏离 ${frontDev.toFixed(3)}px)`);
  assert(iB >= iA && iB < samples.length - 1 && backDev < 0.2, `B 之后 B→P3 直线保持 (${samples.length - 1 - iB} 个采样点最大偏离 ${backDev.toFixed(3)}px)`);
  assert(near(maxX, 150, 2.5), `只把 A→B 替换为直径100的半圆弧 (右凸顶 x≈150, 实际 ${maxX.toFixed(2)})`);
  assert(near(out.object!.length ?? 0, 300 - 100 + Math.PI * 50, 1.5), `总长 = 原前段100 + 半圆弧π×50=157.08 + 原后段100 ≈357.08 (实际 ${(out.object!.length ?? 0).toFixed(2)})`);
  assert((out.object!.length ?? 0) < 400, '不再是额外整圆环 (原300 + 2πR 会≈614)');
  assert(samples.some(p => distToSeg(p, pts[2], pts[3]) < 0.05), 'B→P3 原直线几何可直接采样到');
}

// 3) direction=-1: 同一 A→B 鼓到另一侧 (x≈50,y≈50); rotate 对替换型半圆弧不生效 (直径固定)
{
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }];
  const o: HitObject = { id: 701002, type: 'slider', x: 0, y: 0, time: 1000, curveType: 'L', curvePoints: pts.slice(1), slides: 1, length: 300, newCombo: false, comboSkip: 0, hitSound: 0 };
  const left = generateShapeAfterNode(o, 1, P({ kind: 'arc', direction: -1 }), { useAnchorEdge: true });
  const sL = SliderPath.computeRawPath('B', ptsOf(left.object!));
  let minX = 100; for (const p of sL) if (p.y > 5 && p.y < 95 && p.x < minX) minX = p.x;
  assert(near(minX, 50, 2.5), `dir=-1: 圆弧向另一侧鼓 (最左 x≈50, 实际 ${minX.toFixed(2)})`);
  const r0 = generateShapeAfterNode(o, 1, P({ kind: 'arc', direction: 1, rotate: 0 }), { useAnchorEdge: true });
  const r90 = generateShapeAfterNode(o, 1, P({ kind: 'arc', direction: 1, rotate: 90 }), { useAnchorEdge: true });
  const stripId = (x: HitObject) => JSON.stringify({ ...x, id: 0 });
  assert(stripId(r0.object!) === stripId(r90.object!), 'rotate=90 不影响替换型半圆弧 (圆弧端点固定为 A/B)');
}

// 4) 选中头 A 点同样只替换第一段; B 之后后缀完整保留
{
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }];
  const o: HitObject = { id: 701003, type: 'slider', x: 0, y: 0, time: 1000, curveType: 'L', curvePoints: pts.slice(1), slides: 1, length: 300, newCombo: false, comboSkip: 0, hitSound: 0 };
  const r = generateShapeAfterNode(o, 0, P({ kind: 'arc', direction: 1 }), { useAnchorEdge: true });
  const fin = ptsOf(r.object!);
  assert(!!r.object && hasSubsequence(fin, pts), '头点 A→B 半圆弧后 P1/P2/P3 全部保留');
  assert(near(r.object!.length ?? 0, 300 - 100 + Math.PI * 50, 1.5), `头段100→半圆弧直径100 → 总长≈357.08 (实际 ${(r.object!.length ?? 0).toFixed(2)})`);
}

if (failures) { console.error(`v701 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v701 tests.ts: 全部断言通过');
