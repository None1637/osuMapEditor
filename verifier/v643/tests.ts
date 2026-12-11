import { store } from '../../src/osu/store';
import type { Beatmap } from '../../src/osu/parser';

let failures = 0;
const ok = (condition: boolean, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const bm = {
  general: { previewTime: 1000, stackLeniency: 0.4 },
  metadata: { title: 'v643', artist: '', creator: '', version: 'test' },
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

store.play();
ok(store.playing, '播放状态正常开启');
ok(store.getDataVersion() === data0 && dirtyCalls === 0, '播放不失效谱面缓存、不触发星数所依赖的数据版本');
ok(store.getVersion() === version0 + 1 && notifications === 1, '播放仍通知 UI 刷新');
store.pause();
ok(!store.playing, '暂停状态正常生效');
ok(store.getDataVersion() === data0 && dirtyCalls === 0, '暂停同样不触发全谱重算');
ok(store.getVersion() === version0 + 2 && notifications === 2, '暂停仍通知 UI 刷新');

store.emit();
ok(store.getDataVersion() === data0 + 1 && dirtyCalls === 1, '真实谱面修改仍触发完整数据通知');
unsubscribe();
console.log(failures ? 'TESTS_V643_FAILED' : 'TESTS_V643_ALL_PASSED');
if (failures) process.exit(1);
