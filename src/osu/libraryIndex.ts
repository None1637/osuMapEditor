// v290: 难度级元数据索引 — 轻量解析全曲库 .osu → 可搜索的扁平条目
//   parseIndexEntry     轻解析 (不做完整 parseOsu): 元数据/难度/标签/ID + 众数 BPM + 时长
//   buildLibraryIndex   逐目录枚举逐文件轻解析, 50 文件/批 yield 让出主线程;
//                       传入缓存即增量 reconcile (size+lastModified 比对, 新增/变更才重解析, 删除项剔除)
//   runStarQueue        后台星级队列: 仅 mode=0 且无 star 的条目, 每个 macrotask 算 1 张, 节流落库
// IndexedDB 持久化在 library.ts (DB_VERSION 3, store 'libraryIndex', key=rootName)
import { computeStarRatingFromText } from './starRatingSafe'; // v717
import type { FsDirLike, FsFileLike } from './fsTypes'; // v644: 索引层不依赖曲库或 renderer
import { tNow } from '@/i18n'; // v346: 多语言

export interface LibraryIndexEntry {
  dirName: string;
  fileName: string;
  title: string;
  titleUnicode: string;
  artist: string;
  artistUnicode: string;
  creator: string;
  version: string;
  mode: number;
  tags: string;
  source: string;
  beatmapID: string;
  beatmapSetID: string;
  hp: number;
  cs: number;
  od: number;
  ar: number;
  bpm: number;
  lengthMs: number;
  star: number | null;      // 仅 osu!standard 后台计算; 未算/非 std 为 null
  size: number;             // 增量比对用
  lastModified: number;     // 增量比对用
  /** v299: 文件名骨架条目 (纯枚举得到, 未读文件内容) — 条件搜索排除/详细参数待索引;
   *  key (dirName/fileName) 与索引后的真实条目一致, 升级不换 key */
  partial?: boolean;
}

