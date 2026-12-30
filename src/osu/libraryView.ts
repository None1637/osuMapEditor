// v703: 曲库歌曲分组/排序/可见性偏好的纯函数层 (可单测)
// 旧曲库按「难度」平铺; 本版以本地歌曲目录 (dirName) 作为歌曲条目, 同目录多难度合并,
// 歌曲内难度固定按星数升序 (无星数/非 std 排末尾)。排序类别与分组模式写入 localStorage。
import type { LibraryIndexEntry } from './libraryIndex';

export type LibrarySortBy = 'dir' | 'title' | 'artist' | 'creator' | 'added' | 'bpm' | 'star' | 'length' | 'diffs';
export type LibraryGroupBy = 'none' | 'artist' | 'creator' | 'title' | 'star' | 'bpm' | 'length' | 'source' | 'added';
export type LibrarySortDir = 'asc' | 'desc'; // v711: 正序 / 倒序
export type LibraryMetadataMode = 'original' | 'romanised'; // v711: 原始语言 / 罗马音

export const LIBRARY_SORT_VALUES: readonly LibrarySortBy[] = [
  'dir', 'title', 'artist', 'creator', 'added', 'bpm', 'star', 'length', 'diffs',
];
export const LIBRARY_GROUP_VALUES: readonly LibraryGroupBy[] = [
  'none', 'artist', 'creator', 'title', 'star', 'bpm', 'length', 'source', 'added',
];
export const LIBRARY_SORT_DIR_VALUES: readonly LibrarySortDir[] = ['asc', 'desc'];
export const LIBRARY_METADATA_VALUES: readonly LibraryMetadataMode[] = ['original', 'romanised'];

export interface LibrarySong {
  key: string;                 // 本地歌曲目录名 (BeatmapSet 对应一个目录)
  dirName: string;
  title: string;
  titleUnicode: string;
  artist: string;
  artistUnicode: string;
  creator: string;
  source: string;
  entries: LibraryIndexEntry[]; // 已按星数升序
  bpm: number;                 // 歌曲内最大值 (lazer aggregate max)
  lengthMs: number;
  addedAt: number;             // 本地可得的加入/修改时间 (lastModified 最大值)
  maxStar: number | null;
  minStar: number | null;
}

export interface LibrarySongBucket {
  key: string;
  label: string;               // 空串 = UI 用本地化兜底 (来源为空/星数待算等)
  order: number;
  songs: LibrarySong[];
}

export interface LibraryViewPrefs {
  sortBy: LibrarySortBy;
  sortDir: LibrarySortDir;
  groupBy: LibraryGroupBy;
  metadataMode: LibraryMetadataMode;
}

export const LIBRARY_VIEW_STORAGE_KEY = 'osu-editor:library-view';

export const DEFAULT_LIBRARY_VIEW_PREFS: LibraryViewPrefs = {
  sortBy: 'dir', sortDir: 'asc', groupBy: 'none', metadataMode: 'original',
};

export interface LibraryStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** v711: 原始语言优先 (TitleUnicode/ArtistUnicode, 缺失回退 Title/Artist); romanised 反向优先 */
export const songTitle = (s: LibrarySong, mode: LibraryMetadataMode = 'original') =>
  mode === 'romanised' ? (s.title || s.titleUnicode || s.dirName) : (s.titleUnicode || s.title || s.dirName);
export const songArtist = (s: LibrarySong, mode: LibraryMetadataMode = 'original') =>
  mode === 'romanised' ? (s.artist || s.artistUnicode || '') : (s.artistUnicode || s.artist || '');

const cmpText = (a: string, b: string) => a.localeCompare(b);

/** 难度排序: 星数升序, 无星数排末尾; 同星数按模式/难度名稳定排序 (对应 lazer compareDifficulty) */
export function compareSongDifficulties(a: LibraryIndexEntry, b: LibraryIndexEntry): number {
  const as = a.star, bs = b.star;
  if (as != null && bs != null && as !== bs) return as - bs;
  if (as == null && bs != null) return 1;
  if (as != null && bs == null) return -1;
  return a.mode - b.mode || cmpText(a.version || '', b.version || '') || cmpText(a.fileName, b.fileName);
}

