import { distanceLockDistance, distanceLockRef } from '../../src/osu/spacing';
import { store } from '../../src/osu/store';
import type { Beatmap, HitObject } from '../../src/osu/parser';

let failures = 0;
const ok = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const circle = (id: number, x: number, y: number, time: number): HitObject => ({ id, type: 'circle', x, y, time, hitSound: 0 });
const bm: Beatmap = {
  timingPoints: [{ time: 0, beatLength: 500, uninherited: true, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, effects: 0 }],
  difficulty: { sliderMultiplier: 1 }, editor: { distanceSpacing: 1, beatDivisor: 4 },
  hitObjects: [
    circle(100, 100, 100, 0),
    circle(101, 180, 130, 500), circle(102, 260, 220, 750), circle(103, 370, 160, 1250),
    circle(104, 420, 260, 4500),
  ],
} as unknown as Beatmap;
store.beatmap = bm;
store.selected = new Set([101, 102, 103]);
store.distanceLock = true;
store.lockNotes = false;
store.copy();
store.paste(3000);
const pasted = bm.hitObjects.filter(o => store.selected.has(o.id));
const ids = new Set(pasted.map(o => o.id));
const before = [
  Math.hypot(pasted[0].x - pasted[1].x, pasted[0].y - pasted[1].y),
  Math.hypot(pasted[1].x - pasted[2].x, pasted[1].y - pasted[2].y),
  Math.hypot(pasted[0].x - pasted[2].x, pasted[0].y - pasted[2].y),
];
store.flipSelected('h', 'playfield');
store.flipSelected('v', 'playfield');
store.reverseSelected();

const chronological = [...pasted].sort((a, b) => a.time - b.time);
ok([...store.selected].every((id, i) => id === chronological[i].id), 'Ctrl+G 后选区顺序与重新框选一样按新时间排列');
const first = chronological[0];
const ref = distanceLockRef(bm, first.time, ids)!;
const expected = distanceLockDistance(bm, ref.endTime, first.time);
const actual = Math.hypot(first.x - ref.endX, first.y - ref.endY);
ok(Math.abs(actual - expected) <= 1.01, `最终首件按 DS 对齐到前件 (${actual.toFixed(2)} / ${expected.toFixed(2)})`);
const after = [
  Math.hypot(pasted[0].x - pasted[1].x, pasted[0].y - pasted[1].y),
  Math.hypot(pasted[1].x - pasted[2].x, pasted[1].y - pasted[2].y),
  Math.hypot(pasted[0].x - pasted[2].x, pasted[0].y - pasted[2].y),
];
ok(after.every((d, i) => Math.abs(d - before[i]) <= 1.01), '整体 DS 对齐仍保持三单点图案');

store.distanceLock = false;
store.beatmap = null;
store.selected.clear();
if (failures) { console.error(`V636_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('V636_TESTS_PASSED');
