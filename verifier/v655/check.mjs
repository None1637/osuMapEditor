// v655: 物件弱引用缓存与数字 ID 失效兼容。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v655/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const pathSrc = read('src/osu/sliderPath.ts');
const renderer = read('src/osu/renderer.ts');
const ids = read('src/osu/objectCache.ts');
ok(pathSrc.includes('new WeakMap<HitObject, SliderPath>()') && pathSrc.includes('pathCache.get(o)') && pathSrc.includes('pathCache.set(o, p)'), '路径按 HitObject 弱引用缓存');
ok(pathSrc.includes('cacheObject(id)') && pathSrc.includes('forgetCacheObject(id)'), '数字 ID 失效入口保留');
ok(renderer.includes('new WeakMap<HitObject, { sprite: SliderBodySprite; key: string }>()'), '滑条身与描边贴图按物件弱引用缓存');
ok(renderer.includes('bodyCache = new WeakMap()') && renderer.includes('outlineCache = new WeakMap()'), '全量失效通过替换 WeakMap 立即释放旧缓存');
ok(ids.includes('new Map<number, WeakRef<HitObject>>()'), '数字 ID 只保存 WeakRef，不强持有谱面对象');

try {
  await build({ entryPoints: [path.join(root, 'verifier/v655/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V655_FAILED' : 'VERIFIER_V655_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
