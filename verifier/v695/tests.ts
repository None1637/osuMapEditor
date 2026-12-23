// v695 纯函数断言: 批量复制「缩放/份」支持等比(连乘, 默认) / 等差(线性) 两种模式
import { computeDuplicate, computeDuplicateScaleTiming, duplicateCopyScale, DEFAULT_DUPLICATE_PARAMS, type DuplicateParams } from '../../src/osu/duplicate';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;
const tp: TimingPoint = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
const bm: Beatmap = { hitObjects: [], timingPoints: [tp], difficulty: { sliderMultiplier: 1.0 }, editor: {}, general: {}, metadata: {} } as unknown as Beatmap;
const P = (patch: Partial<DuplicateParams>): DuplicateParams => ({ ...DEFAULT_DUPLICATE_PARAMS, ...patch });
const slider: HitObject = { id: 1, type: 'slider', x: 256, y: 192, time: 1000, curveType: 'L', curvePoints: [{ x: 356, y: 192 }], slides: 1, length: 100, newCombo: false, comboSkip: 0, hitSound: 0 };

{
  assert(DEFAULT_DUPLICATE_PARAMS.scaleMode === 'geometric', '默认缩放模式 = 等比 geometric');
  // 等比 (v694): -0.5 => 0.5/0.25/0.125; +0.1 => 1.1/1.21/1.331
  assert(duplicateCopyScale(-0.5, 1) === 0.5 && duplicateCopyScale(-0.5, 2) === 0.25 && duplicateCopyScale(-0.5, 3) === 0.125, '等比 -0.5: 0.5/0.25/0.125');
  assert(near(duplicateCopyScale(0.1, 2, 'geometric'), 1.21, 1e-12), '等比 +0.1: 第2份 1.21x');
  // 等差 (v116 旧公式): -0.5 => 0.5, 1-1=0→钳 0.1, 1-1.5→钳0.1; +0.1 => 1.1/1.2/1.3
  assert(duplicateCopyScale(-0.5, 1, 'arithmetic') === 0.5 && duplicateCopyScale(-0.5, 2, 'arithmetic') === 0.1 && duplicateCopyScale(-0.5, 3, 'arithmetic') === 0.1, '等差 -0.5: 0.5/0.1(钳制)/0.1');
  assert(near(duplicateCopyScale(0.1, 2, 'arithmetic'), 1.2, 1e-12) && near(duplicateCopyScale(0.1, 3, 'arithmetic'), 1.3, 1e-12), '等差 +0.1: 1.1/1.2/1.3');
  assert(duplicateCopyScale(0, 2, 'geometric') === 1 && duplicateCopyScale(0, 2, 'arithmetic') === 1, '缩放/份=0 两种模式都 1x');
}

{
  // 同一参数 (-0.5) 下两模式的滑条长度/尾部: 等比 50/25; 等差 50/10
  const geo = computeDuplicate(bm, [slider], 'playfield', P({ count: 2, scalePerCopy: -0.5, scaleMode: 'geometric', scaleSlidersGreenLines: true }));
  const ari = computeDuplicate(bm, [slider], 'playfield', P({ count: 2, scalePerCopy: -0.5, scaleMode: 'arithmetic', scaleSlidersGreenLines: true }));
  assert(near(geo[0].length ?? 0, 50, 0.01) && near(geo[1].length ?? 0, 25, 0.01) && near(geo[1].curvePoints![0].x, 281, 0.01), '等比模式: 第1份长50/尾306, 第2份长25/尾281');
  assert(near(ari[0].length ?? 0, 50, 0.01) && near(ari[1].length ?? 0, 10, 0.01) && near(ari[1].curvePoints![0].x, 266, 0.01), '等差模式: 第1份长50/尾306, 第2份长10/尾266');
  assert(geo[0].curvePoints![0].x === ari[0].curvePoints![0].x, '第1份两模式相同 (0.5x)');
  assert(geo[1].curvePoints![0].x !== ari[1].curvePoints![0].x, '第2份两模式不同 (0.25x vs 0.1x)');
}

{
  // 未传 scaleMode (旧调用/旧存档但直接构造) 默认等比; 传 arithmetic 才线性
  const def = computeDuplicate(bm, [slider], 'playfield', { ...DEFAULT_DUPLICATE_PARAMS, count: 2, scalePerCopy: -0.5, scaleMode: undefined, scaleSlidersGreenLines: true });
  assert(near(def[1].length ?? 0, 25, 0.01), '省略 scaleMode 时默认等比 (第2份长25)');
  const tcAri = computeDuplicateScaleTiming(bm, [slider], P({ count: 2, intervalBeats: 4, scalePerCopy: -0.5, scaleMode: 'arithmetic', scaleSlidersGreenLines: true }), []);
  const hAri2 = tcAri.find(g => g.time === 5000);
  assert(!!hAri2 && near(hAri2.beatLength, -100 / 0.1, 0.01), `等差模式补偿绿线同口径: 第2份头 SV=0.1x (beatLength=-1000, 实际 ${hAri2?.beatLength})`);
  assert(tcAri.filter(g => near(g.beatLength, -100, 0.01)).length === 2, '等差模式两份尾仍还原 SV=1 (时长保持)');
  const tcGeo = computeDuplicateScaleTiming(bm, [slider], P({ count: 2, intervalBeats: 4, scalePerCopy: -0.5, scaleMode: 'geometric', scaleSlidersGreenLines: true }), []);
  const hGeo2 = tcGeo.find(g => g.time === 5000);
  assert(!!hGeo2 && near(hGeo2.beatLength, -100 / 0.25, 0.01), '等比模式第2份头 SV=0.25x (beatLength=-400)');
}

if (failures) { console.error(`v695 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v695 tests.ts: 全部断言通过');
