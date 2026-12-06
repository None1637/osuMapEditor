import { distanceLockDistance, lockDistanceAfterTransform } from '../../src/osu/spacing';
import { reverseSelection } from '../../src/osu/reverse';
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
function useBm(bm: Beatmap, ids: number[]) {
  store.beatmap = bm;
  store.selected = new Set(ids);
  store.distanceLock = true;
  store.lockNotes = false;
}
function checkLocked(bm: Beatmap, ids: ReadonlySet<number>, label: string) {
  const all = [...bm.hitObjects].sort((a, b) => a.time - b.time);
  for (let i = 1; i < all.length; i++) {
    const o = all[i], prev = all[i - 1];
    if (!ids.has(o.id)) continue;
    const expected = distanceLockDistance(bm, prev.time, o.time);
    const actual = Math.hypot(o.x - prev.x, o.y - prev.y);
    ok(Math.abs(actual - expected) <= 1.01, `${label}: id=${o.id} 间距 ${actual.toFixed(1)} / 期望 ${expected.toFixed(1)}`);
  }
}

// 复制→粘贴→H→J→G：每一步都要保持全部相邻间距，而不是只修第一个物件。
{
  const bm = makeBm([circle(100, 100, 100, 0), circle(101, 200, 100, 500), circle(102, 300, 100, 1000)]);
  useBm(bm, [101, 102]);
  store.copy();
  store.paste(2000);
  const pasted = new Set(store.selected);
  ok(pasted.size === 2, '复制生成两个新选物件');
  checkLocked(bm, pasted, '粘贴后');
  store.flipSelected('h', 'playfield');
  checkLocked(bm, pasted, 'Ctrl+H 后');
  store.flipSelected('v', 'playfield');
  checkLocked(bm, pasted, 'Ctrl+J 后');
  store.reverseSelected();
  checkLocked(bm, pasted, 'Ctrl+G 后');
  store.rotateSelected(37, 'playfield');
  checkLocked(bm, pasted, '旋转后');
  store.symAxisMode = 'center';
  store.symAxisDir = 'v';
  store.reflectSelected();
  checkLocked(bm, pasted, '对称后');
}

// 非连续选区反转：中间未选物件仍位于时间线上，不能跳过它计算后一件的参考位置。
{
  const a = circle(2, 100, 100, 500), middle = circle(3, 250, 100, 750), b = circle(4, 300, 100, 1000);
  const bm = makeBm([circle(1, 100, 100, 0), a, middle, b]);
  reverseSelection(bm, [a, b]);
  const before = Math.hypot(a.x - b.x, a.y - b.y);
  lockDistanceAfterTransform(bm, [a, b]);
  bm.hitObjects.sort((x, y) => x.time - y.time);
  const first = bm.hitObjects.find(o => o.id === a.id || o.id === b.id)!;
  ok(Math.abs(first.x - 200) <= 1, `非连续反转首件保持锁定间距 (${first.x})`);
  ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - before) <= 1, '非连续反转不改写选中物件的相对距离 (v635)');
}

store.distanceLock = false;
store.beatmap = null;
store.selected.clear();
if (failures) { console.error(`V634_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('V634_TESTS_PASSED');