/** 同目录多难度 → 单首歌曲条目; entries 保留全部难度并按星数升序 */
export function buildLibrarySongs(entries: readonly LibraryIndexEntry[]): LibrarySong[] {
  const byDir = new Map<string, LibraryIndexEntry[]>();
  for (const e of entries) {
    const list = byDir.get(e.dirName);
    if (list) list.push(e); else byDir.set(e.dirName, [e]);
  }
  const out: LibrarySong[] = [];
  for (const [dirName, list] of byDir) {
    const entriesSorted = [...list].sort(compareSongDifficulties);
    const meta = entriesSorted.find(e => !e.partial && (e.title || e.titleUnicode || e.artist || e.artistUnicode))
      ?? entriesSorted.find(e => !e.partial)
      ?? entriesSorted.find(e => e.title || e.titleUnicode || e.artist || e.artistUnicode)
      ?? entriesSorted[0]!;
    let maxStar: number | null = null, minStar: number | null = null;
    let bpm = 0, lengthMs = 0, addedAt = 0;
    for (const e of entriesSorted) {
      if (e.star != null && Number.isFinite(e.star)) {
        if (maxStar === null || e.star > maxStar) maxStar = e.star;
        if (minStar === null || e.star < minStar) minStar = e.star;
      }
      if (Number.isFinite(e.bpm) && e.bpm > bpm) bpm = e.bpm;
      if (Number.isFinite(e.lengthMs) && e.lengthMs > lengthMs) lengthMs = e.lengthMs;
      if (Number.isFinite(e.lastModified) && e.lastModified > addedAt) addedAt = e.lastModified;
    }
    out.push({
      key: dirName, dirName,
      title: meta.title, titleUnicode: meta.titleUnicode,
      artist: meta.artist, artistUnicode: meta.artistUnicode,
      creator: meta.creator, source: meta.source,
      entries: entriesSorted, bpm, lengthMs, addedAt, maxStar, minStar,
    });
  }
  return out;
}

const titleOrder = (a: LibrarySong, b: LibrarySong, mode: LibraryMetadataMode = 'original') =>
  cmpText(songTitle(a, mode), songTitle(b, mode));

/** v711: 数值字段比较 — 缺失值始终排末尾, 方向只影响有效值 */
function orderedMetric(a: number | null, b: number | null, dir: number): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return (a - b) * dir;
}

/**
 * 歌曲级排序 (lazer BeatmapCarouselFilterSorting 的 aggregate 语义):
 * 星级/BPM/时长取组内最大值; 加入时间取组内最新时间并按日期倒序 (最新在前)。
 */
export function sortLibrarySongs(
  songs: readonly LibrarySong[],
  sortBy: LibrarySortBy,
  sortDir: LibrarySortDir = 'asc',
  metadataMode: LibraryMetadataMode = 'original',
): LibrarySong[] {
  const out = [...songs];
  const dir = sortDir === 'desc' ? -1 : 1;
  const byTitle = (a: LibrarySong, b: LibrarySong) => titleOrder(a, b, metadataMode);
  out.sort((a, b) => {
    let d = 0;
    switch (sortBy) {
      case 'dir': d = cmpText(a.dirName, b.dirName) * dir; break;
      case 'title': d = byTitle(a, b) * dir; break;
      case 'artist': d = cmpText(songArtist(a, metadataMode), songArtist(b, metadataMode)) * dir; break;
      case 'creator': d = cmpText(a.creator, b.creator) * dir; break;
      // v711: 统一正序 (加入时间早→晚, BPM/星级/时长小→大); 方向由 sortDir 控制, 缺失值始终在末尾
      case 'added': d = orderedMetric(a.addedAt > 0 ? a.addedAt : null, b.addedAt > 0 ? b.addedAt : null, dir); break;
      case 'bpm': d = orderedMetric(a.bpm > 0 ? a.bpm : null, b.bpm > 0 ? b.bpm : null, dir); break;
      case 'star': d = orderedMetric(a.maxStar, b.maxStar, dir); break;
      case 'length': d = orderedMetric(a.lengthMs > 0 ? a.lengthMs : null, b.lengthMs > 0 ? b.lengthMs : null, dir); break;
      case 'diffs': d = (a.entries.length - b.entries.length) * dir; break;
    }
    return d || byTitle(a, b) || cmpText(a.dirName, b.dirName);
  });
  return out;
}

interface GroupDef { key: string; label: string; order: number }

function namedGroup(prefix: string, value: string): GroupDef {
  const v = value.trim();
  if (!v) return { key: `${prefix}:unknown`, label: '', order: Number.MAX_SAFE_INTEGER };
  return { key: `${prefix}:${v.toLocaleLowerCase()}`, label: v, order: 0 };
}

