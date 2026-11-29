// v632: 清理 TrackBass 混音路线和失效诊断字段的遗留
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const project = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/BassAudioSidecar.csproj'), 'utf8');
const v623 = fs.readFileSync(path.join(root, 'verifier/v623/check.mjs'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
for (const file of ['bassmix.dll', 'nunit.framework.dll', 'osu.Framework.dll', 'ppy.ManagedBass.Mix.dll']) {
  ok(!fs.existsSync(path.join(root, 'native/BassAudioSidecar/lib', file)), `已移除废弃依赖 ${file}`);
}
ok(!project.includes('osu.Framework') && !project.includes('ManagedBass.Mix') && !project.includes('bassmix.dll'), '项目文件不再引用混音路线依赖');
ok(!v623.includes('bassBufferMs') && !v623.includes('bassCalibrated') && !v623.includes('bassRequestId'), '回归测试不再读取已删除的诊断字段');
console.log(failures ? `VERIFIER_V632_FAILED: ${failures}` : 'VERIFIER_V632_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
