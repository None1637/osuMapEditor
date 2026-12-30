// v705 纯函数断言: Setup 数值约束 + 纯红线/首红线前滑条的 SV 补偿覆盖
import {
  SAMPLE_SET_OPTIONS, SLIDER_MULTIPLIER_RANGE, SLIDER_TICK_RATE_RANGE,
  clampFinite, clampSliderMultiplier, clampSliderTickRate, formatSetupNumber,
} from '../../src/osu/setupBounds';
import { planSvCompensation, applySvCompensation } from '../../src/osu/timingSv';
import { sliderVelocityAt, type TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;

assert(SLIDER_MULTIPLIER_RANGE.min === 0.4 && SLIDER_MULTIPLIER_RANGE.max === 3.6, 'SliderMultiplier 范围 0.4–3.6');
assert(SLIDER_TICK_RATE_RANGE.min === 0.5 && SLIDER_TICK_RATE_RANGE.max === 8, 'SliderTickRate 范围 0.5–8');
assert(clampSliderMultiplier(0.1) === 0.4 && clampSliderMultiplier(9) === 3.6, 'SliderMultiplier 超界钳到上下限');
assert(clampSliderTickRate(0.1) === 0.5 && clampSliderTickRate(20) === 8, 'SliderTickRate 超界钳到上下限');
assert(clampFinite(NaN, 0, 1) === null && clampFinite(Infinity, 0, 1) === null, 'NaN/Infinity 由调用方忽略');
assert(formatSetupNumber(3.599999999) === '3.6', '浮点尾差显示为 3.6 (不会显示 3.5999990)');
assert(formatSetupNumber(0.4) === '0.4' && formatSetupNumber(8) === '8', '范围边界正常回显');
assert(SAMPLE_SET_OPTIONS.join(',') === 'Normal,Soft,Drum,None', 'SampleSet 下拉项含 None/Normal/Soft/Drum');

const red: TimingPoint = { time: 5000, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited: true, effects: 0 };
const onlyRed = [red];
const plan = planSvCompensation(onlyRed, 0.5, 1000);
assert(plan.inserts.some(i => i.time === 1000) && plan.inserts.some(i => i.time === 5000),
  '只有红线且首红线在 5000: 最早滑条头 1000 与红线 5000 各补一条补偿绿线');
const applied = applySvCompensation(onlyRed, plan);
const newMult = 2.8;
for (const t of [1000, 3000, 6000]) {
  const before = sliderVelocityAt(onlyRed, t, 1.4);
  const after = sliderVelocityAt(applied, t, newMult);
  assert(near(before, after, 1e-9), `t=${t}: 补偿后滑条速度不变 (${before.toFixed(6)} → ${after.toFixed(6)})`);
  assert(near(160 / before, 160 / after, 1e-6), `t=${t}: 滑条持续时长不变 (${(160 / before).toFixed(2)} → ${(160 / after).toFixed(2)} ms)`);
}

const withEarlyGreen = [
  { ...red, time: 0, beatLength: -200 },
  red,
];
const plan2 = planSvCompensation(withEarlyGreen, 0.5, 1000);
assert(!plan2.inserts.some(i => i.time === 1000), '首红线前已有绿线覆盖时不重复插 prefix 绿线');
const plan3 = planSvCompensation([{ ...red, time: 0 }], 0.5, 1000);
assert(!plan3.inserts.some(i => i.time === 1000) && plan3.inserts.some(i => i.time === 0), '首红线在 0 时不额外插 prefix 绿线');

if (failures) { console.error(`v705 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v705 tests.ts: 全部断言通过');
