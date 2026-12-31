// v727 纯函数测试: 无红线暂停滚轮 / 放置时间 stableMs / 合成排令牌编辑 / 尾端转红锚点保形
import { seekByBeats } from '../../src/osu/seekSnapping';
import { stableMs } from '../../src/osu/stableTime';
import { pendingSliderTimeline, sliderGeometryLength } from '../../src/osu/sliderPath';
import { sliderPointsWithRedTail } from '../../src/osu/store';
import {
  buildMergedSlider, buildMergedSliderFromResult, insertTokensAt, tokenizeSlider, toggleMergeTokenAnchor,
} from '../../src/osu/convert/mergeOrder';
import type { HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
}
const near = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;
const red = (time: number, beatLength: number): TimingPoint =>
  ({ time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 });
const lineSlider = (id: number, x: number, y: number, time: number): HitObject => ({
  id, type: 'slider', x, y, time, hitSound: 0, newCombo: false, comboSkip: 0, curveType: 'L',
  curvePoints: [{ x: x + 100, y }, { x: x + 200, y }], slides: 1, length: 200,
});

console.log('== seekByBeats: 无红线暂停滚轮 (v727)');
{
  assert(seekByBeats([], 4, 1000, 1) === 1125, '无红线向前: 500/4=125ms -> 1125');
  assert(seekByBeats([], 4, 1000, -1) === 875, '无红线向后: -> 875');
  assert(seekByBeats([], 1, 100, -1) === 0, '无红线向后钳到 0');
  assert(seekByBeats([], 1, 1000, 1, 4) === 3000, '无红线 Shift 4 倍: 500*4=2000 -> 3000');
  assert(seekByBeats([], 0, 1000, 1) === 1000, 'divisor<=0 不动作');
  assert(seekByBeats([], 4, 1000, 1, 0) === 1000, 'amount<=0 不动作');
}

console.log('== 放置时间: 与左下角 stable 显示统一 floor (v727)');
{
  assert(stableMs(1733.69) === 1733 && Math.round(1733.69) === 1734, 'stableMs 向下取整 vs Math.round 向上 (733/734 根因)');
  const tp = red(1733.69, 500);
  assert(stableMs(1733.69 + 500) === 2233, '整毫秒 + 小数部分同样 floor');
  const tl = pendingSliderTimeline([tp], 1.4, [{ x: 0, y: 0 }], { x: 100, y: 0 }, 1733.69, 4, false, 1);
  assert(tl.time === 1733, `滑条时间轴预览 time = stableMs(snapPlacementTime) = 1733 (实际 ${tl.time})`);
  const tl2 = pendingSliderTimeline([tp], 1.4, [{ x: 0, y: 0 }], { x: 100, y: 0 }, 1800, 4, false, 1);
  assert(tl2.time === 1858, `吸附到下一格 1858.69 后 floor = 1858 (实际 ${tl2.time})`);
}

