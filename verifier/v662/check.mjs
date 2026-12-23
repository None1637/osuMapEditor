// v662: B4 转贝塞尔保留原红锚点，不再合并平滑接点。
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v662/_bundle.mjs');
buildSync({
  entryPoints: [path.join(root, 'verifier/v662/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out,
  alias: { '@': path.join(root, 'src') },
});
await import('file://' + out);
fs.unlinkSync(out);

let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}
const conv = fs.readFileSync(path.join(root, 'src/osu/convert/convertB4.ts'), 'utf8');
assert(conv.includes('b4ConvertSettings.fitTolerance, false, true'), '转换关闭 mergeJoints，保留原红锚点；段内高阶拟合不受影响');
assert(conv.includes('// v662: 不合并原 B 样条的红锚点接点'), '代码注明原分段保留语义');

console.log(failures ? `VERIFIER_V662_FAILED: ${failures}` : 'VERIFIER_V662_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
