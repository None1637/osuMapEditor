// v722: 加载只归一化 timing 点, 物体/转盘时间不被 timing 点的小数偏移改写
import { parseOsu } from '../../src/osu/parser';
import { normalizeStableTimes, stableMs } from '../../src/osu/stableTime';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

const text = [
  'osu file format v14', '', '[General]', 'Mode:0', '', '[Metadata]', 'Title:t', 'Artist:a', 'Creator:c', 'Version:v', '',
  '[Difficulty]', 'CircleSize:4', 'ApproachRate:5', 'OverallDifficulty:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
  '[TimingPoints]',
  '248596.6923076923,500,4,1,0,100,1,0',
  '248596.6923076923,-100,4,1,0,100,0,0', '',
  '[HitObjects]',
  '256,192,248597,1,0,0:0:0:0:',
  '256,192,250000,1,0,0:0:0:0:',
  '256,192,251000,8,0,252000,0:0:0:0:', '',
].join('\n');
const bm = parseOsu(text);
assert(bm.timingPoints.map(p => p.time).join(',') === '248596,248596',
  `timing 点仍向下取整到 248596 (实际 ${bm.timingPoints.map(p => p.time).join(',')})`);
assert(bm.hitObjects.map(o => o.time).join(',') === '248597,250000,251000',
  `物件 248597 不被 timing 点小数偏移改成 248596 (实际 ${bm.hitObjects.map(o => o.time).join(',')})`);
assert(bm.hitObjects[2]!.endTime === 252000, `转盘终点 252000 不被改写 (实际 ${bm.hitObjects[2]!.endTime})`);
assert(normalizeStableTimes(bm) === false, '加载后再次归一化无改动');

// 手工构造: timing 点小数偏移 -0.6923 + 物件 248597; 只归一化 timing 点
const bm2 = parseOsu([
  'osu file format v14', '', '[General]', 'Mode:0', '', '[Metadata]', 'Title:t', 'Version:v', '',
  '[Difficulty]', 'SliderMultiplier:1.4', '', '[TimingPoints]', '248596.6923076923,500,4,1,0,100,1,0', '',
  '[HitObjects]', '256,192,248597,1,0,0:0:0:0:', '',
].join('\n'));
assert(normalizeStableTimes(bm2) === false && bm2.hitObjects[0]!.time === 248597,
  `248597 保持原值 (实际 ${bm2.hitObjects[0]!.time})`);

// 物件若本来带小数, 加载不改写存储值; 显示仍走 stableMs 向下取整
const bm3 = parseOsu([
  'osu file format v14', '', '[General]', 'Mode:0', '', '[Metadata]', 'Title:t', 'Version:v', '',
  '[Difficulty]', 'SliderMultiplier:1.4', '', '[TimingPoints]', '4816.6923076923,500,4,1,0,100,1,0', '',
  '[HitObjects]', '256,192,4816.6923076923,1,0,0:0:0:0:', '',
].join('\n'));
assert(bm3.hitObjects[0]!.time === 4816.6923076923, `小数物件时间保持原值 (实际 ${bm3.hitObjects[0]!.time})`);
assert(stableMs(bm3.hitObjects[0]!.time) === 4816, '显示/吸附口径仍是 stableMs(4816.6923)=4816');

// 原有 4816/4817 对齐口径不受影响
{
  const bm4 = parseOsu([
    'osu file format v14', '', '[General]', 'Mode:0', '', '[Metadata]', 'Title:t', 'Version:v', '',
    '[Difficulty]', 'SliderMultiplier:1.4', '', '[TimingPoints]', '0,480,4,1,0,100,1,0', '',
    '[HitObjects]', '256,192,4816,1,0,0:0:0:0:', '256,192,4817,1,0,0:0:0:0:', '',
  ].join('\n'));
  assert(bm4.hitObjects.map(o => o.time).join(',') === '4816,4817', '4816/4817 都保持原时间, 不被加载改写');
}

if (failures) { console.error(`v722 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v722 tests.ts: 全部断言通过');