// v290: 限定 section 内逐键提取 (parseQuickMetadata 风格扩展)
function sectionOf(text: string, name: string): string {
  const head = text.match(new RegExp(`^\\[${name}\\]\\s*$`, 'mi'));
  if (!head || head.index == null) return '';
  const rest = text.slice(head.index + head[0].length);
  const next = rest.search(/^\[/m); // 下一个 section 头为界
  return next >= 0 ? rest.slice(0, next) : rest;
}

function getKey(section: string, k: string): string {
  return section.match(new RegExp(`^${k}:(.*)$`, 'm'))?.[1]?.trim() ?? '';
}

/**
 * v717: 把 V8 切片字符串从原始 .osu 全文上摘下来。
 *   sectionOf/getKey 的返回值是 text 的子串 (SlicedString), 会通过 parent 指针让整份 .osu 文本常驻;
 *   53k 曲库逐条保留这些元数据字段时, 源文本累计可达数 GB, 直接把曲库 worker/renderer 推到 OOM。
 *   split('') + join('') 产生独立字符串, 只复制字段本身 (通常几百字节以内)。
 */
function detachString(s: string): string {
  return s.length ? s.split('').join('') : s;
}

/** v323: 首个非空非注释行 (逐行扫描, 碰线即返 — 不 split 全文, 巨型故事板谱友好) */
function firstSignificantLine(s: string): string {
  let i = 0;
  while (i < s.length) {
    let nl = s.indexOf('\n', i);
    if (nl < 0) nl = s.length;
    const line = s.slice(i, nl).trim();
    if (line && !line.startsWith('//')) return line;
    i = nl + 1;
  }
  return '';
}

/** v323: 末个非空非注释行 (从尾向前扫描, 通常 1-2 行即中) */
function lastSignificantLine(s: string): string {
  let end = s.length;
  while (end > 0) {
    const nl = s.lastIndexOf('\n', end - 1);
    const line = s.slice(nl + 1, end).trim();
    if (line && !line.startsWith('//')) return line;
    if (nl < 0) return '';
    end = nl;
  }
  return '';
}

/** v290: 轻量解析单个 .osu → 索引条目 (损坏文件抛错由调用方跳过) */
export function parseIndexEntry(text: string, dirName: string, fileName: string, size = 0, lastModified = 0): LibraryIndexEntry {
  const meta = sectionOf(text, 'Metadata');
  const diff = sectionOf(text, 'Difficulty');
  const num = (s: string, dflt: number) => { const v = parseFloat(s); return Number.isFinite(v) ? v : dflt; };

  const od = num(getKey(diff, 'OverallDifficulty'), 5);
  // BPM: 扫 [TimingPoints] 非继承点 (beatLength>0), 取出现次数最多的 beatLength 换算 (lazer BPM 口径);
  // 无非继承点回退第一个正值
  let bpm = 0;
  const tp = sectionOf(text, 'TimingPoints');
  const counts = new Map<number, number>();
  let firstPositive = 0;
  for (const line of tp.split('\n')) {
    const bl = parseFloat(line.split(',')[1] ?? '');
    if (!(bl > 0)) continue;
    if (!firstPositive) firstPositive = bl;
    counts.set(bl, (counts.get(bl) ?? 0) + 1);
  }
  let bestBl = 0, bestN = 0;
  for (const [bl, n] of counts) if (n > bestN) { bestN = n; bestBl = bl; }
  if (!bestBl) bestBl = firstPositive;
  if (bestBl > 0) bpm = 60000 / bestBl;

  // lengthMs: 首/尾物件时间差 (spinner 取第 6 字段 end time; 滑条只算起点 → 长滑条谱偏短,
  // 与 lazer drain length 有差异, 近似值够用; 如需精确可后续用完整 parse 补)
  // v323: 首/末行改逐行扫描, 不 split 全文 — 故事板谱 .osu 可达数十 MB/数百万行,
  // split('\n').map(trim).filter 三遍全量遍历在渲染主线程单文件要数秒 (扫描卡死主因之一)
  let lengthMs = 0;
  const ho = sectionOf(text, 'HitObjects');
  const first = firstSignificantLine(ho);
  if (first) {
    const t0 = parseInt(first.split(',')[2] ?? '0') || 0;
    const lastFields = lastSignificantLine(ho).split(',');
    let t1 = parseInt(lastFields[2] ?? '0') || 0;
    const end = parseInt(lastFields[5] ?? ''); // spinner end time (非 spinner 该字段不是时间, 仅 >t1 时采纳)
    if (Number.isFinite(end) && end > t1 && lastFields.length <= 7) t1 = end;
    lengthMs = Math.max(0, t1 - t0);
  }

  return {
    dirName, fileName,
    title: detachString(getKey(meta, 'Title')),
    titleUnicode: detachString(getKey(meta, 'TitleUnicode')),
    artist: detachString(getKey(meta, 'Artist')),
    artistUnicode: detachString(getKey(meta, 'ArtistUnicode')),
    creator: detachString(getKey(meta, 'Creator')),
    version: detachString(getKey(meta, 'Version')),
    mode: parseInt(getKey(sectionOf(text, 'General'), 'Mode') || '0') || 0,
    tags: detachString(getKey(meta, 'Tags')),
    source: detachString(getKey(meta, 'Source')),
    beatmapID: detachString(getKey(meta, 'BeatmapID')) || '0',
    beatmapSetID: detachString(getKey(meta, 'BeatmapSetID')) || '-1',
    hp: num(getKey(diff, 'HPDrainRate'), 5),
    cs: num(getKey(diff, 'CircleSize'), 4),
    od,
    ar: num(getKey(diff, 'ApproachRate'), od), // AR 缺省 = OD (osu! 惯例)
    bpm,
    lengthMs,
    star: null,
    size, lastModified,
  };
}

/**
 * v299: .osu 文件名 → 骨架条目 (osu! 命名约定: "Artist - Title (Creator) [Version].osu",
 * 各段均可缺)。纯字符串解析, 不读文件 — 索引前先按此显示完整难度列表,
 * 索引完成后同 key 升级为完整条目 (行外观/选中/滚动位置全程不变)。
 */
export function difficultyFromFileName(dirName: string, fileName: string): LibraryIndexEntry {
  const base = fileName.replace(/\.osu$/i, '');
  const m = base.match(/^(.*?)\s+-\s+(.*?)\s*\((.*?)\)\s*\[(.*?)\]\s*$/);
  return {
    dirName, fileName,
    title: m?.[2] ?? base, titleUnicode: '',
    artist: m?.[1] ?? '', artistUnicode: '',
    creator: m?.[3] ?? '', version: m?.[4] ?? '',
    mode: 0, tags: '', source: '',
    beatmapID: '0', beatmapSetID: dirName.match(/^(\d+)\s+/)?.[1] ?? '-1',
    hp: 0, cs: 0, od: 0, ar: 0, bpm: 0, lengthMs: 0, star: null,
    size: 0, lastModified: 0, partial: true,
  };
}

// v469: 索引并发度 — 目录级 8 路 / 目录内文件级 8 路。exe 服务器直读模式每个 .osu/每个目录
//   都是一次 HTTP roundtrip, 旧实现完全串行 (逐文件 await getFile→text→parse), 3 万难度 =
//   3 万次串行 fetch 是"索引几分钟"的主因; 并发重叠 roundtrip 后预期降到 1/5~1/10。
//   原生 (FileSystemDirectoryHandle) 模式磁盘读同样受益; worker 内跑同一函数也生效。
const DIR_CONCURRENCY = 8;
const FILE_CONCURRENCY = 8;

/**
 * v299: 骨架枚举 — 枚举 .osu 文件名出骨架条目 (零 getFile/读文本)。
 * dirs 为调用方已枚举的顶层目录表; prio 回调同 buildLibraryIndex (每次认领目录前取最新值)。
 * v469: 目录级并发池 — exe 服务器直读模式每目录一次 HTTP /list, 串行枚举几千个目录是
 *   "搜文件名要等几分钟"的主因; DIR_CONCURRENCY 路并发重叠 roundtrip (原生模式磁盘读同样受益)。
 *   完成顺序不再按目录序 (UI 侧本来就要排序), 取消/prio/逐目录一批 yield 语义不变。
 */
export async function* enumerateDifficultySkeletons(
  dirs: { name: string; handle: FsDirLike }[],
  isCancelled: () => boolean,
  prio?: () => string | null,
): AsyncGenerator<LibraryIndexEntry[]> {
  const rest = [...dirs];
  let next = 0;
  const results: LibraryIndexEntry[][] = []; // 已完成目录的批次 (并发 worker 推入)
  let wake: (() => void) | null = null;
  const signal = () => { wake?.(); };
  const worker = async () => {
    for (;;) {
      if (isCancelled()) return;
      const prioName = prio?.();
      if (prioName) {
        const p = rest.findIndex((d, i) => i >= next && d.name === prioName);
        if (p >= next && p >= 0) { const t = rest[next]!; rest[next] = rest[p]!; rest[p] = t; }
      }
      const d = rest[next++];
      if (!d) return;
      const out: LibraryIndexEntry[] = [];
      for await (const [name, f] of d.handle.entries()) {
        if (isCancelled()) return;
        if (f.kind === 'file' && name.toLowerCase().endsWith('.osu')) out.push(difficultyFromFileName(d.name, name));
      }
      if (out.length) { results.push(out); signal(); }
    }
  };
  let allDone = false;
  const workersDone = Promise.all(Array.from({ length: DIR_CONCURRENCY }, worker))
    .then(() => { allDone = true; signal(); });
  try {
    for (;;) {
      if (isCancelled()) return;
      while (results.length) yield results.shift()!;
      if (allDone) break;
      // 250ms 兜底唤醒: 取消时无 signal 也能及时退出 (同步段内赋 wake, 不会丢 worker 的 signal)
      await new Promise<void>(r => { wake = r; setTimeout(r, 250); });
      wake = null;
    }
  } finally {
    await workersDone.catch(() => { /* 取消时 worker 各自随 isCancelled 退出 */ });
  }
}

/**
 * v291: 目录名 → 占位条目 (索引建立前先按旧方式显示全部歌曲; fileName='' 标记占位,
 * 不入 IDB/会话缓存 — 扫描完成时剩余占位被剔除)。osu! 目录命名: "setid Artist - Title" (均可缺)
 */
export function placeholderFromDirName(dirName: string): LibraryIndexEntry {
  let rest = dirName;
  let setId = '';
  const mId = rest.match(/^(\d+)\s+/);
  if (mId) { setId = mId[1]!; rest = rest.slice(mId[0].length); }
  const dash = rest.indexOf(' - ');
  const artist = dash >= 0 ? rest.slice(0, dash) : '';
  const title = dash >= 0 ? rest.slice(dash + 3) : rest;
  return {
    dirName, fileName: '', title, titleUnicode: '', artist, artistUnicode: '',
    creator: '', version: '', mode: 0, tags: '', source: '',
    beatmapID: '0', beatmapSetID: setId || '-1',
    hp: 0, cs: 0, od: 0, ar: 0, bpm: 0, lengthMs: 0, star: null, size: 0, lastModified: 0,
  };
}

/** v297: 索引扫描选项 */
export interface IndexScanOpts {
  /** 信任文件名集合: 目录内 .osu 文件名集合与缓存一致即整体复用该目录缓存条目,
   *  完全不 getFile() stat (自动后台 reconcile 用; 同名内容变更检测不到,
   *  手动「重新扫描」传 false 做逐文件 size+lastModified 彻底校验) */
  trustNames?: boolean;
}

/**
 * v290: 构建索引 (async generator, 按 ~50 文件/批 yield 让出主线程)。
 * 传入 cached 即增量 reconcile: 只读 size+lastModified 比对, 未变更直接复用缓存条目 (保留已算 star),
 * 新增/变更才读文本重解析; 缓存里已删除的文件自然剔除; 完成由调用方写回 IDB。
 * v293: prio 回调返回当前应优先索引的目录名 (曲库选中项; 每次认领目录前取最新值,
 * 用户在索引途中改选也生效), 已认领/已处理目录不重复。
 * v297: opts.trustNames 快路径 — 目录文件名集合与缓存一致即整体复用, 跳过全部 getFile()。
 * v469: 并发池重构 — 目录级 DIR_CONCURRENCY 路 + 目录内文件级 FILE_CONCURRENCY 路并发
 * (exe 服务器直读模式每文件一次 HTTP, 串行是全库几分钟的主因); worker 推条目进 results,
 * generator 侧攒 50 条/批 yield, 增量比对/trustNames/prio/取消语义不变。
 */
export async function* buildLibraryIndex(
  root: FsDirLike,
  cached: LibraryIndexEntry[] | null,
  onProgress: ((done: number) => void) | null,
  isCancelled: () => boolean,
  prio?: () => string | null, // v293
  opts?: IndexScanOpts, // v297
): AsyncGenerator<LibraryIndexEntry[]> {
  const cacheMap = new Map<string, LibraryIndexEntry>();
  // v297: 目录 → 缓存条目组 (trustNames 快路径比对用)
  const cacheByDir = new Map<string, { names: Set<string>; entries: LibraryIndexEntry[] }>();
  for (const e of cached ?? []) {
    cacheMap.set(`${e.dirName}/${e.fileName}`, e);
    let g = cacheByDir.get(e.dirName);
    if (!g) { g = { names: new Set(), entries: [] }; cacheByDir.set(e.dirName, g); }
    g.names.add(e.fileName); g.entries.push(e);
  }
  let batch: LibraryIndexEntry[] = [];
  let done = 0;

  // v293: 先收集目录表 (仅名称/句柄, 不读文件), 支持优先目录插队
  const dirs: [string, FsDirLike][] = [];
  for await (const [dirName, child] of root.entries()) {
    if (isCancelled()) return;
    if (child.kind === 'directory') dirs.push([dirName, child as FsDirLike]);
  }

  // v469: 并发 worker 推条目进 results; generator 侧 drain 攒批 (代替原逐文件 yield)
  const results: LibraryIndexEntry[] = [];
  let wake: (() => void) | null = null;
  const signal = () => { wake?.(); };
  const pushEntry = (e: LibraryIndexEntry) => { results.push(e); done++; onProgress?.(done); signal(); };

  const scanOneDir = async (dirName: string, dir: FsDirLike): Promise<void> => {
    // v297: trustNames 快路径 — 仅枚举文件名 (entries() 不落盘 stat), 与缓存集合一致即整目录复用
    if (opts?.trustNames && cached) {
      const names: string[] = [];
      for await (const [name, f] of dir.entries()) {
        if (isCancelled()) return;
        if (f.kind === 'file' && name.toLowerCase().endsWith('.osu')) names.push(name);
      }
      const g = cacheByDir.get(dirName);
      if (g && g.names.size === names.length && names.every(n => g.names.has(n))) {
        for (const e of g.entries) pushEntry(e);
        return; // 集合不一致则落入下方慢路径 (重新枚举句柄, 逐文件 stat)
      }
    }
    // v469: 先收集 .osu 句柄, 再文件级并发 getFile→text→parse (原逐文件串行 await)
    const files: [string, FsFileLike][] = [];
    for await (const [name, f] of dir.entries()) {
      if (isCancelled()) return;
      if (f.kind === 'file' && name.toLowerCase().endsWith('.osu')) files.push([name, f as FsFileLike]);
    }
    let fi = 0;
    const fileWorker = async () => {
      while (fi < files.length && !isCancelled()) {
        const [name, f] = files[fi++]!;
        try {
          const file = await f.getFile();
          const key = `${dirName}/${name}`;
          const hit = cacheMap.get(key);
          if (hit && hit.size === file.size && hit.lastModified === file.lastModified) {
            pushEntry(hit); // 未变更: 直接复用 (含已算星级)
          } else {
            const e = parseIndexEntry(await file.text(), dirName, name, file.size, file.lastModified);
            if (hit?.star != null && hit.mode === 0 && e.mode === 0) e.star = null; // 内容变更, 星级待重算
            pushEntry(e);
          }
        } catch { /* 跳过损坏文件 */ }
      }
    };
    await Promise.all(Array.from({ length: Math.min(FILE_CONCURRENCY, files.length) }, fileWorker));
  };

  let nextDir = 0;
  const dirWorker = async () => {
    for (;;) {
      if (isCancelled()) return;
      // v293: 优先目录插队 (每次认领前取最新值; findIndex 从 nextDir 起, 已认领的不重复)
      const prioName = prio?.();
      if (prioName) {
        const p = dirs.findIndex(([n], i) => i >= nextDir && n === prioName);
        if (p >= nextDir && p >= 0) { const t = dirs[nextDir]!; dirs[nextDir] = dirs[p]!; dirs[p] = t; }
      }
      const d = dirs[nextDir++];
      if (!d) return;
      await scanOneDir(d[0], d[1]);
    }
  };

  let allDone = false;
  const workersDone = Promise.all(Array.from({ length: DIR_CONCURRENCY }, dirWorker))
    .then(() => { allDone = true; signal(); });
  try {
    for (;;) {
      if (isCancelled()) return;
      while (results.length) {
        batch.push(...results.splice(0, results.length));
        if (batch.length >= 50) {
          yield batch;
          batch = [];
          await new Promise(r => setTimeout(r)); // 让出主线程 (与原批让出一致)
        }
      }
      if (allDone) break;
      // 250ms 兜底唤醒: 取消时无 signal 也能及时退出; wake 在同步段内赋值, worker signal 不丢
      await new Promise<void>(r => { wake = r; setTimeout(r, 250); });
      wake = null;
    }
  } finally {
    await workersDone.catch(() => { /* 取消时 worker 各自随 isCancelled 退出 */ });
  }
  if (batch.length) yield batch;
}

/**
 * v290: 后台星级队列 — 仅 mode=0 且无 star 的条目入队; 每个 macrotask 算 1 张
 * (parseOsu 全文 + computeStarRating), 算完写回条目 + onTick; 每 20 张经 onFlush 节流落 IDB, 结束时落一次。
 * 切换目录/重扫时经 isCancelled 中断 (新扫描重启队列)。
 */
export async function runStarQueue(
  entries: LibraryIndexEntry[],
  readText: (e: LibraryIndexEntry) => Promise<string | null>,
  onTick: (done: number, total: number) => void,
  isCancelled: () => boolean,
  onFlush: (() => void) | null,
): Promise<void> {
  const queue = entries.filter(e => e.mode === 0 && e.star == null);
  const total = queue.length;
  if (!total) return;
  let done = 0, sinceFlush = 0;
  onTick(0, total);
  for (const e of queue) {
    if (isCancelled()) return;
    try {
      const text = await readText(e);
      e.star = text != null ? computeStarRatingFromText(text) : null;
    } catch { e.star = null; /* 解析失败不留假数据, 下轮重试 */ }
    done++; sinceFlush++;
    onTick(done, total);
    if (sinceFlush >= 20) { // 节流落库 (每 20 张)
      sinceFlush = 0;
      onFlush?.();
    }
    await new Promise(r => setTimeout(r)); // 每个 macrotask 1 张
  }
  onFlush?.();
}

/**
 * v297: Worker 版全库索引入口 — 枚举/读文件/轻解析全部移出主线程
 * (FileSystemDirectoryHandle 可结构化克隆 postMessage 给 worker, worker 内直接复用
 *  buildLibraryIndex; 主线程只收批次结果, 索引期间界面不掉帧)。
 * native 为空 (服务器直读模式) 或 Worker 创建失败时回退主线程 generator。
 * prio 以批粒度推送最新值给 worker; isCancelled 命中即 terminate。
 */
export async function* buildLibraryIndexAuto(
  root: FsDirLike,
  native: FileSystemDirectoryHandle | null,
  cached: LibraryIndexEntry[] | null,
  onProgress: ((done: number) => void) | null,
  isCancelled: () => boolean,
  prio?: () => string | null,
  opts?: IndexScanOpts,
): AsyncGenerator<LibraryIndexEntry[]> {
  if (!native || typeof Worker === 'undefined') {
    yield* buildLibraryIndex(root, cached, onProgress, isCancelled, prio, opts);
    return;
  }
  let worker: Worker;
  try {
    worker = new Worker(new URL('./libraryIndex.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    yield* buildLibraryIndex(root, cached, onProgress, isCancelled, prio, opts);
    return;
  }
  interface WMsg { type: string; entries?: LibraryIndexEntry[]; message?: string }
  const inbox: WMsg[] = [];
  let wake: (() => void) | null = null;
  let failed: string | null = null;
  worker.onmessage = (ev: MessageEvent<WMsg>) => { inbox.push(ev.data); wake?.(); };
  worker.onerror = (e) => { failed = e.message || tNow('fs.index_worker_error', 'Index worker error'); wake?.(); };
  worker.postMessage({ type: 'scan', root: native, cached, opts: opts ?? null });
  let lastPrio: string | null | undefined;
  try {
    for (;;) {
      if (isCancelled()) break;
      const p = prio?.() ?? null;
      if (p !== lastPrio) { lastPrio = p; worker.postMessage({ type: 'prio', name: p }); }
      while (inbox.length) {
        const m = inbox.shift()!;
        if (m.type === 'batch' && m.entries?.length) yield m.entries;
        else if (m.type === 'error') throw new Error(m.message ?? tNow('fs.index_worker_failed', 'Index worker failed'));
        else if (m.type === 'done') return;
      }
      if (failed) throw new Error(failed);
      // 500ms 兜底唤醒: 无消息期间也能周期检查 isCancelled/prio
      await new Promise<void>(r => { wake = r; setTimeout(r, 500); });
      wake = null;
    }
  } finally {
    worker.terminate();
  }
}
