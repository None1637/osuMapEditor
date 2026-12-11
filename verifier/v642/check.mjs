// v642: 滚轮 seek 不重建谱面派生缓存、不重复计算全谱脏标记
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v642/_bundle.mjs');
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

ok((store.match(/this\.emitPlayback\(\); \/\/ v642/g) ?? []).length === 1 && store.includes('// v642: seek 只改播放位置'), '暂停与播放 seek 都使用轻量通知');
ok(store.includes('emit() { this.version++; this.dataVersion++; this.refreshDirty();'), '真实谱面编辑的完整通知路径保持不变');

try {
  await build({ entryPoints: [path.join(root, 'verifier/v642/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally {
  if (fs.existsSync(out)) fs.unlinkSync(out);
}
console.log(failures ? 'VERIFIER_V642_FAILED' : 'VERIFIER_V642_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
