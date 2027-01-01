// v729 纯函数: 镜像重复在重复次数 1 时不改变结果; 同刻红/绿 timing 线框选时刻互不影响
import { streamFractions, DEFAULT_STREAM_PARAMS, type StreamParams } from '../../src/osu/convert/stream';
import { marqueeGreenTimes, marqueeRedTimes } from '../../src/osu/timelineSelect';
import type { TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;
const times = Array.from({ length: 8 }, (_, i) => i * 100);
const base: StreamParams = { ...DEFAULT_STREAM_PARAMS, customSpacing: true, expoBase: 2.35, rampPercent: 200, repeats: 1, mirrorRepeat: false };

console.log('== 镜像重复: repeats=1 不改变结果 (v729)');
{
  const a = streamFractions(base, times, 700);
  const b = streamFractions({ ...base, mirrorRepeat: true }, times, 700);
  assert(a.length === b.length && a.every((v, i) => near(v, b[i], 1e-12)), 'repeats=1: 勾选/不勾选镜像重复空间分布完全相同');
  const c = streamFractions({ ...base, repeats: 2, mirrorRepeat: true }, times, 700);
  const d = streamFractions({ ...base, repeats: 2, mirrorRepeat: false }, times, 700);
  assert(c.length === d.length && c.some((v, i) => Math.abs(v - d[i]) > 1e-6), 'repeats=2: 镜像重复仍有效 (与同向两次不同)');
  assert(c.every((v, i) => near(v, 1 - c[c.length - 1 - i], 1e-9)), 'repeats=2 镜像重复分布左右对称');
}

console.log('== Timing 线框选时刻: 红线/绿线分开 (v729)');
{
  const tp = (time: number, uninherited: boolean): TimingPoint =>
    ({ time, beatLength: uninherited ? 500 : -100, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited, effects: 0 });
  const pts = [tp(1000, true), tp(1000, false), tp(2000, true), tp(3000, false)];
  assert(marqueeRedTimes(pts, 1000, 2000).join(',') === '1000,2000', '红线时刻只返回红线 1000,2000');
  assert(marqueeGreenTimes(pts, 1000, 3000).join(',') === '1000,3000', '绿线时刻只返回绿线 1000,3000');
  assert(marqueeRedTimes(pts, 1000, 1000).join(',') === '1000' && marqueeGreenTimes(pts, 1000, 1000).join(',') === '1000',
    '同刻红/绿线各自都能被区间选中');
}

if (failures) { console.error(`\nTESTS_V729_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nTESTS_V729_ALL_PASSED');
