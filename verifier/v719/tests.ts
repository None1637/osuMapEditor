// v719 纯函数断言:
//  A) 圆弧/正多边形两点语义: 红锚点重复对算同一个锚点; 替换 A→B 整段; 正多边形以 AB 为一边走其余 n-1 边
//  B) 自定义锚点顺序合并: 令牌化(重复点合成一个)/跨排移动插入/框选删除/按令牌顺序合并
import {
  DEFAULT_SHAPE_GEN_PARAMS, generateShapeBetweenAnchors, regularPolygonSpanPoints, semicircleArcPoints,
  shapeAnchorGroupsForSelection, type ShapeGenParams,
} from '../../src/osu/convert/shapeGen';
import {
  buildMergedSlider, initialMergeRows, moveTokens, rowsWithout, tokenizeSlider,
} from '../../src/osu/convert/mergeOrder';
import { sliderGeometryLength } from '../../src/osu/sliderPath';
import type { HitObject, Vec2 } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;
const P = (patch: Partial<ShapeGenParams> = {}): ShapeGenParams => ({ ...DEFAULT_SHAPE_GEN_PARAMS, ...patch });
const ptsOf = (o: HitObject): Vec2[] => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? []).map(p => ({ x: p.x, y: p.y }))];
const same = (a: Vec2, b: Vec2, eps = 1e-6) => Math.hypot(a.x - b.x, a.y - b.y) <= eps;
const hasPoint = (pts: Vec2[], x: number, y: number, eps = 0.02) => pts.some(p => near(p.x, x, eps) && near(p.y, y, eps));
const mk = (id: number, curveType: string, pts: Vec2[], time = 1000, extra: Partial<HitObject> = {}): HitObject => {
  const o: HitObject = {
    id, type: 'slider', x: pts[0].x, y: pts[0].y, time, curveType, curvePoints: pts.slice(1).map(p => ({ x: p.x, y: p.y })),
    slides: 1, length: sliderGeometryLength(curveType, pts), newCombo: false, comboSkip: 0, hitSound: 0, ...extra,
  };
  return o;
};
const redPairs = (pts: Vec2[]): number[][] => {
  const out: number[][] = [];
  let i = 1;
  while (i < pts.length) {
    if (same(pts[i], pts[i - 1])) {
      const start = i - 1;
      let j = i;
      while (j + 1 < pts.length && same(pts[j + 1], pts[i])) j++;
      out.push(Array.from({ length: j - start + 1 }, (_, k) => start + k));
      i = j + 1;
    } else i++;
  }
  return out;
};

// ================= A) 圆弧 / 正多边形两点语义 =================
console.log('== A) 两个锚点 + 红锚点重复对');

const bShapePts: Vec2[] = [
  { x: 60, y: 120 }, { x: 70, y: 120 }, { x: 80, y: 120 }, { x: 100, y: 120 },
  { x: 100, y: 120 }, { x: 130, y: 120 }, { x: 170, y: 160 }, { x: 200, y: 160 },
  { x: 200, y: 160 }, { x: 250, y: 200 }, { x: 280, y: 200 }, { x: 300, y: 160 },
  { x: 300, y: 160 }, { x: 320, y: 120 }, { x: 340, y: 120 }, { x: 350, y: 100 },
];
const bSlider = mk(719001, 'B', bShapePts);
const g2 = shapeAnchorGroupsForSelection(bSlider, [3, 4, 7, 8]);
assert(g2.length === 2 && g2[0].indices.join(',') === '3,4' && g2[1].indices.join(',') === '7,8',
  'B 红锚点重复对: 选中 4 个下标 (两对) 归一成 2 个锚点');
assert(shapeAnchorGroupsForSelection(bSlider, [3, 4]).length === 1, '同一红锚点的两个下标只算一个锚点');
assert(shapeAnchorGroupsForSelection(bSlider, [7, 8, 3, 4])[0].indices[0] === 3, '锚点组按路径顺序排序 (选择顺序无关)');
assert(shapeAnchorGroupsForSelection(bSlider, [3, 4, 7, 8, 11, 12]).length === 3, '三对红锚点 → 3 个锚点组');
assert(shapeAnchorGroupsForSelection(bSlider, []).length === 0 && shapeAnchorGroupsForSelection(bSlider, [99, -1]).length === 0, '空/越界选择无锚点组');