function groupDef(song: LibrarySong, groupBy: Exclude<LibraryGroupBy, 'none'>, metadataMode: LibraryMetadataMode = 'original'): GroupDef {
  switch (groupBy) {
    case 'artist': return namedGroup('artist', songArtist(song, metadataMode));
    case 'creator': return namedGroup('creator', song.creator);
    case 'title': return namedGroup('title', songTitle(song, metadataMode));
    case 'source': return namedGroup('source', song.source);
    case 'star': {
      if (song.maxStar == null) return { key: 'star:unknown', label: '', order: Number.MAX_SAFE_INTEGER };
      const n = Math.floor(song.maxStar);
      if (n < 1) return { key: 'star:0', label: '<1.00', order: 0 };
      if (n >= 15) return { key: 'star:15', label: '15.00+', order: 15 };
      return { key: `star:${n}`, label: `${n}.00–${n + 1}.00`, order: n };
    }
    case 'bpm': {
      if (!(song.bpm > 0)) return { key: 'bpm:unknown', label: '', order: Number.MAX_SAFE_INTEGER };
      if (song.bpm < 60) return { key: 'bpm:0', label: '<60 BPM', order: 50 };
      if (song.bpm >= 300) return { key: 'bpm:300', label: '300+ BPM', order: 301 };
      const bucket = Math.floor(song.bpm / 10) * 10;
      return { key: `bpm:${bucket}`, label: `${bucket}–${bucket + 9} BPM`, order: bucket };
    }
    case 'length': {
      if (!(song.lengthMs > 0)) return { key: 'length:unknown', label: '', order: Number.MAX_SAFE_INTEGER };
      if (song.lengthMs <= 60000) return { key: 'length:1', label: '≤1:00', order: 1 };
      for (let i = 2; i <= 5; i++) {
        if (song.lengthMs <= i * 60000) return { key: `length:${i}`, label: `≤${i}:00`, order: i };
      }
      if (song.lengthMs <= 600000) return { key: 'length:10', label: '≤10:00', order: 10 };
      return { key: 'length:11', label: '>10:00', order: 11 };
    }
    case 'added': {
      if (!(song.addedAt > 0)) return { key: 'added:unknown', label: '', order: Number.MAX_SAFE_INTEGER };
      const d = new Date(song.addedAt);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const at = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      return { key: `added:${day}`, label: day, order: -at };
    }
  }
}

/**
 * 歌曲分组。组内保持传入的歌曲排序; 组按 order + 标题排列 (最新日期组在前,
 * 字母/名称组按名称, 星级/BPM/时长按桶升序, 未知项在末尾)。
 */
export function groupLibrarySongs(
  songs: readonly LibrarySong[],
  groupBy: LibraryGroupBy,
  metadataMode: LibraryMetadataMode = 'original',
): LibrarySongBucket[] {
  if (groupBy === 'none') return [{ key: 'none', label: '', order: 0, songs: [...songs] }];
  const buckets = new Map<string, LibrarySongBucket>();
  for (const song of songs) {
    const d = groupDef(song, groupBy, metadataMode);
    const bucket = buckets.get(d.key);
    if (bucket) bucket.songs.push(song);
    else buckets.set(d.key, { key: d.key, label: d.label, order: d.order, songs: [song] });
  }
  return [...buckets.values()].sort((a, b) => a.order - b.order || cmpText(a.label, b.label));
}

function defaultStorage(): LibraryStorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** 读取排序/分组偏好; 旧版本或损坏值逐项回退默认, 保留可识别字段 */
export function loadLibraryViewPrefs(storage: LibraryStorageLike | null = defaultStorage()): LibraryViewPrefs {
  if (!storage) return { ...DEFAULT_LIBRARY_VIEW_PREFS };
  let raw: unknown = null;
  try { raw = JSON.parse(storage.getItem(LIBRARY_VIEW_STORAGE_KEY) ?? 'null'); } catch { raw = null; }
  const obj = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const sortBy = LIBRARY_SORT_VALUES.includes(obj.sortBy as LibrarySortBy)
    ? obj.sortBy as LibrarySortBy : DEFAULT_LIBRARY_VIEW_PREFS.sortBy;
  const sortDir = LIBRARY_SORT_DIR_VALUES.includes(obj.sortDir as LibrarySortDir)
    ? obj.sortDir as LibrarySortDir : DEFAULT_LIBRARY_VIEW_PREFS.sortDir;
  const groupBy = LIBRARY_GROUP_VALUES.includes(obj.groupBy as LibraryGroupBy)
    ? obj.groupBy as LibraryGroupBy : DEFAULT_LIBRARY_VIEW_PREFS.groupBy;
  const metadataMode = LIBRARY_METADATA_VALUES.includes(obj.metadataMode as LibraryMetadataMode)
    ? obj.metadataMode as LibraryMetadataMode : DEFAULT_LIBRARY_VIEW_PREFS.metadataMode;
  return { sortBy, sortDir, groupBy, metadataMode };
}

export function saveLibraryViewPrefs(prefs: LibraryViewPrefs, storage: LibraryStorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(LIBRARY_VIEW_STORAGE_KEY, JSON.stringify({
      sortBy: prefs.sortBy, sortDir: prefs.sortDir, groupBy: prefs.groupBy, metadataMode: prefs.metadataMode,
    }));
  } catch { /* 隐私模式/配额忽略 */ }
}
