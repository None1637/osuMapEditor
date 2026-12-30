// 服务器直读模式: local-dirs.json 配置目录后, 经 /api/local-fs/* 访问本地文件,
// 实现与 File System Access 相同的 FsDirLike 接口, 曲库扫描/皮肤加载等上层代码无感。
// 与浏览器授权模式互斥: 配置了服务器目录时优先使用 (见 App.tsx 启动恢复逻辑)。
import type { FsDirLike, FsFileLike } from './fsTypes'; // v644: 独立类型避免拉入曲库模块
import { tNow } from '@/i18n'; // v346: 多语言

export interface ServerDirs {
  songsDir: string | null;
  skinDir: string | null;
  songsName: string | null;
  skinName: string | null;
}

// v575: exe 曲库索引批量通道 (一次 manifest + 有界批读, 避免逐文件 HTTP)
export interface ServerFileManifestEntry { rel: string; size: number; lastModified: number }
export interface ServerFileBatchEntry extends ServerFileManifestEntry { text: string }

// v656: 删除已被 fetchServerFileTreePage 替代的整库树读取。

export interface ServerFileTreePage {
  files: ServerFileManifestEntry[];
  total: number;
  nextOffset: number | null;
}

// v576: 大曲库按顶层目录分页, 每页到达即可生成骨架, 不再整库等待
export async function fetchServerFileTreePage(offset: number, limit = 256): Promise<ServerFileTreePage> {
  const res = await fetch(`api/local-fs/tree-page?root=songs&offset=${offset}&limit=${limit}`);
  if (!res.ok) throw new Error(tNow('fs.dir_read_failed', 'Failed to read directory ({status}): {path}', { status: res.status, path: `/${offset}` }));
  return await res.json() as ServerFileTreePage;
}

export async function readServerFileBatch(files: string[]): Promise<ServerFileBatchEntry[]> {
  const res = await fetch('api/local-fs/read-batch?root=songs', { method: 'POST', body: JSON.stringify({ files }) });
  if (!res.ok) throw new Error(tNow('fs.read_failed', 'Read failed ({status}): {path}', { status: res.status, path: `${files.length} files` }));
  return (await res.json() as { files: ServerFileBatchEntry[] }).files;
}

/** 读取服务器配置的曲库/皮肤目录; 未配置或端点不可用 (如纯静态部署) 返回 null */
export async function fetchServerDirs(): Promise<ServerDirs | null> {
  try {
    const res = await fetch('api/local-fs/config');
    if (!res.ok) return null;
    const cfg = await res.json() as ServerDirs;
    return cfg.songsDir || cfg.skinDir ? cfg : null;
  } catch {
    return null;
  }
}

export type ServerRoot = 'songs' | 'skin' | 'external'; // v611: external = Songs 外谱面目录

function serverFile(root: ServerRoot, rel: string, name: string): FsFileLike {
  return {
    kind: 'file', name,
    async getFile() {
      const res = await fetch(`api/local-fs/file?root=${root}&rel=${encodeURIComponent(rel)}`);
      if (!res.ok) throw new Error(tNow('fs.read_failed', 'Read failed ({status}): {path}', { status: res.status, path: rel }));
      // v450: 服务端经 X-File-Mtime 头带真实 mtime → File.lastModified 有稳定值,
      //   v444 音频解码缓存 (audioKey = name:size:lastModified) 在服务器模式可命中 (此前缺省=构造时刻, 每次刷新都不同);
      //   头缺失 (旧服务端/静态部署) 回退现状: 不传 lastModified (=构造时刻), 行为与旧版一致。
      //   所有 getFile 消费者 (音频/背景/采样/.osu 文本) 同走此包装, 一处修复全部受益。
      const mtime = Number(res.headers.get('X-File-Mtime'));
      const blob = await res.blob();
      return Number.isFinite(mtime) && mtime > 0
        ? new File([blob], name, { lastModified: mtime })
        : new File([blob], name);
    },
  };
}

/** 服务器目录 -> FsDirLike (懒加载: entries()/getFile() 调用时才发请求) */
export function serverDir(root: ServerRoot, rel: string, name: string): FsDirLike {
  const childRel = (n: string) => (rel ? `${rel}/${n}` : n);
  return {
    kind: 'directory', name,
    serverRel: rel, // v77: Electron 菜单需要 Songs 内相对路径
    serverRoot: root, // v611: 保存/刷新/菜单/慢放需区分 Songs 与外部根
    async *entries() {
      const res = await fetch(`api/local-fs/list?root=${root}&rel=${encodeURIComponent(rel)}`);
      if (!res.ok) throw new Error(tNow('fs.dir_read_failed', 'Failed to read directory ({status}): {path}', { status: res.status, path: rel || '/' }));
      const list = await res.json() as { name: string; kind: string }[];
      for (const e of list) {
        yield [e.name, e.kind === 'directory'
          ? serverDir(root, childRel(e.name), e.name)
          : serverFile(root, childRel(e.name), e.name)] as [string, FsDirLike | FsFileLike];
      }
    },
    // getFileHandle 不预先探测存在性; 不存在时 getFile() 才 reject,
    // 现有调用方 (findFileInDir / loadDifficulty / applySkinFromDir) 的 try/catch 均覆盖两者
    getFileHandle(n: string) {
      return Promise.resolve(serverFile(root, childRel(n), n));
    },
    // v67: Ctrl+S 保存谱面写回 (POST /api/local-fs/write, 服务端做越界防护)
    async writeFile(n: string, content: string) {
      const res = await fetch(`api/local-fs/write?root=${root}&rel=${encodeURIComponent(childRel(n))}`, { method: 'POST', body: content });
      if (!res.ok) throw new Error(tNow('fs.save_request_failed', 'Save failed ({status}): {file}', { status: res.status, file: n }));
    },
    // v706: 二进制写回 (背景图导入; 与 writeFile 共用越界防护端点)
    async writeBinary(n: string, data: Blob | ArrayBuffer) {
      const res = await fetch(`api/local-fs/write?root=${root}&rel=${encodeURIComponent(childRel(n))}`, { method: 'POST', body: data });
      if (!res.ok) throw new Error(tNow('fs.save_request_failed', 'Save failed ({status}): {file}', { status: res.status, file: n }));
    },
  };
}
