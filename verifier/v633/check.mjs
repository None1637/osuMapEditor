// v633: 锁定间距覆盖镜像形状、变换窗口预览/提交与方向键微调
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v633/_bundle.mjs');
const rawText = {
  name: 'raw-text',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw-text' }));
    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
  },
};
await build({ entryPoints: [path.join(root, 'verifier/v633/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
let failures = 0;
try {
  console.log((await import('node:child_process')).execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} catch (e) {
  failures++;
  console.error(e.stdout?.toString() ?? e);
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? `VERIFIER_V633_FAILED: ${failures}` : 'VERIFIER_V633_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
