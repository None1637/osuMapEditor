// v645: 解除 parser ↔ sliderPath 循环 — 纯几何与模型下移，公开 API 保持兼容。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v645/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};

const parser = read('src/osu/parser.ts');
const sliderPath = read('src/osu/sliderPath.ts');
const geometry = read('src/osu/sliderGeometry.ts');
const model = read('src/osu/model.ts');
ok(parser.includes("from './sliderGeometry'") && !parser.includes("from './sliderPath'"), 'parser 只依赖纯几何，不再依赖编辑模块');
ok(!geometry.includes("from './parser'") && !geometry.includes('editorPrefs'), '纯几何不依赖 parser 或编辑器偏好');
ok(sliderPath.includes("from './sliderGeometry'") && sliderPath.includes("export { SliderPath, bsplineRawPath, flattenBezier, parseBSplineType, sliderGeometryLength }"), 'sliderPath 保留全部几何公开 API re-export');
ok(parser.includes("export type { Beatmap, HitObject, ObjectType, SliderPoint, TimingPoint, Vec2 } from './model'"), 'parser 保留既有类型公开导出');
for (const name of ['Vec2', 'TimingPoint', 'HitObject', 'Beatmap']) ok(model.includes(`export interface ${name}`), `model 拥有 ${name} 数据契约`);

try {
  await build({ entryPoints: [path.join(root, 'verifier/v645/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally {
  if (fs.existsSync(out)) fs.unlinkSync(out);
}
console.log(failures ? 'VERIFIER_V645_FAILED' : 'VERIFIER_V645_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
