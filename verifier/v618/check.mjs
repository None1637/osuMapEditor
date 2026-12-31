// v618: 保留 v600 轻量慢放, 仅按 play-ack 的实际 BASS 位置重锚一次
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const sidecar = read('native/BassAudioSidecar/Program.cs');
const store = read('src/osu/store.ts');
const bridge = read('src/osu/electronBridge.ts');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(sidecar.includes('PositionSeconds()') && sidecar.includes('ok = true, rate, seconds = PositionSeconds()'), 'play-ack 返回 BASS 流起播位置');
ok(!sidecar.includes('DataFlags.Available'), '播放中不读取 Available，不做缓冲补偿');
ok(store.includes('this.clock!.onStartedAtCtxTime(this.actx!.currentTime, seconds * 1000 + this.appliedPlaybackOffsetMs())'),
  'ack 时按 BASS 原始位置 + lazer 偏移层重锚 AudioClock (v624/v649/v726)');
ok(store.includes('this.scheduler?.resync()') && store.includes('this.resyncLoops()'), '重锚后重排 hitsound 与滑条循环');
ok(store.includes('bassSync') && store.includes('nativeBassPosition'), 'v619 BASS 唯一时间源状态');
ok(bridge.includes('seconds?: number') && bridge.includes('bassPosition()'), '桥接 seconds 与按需位置查询 (v625)');
console.log(failures ? `VERIFIER_V618_FAILED: ${failures}` : 'VERIFIER_V618_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
