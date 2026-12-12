// v653: 节点单点/整组拖拽 — 死区、共享 delta、红锚点成对和轻量提交。
import { applyNodesMoveDrag, applyNodeDrag, type NodeDragEnv, type NodesMoveDragState, type NodeDragState } from '../../src/osu/nodeDragApply';
import type { Beatmap, HitObject } from '../../src/osu/parser';

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const slider = (id = 1): HitObject => ({
  id, type: 'slider', x: 100, y: 100, time: 0, curveType: 'B',
  curvePoints: [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 100 }], length: 100,
});
const map = (o: HitObject): Beatmap => ({ hitObjects: [o], editor: { beatDivisor: 4 }, timingPoints: [] } as unknown as Beatmap);
const envFor = (o: HitObject, overrides: Partial<NodeDragEnv> = {}): NodeDragEnv => ({
  moveDeadzone2px: true, currentTime: 0, beatSnap: 4,
  getStackOffsets: () => new Map(), snapWithGeo: () => null, snapToNearby: () => null, gridSnapAt: (_bm, p) => p,
  resnapSliderLength: () => {}, invalidatePath: () => {}, commitDragFrame: () => {}, ...overrides,
});
const group = (o: HitObject): NodesMoveDragState => ({
  anchor: { objId: o.id, idx: 0 }, startX: 100, startY: 100,
  orig: new Map([[o.id, new Map([[0, { x: 100, y: 100 }], [1, { x: 100, y: 100 }], [2, { x: 200, y: 100 }]])]]),
  moved: false, pending: null,
});
const single = (o: HitObject): NodeDragState => ({
  objId: o.id, pointIndex: 1, pairWith: 2, startX: 100, startY: 100, moved: false, toggleRed: true, pending: null,
});

{
  const o = slider(), bm = map(o), d = group(o);
  const invalidated: number[] = [], resnapped: number[] = [];
  let commits = 0;
  applyNodesMoveDrag(d, bm, { x: 120, y: 130 }, envFor(o, {
    invalidatePath: id => invalidated.push(id), resnapSliderLength: (_bm, obj) => resnapped.push(obj.id), commitDragFrame: () => { commits++; },
  }));
  ok(d.moved && o.x === 120 && o.y === 130, '锚节点按 delta 移动');
  ok(o.curvePoints?.[0].x === 120 && o.curvePoints[0].y === 130 && o.curvePoints[1].x === 220 && o.curvePoints[1].y === 130, '整组选中节点同步平移且红锚点重复对不拆散');
  ok(commits === 1 && invalidated.join(',') === '1' && resnapped.join(',') === '1', '整组应用只提交一次并实时重吸附/失效');
}
{
  const o = slider(), bm = map(o), d = group(o);
  let commits = 0;
  applyNodesMoveDrag(d, bm, { x: 100.5, y: 100.5 }, envFor(o, { commitDragFrame: () => { commits++; } }));
  ok(!d.moved && o.x === 100 && commits === 0, '整组死区内不移动不提交');
}
{
  const o = slider(), bm = map(o), d = single(o);
  let commits = 0;
  applyNodeDrag(d, bm, { x: 150, y: 160 }, envFor(o, { commitDragFrame: () => { commits++; } }));
  ok(o.curvePoints?.[0].x === 150 && o.curvePoints[0].y === 160, '单点按网格后坐标更新');
  ok(o.curvePoints[1].x === 150 && o.curvePoints[1].y === 160, 'pairWith 同步更新，红锚点仍重合');
  ok(commits === 1, '单点拖拽只提交一次');
}
{
  const o = slider(), bm = map(o), d = single(o);
  let commits = 0;
  applyNodeDrag(d, bm, { x: 100.5, y: 100.5 }, envFor(o, { commitDragFrame: () => { commits++; } }));
  ok(!d.moved && o.curvePoints?.[0].x === 100 && commits === 0, '单点死区内不移动不提交');
}
{
  const o = slider(), bm = map(o), d = group(o);
  applyNodesMoveDrag(d, bm, { x: 140, y: 160 }, envFor(o, {
    snapWithGeo: (_bm, _p, obj) => obj,
    snapToNearby: () => ({ x: 125, y: 135 }),
    gridSnapAt: (_bm, p) => ({ x: Math.round(p.x / 4) * 4, y: Math.round(p.y / 4) * 4 }),
  }));
  ok(o.x === 124 && o.y === 136 && o.curvePoints?.[0].x === 124 && o.curvePoints[0].y === 136, '物件吸附优先、位置网格最后覆盖');
}

if (failures) throw new Error(`TESTS_V653_FAILED: ${failures}`);
console.log('TESTS_V653_ALL_PASSED');
