// v690 纯函数断言:
//   A) 在选中控制点后插入圆弧环 / 正多边形环 — 前后所有原始控制点按顺序保留, 返回 B 滑条, 圆环带白色大小手柄
//   B) 现有「多边形生成」的滑块输出 — 闭合多边形滑条 (经过全部顶点并回到首点), 原单点输出保持不变
import { generateShapeAfterNode, circleLoopPoints, DEFAULT_SHAPE_GEN_PARAMS, SHAPE_GEN_LIMITS, type ShapeGenParams } from '../../src/osu/convert/shapeGen';
import { computePolygon, DEFAULT_POLYGON_PARAMS, DEFAULT_POLYGON_DIALOG_PARAMS } from '../../src/osu/convert/polygon';
import { sliderGeometryLength, SliderPath, parseBSplineType } from '../../src/osu/sliderPath';
import type { Beatmap, HitObject, TimingPoint, Vec2 } from '../../src/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const same = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
const ptsOf = (o: HitObject): Vec2[] => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
const P = (patch: Partial<ShapeGenParams> = {}): ShapeGenParams => ({ ...DEFAULT_SHAPE_GEN_PARAMS, ...patch });
/** 是否按顺序包含原控制点 (子序列, 坐标相等) */
function hasSubsequence(all: Vec2[], sub: Vec2[]): boolean {
  let j = 0;
  for (const p of all) if (j < sub.length && same(p, sub[j])) j++;
  return j === sub.length;
}
/** 某点是否不与相邻同坐标 (白点, 非红锚点重复对) */
function isWhite(pts: Vec2[], i: number): boolean {
  return (i === 0 || !same(pts[i], pts[i - 1])) && (i === pts.length - 1 || !same(pts[i], pts[i + 1]));
}

// ---------- 圆弧: B 滑条中段红锚点 ----------
{
  const origPts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 100 }];
  const o: HitObject = { id: 690001, type: 'slider', x: 0, y: 0, time: 1000, curveType: 'B', curvePoints: origPts.slice(1), slides: 1, length: 0, newCombo: false, comboSkip: 0, hitSound: 0 };
  o.length = sliderGeometryLength('B', origPts);
  const originalSnapshot = JSON.stringify(o);
  const r = generateShapeAfterNode(o, 1, P({ kind: 'arc', radius: 30, direction: 1 })); // 选红锚点对第一个
  assert(!!r.object && !r.error, `B 滑条红锚点后可生成圆弧 (${r.error})`);
  assert(JSON.stringify(o) === originalSnapshot, '不修改原滑条入参');
  assert(r.object!.curveType === 'B' && r.object!.id !== o.id, '结果是 B 曲线新物件 (applyConversion 替换用)');
  const fin = ptsOf(r.object!);
  assert(hasSubsequence(fin, origPts), '原滑条全部控制点 (头/红锚点/H 后缀) 按顺序保留');
  assert(isWhite(fin, r.handleIndex!) && r.handleIndex !== null, '大小手柄是白色控制点 (非红锚点重复对)');
  const start = fin[2]; // ins = 2 (红锚点对末尾)
  assert(near(Math.hypot(fin[r.handleIndex!].x - start.x, fin[r.handleIndex!].y - start.y), 60, 0.5), `手柄位于圆的对面 (距选点 2R=60, 实际 ${Math.hypot(fin[r.handleIndex!].x - start.x, fin[r.handleIndex!].y - start.y).toFixed(2)})`);
  assert(near(fin[r.handleIndex!].x, 100, 0.5) && near(fin[r.handleIndex!].y, 60, 0.5), `顺时针 (向右行进): 圆心在下, 手柄在 (100,60) (实际 ${fin[r.handleIndex!].x.toFixed(1)},${fin[r.handleIndex!].y.toFixed(1)})`);
  const oldGeo = sliderGeometryLength('B', origPts);
  assert(near(r.object!.length ?? 0, sliderGeometryLength('B', fin), 0.01), 'length = 新几何全长');
  const added = (r.object!.length ?? 0) - oldGeo;
  assert(Math.abs(added - 2 * Math.PI * 30) < 2, `新增长度约为整圆周长 2πR (实际 +${added.toFixed(2)}, 期望 ~188.50)`);
  assert(r.insertedPoints === 8, `插入 7 个环控制点 + 1 个后缀分段重复点 (inserted=${r.insertedPoints})`);

  // 方向反转: 圆心/手柄到另一侧
  const left = generateShapeAfterNode(o, 2, P({ kind: 'arc', radius: 30, direction: -1 }));
  assert(!!left.object, '选红锚点对第二个同样可生成');
  const lfin = ptsOf(left.object!);
  assert(near(lfin[left.handleIndex!].y, -60, 0.5) && near(lfin[left.handleIndex!].x, 100, 0.5), '逆时针: 手柄在另一侧 (100,-60)');
  // 圆弧的圆心角比: 采样验证近似圆形 (径向误差 < 1.5% R)
  const loop = circleLoopPoints({ x: 100, y: 0 }, 0, 30, 1);
  const cx = 100, cy = 30; // 向右行进/顺时针 => 圆心在下方
  let maxRel = 0;
  for (const pt of SliderPath.computeRawPath('B', loop)) maxRel = Math.max(maxRel, Math.abs(Math.hypot(pt.x - cx, pt.y - cy) - 30) / 30);
  assert(maxRel < 0.015, `圆环近似半径误差 < 1.5% (实际 ${(maxRel * 100).toFixed(2)}%)`);
}

