// v624: 用户禁止校准 — 删除起播/暖机/周期缓冲校准, 保留原生暂停恢复与 BASS 原始时钟
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
const store = fs.readFileSync(path.join(root, 'src/osu/store.ts'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'src/osu/clock/BassPlaybackDriver.ts'), 'utf8');
const bridge = fs.readFileSync(path.join(root, 'src/osu/electronBridge.ts'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(!sidecar.includes('DataFlags.Available') && !sidecar.includes('PendingBufferMs') && !sidecar.includes('bufferCalibrationAtMs'), '侧车不存在任何缓冲校准');
ok(!store.includes('bassBufferMs') && !store.includes('bassCalibrated') && !bridge.includes('bufferMs'), '渲染端和桥接不存在缓冲状态');
ok(store.includes('this.clock!.onStartedAtCtxTime(this.actx!.currentTime, seconds * 1000)'), 'hitsound 使用 BASS 流位置');
ok(store.includes('p.seconds * 1000 + (performance.now() - p.atMs) * rate'), '时间轴使用 BASS 原始位置');
ok(store.includes('o.api.bassResume()') && store.includes('this.stopSource(true)'), '保留 v623 原生暂停恢复');
execSync('node verifier/v623/check.mjs', { cwd: root, stdio: 'inherit' });
console.log(failures ? `VERIFIER_V624_FAILED: ${failures}` : 'VERIFIER_V624_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
