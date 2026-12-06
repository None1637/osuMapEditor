import { distanceLockDistance, distanceLockRef } from '../../src/osu/spacing';
import { store } from '../../src/osu/store';
import type { Beatmap, HitObject } from '../../src/osu/parser';

let failures = 0;
const ok = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const circle = (id: number, x: number, y: number, time: number): HitObject => ({ id, type: 'circle', x, y, time, hitSound: 0 });
const makeBm = (objects: HitObject[]): Beatmap => ({
  timingPoints: [{ time: 0, beatLength: 500, uninherited: true, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, effects: 0 }],
  difficulty: { sliderMultiplier: 1 }, editor: { distanceSpacing: 1, beatDivisor: 4 },
  hitObjects: objects,
} as unknown as Beatmap);

// 用户截图对应的三单点：复制/镜像/反转只允许刚体变换和整体平移，不能逐件改成当前 DS。
{
  const source = [circle(301, 180, 130, 500), circle(302, 260, 220, 750), circle(303, 370, 160, 1250)];
  const bm = makeBm([circle(300, 100, 100, 0), ...source]);
  const pairDistances = (objs: HitObject[]) => [
    Math.hypot(objs[0].x - objs[1].x, objs[0].y - objs[1].y),
    Math.hypot(objs[1].x - objs[2].x, objs[1].y - objs[2].y),
    Math.hypot(objs[0].x - objs[2].x, objs[0].y - objs[2].y),
  ];
  const before = pairDistances(source);
  store.beatmap = bm;
  store.selected = new Set(source.map(o => o.id));
  store.distanceLock = true;
  store.lockNotes = false;
  store.copy();
  store.paste(3000);
  const pasted = bm.hitObjects.filter(o => store.selected.has(o.id));
  const ids = new Set(pasted.map(o => o.id));
  const check = (label: string) => {
    const after = pairDistances(pasted);
    ok(after.every((d, i) => Math.abs(d - before[i]) <= 1.01), `${label}: 三单点相对距离保持 ${before.map(d => d.toFixed(1)).join('/')}，实际 ${after.map(d => d.toFixed(1)).join('/')}`);
    const first = [...pasted].sort((a, b) => a.time - b.time)[0];
    const ref = distanceLockRef(bm, first.time, ids)!;
    const expected = distanceLockDistance(bm, ref.endTime, first.time);
    const actual = Math.hypot(first.x - ref.endX, first.y - ref.endY);
    ok(Math.abs(actual - expected) <= 1.01, `${label}: 新时间首件仍保持锁定间距 ${actual.toFixed(1)} / ${expected.toFixed(1)}`);
  };
  check('三单点粘贴后');
  store.flipSelected('h', 'playfield');
  check('三单点 Ctrl+H 后');
  store.flipSelected('v', 'playfield');
  check('三单点 Ctrl+J 后');
  store.reverseSelected();
  check('三单点 Ctrl+G 后');
}

store.distanceLock = false;
store.beatmap = null;
store.selected.clear();
if (failures) { console.error(`V635_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('V635_TESTS_PASSED');
