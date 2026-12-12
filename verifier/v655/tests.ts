// v655: 物件身份路径缓存与数字 ID 兼容失效入口。
import { getSliderPath, invalidateSliderPath } from '../../src/osu/sliderPath';
import { cacheObject, clearCacheIds, forgetCacheObject, registerCacheObject } from '../../src/osu/objectCache';
import type { Beatmap, HitObject } from '../../src/osu/parser';

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const slider = (id: number, length: number): HitObject => ({
  id, type: 'slider', x: 0, y: 0, time: 0, curveType: 'L', curvePoints: [{ x: length, y: 0 }], length,
});
const bm = {} as Beatmap;

clearCacheIds();
const a1 = slider(101, 100), a2 = slider(101, 200);
const p1 = getSliderPath(bm, a1), p2 = getSliderPath(bm, a2);
ok(p1 !== p2 && p1.totalLength === 100 && p2.totalLength === 200, '同 ID 不同物件不复用旧几何');
ok(getSliderPath(bm, a1) === p1, '同一物件继续复用路径实例');
ok(cacheObject(101) === a1, '数字 ID 索引返回已登记物件');

invalidateSliderPath(101);
const p3 = getSliderPath(bm, a1);
ok(p3 !== p1 && p3.totalLength === 100, '数字 ID 失效按物件删除并重建');
ok(cacheObject(101) === a1, '失效重建后 ID 索引重新登记');

registerCacheObject(a1);
forgetCacheObject(101);
ok(cacheObject(101) === null, 'forgetCacheObject 兼容数字失效');

invalidateSliderPath();
ok(cacheObject(101) === null, '全量失效清空弱 ID 索引');
ok(getSliderPath(bm, a2).totalLength === 200, '全量失效后可按物件身份重建正确几何');

if (failures) throw new Error(`TESTS_V655_FAILED: ${failures}`);
console.log('TESTS_V655_ALL_PASSED');