// ---------- 正多边形: 同样保留前缀与后缀, 顶点闭合 ----------
{
  const origPts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 100 }];
  const o: HitObject = { id: 690002, type: 'slider', x: 0, y: 0, time: 1000, curveType: 'B', curvePoints: origPts.slice(1), slides: 1, length: sliderGeometryLength('B', origPts), newCombo: false, comboSkip: 0, hitSound: 0 };
  const r = generateShapeAfterNode(o, 1, P({ kind: 'polygon', sides: 4, radius: 40, direction: 1 }));
  assert(!!r.object && !r.error, `正多边形可生成 (${r.error})`);
  assert(r.handleIndex === null, '正多边形不额外产生白点手柄 (顶点为红锚点)');
  const fin = ptsOf(r.object!);
  assert(hasSubsequence(fin, origPts), '多边形插入后原控制点按顺序保留');
  // 插入环的边界坐标: 在 [ins..] 之后的 ctrl
  const ins = 2;
  const loopLen = 8; // [P, V1,V1, V2,V2, V3,V3, P]
  const loop = fin.slice(ins + 1, ins + 1 + loopLen);
  assert(loop.length === loopLen, '4 边形环控制点数量 = 8 (含红锚点重复对)');
  const verts = [loop[0], loop[2], loop[4], loop[6]];
  const exp = [{ x: 100, y: 0 }, { x: 156.5685, y: 0 }, { x: 156.5685, y: 56.5685 }, { x: 100, y: 56.5685 }];
  assert(verts.every((v, i) => Math.hypot(v.x - exp[i].x, v.y - exp[i].y) < 0.01), '正四边形顶点位置正确 (边长 40√2, 从选点向行进方向展开)');
  assert(same(loop[0], loop[loop.length - 1]), '多边形环闭合回到选中点');
  assert(same(loop[7], loop[0]), '闭合点与起点同坐标');
  assert(!isWhite(loop, 2) && !isWhite(loop, 4) && !isWhite(loop, 6), '各转角为红锚点 (重复对)');
  // 星形隔点
  const star = generateShapeAfterNode(o, 1, P({ kind: 'polygon', sides: 5, radius: 40, direction: 1, star: true, starStep: 1 }));
  assert(!!star.object, 'n 角星可生成');
  const st = ptsOf(star.object!).slice(ins + 1, ins + 1 + 10);
  assert(same(st[0], st[st.length - 1]), '星形环同样闭合回选中点');
  assert(Math.hypot(st[2].x - 100, st[2].y - 0) > 1, '星形第一跳到非相邻顶点 (隔点有效)');
  const added = (star.object!.length ?? 0) - sliderGeometryLength('B', origPts);
  assert(added > 50, `星形增加了几何长度 (${added.toFixed(1)}px)`);
}

