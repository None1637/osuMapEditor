// v626/v629: 三档原生慢放协议回归；输出路径以 v628 真实声卡录音为准
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(sidecar.includes('Bass.ChannelPlay(stream, false)') && sidecar.includes('BassFx.TempoCreate'), 'Tempo 流直接启动真实设备输出');
ok(!sidecar.includes('globalMixerHandle') && !sidecar.includes('BassAudioMixer'), '不再使用增加输出缓冲的全局混音器');
ok(!sidecar.includes('PendingBufferMs') && !sidecar.includes('DataFlags.Available'), '没有动态或固定延迟补偿');
for (const rate of ['0.25', '0.5', '0.75']) {
  execSync('node verifier/v599/native-smoke.mjs', {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, BASS_TEST_RATE: rate, BASS_EXE: path.join(root, 'native/BassAudioSidecar/publish/BassAudioSidecar.exe') },
  });
  console.log(`  ok: ${rate}x BASS 原生播放/位置/停止`);
}
console.log(failures ? `VERIFIER_V626_FAILED: ${failures}` : 'VERIFIER_V626_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
