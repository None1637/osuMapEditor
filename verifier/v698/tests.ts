// v698 纯函数测试: Alt 节点框选在本次手势中锁定第一条命中的滑条, 之后不因其他滑条锚点更近而切换
import { recomputeMarqueeSelection, syncMarqueeMode, type NodeMarqueeState } from '../../src/osu/marqueeSelection';
import type { NodeEntry } from '../../src/osu/nodeSelection';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const tp: TimingPoint = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
const mkSlider = (id: number, x: number, y: number, cpX: number, cpY: number): HitObject => ({
  id, type: 'slider', x, y, time: 1000, curveType: 'L', curvePoints: [{ x: cpX, y: cpY }], slides: 1, length: 40,
} as HitObject);
const A = mkSlider(1, 100, 0, 120, 0);   // 头 (100,0) 距起点 (0,0) = 100
const B = mkSlider(2, 50, 50, 60, 50);   // 头 (50,50) 距起点 = 70.7 (比 A 更近)
const bm: Beatmap = {
  hitObjects: [A, B], timingPoints: [tp], difficulty: { hp: 5, cs: 4, od: 5, ar: 9, sliderMultiplier: 1, sliderTickRate: 1 },
  formatVersion: 14, general: {}, editor: {}, metadata: {}, colors: { combos: [], sliderBorder: '', sliderTrackOverride: '' },
} as unknown as Beatmap;

function makeEnv(selectedIds: number[] = []) {
  const captured: { entries: NodeEntry[] } = { entries: [] };
  const env = {
    currentTime: 1100,
    selected: new Set<number>(selectedIds),
    selectedNodes: new Map<number, Set<number>>(),
    getStackOffsets: () => new Map<number, { dx: number; dy: number }>(),
    objectSelectableAt: () => true,
    setSelectedNodes: (entries: Iterable<NodeEntry>) => { captured.entries = [...entries]; },
    select: () => { /* node branch 不调用 */ },
  };
  return { env, captured };
}
const newState = (): NodeMarqueeState => ({ x0: 0, y0: 0, x1: 0, y1: 0, base: [], lockedSliderId: null });

// 1) 先命中 A → 扩大后 B 有更近的锚点(70.7<100) 也不抢走 → 缩到只剩 B 仍不切 → 再扩回仍是 A
{
  const st = newState(); const { env, captured } = makeEnv();
  recomputeMarqueeSelection(bm, st, null, { x: 100, y: 0 }, env);
  assert(st.lockedSliderId === 1 && captured.entries.length === 1 && captured.entries[0][0] === 1,
    `第一次命中 A (id1): locked=${st.lockedSliderId}, picked=${JSON.stringify(captured.entries)}`);
  recomputeMarqueeSelection(bm, st, null, { x: 100, y: 50 }, env);
  assert(st.lockedSliderId === 1 && captured.entries.length > 0 && captured.entries.every(([id]) => id === 1),
    `扩大后同时框到 A/B (B 的锚点更近): 仍只选 A (${JSON.stringify(captured.entries)})`);
  assert(!captured.entries.some(([id]) => id === 2), '扩大后未把 B 的锚点并入');
  recomputeMarqueeSelection(bm, st, null, { x: 70, y: 70 }, env);
  assert(st.lockedSliderId === 1 && captured.entries.length === 0,
    `矩形只覆盖 B 时: 锁仍为 A, 选区为空 (不切 B) (${JSON.stringify(captured.entries)})`);
  recomputeMarqueeSelection(bm, st, null, { x: 100, y: 50 }, env);
  assert(st.lockedSliderId === 1 && captured.entries.length > 0 && captured.entries.every(([id]) => id === 1),
    '再扩回: 重新框到 A (锁未丢)');
}

// 2) 第一帧就同时命中多条: 沿用旧 firstFramedSliderId 的「离起点最近」选一次, 之后锁定不换
{
  const st = newState(); const { env, captured } = makeEnv();
  recomputeMarqueeSelection(bm, st, null, { x: 100, y: 50 }, env);
  assert(st.lockedSliderId === 2 && captured.entries.length === 2 && captured.entries.every(([id]) => id === 2),
    `首帧同时命中 A/B: 按最近节点选 B (id2) 并锁定 (${JSON.stringify(captured.entries)})`);
  recomputeMarqueeSelection(bm, st, null, { x: 100, y: 0 }, env);
  assert(st.lockedSliderId === 2 && captured.entries.length === 0,
    '已锁 B 后矩形只剩 A: 不切换到 A, 选区为空');
}

// 3) 已选滑条优先分支保持原样 (v440); 不进入首条锁定逻辑
{
  const st = newState(); const { env, captured } = makeEnv([1]);
  recomputeMarqueeSelection(bm, st, null, { x: 100, y: 50 }, env);
  assert(st.lockedSliderId == null, '有普通已选滑条时不设置首条锁定 (沿用 selSliderIds 优先)');
  assert(captured.entries.length === 1 && captured.entries[0][0] === 1, `已选滑条 A: 只框 A 的锚点 (${JSON.stringify(captured.entries)})`);
}

// 4) Alt 模式迁移 物件框→节点框 新状态 lockedSliderId=null (下一次节点框选重新锁首条)
{
  const tr = syncMarqueeMode(null, { x0: 1, y0: 2, x1: 3, y1: 4, base: [] }, true, false);
  assert(!!tr.node && tr.node.lockedSliderId === null && tr.clearNodes === false && tr.obj === null,
    'syncMarqueeMode 物件框→节点框初始化 lockedSliderId=null');
  const st = newState(); const { env, captured } = makeEnv();
  recomputeMarqueeSelection(bm, st, null, { x: 100, y: 0 }, env);
  recomputeMarqueeSelection(bm, st, null, { x: 100, y: 50 }, env);
  assert(st.lockedSliderId === 1 && captured.entries.every(([id]) => id === 1), '迁移后新框选重新锁第一个命中 A');
}

if (failures) { console.error(`v698 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v698 tests.ts: 全部断言通过');