// ---------- L 直线滑条: 先保形转 B, 前后点保留 (含点后仍有 suffix) ----------
{
  const origPts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }];
  const o: HitObject = { id: 690003, type: 'slider', x: 0, y: 0, time: 1000, curveType: 'L', curvePoints: [{ x: 100, y: 0 }, { x: 200, y: 0 }], slides: 1, length: 200, newCombo: false, comboSkip: 0, hitSound: 0 };
  const r = generateShapeAfterNode(o, 1, P({ kind: 'arc', radius: 20 }));
  assert(!!r.object && r.object.curveType === 'B', 'L 滑条中间点插入圆弧后转 B 保留全部点');
  const fin = ptsOf(r.object!);
  assert(hasSubsequence(fin, origPts), 'L 的 H/P1/P2 仍按顺序保留');
  assert(near(r.object!.length ?? 0, 200 + 2 * Math.PI * 20, 2), 'L 的原长 + 圆周长');
  const lstart = generateShapeAfterNode(o, 0, P({ kind: 'polygon', sides: 3, radius: 30 }));
  assert(!!lstart.object && hasSubsequence(ptsOf(lstart.object!), origPts), '选头点插入也可行 (后缀 H→P1→P2 保留)');
}

// ---------- P 圆弧滑条的中间白点: 在弧上分割出新边界后插入 (原弧两端保留) ----------
{
  const origPts = [{ x: 100, y: 100 }, { x: 150, y: 50 }, { x: 200, y: 100 }];
  const o: HitObject = { id: 690004, type: 'slider', x: 100, y: 100, time: 1000, curveType: 'P', curvePoints: [{ x: 150, y: 50 }, { x: 200, y: 100 }], slides: 1, length: 0, newCombo: false, comboSkip: 0, hitSound: 0 };
  o.length = sliderGeometryLength('P', origPts);
  const r = generateShapeAfterNode(o, 1, P({ kind: 'arc', radius: 15 }));
  assert(!!r.object && !r.error, `P 圆弧中间白点可插入 (${r.error})`);
  const fin = ptsOf(r.object!);
  assert(near(fin[0].x, 100, 0.01) && near(fin[0].y, 100, 0.01) && near(fin[fin.length - 1].x, 200, 0.01) && near(fin[fin.length - 1].y, 100, 0.01), 'P 的首尾端点保留');
  assert(fin.some(p => Math.hypot(p.x - 150, p.y - 50) < 0.01), '分割边界落在选中的中间白点处 (150,50)');
  assert(r.object!.curveType === 'B', 'P 弧段转 B 以便混入圆环');
  assert((r.object!.length ?? 0) > o.length, '插入圆环后总路径变长');
}

// ---------- 边界/错误 ----------
{
  const o: HitObject = { id: 690005, type: 'slider', x: 0, y: 0, time: 1000, curveType: 'L', curvePoints: [{ x: 100, y: 0 }], slides: 1, length: 100, newCombo: false, comboSkip: 0, hitSound: 0 };
  assert(generateShapeAfterNode(o, 9, P()).error === 'invalid_node', '越界节点 => invalid_node');
  assert(generateShapeAfterNode(o, 0, P({ radius: 1 })).error === 'invalid_params', '半径低于下限 => invalid_params');
  assert(generateShapeAfterNode(o, 0, P({ kind: 'polygon', sides: 40 })).error === 'invalid_params', '边数越界 => invalid_params');
  const b4: HitObject = { ...o, id: 6, curveType: 'B4', curvePoints: [{ x: 30, y: 30 }, { x: 100, y: 0 }] };
  assert(parseBSplineType(b4.curveType) !== null && generateShapeAfterNode(b4, 1, P()).error === 'bspline', 'B4 明确报错 (不静默损坏)');
  assert(SHAPE_GEN_LIMITS.radius[0] === 5 && SHAPE_GEN_LIMITS.sides[1] === 32, '参数范围常量');
  // 无 suffix (选中末点) 时不再多写一个重复尾点
  const last = generateShapeAfterNode(o, 1, P({ kind: 'polygon', sides: 3, radius: 20 }));
  assert(!!last.object && last.insertedPoints === 6, `选中尾点: 只插环 (3 边 → 6 控制点, 实际 ${last.insertedPoints})`);
  assert(same(ptsOf(last.object!)[ptsOf(last.object!).length - 1], { x: 100, y: 0 }) && last.object!.curvePoints!.length === ptsOf(last.object!).length - 1, '尾点闭合环后结束');
}

