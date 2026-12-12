// v658: 诊断全局键与 900 样本上限行为保持。
import { diagnostics, recordDiagnosticSample } from '../../src/osu/diagnostics';

const host = Object.assign(globalThis, { window: {} });
let failures = 0;
function assert(cond: boolean, msg: string) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}

const w = host.window as typeof window;
assert(diagnostics() === w, 'diagnostics 返回同一个 window 对象');
diagnostics().__dragPath = 'translate';
assert((w as unknown as { __dragPath: string }).__dragPath === 'translate', '旧全局键可直接读取');
for (let i = 0; i < 905; i++) recordDiagnosticSample('__perfRender', i);
const samples = (w as unknown as { __perfRender: number[] }).__perfRender;
assert(samples.length === 900, '性能样本保留 900 条');
assert(samples[0] === 5 && samples.at(-1) === 904, '超出时丢弃最旧样本，顺序不变');
recordDiagnosticSample('__perfMove', 12.5);
assert((w as unknown as { __perfMove: number[] }).__perfMove.length === 1, '未预设数组时按需创建');

if (failures) process.exit(1);
console.log('V658_TESTS_PASSED');
