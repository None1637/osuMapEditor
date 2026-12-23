// v662: B4 转贝塞尔必须保留原红锚点分段。
import { convertBSplineSlidersToBezier } from '@/osu/convert/convertB4';
import type { Beatmap, HitObject } from '@/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}

const slider: HitObject = {
  id: 1, type: 'slider', x: 0, y: 0, time: 1000, hitSound: 0, newCombo: false, comboSkip: 0,
  curveType: 'B4', slides: 1, length: 200,
  // 两段近直线故意使用最容易被旧 mergeSmoothJoints 合并的形状。
  curvePoints: [{ x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 150, y: 0 }, { x: 200, y: 0 }],
};
const bm = { hitObjects: [slider] } as unknown as Beatmap;
assert(convertBSplineSlidersToBezier(bm) === 1 && slider.curveType === 'B', 'B4 已转换为 stable B');
const points = [{ x: slider.x, y: slider.y }, ...(slider.curvePoints ?? [])];
const redPairs = points.slice(1).filter((p, i) => p.x === points[i].x && p.y === points[i].y);
assert(redPairs.some(p => p.x === 100 && p.y === 0), `原 (100,0) 红锚点重复对保留（实际 ${JSON.stringify(points)}）`);
assert(slider.curvePoints!.every(p => Number.isInteger(p.x) && Number.isInteger(p.y)), '转换结果仍按 stable 规则取整');

if (failures) { console.error(`V662_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('V662_TESTS_ALL_PASSED');
