// v718 纯函数断言:
//   - stable 整数毫秒归一化 (timing 点所在区间内 control points + 物件一起 floor 平移)
//   - 4816/4817 对齐检测与执行同口径; 时间显示/跳转按毫秒向下取整
//   - AiMod 抓同时间同类 timing 点 (绿/绿、红/红), 红+绿同刻合法不报
//   - 拖动滑条头时旧绿线随头迁移, 并在同刻红线之后生效
//   - Ctrl+滚轮调整节拍吸附细分 (1/2, 1/3, ... 选项)
import {
  stableMs, normalizeStableTimes, compareTimingPoints,
} from '../../src/osu/stableTime';
import { parseOsu, type Beatmap, type HitObject, type TimingPoint } from '../../src/osu/parser';
import { formatMsTime } from '../../src/osu/timingEdit';
import { buildAiModReport, formatAiModTime } from '../../src/osu/aiMod';
import {
  analyzeAlignment, applyAlignment, migrateSliderHeadGreenLines,
} from '../../src/osu/alignAll';
import { nextBeatSnapDivisor, BEAT_SNAP_OPTIONS } from '../../src/osu/sliderPath';
import { svAt } from '../../src/osu/timingSv';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (s: string) => console.log('== ' + s);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const tp = (time: number, beatLength: number, uninherited = true): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited, effects: 0,
});
const circle = (id: number, time: number): HitObject => ({
  id, type: 'circle', x: 100, y: 100, time, newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkBm = (timingPoints: TimingPoint[], hitObjects: HitObject[]): Beatmap => ({
  formatVersion: 14,
  timingPoints, hitObjects,
  difficulty: { hp: 5, cs: 4, od: 5, ar: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 0.8, beatDivisor: 16, gridSize: 32, timelineZoom: 3.8, bookmarks: [] },
  general: {
    audioFilename: 'audio.mp3', audioLeadIn: 0, previewTime: 0, countdown: 0, sampleSet: 'Soft',
    stackLeniency: 0.7, mode: 0, letterboxInBreaks: 0, widescreenStoryboard: 0, background: 'bg.jpg',
  },
  metadata: {
    title: 'v718', titleUnicode: 'v718', artist: 'a', artistUnicode: 'a', creator: 'c', version: 'v718',
    source: '', tags: '', beatmapID: '1', beatmapSetID: '1',
  },
  colors: { combos: [], sliderBorder: '', sliderTrackOverride: '' },
} as unknown as Beatmap);
const countKey = (r: ReturnType<typeof buildAiModReport>, k: string) => r.issues.filter(i => i.textKey === k).length;

section('v718: stable 整数毫秒显示');
{
  assert(stableMs(4816.6923076923) === 4816, '4816.6923 → 4816');
  assert(stableMs(4817) === 4817, '4817 → 4817');
  assert(formatMsTime(4816.6923076923) === '0:00:04.816', `formatMsTime 4816.6923 → 0:00:04.816 (实际 ${formatMsTime(4816.6923076923)})`);
  assert(formatAiModTime(4816.6923076923) === '00:04:816', `formatAiModTime → 00:04:816 (实际 ${formatAiModTime(4816.6923076923)})`);
}

section('v718/v722: 加载只把 timing 点落到整数毫秒, 物件时间保持 .osu 原值');
{
  const text = [
    'osu file format v14', '', '[General]', 'Mode:0', 'PreviewTime:0', '', '[Metadata]', 'Title:t', 'Artist:a', 'Creator:c', 'Version:v', '',
    '[Difficulty]', 'CircleSize:4', 'ApproachRate:5', 'OverallDifficulty:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
    '[TimingPoints]',
    '100.6,500,4,1,0,100,1,0',
    '250.3,-50,4,1,0,100,0,0',
    '500.9,250,4,1,0,100,1,0', '',
    '[HitObjects]',
    '256,192,200.4,1,0,0:0:0:0:',
    '256,192,300.7,1,0,0:0:0:0:',
    '256,192,600.2,1,0,0:0:0:0:',
    '256,192,700.4,8,0,900.8,0:0:0:0:', '',
  ].join('\n');
  const bm = parseOsu(text);
  assert(bm.timingPoints.map(p => p.time).join(',') === '100,250,500', `timing 点 → 100,250,500 (实际 ${bm.timingPoints.map(p => p.time).join(',')})`);
  assert(bm.hitObjects.map(o => o.time).join(',') === '200.4,300.7,600.2,700.4', `物件保持 200.4,300.7,600.2,700.4 (实际 ${bm.hitObjects.map(o => o.time).join(',')})`);
  assert(bm.hitObjects[3]!.endTime === 900.8, `转盘终点保持 900.8 (实际 ${bm.hitObjects[3]!.endTime})`);
  assert(normalizeStableTimes(bm) === false, '再次归一化无改动');
  assert(bm.timingPoints.every(p => Number.isInteger(p.time)), '加载后 timing 点是整数毫秒');
  assert(bm.hitObjects.map(o => o.time).join(',') === '200.4,300.7,600.2,700.4', '加载不改写物件时间 (不按 timing 点的小数偏移平移)');

  const bm2 = parseOsu([
    'osu file format v14', '', '[General]', 'Mode:0', '', '[Metadata]', 'Title:t', 'Version:v', '',
    '[Difficulty]', 'SliderMultiplier:1.4', '', '[TimingPoints]', '4816.6923076923,-100,4,1,0,100,0,0', '',
    '[HitObjects]', '256,192,4816.6923076923,1,0,0:0:0:0:', '',
  ].join('\n'));
  assert(bm2.timingPoints[0]!.time === 4816 && bm2.hitObjects[0]!.time === 4816.6923076923,
    `绿线归一化为 4816, 物件保持 4816.6923076923 (实际 ${bm2.timingPoints[0]!.time}/${bm2.hitObjects[0]!.time})`);
}

section('v718: 4816 与 4817 — 检测/执行/AiMod 都用 stable 整数毫秒');
{
  const red = tp(9, 60000 / 208);
  const bm16 = mkBm([red], [circle(718001, 4816)]);
  const r16 = analyzeAlignment(bm16, 16);
  const a16 = countKey(buildAiModReport(bm16, 16, 0), 'aiMod.issue_object_unsnapped');
  assert(r16.objects === 0 && r16.aligned && a16 === 0,
    `4816 对齐值: objects=${r16.objects}, AiMod 起点警告=${a16}`);
  const bm17 = mkBm([red], [circle(718002, 4817)]);
  const r17 = analyzeAlignment(bm17, 16);
  const a17 = countKey(buildAiModReport(bm17, 16, 0), 'aiMod.issue_object_unsnapped');
  assert(r17.objects === 1 && !r17.aligned && a17 === 1,
    `4817 未对齐: objects=${r17.objects}, AiMod 起点警告=${a17}`);

  const bmBoth = mkBm([red], [circle(718003, 4816), circle(718004, 4817)]);
  assert(analyzeAlignment(bmBoth, 16).objects === 1, '同图 4816 对齐 / 4817 未对齐 → 计 1 个');
  const c = applyAlignment(bmBoth, 16);
  assert(c.objects === 1 && bmBoth.hitObjects.every(o => o.time === 4816),
    `执行后 4817 → 4816, 4816 不动 (counts=${JSON.stringify(c)}, times=${bmBoth.hitObjects.map(o => o.time).join(',')})`);
  assert(analyzeAlignment(bmBoth, 16).aligned, '执行后检测全部对齐 (检测与执行同口径)');
}

section('v718: AiMod 同刻重复 timing 点 — 绿/绿、红/红报警, 红+绿不报');
{
  const bm = mkBm([
    tp(0, 480),
    tp(1000, -50, false), tp(1000, -100, false), // 绿/绿
    tp(2000, 480), tp(2000, -75, false), // 红+绿合法
    tp(3000, 480), tp(3000, 500), // 红/红
  ], [circle(718011, 0)]);
  const r = buildAiModReport(bm, 16, 0);
  const dups = r.issues.filter(i => i.textKey === 'aiMod.issue_duplicate_timing');
  assert(dups.length === 2 && dups.every(i => i.category === 'timing' && i.severity === 'warning'),
    `重复 timing 警告数=${dups.length} (期望 2: 1000 绿绿 + 3000 红红)`);
  assert(dups.map(i => i.time).sort((a, b) => a! - b!).join(',') === '1000,3000',
    `重复时刻=${dups.map(i => i.time).join(',')} (2000 红+绿不报)`);
  const bmf = mkBm([tp(0, 480), tp(1000.2, -50, false), tp(1000.7, -80, false)], [circle(718012, 0)]);
  const rf = buildAiModReport(bmf, 16, 0);
  assert(countKey(rf, 'aiMod.issue_duplicate_timing') === 1, '同整数毫秒的小数绿线也报重复 (1000.2 / 1000.7)');
}

section('v718: 滑条头绿线迁移 — 旧头 SV 随头走, 新头目标已有绿线时去重, 绿线排在红锚点之后');
{
  const bm = mkBm([
    tp(0, 500),
    tp(1000, -75, false), // 旧头 SV 4/3x
    tp(2000, 500),        // 红锚点
    tp(2000, -125, false), // 目标时刻已有另一条 0.8x 绿线
  ], []);
  const moved = migrateSliderHeadGreenLines(bm, [{ oldTime: 1000, newTime: 2000 }]);
  const greens = bm.timingPoints.filter(p => !p.uninherited);
  assert(moved && greens.length === 1 && greens[0]!.time === 2000 && near(greens[0]!.beatLength, -75, 1e-12),
    `旧头绿线迁到 2000, 目标旧绿线去重, 保留 4/3x (${JSON.stringify(greens.map(g => [g.time, g.beatLength]))})`);
  const ri = bm.timingPoints.findIndex(p => p.uninherited && p.time === 2000);
  const gi = bm.timingPoints.findIndex(p => !p.uninherited && p.time === 2000);
  assert(ri >= 0 && gi > ri, `同刻红线在绿线之前 (red idx=${ri}, green idx=${gi})`);
  assert(near(svAt(bm.timingPoints, 2000), 100 / 75, 1e-12), `新头生效 SV = 4/3x (实际 ${svAt(bm.timingPoints, 2000)})`);
  const noOld = bm.timingPoints.find(p => !p.uninherited && p.time === 1000);
  assert(!noOld, '旧头 1000 无残留绿线');
  const ordered = [{ time: 10, uninherited: false }, { time: 10, uninherited: true }].sort(compareTimingPoints);
  assert(ordered[0]!.uninherited === true && ordered[1]!.uninherited === false, 'compareTimingPoints: 同刻红线在前');
}

section('v718: 物件时间轴 Ctrl+滚轮调整节拍吸附细分');
{
  assert(nextBeatSnapDivisor(4, true) === 8 && nextBeatSnapDivisor(4, false) === 2, '4 上滚→8 / 下滚→2');
  assert(nextBeatSnapDivisor(3, true) === 6 && nextBeatSnapDivisor(3, false) === 1, '3 上滚→6 / 下滚→1');
  assert(nextBeatSnapDivisor(9, true) === 16 && nextBeatSnapDivisor(1, false) === 1, '9 上滚→16 / 1 下滚钳制 1');
  assert(BEAT_SNAP_OPTIONS.includes(5) && BEAT_SNAP_OPTIONS.includes(7) && BEAT_SNAP_OPTIONS.includes(16), 'stable 细分全集保留');
}

if (failures) { console.error(`\nV718_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV718_TESTS_PASSED');
