import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, FolderOpen, Languages, Layers, Music, Search, Settings2, Star, TriangleAlert, X } from 'lucide-react'; // v181: 📁/⚠/✕/★ → lucide; v703: 歌曲难度数; v710: 曲库改版图标; v711: 排序方向/原文
import { store } from '../osu/store';
import { fetchServerDirs, readServerFileBatch, serverDir } from '../osu/serverFs';
import { getElectronAPI } from '../osu/electronBridge'; // v609
import { openServerDifficulty } from '../osu/electronMenu';
import { scanServerFileManifest, scanServerLibraryIndex, serverDirectories, serverSkeletons } from '../osu/serverLibraryIndex'; // v575/v576
import { fetchServerDirsEntries, fetchServerLibrarySnapshot, mergeServerDirEntries } from '../osu/serverLibrarySync'; // v733: 监听增量刷新 / 静默完整校验
import {
  asDirLike, dirHandleFromDropEx, getDirBackgroundUrl,
  getLastPersistError, getLastRestoreReason, getRememberedSongsDir, idbLibraryIndexGet, idbLibraryIndexMetaGet, idbLibraryIndexMetaPut, idbLibraryIndexPut,
  idbSelfTest, isFileSystemAccessSupported, listDifficulties, loadDifficulty,
  persistSongsDirHandle, pickSongsDir, rememberSongsDir, requestReadPermission, restoreSongsDir, scanSongDirs,
  type FsDirLike, type FsFileLike,
} from '../osu/library';
import { buildLibraryIndexAuto, enumerateDifficultySkeletons, parseIndexEntry, type LibraryIndexEntry } from '../osu/libraryIndex'; // v290/v297 (worker 索引)/v299 (文件名骨架); v403: parseIndexEntry (选中谱面插队解析); v703: 星级改由 libraryStars worker 计算
import { canTrustServerIndexCache, makeCompleteIndexMeta, makeIncompleteIndexMeta } from '../osu/libraryCache'; // v731: 完整索引标记 (启动免重扫)
import { matchLibraryEntry, matchLibraryEntryPartial, partialQueryNeedsIndex, parseLibraryQuery } from '../osu/librarySearch'; // v290; v403: 骨架条目文件名可搜
import { buildLibrarySongs, groupLibrarySongs, loadLibraryViewPrefs, saveLibraryViewPrefs, sortLibrarySongs, songArtist, songTitle, type LibraryGroupBy, type LibraryMetadataMode, type LibrarySong, type LibrarySortBy, type LibrarySortDir } from '../osu/libraryView'; // v703; v711: 排序方向/原文显示
import { runLibraryStarQueue } from '../osu/libraryStars'; // v703
import { tNow, useT } from '@/i18n'; // v346: 曲库面板 i18n
import { UiControl, UiIcon, UiText } from './uiLayout/UiControl'; // v537

type DirEntry = { name: string; handle: FsDirLike };

const ROW_H = 44; // v703: 歌曲卡片行高(px, 两行), 左侧虚拟化渲染用 (沿用 v303 的 44px 两行高度)
const GROUP_H = 28; // v703: 分组标题行高
const entryKey = (e: LibraryIndexEntry) => `${e.dirName}/${e.fileName}`;
// v717: 每轮星级泵最多处理 512 张后结束当前 Worker (下一轮自动新建)。
//   star 计算长驻 Worker 会按每张谱面留下一些无法回收的 V8 内存 (实测 ~0.2MB/张),
//   53k 曲库在单 Worker 里跑到数十张后会把 renderer 推到 OOM; 分块重建 Worker 释放 isolate 内存。
const STAR_PUMP_LIMIT = 512;
// v704: 只把真实文件拖放当作歌曲目录导入; 拖选文字/链接不进入导入状态
const isFileDrag = (e: React.DragEvent) => [...e.dataTransfer.types].includes('Files');

type LibraryListRow =
  | { kind: 'group'; key: string; label: string; count: number }
  | { kind: 'song'; key: string; song: LibrarySong };

// v128: 曲库会话缓存 — 第二次打开免重新扫描, 并记住上次位置 (滚动/搜索词/选中难度)。
// v290: 缓存结构换为索引条目 (扁平难度列表), 规则不变:
// 仅在用户显式刷新时失效: 「重新扫描」/「更换目录」/拖拽导入/授权后首扫 (都会走 startScan → 顶部清缓存);
// v575: 扫描中途关闭也保存骨架/进度, 重开保留视图并后台续扫, 不再每次清空重来。
interface LibraryCache {
  rootName: string;                    // 与恢复出的目录名一致才生效 (防换了 Songs 目录还用旧列表)
  entries: LibraryIndexEntry[];
  filter: string;
  selKey: string | null;
  scrollTop: number;
  complete?: boolean;                  // 旧缓存缺省视为完整 (旧版本只在完成后写缓存)
}
let libraryCache: LibraryCache | null = null;

// v733: 外部文件变动自动同步状态
//  - 本次应用会话内已校验/完整扫描过的 Songs 根路径 (避免每次打开曲库面板都重新做一次静默全量校验)
//  - 文件系统监听累计的待刷新顶层目录; 面板已关闭时保留到下次挂载继续处理
const autoVerifiedRoots = new Set<string>();
const autoVerifyInFlight = new Set<string>();
const pendingWatchDirs = new Set<string>();
let pendingWatchAll = false;

