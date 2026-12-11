// v643: 播放/暂停不触发全谱星数与派生缓存重算
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v643/_bundle.mjs');
const store = fs.readFileSync(path.join(root, 'src/osu/store.ts'), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const rawText = {
  name: 'raw-text',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw-text' }));
    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
  },
};

ok((store.match(/\/\/ v643:/g) ?? []).length === 3, '普通播放、HTML 播放和暂停都标注 v643 轻量通知');
ok(store.includes('复杂谱面恢复播放时形成主线程长任务'), '保留传输状态触发星数重算的瓶颈说明');

try {
  await build({ entryPoints: [path.join(root, 'verifier/v643/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally {
  if (fs.existsSync(out)) fs.unlinkSync(out);
}
console.log(failures ? 'VERIFIER_V643_FAILED' : 'VERIFIER_V643_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