// A1) 红锚点 A/B 的半圆弧: A=(100,120), B=(200,160)
{
  const snap = JSON.stringify(bSlider);
  const r = generateShapeBetweenAnchors(bSlider, 3, 7, P({ kind: 'arc', direction: 1 }));
  assert(!!r.object && r.error === null, `B 红锚点 A/B 圆弧可生成 (${r.error})`);
  assert(JSON.stringify(bSlider) === snap, '不修改原滑条入参');
  const fin = ptsOf(r.object!);
  // final = points[0..4] + arc.slice(1) + points[8..15]
  assert(fin.length === 20, `替换 A→B 段后控制点 20 个 (实际 ${fin.length})`);
  assert(fin.slice(0, 5).every((p, i) => same(p, bShapePts[i])) && fin.slice(12).every((p, i) => same(p, bShapePts[i + 8])),
    'A 之前前缀与 B 之后后缀 (含 B/C 后续红锚点) 原样保留');
  const R = Math.hypot(100, 40) / 2;
  const M = { x: 170, y: 90 }; // AB 中点 (150,140) + R × 单位法线 (40,-100)/d
  assert(same(fin[7], M, 0.02) && same(fin[8], M, 0.02), '半圆弧中间红锚点位于 M=(170,90) 且是重复点对');
  assert(same(fin[11], { x: 200, y: 160 }, 1e-9) && same(fin[12], { x: 200, y: 160 }, 1e-9), '圆弧终点 B 与后缀 B 形成红锚点重复对');
  assert(r.handleIndex === null, '替换型圆弧不再返回旧整圆环的白点手柄');
  const segAB = sliderGeometryLength('B', [{ x: 100, y: 120 }, { x: 130, y: 120 }, { x: 170, y: 160 }, { x: 200, y: 160 }]);
  const expectLen = sliderGeometryLength('B', bShapePts) - segAB + Math.PI * R;
  assert(near(r.object!.length ?? 0, expectLen, 0.05), `总长 = 原长 − AB 段 + 半圆弧 πR (实际 ${(r.object!.length ?? 0).toFixed(2)} / 期望 ${expectLen.toFixed(2)})`);
  const pairs = redPairs(fin);
  assert(pairs.some(g => g.length === 2 && same(fin[g[0]], { x: 100, y: 120 }))
    && pairs.some(g => g.length === 2 && same(fin[g[0]], M, 0.02))
    && pairs.some(g => g.length === 2 && same(fin[g[0]], { x: 200, y: 160 })),
    '圆弧结果含三个红锚点重复对: A、弧中点 M、B');
  const midArc = semicircleArcPoints({ x: 100, y: 120 }, { x: 200, y: 160 }, 1);
  assert(midArc.length === 8 && same(midArc[midArc.length - 1], { x: 200, y: 160 }), 'semicircleArcPoints AB 为直径, 终点精确等于 B');
}