export function SongLibrary({ onClose }: { onClose: () => void }) {
  const t = useT(); // v346: i18n
  const supported = isFileSystemAccessSupported();
  const [root, setRoot] = useState<FsDirLike | null>(null);
  const [rootNative, setRootNative] = useState<FileSystemDirectoryHandle | null>(null); // 仅授权流程用
  const [permNeeded, setPermNeeded] = useState(false);
  const [entries, setEntries] = useState<LibraryIndexEntry[]>(() => libraryCache?.entries ?? []);
  const [indexing, setIndexing] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [uiError, setUiError] = useState<string | null>(null);
  const [filter, setFilter] = useState(() => libraryCache?.filter ?? '');
  // v703: 排序/分组条件从 localStorage 恢复; 重启/关闭面板都保持
  const [sortBy, setSortBy] = useState<LibrarySortBy>(() => loadLibraryViewPrefs().sortBy);
  const [sortDir, setSortDir] = useState<LibrarySortDir>(() => loadLibraryViewPrefs().sortDir); // v711: asc/desc
  const [groupBy, setGroupBy] = useState<LibraryGroupBy>(() => loadLibraryViewPrefs().groupBy);
  const [metadataMode, setMetadataMode] = useState<LibraryMetadataMode>(() => loadLibraryViewPrefs().metadataMode); // v711: 原文/罗马音
  const [starActive, setStarActive] = useState(false); // v710: 星级队列有任务/正在计算 (进度由 entries 派生)
  // v291: 默认选中当前编辑器打开的谱面 (索引渐进到达, 条目出现后由定位 effect 补滚动/背景)
  const curMapKey = (() => { const s = store.mapSource; return s ? `${s.dir.name}/${s.fileName}` : null; })();
  const [selKey, setSelKey] = useState<string | null>(() => curMapKey ?? libraryCache?.selKey ?? null);
  const [loadingBeatmap, setLoadingBeatmap] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [selBg, setSelBg] = useState<string | null>(null);
  // v296: starProg 状态已随全局星数队列一并移除
  const scanGenRef = useRef(0);
  const serverRootPathRef = useRef<string | null>(null); // v733: 当前服务器模式 Songs 绝对路径 (静默校验写 meta 用)
  const serverSyncChainRef = useRef<Promise<void>>(Promise.resolve()); // v733: 后台校验与目录增量刷新串行执行
  const dirsRef = useRef<DirEntry[]>([]);            // 目录名 → 句柄 (打开难度/取背景用, 不入缓存)
  const selKeyRef = useRef<string | null>(curMapKey ?? libraryCache?.selKey ?? null); // 双击同行 openDiff 时 state 尚未落地, 用 ref
  const entriesRef = useRef<LibraryIndexEntry[]>(entries); // v703: 星级批次合并后的完整列表 (写回索引缓存/跨批次基准)
  const starAbortRef = useRef<AbortController | null>(null); // v703: 关闭/重扫时终止星级队列
  const starCacheTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null); // v703: 星级结果节流落 IDB
  const starCacheWriteRef = useRef<(() => void) | null>(null);
  // v712: 星级批次结果先合并到 Map, 每 250ms 才回写一次 entries — 大曲库避免每 8 张一次全列表重渲染
  const starMergeRef = useRef<Map<string, number | null> | null>(null);
  const starMergeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // v710: 增量星级队列 — 索引期间的新完整条目随时入队, 不再等索引全部结束
  const starCtxRef = useRef<{ controller: AbortController; gen: number; rootName: string; serverMode: boolean } | null>(null);
  const starPendingRef = useRef<LibraryIndexEntry[]>([]);
  const starQueuedRef = useRef(new Set<string>());
  const starRunningRef = useRef(false);
  const pumpStarsRef = useRef<() => void>(() => {});
  const scrollToSelRef = useRef(!libraryCache);      // v291: 初次定位选中项后置 false (缓存恢复走旧滚动位置, 用户操作后不打扰)
  const programmaticScrollRef = useRef(false);       // v296: 程序 scrollTo 标记 (onScroll 里区分用户滚动, 避免误脱离跟随)
  const bgDirRef = useRef<string | null>(null);      // 当前背景所属目录 (同目录选中复用, 不重取)
  const bgSeqRef = useRef(0);                         // v712: 背景请求序号 — 快速切换时丢弃过期结果并释放其 objectURL
  // v403: 选中谱面插队 — 骨架条目 (partial) 被选中时立即按需解析其目录升级, 不等后台索引队列;
  //   upgradesRef = 升级叠加层 (后台批次同 key 到达时内容一致, 幂等); demandParsedRef 防重复触发
  const upgradesRef = useRef(new Map<string, LibraryIndexEntry>());
  const demandParsedRef = useRef(new Set<string>());
  const [upgradeTick, setUpgradeTick] = useState(0);
  // v164: 记录 mousedown 是否落在遮罩本体上 — 修复搜索框内按下、拖选文本到窗外松开时
  // click 落到共同祖先(遮罩)而误关窗口: 只有按下+松开都在遮罩本体上才关闭
  const backdropDownRef = useRef(false);
  // v128: 扫描完成标记 — 扫完/缓存恢复才允许写会话缓存
  const scanDoneRef = useRef(!!libraryCache);

  // 诊断日志(面板底部可见, 用于定位不同浏览器环境下的问题)
  const [log, setLog] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false); // v710: 诊断日志默认收起, 不再长期占底部空间
  const say = useCallback((s: string) => {
    console.log('[曲库]', s);
    setLog(prev => [...prev.slice(-6), new Date().toLocaleTimeString('zh-CN', { hour12: false }) + ' ' + s]);
  }, []);

  // 虚拟滚动状态; v128: 滚动位置初值取会话缓存 (记住上次位置)
  const listRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: libraryCache?.scrollTop ?? 0, height: 400 });

  useEffect(() => { entriesRef.current = entries; }, [entries]);
  useEffect(() => { saveLibraryViewPrefs({ sortBy, sortDir, groupBy, metadataMode }); }, [sortBy, sortDir, groupBy, metadataMode]); // v703: 排序/分组记忆; v711: +方向/原文

  // v710: 后台星级队列改为「索引期间增量运行」。
  //   每次 entries 刷新 (索引批次/缓存恢复) 后, 新出现的完整 osu!standard 条目立即入队;
  //   选中歌曲目录优先, worker 每批结果回写 entries + 节流落 IDB。
  //   旧实现只在索引全部完成后才启动, 大曲库在「索引中」阶段整列没有星数。
  /** v712: 把积累的星级结果一次性合并进 entries (合并期间保留最新值, 后到覆盖先到) */
  const flushStarMerges = useCallback(() => {
    if (starMergeTimerRef.current) { clearTimeout(starMergeTimerRef.current); starMergeTimerRef.current = null; }
    const pending = starMergeRef.current;
    starMergeRef.current = null;
    if (!pending || !pending.size) return;
    const prev = entriesRef.current;
    let changed = false;
    const next = prev.map(e => {
      const st = pending.get(entryKey(e));
      if (st === undefined || Object.is(e.star, st)) return e;
      changed = true;
      return { ...e, star: st };
    });
    if (changed) { entriesRef.current = next; setEntries(next); }
  }, []);

  const flushStarCache = useCallback(() => {
    flushStarMerges();
    if (starCacheTimerRef.current) { clearTimeout(starCacheTimerRef.current); starCacheTimerRef.current = null; }
    const write = starCacheWriteRef.current;
    starCacheWriteRef.current = null;
    write?.();
  }, [flushStarMerges]);

  /** 新扫描/新根目录: 结束旧队列并建立新的队列上下文 (gen 跟随 scanGenRef) */
  const resetStarQueue = useCallback((rootName: string, serverMode: boolean, gen: number) => {
    flushStarCache();
    if (starMergeTimerRef.current) { clearTimeout(starMergeTimerRef.current); starMergeTimerRef.current = null; }
    starMergeRef.current = null;
    starAbortRef.current?.abort();
    starAbortRef.current = null;
    starPendingRef.current = [];
    starQueuedRef.current.clear();
    starRunningRef.current = false;
    const controller = new AbortController();
    starAbortRef.current = controller;
    starCtxRef.current = { controller, gen, rootName, serverMode };
    setStarActive(false);
  }, [flushStarCache]);

  const pumpStars = useCallback(() => {
    if (starRunningRef.current) return;
    const ctx = starCtxRef.current;
    if (!ctx || ctx.gen !== scanGenRef.current) return;
    const batch = starPendingRef.current.splice(0, STAR_PUMP_LIMIT);
    if (!batch.length) { setStarActive(false); return; }
    starRunningRef.current = true;
    setStarActive(true);

    const cacheWrite = () => {
      // v731: 扫描中也写回已完成的条目作为续扫进度; 完整性由 libraryIndexMeta 判断 (扫描开始时已置为未完成)
      void idbLibraryIndexPut(ctx.rootName, entriesRef.current.filter(e => !e.partial)).catch(() => {});
    };
    starCacheWriteRef.current = cacheWrite;
    const scheduleCache = () => {
      if (starCacheTimerRef.current) clearTimeout(starCacheTimerRef.current);
      starCacheTimerRef.current = setTimeout(() => {
        starCacheTimerRef.current = null;
        if (!ctx.controller.signal.aborted && scanGenRef.current === ctx.gen) cacheWrite();
      }, 1500);
    };

    const readTexts = async (b: readonly LibraryIndexEntry[]): Promise<(string | null)[]> => {
      if (ctx.serverMode) {
        const files = await readServerFileBatch(b.map(e => `${e.dirName}/${e.fileName}`));
        const byRel = new Map(files.map(f => [f.rel.replace(/\\/g, '/'), f.text]));
        return b.map(e => byRel.get(`${e.dirName}/${e.fileName}`) ?? null);
      }
      return Promise.all(b.map(async e => {
        try {
          const d = dirsRef.current.find(x => x.name === e.dirName);
          if (!d) return null;
          const fh = await d.handle.getFileHandle(e.fileName);
          return await (await fh.getFile()).text();
        } catch {
          return null;
        }
      }));
    };

    void runLibraryStarQueue({
      entries: batch,
      getPriorityDir: () => {
        const k = selKeyRef.current;
        return k ? k.slice(0, k.lastIndexOf('/')) : null;
      },
      readTexts,
      onBatch: updates => {
        if (ctx.controller.signal.aborted || scanGenRef.current !== ctx.gen) return;
        // v712: 合并到待提交 Map, 由 250ms 定时器批量回写; 避免每个 8 张批次都复制/渲染整份列表
        let pending = starMergeRef.current;
        if (!pending) pending = starMergeRef.current = new Map();
        for (const u of updates) pending.set(u.key, u.star);
        if (starMergeTimerRef.current) return;
        starMergeTimerRef.current = setTimeout(() => {
          starMergeTimerRef.current = null;
          if (ctx.controller.signal.aborted || scanGenRef.current !== ctx.gen) { starMergeRef.current = null; return; }
          flushStarMerges();
          scheduleCache();
        }, 250);
      },
      isCancelled: () => ctx.controller.signal.aborted || scanGenRef.current !== ctx.gen,
      signal: ctx.controller.signal,
    }).then(() => {
      if (ctx.controller.signal.aborted || scanGenRef.current !== ctx.gen) return;
      flushStarCache(); // 完成时立即落库, 已算星数下次打开直接复用
    }).catch(() => { /* 被终止/出错的批次不再重试 */ }).finally(() => {
      if (starCtxRef.current !== ctx) return;
      starRunningRef.current = false;
      if (starPendingRef.current.length) pumpStarsRef.current();
      else { flushStarCache(); setStarActive(false); }
    });
  }, [flushStarCache, flushStarMerges]);
  pumpStarsRef.current = pumpStars;

  /** 把当前 entries 里尚未入队/未算星的完整条目加入队列 */
  const feedStars = useCallback((list: readonly LibraryIndexEntry[]) => {
    const ctx = starCtxRef.current;
    if (!ctx || ctx.gen !== scanGenRef.current || ctx.controller.signal.aborted) return;
    let added = false;
    for (const e of list) {
      if (e.mode !== 0 || e.star != null || e.partial) continue;
      const k = entryKey(e);
      if (starQueuedRef.current.has(k)) continue;
      starQueuedRef.current.add(k);
      starPendingRef.current.push(e);
      added = true;
    }
    if (added) { setStarActive(true); pumpStarsRef.current(); }
  }, []);

  // v703 接口保留: 扫描完成/缓存恢复时调用; 索引期间已增量入队的条目不会重复计算
  const startStarQueue = useCallback((list: LibraryIndexEntry[], rootName: string, serverMode: boolean) => {
    const cur = starCtxRef.current;
    if (cur && cur.gen === scanGenRef.current && cur.rootName === rootName
      && cur.serverMode === serverMode && !cur.controller.signal.aborted) {
      feedStars(list);
      return;
    }
    resetStarQueue(rootName, serverMode, scanGenRef.current);
    feedStars(list);
  }, [feedStars, resetStarQueue]);

  // v733: 服务器模式同步任务串行执行 — 静默完整校验与文件监听增量刷新都会改写 entriesRef / 索引缓存
  const enqueueServerSync = useCallback((task: () => Promise<void>) => {
    const next = serverSyncChainRef.current.then(task, task);
    serverSyncChainRef.current = next.catch(() => {});
    return next;
  }, []);

  /**
   * v733: 静默完整校验 — 每次应用会话首次打开曲库时在后台执行一次.
   * 读取分页 manifest, 未变更文件按 size+lastModified 复用缓存条目 (不重读内容), 自动发现应用未运行期间的
   * 外部新增/修改/删除. 不设置 indexing 状态, 首屏始终直接使用持久缓存.
   */
  const verifyServerIndexInBackground = useCallback(async (h: FsDirLike, rootPath: string | undefined, myGen: number) => {
    const key = rootPath ?? h.name;
    let done = false;
    try {
      const snapshot = await fetchServerLibrarySnapshot(entriesRef.current, () => scanGenRef.current !== myGen);
      if (!snapshot || scanGenRef.current !== myGen) return;
      const current = entriesRef.current;
      const currentByKey = new Map(current.map(e => [entryKey(e), e]));
      const next = snapshot.entries.map(e => {
        const cur = currentByKey.get(entryKey(e));
        // 与当前条目同 size+lastModified: 未变更文件, 保留校验期间已算好的星级
        return cur && cur.star != null && e.star == null
          && cur.size === e.size && cur.lastModified === e.lastModified
          ? { ...e, star: cur.star } : e;
      });
      dirsRef.current = snapshot.dirNames.map(name => ({ name, handle: serverDir('songs', name, name) }));
      const same = next.length === current.length && next.every((e, i) => {
        const c = current[i]!;
        return entryKey(e) === entryKey(c) && e.size === c.size && e.lastModified === c.lastModified
          && Object.is(e.star, c.star) && !!e.partial === !!c.partial;
      });
      const complete = next.filter(e => !e.partial);
      const rootAbs = rootPath ?? (await fetchServerDirs().catch(() => null))?.songsDir ?? undefined;
      if (scanGenRef.current !== myGen) return;
      if (!same) {
        for (const k of snapshot.changedKeys) starQueuedRef.current.delete(k);
        entriesRef.current = next;
        setEntries(next);
      }
      try {
        if (!same) await idbLibraryIndexPut(h.name, complete);
        // 条目未变化也刷新 savedAt: 可据此确认本次静默校验已完成
        await idbLibraryIndexMetaPut(h.name, makeCompleteIndexMeta(complete.length, rootAbs));
      } catch { say(tNow('library.index_cache_write_failed', 'Failed to write index cache (does not affect this session)')); }
      if (!same) startStarQueue([...next], h.name, true);
      done = true;
    } finally {
      autoVerifyInFlight.delete(key);
      if (done) autoVerifiedRoots.add(key);
    }
  }, [say, startStarQueue]);

  /**
   * v733: 文件系统监听 → 只刷新变动的顶层目录 (读取这些目录内的 .osu, 按 size+lastModified 复用未变更条目).
   * 目录被删除时其旧条目整体移除. 不遍历整棵曲库.
   */
  const refreshServerDirsFromWatcher = useCallback(async (h: FsDirLike, dirs: string[], myGen: number) => {
    if (scanGenRef.current !== myGen) throw new Error('stale');
    if (!dirs.length) return;
    const fresh = await fetchServerDirsEntries(dirs, () => scanGenRef.current !== myGen);
    if (scanGenRef.current !== myGen) throw new Error('stale');
    const current = entriesRef.current;
    const merged = mergeServerDirEntries(current, dirs, fresh);
    const target = new Set(dirs);
    const nextDirs = dirsRef.current.filter(d => !target.has(d.name));
    for (const dir of dirs) {
      const got = fresh.get(dir);
      if (got && got.length) nextDirs.push({ name: dir, handle: serverDir('songs', dir, dir) });
    }
    dirsRef.current = nextDirs.sort((a, b) => a.name.localeCompare(b.name));
    const same = merged.entries.length === current.length && merged.entries.every((e, i) => {
      const c = current[i]!;
      return entryKey(e) === entryKey(c) && e.size === c.size && e.lastModified === c.lastModified
        && Object.is(e.star, c.star) && !!e.partial === !!c.partial;
    });
    if (same) return;
    for (const k of merged.changedKeys) starQueuedRef.current.delete(k);
    entriesRef.current = merged.entries;
    setEntries(merged.entries);
    const complete = merged.entries.filter(e => !e.partial);
    const server = await fetchServerDirs().catch(() => null);
    try {
      await idbLibraryIndexPut(h.name, complete);
      await idbLibraryIndexMetaPut(h.name, makeCompleteIndexMeta(
        complete.length, server?.songsDir ?? serverRootPathRef.current ?? undefined));
    } catch { say(tNow('library.index_cache_write_failed', 'Failed to write index cache (does not affect this session)')); }
    startStarQueue([...merged.entries], h.name, true);
  }, [say, startStarQueue]);

  // v710: 索引批次/缓存恢复刷新 entries 后, 立刻把新出现的完整条目送入星级队列
  useEffect(() => { feedStars(entries); }, [entries, feedStars]);

  // 目录句柄枚举 (仅一层目录名, 不读文件 — 供打开难度/取背景)
  const collectDirs = useCallback(async (h: FsDirLike, myGen: number): Promise<DirEntry[] | null> => {
    const out: DirEntry[] = [];
    for await (const d of scanSongDirs(h)) {
      if (scanGenRef.current !== myGen) return null; // 已被新扫描取代
      out.push(d);
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
  }, []);

  // v297: 索引 UI 节流 — worker 批次只更新 pendingRef, 至多每 250ms 刷一次 setEntries
  // (此前每 50 文件一批就整表拷贝+重渲染, 索引期间主线程被占满, 界面卡死)
  const pendingEntriesRef = useRef<LibraryIndexEntry[] | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // v290: 扫描 = 构建/增量校验难度索引, 边扫边显示 (按批 yield, 让出主线程)
  // v297: native 句柄直传 worker (枚举/读文件/解析全在 worker); thorough=true 逐文件 stat
  // 彻底校验 (手动「重新扫描」), 否则 trustNames 快路径 (文件名集合一致即整目录复用缓存)
  const startScan = useCallback(async (h: FsDirLike, native: FileSystemDirectoryHandle | null = null, thorough = false, preserveView = false, rootPath?: string) => {
    const myGen = ++scanGenRef.current;
    // v710: 重扫先结束旧队列并把未落盘的星数写回; 新扫描从第一批 entries 起就增量算星
    resetStarQueue(h.name, h.serverRel !== undefined, myGen);
    if (!preserveView) libraryCache = null; // v575: 续扫保留会话视图; 显式扫描仍失效旧缓存
    scanDoneRef.current = false;
    // v297: 清掉上一次扫描遗留的节流 flush (防过期列表覆盖新扫描)
    if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
    pendingEntriesRef.current = null;
    upgradesRef.current.clear(); demandParsedRef.current.clear(); setUpgradeTick(0); // v403: 新扫描清空插队升级层
    setIndexing(true); setScanError(null);
    if (!preserveView) {
      setEntries([]); entriesRef.current = [];
      // v291: 重扫后选中回退到当前打开的谱面, 并重置自动定位 (条目出现后滚动到位)
      const ck = (() => { const s = store.mapSource; return s ? `${s.dir.name}/${s.fileName}` : null; })();
      setSelKey(ck); selKeyRef.current = ck; scrollToSelRef.current = true;
    }
    say(tNow('library.scan_started', 'Scan started…'));
    try {
      // v575: 服务器模式改走 manifest, 不再串行逐目录 /list
      const ds = h.serverRel === undefined ? await collectDirs(h, myGen) : [];
      if (ds === null) return;
      dirsRef.current = ds;
      // v290: 索引缓存立即可搜 → 后台 reconcile (只读 size+lastModified 比对, 新增/变更才重解析)
      // v576: IDB 挂起不能阻塞首批骨架; v578: 已有持久缓存直接恢复, 不再每次打开都全量 reconcile
      const cachedPromise = idbLibraryIndexGet<LibraryIndexEntry>(h.name).catch(() => null);
      let cached: LibraryIndexEntry[] | null = h.serverRel === undefined ? await cachedPromise : null;
      if (scanGenRef.current !== myGen) return;
      // v293: 优先为当前选中的谱面建索引 (回调取最新选中, 索引途中改选立即插队)
      const prioDir = () => { const k = selKeyRef.current; return k ? k.slice(0, k.lastIndexOf('/')) : null; };
      // v297: 节流 flush (至多 250ms 一次)
      const scheduleFlush = () => {
        if (!flushTimerRef.current) {
          flushTimerRef.current = setTimeout(() => {
            flushTimerRef.current = null;
            if (pendingEntriesRef.current) {
              entriesRef.current = pendingEntriesRef.current;
              setEntries(pendingEntriesRef.current);
              pendingEntriesRef.current = null;
            }
          }, 250);
        }
      };
      const flushNow = (list: LibraryIndexEntry[]) => {
        if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; }
        pendingEntriesRef.current = null;
        // v716: 索引/解析批次结束时的整表 flush 不能把已算好的星数清空
        //   (v710 回归: 索引中已显示星数, 终态 flush 后 0/41; 按 entryKey 保留已有星数)
        const prevStars = new Map<string, number>();
        for (const e of entriesRef.current) if (e.star != null) prevStars.set(entryKey(e), e.star);
        if (prevStars.size) {
          list = list.map(e => {
            if (e.star != null) return e;
            const st = prevStars.get(entryKey(e));
            return st === undefined ? e : { ...e, star: st };
          });
        }
        entriesRef.current = list;
        setEntries(list);
      };
      if (h.serverRel !== undefined) {
        // v731: 完整缓存带完整性标记 → 直接使用, 不再每次打开都遍历整棵 Songs 目录并逐文件 stat/重读
        if (!thorough && !preserveView) {
          const cachedNow = await Promise.race([cachedPromise, new Promise<LibraryIndexEntry[] | null>(resolve => setTimeout(() => resolve(null), 5000))]);
          if (scanGenRef.current !== myGen) return;
          if (cachedNow?.length) {
            const meta = await idbLibraryIndexMetaGet(h.name).catch(() => null);
            if (scanGenRef.current !== myGen) return;
            if (canTrustServerIndexCache(meta, cachedNow.length, rootPath)) {
              cached = cachedNow;
              dirsRef.current = [...new Set(cached.map(e => e.dirName))].sort()
                .map(name => ({ name, handle: serverDir('songs', name, name) }));
              flushNow(cached);
              scanDoneRef.current = true;
              say(tNow('library.restored_from_index_cache_fast', 'Restored {n} difficulties from index cache (no rescan)', { n: cached.length }));
              startStarQueue([...cached], h.name, true);
              if (rootPath) serverRootPathRef.current = rootPath;
              // v733: 本次应用会话首次打开 → 后台静默完整校验一次, 自动发现应用未运行期间的外部新增/修改/删除
              if (rootPath && !autoVerifiedRoots.has(rootPath) && !autoVerifyInFlight.has(rootPath)) {
                autoVerifyInFlight.add(rootPath);
                void enqueueServerSync(() => verifyServerIndexInBackground(h, rootPath, myGen))
                  .catch(() => { autoVerifyInFlight.delete(rootPath); });
              }
              return;
            }
            // 旧版缓存/未完成缓存: 先显示旧列表, 再走下方分页校验 (升级后完整校验一次, 完成后写入标记)
            dirsRef.current = [...new Set(cachedNow.map(e => e.dirName))].sort()
              .map(name => ({ name, handle: serverDir('songs', name, name) }));
            flushNow(cachedNow);
            say(tNow('library.restored_from_index_cache', 'Restored {n} difficulties from index cache, verifying in background…', { n: cachedNow.length }));
            cached = cachedNow;
          }
        }
        // v731: 即将完整校验 → 标记置为未完成; 中途关闭时缓存只作续扫进度, 下次启动继续校验 (不会当作完整索引直接信任)
        try { await idbLibraryIndexMetaPut(h.name, makeIncompleteIndexMeta(rootPath)); } catch { /* 标记写失败仅导致下次完整校验 */ }
        if (scanGenRef.current !== myGen) return;
        const manifest = [];
        const all: LibraryIndexEntry[] = [];
        // v576/v579: 无缓存时每页立即显示; 有缓存时保留完整旧列表, 避免重开缩水及每页全量重排
        for await (const files of scanServerFileManifest(() => scanGenRef.current !== myGen)) {
          manifest.push(...files);
          all.push(...serverSkeletons(files));
          if (!cached?.length) {
            dirsRef.current = serverDirectories(manifest);
            flushNow([...all]);
          }
        }
        if (scanGenRef.current !== myGen) return;
        cached = await Promise.race([cachedPromise, new Promise<null>(resolve => setTimeout(() => resolve(null), 2000))]);
        if (scanGenRef.current !== myGen) return;
        if (cached?.length) {
          // v579: 新清单一次性替换旧视图, 同 key 保留完整元数据; 后续 reconcile 只更新变化项
          const byKey = new Map(cached.map(e => [entryKey(e), e]));
          for (let i = 0; i < all.length; i++) all[i] = byKey.get(entryKey(all[i])) ?? all[i];
          dirsRef.current = serverDirectories(manifest);
          flushNow([...all]);
        }
        say(tNow('library.listed_skeletons', 'Listed {n} difficulties (parsed from file names), parsing details in background…', { n: all.length }));
        const idxByKey = new Map<string, number>();
        all.forEach((e, i) => idxByKey.set(entryKey(e), i));
        for await (const batch of scanServerLibraryIndex(manifest, cached, () => scanGenRef.current !== myGen)) {
          if (scanGenRef.current !== myGen) return;
          for (const e of batch) {
            const i = idxByKey.get(entryKey(e));
            if (i != null) all[i] = e; else { idxByKey.set(entryKey(e), all.length); all.push(e); }
          }
          pendingEntriesRef.current = [...all];
          scheduleFlush();
        }
        flushNow([...all]);
        scanDoneRef.current = true; // v128: 扫描完成
        say(tNow('library.index_done', 'Indexing complete: {diffs} difficulties / {dirs} directories', { diffs: all.length, dirs: dirsRef.current.length }));
        // v731: 落盘取 entriesRef (v716 起保留已算好的星数); 同时写完整性标记, 下次启动免重扫
        let scanRootPath = rootPath;
        if (!scanRootPath) scanRootPath = (await fetchServerDirs().catch(() => null))?.songsDir ?? undefined;
        if (scanGenRef.current !== myGen) return;
        const completeEntries = entriesRef.current.filter(e => !e.partial);
        try {
          await idbLibraryIndexPut(h.name, completeEntries);
          await idbLibraryIndexMetaPut(h.name, makeCompleteIndexMeta(completeEntries.length, scanRootPath));
        } catch { say(tNow('library.index_cache_write_failed', 'Failed to write index cache (does not affect this session)')); }
        if (scanRootPath) {
          serverRootPathRef.current = scanRootPath;
          autoVerifiedRoots.add(scanRootPath); // v733: 完整扫描已完成校验, 本次会话不再重复后台校验
        }
        startStarQueue([...all], h.name, true);
        return;
      }
      // v731: 原生模式同样在开始校验时把完整性标记置为未完成
      try { await idbLibraryIndexMetaPut(h.name, makeIncompleteIndexMeta()); } catch { /* 标记写失败仅导致下次完整校验 */ }
      if (scanGenRef.current !== myGen) return;
      const all: LibraryIndexEntry[] = [];
      if (cached?.length) {
        setEntries(cached); entriesRef.current = cached;
        say(tNow('library.restored_from_index_cache', 'Restored {n} difficulties from index cache, verifying in background…', { n: cached.length }));
        for await (const batch of buildLibraryIndexAuto(h, native, cached, null, () => scanGenRef.current !== myGen, prioDir, { trustNames: !thorough })) {
          if (scanGenRef.current !== myGen) return;
          all.push(...batch);
          pendingEntriesRef.current = [...all];
          scheduleFlush();
        }
      } else {
        // v299: 无缓存 — Pass A 先纯枚举文件名出骨架列表 (Artist - Title (Creator) [Version]
        // 从文件名解析, 行外观/选中 key 与索引后完全一致,  selectable/openable);
        // Pass B 后台全解析, 同 key 就地升级为完整条目 (不换 key → 不丢选中/不跳行)
        const idxByKey = new Map<string, number>();
        for await (const batch of enumerateDifficultySkeletons(ds, () => scanGenRef.current !== myGen, prioDir)) {
          if (scanGenRef.current !== myGen) return;
          for (const e of batch) { idxByKey.set(entryKey(e), all.length); all.push(e); }
          pendingEntriesRef.current = [...all];
          scheduleFlush();
        }
        flushNow([...all]);
        say(tNow('library.listed_skeletons', 'Listed {n} difficulties (parsed from file names), parsing details in background…', { n: all.length }));
        for await (const batch of buildLibraryIndexAuto(h, native, null, null, () => scanGenRef.current !== myGen, prioDir, { trustNames: false })) {
          if (scanGenRef.current !== myGen) return;
          for (const e of batch) {
            const i = idxByKey.get(entryKey(e));
            if (i != null) all[i] = e; else { idxByKey.set(entryKey(e), all.length); all.push(e); }
          }
          pendingEntriesRef.current = [...all];
          scheduleFlush();
        }
      }
      // v297: 终态立即刷新 (清节流定时器)
      flushNow([...all]);
      scanDoneRef.current = true; // v128: 扫描完成, 允许写会话缓存
      say(tNow('library.index_done', 'Indexing complete: {diffs} difficulties / {dirs} directories', { diffs: all.length, dirs: dirsRef.current.length }));
      // v299: 落库剔除骨架 (partial size=0 会导致下轮 reconcile 重解析; 损坏文件的骨架不入库)
      // v731: 落盘取 entriesRef (保留星数) 并写入完整性标记
      const completeEntries = entriesRef.current.filter(e => !e.partial);
      try {
        await idbLibraryIndexPut(h.name, completeEntries);
        await idbLibraryIndexMetaPut(h.name, makeCompleteIndexMeta(completeEntries.length));
      } catch { say(tNow('library.index_cache_write_failed', 'Failed to write index cache (does not affect this session)')); }
      // v703: 索引完成后启动后台星级队列 (worker 计算, 每 8 张一批合并, 不再逐张打断列表)
      startStarQueue([...all], h.name, false);
    } catch (e) {
      console.error('扫描 Songs 目录失败:', e);
      if (scanGenRef.current === myGen) {
        const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
        setScanError(msg);
        say(tNow('library.scan_error', 'Scan error: {msg}', { msg }));
      }
    } finally {
      if (scanGenRef.current === myGen) setIndexing(false);
    }
  }, [collectDirs, say, startStarQueue, resetStarQueue]);

  // v290: 取选中难度所在目录的背景 (同目录复用; objectURL 不跨挂载, 缓存恢复后需重建)
  const fetchBg = useCallback((dirName: string) => {
    if (bgDirRef.current === dirName) return;
    bgDirRef.current = dirName;
    const seq = ++bgSeqRef.current;
    const d = dirsRef.current.find(x => x.name === dirName);
    if (!d) { bgSeqRef.current++; setSelBg(null); return; }
    getDirBackgroundUrl(d.handle).then(url => {
      if (seq !== bgSeqRef.current) { if (url) URL.revokeObjectURL(url); return; } // 过期结果: 只释放不显示
      setSelBg(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    }).catch(() => { if (seq === bgSeqRef.current) setSelBg(null); }); // 无背景则留空
  }, []);

  const selectEntry = useCallback((e: LibraryIndexEntry) => {
    scrollToSelRef.current = false; // v291: 用户手动选中后不再自动定位
    selKeyRef.current = entryKey(e);
    setSelKey(entryKey(e));
    fetchBg(e.dirName);
  }, [fetchBg]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // 会话内记忆优先 (含服务器直读模式): 免浏览器权限, 直接开扫
      const mem = getRememberedSongsDir();
      if (mem) {
        say(tNow('library.restored_from_session', 'Restored "{name}" from session memory', { name: mem.dir.name }));
        setRootNative(mem.native);
        setRoot(mem.dir);
        // v128/v575: 会话缓存命中 → 完整缓存免重扫; 未完成缓存保留视图并续扫
        if (libraryCache && libraryCache.rootName === mem.dir.name) {
          const complete = libraryCache.complete ?? true;
          say(tNow('library.restored_list_from_cache', 'Restored list from session cache (no rescan)'));
          scanDoneRef.current = complete;
          if (!complete) {
            startScan(mem.dir, mem.native, false, true);
          } else if (mem.dir.serverRel !== undefined) {
            // exe 完整缓存直接由条目恢复目录句柄, 不再为打开背景而串行 /list 全部目录
            dirsRef.current = [...new Set(libraryCache.entries.map(e => e.dirName))].sort()
              .map(name => ({ name, handle: serverDir('songs', name, name) }));
            const entry = libraryCache.entries.find(x => entryKey(x) === selKeyRef.current);
            if (entry) fetchBg(entry.dirName);
            startStarQueue(libraryCache.entries, mem.dir.name, true); // v703: 缓存恢复后补齐缺失星数
          } else {
            const myGen = ++scanGenRef.current;
            // 原生模式仅重建目录表; 服务器模式上方已零请求恢复
            void collectDirs(mem.dir, myGen).then(ds => {
              if (!ds || cancelled || scanGenRef.current !== myGen) return;
              dirsRef.current = ds;
              if (selKeyRef.current) {
                const entry = libraryCache?.entries.find(x => entryKey(x) === selKeyRef.current);
                if (entry) fetchBg(entry.dirName);
              }
              startStarQueue(entriesRef.current, mem.dir.name, false); // v703: 缓存恢复也要补齐缺失星数
            });
          }
        } else {
          libraryCache = null;
          setFilter(''); setSelKey(null); selKeyRef.current = null; setEntries([]); entriesRef.current = []; // 清掉按旧缓存初始化的状态
          startScan(mem.dir, mem.native);
        }
        return;
      }
      // exe 启动即打开本面板时, App 的服务器配置恢复可能尚未完成 → 自己查一次, 消除竞态
      const server = await fetchServerDirs().catch(() => null);
      if (cancelled) return;
      if (server?.songsDir) {
        const dir = serverDir('songs', '', server.songsName ?? 'Songs');
        rememberSongsDir(dir, null);
        say(tNow('library.restored_from_server', 'Restored "{name}" from server configuration', { name: dir.name }));
        serverRootPathRef.current = server.songsDir; // v733
        setRootNative(null);
        setRoot(dir);
        startScan(dir, null, false, false, server.songsDir); // v297: 服务器直读模式无 native 句柄 → 主线程回退路径; v731: 传 Songs 绝对路径校验缓存归属
        return;
      }
      if (!supported) { say(tNow('library.fs_api_not_supported', 'File System Access API not supported')); return; }
      const r = await restoreSongsDir(); // IndexedDB 恢复
      if (cancelled) return;
      if (!r) {
        const reason = getLastRestoreReason();
        say(tNow('library.no_saved_dir', 'No saved directory record') + (reason ? ` (${reason})` : ''));
        idbSelfTest().then(r => { if (!cancelled) say(tNow('library.idb_self_test', 'IndexedDB self-test: {result}', { result: r })); });
        return;
      }
      say(tNow('library.dir_restored', 'Restored directory "{name}", permission={perm}', {
        name: r.handle.name,
        perm: r.granted ? tNow('library.perm_granted', 'granted') : tNow('library.perm_pending', 'pending'),
      }));
      setRootNative(r.handle);
      setRoot(asDirLike(r.handle)); // 待授权也要设置: 授权按钮分支依赖 root 非空
      if (r.granted) {
        // 写入会话记忆: 本会话内再次打开直接走记忆快速通道, 不再查权限
        rememberSongsDir(asDirLike(r.handle), r.handle);
        startScan(asDirLike(r.handle), r.handle);
      } else setPermNeeded(true);
    })();
    return () => { cancelled = true; };
  }, [supported, startScan, collectDirs, fetchBg, say, startStarQueue]);

  // v128: 缓存命中时恢复滚动位置 (root 就绪且列表挂载后, 一次性)
  const scrollRestoredRef = useRef(false);
  useEffect(() => {
    if (scrollRestoredRef.current || !root) return;
    scrollRestoredRef.current = true;
    if (libraryCache && listRef.current) {
      listRef.current.scrollTop = libraryCache.scrollTop;
      setView(v => ({ ...v, top: libraryCache!.scrollTop }));
    }
  }, [root]);

  // v128: 最新状态快照 → 卸载时写会话缓存 (扫描中途关闭不写, 防残缺列表被当成完整结果)
  const snapRef = useRef<{ rootName: string | null; entries: LibraryIndexEntry[]; filter: string; selKey: string | null; scrollTop: number }>({ rootName: null, entries: [], filter: '', selKey: null, scrollTop: 0 });
  useEffect(() => {
    snapRef.current = { rootName: root?.name ?? null, entries, filter, selKey, scrollTop: view.top };
  });
  useEffect(() => () => {
    // v323: 关闭面板即取消进行中的扫描 — 原实现只清 flush 定时器, 扫描生成器继续跑到完:
    // exe (服务器直读) 走主线程回退路径, 关闭曲库后仍在后台连发数千个文件请求 + 逐文件解析,
    // 用户在编辑器里"什么都没做"时界面被拖到未响应 (F: 曲库改搜索后经常卡死)
    scanGenRef.current++;
    if (flushTimerRef.current) { clearTimeout(flushTimerRef.current); flushTimerRef.current = null; } // v297
    // v703/v710: 关闭面板时终止星级队列; 尚在节流中的结果立即落库
    flushStarCache();
    starAbortRef.current?.abort(); starAbortRef.current = null;
    starPendingRef.current = []; starQueuedRef.current.clear(); starRunningRef.current = false; starCtxRef.current = null;
    const s = snapRef.current;
    if (!s.rootName) return;
    // v575: 扫描未完成也保存当前骨架/进度; 重开后台续扫而非从头清空
    libraryCache = { rootName: s.rootName, entries: s.entries, filter: s.filter, selKey: s.selKey, scrollTop: s.scrollTop, complete: scanDoneRef.current };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // v733: 外部歌曲文件自动检测 — 主进程 fs.watch (Windows ReadDirectoryChangesW) 推送 songs-changed 信号,
  //   这里取走累计变动的顶层目录并增量刷新; 面板关闭期间主进程继续累积, 重开时补处理.
  useEffect(() => {
    const api = getElectronAPI();
    if (!api?.onSongsChanged || !api?.drainSongsChanges) return;
    if (!root || root.serverRel === undefined) return;
    if (indexing) return; // 完整扫描进行中: 变动留在主进程累计, 扫描结束 (indexing=false) 后处理
    const rootDir = root;
    const myGen = scanGenRef.current;
    let cancelled = false;
    let running = false;
    let again = false;
    const run = async () => {
      if (cancelled) return;
      if (running) { again = true; return; }
      running = true;
      try {
        for (;;) {
          if (cancelled) break;
          let payload: { dirs: string[]; all: boolean };
          try { payload = await api.drainSongsChanges(); } catch { break; }
          if (cancelled) break;
          if (payload.all) pendingWatchAll = true;
          for (const d of payload.dirs) pendingWatchDirs.add(d);
          if (!pendingWatchDirs.size && !pendingWatchAll) break;
          const dirs = [...pendingWatchDirs]; pendingWatchDirs.clear();
          const all = pendingWatchAll; pendingWatchAll = false;
          try {
            await enqueueServerSync(async () => {
              if (scanGenRef.current !== myGen) throw new Error('stale');
              if (all) await verifyServerIndexInBackground(rootDir, serverRootPathRef.current ?? undefined, myGen);
              else await refreshServerDirsFromWatcher(rootDir, dirs, myGen);
            });
          } catch {
            // 未处理 (面板卸载/新扫描开始/队列异常): 放回待处理, 下次挂载继续
            for (const d of dirs) pendingWatchDirs.add(d);
            if (all) pendingWatchAll = true;
            break;
          }
        }
      } finally {
        running = false;
        if (again && !cancelled) { again = false; void run(); }
      }
    };
    const off = api.onSongsChanged(() => { void run(); });
    void run(); // 面板打开时先处理关闭期间累计的变动 (以及上次未处理完的目录)
    return () => { cancelled = true; off(); };
  }, [root, indexing, enqueueServerSync, verifyServerIndexInBackground, refreshServerDirsFromWatcher]);

  // v290: 查询解析 + 匹配 (空串显示全部)
  const query = useMemo(() => parseLibraryQuery(filter), [filter]);
  // v291: 含键值条件/[diff] 段的搜索依赖索引字段 — 索引建立中提示等待;
  // v403: 骨架条目 (partial) 参与文件名可答条件 (自由文本/[diff]/artist/title/creator/diff 键),
  //   仅数值/length/keys/mode/tag/source 等文件内容条件才排除骨架并提示等待
  const needsIndexHint = indexing && filter.trim().length > 0 && partialQueryNeedsIndex(query);
  // v710: 星级进度由 entries 实时派生 — 索引期间新完整条目入队后 total 增长, 每批结果回写后 computed 增长
  const starProgress = useMemo(() => {
    if (!starActive) return null;
    let total = 0, computed = 0;
    for (const e of entries) {
      if (e.mode !== 0 || e.partial) continue;
      total++;
      if (e.star != null) computed++;
    }
    return { computed, total };
  }, [starActive, entries]);
  // v703: 星数条件在后台算星期间只覆盖已完成条目 (与索引提示分开展示, 索引提示断言保持 v403 原样)
  const needsStarHint = query.filters.some(f => f.key === 'star' || f.key === 'stars' || f.key === 'sr')
    && !!starProgress && starProgress.computed < starProgress.total;
  // v403: 升级叠加层视图 — 插队解析的完整条目覆盖同 key 骨架 (筛选/详情用它, 后台 flush 不互相覆盖)
  const viewEntries = useMemo(
    () => (upgradeTick > 0 && upgradesRef.current.size > 0 ? entries.map(e => upgradesRef.current.get(entryKey(e)) ?? e) : entries),
    [entries, upgradeTick],
  );

  // v403: 选中骨架条目 → 立即按需解析其目录插队升级 (不等后台索引队列; soulten: 选中谱面右侧一直"索引中")
  useEffect(() => {
    const e = selKey ? entries.find(x => entryKey(x) === selKey) : null; // 用原始 entries 判 partial (升级层不触发重跑)
    if (!e?.partial || !e.fileName) return;
    const dirName = e.dirName;
    if (demandParsedRef.current.has(dirName)) return;
    const d = dirsRef.current.find(x => x.name === dirName);
    if (!d) return;
    demandParsedRef.current.add(dirName);
    const myGen = scanGenRef.current;
    let cancelled = false;
    (async () => {
      const ups: LibraryIndexEntry[] = [];
      for await (const [name, f] of d.handle.entries()) {
        if (cancelled || scanGenRef.current !== myGen) return;
        if (f.kind !== 'file' || !name.toLowerCase().endsWith('.osu')) continue;
        try {
          const file = await (f as FsFileLike).getFile();
          ups.push(parseIndexEntry(await file.text(), dirName, name, file.size, file.lastModified));
        } catch { /* 跳过损坏文件 */ }
      }
      if (cancelled || scanGenRef.current !== myGen) return;
      for (const u of ups) upgradesRef.current.set(entryKey(u), u);
      setUpgradeTick(x => x + 1);
    })();
    return () => { cancelled = true; };
  }, [entries, selKey]);

  const filtered = useMemo(() => {
    return filter.trim()
      ? viewEntries.filter(e => (e.partial ? matchLibraryEntryPartial(query, e) : matchLibraryEntry(query, e))) // v403: 骨架条目按文件名可答条件可搜
      : [...viewEntries];
  }, [viewEntries, query, filter]);

  // v703: 歌曲条目 = 同目录多难度合并; 右侧详情用全量歌曲组, 左侧列表用当前过滤结果
  const allSongs = useMemo(() => buildLibrarySongs(viewEntries), [viewEntries]);
  const visibleSongDirs = useMemo(() => new Set(filtered.map(e => e.dirName)), [filtered]);
  const songs = useMemo(
    () => sortLibrarySongs(allSongs.filter(s => visibleSongDirs.has(s.key)), sortBy, sortDir, metadataMode),
    [allSongs, visibleSongDirs, sortBy, sortDir, metadataMode],
  );
  const selEntry = useMemo(() => viewEntries.find(e => entryKey(e) === selKey) ?? null, [viewEntries, selKey]); // v403: 详情走升级叠加层 (插队解析即时生效)
  const selSong = useMemo(() => (selEntry ? allSongs.find(s => s.key === selEntry.dirName) ?? null : null), [allSongs, selEntry]);
  const dirCount = useMemo(() => new Set(entries.map(e => e.dirName)).size, [entries]);
  // v710: stable 风格 — 没有选中项时自动选中第一首可见歌曲, 右侧详情与背景不留空
  useEffect(() => {
    if (selKeyRef.current || !songs.length) return;
    const first = songs[0]!.entries[0];
    if (first) selectEntry(first);
  }, [songs, selectEntry]);

  // v703: 左栏行 = 分组标题 + 歌曲卡片; 分组内歌曲沿用上面 sortBy 次序, 组内难度星序在右侧展示
  const groupedSongs = useMemo(() => groupLibrarySongs(songs, groupBy, metadataMode), [songs, groupBy, metadataMode]);
  const rows = useMemo(() => {
    const out: LibraryListRow[] = [];
    for (const bucket of groupedSongs) {
      if (groupBy !== 'none') out.push({ kind: 'group', key: `g:${bucket.key}`, label: bucket.label, count: bucket.songs.length });
      for (const song of bucket.songs) out.push({ kind: 'song', key: `s:${song.key}`, song });
    }
    return out;
  }, [groupedSongs, groupBy]);
  const rowTops = useMemo(() => {
    let top = 0;
    return rows.map(r => {
      const height = r.kind === 'group' ? GROUP_H : ROW_H;
      const info = { top, height };
      top += height;
      return info;
    });
  }, [rows]);
  const totalHeight = rowTops.length ? rowTops[rowTops.length - 1]!.top + rowTops[rowTops.length - 1]!.height : 0;

  // 虚拟化可见窗口 (分组与歌曲混合高度, 二分找首行)
  let winStart = 0, winEnd = 0;
  if (rowTops.length) {
    let lo = 0, hi = rowTops.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const r = rowTops[mid]!;
      if (r.top + r.height < view.top) lo = mid + 1; else hi = mid;
    }
    winStart = Math.max(0, lo - 4);
    const bottom = view.top + view.height;
    winEnd = winStart;
    while (winEnd < rowTops.length && rowTops[winEnd]!.top < bottom) winEnd++;
    winEnd = Math.min(rows.length, Math.max(winEnd, Math.min(rows.length, winStart + 1)) + 12);
  }

  // v291: 默认选中当前打开的谱面 — 条目出现后一次性滚动定位 + 补取背景
  // (缓存恢复走 v128 旧滚动位置不触发; 用户点击/滚动后 scrollToSelRef 置 false 不再打扰)
  // v299: 索引期间不再跟随滚动 (骨架条目与索引后同 key 同序, 行位置不再漂移, 无需跟随)
  useEffect(() => {
    if (!scrollToSelRef.current || !selEntry) return;
    const idx = rows.findIndex(r => r.kind === 'song' && r.song.key === selEntry.dirName);
    if (idx < 0) return;
    scrollToSelRef.current = false;
    fetchBg(selEntry.dirName);
    programmaticScrollRef.current = true;
    listRef.current?.scrollTo({ top: Math.max(0, rowTops[idx]!.top - view.height / 2) });
  }, [rows, rowTops, selEntry, fetchBg, view.height]);

  // 列表容器实际高度 (ResizeObserver 持续跟踪, 初次 + 窗口变化都准确)
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setView(v => ({ ...v, height: el.clientHeight || v.height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [root, permNeeded, supported]);

  // 卸载时释放背景 objectURL
  useEffect(() => () => { if (selBg) URL.revokeObjectURL(selBg); }, [selBg]);

  const chooseDir = async () => {
    setUiError(null);
    say(tNow('library.opening_picker', 'Opening directory picker…'));
    try {
      const h = await pickSongsDir();
      if (!h) {
        say(tNow('library.picker_cancelled', 'Picker cancelled or blocked by the environment → please drag the Songs folder into this window instead'));
        return;
      }
      say(tNow('library.selected', 'Selected: {name}', { name: h.name }));
      const perr = getLastPersistError();
      say(perr
        ? tNow('library.persist_failed', 'Failed to remember directory across sessions: {err}', { err: perr })
        : tNow('library.dir_remembered', 'Directory remembered (auto-restored next time)'));
      setRootNative(h);
      setRoot(asDirLike(h)); setPermNeeded(false);
      startScan(asDirLike(h), h);
    } catch (e) {
      console.error('打开目录选择器失败:', e);
      const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
      setUiError(tNow('library.picker_failed', 'Failed to open directory picker: {msg} — you can drag & drop to import instead', { msg }));
      say(tNow('library.picker_error', 'Directory picker error: {msg}', { msg }));
    }
  };

  const grantPerm = async () => {
    if (!rootNative) return;
    say(tNow('library.requesting_permission', 'Requesting read permission…'));
    const ok = await requestReadPermission(rootNative);
    say(tNow('library.perm_result', 'Permission: {result}', { result: ok ? tNow('library.perm_granted', 'granted') : tNow('library.perm_denied', 'denied') }));
    setPermNeeded(!ok);
    if (ok) {
      // 授权成功后写入会话记忆: 部分环境 queryPermission 同会话也反复返回未授权,
      // 不记住的话每次打开面板都会再要一次授权
      rememberSongsDir(asDirLike(rootNative), rootNative);
      setRoot(asDirLike(rootNative));
      startScan(asDirLike(rootNative), rootNative);
    }
  };

  // 拖拽 Songs 文件夹导入 (getAsFileSystemHandle 通道可跨会话持久化)
  const onDropDir = async (e: React.DragEvent) => {
    if (!isFileDrag(e)) return; // v704: 文字/链接拖放交给输入框原生处理
    e.preventDefault(); e.stopPropagation(); setDropActive(false);
    const item = [...e.dataTransfer.items].find(i => i.kind === 'file');
    if (!item) return;
    const d = await dirHandleFromDropEx(item);
    if (!d) {
      say(tNow('library.drop_not_folder', 'Dropped content is not a folder'));
      setUiError(tNow('library.drop_folder_required', 'Please drag in the Songs folder itself (not a file)'));
      return;
    }
    say(tNow('library.dropped_dir', 'Dropped directory: {name}', { name: d.dir.name }));
    setUiError(null);
    if (d.native) {
      const ok = await persistSongsDirHandle(d.native);
      say(ok
        ? tNow('library.dir_remembered', 'Directory remembered (auto-restored next time)')
        : tNow('library.persist_failed', 'Failed to remember directory across sessions: {err}', { err: getLastPersistError() ?? tNow('library.unknown_error', 'unknown error') }));
      setRootNative(d.native);
      rememberSongsDir(d.dir, d.native);
    } else {
      say(tNow('library.persist_unsupported', 'This browser does not support persisting dropped handles; remembered for this session only'));
      setRootNative(null);
      rememberSongsDir(d.dir, null);
    }
    setRoot(d.dir); setPermNeeded(false);
    startScan(d.dir, d.native);
  };

  // v609/v611: 右上角打开指定谱面 — 支持 Songs 外目录; 仅缺少歌曲文件时由统一加载管线提示
  const openSpecific = async () => {
    const api = getElectronAPI();
    if (!api || loadingBeatmap) return;
    setLoadingBeatmap(true); setUiError(null);
    try {
      const r = await api.pickBeatmap();
      if (!r) return;
      if (await openServerDifficulty(r.folderRel, r.file, r.root, r.folderAbs)) onClose();
    } finally { setLoadingBeatmap(false); }
  };

  const openDiff = async (fileName: string) => {
    // v120: 有未保存改动先弹保存/废弃提示 (确认后重入本函数)
    if (!store.guardUnsaved(() => { void openDiff(fileName); })) return;
    const entry = snapRef.current.entries.find(x => entryKey(x) === selKeyRef.current);
    const d = entry ? dirsRef.current.find(x => x.name === entry.dirName) : undefined;
    if (!d || loadingBeatmap) return;
    setLoadingBeatmap(true);
    try {
      // v291: 占位条目 (索引未建到该目录, fileName='') → 懒解析目录, 打开第一个难度
      if (!fileName) {
        const diffs = await listDifficulties(d.handle).catch(() => []);
        if (!diffs.length) { say(tNow('library.no_osu_files', 'No .osu difficulty files in this directory')); return; }
        fileName = diffs[0]!.fileName;
      }
      const r = await loadDifficulty(d.handle, fileName);
      if (!r) return;
      // v67: 记录谱面来源 (目录 + 原文件名), Ctrl+S 保存时写回该文件
      store.load(r.bm, r.audioUrl, r.bgUrl, r.samples, { dir: d.handle, fileName }, r.audioKey); // v444
      say(tNow('library.loaded', 'Loaded: {name}', { name: fileName }));
      if (r.audioMissing) alert(tNow('library.audio_missing', 'Beatmap loaded, but no audio file was found (a synthesized metronome will be used).'));
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      say(tNow('library.load_failed', 'Load failed: {msg}', { msg }));
      alert(tNow('library.load_failed', 'Load failed: {msg}', { msg }));
    } finally { setLoadingBeatmap(false); }
  };

  const modeBadge = (mode: number) =>
    mode === 0 ? null : ['', 'taiko', 'catch', 'mania'][mode] ?? `mode${mode}`;

  const fmtLen = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  const fmtAdded = (ms: number) => {
    if (!(ms > 0)) return '?';
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  // v710: 歌曲卡片左侧色块封面 (无封面图时的稳定占位; 依据目录名取色)
  const tileBg = (key: string) => {
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    const a = 335 - (h % 110);
    return { backgroundImage: `linear-gradient(135deg, hsl(${a} 55% 42%), hsl(${(a + 45) % 360} 45% 22%))` };
  };

  // v703: 左侧点歌曲 = 保留该曲当前难度, 否则选组内最简单难度; 双击歌曲打开同一目标
  const resetListScroll = () => {
    scrollToSelRef.current = false;
    listRef.current?.scrollTo({ top: 0 });
    setView(v => ({ ...v, top: 0 }));
  };
  const selectSong = (song: LibrarySong) => {
    const current = song.entries.find(e => entryKey(e) === selKeyRef.current);
    selectEntry(current ?? song.entries[0]!);
  };
  const openSong = (song: LibrarySong) => {
    const target = song.entries.find(e => entryKey(e) === selKeyRef.current) ?? song.entries[0]!;
    selectEntry(target);
    void openDiff(target.fileName);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center" data-dialog="song-library" // v431: 弹窗层级高于物件/锚点 (含 backdrop)
         onMouseDown={e => { backdropDownRef.current = e.target === e.currentTarget; }}
         onMouseUp={e => { if (e.target === e.currentTarget && backdropDownRef.current) onClose(); backdropDownRef.current = false; }}>
      <UiControl id="library.panel"><div className="relative w-[96vw] max-w-[2400px] h-[92vh] bg-[#14141c] border border-white/10 rounded-2xl flex flex-col overflow-hidden shadow-2xl shadow-black/60" // v291: 宽度 +50%; v710: 接近全屏, stable 风格
           onClick={e => e.stopPropagation()}
           onDragOver={e => {
             if (!isFileDrag(e)) return;
             e.preventDefault(); e.stopPropagation(); setDropActive(true);
           }}
           onDragLeave={e => { e.stopPropagation(); setDropActive(false); }}
           onDrop={onDropDir}>
        {/* v710: stable 风格背景 — 选中歌曲的背景图模糊铺底 + 深色渐变遮罩 */}
        {/* v712: 移除 blur-3xl 全屏模糊层 — ANGLE/GL 下长时间停留 + 频繁换背景会累积巨大模糊纹理,
            最终整块发黑 (用户反馈 越久越容易触发); 改为无滤镜暗色背景, 保留封面氛围 */}
        {selBg && selEntry && (
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-20" style={{ backgroundImage: `url(${selBg})` }} />
        )}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0d0d14]/40 via-[#0d0d14]/55 to-[#0d0d14]/80" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#14141c]/70 via-[#111119]/85 to-[#08080d]/95" />
        <div className="relative z-10 flex-1 flex flex-col min-h-0">
        {/* v710: stable 风格顶栏 — 大标题 + 右侧轻量操作按钮 */}
        <div className="flex items-center gap-3 px-5 py-3 border-b border-white/10 shrink-0 bg-[#15151d]/90">
          <UiControl id="library.title"><span className="text-lg font-semibold text-white flex items-center gap-2"><UiIcon id="library.title"><FolderOpen className="w-5 h-5 text-[#ff66aa]" /></UiIcon><UiText id="library.title" textKey="library.title">Song Library</UiText></span></UiControl>
          {root && (
            <span className="text-xs text-slate-400 truncate" data-library-indexing={indexing ? 'running' : 'done'}>
              {t('library.header_stats', '{root} · {diffs} difficulties / {dirs} directories', { root: root.name, diffs: entries.length, dirs: dirCount })}
              {indexing && ` · ${t('library.indexing', 'Indexing…')}`}
              {!rootNative && ` · ${t('library.drop_import', 'drag & drop import')}`}
            </span>
          )}
          <div className="flex-1" />
          {getElectronAPI() && (
            <UiControl id="library.open-specific"><button className="text-xs px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 text-white/75 disabled:opacity-40 transition-colors"
              disabled={loadingBeatmap} onClick={() => { void openSpecific(); }}>
              <UiText id="library.open-specific" textKey="library.open_specific">Open .osu…</UiText>
            </button></UiControl>
          )}
          <UiControl id="library.choose-dir"><button className="text-xs px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 text-white/75 transition-colors" onClick={chooseDir}>
            <UiText id="library.choose-dir" textKey={root ? 'library.change_dir' : 'library.choose_songs_dir'}>{root ? 'Change Folder' : 'Choose Songs Folder'}</UiText>
          </button></UiControl>
          {root && (
            <UiControl id="library.rescan"><button className="text-xs px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 text-white/75 disabled:opacity-40 transition-colors"
                    disabled={indexing} onClick={() => startScan(root, rootNative, true)}> {/* v297: 手动重扫 = 逐文件 stat 彻底校验 */}
              <UiText id="library.rescan" textKey="library.rescan">Rescan</UiText>
            </button></UiControl>
          )}
          {/* v711: 歌曲信息按原始语言 (TitleUnicode/ArtistUnicode) 或罗马音显示, 默认原文 */}
          <button data-library-metadata={metadataMode} onClick={() => setMetadataMode(m => m === 'original' ? 'romanised' : 'original')}
                  className={`text-xs px-3 py-1.5 rounded-full transition-colors flex items-center gap-1 ${metadataMode === 'original' ? 'bg-[#ff66aa]/20 text-pink-100' : 'bg-white/5 hover:bg-white/10 text-white/60'}`}
                  title={t('library.meta_toggle_title', 'Switch song metadata display language: original / romanised')}>
            <Languages className="w-3.5 h-3.5" />{metadataMode === 'original' ? t('library.meta_original', 'Original') : t('library.meta_romanised', 'Romanised')}
          </button>
          <button className={`text-xs px-3 py-1.5 rounded-full transition-colors flex items-center gap-1 ${showLog ? 'bg-[#ff66aa]/25 text-pink-100' : 'bg-white/5 hover:bg-white/10 text-white/60'}`}
                  onClick={() => setShowLog(v => !v)} title={t('library.diagnostic_log', 'Diagnostic Log')}>
            <Settings2 className="w-3.5 h-3.5" />{t('library.diagnostics_toggle', 'Log')}
          </button>
          <UiControl id="library.close"><button className="text-xs p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-white/70 transition-colors" onClick={onClose}><UiIcon id="library.close"><X className="w-4 h-4" /></UiIcon></button></UiControl>
        </div>

        {uiError && (
          <div className="px-4 py-1.5 text-sm text-red-400 border-b border-[#2c2c38] shrink-0">{uiError}</div>
        )}

        <div className="flex-1 flex flex-col min-h-0 relative">
          {dropActive && (
            <div className="absolute inset-0 z-20 bg-[#ff66aa]/15 border-2 border-dashed border-[#ff66aa] flex items-center justify-center text-sm text-pink-100 pointer-events-none">
              {t('library.drop_to_import', 'Release to import the Songs folder')}
            </div>
          )}

        {!supported && !root ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-sm text-slate-400 p-8 text-center">
            <div className="text-lg flex items-center justify-center gap-2"><TriangleAlert className="w-5 h-5" />{t('library.fs_api_unsupported', 'Your browser does not support the directory picker (File System Access API)')}</div>
            <div>{t('library.fs_api_hint_prefix', 'You can ')}<strong className="text-pink-300">{t('library.drag_into_window', 'drag the Songs folder directly into this window')}</strong>{t('library.fs_api_hint_suffix', ', or open this page in Chrome / Edge.')}</div>
          </div>
        ) : !root ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8">
            <div className="text-sm text-slate-400">{t('library.choose_dir_hint', "Choose osu!'s Songs folder to browse all songs and difficulties")}</div>
            <UiControl id="library.choose-initial"><button className="px-6 py-2.5 rounded-full bg-gradient-to-r from-[#ff66aa] to-[#ff7fb5] hover:from-[#ff7fb5] hover:to-[#ff99c4] text-white text-sm font-semibold" onClick={chooseDir}>
              <UiText id="library.choose-initial" textKey="library.choose_songs_dir_ellipsis">Choose Songs Folder…</UiText>
            </button></UiControl>
            <div className="text-sm text-slate-600 text-center">
              {t('library.dir_location_hint', 'Usually the Songs folder inside the osu! installation directory; it will be remembered and restored automatically next time')}
              <br />{t('library.no_response_hint', 'If clicking does nothing, you can also ')}<strong className="text-pink-300">{t('library.drag_into_window', 'drag the Songs folder directly into this window')}</strong>
            </div>
          </div>
        ) : permNeeded ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3">
            <div className="text-sm text-slate-400">{t('library.reauth_needed', 'Directory "{name}" remembered; read permission must be granted again', { name: rootNative?.name ?? root.name })}</div>
            <UiControl id="library.grant"><button className="px-6 py-2.5 rounded-full bg-gradient-to-r from-[#ff66aa] to-[#ff7fb5] hover:from-[#ff7fb5] hover:to-[#ff99c4] text-white text-sm font-semibold" onClick={grantPerm}><UiText id="library.grant" textKey="library.grant_access">Grant Access</UiText></button></UiControl>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* v710: stable 风格工具条 — 大搜索框 + 分组/排序胶囊 + 星级进度 */}
            <div className="flex items-center gap-3 px-4 py-3 shrink-0">
              <div className="relative flex-1 max-w-[760px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
                <UiControl id="library.search"><input value={filter} onChange={e => { setFilter(e.target.value); listRef.current?.scrollTo({ top: 0 }); setView(v => ({ ...v, top: 0 })); }}
                       placeholder={t('library.search_placeholder', 'Search (supports ar>8 bpm<180 creator="phrase")…')}
                       className="w-full bg-black/40 border border-white/10 rounded-full pl-10 pr-9 py-1.5 text-sm outline-none text-white placeholder:text-white/30 focus:border-[#ff66aa] transition-colors" /></UiControl>
                {filter && (
                  <button data-library-search-clear onClick={() => { setFilter(''); listRef.current?.scrollTo({ top: 0 }); setView(v => ({ ...v, top: 0 })); }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors"
                    title={t('library.clear_search', 'Clear search')} aria-label={t('library.clear_search', 'Clear search')}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <label className="flex items-center gap-1.5 text-xs text-white/40">
                <span>{t('library.group_label', 'Group')}</span>
                <UiControl id="library.group"><select value={groupBy}
                        data-library-group
                        onChange={e => { setGroupBy(e.target.value as LibraryGroupBy); resetListScroll(); }}
                        className="bg-white/5 border border-white/10 rounded-full px-2.5 py-1.5 text-xs text-white/75 outline-none shrink-0 focus:border-[#ff66aa]">
                  <option value="none">{t('library.group_none', 'No grouping')}</option>
                  <option value="artist">{t('library.group_artist', 'Artist')}</option>
                  <option value="creator">{t('library.group_creator', 'Mapper')}</option>
                  <option value="title">{t('library.group_title', 'Title')}</option>
                  <option value="star">{t('library.group_star', 'Star rating')}</option>
                  <option value="bpm">BPM</option>
                  <option value="length">{t('library.group_length', 'Length')}</option>
                  <option value="source">{t('library.group_source', 'Source')}</option>
                  <option value="added">{t('library.group_added', 'Date added')}</option>
                </select></UiControl>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-white/40">
                <span>{t('library.sort_label', 'Sort')}</span>
                <UiControl id="library.sort"><select value={sortBy}
                        data-library-sort
                        onChange={e => { setSortBy(e.target.value as LibrarySortBy); resetListScroll(); }}
                        className="bg-white/5 border border-white/10 rounded-full px-2.5 py-1.5 text-xs text-white/75 outline-none shrink-0 focus:border-[#ff66aa]">
                  <option value="dir">{t('library.sort_dir', 'Directory')}</option>
                  <option value="title">{t('library.sort_title', 'Title')}</option>
                  <option value="artist">{t('library.sort_artist', 'Artist')}</option>
                  <option value="creator">{t('library.sort_creator', 'Mapper')}</option>
                  <option value="added">{t('library.sort_added', 'Date added')}</option>
                  <option value="bpm">BPM</option>
                  <option value="star">{t('library.sort_star', 'Star Rating')}</option>
                  <option value="length">{t('library.sort_length', 'Length')}</option>
                  <option value="diffs">{t('library.sort_diffs', 'Difficulties')}</option>
                </select></UiControl>
              </label>
              {/* v711: 正序/倒序切换 (所有排序字段统一受方向控制, 缺失值始终在末尾) */}
              <button data-library-sort-dir={sortDir} onClick={() => { setSortDir(d => d === 'asc' ? 'desc' : 'asc'); resetListScroll(); }}
                      className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-white/70 hover:bg-white/10 shrink-0"
                      title={t('library.sort_dir_toggle_title', 'Toggle ascending / descending sort order')}>
                {sortDir === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
                {sortDir === 'asc' ? t('library.sort_asc', 'Ascending') : t('library.sort_desc', 'Descending')}
              </button>
              {indexing && <span className="text-xs text-white/40 shrink-0 animate-pulse">{t('library.indexing_count', 'Indexing {n}', { n: entries.length })}</span>}
              <div className="flex-1" />
              {starProgress && (
                <span className="text-xs text-amber-200/80 shrink-0 flex items-center gap-1" data-library-stars-progress={starProgress.computed < starProgress.total ? 'running' : 'done'}>
                  <Star className="w-3 h-3 fill-current" />
                  {t('library.stars_progress', 'Star ratings {computed}/{total}', { computed: starProgress.computed, total: starProgress.total })}
                </span>
              )}
            </div>

            <div className="flex-1 flex min-h-0 gap-4 px-4 pb-4">
              {/* left: 歌曲卡片列表 (v703: 同曲多难度合并; 虚拟化保留; v710: 独立圆角面板) */}
              <div className="flex-1 min-w-0 flex flex-col min-h-0 rounded-xl border border-white/10 bg-black/50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/5 shrink-0">
                  <span className="text-xs font-semibold tracking-wider text-white/40 uppercase">{t('library.column_songs', 'Songs')}</span>
                  <span className="text-xs text-white/30">{t('library.song_list_count', '{n} songs', { n: songs.length })}</span>
                </div>
                {needsIndexHint && ( // v291: 含条件的搜索依赖索引 — 建立中提示等待
                  <div className="px-4 py-1.5 text-xs text-amber-200/80 border-b border-white/5 shrink-0">
                    {t('library.indexing_search_hint', 'Indexing in progress: conditional search currently only covers indexed entries; full results available after indexing completes…')}
                  </div>
                )}
                {needsStarHint && ( // v703: 星级队列进行中, 星数条件只覆盖已完成条目
                  <div className="px-4 py-1.5 text-xs text-amber-200/80 border-b border-white/5 shrink-0">
                    {t('library.stars_search_hint', 'Star ratings are being calculated: star conditions cover completed difficulties and refresh automatically…')}
                  </div>
                )}
                {scanError ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <div className="text-sm text-red-400">{t('library.scan_failed', 'Scan failed: {error}', { error: scanError })}</div>
                    <UiControl id="library.retry"><button className="text-sm px-4 py-1.5 rounded-full bg-white/5 hover:bg-white/10" onClick={() => startScan(root, rootNative, true)}><UiText id="library.retry" textKey="library.retry">Retry</UiText></button></UiControl>
                  </div>
                ) : (
                  <UiControl id="library.list"><div ref={listRef} className="flex-1 min-h-0 overflow-y-auto"
                       onScroll={e => {
                         setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight });
                         // v296: 用户手动滚动 → 脱离选中跟随; 程序 scrollTo 触发的 onScroll 不算
                         if (programmaticScrollRef.current) programmaticScrollRef.current = false;
                         else scrollToSelRef.current = false;
                       }}>
                    <div style={{ height: totalHeight, position: 'relative' }}>
                      {rows.slice(winStart, winEnd).map((row, i) => {
                        const pos = rowTops[winStart + i]!;
                        if (row.kind === 'group') {
                          return (
                            <div key={row.key} style={{ position: 'absolute', top: pos.top, height: GROUP_H, left: 0, right: 0 }}
                                 data-library-group-row={row.key}
                                 data-library-group-label={row.label}
                                 className="px-4 flex items-center justify-between bg-white/[0.04] border-y border-white/5 text-[11px] font-semibold tracking-wider text-white/40 uppercase">
                              <span className="truncate">{row.label || t('library.group_unknown', 'Unknown')}</span>
                              <span className="text-white/25">{t('library.group_song_count', '{n} songs', { n: row.count })}</span>
                            </div>
                          );
                        }
                        const song = row.song;
                        // v299/v403: 骨架条目与索引后条目同 key 同歌曲卡片; 难度细节在右侧按星数列出
                        return (
                          <UiControl key={row.key} id="library.entry"><div
                               style={{ position: 'absolute', top: pos.top, height: ROW_H, left: 0, right: 0 }}
                               data-library-song={song.key}
                               data-library-song-star={song.maxStar != null ? song.maxStar.toFixed(2) : ''}
                               data-library-song-difficulty-count={song.entries.length}
                               className={`px-3 flex items-center gap-2 text-sm cursor-pointer transition-colors ${selEntry?.dirName === song.key ? 'bg-[#ff66aa]/20 text-white shadow-[inset_3px_0_0_#ff66aa]' : 'text-slate-300 hover:bg-white/5'} ${loadingBeatmap ? 'pointer-events-none' : ''}`}
                               title={song.dirName}
                               onClick={() => selectSong(song)}
                               onDoubleClick={() => openSong(song)}>
                            <div className="w-8 h-8 rounded-md shrink-0 flex items-center justify-center shadow-inner" style={tileBg(song.key)}
                              title={t('library.tile_color_tip', 'Decorative color generated from the song folder name (not a category)')}>
                              <Music className="w-4 h-4 text-white/80" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="truncate font-medium text-white/95">
                                <span className="text-white/55">{songArtist(song, metadataMode) || '?'}</span>
                                <span className="mx-1 text-white/25">-</span>
                                {songTitle(song, metadataMode) || '?'}
                              </div>
                              <div className="text-xs text-slate-500 truncate">{song.creator || '?'}{song.bpm > 0 ? ` · ${Math.round(song.bpm)} BPM` : ''}</div>
                            </div>
                            <div className="text-xs shrink-0 text-right leading-tight">
                              {song.maxStar != null
                                ? <div className="flex items-center justify-end gap-1 text-amber-200/90 font-semibold"><Star className="w-3.5 h-3.5 fill-current" />{song.maxStar.toFixed(2)}</div>
                                : <div className="text-white/25" data-library-song-pending>{t('library.star_pending', '—')}</div>}
                              <div className="flex items-center justify-end gap-1 text-white/30"><Layers className="w-3 h-3" />{t('library.song_diff_count', '{n} diffs', { n: song.entries.length })}</div>
                            </div>
                          </div></UiControl>
                        );
                      })}
                    </div>
                    {!indexing && filtered.length === 0 && entries.length > 0 &&
                      <div className="px-3 py-2 text-sm text-slate-500">{t('library.no_match', 'No matching difficulties')}</div>}
                    {!indexing && entries.length === 0 &&
                      <div className="px-3 py-2 text-sm text-slate-500">{t('library.no_song_dirs', 'No song folders found (each subfolder under Songs corresponds to one song)')}</div>}
                  </div></UiControl>
                )}
              </div>
              {/* right: v710 stable 风格歌曲详情 — 大封面 + 元信息 + 难度列表 + 底部主操作 */}
          <UiControl id="library.details"><div className="w-[420px] shrink-0 flex flex-col min-h-0 rounded-xl border border-white/10 bg-black/50 overflow-hidden"> {/* v291: 固定宽度, 不随谱面内容变化; v712: 去掉 backdrop-blur */}
                {selEntry && selSong ? (
                  <>
                    <div className="relative h-44 shrink-0 overflow-hidden bg-[#1e1e2a]">
                      {selBg && <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${selBg})` }} />}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0e0e15] via-black/25 to-transparent" />
                      <div className="absolute left-4 right-4 bottom-3">
                        <div className="text-base text-slate-100 font-semibold truncate drop-shadow">{songTitle(selSong, metadataMode) || selEntry.fileName}</div>
                        {selSong.titleUnicode && selSong.title && selSong.title !== selSong.titleUnicode &&
                          <div className="text-xs text-white/50 truncate">{metadataMode === 'original' ? selSong.title : selSong.titleUnicode}</div>}
                        <div className="text-sm text-white/75 truncate drop-shadow">{songArtist(selSong, metadataMode) || '?'}</div>
                        {selSong.artistUnicode && selSong.artist && selSong.artist !== selSong.artistUnicode &&
                          <div className="text-xs text-white/40 truncate">{metadataMode === 'original' ? selSong.artist : selSong.artistUnicode}</div>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 px-4 py-2.5 text-xs text-white/45 border-b border-white/5 shrink-0 overflow-hidden">
                      <span className="truncate">{t('library.mapper_label', 'Mapper: ')}{selSong.creator || '?'}</span>
                      <span className="text-white/15">•</span>
                      <span className="truncate">{selSong.bpm > 0 ? `${Math.round(selSong.bpm * 100) / 100} BPM` : 'BPM ?'}</span>
                      <span className="text-white/15">•</span>
                      <span className="shrink-0">{fmtLen(selSong.lengthMs)}</span>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto">
                      <div className="px-4 pt-3 pb-1 flex items-center justify-between gap-2 text-xs text-white/35">
                        <span className="shrink-0" data-library-difficulty-count={selSong.entries.length}>{t('library.song_difficulties', 'Difficulties ({n})', { n: selSong.entries.length })}</span>
                        <span className="text-white/20 truncate">{t('library.song_difficulties_sorted', 'Lowest stars first')}</span>
                      </div>
                      <div className="py-1">
                        {selSong.entries.map(e => {
                          const k = entryKey(e);
                          return (
                            <div key={k}
                                 data-library-difficulty={k}
                                 data-library-difficulty-star={e.star != null ? e.star.toFixed(2) : ''}
                                 className={`px-4 py-2 flex items-center gap-2 text-sm cursor-pointer border-l-2 transition-colors ${selKey === k ? 'border-[#ff66aa] bg-[#ff66aa]/15 text-white' : 'border-transparent text-slate-300 hover:bg-white/5'}`}
                                 title={k}
                                 onClick={() => selectEntry(e)}
                                 onDoubleClick={() => { selectEntry(e); void openDiff(e.fileName); }}>
                              <span className="text-[#ff66aa] truncate">[{e.version || '?'}]</span>
                              {modeBadge(e.mode) && <span className="text-xs px-1 rounded bg-white/10 text-white/50 shrink-0">{modeBadge(e.mode)}</span>}
                              <span className="flex-1" />
                              {e.star != null
                                ? <span className="text-amber-200/90 shrink-0 flex items-center gap-1 font-semibold"><Star className="w-3.5 h-3.5 fill-current" />{e.star.toFixed(2)}</span>
                                : <span className="text-xs text-white/25 shrink-0" data-library-difficulty-pending>{t('library.star_pending', '—')}</span>}
                            </div>
                          );
                        })}
                      </div>
                      <div className="px-4 py-2 border-t border-white/5">
                        {selEntry.partial ? ( // v299: 骨架条目 — 文件名已解析出标题/艺术家/难度名, 详细参数待索引
                          <>
                            <div className="text-sm text-white/50">{t('library.difficulty_label', 'Difficulty: ')}<span className="text-[#ff66aa]">[{selEntry.version || '?'}]</span></div>
                            <div className="text-sm mt-1 text-white/50">{t('library.mapper_label', 'Mapper: ')}{selEntry.creator || '?'}</div>
                            <div className="text-sm mt-2 text-white/35">{t('library.partial_hint', 'Details (BPM/CS/AR/length…) are being indexed; double-click the row or press "Open" to load directly')}</div>
                          </>
                        ) : (
                          <div className="text-sm space-y-1 text-white/50">
                            <div>{t('library.difficulty_label', 'Difficulty: ')}<span className="text-[#ff66aa]">[{selEntry.version || '?'}]</span>
                              {modeBadge(selEntry.mode) && <span className="ml-1.5 text-xs px-1 rounded bg-white/10 text-white/50">{modeBadge(selEntry.mode)}</span>}
                            </div>
                            <div>BPM: {Math.round(selEntry.bpm * 100) / 100 || '?'} · {t('library.length_label', 'Length: ')}{fmtLen(selEntry.lengthMs)}
                              {selEntry.star != null && <> · {t('library.star_label', 'Star Rating: ')}<span className="text-amber-200/90"><Star className="inline w-3 h-3 -mt-0.5 fill-current" />{selEntry.star.toFixed(2)}</span></>}
                            </div>
                            <div>HP{selEntry.hp} · CS{selEntry.cs} · OD{selEntry.od} · AR{selEntry.ar}</div>
                            {selEntry.source && <div className="truncate">{t('library.source_label', 'Source: ')}{selEntry.source}</div>}
                            {selEntry.tags && <div className="truncate">{t('library.tags_label', 'Tags: ')}{selEntry.tags}</div>}
                            <div className="text-white/25 truncate">{t('library.added_label', 'Added: ')}{fmtAdded(selSong.addedAt)}</div>
                            <div className="text-white/20 truncate">{selEntry.fileName} · ID {selEntry.beatmapID}/{selEntry.beatmapSetID}</div>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 px-4 py-3 border-t border-white/10 bg-black/25 flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] text-white/30 truncate">{selEntry.dirName}</div>
                      </div>
                      <UiControl id="library.open"><button className="px-8 py-2 rounded-full bg-gradient-to-r from-[#ff66aa] to-[#ff7fb5] hover:from-[#ff7fb5] hover:to-[#ff99c4] text-white text-sm font-semibold disabled:opacity-40 shadow-lg shadow-[#ff66aa]/20 transition-all"
                              disabled={loadingBeatmap}
                              onClick={() => void openDiff(selEntry.fileName)}>
                        <UiText id="library.open" textKey={loadingBeatmap ? 'library.loading' : 'library.open'}>{loadingBeatmap ? 'Loading…' : 'Open'}</UiText>
                      </button></UiControl>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center text-white/35 text-sm">
                    <Music className="w-10 h-10 text-white/10" />
                    <div>{t('library.click_hint', 'Single-click a song to view its difficulties; double-click a difficulty or press "Open" to load it into the editor')}</div>
                    <div className="text-xs text-white/20">{t('library.select_hint', 'Select a song on the left to view its difficulties (double-click a difficulty to open)')}</div>
                  </div>
                )}
              </div></UiControl>
            </div>
          </div>
        )}
        </div>

        {/* v710: 诊断日志默认收起 (顶栏按钮切换), 不再长期占用底部空间 */}
        {showLog && (
          <div data-library-log className="shrink-0 border-t border-white/10 px-4 py-1.5 bg-black/30 max-h-28 overflow-y-auto">
            {log.length === 0
              ? <div className="text-xs text-white/25">{t('library.diagnostic_log', 'Diagnostic Log')}</div>
              : log.map((l, i) => <div key={i} className="text-xs text-white/35 font-mono truncate">{l}</div>)}
          </div>
        )}
        </div>{/* v710: 顶栏/内容/日志 wrapper 结束 */}
      </div></UiControl>
    </div>
  );
}
