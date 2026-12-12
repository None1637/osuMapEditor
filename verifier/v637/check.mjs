// v637: 慢放时间轴跟随最新 BASS 样本，不让单次向前量化抖动形成永久音画偏差
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const store = fs.readFileSync(path.join(root, 'src/osu/store.ts'), 'utf8');
const driver = fs.readFileSync(path.join(root, 'src/osu/clock/BassPlaybackDriver.ts'), 'utf8'); // v649
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

ok(!store.includes('bassVisualMs'), '删除只增不减的慢放视觉高水位');
ok(driver.includes('p.seconds * 1000 + (performance.now() - p.atMs) * rate'), '每帧从最新原生位置和实际经过时间计算谱面时间 (v649)');
ok(!store.includes('raw > this.bassVisualMs'), '向前异常样本不会永久钳住后续正确样本');

// 大偏移 MP3 + 精确瞬态 + 完整编辑器 UI + 真实声卡回环；避免歌曲重复节拍造成相关匹配误报。
execSync('node verifier/v628/check.mjs', {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    AUDIO_FILENAME: 'alignment-source.mp3',
    START_MS: '10000',
    SKIP_INITIAL: '1',
    IMPULSE_TIMES: '10.5,11.5,12.5,14',
    RECORD_SECONDS: '18',
  },
});

console.log(failures ? `VERIFIER_V637_FAILED: ${failures}` : 'VERIFIER_V637_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
