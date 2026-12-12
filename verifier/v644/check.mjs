// v644: 第一轮行为保持重构 — 解除菜单/曲库/皮肤循环，保持加载和 IPC 行为。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v644/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};

const store = read('src/osu/store.ts');
const menu = read('src/osu/electronMenu.ts');
const menuState = read('src/osu/electronMenuState.ts');
const library = read('src/osu/library.ts');
const skin = read('src/osu/skin.ts');
const fsTypes = read('src/osu/fsTypes.ts');

ok(store.includes("from './electronMenuState'") && !store.includes("from './electronMenu'"), 'store 只依赖独立菜单上报适配器');
ok(menu.includes("import { store } from './store'") && !menuState.includes("from './store'"), '命令层依赖 store，上报层不反向依赖');
ok(!library.includes("from './renderer'") && !skin.includes("from './library'"), '文件读取与皮肤模块不再依赖 renderer/library');
ok(fsTypes.includes('export interface FsDirLike') && fsTypes.includes('export interface FsFileLike'), '文件系统结构类型有独立所有者');
ok(library.includes("export type { FsDirLike, FsFileLike } from './fsTypes'"), 'library 保留既有类型导出兼容性');

// 三条 loadDifficulty 调用链仍必须经过 store.load 的 invalidatePath 换谱边界。
ok(/load\([\s\S]*?invalidatePath\(\);[\s\S]*?this\.beatmap = bm;/.test(store), 'store.load 仍在替换谱面前失效渲染缓存');
for (const file of ['src/App.tsx', 'src/components/SongLibrary.tsx', 'src/osu/electronMenu.ts']) {
  const src = read(file);
  ok(src.includes('loadDifficulty(') && src.includes('store.load('), `${file} 加载后仍进入统一 store.load 边界`);
}

const doubles = {
  name: 'v644-doubles',
  setup(build) {
    build.onResolve({ filter: /^\.\/electronBridge$/ }, () => ({ path: 'electronBridge', namespace: 'v644-double' }));
    build.onResolve({ filter: /^\.\/library$/ }, () => ({ path: 'library', namespace: 'v644-double' }));
    build.onLoad({ filter: /^electronBridge$/, namespace: 'v644-double' }, () => ({
      contents: `export const getElectronAPI = () => globalThis.__v644MenuApi ?? null;`, loader: 'js',
    }));
    build.onLoad({ filter: /^library$/, namespace: 'v644-double' }, () => ({
      contents: `export const listDifficulties = async dir => { if (dir.fail) throw new Error('unreadable'); return dir.difficulties ?? []; };`, loader: 'js',
    }));
  },
};

try {
  await build({ entryPoints: [path.join(root, 'verifier/v644/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [doubles] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally {
  if (fs.existsSync(out)) fs.unlinkSync(out);
}
console.log(failures ? 'VERIFIER_V644_FAILED' : 'VERIFIER_V644_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
