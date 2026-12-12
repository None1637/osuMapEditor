// v659: 小窗口 Zoom 数字框防裁切 + 时间轴缩放图标按钮审计白名单。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}

assert(/grow \? 'flex-1 min-w-16'/.test(read('src/App.tsx')), 'grow 数值输入框最小宽 64px');
assert(read('verifier/ui-audit/check.mjs').includes('data-ui-id=timeline.top.zoom-'), '缩放图标按钮白名单覆盖');

console.log(failures ? `VERIFIER_V659_FAILED (${failures})` : 'VERIFIER_V659_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
