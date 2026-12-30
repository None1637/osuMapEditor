// v703 纯函数断言: 同曲多难度合并、组内星序、加入时间排序、分组、偏好记忆、星数搜索
import {
  buildLibrarySongs, compareSongDifficulties, groupLibrarySongs, sortLibrarySongs,
  loadLibraryViewPrefs, saveLibraryViewPrefs, songArtist, songTitle,
  LIBRARY_VIEW_STORAGE_KEY, type LibraryStorageLike,
} from '../../src/osu/libraryView';
import type { LibraryIndexEntry } from '../../src/osu/libraryIndex';
import { matchLibraryEntry, parseLibraryQuery } from '../../src/osu/librarySearch';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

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

// 1) 同目录多难度 → 单首歌; 组内难度按星数升序, 无星数/非 std 在末尾
{
  const entries = [
    E('10 Artist - Song', 'hard.osu', 'Hard', 5.2),
    E('10 Artist - Song', 'easy.osu', 'Easy', 2.1),
    E('10 Artist - Song', 'unrated.osu', 'Unrated', null),
    E('10 Artist - Song', 'taiko.osu', 'Taiko', 4.0, { mode: 1 }),
  ];
  const before = JSON.stringify(entries);
  const songs = buildLibrarySongs(entries);
  assert(songs.length === 1, '同目录 4 个难度合并为 1 个歌曲条目');
  const song = songs[0]!;
  assert(song.entries.length === 4 && song.entries.map(e => e.fileName).join(',') === 'easy.osu,taiko.osu,hard.osu,unrated.osu',
    '歌曲内难度固定按星数升序 (2.1 → 4.0 → 5.2 → null)');
  assert(song.maxStar === 5.2 && song.minStar === 2.1, '歌曲聚合最大/最小星数');
  assert(compareSongDifficulties(entries[1]!, entries[0]!) < 0 && compareSongDifficulties(entries[2]!, entries[0]!) > 0,
    '难度比较器: 有星数按星数, null 末尾');
  assert(JSON.stringify(entries) === before, 'buildLibrarySongs 不修改输入数组顺序');
  assert(songArtist(song) === 'Artist - Song' && songTitle(song) === 'Artist - Song', '歌曲代表元数据取完整条目');
}

// 2) 同标题不同目录仍是两首歌 (歌曲身份 = BeatmapSet 目录, 不按标题误合并)
{
  const a = E('10 Same - Title', 'a.osu', 'Easy', 2.0);
  const b = E('20 Same - Title', 'b.osu', 'Hard', 6.0, { title: 'Same', artist: 'Other' });
  const songs = buildLibrarySongs([a, b]);
  assert(songs.length === 2 && songs.map(s => s.dirName).join(',') === '10 Same - Title,20 Same - Title',
    '不同目录即使标题相同也保持两首歌曲');
}

// 3) 歌曲排序: 星级按组内最大值 (lazer aggregate max), 加入时间最新在前, 缺失时间末尾
{
  const songs = buildLibrarySongs([
    E('30 Song C', 'c1.osu', 'Easy', 3.0, { lastModified: 1000 }),
    E('30 Song C', 'c2.osu', 'Hard', 6.5, { lastModified: 1000 }),
    E('10 Song A', 'a.osu', 'Normal', 4.0, { lastModified: 3000 }),
    E('20 Song B', 'b.osu', 'Hard', 2.0, { lastModified: 2000 }),
    E('40 Song D', 'd.osu', 'Easy', null, { lastModified: 0 }),
  ]);
  const byStar = sortLibrarySongs(songs, 'star').map(s => s.dirName);
  assert(byStar.join('|') === '20 Song B|10 Song A|30 Song C|40 Song D',
    '星级排序: 歌曲按组内最大星数升序, 无星数最后');
  const byAddedAsc = sortLibrarySongs(songs, 'added').map(s => s.dirName);
  assert(byAddedAsc.join('|') === '30 Song C|20 Song B|10 Song A|40 Song D',
    '加入时间正序: 最早 lastModified 在前, 缺失时间最后 (v711 默认正序)');
  const byAddedDesc = sortLibrarySongs(songs, 'added', 'desc').map(s => s.dirName);
  assert(byAddedDesc.join('|') === '10 Song A|20 Song B|30 Song C|40 Song D',
    '加入时间倒序: 最新 lastModified 在前, 缺失时间最后');
  const byStarDesc = sortLibrarySongs(songs, 'star', 'desc').map(s => s.dirName);
  assert(byStarDesc.join('|') === '30 Song C|10 Song A|20 Song B|40 Song D',
    '星级倒序: 最高星数在前, 无星数最后 (v711)');
}