// A2) L 滑条: 两选中点之间含中间锚点 → 整段被替换; 前缀/后缀保留; 三个红点 (A/M/B) 重复对
{
  const pts = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }];
  const l = mk(719002, 'L', pts);
  const r = generateShapeBetweenAnchors(l, 0, 2, P({ kind: 'arc', direction: 1 }));
  assert(!!r.object && r.error === null, `L 滑条不选相邻点也可生成 (${r.error})`);
  const fin = ptsOf(r.object!);
  assert(fin.length === 10, `A→(中间点)→B 被整段替换为半圆弧: 10 个控制点 (实际 ${fin.length})`);
  assert(!fin.some(p => near(p.x, 50, 0.01) && near(p.y, 0, 0.01)), 'A、B 之间的中间锚点 (50,0) 已被替换掉');
  assert(same(fin[0], pts[0]) && same(fin[fin.length - 1], pts[3]), '头 A 与末尾 C 保留');
  assert(same(fin[3], { x: 50, y: -50 }, 0.02) && same(fin[4], { x: 50, y: -50 }, 0.02), '半圆弧顶点 M=(50,-50) 为重复对');
  assert(same(fin[7], { x: 100, y: 0 }, 1e-9) && same(fin[8], { x: 100, y: 0 }, 1e-9), 'B 处形成重复对后接后缀 C');
  const pairs = redPairs(fin);
  assert(pairs.some(g => g.length === 2 && same(fin[g[0]], { x: 50, y: -50 }, 0.02))
    && pairs.some(g => g.length === 2 && same(fin[g[0]], { x: 100, y: 0 })), 'L 结果的弧中点 M 与 B 为红锚点重复对 (A 是滑条头)');
  assert(near(r.object!.length ?? 0, Math.PI * 50 + 100, 0.05), `长度 = 半圆弧 π×50 + 后缀 100 ≈ ${(Math.PI * 50 + 100).toFixed(2)} (实际 ${(r.object!.length ?? 0).toFixed(2)})`);
}

// A3) L 相邻两点: 前缀 100 + 半圆弧 + 后缀 100
{
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }];
  const l = mk(719003, 'L', pts);
  const r = generateShapeBetweenAnchors(l, 1, 2, P({ kind: 'arc', direction: 1 }));
  assert(!!r.object && near(r.object!.length ?? 0, 100 + Math.PI * 50 + 100, 0.05),
    `L 相邻 A→B 半圆弧: 总长 ≈ 357.08 (实际 ${(r.object!.length ?? 0).toFixed(2)})`);
  const fin = ptsOf(r.object!);
  assert(redPairs(fin).filter(g => g.length === 2).length === 3, '相邻 L 替换后 A/M/B 恰为三个红锚点对');
}

// A4) 正多边形: AB 为一条边, 其余 n-1 条边走回 B (L 滑条, 中间锚点一并替换)
{
  const pts = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }];
  const l = mk(719004, 'L', pts);
  const r = generateShapeBetweenAnchors(l, 0, 2, P({ kind: 'polygon', sides: 4, direction: 1 }));
  assert(!!r.object && r.error === null, `正四边形两点替换可生成 (${r.error})`);
  const fin = ptsOf(r.object!);
  assert(hasPoint(fin, 0, -100) && hasPoint(fin, 100, -100), '正方形 (AB 为底边) 的另两个顶点 (0,-100),(100,-100) 生成');
  assert(!fin.some(p => near(p.x, 50, 0.01) && near(p.y, 0, 0.01)), 'A、B 之间的中间锚点被替换');
  assert(same(fin[0], { x: 0, y: 0 }) && same(fin[fin.length - 1], { x: 200, y: 0 }), '新路径 A 起点、C 终点');
  assert(near(r.object!.length ?? 0, 400, 0.1), `A→(0,-100)→(100,-100)→B 三段 300 + 后缀 B→C 100 = 400 (实际 ${(r.object!.length ?? 0).toFixed(2)})`);
  const expected = regularPolygonSpanPoints({ x: 0, y: 0 }, { x: 100, y: 0 }, { sides: 4, direction: 1, star: false, starStep: 1 });
  assert(expected.length === 6 && same(expected[0], { x: 0, y: 0 }) && same(expected[expected.length - 1], { x: 100, y: 0 }),
    'regularPolygonSpanPoints 返回 3 条直线边编码的 6 个控制点, 首 A 末 B');
}

