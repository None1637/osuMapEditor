// v660: 测试游玩跳过按钮点击后立即隐藏，不受 seek 音频重建竞态影响。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = fs.readFileSync(path.join(root, 'src/components/TestPlayOverlay.tsx'), 'utf8');
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}

assert(/onClick=\{\(\) => \{[\s\S]*?skipRef\.current = false;[\s\S]*?setShowSkip\(false\);[\s\S]*?store\.seek\(skipTarget\(firstTimeRef\.current\)\)/.test(src),
  'onClick 先同步隐藏按钮，再执行原 seek');
assert(/skipDismissedRef\.current = true/.test(src) && /!skipDismissedRef\.current && canSkip/.test(src), '跳过在本次测试游玩会话内保持 dismissed');

console.log(failures ? `VERIFIER_V660_FAILED (${failures})` : 'VERIFIER_V660_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
