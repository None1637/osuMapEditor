// v630: 慢放中途定位先作用于原始解码流，并以真实录音防止 Tempo 位置与输出错位
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const seek = sidecar.indexOf('Bass.ChannelSetPosition(decode');
const tempo = sidecar.indexOf('BassFx.TempoCreate');
ok(seek >= 0 && tempo > seek, '先定位原始解码流，再创建 Tempo 流');
ok(!sidecar.includes('DataFlags.Available') && !sidecar.includes('PendingBufferMs'), '没有输出缓冲校准或固定补偿');
execSync('node verifier/v628/check.mjs', {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, AUDIO_FILENAME: 'alignment-source.mp3', START_MS: '250', SKIP_INITIAL: '1' },
});
console.log(failures ? `VERIFIER_V630_FAILED: ${failures}` : 'VERIFIER_V630_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
