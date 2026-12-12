// v654: 框选状态转换 — Alt 迁移、首滑条收窄、隐藏项保留和对称差。
import { syncMarqueeMode, recomputeMarqueeSelection, type MarqueeEnv, type NodeMarqueeState, type MarqueeState } from '../../src/osu/marqueeSelection';
import type { Beatmap, HitObject } from '../../src/osu/parser';
import type { NodeEntry } from '../../src/osu/nodeSelection';

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const slider = (id: number): HitObject => ({ id, type: 'slider', x: 100, y: 100, time: 0, curveType: 'L', curvePoints: [{ x: 200, y: 100 }], length: 100 });
const circle = (id: number): HitObject => ({ id, type: 'circle', x: 150, y: 150, time: 0 });
const bm = (objects: HitObject[]): Beatmap => ({ hitObjects: objects, editor: { beatDivisor: 4 }, timingPoints: [], difficulty: { ar: 9, cs: 4 } } as unknown as Beatmap);
const envFor = (objects: HitObject[], overrides: Partial<MarqueeEnv> = {}): MarqueeEnv => ({
  currentTime: 0, selected: new Set(), selectedNodes: new Map(), getStackOffsets: () => new Map(),
  objectSelectableAt: (_bm, _o, time) => time < 5000,
  setSelectedNodes: () => {}, select: () => {}, ...overrides,
});
const sorted = (entries: NodeEntry[]) => JSON.stringify(entries.map(e => e.join(':')).sort());

ok(syncMarqueeMode(null, { x0: 1, y0: 2, x1: 3, y1: 4, base: [] }, true, false).node?.x0 === 1, '物件框迁移到 Alt 节点框');
ok(syncMarqueeMode({ x0: 1, y0: 2, x1: 3, y1: 4, base: [] }, null, false, false).clearNodes, 'Alt 松开迁移到物件框时清节点选区');
ok(syncMarqueeMode(null, { x0: 1, y0: 2, x1: 3, y1: 4, base: [] }, true, true).obj !== null, '锁定物件时不迁移到节点层');

{
  const s1 = slider(1), s2 = slider(2), map = bm([s1, s2]);
  let entries: NodeEntry[] = [];
  const n: NodeMarqueeState = { x0: 90, y0: 90, x1: 210, y1: 210, base: [] };
  recomputeMarqueeSelection(map, n, null, { x: 200, y: 100 }, envFor(map.hitObjects, {
    selected: new Set([1]),
    setSelectedNodes: e => { entries = [...e]; },
  }));
  ok(entries.length === 2 && entries.every(e => e[0] === 1), '已选滑条优先时只框该滑条节点');

  entries = [];
  recomputeMarqueeSelection(map, n, null, { x: 200, y: 100 }, envFor(map.hitObjects, {
    selected: new Set([1, 2]),
    setSelectedNodes: e => { entries = [...e]; },
  }));
  ok(entries.length === 4 && new Set(entries.map(e => e[0])).size === 2, '复选两条滑条时两条节点均进入选区');
}
{
  const s1 = slider(1), s2 = slider(2), map = bm([s1, s2]);
  let entries: NodeEntry[] = [];
  recomputeMarqueeSelection(map, { x0: 90, y0: 90, x1: 210, y1: 210, base: [] }, null, { x: 200, y: 100 }, envFor(map.hitObjects, {
    currentTime: 10000,
    selectedNodes: new Map([[1, new Set([0])]]),
    setSelectedNodes: e => { entries = [...e]; },
  }));
  ok(entries.some(e => e[0] === 1 && e[1] === 0), '已选节点所在滑条当前不可交互时仍保留');
}
{
  const s1 = slider(1), s2 = slider(2), map = bm([s1, s2]);
  let entries: NodeEntry[] = [];
  recomputeMarqueeSelection(map, { x0: 90, y0: 90, x1: 210, y1: 210, base: [[1, 0]], subtract: true }, null, { x: 200, y: 100 }, envFor(map.hitObjects, {
    selectedNodes: new Map(),
    setSelectedNodes: e => { entries = [...e]; },
  }));
  ok(entries.length === 1 && entries[0][0] === 1 && entries[0][1] === 1, `对称差：已选剔除、未选加入 (${sorted(entries)})`);
}
{
  const c1 = circle(1), c2 = circle(2), c3 = circle(3), map = bm([c1, c2, c3]);
  let ids: number[] = [];
  const mq: MarqueeState = { x0: 0, y0: 0, x1: 300, y1: 300, base: [9] };
  recomputeMarqueeSelection(map, null, mq, { x: 150, y: 150 }, envFor(map.hitObjects, {
    currentTime: 10000,
    selected: new Set([3]),
    select: v => { ids = v; },
  }));
  ok(ids.length === 2 && ids.includes(9) && ids.includes(3), `物件框保留隐藏已选、base 和当前框内物件 (${ids})`);
}

if (failures) throw new Error(`TESTS_V654_FAILED: ${failures}`);
console.log('TESTS_V654_ALL_PASSED');
