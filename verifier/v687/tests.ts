// v687 (v691 修正后) 纯函数断言: 批量复制「同时缩放滑条」勾选框门控
import { computeDuplicate, computeDuplicateScaleTiming, DEFAULT_DUPLICATE_PARAMS, type DuplicateParams } from '../../src/osu/duplicate';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const tp: TimingPoint = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
const bm: Beatmap = { hitObjects: [], timingPoints: [tp], difficulty: { sliderMultiplier: 1.0 }, editor: {}, general: {}, metadata: {} } as unknown as Beatmap;
const P = (patch: Partial<DuplicateParams>): DuplicateParams => ({ ...DEFAULT_DUPLICATE_PARAMS, ...patch });
const line = (x: number, y: number, cps: { x: number; y: number }[], length: number, curveType = 'L'): HitObject => ({
  id: 1, type: 'slider', x, y, time: 1000, curveType, curvePoints: cps, slides: 1, length, newCombo: false, comboSkip: 0, hitSound: 0,
});

{
  // 用户截图场景: scale 2.544, 未勾「同时缩放滑条」→ 滑条几何保持不变; 勾选后才缩放 + 补绿线
  const objs = [line(256, 192, [{ x: 356, y: 192 }], 100)];
  const out = computeDuplicate(bm, objs, 'playfield', P({ count: 1, intervalBeats: 1, rotateDeg: 27, scalePerCopy: 2.544, scaleSlidersGreenLines: false }));
  assert(out.length === 1 && out[0].x === 256 && out[0].y === 192, '未勾选: 滑条旋转+平移但仍不缩放 (頭在錨點)');
  // 旋转 27° 仍会绕锚点转动尾部 (只旋转不平移), 但到锚点的距离与 length 必须保持 100 (未缩放)
  const offDist = Math.hypot(out[0].curvePoints![0].x - 256, out[0].curvePoints![0].y - 192);
  assert(Math.abs(offDist - 100) < 1 && out[0].length === 100, `未勾选: 尾部只旋转不缩放, 距锚点约 100 (坐标取整后 ${offDist.toFixed(2)}), length 100`);
  const s = 1 + 2.544;
  const on = computeDuplicate(bm, objs, 'playfield', P({ count: 1, intervalBeats: 1, rotateDeg: 27, scalePerCopy: 2.544, scaleSlidersGreenLines: true }));
  assert(Math.round(on[0].curvePoints![0].x) === Math.round(256 + 100 * s * Math.cos(27 * Math.PI / 180)), '勾选: 控制点按 3.544x 旋转缩放');
  assert(near(on[0].length ?? 0, 100 * s, 0.02), `勾选: length 同步 3.544x (${on[0].length})`);
  assert(computeDuplicateScaleTiming(bm, objs, P({ count: 1, intervalBeats: 1, scalePerCopy: 2.544, scaleSlidersGreenLines: false }), []).length === 0, '未勾选: 不生成补偿绿线');
  assert(computeDuplicateScaleTiming(bm, objs, P({ count: 1, intervalBeats: 1, scalePerCopy: 2.544, scaleSlidersGreenLines: true }), []).length === 2, '勾选: 生成头尾补偿绿线');
}

{
  // 圆点/单点与滑条分开: 单点始终受缩放/份 影响 (原 v116 语义)
  const objs = [{ id: 91, type: 'circle', x: 200, y: 192, time: 1000, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject];
  const out = computeDuplicate(bm, objs, 'playfield', P({ count: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: false }));
  assert(Math.round(out[0].x) === 194, `单点不受滑条勾选框影响, 仍按 1.1x 缩放 (${out[0].x})`);
  // 同上: 锚点在 (256,192), x=200 -> 194
  assert(out[0].type === 'circle', '单点类型保持');
}

{
  // 勾选后的曲线滑条: 全部控制点与 length 同步缩放; 不勾选全部原样
  const objs = [line(100, 100, [{ x: 150, y: 50 }, { x: 200, y: 150 }, { x: 250, y: 100 }], 300, 'B')];
  const off = computeDuplicate(bm, objs, 'playfield', P({ count: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: false }));
  assert(off[0].x === 100 && off[0].curvePoints!.every((p, i) => p.x === objs[0].curvePoints![i].x && p.y === objs[0].curvePoints![i].y) && off[0].length === 300, '未勾选: B 滑条完全原样');
  const on = computeDuplicate(bm, objs, 'playfield', P({ count: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: true }));
  assert(on[0].x === 84 && on[0].y === 91 && on[0].curvePoints![0].x === 139 && on[0].curvePoints![0].y === 36, '勾选: B 滑条头/控制点按 1.1x 缩放');
  assert(near(on[0].length ?? 0, 330, 0.03), '勾选: 曲线滑条 length 同步缩放');
}

if (failures) { console.error(`v687 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v687 tests.ts: 全部断言通过');