console.log('== 合成排令牌: 编号/白红切换/插入/部分来源合并 (v727)');
{
  const a = lineSlider(1, 100, 150, 1000);
  const b = lineSlider(2, 100, 250, 2000);
  const ta = tokenizeSlider(a, 0);
  const tb = tokenizeSlider(b, 1);
  assert(ta.length === 3 && ta[0].sourceCount === 1 && ta[1].sourceCount === 2 && ta[1].count === 2,
    'tokenizeSlider: L 滑条 3 个令牌, 中间接缝 sourceCount=2 (红锚点)');
  assert(ta.every((tk, i) => tk.id === `1:${i}`), '令牌 id 保持稳定 (用于 DOM 与历史)');
  const white = toggleMergeTokenAnchor(ta[1]);
  assert(white.count === 1 && white.sourceCount === 2 && ta[1].count === 2, '中键: 红锚点(count=2) -> 白锚点(count=1), 改源计数不变, 不改入参');
  const redAgain = toggleMergeTokenAnchor(white);
  assert(redAgain.count === 2 && redAgain.sourceCount === 2, '中键再次: 白 -> 红 (count=2)');
  const inserted = insertTokensAt(ta, tb.slice(0, 1), 1);
  assert(inserted.length === 4 && inserted[1].id === tb[0].id && ta.length === 3, 'insertTokensAt: 在指定下标插入, 返回新数组');
  const clamped = insertTokensAt(ta, tb.slice(0, 1), 99);
  assert(clamped.length === 4 && clamped[3].id === tb[0].id, 'insertTokensAt: 超界下标钳到末尾');
  const subset = tb.slice();
  assert(buildMergedSlider(null, [a, b], subset) === null, '旧 buildMergedSlider 仍要求每个源滑条都有令牌参与 (空排不静默丢源)');
  const relaxed = buildMergedSliderFromResult([a, b], subset);
  assert(!!relaxed && relaxed.curveType === 'B' && relaxed.x === 100 && relaxed.y === 250, '合成排构建允许部分来源 (删点后未贡献的源一起替换)');
  assert(relaxed?.time === 1000, '合成排合并仍取最早源滑条的时间 (time=1000)');
  assert(near(relaxed?.length ?? -1, 200), `合成排合并长度按最终令牌几何计算 (${relaxed?.length})`);
  const withSmall = buildMergedSliderFromResult([a, b], [tb[0]]);
  assert(withSmall === null, '单个白锚点令牌点数不足 -> null (应用禁用)');
}

console.log('== 尾端转红锚点保持形状 (v727)');
{
  const L = lineSlider(1, 100, 150, 1000);
  const pts = sliderPointsWithRedTail(L);
  assert(!!pts && pts.length === 6, `L 滑条 3 点 -> B 控制点 6 点 (实际 ${pts?.length})`);
  assert(!!pts && pts[3].x === 300 && pts[3].y === 150 && pts[4].x === 300 && pts[4].y === 150 && pts[5].x === 300 && pts[5].y === 150,
    '尾端追加两份重复点 (前一份开启红锚点分段, 后一份构成退化尾段; 3 段接缝也保留重复点)');
  assert(!!pts && near(sliderGeometryLength('B', pts), 200), `转换后几何长度保持 200 (实际 ${pts ? sliderGeometryLength('B', pts).toFixed(3) : '?'})`);
  const alreadyRed: HitObject = {
    id: 2, type: 'slider', x: 0, y: 0, time: 1000, hitSound: 0, newCombo: false, comboSkip: 0,
    curveType: 'B', curvePoints: [{ x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }], slides: 1, length: 100,
  };
  assert(sliderPointsWithRedTail(alreadyRed) === null, '已经是红尾 -> null (不重复追加)');
  const B: HitObject = {
    id: 3, type: 'slider', x: 0, y: 0, time: 1000, hitSound: 0, newCombo: false, comboSkip: 0,
    curveType: 'B', curvePoints: [{ x: 30, y: 100 }, { x: 70, y: 100 }, { x: 100, y: 0 }], slides: 1, length: 0,
  };
  const before = sliderGeometryLength('B', [{ x: 0, y: 0 }, ...(B.curvePoints ?? [])]);
  const bpts = sliderPointsWithRedTail(B);
  assert(!!bpts && bpts.length === 6 && bpts[3].x === 100 && bpts[4].x === 100 && bpts[4].y === 0 && bpts[5].x === 100 && bpts[5].y === 0,
    'B 控制点原样保留, 末尾追加两份重复点');
  assert(!!bpts && near(sliderGeometryLength('B', bpts), before), `B 转换前后几何长度一致 (${before.toFixed(3)} vs ${bpts ? sliderGeometryLength('B', bpts).toFixed(3) : '?'})`);
}

if (failures) { console.error(`\nTESTS_V727_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nTESTS_V727_ALL_PASSED');
