// v647: BeatmapDocument 数据边界与 store 撤销顺序保护。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v647/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const doc = read('src/osu/beatmapDocument.ts');
const store = read('src/osu/store.ts');
ok(doc.includes('export class BeatmapDocument') && doc.includes('undoStack: BeatmapSnapshot[]') && doc.includes('savedFingerprint: string | null'), '文档层拥有快照历史与保存指纹');
ok(doc.includes('export const HISTORY_LIMIT = 50') && doc.includes('this.redoStack = []'), '50 步上限和新编辑清 redo 保留');
ok(store.includes('this.beatmapDocument.snapshot(this.beatmap!)') && store.includes('this.beatmapDocument.restore(this.beatmap!, s)') && store.includes('this.beatmapDocument.pushSnapshot(this.beatmap!)'), 'store 三个文档入口纯委派');
ok(store.includes('private get undoStack()') && store.includes('private set redoStack(') && store.includes('private get savedFingerprint()'), '旧内部/测试入口由兼容访问器保留');
const undo = store.match(/  undo\(\) \{[\s\S]*?\n  \}/)?.[0] ?? '';
const redo = store.match(/  redo\(\) \{[\s\S]*?\n  \}/)?.[0] ?? '';
ok(undo.indexOf('this.redoStack.push(this.snapshot())') < undo.indexOf('this.restore(this.undoStack.pop()!)') && undo.includes('this.historySeq++') && undo.includes('this.emit()'), 'undo 顺序：当前态入 redo → 恢复 → 预览重建/代数/通知');
ok(redo.indexOf('this.undoStack.push(this.snapshot())') < redo.indexOf('this.restore(this.redoStack.pop()!)') && redo.includes('this.historySeq++') && redo.includes('this.emit()'), 'redo 顺序：当前态入 undo → 恢复 → 预览重建/代数/通知');

try {
  await build({ entryPoints: [path.join(root, 'verifier/v647/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V647_FAILED' : 'VERIFIER_V647_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
