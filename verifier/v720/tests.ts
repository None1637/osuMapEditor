// v720 纯函数断言: 多排压平成预览令牌序列, 以及拖动落点插入后的预览顺序
import {
  buildMergedSlider, flattenRowTokens, initialMergeRows, moveTokens,
} from '../../src/osu/convert/mergeOrder';
import { sliderGeometryLength } from '../../src/osu/sliderPath';
import type { HitObject, Vec2 } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const ptsOf = (o: HitObject): Vec2[] => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? []).map(p => ({ x: p.x, y: p.y }))];
const mk = (id: number, pts: Vec2[], time: number): HitObject => ({
  id, type: 'slider', x: pts[0].x, y: pts[0].y, time, curveType: 'L', curvePoints: pts.slice(1).map(p => ({ x: p.x, y: p.y })),
  slides: 1, length: sliderGeometryLength('L', pts), newCombo: false, comboSkip: 0, hitSound: 0,
});
const fmt = (o: HitObject | null) => (o ? ptsOf(o).map(p => `${p.x},${p.y}`).join('|') : 'null');

const l1 = mk(720101, [{ x: 100, y: 150 }, { x: 200, y: 150 }, { x: 300, y: 150 }], 1000);
const l2 = mk(720102, [{ x: 100, y: 250 }, { x: 200, y: 250 }, { x: 300, y: 250 }], 2000);
const rows0 = initialMergeRows([l1, l2]);
assert(flattenRowTokens(rows0).map(tk => tk.id).join(',') === '720101:0,720101:1,720101:2,720102:0,720102:1,720102:2',
  'flattenRowTokens: 多排从上到下、排内从左到右压平成令牌序列');
assert(fmt(buildMergedSlider(null, [l1, l2], flattenRowTokens(rows0))) === '100,150|200,150|200,150|300,150|100,250|200,250|200,250|300,250',
  '两排未移动时的预览 = 排0全部令牌后接排1全部令牌 (A,B,B,C,D,E,E,F)');

// 拖动 E 到 row0 的 A 与 B 之间 → 预览立即变成 A,E,E,B,B,C,D,F
const rows1 = moveTokens(rows0, ['720102:1'], 's0', 1);
assert(rows1.length === 2 && rows1[0].tokens.map(tk => tk.id).join(',') === '720101:0,720102:1,720101:1,720101:2',
  '拖入 A/B 之间: row0 = A,E,B,C, row1 = D,F');
assert(flattenRowTokens(rows1).map(tk => tk.id).join(',') === '720101:0,720102:1,720101:1,720101:2,720102:0,720102:2',
  '落点预览令牌顺序 = A,E,B,C,D,F');
assert(fmt(buildMergedSlider(null, [l1, l2], flattenRowTokens(rows1))) === '100,150|200,250|200,250|200,150|200,150|300,150|100,250|300,250',
  '两排时预览形状 = A,E,E,B,B,C,D,F (E 的重复点对被保留)');

// 再把 E 从 row0 拖到 B 与 C 之间 → A,B,E,C + D,F
const rows2 = moveTokens(rows1, ['720102:1'], 's0', 2);
assert(fmt(buildMergedSlider(null, [l1, l2], flattenRowTokens(rows2))) === '100,150|200,150|200,150|200,250|200,250|300,150|100,250|300,250',
  '再次拖动预览 = A,B,B,E,E,C,D,F');
assert(flattenRowTokens(rows2).map(tk => tk.id).join(',') === '720101:0,720101:1,720102:1,720101:2,720102:0,720102:2',
  '第二次落点后令牌顺序 = A,B,E,C,D,F');

// 框选组 D,F 拖到 row0 的 A 与 B 之间 → 只剩一排 [A,D,F,B,E,C]
const rows3 = moveTokens(rows2, ['720102:0', '720102:2'], 's0', 1);
assert(rows3.length === 1 && rows3[0].tokens.map(tk => tk.id).join(',') === '720101:0,720102:0,720102:2,720101:1,720102:1,720101:2',
  '组拖入 A/B 之间后只剩一排: A,D,F,B,E,C');
assert(fmt(buildMergedSlider(null, [l1, l2], flattenRowTokens(rows3))) === '100,150|100,250|300,250|200,150|200,150|200,250|200,250|300,150',
  '只剩一排时预览 = 最终合并对象 A,D,F,B,B,E,E,C');
assert(fmt(buildMergedSlider(null, [l1, l2], flattenRowTokens(rows0))) !== fmt(buildMergedSlider(null, [l1, l2], flattenRowTokens(rows3))),
  '拖动前后预览形状确定会变化 (全程实时预览有内容)');

if (failures) { console.error(`v720 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v720 tests.ts: 全部断言通过');