// A5) 三角形/方向反转/星形
{
  const l = mk(719005, 'L', [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }]);
  const tri = generateShapeBetweenAnchors(l, 0, 1, P({ kind: 'polygon', sides: 3, direction: 1 }));
  assert(!!tri.object && near(tri.object!.length ?? 0, 200 + 100, 0.1), '正三角形其余两边 = 200 + 后缀 100 = 300');
  const tfin = ptsOf(tri.object!);
  assert(hasPoint(tfin, 50, -86.6025, 0.05), '三角形第三顶点 (50,-86.60)');
  const down = generateShapeBetweenAnchors(l, 0, 1, P({ kind: 'polygon', sides: 4, direction: -1 }));
  assert(!!down.object && hasPoint(ptsOf(down.object!), 0, 100) && hasPoint(ptsOf(down.object!), 100, 100), 'direction=-1 正方形鼓向下侧');
  const star = generateShapeBetweenAnchors(l, 0, 1, P({ kind: 'polygon', sides: 5, star: true, starStep: 1, direction: 1 }));
  assert(!!star.object && near(star.object!.length ?? 0, 400 + 100, 0.2), `五角星其余 4 边各 100 + 后缀 100 = 500 (实际 ${(star.object!.length ?? 0).toFixed(2)})`);
  const sfin = ptsOf(star.object!);
  const verts = [sfin[0], sfin[2], sfin[4], sfin[6], sfin[8]];
  const edges = verts.slice(1).map((v, i) => Math.hypot(v.x - verts[i].x, v.y - verts[i].y));
  assert(edges.length === 4 && edges.every(d => near(d, 100, 0.05)), `星形路径连续顶点间 4 条边长均为 100 (${edges.map(d => d.toFixed(2)).join(',')})`);
}

// A6) 红锚点 B 滑条上的正多边形: 替换 A→B 段, 边长 AB
{
  const r = generateShapeBetweenAnchors(bSlider, 3, 7, P({ kind: 'polygon', sides: 4, direction: 1 }));
  assert(!!r.object && r.error === null, `B 红锚点 A/B 正多边形可生成 (${r.error})`);
  const fin = ptsOf(r.object!);
  const d = Math.hypot(100, 40);
  const nx = 40 / d, ny = -100 / d;
  assert(hasPoint(fin, 100 + d * nx, 120 + d * ny, 0.05) && hasPoint(fin, 200 + d * nx, 160 + d * ny, 0.05),
    '正方形另两顶点 = A+d·n 与 B+d·n (以 AB 为一边)');
  assert(!fin.some(p => near(p.x, 170, 0.1) && near(p.y, 160, 0.1)), '原 A→B 三次贝塞尔段被替换 (原控制点消失)');
  const segAB = sliderGeometryLength('B', [{ x: 100, y: 120 }, { x: 130, y: 120 }, { x: 170, y: 160 }, { x: 200, y: 160 }]);
  const expectLen = sliderGeometryLength('B', bShapePts) - segAB + 3 * d;
  assert(near(r.object!.length ?? 0, expectLen, 0.08), `长度 = 原长 − AB 段 + 3×AB边 (实际 ${(r.object!.length ?? 0).toFixed(2)} / 期望 ${expectLen.toFixed(2)})`);
  assert(fin.slice(0, 5).every((p, i) => same(p, bShapePts[i])) && same(fin[fin.length - 1], { x: 350, y: 100 }), '前缀与后缀保留');
}

// A7) 错误路径
{
  const l = mk(719006, 'L', [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }]);
  assert(generateShapeBetweenAnchors(bSlider, 3, 4, P({ kind: 'arc' })).error === 'invalid_node', '同一红锚点的两个下标 → invalid_node (不够两个点)');
  assert(generateShapeBetweenAnchors(l, 0, 0, P({ kind: 'arc' })).error === 'invalid_node', '同一个点 → invalid_node');
  assert(generateShapeBetweenAnchors(l, 0, 99, P({ kind: 'arc' })).error === 'invalid_node', '越界下标 → invalid_node');
  assert(generateShapeBetweenAnchors(bSlider, 3, 100, P({ kind: 'polygon' })).error === 'invalid_node', '第二点越界 → invalid_node');
  assert(generateShapeBetweenAnchors(l, 0, 1, P({ kind: 'polygon', sides: 2 })).error === 'invalid_params', '边数越界 → invalid_params');
  assert(generateShapeBetweenAnchors(l, 0, 1, P({ kind: 'polygon', starStep: 0 })).error === 'invalid_params', '星形步长越界 → invalid_params');
  const b4 = mk(719007, 'B4', [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 150, y: 0 }]);
  assert(generateShapeBetweenAnchors(b4, 0, 1, P({ kind: 'arc' })).error === 'bspline', 'B4 滑条 → bspline 错误, 不损坏');
  const sameCoord = mk(719008, 'L', [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 0 }]);
  assert(generateShapeBetweenAnchors(sameCoord, 0, 1, P({ kind: 'arc' })).error === 'invalid_node', '两选中点重合 → invalid_node');
}

