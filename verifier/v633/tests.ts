import { flipObjects } from '../../src/osu/transform';
import { lockDistanceAfterTransform } from '../../src/osu/spacing';
import { store } from '../../src/osu/store';
import type { Beatmap, HitObject } from '../../src/osu/parser';

let failures = 0;
const ok = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const circle = (id: number, x: number, y: number, time: number): HitObject => ({ id, type: 'circle', x, y, time, hitSound: 0 });
const slider = (id: number, x: number, y: number, time: number, points: { x: number; y: number }[]): HitObject => ({
  id, type: 'slider', x, y, time, curveType: 'L', curvePoints: points, slides: 1, length: 100, hitSound: 0,
});
const makeBm = (selected: HitObject[]): Beatmap => ({
  timingPoints: [{ time: 0, beatLength: 500, uninherited: true, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, effects: 0 }],
  difficulty: { sliderMultiplier: 1 }, editor: { distanceSpacing: 1, beatDivisor: 4 },
  hitObjects: [circle(1, 100, 100, 0), ...selected],
} as unknown as Beatmap);
function useBm(bm: Beatmap, ids: number[]) {
  store.beatmap = bm;
  store.selected = new Set(ids);
  store.distanceLock = true;
  store.lockNotes = false;
}

// Ctrl+H 回归：锁定校正只能整体平移，不能改变任何滑条的局部形状或已锁定的内部间距。
{
  const a = slider(2, 200, 100, 500, [{ x: 250, y: 100 }]);
  const b = slider(3, 350, 100, 1500, [{ x: 400, y: 100 }]);
  const bm = makeBm([a, b]);
  const before = [a, b].map(o => o.curvePoints!.map(p => ({ x: p.x - o.x, y: p.y - o.y })));
  flipObjects([a, b], { x: 256, y: 192 }, 'h');
  lockDistanceAfterTransform(bm, [a, b]);
  for (const [i, o] of [a, b].entries()) {
    const after = o.curvePoints!.map(p => ({ x: p.x - o.x, y: p.y - o.y }));
    ok(after.every((p, j) => p.x === -before[i][j].x && p.y === before[i][j].y), `Ctrl+H 第 ${i + 1} 条滑条局部形状不变`);
  }
  const tail = a.curvePoints![a.curvePoints!.length - 1];
  const internalDistance = Math.hypot(b.x - tail.x, b.y - tail.y);
  ok(Math.abs(internalDistance - 100) <= 1, `Ctrl+H 保持选区内部既有锁定间距 (实际 ${internalDistance}; a=${a.x},${a.y}/${tail.x},${tail.y}; b=${b.x},${b.y})`);
}

// 独立变换窗口的实时预览和提交都必须应用同一锁定间距。
{
  const selected = circle(2, 200, 100, 500);
  useBm(makeBm([selected]), [2]);
  store.beginTransformPreview();
  store.previewTransform((objs, c) => flipObjects(objs, c, 'h'), 'playfield');
  ok(selected.x === 200 && selected.y === 100, `变换窗口预览显示锁定后的位置 (${selected.x},${selected.y})`);
  store.endTransformPreview();
  store.beginTransformPreview();
  store.commitTransformPreview((objs, c) => flipObjects(objs, c, 'h'), 'playfield');
  store.endTransformPreview();
  ok(selected.x === 200 && selected.y === 100, `变换窗口提交应用锁定间距 (${selected.x},${selected.y})`);
}

// 方向键逐像素微调也属于整体位置变换，不能绕过锁定间距。
{
  const selected = circle(2, 200, 100, 500);
  useBm(makeBm([selected]), [2]);
  store.nudgeSelectedPosition(50, 0);
  ok(selected.x === 200 && selected.y === 100, `方向键微调后仍保持锁定间距 (${selected.x},${selected.y})`);
}

store.distanceLock = false;
store.beatmap = null;
store.selected.clear();
if (failures) { console.error(`V633_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('V633_TESTS_PASSED');
