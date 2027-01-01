// v730 纯函数: 识别 Alt 拖滑条尾 SV 扩程的既有 1ms 红线窗口 (再次拖动不累积)
import { svBoostWindowAt } from '../../src/osu/timingSv';
import type { TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const tp = (time: number, beatLength: number, uninherited: boolean, effects = 0): TimingPoint =>
  ({ time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited, effects });

console.log('== svBoostWindowAt: 既有 1ms 扩程窗口识别 (v730)');
{
  const boost = tp(999, 250, true, 8); // T0-1 变速红线 (BPM×2)
  const restore = tp(1000, 500, true, 8); // T0 还原红线 (原 BPM)
  const bg = tp(999, -50, false, 0);
  const hg = tp(1000, -100, false, 0);
  const pts = [boost, restore, bg, hg];
  const w = svBoostWindowAt(pts, 999);
  assert(!!w && w.boostRed === boost && w.restoreRed === restore, '识别 999 变速红线 + 1000 还原红线');
  assert(w?.boostGreen === bg && w?.headGreen === hg, '同时取出 999 变速绿线与 1000 原头绿线');
  assert(svBoostWindowAt(pts, 1000) === null, '从还原红线时刻 1000 不误判为扩程窗口');
  assert(svBoostWindowAt(pts.map(p => ({ ...p, effects: 0 })), 999) === null, '无 effects|8 标记不识别');
  assert(svBoostWindowAt([tp(999, 500, true, 8), tp(1000, 500, true, 8)], 999) === null, '两条红线 BPM 相同不识别 (未扩程)');
  assert(svBoostWindowAt([boost, restore, bg], 999)?.headGreen === null, '没有 T0 头绿线时 headGreen 为 null');
}

if (failures) { console.error(`\nTESTS_V730_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nTESTS_V730_ALL_PASSED');
