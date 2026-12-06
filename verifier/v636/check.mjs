// v636: 连续变换与重新框选后轻微拖动使用同一时间首件和整体 DS 对齐
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v636/_bundle.mjs');
const rawText = {
  name: 'raw-text',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw-text' }));
    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
  },
};
let failures = 0;
try {
  await build({ entryPoints: [path.join(root, 'verifier/v636/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
  const source = fs.readFileSync(path.join(root, 'src/osu/store.ts'), 'utf8');
  const reverse = source.slice(source.indexOf('reverseSelected() {'), source.indexOf('// ---- hitsound', source.indexOf('reverseSelected() {')));
  const sortAt = reverse.indexOf('bm.hitObjects.sort');
  const lockAt = reverse.indexOf('lockDistanceAfterTransform');
  if (!(sortAt >= 0 && lockAt > sortAt && reverse.includes('this.selected = new Set(this.selectedObjects().map(o => o.id))'))) {
    failures++;
    console.error('  FAIL: Ctrl+G 必须先重排时间线和选区，再执行整体 DS 对齐');
  } else console.log('  ok: Ctrl+G 先重排时间线和选区，再执行整体 DS 对齐');
} catch (e) {
  failures++;
  console.error(e.stdout?.toString() ?? e);
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? `VERIFIER_V636_FAILED: ${failures}` : 'VERIFIER_V636_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
