import { store } from '../../src/osu/store';
import type { Beatmap } from '../../src/osu/parser';

let failures = 0;
const ok = (condition: boolean, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const bm = {
  general: { previewTime: 1000, stackLeniency: 0.4 },
  metadata: { title: 'v642', artist: '', creator: '', version: 'test' },
  difficulty: { ar: 9, cs: 4, sliderMultiplier: 1.4 },
  editor: { beatDivisor: 4, bookmarks: [], gridSize: 32, distanceSpacing: 1, timelineZoom: 1 },
  colors: { combos: [] },
  timingPoints: [{ time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 }],
  hitObjects: [{ id: 1, type: 'circle', x: 256, y: 192, time: 5000, newCombo: true, comboSkip: 0, hitSound: 0 }],
} as unknown as Beatmap;
store.load(bm, null);

let dirtyCalls = 0;
const internal = store as unknown as { refreshDirty: () => void };
const refreshDirty = internal.refreshDirty;
internal.refreshDirty = () => { dirtyCalls++; refreshDirty.call(store); };
let notifications = 0;
const unsubscribe = store.subscribe(() => { notifications++; });

const data0 = store.getDataVersion();
const version0 = store.getVersion();
store.seek(1234);
ok(store.currentTime === 1234, '暂停 seek 仍更新位置');
ok(store.getDataVersion() === data0, '暂停 seek 不失效谱面派生缓存');
ok(store.getVersion() === version0 + 1 && notifications === 1, '暂停 seek 仍通知 UI 刷新');
ok(dirtyCalls === 0, '暂停 seek 不重算全谱脏标记');

store.playing = true;
store.seekWhilePlaying(2345);
store.playing = false;
ok(store.currentTime === 2345, '播放中重定位仍更新位置');
ok(store.getDataVersion() === data0, '播放中重定位不失效谱面派生缓存');
ok(notifications === 2 && dirtyCalls === 0, '播放中重定位只走轻量 UI 通知');

store.emit();
ok(store.getDataVersion() === data0 + 1 && dirtyCalls === 1, '真实谱面编辑仍失效缓存并检查脏标记');
unsubscribe();
console.log(failures ? 'TESTS_V642_FAILED' : 'TESTS_V642_ALL_PASSED');
if (failures) process.exit(1);
