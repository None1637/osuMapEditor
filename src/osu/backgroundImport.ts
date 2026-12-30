// v706: 谱面背景图导入 — 参考 lazer Setup ResourcesSection 的位置与行为:
//   选择/拖入图片 → 写入歌曲目录 (不覆盖既有文件, 自动取 bg / bg2 / bg3…) → 更新 [Events] 背景名。
import type { FsDirLike } from './fsTypes';
import { tNow } from '@/i18n';

export const BACKGROUND_IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'bmp', 'webp'] as const;

/** 取图片扩展名 (支持 jpg/jpeg/png/bmp/webp); 非图片返回 null */
export function backgroundExtension(fileName: string): string | null {
  const m = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = m?.[1] ?? '';
  return (BACKGROUND_IMAGE_EXTS as readonly string[]).includes(ext) ? ext : null;
}

/** lazer NamingUtils 风格: 首选 bg.ext, 已存在则 bg2.ext / bg3.ext… */
export function nextBackgroundFileName(existing: Iterable<string>, ext: string): string {
  const used = new Set([...existing].map(n => n.toLowerCase()));
  const e = ext.toLowerCase().replace(/^\./, '');
  let name = `bg.${e}`;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `bg${i}.${e}`;
  return name;
}

/** 枚举歌曲目录里的现有文件名 (用于避免 bg.png 覆盖旧背景) */
export async function listDirFileNames(dir: FsDirLike): Promise<string[]> {
  const out: string[] = [];
  for await (const [name, child] of dir.entries()) if (child.kind === 'file') out.push(name);
  return out;
}

/** 把图片写到歌曲目录: 服务器直读目录用 writeBinary, 原生目录用 FileSystemWritableFileStream */
export async function writeBackgroundFile(dir: FsDirLike, fileName: string, file: File): Promise<void> {
  const d = dir as FsDirLike & {
    requestPermission?: (o: { mode: string }) => Promise<string>;
    getFileHandle?: (name: string, opts?: { create?: boolean }) => Promise<{ createWritable(): Promise<{ write(v: Blob | ArrayBuffer): Promise<void>; close(): Promise<void> }> }>;
  };
  if (typeof d.writeBinary === 'function') {
    await d.writeBinary(fileName, file);
    return;
  }
  if (typeof d.requestPermission === 'function') {
    const perm = await d.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error(tNow('fs.write_permission_denied', 'Write permission to the song folder was not granted'));
  }
  if (typeof d.getFileHandle !== 'function') throw new Error(tNow('setup.background_unsupported', 'This beatmap has no writable song folder'));
  const fh = await d.getFileHandle(fileName, { create: true });
  const w = await fh.createWritable();
  await w.write(file);
  await w.close();
}
