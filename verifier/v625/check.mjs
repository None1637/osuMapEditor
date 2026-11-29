// v625/v629: 原生侧车按需位置查询；真实录音证明额外混音器会引入偏差，恢复 Tempo 流直连输出
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
const store = fs.readFileSync(path.join(root, 'src/osu/store.ts'), 'utf8');
const bridge = fs.readFileSync(path.join(root, 'src/osu/electronBridge.ts'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(sidecar.includes('BassFx.TempoCreate') && !sidecar.includes('BassAudioMixer'), 'Tempo 流直连输出，无额外混音器缓冲 (v629)');
ok(sidecar.includes('PositionSeconds()') && !sidecar.includes('positionTimer'), '位置与声音来自同一 BASS 流且侧车无定时器');
ok(!sidecar.includes('DataFlags.Available') && !store.includes('bassBufferMs'), '无任何缓冲校准或固定补偿');
ok(store.includes('startBassPositionPolling') && bridge.includes('bassPosition()'), '渲染端按需查询位置');
ok(store.includes('api.bassResume()') && sidecar.includes('Bass.ChannelPause') && sidecar.includes('Bass.ChannelPlay(stream, false)'), '保留原生暂停恢复');
execSync('node verifier/v623/check.mjs', { cwd: root, stdio: 'inherit' });
console.log(failures ? `VERIFIER_V625_FAILED: ${failures}` : 'VERIFIER_V625_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
