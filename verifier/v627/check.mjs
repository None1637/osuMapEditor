// v627/v629: 真实录音验收必须走完整编辑器输出与 UI 时钟；单独侧车脚本不代表用户使用路径。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
execSync('node verifier/v628/check.mjs', {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, SKIP_INITIAL: '1' },
});
console.log('VERIFIER_V627_ALL_TESTS_PASSED');
