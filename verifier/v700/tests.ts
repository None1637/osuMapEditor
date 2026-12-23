// v700 纯函数断言: 图形尺寸取「当前选中锚点 → 下一个锚点」的距离
//   圆弧 = 直径 (R=d/2)；正多边形/星形 = 生成路径的边长；最后一个锚点无下一个锚点 → 退回手动 radius。
import { generateShapeAfterNode, shapeAnchorEdgeLength, DEFAULT_SHAPE_GEN_PARAMS, type ShapeGenParams } from '../../src/osu/convert/shapeGen';
import { sliderGeometryLength } from '../../src/osu/sliderPath';
import type { HitObject, Vec2 } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;
const ptsOf = (o: HitObject): Vec2[] => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
const P = (patch: Partial<ShapeGenParams> = {}): ShapeGenParams => ({ ...DEFAULT_SHAPE_GEN_PARAMS, ...patch });
function hasSubsequence(all: Vec2[], sub: Vec2[]): boolean {
  let j = 0;
  for (const p of all) if (j < sub.length && Math.hypot(p.x - sub[j].x, p.y - sub[j].y) < 1e-6) j++;
  return j === sub.length;
}
function mk(id: number, curveType: string, pts: Vec2[]): HitObject {
  const o: HitObject = { id, type: 'slider', x: pts[0].x, y: pts[0].y, time: 1000, curveType, curvePoints: pts.slice(1), slides: 1, length: 0, newCombo: false, comboSkip: 0, hitSound: 0 };
  o.length = sliderGeometryLength(curveType, pts);
  return o;
}

// 1) 距离: B 重复红锚点对按同一锚点处理, 跳过同坐标; L/P 取下一点; 末点返回 null
{
  const bPts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 100 }];
  const b = mk(700001, 'B', bPts);
  assert(near(shapeAnchorEdgeLength(b, 0)!, 100), 'B: 头 → 下一个不同点 (100,0) = 100');
  assert(near(shapeAnchorEdgeLength(b, 1)!, Math.hypot(100, 100)) && near(shapeAnchorEdgeLength(b, 2)!, Math.hypot(100, 100)),
    'B: 红锚点对 (index 1 或 2) → 下一锚点 (200,100) 距离 141.42 (同坐标对不当作目标)');
  assert(shapeAnchorEdgeLength(b, 3) === null, '最后一个锚点没有下一个锚点 → null (回退手动半径)');
  const l = mk(700002, 'L', [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }]);
  assert(shapeAnchorEdgeLength(l, 0) === 100 && shapeAnchorEdgeLength(l, 1) === 100 && shapeAnchorEdgeLength(l, 2) === null, 'L: 连续到下一个点 (100/100/null)');
  const p = mk(700003, 'P', [{ x: 100, y: 100 }, { x: 150, y: 50 }, { x: 200, y: 100 }]);
  assert(near(shapeAnchorEdgeLength(p, 0)!, Math.hypot(50, 50)) && near(shapeAnchorEdgeLength(p, 1)!, Math.hypot(50, 50)) && shapeAnchorEdgeLength(p, 2) === null,
    'P: 中间白点同样取到下一个不同点的距离, 末点 null');
  assert(shapeAnchorEdgeLength(l, -1) === null && shapeAnchorEdgeLength(l, 9) === null, '越界索引 → null');
}

