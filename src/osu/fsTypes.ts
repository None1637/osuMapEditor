// v644: 文件系统结构类型独立存放，避免皮肤、索引、保存等下层模块反向依赖 library。
/** 结构化文件接口: FileSystemFileHandle 与拖拽/服务器文件都适配到它 */
export interface FsFileLike {
  kind: string;
  name: string;
  getFile(): Promise<File>;
}

/** 结构化目录接口: FileSystemDirectoryHandle 与拖拽来的 FileSystemDirectoryEntry 都适配到它 */
export interface FsDirLike {
  kind: string;
  name: string;
  entries(): AsyncIterableIterator<[string, FsDirLike | FsFileLike]>;
  getFileHandle(name: string): Promise<FsFileLike>;
  /** 可选写回能力 (目前仅服务器直读目录实现, 供 Ctrl+S 保存谱面); 原生句柄走 File System Access 另判 */
  writeFile?(name: string, content: string): Promise<void>;
  /** v706: 图片等二进制写回 (服务器直读目录; 原生句柄走 createWritable) */
  writeBinary?(name: string, data: Blob | ArrayBuffer): Promise<void>;
  /** v77: 服务器直读目录在 songs/skin 根内的相对路径 (Electron 菜单 "打开歌曲文件夹/最近难度" 用) */
  serverRel?: string;
  /** v611: 服务器根类型与 Songs 外目录绝对路径 (用于重载、最近打开和原生菜单) */
  serverRoot?: 'songs' | 'skin' | 'external';
  serverAbs?: string;
}
