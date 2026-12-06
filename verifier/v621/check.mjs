// v621: 锁定间距下多选 Ctrl+G, 选区内部逐件按前件尾端校正
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const spacing = fs.readFileSync(path.join(root, 'src/osu/spacing.ts'), 'utf8');
const store = fs.readFileSync(path.join(root, 'src/osu/store.ts'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(spacing.includes('export function lockDistanceAfterTransform') && spacing.includes('for (const o of objs)'), '共享整体平移校正覆盖全部选中物件');
ok(!spacing.includes('lockDistancesAfterReverse'), 'v635 移除逐件重算内部间距的旧实现');
ok(store.includes('if (this.distanceLock) for (const s of lockDistanceAfterTransform(bm, objs)'), 'reverseSelected 整体校正首件并保留内部图案 (v635)');
const out = path.join(root, 'verifier/v621/_bundle.mjs');
await build({ entryPoints: [path.join(root, 'verifier/v621/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
try { console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim()); } finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? `VERIFIER_V621_FAILED: ${failures}` : 'VERIFIER_V621_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
