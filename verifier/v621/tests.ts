import { lockDistancesAfterReverse } from '../../src/osu/spacing';
import { reverseSelection } from '../../src/osu/reverse';
import type { Beatmap, HitObject } from '../../src/osu/parser';

let failures = 0;
const ok = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const circle = (id: number, x: number, time: number): HitObject => ({ id, type: 'circle', x, y: 0, time, hitSound: 0 });
const slider = (id: number, x: number, time: number): HitObject => ({
  id, type: 'slider', x, y: 0, time, curveType: 'L', curvePoints: [{ x: x + 100, y: 0 }], slides: 1, length: 100, hitSound: 0,
});
const selected = [slider(1, 0, 0), slider(2, 300, 1000), slider(3, 600, 2000)];
const bm: Beatmap = {
  timingPoints: [{ time: 0, beatLength: 500, uninherited: true, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, effects: 0 }],
  difficulty: { sliderMultiplier: 1 }, editor: { distanceSpacing: 1, beatDivisor: 4 },
  hitObjects: [circle(99, -200, -500), ...selected],
} as unknown as Beatmap;
reverseSelection(bm, selected);
lockDistancesAfterReverse(bm, selected);
const [a, b, c] = selected;
ok(c.x === -100 && c.curvePoints![0]!.x === -200, `新时间首件与前件保持 100px (${c.x}/${c.curvePoints![0]!.x})`);
ok(b.x === -100 && b.curvePoints![0]!.x === -200, `第二件与前一滑条尾保持 100px (${b.x}/${b.curvePoints![0]!.x})`);
ok(a.x === -100 && a.curvePoints![0]!.x === -200, `第三件与前一滑条尾保持 100px (${a.x}/${a.curvePoints![0]!.x})`);
for (const [prev, next] of [[c, b], [b, a]] as const) {
  const d = next.x - prev.curvePoints![0]!.x;
  ok(d === 100, `选区内部相邻间距 = 100px (实际 ${d})`);
}
console.log(failures ? 'TESTS_V621_FAILED' : 'TESTS_V621_ALL_PASSED');
if (failures) process.exit(1);
