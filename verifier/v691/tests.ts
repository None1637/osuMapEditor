// v691 纯函数断言: 批量复制「同時縮放滑條」勾选框 (用户更正 v687 的始终缩放)
import { computeDuplicate, computeDuplicateScaleTiming, DEFAULT_DUPLICATE_PARAMS, type DuplicateParams } from '../../src/osu/duplicate';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const near = (a: number, b: number, eps = 0.03) => Math.abs(a - b) <= eps;
const tp: TimingPoint = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
const bm: Beatmap = { hitObjects: [], timingPoints: [tp], difficulty: { sliderMultiplier: 1.0 }, editor: {}, general: {}, metadata: {} } as unknown as Beatmap;
const P = (patch: Partial<DuplicateParams>): DuplicateParams => ({ ...DEFAULT_DUPLICATE_PARAMS, ...patch });
const slider: HitObject = { id: 1, type: 'slider', x: 256, y: 192, time: 1000, curveType: 'L', curvePoints: [{ x: 356, y: 192 }], slides: 1, length: 100, newCombo: false, comboSkip: 0, hitSound: 0 };

assert(DEFAULT_DUPLICATE_PARAMS.scaleSlidersGreenLines === false, '默认不勾选「同时缩放滑条」');

const off = computeDuplicate(bm, [slider], 'playfield', P({ count: 1, scalePerCopy: 2.544, scaleSlidersGreenLines: false }));
assert(off[0].x === 256 && off[0].curvePoints![0].x === 356 && off[0].length === 100, '未勾选: 缩放/份 不影响滑条几何与长度 (仍只旋转/平移)');

const on = computeDuplicate(bm, [slider], 'playfield', P({ count: 1, scalePerCopy: 2.544, scaleSlidersGreenLines: true }));
assert(off[0].curvePoints![0].x !== on[0].curvePoints![0].x && near(on[0].length ?? 0, 100 * 3.544), '勾选: 滑条控制点与长度同步按 3.544x 缩放');
assert(computeDuplicateScaleTiming(bm, [slider], P({ count: 1, scalePerCopy: 2.544, scaleSlidersGreenLines: false }), []).length === 0, '未勾选: 不生成补偿绿线');
assert(computeDuplicateScaleTiming(bm, [slider], P({ count: 1, scalePerCopy: 2.544, scaleSlidersGreenLines: true }), []).length === 2, '勾选: 同时生成头/尾补偿绿线以保持时长');

const circle: HitObject = { id: 2, type: 'circle', x: 200, y: 192, time: 1000, newCombo: false, comboSkip: 0, hitSound: 0 };
const cOff = computeDuplicate(bm, [circle], 'playfield', P({ count: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: false }));
assert(cOff[0].x === 194, '单点不受「同时缩放滑条」勾选框影响, 仍按缩放/份 缩放');

if (failures) { console.error(`v691 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v691 tests.ts: 全部断言通过');