// ---------- 现有「多边形生成」: v690 slider 输出 ----------
const tp: TimingPoint = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
const bm: Beatmap = { hitObjects: [], timingPoints: [tp], difficulty: { sliderMultiplier: 1.4 }, editor: {}, general: {}, metadata: {} } as unknown as Beatmap;
{
  assert(!DEFAULT_POLYGON_PARAMS.slider, '纯默认仍输出单点 (旧调用/旧测试/ l azer 语义不变)');
  assert(DEFAULT_POLYGON_DIALOG_PARAMS.slider === true, '弹窗默认输出多边形滑条 (用户反馈: 生成多边形滑条)');
  const circles = computePolygon(bm, 2500, 4, { ...DEFAULT_POLYGON_PARAMS, vertices: 4 });
  assert(circles.objects.length === 4 && circles.objects.every(o => o.type === 'circle'), '未开启 slider: 原 4 个单点保持');
  const r = computePolygon(bm, 2500, 4, { ...DEFAULT_POLYGON_DIALOG_PARAMS, vertices: 4, repeats: 1, distanceSnap: 1 });
  assert(r.objects.length === 1 && r.objects[0].type === 'slider', 'slider 输出: 只生成 1 条滑条');
  const s = r.objects[0];
  assert(s.curveType === 'B' && s.slides === 1 && s.time === 2500, 'B 类型, 单次折返, 时间=首个顶点时间');
  // 4 边形: chord = 35 px, R=24.7487; 顶点取整为 217/231/167/281 后实际边长 35.355 → 周长 141.42
  assert(near(s.length ?? 0, 4 * Math.hypot(25, 25), 0.1), `4 边形滑条长度 = 取整后周长 141.42 (实际 ${(s.length ?? 0).toFixed(2)})`);
  const cps = ptsOf(s);
  assert(cps.length === 8, `4 边形 B 控制点 8 个 (首/3 个内部红点重复对/尾, 实际 ${cps.length})`);
  assert(near(cps[0].x, 256, 1) && near(cps[0].y, 217, 1), `首顶点仍在 (256,217) (实际 ${cps[0].x},${cps[0].y})`);
  assert(same(cps[0], cps[cps.length - 1]), '多边形滑条闭合回首顶点');
  assert(cps[1].x === cps[2].x && cps[1].y === cps[2].y && cps[3].x === cps[4].x && cps[3].y === cps[4].y && cps[5].x === cps[6].x && cps[5].y === cps[6].y,
    '三个内部顶点都是红锚点重复对 (直线边)');
  // n 角星走法也走 slider
  const star = computePolygon(bm, 2500, 4, { ...DEFAULT_POLYGON_DIALOG_PARAMS, vertices: 5, repeats: 1, star: true, starStep: 1 });
  assert(star.objects.length === 1 && star.objects[0].type === 'slider' && (star.objects[0].curvePoints?.length ?? 0) > 0, 'n 角星输出同样是滑条');
  // repeats=2 → 顶点序列两圈后闭合
  const twice = computePolygon(bm, 2500, 4, { ...DEFAULT_POLYGON_DIALOG_PARAMS, vertices: 4, repeats: 2 });
  assert(near(twice.objects[0].length ?? 0, 282.84, 0.6), `圈数 2: 长度 282.84 (实际 ${(twice.objects[0].length ?? 0).toFixed(2)})`);
}

if (failures) { console.error(`v690 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v690 tests.ts: 全部断言通过');