// 4) 分组: 艺术家/来源/星级桶/长度/加入日期; 组内保持排序次序, 组按桶升序
{
  const songs = buildLibrarySongs([
    E('1 A - One', 'a.osu', 'Easy', 1.2, { artist: 'Zeta', lastModified: 1700000000000, lengthMs: 30000 }),
    E('2 A - Two', 'b.osu', 'Easy', 8.7, { artist: 'Alpha', lastModified: 1701000000000, lengthMs: 200000 }),
    E('3 A - Three', 'c.osu', 'Easy', 8.9, { artist: 'Zeta', lastModified: 1702000000000, lengthMs: 500000 }),
  ]);
  const byArtist = groupLibrarySongs(songs, 'artist');
  assert(byArtist.length === 2 && byArtist.map(g => g.label).join(',') === 'Alpha,Zeta', '艺术家分组按名称排列');
  assert(byArtist.find(g => g.label === 'Zeta')!.songs.length === 2, '同艺术家两首歌归入同组');
  const byStar = groupLibrarySongs(songs, 'star');
  assert(byStar.map(g => g.key).join(',') === 'star:1,star:8' && byStar[1]!.songs.length === 2,
    '星级分组按 floor(maxStar) 成桶: 1.2→<2, 8.7/8.9→8');
  const byLength = groupLibrarySongs(songs, 'length');
  assert(byLength.map(g => g.key).join(',') === 'length:1,length:4,length:10', '时长分组: ≤1:00 / ≤4:00 / ≤10:00');
  const byDate = groupLibrarySongs(songs, 'added');
  assert(byDate.length === 3 && byDate[0]!.order < byDate[1]!.order, '加入时间分组按日期倒序 (最新组在前)');
  const unsourced = groupLibrarySongs([E('5 X', 'x.osu', 'Easy', 1, { source: '' })], 'source')[0]!;
  assert(unsourced.key === 'source:unknown' && unsourced.label === '' && unsourced.order === Number.MAX_SAFE_INTEGER,
    '空来源进入 unknown 分组并在末尾 (标签由 UI 本地化)');
  const none = groupLibrarySongs(songs, 'none');
  assert(none.length === 1 && none[0]!.songs.length === 3, '不分组时单组包含全部歌曲');
}

// 5) 排序/分组偏好持久化 (localStorage 语义; 损坏字段逐项回退, 合法字段保留)
{
  const store = new Map<string, string>();
  const storage: LibraryStorageLike = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => { store.set(k, v); },
  };
  assert(loadLibraryViewPrefs(storage).sortBy === 'dir' && loadLibraryViewPrefs(storage).sortDir === 'asc'
    && loadLibraryViewPrefs(storage).groupBy === 'none' && loadLibraryViewPrefs(storage).metadataMode === 'original',
    '无保存记录 → 默认目录排序 + 正序 + 不分组 + 原文');
  saveLibraryViewPrefs({ sortBy: 'added', sortDir: 'desc', groupBy: 'artist', metadataMode: 'romanised' }, storage);
  const saved = loadLibraryViewPrefs(storage);
  assert(saved.sortBy === 'added' && saved.sortDir === 'desc' && saved.groupBy === 'artist' && saved.metadataMode === 'romanised',
    '保存后读回排序类别/方向/分组/显示语言');
  assert(store.get(LIBRARY_VIEW_STORAGE_KEY) === JSON.stringify({ sortBy: 'added', sortDir: 'desc', groupBy: 'artist', metadataMode: 'romanised' }),
    'localStorage 键 osu-editor:library-view 保存 JSON (v711: +sortDir/metadataMode)');
  store.set(LIBRARY_VIEW_STORAGE_KEY, '{"sortBy":"star","groupBy":"bad-value"}');
  const partial = loadLibraryViewPrefs(storage);
  assert(partial.sortBy === 'star' && partial.sortDir === 'asc' && partial.groupBy === 'none' && partial.metadataMode === 'original',
    '损坏/旧版缺失字段回退默认, 合法排序字段保留');
  store.set(LIBRARY_VIEW_STORAGE_KEY, '{"sortBy":"added","sortDir":"sideways","groupBy":"artist","metadataMode":"klingon"}');
  const bad = loadLibraryViewPrefs(storage);
  assert(bad.sortBy === 'added' && bad.sortDir === 'asc' && bad.groupBy === 'artist' && bad.metadataMode === 'original',
    '非法方向/显示语言回退默认, 其他字段保留');
  store.set(LIBRARY_VIEW_STORAGE_KEY, '{broken json');
  assert(loadLibraryViewPrefs(storage).sortBy === 'dir', '损坏 JSON 回退默认');
  assert(loadLibraryViewPrefs(null).sortBy === 'dir', '无 localStorage 环境回退默认');
}

// 6) 星数搜索确实读取条目的 star 字段 (排序/筛选的前提是后台已写入星数)
{
  const q = parseLibraryQuery('star>4.5');
  assert(matchLibraryEntry(q, E('1 A', 'a.osu', 'Hard', 5.2)), 'star>4.5 命中 5.2 星条目');
  assert(!matchLibraryEntry(q, E('1 A', 'a.osu', 'Easy', 2.1)), 'star>4.5 排除 2.1 星条目');
  assert(!matchLibraryEntry(q, E('1 A', 'a.osu', 'Unrated', null)), '无星数条目不被星数条件命中');
  assert(matchLibraryEntry(parseLibraryQuery('sr<=3'), E('1 A', 'a.osu', 'Easy', 2.1)), 'sr<=3 命中 2.1 星条目');
}

if (failures) { console.error(`v703 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v703 tests.ts: 全部断言通过');
