// v726 纯函数: lazer FramedBeatmapClock 结构的偏移层
//   - 平台偏移: Windows 15ms, 实验性 WASAPI 再加 -25ms; 其他平台 0
//   - OffsetCorrectionClock: 平台/用户全局偏移是真实时间, 应用时 × rate
//   - FramedOffsetClock: 每图偏移直接加到谱面时间, 不乘 rate
import {
  WINDOWS_BASE_AUDIO_OFFSET, WINDOWS_EXPERIMENTAL_AUDIO_OFFSET, PLAYBACK_OFFSET_LIMIT_MS,
  platformAudioOffsetMs, totalAppliedOffsetMs, getUserAudioOffsetMs, setUserAudioOffsetMs,
  getBeatmapOffsetMs, setBeatmapOffsetMs, beatmapOffsetKey,
} from '../../src/osu/playbackOffsets';
import type { Beatmap } from '../../src/osu/parser';
import type { MapSource } from '../../src/osu/saveMap';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

// 1) 平台偏移与 lazer 常量/条件一致
assert(WINDOWS_BASE_AUDIO_OFFSET === 15 && WINDOWS_EXPERIMENTAL_AUDIO_OFFSET === -25, 'lazer 常量: Windows 15ms / 实验 WASAPI -25ms');
assert(platformAudioOffsetMs(true, false) === 15, 'Windows 默认平台偏移 = 15ms');
assert(platformAudioOffsetMs(true, true) === -10, 'Windows + 实验 WASAPI = 15 - 25 = -10ms');
assert(platformAudioOffsetMs(false, false) === 0 && platformAudioOffsetMs(false, true) === 0, '非 Windows 平台偏移 = 0');

// 2) TotalAppliedOffset = (平台 + 用户) × rate + 每图 (直接加)
assert(totalAppliedOffsetMs(15, 20, 30, 1) === 65, 'rate 1: (15+20)×1 + 30 = 65ms');
assert(totalAppliedOffsetMs(15, 20, 30, 0.5) === 47.5, '25% 示例: (15+20)×0.5 + 30 = 47.5ms');
assert(totalAppliedOffsetMs(15, 20, 30, 0.25) === 38.75, 'rate 0.25: (15+20)×0.25 + 30 = 38.75ms');
assert(totalAppliedOffsetMs(0, 40, 0, 0.25) === 10, '用户偏移 40ms 真实时间 @25% = 10ms 谱面时间');
assert(totalAppliedOffsetMs(15, 0, -16, 0.5) === -8.5, '每图 -16ms 不乘 rate: 7.5 - 16 = -8.5ms');
assert(totalAppliedOffsetMs(15, 20, 30, 0.5) - totalAppliedOffsetMs(15, 20, 30, 0.25) === 8.75,
  'rate 变化只缩放平台+用户偏移, 每图偏移不变');

// 3) 用户全局偏移: 持久化单例, 取整/钳制/NaN
const oldUser = getUserAudioOffsetMs();
assert(setUserAudioOffsetMs(12.6) === 13 && getUserAudioOffsetMs() === 13, '用户偏移取整保存 (12.6 → 13)');
assert(setUserAudioOffsetMs(PLAYBACK_OFFSET_LIMIT_MS + 1) === PLAYBACK_OFFSET_LIMIT_MS, '用户偏移上限钳制 5000ms');
assert(setUserAudioOffsetMs(-PLAYBACK_OFFSET_LIMIT_MS - 1) === -PLAYBACK_OFFSET_LIMIT_MS, '用户偏移下限钳制 -5000ms');
assert(setUserAudioOffsetMs(NaN) === 0, '用户偏移 NaN 归零');
setUserAudioOffsetMs(oldUser);

// 4) 每图偏移: 键值持久化, 0 删除
const keyA = 'meta:Test|MapA|Mapper|Easy', keyB = 'meta:Test|MapB|Mapper|Easy';
setBeatmapOffsetMs(keyA, 24.6); setBeatmapOffsetMs(keyB, -8);
assert(getBeatmapOffsetMs(keyA) === 25 && getBeatmapOffsetMs(keyB) === -8, '每图偏移独立保存 (A=25, B=-8)');
setBeatmapOffsetMs(keyA, 0);
assert(getBeatmapOffsetMs(keyA) === 0 && getBeatmapOffsetMs(keyB) === -8, '每图偏移设 0 后删除, 其他图不受影响');
setBeatmapOffsetMs(keyA, 999999);
assert(getBeatmapOffsetMs(keyA) === PLAYBACK_OFFSET_LIMIT_MS, '每图偏移上限钳制');
setBeatmapOffsetMs(keyA, 0); setBeatmapOffsetMs(keyB, 0);

// 5) 每图偏移键: 已保存谱面按来源+文件名, 未保存按元数据
const bm = {
  metadata: { artist: 'Artist', title: 'Title', creator: 'Mapper', version: 'Hard' },
} as Beatmap;
const src = { dir: { kind: 'server', name: 'dir', serverRoot: 'songs', serverRel: 'rel/dir' }, fileName: 'map.osu' } as unknown as MapSource;
assert(beatmapOffsetKey(bm, src) === 'file:songs:rel/dir:map.osu', '已保存谱面键 = 来源根/相对目录/文件名');
assert(beatmapOffsetKey(bm, null) === 'meta:Artist|Title|Mapper|Hard', '未保存谱面键 = 元数据组合');
assert(beatmapOffsetKey(bm, null) !== beatmapOffsetKey({ ...bm, metadata: { ...bm.metadata, version: 'Insane' } }, null),
  '不同难度元数据键不同');

if (failures) { console.error(`v726 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v726 tests.ts: 全部断言通过');
