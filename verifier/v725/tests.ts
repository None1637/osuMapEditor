// v725 纯函数: 播放中滚轮步长改为 stable 口径 (去掉 BPM/120 放大)
// 反馈: 240BPM 图本编辑器一格 4 个白线, stable 一格 2 个白线; 其他图也约为 stable 的 2 倍.
import { playingWheelStepMs } from '../../src/osu/seekSnapping';
import type { TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const red = (time: number, beatLength: number): TimingPoint =>
  ({ time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 });
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

// stable: BeatLength × (1 + 250/(int)BeatLength)
assert(playingWheelStepMs([red(0, 500)], 1000) === 500, '120BPM (bl=500) → 500ms = 1 白线');
assert(playingWheelStepMs([red(0, 250)], 1000) === 500, '240BPM (bl=250) → 500ms = 2 白线 (旧 lazer 乘 BPM/120 为 1000ms = 4 白线)');
assert(near(playingWheelStepMs([red(0, 1000 / 3)], 0), 1000 / 3), '180BPM (bl=333.33) → 333.33ms = 1 白线');
assert(playingWheelStepMs([red(0, 200)], 0) === 400, '300BPM (bl=200) → 400ms = 2 白线 (旧 1000ms)');
assert(playingWheelStepMs([red(0, 125)], 0) === 375, '480BPM (bl=125) → 375ms = 3 白线 (旧 1500ms)');
assert(playingWheelStepMs([red(0, 1000)], 0) === 1000, '60BPM (bl=1000) → 1000ms = 1 白线');
assert(playingWheelStepMs([], 0) === 500, '无红线兜底 500ms');
assert(playingWheelStepMs([red(0, -100)], 0) === 500, '非法 beatLength 兜底 500ms');

// 与旧 lazer 公式对比: 240BPM 图从 4 个白线/格 降为 2 个白线/格 (stable 实测)
{
  const bl = 250, bpm = 60000 / bl;
  const oldStep = bl * (bpm / 120) * (1 + Math.floor(250 / Math.floor(bl)));
  const newStep = playingWheelStepMs([red(0, bl)], 0);
  assert(oldStep === 1000 && newStep === 500 && Math.round(oldStep / bl) === 4 && Math.round(newStep / bl) === 2,
    `240BPM: 旧 ${oldStep / bl} 白线 → 新 ${newStep / bl} 白线`);
}

// 多红线: 取当前时间所在红线
{
  const pts = [red(0, 500), red(10000, 250)];
  assert(playingWheelStepMs(pts, 5000) === 500 && playingWheelStepMs(pts, 15000) === 500, '多红线: 前段 120BPM / 后段 240BPM 都为 500ms');
  assert(playingWheelStepMs(pts, 10000) === 500, '恰在红线边界使用后段 240BPM');
}

if (failures) { console.error(`v725 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v725 tests.ts: 全部断言通过');
