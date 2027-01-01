// v731: 曲库持久索引的完整性标记
// 索引缓存仍以条目数组保存; 另存一份元数据, 只有完整扫描写入的缓存才允许启动时直接复用.
// 旧版本缓存在扫描途中也会被星级队列写回 (可能只有部分目录), 缺少元数据时必须重新校验.
export interface LibraryIndexMeta {
  v: 1;
  complete: boolean;
  entries: number;
  savedAt: number;
  /** 服务器模式: 建索引时 Songs 目录的绝对路径 — 换目录后不沿用旧索引 */
  rootPath?: string;
}

/** 服务器模式启动时是否可以直接信任持久缓存 (不再遍历整棵 Songs 目录) */
export function canTrustServerIndexCache(
  meta: LibraryIndexMeta | null | undefined,
  entryCount: number,
  rootPath: string | undefined,
): boolean {
  if (!meta || meta.v !== 1 || meta.complete !== true) return false;
  if (!(entryCount > 0) || meta.entries !== entryCount) return false;
  if (!meta.rootPath || !rootPath) return false;
  return meta.rootPath === rootPath;
}

/** 完整扫描结束后的元数据: 供下次启动直接复用 */
export function makeCompleteIndexMeta(entryCount: number, rootPath?: string): LibraryIndexMeta {
  return {
    v: 1,
    complete: true,
    entries: entryCount,
    savedAt: Date.now(),
    ...(rootPath ? { rootPath } : {}),
  };
}

/** 开始完整校验时先把标记置为未完成: 中途关闭时缓存只作续扫进度, 下次启动继续完整校验 */
export function makeIncompleteIndexMeta(rootPath?: string): LibraryIndexMeta {
  return {
    v: 1,
    complete: false,
    entries: 0,
    savedAt: Date.now(),
    ...(rootPath ? { rootPath } : {}),
  };
}