// 2) 圆弧 (整圆环): 距离 d = 直径; d 由源锚点距离决定, 不读 params.radius
{
  const bPts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 100 }];
  const b = mk(700011, 'B', bPts); const snap = JSON.stringify(b); const oldLen = b.length ?? 0;
  const d = Math.hypot(100, 100), R = d / 2;
  const r = generateShapeAfterNode(b, 1, P({ kind: 'arc', radius: 30, direction: 1 }), { useAnchorEdge: true });
  assert(!!r.object && r.error === null, `B 中段红锚点圆弧可生成 (${r.error})`);
  assert(JSON.stringify(b) === snap, '不修改原滑条入参');
  const fin = ptsOf(r.object!); const hp = fin[r.handleIndex!]; const start = fin[r.handleIndex! - 4];
  assert(near(Math.hypot(hp.x - start.x, hp.y - start.y), d, 0.1), `圆弧: 直径 = 两点距离 141.42 → 手柄在对侧 2R=d (实际 ${Math.hypot(hp.x - start.x, hp.y - start.y).toFixed(2)})`);
  assert(near((r.object!.length ?? 0) - oldLen, Math.PI * d, 2), `圆周长 = π×直径 = π×141.42 ≈444.29 (实际 +${((r.object!.length ?? 0) - oldLen).toFixed(2)})`);
  assert(hasSubsequence(fin, bPts), '插入圆弧后原滑条全部锚点仍保留');
  const old = generateShapeAfterNode(b, 1, P({ kind: 'arc', radius: 30, direction: 1 }));
  assert(near(old.object!.length! - oldLen, 2 * Math.PI * 30, 2), '不启用 useAnchorEdge 的旧调用仍用手动 radius=30 (v690 兼容)');
}

// 3) 正多边形: d = 一条边长 (n=4 → R=d/√2; d=100 → 100×100 正方形)
{
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }];
  const l = mk(700021, 'L', pts);
  const r = generateShapeAfterNode(l, 0, P({ kind: 'polygon', sides: 4, radius: 40, direction: 1 }), { useAnchorEdge: true });
  assert(!!r.object && r.error === null, `L 头点边长模式多边形可生成 (${r.error})`);
  const fin = ptsOf(r.object!);
  assert(hasSubsequence(fin, pts), '点数: 原有 3 个锚点全部保留');
  const has = (x: number, y: number) => fin.some(p => near(p.x, x, 0.01) && near(p.y, y, 0.01));
  assert(has(100, 0) && has(100, 100) && has(0, 100), '边长 100 的四边形顶点含 (100,0),(100,100),(0,100)');
  assert(near((r.object!.length ?? 0), 200 + 400, 1), `边长100四边形周长400 + 原后缀100 → 总长≈600 (实际 ${(r.object!.length ?? 0).toFixed(1)})`);
  const hex = generateShapeAfterNode(l, 0, P({ kind: 'polygon', sides: 6, radius: 10, direction: 1 }), { useAnchorEdge: true });
  assert(hex.object && hasSubsequence(ptsOf(hex.object), pts) && (hex.object.length ?? 0) > 500, '六边形: d=100 作边长 → 外接半径100, 正常生成且保留原点');
  const star = generateShapeAfterNode(l, 0, P({ kind: 'polygon', sides: 5, radius: 10, star: true, starStep: 1 }), { useAnchorEdge: true });
  assert(!!star.object && star.error === null && hasSubsequence(ptsOf(star.object!), pts), '星形: 边长模式同样可用且保留原点');
}

// 4) 末点: 无下一个锚点 → 回退手动 radius; 索引越界/无效参数仍报错
{
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }];
  const l = mk(700031, 'L', pts);
  assert(shapeAnchorEdgeLength(l, 2) === null, '末点无下一锚点');
  const r = generateShapeAfterNode(l, 2, P({ kind: 'arc', radius: 30 }), { useAnchorEdge: true });
  assert(!!r.object && r.error === null, '末点 useAnchorEdge=true 自动回退 radius=30 可生成');
  const fin = ptsOf(r.object!); const hp = fin[r.handleIndex!]; const start = fin[r.handleIndex! - 4];
  assert(near(start.x, 200) && near(start.y, 0) && near(Math.hypot(hp.x - start.x, hp.y - start.y), 60, 0.1), '末点回退: 用半径30 → 对侧手柄距起点 60 (不是按两点距离)');
  assert(generateShapeAfterNode(l, 0, P({ radius: 1 }), { useAnchorEdge: true }).error === 'invalid_params', '手动半径参数越界仍报 invalid_params');
  assert(generateShapeAfterNode(l, 99, P({ kind: 'arc' }), { useAnchorEdge: true }).error === 'invalid_node', '越界节点 invalid_node');
  assert(generateShapeAfterNode(l, 0, P({ kind: 'polygon', sides: 40 }), { useAnchorEdge: true }).error === 'invalid_params', '边数越界 invalid_params');
}

if (failures) { console.error(`v700 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v700 tests.ts: 全部断言通过');
