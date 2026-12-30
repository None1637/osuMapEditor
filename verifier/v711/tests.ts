// v711 纯函数断言:
//   - 一键对齐 (v712 新语义): 物件起点 1/48 / 转盘终点当前节拍细分 / 滑条尾写绿线 SV
//     timing 点时间不移动, 滑条长度不变
//   - 曲库: 排序正/倒序 (缺失值最后) / 原始语言与罗马音显示与排序/分组 / 偏好持久化
import { analyzeAlignment, applyAlignment } from '../../src/osu/alignAll';
import {
  buildLibrarySongs, groupLibrarySongs, sortLibrarySongs, songArtist, songTitle,
  loadLibraryViewPrefs, saveLibraryViewPrefs, LIBRARY_VIEW_STORAGE_KEY, type LibraryStorageLike,
} from '../../src/osu/libraryView';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';
import type { LibraryIndexEntry } from '../../src/osu/libraryIndex';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (s: string) => console.log('== ' + s);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const tp = (time: number, beatLength: number, uninherited = true): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited, effects: 0,
});
const circle = (id: number, time: number) => ({ id, type: 'circle', x: 256, y: 192, time, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject);
const slider = (id: number, time: number) => ({
  id, type: 'slider', x: 100, y: 100, time, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length: 300,
  newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const spinner = (id: number, time: number, endTime: number) => ({
  id, type: 'spinner', x: 256, y: 192, time, endTime, newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkBm = (timingPoints: TimingPoint[], hitObjects: HitObject[]): Beatmap => ({
  timingPoints, hitObjects,
  difficulty: { hp: 5, cs: 4, od: 5, ar: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 1, beatDivisor: 16, gridSize: 4, timelineZoom: 2, bookmarks: [] },
  metadata: {}, general: {},
} as unknown as Beatmap);
const initialMap = () => mkBm([
  tp(0, 500), tp(37, -100, false), tp(173, 600), tp(250, -50, false),
], [circle(1, 100), slider(2, 1000), spinner(3, 2000, 3000)]);
const byType = (bm: Beatmap, type: string) => bm.hitObjects.find(o => o.type === type)!;
const timesOf = (bm: Beatmap, uninherited: boolean) =>
  bm.timingPoints.filter(p => p.uninherited === uninherited).map(p => p.time).sort((a, b) => a - b);

section('一键对齐: 1/16 (v712 新语义)');
{
  const bm = initialMap();
  const r = analyzeAlignment(bm, 16);
  assert(r.objects === 3 && r.spinnerEnds === 1 && r.sliders === 1 && !r.aligned,
    `检测: objects 3 / spinnerEnd 1 / slider 1 (实际 ${JSON.stringify(r)})`);
  const c = applyAlignment(bm, 16);
  assert(c.objects === 3 && c.spinnerEnds === 1 && c.sliders === 1 && c.greenLines === 1, `执行改动计数 (${JSON.stringify(c)})`);
  const reds = timesOf(bm, true), greens = timesOf(bm, false);
  assert(near(reds[0]!, 0) && near(reds[1]!, 173), `红线 0/173 不移动 (实际 ${reds.join(',')})`);
  assert(greens.length === 3 && near(greens[0]!, 37) && near(greens[1]!, 250) && near(greens[2]!, 998),
    `原绿线 37/250 不移动, 滑条头新增绿线 at 998 (实际 ${greens.join(',')})`);
  // v718: 1/48 目标 104.167 按 stable 整数毫秒落到 104
  assert(near(byType(bm, 'circle').time, 104), `circle 100→104 (1/48 整数毫秒) (实际 ${byType(bm, 'circle').time})`);
  assert(near(byType(bm, 'slider').time, 998), `slider 起点 1000→998 (1/48) (实际 ${byType(bm, 'slider').time})`);
  assert(near(byType(bm, 'spinner').time, 1998) && near(byType(bm, 'spinner').endTime!, 2985),
    `spinner 2000→1998 / 终点 3000→2985 (实际 ${byType(bm, 'spinner').time}/${byType(bm, 'spinner').endTime})`);
  assert(near(byType(bm, 'slider').length!, 300), `滑条长度保持 300 (实际 ${byType(bm, 'slider').length})`);
  const newGreen = bm.timingPoints.find(p => !p.uninherited && near(p.time, 998))!;
  assert(near(newGreen.beatLength, -100 / (180000 / (100 * 1.4 * 637.5)), 1e-6), `滑条头绿线 SV = 2.016807 (beatLength ${newGreen.beatLength})`);
  const after = analyzeAlignment(bm, 16);
  assert(after.aligned, `执行后检测全部对齐 (${JSON.stringify(after)})`);
  const again = applyAlignment(bm, 16);
  assert(again.objects + again.spinnerEnds + again.sliders + again.greenLines === 0, '重复执行无额外改动 (幂等)');
}

section('一键对齐: 1/12 (v712 新语义)');
{
  const bm = initialMap();
  const r = analyzeAlignment(bm, 12);
  assert(!r.aligned, '1/12 网格下检测到未对齐');
  applyAlignment(bm, 12);
  const reds = timesOf(bm, true), greens = timesOf(bm, false);
  assert(near(reds[1]!, 173) && near(greens[0]!, 37) && near(greens[1]!, 250), '1/12 下 timing 点时间不移动');
  assert(greens.length === 3 && near(greens[2]!, 998), `滑条头新增绿线 at 998 (实际 ${greens.join(',')})`);
  assert(near(byType(bm, 'circle').time, 104), `circle → 104 (实际 ${byType(bm, 'circle').time})`);
  assert(near(byType(bm, 'slider').time, 998), `slider 起点 → 998 (实际 ${byType(bm, 'slider').time})`);
  assert(near(byType(bm, 'spinner').time, 1998) && near(byType(bm, 'spinner').endTime!, 3023),
    `spinner → 1998 / 3023 (实际 ${byType(bm, 'spinner').time}/${byType(bm, 'spinner').endTime})`);
  assert(near(byType(bm, 'slider').length!, 300), `slider 长度保持 300 (实际 ${byType(bm, 'slider').length})`);
  const newGreen = bm.timingPoints.find(p => !p.uninherited && near(p.time, 998))!;
  assert(near(newGreen.beatLength, -100 / (180000 / (100 * 1.4 * 625)), 1e-6), `1/12 绿线 SV = 2.057143 (beatLength ${newGreen.beatLength})`);
  assert(analyzeAlignment(bm, 12).aligned, '1/12 执行后检测全部对齐');
}

section('一键对齐: 边界');
{
  const bm = mkBm([tp(37, -100, false)], [circle(1, 100)]);
  const r = analyzeAlignment(bm, 16);
  assert(r.aligned && r.objects === 0, '没有红线时没有可对齐的节拍网格 (不显示按钮/不修改)');
  const bm2 = mkBm([tp(0, 500)], [circle(1, 100)]);
  assert(analyzeAlignment(bm2, 16).objects === 1, '只有第一条红线时物件仍可对齐到其网格');
  applyAlignment(bm2, 16);
  assert(near(byType(bm2, 'circle').time, 104), '仅首条红线: circle 100 对齐到 1/48 网格 104 (stable 整数毫秒)');
}

// ---------------- 曲库 ----------------
function E(dirName: string, fileName: string, version: string, star: number | null, patch: Partial<LibraryIndexEntry> = {}): LibraryIndexEntry {
  return {
    dirName, fileName,
    title: dirName.replace(/^\d+\s+/, ''), titleUnicode: '',
    artist: dirName.replace(/^\d+\s+/, ''), artistUnicode: '',
    creator: 'mapper', version, mode: 0, tags: '', source: '', beatmapID: '1', beatmapSetID: '1',
    hp: 5, cs: 4, od: 5, ar: 5, bpm: 120, lengthMs: 60000,
    star, size: 100, lastModified: 1000, ...patch,
  };
}

section('曲库: 排序方向 (缺失值始终最后)');
{
  const songs = buildLibrarySongs([
    E('10 A', 'a.osu', 'Easy', 4, { lastModified: 3000, bpm: 120, lengthMs: 60000 }),
    E('20 B', 'b.osu', 'Hard', 6, { lastModified: 1000, bpm: 180, lengthMs: 120000 }),
    E('30 C', 'c.osu', 'Easy', null, { lastModified: 2000, bpm: 0, lengthMs: 0 }),
    E('40 D', 'd.osu', 'Easy', 3, { lastModified: 0, bpm: 90, lengthMs: 30000 }),
  ]);
  const keys = (list: typeof songs) => list.map(s => s.dirName).join('|');
  assert(keys(sortLibrarySongs(songs, 'added')) === '20 B|30 C|10 A|40 D', 'join 时间正序: 早→晚, 缺失最后');
  assert(keys(sortLibrarySongs(songs, 'added', 'desc')) === '10 A|30 C|20 B|40 D', '加入时间倒序: 晚→早, 缺失最后');
  assert(keys(sortLibrarySongs(songs, 'star')) === '40 D|10 A|20 B|30 C', '星级正序: 低→高, null 最后');
  assert(keys(sortLibrarySongs(songs, 'star', 'desc')) === '20 B|10 A|40 D|30 C', '星级倒序: 高→低, null 最后');
  assert(keys(sortLibrarySongs(songs, 'bpm')) === '40 D|10 A|20 B|30 C', 'BPM 正序: 低→高, 缺失最后');
  assert(keys(sortLibrarySongs(songs, 'bpm', 'desc')) === '20 B|10 A|40 D|30 C', 'BPM 倒序: 高→低, 缺失最后');
  assert(keys(sortLibrarySongs(songs, 'length')) === '40 D|10 A|20 B|30 C', '时长时间正序: 短→长, 缺失最后');
  assert(keys(sortLibrarySongs(songs, 'diffs', 'desc', 'romanised')) === '10 A|20 B|30 C|40 D', '难度数倒序 (全部 1 时按罗马音标题)');
}

section('曲库: 原始语言 / 罗马音');
{
  const songs = buildLibrarySongs([
    E('10 A', 'a.osu', 'Easy', 4, { title: 'Alpha Roman', titleUnicode: 'Zulu', artist: 'RomanA', artistUnicode: 'Zed' }),
    E('20 B', 'b.osu', 'Hard', 6, { title: 'Beta Roman', titleUnicode: 'Yankee', artist: 'RomanB', artistUnicode: 'Yak' }),
    E('30 C', 'c.osu', 'Easy', null, { title: 'Gamma Roman', titleUnicode: 'Xray', artist: 'RomanC', artistUnicode: 'Xen' }),
    E('40 D', 'd.osu', 'Easy', 3, { title: 'Delta Roman', titleUnicode: 'Whiskey', artist: 'RomanD', artistUnicode: 'Wok' }),
  ]);
  const a = songs.find(s => s.dirName === '10 A')!;
  assert(songTitle(a, 'original') === 'Zulu' && songTitle(a, 'romanised') === 'Alpha Roman',
    '原文优先 TitleUnicode, 罗马音优先 Title');
  assert(songArtist(a, 'original') === 'Zed' && songArtist(a, 'romanised') === 'RomanA',
    '原文优先 ArtistUnicode, 罗马音优先 Artist');
  const fallback = buildLibrarySongs([E('50 E', 'e.osu', 'Easy', 1, { title: 'Only Roman', titleUnicode: '', artist: 'OnlyA', artistUnicode: '' })])[0]!;
  assert(songTitle(fallback, 'original') === 'Only Roman' && songArtist(fallback, 'original') === 'OnlyA',
    '原文模式在 Unicode 字段为空时回退 Title/Artist');
  const keys = (list: typeof songs) => list.map(s => s.dirName).join('|');
  assert(keys(sortLibrarySongs(songs, 'title', 'asc', 'original')) === '40 D|30 C|20 B|10 A',
    '按标题正序使用原文 (Whiskey→Xray→Yankee→Zulu)');
  assert(keys(sortLibrarySongs(songs, 'title', 'asc', 'romanised')) === '10 A|20 B|40 D|30 C',
    '按标题正序使用罗马音 (Alpha→Beta→Delta→Gamma)');
  const groupsOriginal = groupLibrarySongs(songs, 'artist', 'original').map(g => g.label);
  const groupsRoman = groupLibrarySongs(songs, 'artist', 'romanised').map(g => g.label);
  assert(groupsOriginal.join(',') === 'Wok,Xen,Yak,Zed', `按艺术家分组使用原文 (${groupsOriginal.join(',')})`);
  assert(groupsRoman.join(',') === 'RomanA,RomanB,RomanC,RomanD', `按艺术家分组使用罗马音 (${groupsRoman.join(',')})`);
}

section('曲库: 偏好持久化 (方向/原文 + 旧版兼容)');
{
  const store = new Map<string, string>();
  const storage: LibraryStorageLike = { getItem: k => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); } };
  const def = loadLibraryViewPrefs(storage);
  assert(def.sortBy === 'dir' && def.sortDir === 'asc' && def.groupBy === 'none' && def.metadataMode === 'original',
    '无保存记录 → 默认目录/正序/不分组/原文');
  saveLibraryViewPrefs({ sortBy: 'added', sortDir: 'desc', groupBy: 'artist', metadataMode: 'romanised' }, storage);
  const saved = loadLibraryViewPrefs(storage);
  assert(saved.sortBy === 'added' && saved.sortDir === 'desc' && saved.groupBy === 'artist' && saved.metadataMode === 'romanised',
    '四项偏好读写一致');
  assert(store.get(LIBRARY_VIEW_STORAGE_KEY) === JSON.stringify({ sortBy: 'added', sortDir: 'desc', groupBy: 'artist', metadataMode: 'romanised' }),
    'localStorage JSON 含 sortDir/metadataMode');
  store.set(LIBRARY_VIEW_STORAGE_KEY, '{"sortBy":"star","groupBy":"artist"}');
  const old = loadLibraryViewPrefs(storage);
  assert(old.sortBy === 'star' && old.sortDir === 'asc' && old.groupBy === 'artist' && old.metadataMode === 'original',
    'v710 旧偏好没有新字段时补齐默认 (star/artist + 正序 + 原文)');
  store.set(LIBRARY_VIEW_STORAGE_KEY, '{"sortBy":"added","sortDir":"sideways","groupBy":"artist","metadataMode":"klingon"}');
  const bad = loadLibraryViewPrefs(storage);
  assert(bad.sortBy === 'added' && bad.sortDir === 'asc' && bad.groupBy === 'artist' && bad.metadataMode === 'original',
    '非法方向/显示语言回退默认, 其他字段保留');
}

if (failures) { console.error(`\nV711_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV711_TESTS_PASSED');
