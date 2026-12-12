// v652: 普通物件拖拽状态机 — 死区、共享 delta、限界和离散变换重定位。
import { applyObjectDrag, type ObjectDragEnv, type ObjectDragState } from '../../src/osu/objectDragApply';
import type { Beatmap, HitObject } from '../../src/osu/parser';

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const obj = (id: number, x: number, extra: Partial<HitObject> = {}): HitObject => ({ id, type: 'circle', x, y: 100, time: 0, ...extra });
const bm = (objects: HitObject[]): Beatmap => ({
  hitObjects: objects,
  editor: { distanceSpacing: 1, beatDivisor: 4, gridSize: 4, timelineZoom: 1, bookmarks: [] },
  timingPoints: [],
} as unknown as Beatmap);
const stateFor = (o: HitObject): ObjectDragState => ({
  ids: [o.id], startX: 0, startY: 0,
  orig: new Map([[o.id, { x: o.x, y: o.y, curve: o.curvePoints?.map(p => ({ ...p })) }]]),
  moved: false, deltaX: 0, deltaY: 0, uniform: true, tails: new Map(), pending: null,
  transformSeq: 0, lastP: { x: 0, y: 0 }, objs: new Map([[o.id, o]]),
});
const envFor = (objects: HitObject[], overrides: Partial<ObjectDragEnv> = {}): ObjectDragEnv => ({
  transformSeq: 0, moveDeadzone2px: true, objectSnapEnabled: false,
  geoSnap: () => null, geoDistSnap: () => null, distanceLock: false, gridSnap: false,
  gridType: 'square', currentGridOrigin: () => ({ x: 256, y: 192 }), gridSpacing: 4, gridRotation: 0,
  limitToPlayfield: true, selected: new Set(objects.map(o => o.id)), currentTime: 0,
  emitSelection: () => {}, invalidatePath: () => {}, ...overrides,
});

{
  const o = obj(1, 100), d = stateFor(o), map = bm([o]);
  let emits = 0;
  applyObjectDrag(d, map, { x: 10, y: 20 }, envFor(map.hitObjects, { emitSelection: () => { emits++; } }));
  ok(o.x === 110 && o.y === 120 && d.moved && d.deltaX === 10 && d.deltaY === 20 && d.uniform, '拖拽按共享 delta 移动并记录');
  ok(emits === 1 && d.lastP.x === 10 && d.lastP.y === 20, '应用后只通知一次并记录最后已应用指针');
}
{
  const o = obj(2, 100), d = stateFor(o), map = bm([o]);
  applyObjectDrag(d, map, { x: 1, y: 0 }, envFor(map.hitObjects));
  ok(!d.moved && o.x === 100, '2px 死区内不改坐标');
}
{
  const o = obj(3, 500), d = stateFor(o), map = bm([o]);
  applyObjectDrag(d, map, { x: 20, y: 0 }, envFor(map.hitObjects));
  ok(o.x === 512, '界内点拖到界外时钳到右边界');
  const out = obj(4, 600), d2 = stateFor(out), map2 = bm([out]);
  applyObjectDrag(d2, map2, { x: -20, y: 0 }, envFor(map2.hitObjects));
  ok(out.x === 580, '起始界外可向界内移动，不强制拉回边界');
}
{
  const o = obj(5, 100, { type: 'slider', curveType: 'L', curvePoints: [{ x: 200, y: 100 }], length: 100 });
  const d = stateFor(o), map = bm([o]);
  const invalidated: number[] = [];
  applyObjectDrag(d, map, { x: 10, y: 0 }, envFor(map.hitObjects, { invalidatePath: id => invalidated.push(id) }));
  ok(o.x === 110 && o.curvePoints?.[0].x === 210, '滑条头与控制点同步平移，形状不变');
  ok(invalidated.join(',') === '5', '滑条几何变化仍失效原路径缓存');
}
{
  const o = obj(6, 300), d = stateFor(o), map = bm([o]);
  d.lastP = { x: 50, y: 50 };
  applyObjectDrag(d, map, { x: 50, y: 50 }, envFor(map.hitObjects, { transformSeq: 1 }));
  ok(o.x === 300 && d.startX === 50 && d.startY === 50 && d.deltaX === 0 && d.deltaY === 0, '离散变换后先按当前几何重建基准');
  applyObjectDrag(d, map, { x: 60, y: 60 }, envFor(map.hitObjects, { transformSeq: 1 }));
  ok(o.x === 310 && o.y === 110 && d.transformSeq === 1, '重定位后从最后已应用指针继续增量，不覆盖新形状');
}
{
  const o = obj(7, 100), d = stateFor(o), map = bm([o]);
  applyObjectDrag(d, map, { x: 3, y: 0 }, envFor(map.hitObjects, { gridSnap: true }));
  ok(o.x === 104, '位置网格仍在最后覆盖吸附结果');
}

if (failures) throw new Error(`TESTS_V652_FAILED: ${failures}`);
console.log('TESTS_V652_ALL_PASSED');
