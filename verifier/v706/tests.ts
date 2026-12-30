// v706 纯函数断言: 背景图扩展名、bg/bg2 命名、目录文件枚举、二进制写入通道
import { backgroundExtension, nextBackgroundFileName, listDirFileNames, writeBackgroundFile, BACKGROUND_IMAGE_EXTS } from '../../src/osu/backgroundImport';
import type { FsDirLike } from '../../src/osu/fsTypes';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

assert(BACKGROUND_IMAGE_EXTS.join(',') === 'jpg,jpeg,png,bmp,webp', '支持的背景图扩展名 = jpg/jpeg/png/bmp/webp');
assert(backgroundExtension('BG.PNG') === 'png' && backgroundExtension('bg.jpeg') === 'jpeg', '扩展名大小写不敏感');
assert(backgroundExtension('bg.gif') === null && backgroundExtension('bg') === null, 'gif/无扩展名被拒绝');
assert(nextBackgroundFileName([], 'png') === 'bg.png', '空目录 → bg.png');
assert(nextBackgroundFileName(['bg.png'], 'png') === 'bg2.png', '已有 bg.png → bg2.png (不覆盖旧图)');
assert(nextBackgroundFileName(['BG.PNG', 'bg2.png'], 'png') === 'bg3.png', '大小写同名也计入冲突 → bg3.png');
assert(nextBackgroundFileName(['bg.jpg'], 'png') === 'bg.png', '不同扩展名可继续使用 bg.png');

const entries: [string, { kind: string; name: string }][] = [
  ['readme.txt', { kind: 'file', name: 'readme.txt' }],
  ['sub', { kind: 'directory', name: 'sub' }],
  ['bg.png', { kind: 'file', name: 'bg.png' }],
];
const fake: FsDirLike = {
  kind: 'directory', name: 'songs', serverRel: 'songs',
  async *entries() { for (const e of entries) yield e as [string, never]; },
  async getFileHandle() { throw new Error('unused'); },
};
const names = await listDirFileNames(fake);
assert(names.join(',') === 'readme.txt,bg.png', '只收集文件, 跳过子目录');

let written: { name: string; data: Blob | ArrayBuffer } | null = null;
const writable: FsDirLike = {
  ...fake,
  writeBinary: async (name, data) => { written = { name, data }; },
};
const file = new File([new Uint8Array([1, 2, 3])], 'x.png', { type: 'image/png' });
await writeBackgroundFile(writable, 'bg.png', file);
assert(written !== null && (written as { name: string }).name === 'bg.png', '服务器目录走 writeBinary 写入 selected bg.png');

if (failures) { console.error(`v706 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v706 tests.ts: 全部断言通过');
