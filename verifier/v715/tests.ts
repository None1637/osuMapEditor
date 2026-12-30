// v715 纯函数断言:
//   applyAlignmentEnds 只对齐物件尾 (滑条尾 / 转盘尾), 不移动物件起点与 timing 点时间.
import { analyzeAlignment, analyzeAlignmentEnds, applyAlignmentEnds, sliderTailTime } from '../../src/osu/alignAll';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (s: string) => console.log('== ' + s);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const tp = (time: number, beatLength: number, uninherited = true): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited, effects: 0,
});
const mkSlider = (id: number, time: number, length: number, slides = 1) => ({
  id, type: 'slider', x: 100, y: 100, time, curvePoints: [{ x: 400, y: 100 }], curveType: 'L', length, slides,
  newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkCircle = (id: number, time: number) => ({
  id, type: 'circle', x: 100, y: 100, time, newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkSpinner = (id: number, time: number, endTime: number) => ({
  id, type: 'spinner', x: 100, y: 100, time, endTime, newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkBm = (timingPoints: TimingPoint[], hitObjects: HitObject[]): Beatmap => ({
  timingPoints, hitObjects,
  difficulty: { hp: 5, cs: 4, od: 5, ar: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 0.8, beatDivisor: 16, gridSize: 32, timelineZoom: 3.8, bookmarks: [] },
  general: { audioFilename: 'audio.mp3', previewTime: 0, background: '' },
  metadata: { title: 'Align Ends', artist: 'a', creator: 'c', version: 'v715', source: '', tags: [] },
  colors: { combos: [] },
} as unknown as Beatmap);
const greens = (bm: Beatmap) => bm.timingPoints.filter(p => !p.uninherited);
const greenAt = (bm: Beatmap, time: number) => greens(bm).find(p => near(p.time, time, 1e-6));
const dataSnapshot = (bm: Beatmap) => JSON.stringify({
  o: bm.hitObjects.map(o => [o.id, o.time, o.endTime, o.length, o.slides]),
  t: bm.timingPoints.map(p => [p.time, p.beatLength, p.uninherited]),
});

section('v715: 只对齐滑条尾/转盘尾; 不动物件起点、红线与既有绿线时间');
{
  const bm = mkBm([tp(0, 480), tp(100, -50, false)], [
    mkCircle(715001, 1003), mkSlider(715002, 1016, 320), mkSpinner(715003, 1998, 3001),
  ]);
  const tailBefore = sliderTailTime(bm, bm.hitObjects[1]!);
  assert(near(tailBefore, 1564.571428571429), `吸附前滑条自然尾 ${tailBefore.toFixed(4)}`);
  const r0 = analyzeAlignmentEnds(bm, 16);
  assert(r0.objects === 0 && r0.spinnerEnds === 1 && r0.sliders === 1 && !r0.aligned,
    `尾部检测: ${JSON.stringify(r0)}`);
  const before = dataSnapshot(bm);
  const c = applyAlignmentEnds(bm, 16);
  assert(c.objects === 0 && c.spinnerEnds === 1 && c.sliders === 1 && c.greenLines === 1, `applyAlignmentEnds 计数: ${JSON.stringify(c)}`);
  const [circle, slider, spinner] = bm.hitObjects;
  assert(near(circle!.time, 1003) && near(slider!.time, 1016) && near(spinner!.time, 1998),
    `物件起点全部保持: circle=${circle!.time} slider=${slider!.time} spinner=${spinner!.time}`);
  assert(near(sliderTailTime(bm, slider!), 1560) && near(slider!.length, 320),
    `滑条尾对齐 1560, 长度仍 320 (实际 ${sliderTailTime(bm, slider!)} / ${slider!.length})`);
  assert(near(spinner!.endTime!, 3000), `转盘终点对齐 3000 (实际 ${spinner!.endTime})`);
  assert(JSON.stringify(bm.timingPoints.map(p => [p.time, p.uninherited])) === JSON.stringify([[0, true], [100, false], [1016, false]]),
    `红线/原绿线时间不动, 新绿线写在滑条头 1016: ${JSON.stringify(bm.timingPoints.map(p => [p.time, p.uninherited]))}`);
  const gOld = greenAt(bm, 100);
  const gNew = greenAt(bm, 1016);
  assert(!!gOld && near(gOld.beatLength, -50), '之前 100 的绿线保持 SVG 2.0x');
  assert(!!gNew && near(gNew.beatLength, -49.58333333333333, 1e-8), `新头绿线 beatLength=${gNew?.beatLength}`);
  assert(near(sliderTailTime(bm, slider!), 1560), '新绿线 SV 使滑条尾保持 1/16 网格');
  assert(analyzeAlignmentEnds(bm, 16).aligned, `尾部检测 aligned=true (objects=${analyzeAlignmentEnds(bm, 16).objects})`);
  const full = analyzeAlignment(bm, 16);
  assert(full.objects === 3 && !full.aligned, '全量检测仍会报告 3 个起点未对齐, 新动作不移动起点');
  const snap = dataSnapshot(bm);
  const c2 = applyAlignmentEnds(bm, 16);
  assert(c2.objects === 0 && c2.spinnerEnds === 0 && c2.sliders === 0 && c2.greenLines === 0 && dataSnapshot(bm) === snap,
    '重复执行不改数据 (幂等)');
  assert(snap !== before, '第一次执行确实修改了尾部');
}

section('v715: 滑条头已有绿线时不迁移绿线时间 (起点未动)');
{
  const bm = mkBm([tp(0, 480), tp(1016, -100, false)], [mkSlider(715011, 1016, 300)]);
  const c = applyAlignmentEnds(bm, 16);
  const o = bm.hitObjects[0]!;
  assert(near(o.time, 1016), `滑条头保持 1016 (实际 ${o.time})`);
  assert(greens(bm).length === 1 && near(greens(bm)[0]!.time, 1016),
    `头绿线时间保持 1016 (实际 ${JSON.stringify(greens(bm).map(p => p.time))})`);
  assert(near(sliderTailTime(bm, o), 2040), `尾部对齐 1/16 网格 2040 (实际 ${sliderTailTime(bm, o)})`);
  assert(near(greens(bm)[0]!.beatLength, -99.55555555555556, 1e-8) && c.sliders === 1 && c.greenLines === 1,
    `头绿线仅更新 SV: ${greens(bm)[0]!.beatLength}, counts=${JSON.stringify(c)}`);
  assert(greenAt(bm, 1016) !== undefined && analyzeAlignmentEnds(bm, 16).aligned, '尾部检测 aligned=true');
  assert(analyzeAlignment(bm, 16).objects === 1, '起点仍未对齐 (全量检测 objects=1)');
}

section('v715: 只有转盘尾未对齐时也可以单独执行');
{
  const bm = mkBm([tp(0, 500)], [mkSpinner(715021, 1998, 3001)]);
  const c = applyAlignmentEnds(bm, 16);
  assert(c.objects === 0 && c.spinnerEnds === 1 && c.sliders === 0 && c.greenLines === 0, `计数: ${JSON.stringify(c)}`);
  assert(near(bm.hitObjects[0]!.time, 1998) && near(bm.hitObjects[0]!.endTime!, 3000), '起点 1998 不动, 终点 3001→3000');
  assert(bm.timingPoints.length === 1 && near(bm.timingPoints[0]!.time, 0), 'timing 点未变化');
  assert(analyzeAlignmentEnds(bm, 16).aligned && !analyzeAlignment(bm, 16).aligned, '尾部 aligned=true, 全量仍 detects 起点');
}

if (failures) { console.error(`\nV715_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV715_TESTS_PASSED');
