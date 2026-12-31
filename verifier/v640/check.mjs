// v640: 缩短 Tempo 前瞻并计入设备报告延迟，不读取 Available 或做动态校准
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(sidecar.includes('ChannelAttribute.TempoSequenceMilliseconds, 10'), 'Tempo 前瞻为实测最优的 10ms');
ok(sidecar.includes('TempoLatencySourceSeconds = 0.0195') && sidecar.includes('return seconds + TempoLatencySourceSeconds;')
  && !sidecar.includes('deviceInfo.Latency') && !sidecar.includes('deviceLatencySeconds'),
  'v725: Tempo 流前瞻按源时间常数补偿 (19.5ms 谱面时间); 不再按倍率加设备延迟 (该写法在 25% 留下约 12ms 谱面提前)');
ok(!sidecar.includes('DataFlags.Available') && !sidecar.includes('PendingBufferMs') && !sidecar.includes('RenderSlowed'), '没有 Available、周期校准或预渲染等待');
execSync('node verifier/v639/check.mjs', { cwd: root, stdio: 'inherit', env: { ...process.env, TIMELINE_VISUAL_OFFSET_MS: '0' } });
console.log(failures ? `VERIFIER_V640_FAILED: ${failures}` : 'VERIFIER_V640_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
