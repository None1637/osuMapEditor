// v704 纯函数断言: 正多边形两锚点直线距离作为边长
import { shapeAnchorPairLength, generateShapeAfterNode } from '../../src/osu/convert/shapeGen';
import type { HitObject } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;

const slider: HitObject = {
  id: 704001, type: 'slider', x: 100, y: 120, time: 1000, curveType: 'L',
  curvePoints: [{ x: 160, y: 120 }, { x: 100, y: 220 }], slides: 1, length: 200,
  newCombo: false, comboSkip: 0, hitSound: 0,
};
const d = 100;
assert(near(shapeAnchorPairLength(slider, 0, 2) ?? 0, d, 1e-9), '锚点 0→2 的直线距离 = 100');
assert(near(shapeAnchorPairLength(slider, 2, 0) ?? 0, d, 1e-9), '两锚点距离与选择顺序无关');
assert(shapeAnchorPairLength(slider, 0, 0) === null && shapeAnchorPairLength(slider, 0, 99) === null, '同点/越界锚点无效');

const out = generateShapeAfterNode(slider, 0, {
  kind: 'polygon', radius: 60, sides: 4, star: false, starStep: 1, direction: 1, rotate: 0,
}, { useAnchorEdge: true, useAnchorPair: [0, 2] });
assert(!!out.object && out.error === null, '两锚点多边形可生成');
// 边长=d 的正方形周长为 4d; 插入后接回原 L 形态后缀 (0→(160,120)→(100,220) 的几何长度 d + √(60²+100²))
const origSuffixGeo = Math.hypot(60, 0) + Math.hypot(60, 100);
assert(out.object !== null && near(out.object.length ?? 0, 4 * d + origSuffixGeo, 1.5),
  `生成图形总长 = 正方形 4×d + 原后缀 ${origSuffixGeo.toFixed(2)} (实际 ${out.object?.length?.toFixed(2)})`);
const bad = generateShapeAfterNode(slider, 0, {
  kind: 'polygon', radius: 60, sides: 4, star: false, starStep: 1, direction: 1, rotate: 0,
}, { useAnchorEdge: true, useAnchorPair: [0, 0] });
assert(bad.object === null && bad.error === 'invalid_node', '两锚点无效直接报 invalid_node, 不退回单锚点尺寸');

if (failures) { console.error(`v704 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v704 tests.ts: 全部断言通过');
