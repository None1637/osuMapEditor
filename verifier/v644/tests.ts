// v644: 菜单上报行为基线 — 拆分模块前后保持 IPC 内容、难度列表和无 Electron 回退不变。
import { reportDirtyState, reportMenuState } from '../../src/osu/electronMenuState';
import type { Beatmap } from '../../src/osu/parser';
import type { MapSource } from '../../src/osu/saveMap';

interface MenuCall {
  file: string | null;
  folderRel: string | null;
  root?: 'external';
  folderAbs: string | null;
  title: string;
  difficulties: { file: string; label: string }[];
}
interface MockApi {
  menuState(state: MenuCall): void;
  dirtyState(b: boolean): void;
}
const globals = globalThis as typeof globalThis & { __v644MenuApi?: MockApi | null };

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const eq = (actual: unknown, expected: unknown, message: string) => {
  ok(JSON.stringify(actual) === JSON.stringify(expected), `${message}\n    actual=${JSON.stringify(actual)}`);
};
const bm = {
  metadata: {
    artist: '', artistUnicode: 'Unicode Artist', title: 'Title', titleUnicode: 'Unicode Title',
    creator: 'Mapper', version: 'Insane', source: '', tags: '', beatmapID: '1', beatmapSetID: '2',
  },
} as Beatmap;
const dir = {
  kind: 'directory', name: 'folder', serverRel: 'set/folder', serverRoot: 'external', serverAbs: 'D:/maps/folder',
  difficulties: [
    { fileName: 'a.osu', version: 'Insane' },
    { fileName: 'b.osu', version: '' },
  ],
  async *entries() {},
  async getFileHandle() { throw new Error('not used'); },
} as unknown as MapSource['dir'] & { difficulties?: unknown; fail?: boolean };
const source: MapSource = { dir, fileName: 'a.osu' };

const states: MenuCall[] = [];
const dirty: boolean[] = [];
globals.__v644MenuApi = { menuState: s => states.push(s), dirtyState: b => dirty.push(b) };

reportDirtyState(true);
reportDirtyState(false);
eq(dirty, [true, false], '脏标记 IPC 原样上报');

await reportMenuState(bm, source);
eq(states[0], {
  file: 'a.osu', folderRel: 'set/folder', root: 'external', folderAbs: 'D:/maps/folder',
  title: 'Unicode Artist - Title [Insane]',
  difficulties: [
    { file: 'a.osu', label: '[Insane] a.osu' },
    { file: 'b.osu', label: 'b.osu' },
  ],
}, '谱面来源、标题和难度标签保持原格式');

dir.fail = true;
await reportMenuState(bm, source);
eq(states[1]?.difficulties, [], '难度目录读取失败仍上报空子菜单');

await reportMenuState(bm, null);
eq(states[2], {
  file: null, folderRel: null, folderAbs: null,
  title: 'Unicode Artist - Title [Insane]', difficulties: [],
}, '无谱面来源时字段回退不变');

globals.__v644MenuApi = null;
await reportMenuState(bm, source);
reportDirtyState(true);
ok(states.length === 3 && dirty.length === 2, '非 Electron 环境保持静默无操作');

if (failures) throw new Error(`TESTS_V644_FAILED: ${failures}`);
console.log('TESTS_V644_ALL_PASSED');
