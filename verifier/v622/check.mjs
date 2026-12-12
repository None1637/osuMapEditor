// v622: 去除播放中每秒缓冲重校准, 保留起播补偿, 消除时间轴周期停顿/跳变
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
const store = fs.readFileSync(path.join(root, 'src/osu/store.ts'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'src/osu/clock/BassPlaybackDriver.ts'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(!sidecar.includes('positionTimer') && store.includes('startPositionPolling'), 'v625 侧车无位置定时器, 渲染端按需查询');
ok(!sidecar.includes('PendingBufferMs') && !sidecar.includes('DataFlags.Available'), 'v624 起播/暖机/周期校准全部禁止');
ok(store.includes('p.seconds * 1000 + (performance.now() - p.atMs) * rate') && !store.includes('bassBufferMs'), '时间轴直接使用 BASS 原始位置, 无缓冲状态');
execSync('node verifier/v620/check.mjs', { cwd: root, stdio: 'inherit' });
console.log(failures ? `VERIFIER_V622_FAILED: ${failures}` : 'VERIFIER_V622_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
