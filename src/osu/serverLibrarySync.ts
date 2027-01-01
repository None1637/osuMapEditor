// v733: 服务器模式曲库自动同步纯逻辑
//  - 文件系统监听 (主进程 fs.watch 递归 → Windows ReadDirectoryChangesW) 通知变动的顶层目录;
//    这里只枚举并读取这些目录内的 .osu, 不遍历整棵曲库.
//  - 应用会话首次打开曲库时用完整分页清单做一次静默 reconcile, 补上应用未运行期间的外部改动;
//    未变更文件按 size+lastModified 复用缓存条目, 不重新读取内容.
import { parseIndexEntry, type LibraryIndexEntry } from './libraryIndex';
import { readServerFileBatch, serverDir, type ServerFileManifestEntry } from './serverFs';
import { scanServerFileManifest, scanServerLibraryIndex, serverSkeletons } from './serverLibraryIndex';

const DIR_READ_BATCH = 16;
const DIR_CONCURRENCY = 6;
const entryKey = (e: { dirName: string; fileName: string }) => `${e.dirName}/${e.fileName}`;

/**
 * v733: 读取指定顶层目录内的全部 .osu 条目 (完整解析).
 * 目录已删除/不可读时返回空数组, 调用方据此移除该目录旧条目.
 */
export async function fetchServerDirsEntries(
  dirNames: readonly string[],
  isCancelled: () => boolean,
): Promise<Map<string, LibraryIndexEntry[]>> {
  const unique = [...new Set(dirNames)];
  const out = new Map<string, LibraryIndexEntry[]>();

  async function fetchOne(dirName: string): Promise<LibraryIndexEntry[]> {
    const names: string[] = [];
    try {
      const dir = serverDir('songs', dirName, dirName);
      for await (const [name, f] of dir.entries()) {
        if (isCancelled()) return [];
        if (f.kind === 'file' && name.toLowerCase().endsWith('.osu')) names.push(name);
      }
    } catch {
      return []; // 目录已删除: 该目录条目整体移除
    }
    names.sort();
    const entries: LibraryIndexEntry[] = [];
    for (let i = 0; i < names.length; i += DIR_READ_BATCH) {
      if (isCancelled()) return entries;
      const files = names.slice(i, i + DIR_READ_BATCH).map(n => `${dirName}/${n}`);
      try {
        const got = await readServerFileBatch(files);
        for (const f of got) {
          const slash = f.rel.lastIndexOf('/');
          const d = slash >= 0 ? f.rel.slice(0, slash) : dirName;
          const n = slash >= 0 ? f.rel.slice(slash + 1) : f.rel;
          entries.push(parseIndexEntry(f.text, d, n, f.size, f.lastModified));
        }
      } catch {
        // 单个批次失败时跳过该批次, 其余条目继续
      }
    }
    return entries;
  }

  let next = 0;
  const worker = async () => {
    while (next < unique.length) {
      if (isCancelled()) return;
      const dirName = unique[next++]!;
      out.set(dirName, await fetchOne(dirName));
    }
  };
  await Promise.all(Array.from({ length: Math.min(DIR_CONCURRENCY, unique.length) }, worker));
  return out;
}

/**
 * v733: 把刷新后的若干顶层目录合并回完整条目表.
 * 目录内未变更 (size+lastModified 相同) 的文件复用旧条目 (保留已算星级);
 * 目录内被删除的文件与已删除目录的旧条目自然剔除.
 */
export function mergeServerDirEntries(
  prev: readonly LibraryIndexEntry[],
  dirs: readonly string[],
  freshByDir: ReadonlyMap<string, readonly LibraryIndexEntry[]>,
): { entries: LibraryIndexEntry[]; changedKeys: string[] } {
  const target = new Set(dirs);
  const prevByKey = new Map(prev.map(e => [entryKey(e), e]));
  const entries: LibraryIndexEntry[] = prev.filter(e => !target.has(e.dirName));
  const changedKeys: string[] = [];
  for (const dir of dirs) {
    for (const e of freshByDir.get(dir) ?? []) {
      const old = prevByKey.get(entryKey(e));
      if (old && !old.partial && old.size === e.size && old.lastModified === e.lastModified) entries.push(old);
      else { entries.push(e); changedKeys.push(entryKey(e)); }
    }
  }
  entries.sort((a, b) => entryKey(a).localeCompare(entryKey(b)));
  return { entries, changedKeys };
}

export interface ServerSnapshot {
  entries: LibraryIndexEntry[];
  dirNames: string[];
  changedKeys: string[];
}

/**
 * v733: 完整清单静默校验 — 分页读取 manifest, 只重读新增/变更文件, 未变更条目复用旧数据.
 */
export async function fetchServerLibrarySnapshot(
  prev: readonly LibraryIndexEntry[],
  isCancelled: () => boolean,
): Promise<ServerSnapshot | null> {
  const manifest: ServerFileManifestEntry[] = [];
  for await (const files of scanServerFileManifest(isCancelled)) manifest.push(...files);
  if (isCancelled()) return null;

  const prevByKey = new Map(prev.map(e => [entryKey(e), e]));
  const all = serverSkeletons(manifest);
  for (let i = 0; i < all.length; i++) {
    const hit = prevByKey.get(entryKey(all[i]!));
    if (hit) all[i] = hit;
  }
  const idxByKey = new Map<string, number>();
  all.forEach((e, i) => idxByKey.set(entryKey(e), i));
  for await (const batch of scanServerLibraryIndex(manifest, prev, isCancelled)) {
    if (isCancelled()) return null;
    for (const e of batch) {
      const i = idxByKey.get(entryKey(e));
      if (i != null) all[i] = e; else { idxByKey.set(entryKey(e), all.length); all.push(e); }
    }
  }

  const changedKeys: string[] = [];
  for (const e of all) {
    const old = prevByKey.get(entryKey(e));
    if (!old || old.size !== e.size || old.lastModified !== e.lastModified) changedKeys.push(entryKey(e));
  }
  const dirNames = [...new Set(manifest.map(f => f.rel.slice(0, f.rel.lastIndexOf('/'))))].sort();
  return { entries: all, dirNames, changedKeys };
}
