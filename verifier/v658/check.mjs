// v658: diagnostics 集中声明和访问，保持所有 CDP 全局键与采样语义。
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const out = path.join(root, 'verifier/v658/_bundle.mjs');
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}

buildSync({ entryPoints: [path.join(root, 'verifier/v658/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
await import('file://' + out);
fs.unlinkSync(out);

const files = [
  'src/osu/displaySettings.ts', 'src/osu/electronMenu.ts', 'src/i18n/index.ts', 'src/osu/skin.ts',
  'src/osu/store.ts', 'src/osu/renderer.ts', 'src/components/UpdatePrompt.tsx',
  'src/components/EditorCanvas.tsx', 'src/components/Timelines.tsx', 'src/components/TestPlayOverlay.tsx',
];
for (const rel of files) {
  const src = read(rel);
  assert(src.includes('diagnostics'), `${rel}: 使用集中诊断接口`);
  assert(!/window as unknown as \{ __/.test(src), `${rel}: 不再有分散的调试全局类型转换`);
}
const d = read('src/osu/diagnostics.ts');
for (const key of ['__osuStore', '__osuSnap', '__osuSkin', '__osuSetLang', '__osuMenuCmd', '__osuUpdateTest',
  '__osuToClient', '__osuToCanvas', '__osuComboAt', '__invalidatePath', '__perfRender', '__perfMove',
  '__perfScene', '__perfSel', '__perfTlA', '__perfTlB', '__tpPerf', '__tpSkip', '__dragState', '__placeGhost']) {
  assert(d.includes(key), `保留全局键 ${key}`);
}
assert(/const samples = \(d\[key\] \?\?= \[\]\)/.test(d), '性能采样按需建数组');
assert(/samples\.length > 900/.test(d), '900 样本上限');

console.log(failures ? `\nVERIFIER_V658_FAILED (${failures})` : '\nVERIFIER_V658_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
