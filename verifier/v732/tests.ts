// v732 纯函数: 尾端红锚点判断与 Inspector 按钮显示条件
import { sliderTailIsRed, sliderTailCanBeRed } from '../../src/osu/sliderPath';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
type S = { x: number; y: number; curvePoints: { x: number; y: number }[] };
const slider = (curveType: string, curvePoints: { x: number; y: number }[], x = 100, y = 100): S => ({ x, y, curvePoints });

console.log('== sliderTailIsRed / sliderTailCanBeRed (v732)');
{
  const l = slider('L', [{ x: 160, y: 100 }, { x: 220, y: 100 }]);
  assert(sliderTailIsRed(l as never) === false && sliderTailCanBeRed(l as never) === true, '普通直线滑条: 尾端非红锚点, 按钮可显示');

  const b = slider('B', [{ x: 150, y: 80 }, { x: 190, y: 130 }, { x: 220, y: 100 }]);
  assert(sliderTailIsRed(b as never) === false && sliderTailCanBeRed(b as never) === true, '普通贝塞尔滑条: 按钮可显示');

  const redL = slider('L', [{ x: 160, y: 100 }, { x: 220, y: 100 }, { x: 220, y: 100 }]);
  assert(sliderTailIsRed(redL as never) === true && sliderTailCanBeRed(redL as never) === false, '尾端重复对: 已是红锚点, 按钮不显示');

  const redB = slider('B', [{ x: 150, y: 80 }, { x: 220, y: 100 }, { x: 220, y: 100 }]);
  assert(sliderTailIsRed(redB as never) === true && sliderTailCanBeRed(redB as never) === false, '贝塞尔尾端重复对: 已是红锚点, 按钮不显示');

  const headDup = slider('L', [{ x: 100, y: 100 }]);
  assert(sliderTailIsRed(headDup as never) === true && sliderTailCanBeRed(headDup as never) === false, '头 + 同坐标唯一控制点: 最后两点相同, 已是红尾');

  const none = slider('L', []);
  assert(sliderTailIsRed(none as never) === false && sliderTailCanBeRed(none as never) === false, '没有任何控制点: 不显示按钮');

  const headEqualsTail = slider('B', [{ x: 200, y: 100 }, { x: 100, y: 100 }]);
  assert(sliderTailIsRed(headEqualsTail as never) === false && sliderTailCanBeRed(headEqualsTail as never) === true,
    '尾点回到头部坐标但前一点不同: 最后两点不同, 仍可转红锚点');

  const b4 = slider('B4', [{ x: 160, y: 110 }, { x: 220, y: 130 }, { x: 220, y: 130 }]);
  assert(sliderTailIsRed(b4 as never) === true && sliderTailCanBeRed(b4 as never) === false, 'B 样条尾端红点同样隐藏按钮');
}

if (failures) { console.error(`\nTESTS_V732_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nTESTS_V732_ALL_PASSED');