// ================= B) 自定义锚点顺序合并 =================
console.log('== B) 令牌化 / 跨排移动 / 按顺序合并');

const l1 = mk(719101, 'L', [{ x: 100, y: 150 }, { x: 200, y: 150 }, { x: 300, y: 150 }], 1000, { newCombo: true, hitSound: 4 });
const l2 = mk(719102, 'L', [{ x: 100, y: 250 }, { x: 200, y: 250 }, { x: 300, y: 250 }], 2000, { newCombo: false, hitSound: 8 });
const rows0 = initialMergeRows([l2, l1]);
assert(rows0.length === 2 && rows0[0].key === 's0' && rows0[1].key === 's1', '按 time 升序生成两排 (s0 早于 s1)');
assert(rows0[0].tokens.map(tk => [tk.id, tk.count].join(',')).join('|') === '719101:0,1|719101:1,2|719101:2,1', 'L 滑条令牌: A(1), B(2 重复), C(1)');
assert(rows0[1].tokens.map(tk => tk.sourceOrder).every(o => o === 1) && rows0[0].tokens.every(tk => tk.sourceOrder === 0), '令牌记录来源滑条 sourceOrder (颜色)');

// 红锚点重复对在令牌中合并成 count=2
{
  const b = mk(719111, 'B', [
    { x: 0, y: 0 }, { x: 30, y: 0 }, { x: 70, y: 0 }, { x: 100, y: 0 },
    { x: 100, y: 0 }, { x: 130, y: 0 }, { x: 170, y: 0 }, { x: 200, y: 0 },
  ], 1500);
  const toks = tokenizeSlider(b, 0);
  assert(toks.length === 7, `B 滑条 8 个控制点 (含红锚点对) → 7 个令牌 (实际 ${toks.length})`);
  assert(toks.map(tk => tk.count).join(',') === '1,1,1,2,1,1,1', `重复对合并为 count=2 (${toks.map(tk => tk.count).join(',')})`);
  assert(toks[3].sourcePointIndex === 3 && near(toks[3].x, 100, 1e-9), '令牌记录源控制点下标与坐标');
}

// 跨排插入: E 插到 row0 的 B 与 C 之间 → [A,B,E,C], row1 → [D,F]
let rows1 = moveTokens(rows0, ['719102:1'], 's0', 2);
assert(rows1.length === 2 && rows1[0].tokens.map(tk => tk.id).join(',') === '719101:0,719101:1,719102:1,719101:2',
  `插入到两个点之间: row0 = A,B,E,C (实际 ${rows1[0].tokens.map(tk => tk.id).join(',')})`);
assert(rows1[1].tokens.map(tk => tk.id).join(',') === '719102:0,719102:2', '从原排移走 E 后, 该排剩余 D,F 顺序不变');
assert(rowsWithout(rows1, ['719102:0', '719102:2']).length === 1, '拖走整排后预览里只剩一排');

// 把 row1 剩余的 D/F 移到 row0 末尾 → 只剩一排 [A,B,E,C,D,F]
const rows2 = moveTokens(rows1, ['719102:0', '719102:2'], 's0', 4);
assert(rows2.length === 1 && rows2[0].tokens.map(tk => tk.id).join(',') === '719101:0,719101:1,719102:1,719101:2,719102:0,719102:2',
  `只剩一排: A,B,E,C,D,F (实际 ${rows2[0].tokens.map(tk => tk.id).join(',')})`);

