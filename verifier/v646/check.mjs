// v646: 共享编辑命令层 — 三入口接线、快捷键默认行为和单锚点既有差异保护。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v646/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const app = read('src/App.tsx');
const menu = read('src/osu/electronMenu.ts');
const inspector = read('src/components/Inspector.tsx');
const commands = read('src/osu/editorCommands.ts');

ok(app.includes('if (isEditorCommandId(id))') && app.includes('executeEditorCommand(id)'), '快捷键统一委派共享命令');
ok(menu.includes('MENU_EDITOR_COMMANDS[cmd.type]') && menu.includes('executeEditorCommand(shared)') && !menu.includes('computeMerge'), 'Electron 菜单只剩 ID 映射，不复制合并等业务');
ok(inspector.includes("executeEditorCommand('merge')") && inspector.includes("executeEditorCommand('polygon')") && inspector.includes("executeEditorCommand('sym-slider')"), '右侧栏转换入口使用同一命令层');
ok(commands.includes("case 'merge'") && commands.includes('computeMerge(bm, sel, s.beatSnap)'), '合并算法仍在原纯函数中，命令层只负责接线');
ok(app.includes('store.nodeSelectionCount > 1 ? store.flipSelectedNodes') && menu.includes('store.nodeSelectionCount ? store.flipSelectedNodes'), '单锚点变换的既有入口差异在本批原样保留');
ok(app.includes("'undo', 'redo', 'cut', 'select-all', 'reverse'") && app.includes("'open-rotate', 'open-scale', 'duplicate', 'polygon', 'stream'"), '快捷键 preventDefault 白名单保留原有动作');

const rawText = {
  name: 'raw-text',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw-text' }));
    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
  },
};
try {
  await build({ entryPoints: [path.join(root, 'verifier/v646/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally {
  if (fs.existsSync(out)) fs.unlinkSync(out);
}
console.log(failures ? 'VERIFIER_V646_FAILED' : 'VERIFIER_V646_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
