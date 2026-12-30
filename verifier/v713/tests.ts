// v713 纯函数断言:
//   - 编辑红线 BPM 时按 lazer 默认 (EditorAdjustExistingObjectsOnTimingChanges) 重算区间内物件
//   - 调整 SliderMultiplier 的「保持时长」选项: 按新/旧倍率缩放所有滑条长度, 时长不变 (不依赖红/绿线, 不受 SV 钳制)
import { adjustObjectsForBpmChange, scaleSliderLengthsForMultiplier, redTimingRange } from '../../src/osu/timingAdjust';
import { sliderVelocityAt } from '../../src/osu/parser';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (s: string) => console.log('== ' + s);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const tp = (time: number, beatLength: number, uninherited = true): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited, effects: 0,
});
const mkSlider = (id: number, time: number, length: number, slides = 1) => ({
  id, type: 'slider', x: 100, y: 100, time, curvePoints: [{ x: 400, y: 100 }], curveType: 'L', length, slides,
  newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkBm = (timingPoints: TimingPoint[], hitObjects: HitObject[]): Beatmap => ({
  timingPoints, hitObjects,
  difficulty: { hp: 5, cs: 4, od: 5, ar: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 1, beatDivisor: 16, gridSize: 4, timelineZoom: 2, bookmarks: [] },
  metadata: {}, general: {},
} as unknown as Beatmap);
const duration = (bm: Beatmap, o: HitObject) => {
  const vel = sliderVelocityAt(bm.timingPoints, o.time, bm.difficulty.sliderMultiplier);
  return (o.length ?? 0) / vel * (o.slides ?? 1);
};

section('编辑红线 BPM: 按拍位重算区间内物件 (lazer 默认)');
{
  const bm = mkBm(
    [tp(0, 500), tp(500, -100, false), tp(5000, 400)],
    [
      { id: 1, type: 'circle', time: 1000, x: 100, y: 100, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject,
      mkSlider(2, 1200, 280, 1),
      { id: 3, type: 'spinner', time: 1500, endTime: 1800, x: 100, y: 100, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject,
      { id: 4, type: 'circle', time: 6000, x: 100, y: 100, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject,
    ],
  );
  const beforeSliderDur = duration(bm, bm.hitObjects[1]!);
  const range = redTimingRange(bm, bm.timingPoints[0]!);
  assert(range.start === -Infinity && range.end === 5000, `首条红线范围包含下一红线前全部物件 (${range.start}..${range.end})`);
  bm.timingPoints[0]!.beatLength = 1000; // 120 BPM → 60 BPM
  const moved = adjustObjectsForBpmChange(bm, bm.timingPoints[0]!, 500);
  assert(moved === 3, `受影响物件 3 个 (实际 ${moved})`);
  const byId = (id: number) => bm.hitObjects.find(o => o.id === id)!;
  assert(near(byId(1).time, 2000), `circle 1000→2000 (实际 ${byId(1).time})`);
  assert(near(byId(2).time, 2400), `slider 起点 1200→2400 (实际 ${byId(2).time})`);
  assert(near(byId(3).time, 3000) && near(byId(3).endTime!, 3600), `spinner 1500→3000 / 终点 1800→3600 (实际 ${byId(3).time}/${byId(3).endTime})`);
  assert(near(duration(bm, byId(2)), beforeSliderDur * 2), `滑条时长随 BPM 翻倍: ${beforeSliderDur}→${duration(bm, byId(2))}`);
  assert(near(byId(4).time, 6000), '下一红线之后的物件不移动');
  const again = adjustObjectsForBpmChange(bm, bm.timingPoints[0]!, 1000);
  assert(again === 0 && near(byId(1).time, 2000), '相同 BPM 不改动物件 (幂等)');
  assert(adjustObjectsForBpmChange(bm, bm.timingPoints[0]!, 0) === 0, '非法旧 BPM 跳过');
}

section('编辑红线 BPM: 第二条红线只影响自己区间');
{
  const bm = mkBm(
    [tp(0, 500), tp(5000, 400), tp(9000, 300)],
    [
      { id: 1, type: 'circle', time: 1000, x: 100, y: 100, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject,
      { id: 2, type: 'circle', time: 6000, x: 100, y: 100, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject,
      { id: 3, type: 'circle', time: 9500, x: 100, y: 100, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject,
    ],
  );
  const r = bm.timingPoints[1]!;
  const range = redTimingRange(bm, r);
  assert(range.start === 5000 && range.end === 9000, `第二条红线范围 5000..9000 (实际 ${range.start}..${range.end})`);
  r.beatLength = 600; // 比例 1.5
  const n = adjustObjectsForBpmChange(bm, r, 400);
  const byId = (id: number) => bm.hitObjects.find(o => o.id === id)!;
  assert(n === 1 && near(byId(2).time, 6500), `6000→6500, 仅 1 个物件受影响 (实际 ${n}/${byId(2).time})`);
  assert(near(byId(1).time, 1000) && near(byId(3).time, 9500), '区间外物件保持');
}

section('编辑红线 BPM: 首条红线之前无更早红线时包含前缀 (lazer 同款)');
{
  const bm = mkBm([tp(1000, 500)], [{ id: 1, type: 'circle', time: 500, x: 100, y: 100, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject]);
  bm.timingPoints[0]!.beatLength = 1000; // 比例 2, beat=(500-1000)/500=-1
  const n = adjustObjectsForBpmChange(bm, bm.timingPoints[0]!, 500);
  assert(n === 1 && near(bm.hitObjects[0]!.time, 0), `前缀物件 500→0 (实际 ${n}/${bm.hitObjects[0]!.time})`);
}

section('保持时长: SliderMultiplier 改倍率 → 滑条长度同乘, 时长不变');
{
  const run = (timingPoints: TimingPoint[], hitObjects: HitObject[], from: number, to: number) => {
    const bm = mkBm(timingPoints, hitObjects);
    bm.difficulty.sliderMultiplier = from;
    const before = hitObjects.map(o => o.type === 'slider' ? duration(bm, o) : null);
    bm.difficulty.sliderMultiplier = to;
    const scaled = scaleSliderLengthsForMultiplier(bm, from, to);
    const after = hitObjects.map(o => o.type === 'slider' ? duration(bm, o) : null);
    return { bm, before, after, scaled };
  };
  // 只有红线: 红线 0/300 (200 BPM), 无绿线
  const onlyRed = run([tp(0, 300)], [mkSlider(1, 1000, 280), mkSlider(2, 1500, 210, 2)], 1.4, 2.8);
  assert(onlyRed.scaled === 2, `只有红线也缩放 2 个滑条 (实际 ${onlyRed.scaled})`);
  assert(onlyRed.before.every((d, i) => d != null && near(d, onlyRed.after[i]!, 1e-6)),
    `只有红线: 时长保持 (${JSON.stringify(onlyRed.before)} vs ${JSON.stringify(onlyRed.after)})`);
  assert(near(onlyRed.bm.hitObjects[0]!.length!, 560) && near(onlyRed.bm.hitObjects[1]!.length!, 420),
    `长度 ×2 (实际 ${onlyRed.bm.hitObjects[0]!.length}/${onlyRed.bm.hitObjects[1]!.length})`);
  // 有极高 SV=9 的绿线 (SV 补偿会触发 0.1~10 钳制), 长度缩放不受影响
  const highSv = run([tp(0, 300), tp(500, -100 / 9, false)], [mkSlider(1, 1000, 280), mkSlider(2, 1500, 210, 2)], 1.4, 2.8);
  assert(highSv.before.every((d, i) => d != null && near(d, highSv.after[i]!, 1e-6)),
    `SV=9 绿线: 时长保持 (${JSON.stringify(highSv.before)} vs ${JSON.stringify(highSv.after)})`);
  assert(near(highSv.bm.timingPoints[1]!.beatLength, -100 / 9), '绿线 SV/beatLength 不变');
  // 缩短: 2.8 → 0.7, 长度 ×0.25
  const slower = run([tp(0, 300)], [mkSlider(1, 1000, 280)], 2.8, 0.7);
  assert(near(slower.bm.hitObjects[0]!.length!, 70) && near(slower.before[0]!, slower.after[0]!), `2.8→0.7 长度 ×0.25, 时长不变 (实际 ${slower.bm.hitObjects[0]!.length})`);
  assert(scaleSliderLengthsForMultiplier(mkBm([tp(0, 500)], [mkSlider(1, 1000, 280)]), 1.4, 1.4) === 0, '相同倍率不改长度');
  assert(scaleSliderLengthsForMultiplier(mkBm([tp(0, 500)], [mkSlider(1, 1000, 280)]), 0, 1.4) === 0, '非法倍率跳过');
}

if (failures) { console.error(`\nV713_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV713_TESTS_PASSED');
