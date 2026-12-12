// v651: playfieldView 统一视图变换和坐标管线。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v651/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const view = read('src/osu/playfieldView.ts');
const canvas = read('src/components/EditorCanvas.tsx');
ok(view.includes('export function viewTransform') && view.includes('export function playfieldTransform') && view.includes('export function clientToOsu'), '视图模块拥有适配与命中变换');
ok(view.includes('export function osuToClientPoint') && view.includes('export function osuToCanvasPoint') && view.includes('export function devicePxPerOsu'), 'CDP 与设备像素换算同源');
ok(canvas.includes("export { viewTransform } from '@/osu/playfieldView'"), '测试游玩公开 viewTransform 入口保持');
ok(canvas.includes('clientToOsu(e, zoomRect(c))') && canvas.includes('osuToClientPoint({ x, y }, zoomRect(c))') && canvas.includes('osuToCanvasPoint({ x, y }, c, zoomRect(c))'), 'EditorCanvas 命中与两个 CDP 坐标入口统一');
ok(!canvas.includes('function playfieldTransform') && !canvas.includes('const PW = 512, PH = 384'), '旧本地视图实现已移除');

const rawText = {
  name: 'raw-text',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw-text' }));
    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
  },
};
try {
  await build({ entryPoints: [path.join(root, 'verifier/v651/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V651_FAILED' : 'VERIFIER_V651_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
