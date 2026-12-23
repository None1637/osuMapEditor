// v661: 改难度名/移动文件后清理无法定位的最近难度记录。
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v661/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v661/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
await import('file://' + out);
fs.unlinkSync(out);

let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}
const main = fs.readFileSync(path.join(root, 'electron/main.cjs'), 'utf8');
assert(main.includes('function readExistingRecents()') && main.includes('pruneMissingRecents(before, fileExists)'), '主进程经共享纯函数过滤失效记录');
assert(main.includes('if (valid.length !== before.length) writeSettings({ ...s, recents: valid })'), '仅在确有失效记录时回写 settings.json');
assert(main.includes('r.root === "external"') && main.includes('path.join(s.songsDir, r.folderRel)'), 'Songs 相对目录与 external 绝对目录均按原记录解析');
assert(main.includes('ipcMain.handle("get-recents", () => readExistingRecents())'), '启动恢复只接收仍可定位的记录');
assert(main.includes('const recents = readExistingRecents()'), '最近难度菜单同步清理失效记录');
assert(main.includes('pruneMissingRecents = recentsCore.pruneMissingRecents'), '共享函数在创建窗口前完成加载');

console.log(failures ? `VERIFIER_V661_FAILED: ${failures}` : 'VERIFIER_V661_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