// 按最终令牌顺序合并
{
  const merged = buildMergedSlider(null, [l1, l2], rows2[0].tokens);
  assert(!!merged, '令牌全部在同一排 → 可合并');
  const fin = ptsOf(merged!);
  const expected: Vec2[] = [
    { x: 100, y: 150 }, { x: 200, y: 150 }, { x: 200, y: 150 }, { x: 200, y: 250 },
    { x: 200, y: 250 }, { x: 300, y: 150 }, { x: 100, y: 250 }, { x: 300, y: 250 },
  ];
  assert(fin.length === 8 && fin.every((p, i) => same(p, expected[i])),
    `合并控制点按令牌顺序展开 (A,B,B,E,E,C,D,F): ${JSON.stringify(fin.map(p => [p.x, p.y]))}`);
  assert(merged!.curveType === 'B' && merged!.slides === 1 && merged!.time === 1000, 'B 滑条单次折返, time = 最早选中滑条的 time');
  assert(merged!.hitSound === 4 && merged!.newCombo === true, 'hitSound/newCombo 取最早滑条');
  assert(near(merged!.length ?? 0, Math.round(sliderGeometryLength('B', expected) * 100) / 100, 0.01), 'length = 最终令牌几何全长');
  assert(merged!.id !== l1.id && merged!.id !== l2.id, '新滑条 id 独立于源滑条');
  assert(JSON.stringify(l1) === JSON.stringify(mk(719101, 'L', [{ x: 100, y: 150 }, { x: 200, y: 150 }, { x: 300, y: 150 }], 1000, { newCombo: true, hitSound: 4 })),
    '不修改源滑条 l1');
}

// 合并边界
{
  assert(buildMergedSlider(null, [l1], rows0[0].tokens) === null, '少于 2 个源滑条 → null');
  const circle: HitObject = { id: 1, type: 'circle', x: 10, y: 10, time: 100, newCombo: false, comboSkip: 0, hitSound: 0 };
  assert(buildMergedSlider(null, [l1, circle], rows0[0].tokens) === null, '含非滑条 → null');
  assert(buildMergedSlider(null, [l1, l2], [rows0[0].tokens[0], { ...rows0[0].tokens[1], sourceId: 999999 }]) === null, '令牌来源不属于选中滑条 → null');
  assert(buildMergedSlider(null, [l1, l2], [rows0[0].tokens[0]]) === null, '单个令牌 → null');
  const sameA = mk(719121, 'L', [{ x: 0, y: 0 }, { x: 100, y: 0 }], 3000);
  const sameB = mk(719122, 'L', [{ x: 0, y: 0 }, { x: 100, y: 0 }], 4000);
  const tA = tokenizeSlider(sameA, 0), tB = tokenizeSlider(sameB, 1);
  assert(buildMergedSlider(null, [sameA, sameB], [tA[0], tB[0]]) === null, '全部令牌同坐标 (长度 ≈0) → null');
}

// 无变化移动 / 空输入
{
  const sameRows = moveTokens(rows0, [], 's0', 0);
  assert(sameRows !== rows0 && sameRows[0].tokens.map(tk => tk.id).join(',') === rows0[0].tokens.map(tk => tk.id).join(','), '空 ids 移动不改变内容');
  const unknown = moveTokens(rows0, ['unknown'], 's0', 0);
  assert(unknown[0].tokens.length === 3 && unknown[1].tokens.length === 3, '未知令牌 id 不改变排内容');
}

// 令牌顺序可以任意: 把 l2 的 E 放到最前
{
  const front = buildMergedSlider(null, [l1, l2], [rows0[1].tokens[1], ...rows0[0].tokens, ...rows0[1].tokens.filter((_, i) => i !== 1)]);
  assert(!!front, '任意令牌顺序可合并');
  const fin = ptsOf(front!);
  assert(same(fin[0], { x: 200, y: 250 }) && same(fin[1], { x: 200, y: 250 }) && same(fin[2], { x: 100, y: 150 }),
    'E 的重复点对排在最前成为新滑条头, 后接 A...');
  assert(front!.time === 1000, 'time 仍取最早源滑条 (顺序变化不改变 time)');
}

if (failures) { console.error(`v719 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v719 tests.ts: 全部断言通过');
