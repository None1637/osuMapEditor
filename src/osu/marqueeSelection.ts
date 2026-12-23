// v654: 物件/节点框选状态转换 — Alt 模式迁移、可见窗口保留、首滑条收窄和对称差。
import type { Beatmap, HitObject } from './parser';
import type { Pt } from './objectSnap';
import { ctrlPoints, firstFramedSliderId, nodeEntries, nodesInRect, type NodeEntry } from './nodeSelection';
import { objectsInRect } from './transform';
import { sliderAnchorInteractiveAt } from './lifecycle';
// v654: 状态转换由独立模块负责。

export interface MarqueeState { x0: number; y0: number; x1: number; y1: number; base: number[] }
export interface NodeMarqueeState {
  x0: number; y0: number; x1: number; y1: number; base: NodeEntry[]; subtract?: boolean;
  /** v698: 本次框选第一次命中的滑条 — 一旦锁定直到手势结束, 后续不因别的滑条锚点更近而换目标 */
  lockedSliderId?: number | null;
}

/** Alt 模式实时迁移；clearNodes 由调用方提交，物件选区在迁移到节点层时保留。 */
export function syncMarqueeMode(node: NodeMarqueeState | null, obj: MarqueeState | null, alt: boolean, lockNotes: boolean): {
  node: NodeMarqueeState | null;
  obj: MarqueeState | null;
  clearNodes: boolean;
} {
// v654: 状态转换由独立模块负责。
  if (node && !alt) {
    return { node: null, obj: { x0: node.x0, y0: node.y0, x1: node.x1, y1: node.y1, base: [] }, clearNodes: true };
  }
  if (obj && alt && !lockNotes) {
    return { node: { x0: obj.x0, y0: obj.y0, x1: obj.x1, y1: obj.y1, base: [], lockedSliderId: null }, obj: null, clearNodes: false };
  }
  return { node, obj, clearNodes: false };
}

export interface MarqueeEnv {
  currentTime: number;
  selected: ReadonlySet<number>;
  selectedNodes: ReadonlyMap<number, ReadonlySet<number>>;
  getStackOffsets: (bm: Beatmap) => Map<number, { dx: number; dy: number }>;
  objectSelectableAt: (bm: Beatmap, o: HitObject, time: number) => boolean;
  setSelectedNodes: (entries: Iterable<NodeEntry>) => void;
  select: (ids: number[]) => void;
}

export function recomputeMarqueeSelection(
  bm: Beatmap,
  node: NodeMarqueeState | null,
  obj: MarqueeState | null,
  cp: Pt,
  env: MarqueeEnv,
): void {
// v654: 状态转换由独立模块负责。
  if (node) {
    node.x1 = cp.x; node.y1 = cp.y;
    const r = {
      minX: Math.min(node.x0, node.x1), minY: Math.min(node.y0, node.y1),
      maxX: Math.max(node.x0, node.x1), maxY: Math.max(node.y0, node.y1),
    };
    const sliders = bm.hitObjects.filter(o => o.type === 'slider' && sliderAnchorInteractiveAt(bm, o, env.currentTime));
    // v277/v402: 已选节点所在滑条当前不可交互时保留，时间改变不掉出选区。
    const keepNodes = nodeEntries(env.selectedNodes).filter(([objId]) => {
      const o = bm.hitObjects.find(x => x.id === objId);
      return !!o && !sliderAnchorInteractiveAt(bm, o, env.currentTime);
    });
    const inRect0 = nodesInRect(sliders, env.getStackOffsets(bm), r);
    let inRect = inRect0;
    const selSliderIds = new Set(bm.hitObjects.filter(o => o.type === 'slider' && env.selected.has(o.id)).map(o => o.id));
    if (selSliderIds.size) {
      // v440/v441: 已选滑条优先，只框这些滑条的锚点。
      inRect = inRect0.filter(([objId]) => selSliderIds.has(objId));
    } else {
      // v371/v698: 无已选滑条时, 本次框选只在第一次框到滑条时选一次目标 (同一帧命中多条时沿用「距起点最近」决胜),
      //   之后整个拖动期间锁定它, 不再每帧重新比较 — 否则新进入的 B/C 锚点只要离起点更近就会把选区从 A 抢走。
      if (node.lockedSliderId == null && inRect0.length) {
        const firstEntry = inRect0[0][0];
        if (inRect0.some(([a]) => a !== firstEntry)) {
          const offs3 = env.getStackOffsets(bm);
          const first = firstFramedSliderId(inRect0, (oid, i) => {
            const o = bm.hitObjects.find(x => x.id === oid);
            return o?.type === 'slider' ? ctrlPoints(o, offs3.get(oid))[i] ?? null : null;
          }, node.x0, node.y0);
          node.lockedSliderId = first ?? firstEntry;
        } else {
          node.lockedSliderId = firstEntry;
        }
      }
      if (node.lockedSliderId != null) inRect = inRect0.filter(([objId]) => objId === node.lockedSliderId);
    }
// v654: 状态转换由独立模块负责。
    if (node.subtract) {
      // v343: Alt+Shift 减选改对称差 (toggle)：框内已选剔除、未选加入。
      const baseArr = [...node.base, ...keepNodes];
      const inKeys = new Set(inRect.map(([a, b]) => a + ':' + b));
      const baseKeys = new Set(baseArr.map(([a, b]) => a + ':' + b));
      const kept = baseArr.filter(([a, b]) => !inKeys.has(a + ':' + b));
      const added = inRect.filter(([a, b]) => !baseKeys.has(a + ':' + b));
      env.setSelectedNodes([...kept, ...added]);
    } else {
      env.setSelectedNodes([...node.base, ...keepNodes, ...inRect]);
    }
    return;
  }
  if (obj) {
    obj.x1 = cp.x; obj.y1 = cp.y;
    const r = {
      minX: Math.min(obj.x0, obj.x1), minY: Math.min(obj.y0, obj.y1),
      maxX: Math.max(obj.x0, obj.x1), maxY: Math.max(obj.y0, obj.y1),
    };
    // v277/v467: 已选但当前不可见物件保留；当前可见 ∩ 框加入。
    const keepHidden = bm.hitObjects.filter(o => !env.objectSelectableAt(bm, o, env.currentTime) && env.selected.has(o.id)).map(o => o.id);
    env.select([...obj.base, ...keepHidden, ...objectsInRect(
      bm.hitObjects.filter(o => env.objectSelectableAt(bm, o, env.currentTime)),
      r, env.getStackOffsets(bm))]);
  }
}
