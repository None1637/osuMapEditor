// v650: TempoRateNodes 生命周期与 store 节点访问兼容。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v650/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const nodes = read('src/osu/clock/TempoRateNodes.ts');
const store = read('src/osu/store.ts');
ok(nodes.includes('export class TempoRateNodes') && nodes.includes('ensureTempoNode') && nodes.includes('ensureRateNode'), 'tempo/rate 创建入口独立');
ok(nodes.includes('destroyTempoNode') && nodes.includes('destroyRateNode') && nodes.includes('this.tempoGen++') && nodes.includes('this.rateGen++'), '销毁与加载代际独立');
ok(nodes.includes('!this.isCurrent(buf)') && nodes.includes('node.disconnect()'), '换歌/销毁后的在途节点被丢弃');
ok(store.includes('private tempoRateNodes = new TempoRateNodes') && store.includes('this.tempoRateNodes.ensureTempoNode(this.actx, this.audioBuffer)') && store.includes('this.tempoRateNodes.ensureRateNode(this.actx, this.audioBuffer)'), 'store 两个创建入口纯委派');
ok(store.includes('this.tempoRateNodes.destroyTempoNode()') && store.includes('this.tempoRateNodes.destroyRateNode()'), 'store 两个销毁入口纯委派');
ok(store.includes('get tempoActive()') && store.includes('get rateActive()') && store.includes('get tempoAnalyser()'), 'CDP 引擎状态兼容保留');
ok(store.includes('this.tempoNode.schedule(') && store.includes('this.rateNode.schedule('), '播放 schedule 仍在原 store 路径执行');

const doubles = {
  name: 'v650-doubles',
  setup(build) {
    build.onResolve({ filter: /^\.\/tempoWorklet$/ }, () => ({ path: 'tempoWorklet', namespace: 'v650-double' }));
    build.onResolve({ filter: /^\.\/rateWorklet$/ }, () => ({ path: 'rateWorklet', namespace: 'v650-double' }));
    build.onLoad({ filter: /^tempoWorklet$/, namespace: 'v650-double' }, () => ({ contents: 'export const createTempoNode = async actx => globalThis.__v650TempoCreate(actx);', loader: 'js' }));
    build.onLoad({ filter: /^rateWorklet$/, namespace: 'v650-double' }, () => ({ contents: 'export const createRateNode = async actx => globalThis.__v650RateCreate(actx);', loader: 'js' }));
  },
};
try {
  await build({ entryPoints: [path.join(root, 'verifier/v650/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [doubles] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V650_FAILED' : 'VERIFIER_V650_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
