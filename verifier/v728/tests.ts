// v728 纯函数: 滚轮跨红线不再截停 / 逻辑锚点编号 (红锚点重复对算一个)
import { seekByBeats } from '../../src/osu/seekSnapping';
import { anchorGroupAt, logicalAnchorAt, logicalAnchorGroups } from '../../src/osu/anchorIndex';
import type { TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const red = (time: number, beatLength: number): TimingPoint =>
  ({ time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 });

console.log('== seekByBeats: 滚轮默认不截停在下一红线 (v728)');
{
  const pts = [red(0, 480), red(320, 480)];
  assert(seekByBeats(pts, 4, 291, 1) === 320, '默认 (方向键) 仍被下一条红线 320 截停');
  assert(seekByBeats(pts, 4, 291, 1, 1, false) === 360, '滚轮模式 (clampNextRed=false): 291 继续到旧网格 360, 不在 320 停');
  assert(seekByBeats(pts, 4, 291, 1, 2, false) === 480, '滚轮多步继续按 120ms 步进 -> 480');
  assert(seekByBeats(pts, 4, 291, 1, 1, true) === 320, '显式 clamp=true 保持旧行为');
}

console.log('== 逻辑锚点编号: 红锚点重复对算一个, 从 1 开始 (v728)');
{
  const pts = [
    { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 0 },
  ];
  const groups = logicalAnchorGroups(pts);
  assert(groups.length === 4 && groups[0].join(',') === '0' && groups[1].join(',') === '1,2' && groups[2].join(',') === '3' && groups[3].join(',') === '4,5',
    `分组 = 0 | 1,2 | 3 | 4,5 (实际 ${groups.map(g => g.join(',')).join(' | ')})`);
  const a = logicalAnchorAt(pts, 2);
  assert(a?.index === 2 && a?.total === 4, `原始下标 2 (红对第二点) -> #2/4 (${JSON.stringify(a)})`);
  assert(logicalAnchorAt(pts, 5)?.index === 4, '尾部红对 -> #4/4');
  assert(JSON.stringify(anchorGroupAt(pts, 2)) === '[1,2]', '逻辑 #2 -> 原始下标 1,2');
  assert(logicalAnchorAt(pts, -1) === null && anchorGroupAt(pts, 5) === null, '越界返回 null');
  const single = [{ x: 10, y: 20 }];
  const s = logicalAnchorAt(single, 0);
  assert(s?.index === 1 && s?.total === 1, '单个头点 -> #1/1');
}

if (failures) { console.error(`\nTESTS_V728_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nTESTS_V728_ALL_PASSED');
