// v635: 三单点复制/粘贴→Ctrl+H/J/G 保持图案及首件锁定间距回归
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v635/_bundle.mjs');
const rawText = {
  name: 'raw-text',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw-text' }));
    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
  },
};
let failures = 0;
try {
  await build({ entryPoints: [path.join(root, 'verifier/v635/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} catch (e) {
  failures++;
  console.error(e.stdout?.toString() ?? e);
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? `VERIFIER_V635_FAILED: ${failures}` : 'VERIFIER_V635_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
