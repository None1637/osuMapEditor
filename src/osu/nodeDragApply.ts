// v653: 滑条节点单点/整组拖拽应用 — 红锚点成对、吸附和轻量提交独立于画布。
import type { Beatmap } from './parser';
import type { Pt } from './objectSnap';
import { transformNodesFromSnapshot } from './nodeSelection';
import { refitArcSpan, type ArcDragContext } from './convert/arcEdit'; // v723: 拖动圆弧中间红锚点 M 时保持圆弧形状

export interface NodesMoveDragState {
  anchor: { objId: number; idx: number };
  startX: number;
  startY: number;
  orig: Map<number, Map<number, Pt>>;
  moved: boolean;
  pending: Pt | null;
  /** v723: 选区恰好是生成圆弧的 M 红锚点时, 整组拖拽按 A/M/B 重构圆弧 */
  arc?: ArcDragContext | null;
}
export interface NodeDragState {
  objId: number;
  pointIndex: number;
  pairWith: number | null;
  startX: number;
  startY: number;
  moved: boolean;
  toggleRed: boolean;
  pending: Pt | null;
  /** v723: 该锚点是生成圆弧的 M 时, 拖拽按 A/M/B 重构圆弧 */
  arc?: ArcDragContext | null;
}
export interface NodeDragEnv {
  moveDeadzone2px: boolean;
  currentTime: number;
  beatSnap: number;
  getStackOffsets: (bm: Beatmap) => Map<number, { dx: number; dy: number }>;
  snapWithGeo: (bm: Beatmap, p: Pt, obj: Pt | null, exclude?: ReadonlySet<number>) => Pt | null;
  snapToNearby: (bm: Beatmap, p: Pt, exclude?: ReadonlySet<number>) => Pt | null;
  gridSnapAt: (bm: Beatmap, p: Pt) => Pt;
  resnapSliderLength: (bm: Beatmap, o: Beatmap['hitObjects'][number], beatSnap: number) => void;
  invalidatePath: (id: number) => void;
  commitDragFrame: () => void;
}

export function applyNodesMoveDrag(nmd: NodesMoveDragState, bm: Beatmap, cp: Pt, env: NodeDragEnv) {
  // v233/v414: 移动阈值与 hitcircle 拖拽一致；死区配置同步作用于节点整组拖。
  if (!nmd.moved) {
    if (Math.abs(cp.x - nmd.startX) + Math.abs(cp.y - nmd.startY) <= (env.moveDeadzone2px ? 1 : 0)) return;
    nmd.moved = true;
  }
  // v723: 中间红锚点 M 的整组拖拽 = 调整圆弧大小/弧度: 用 A、新的 M、B 重建整段圆弧, 前后缀不动
  if (nmd.arc) {
    const o = bm.hitObjects.find(x => x.id === nmd.anchor.objId);
    if (o) {
      const exclude = new Set([o.id]);
      const near = env.snapWithGeo(bm, cp, env.snapToNearby(bm, cp, exclude), exclude);
      const sp = env.gridSnapAt(bm, near ?? cp);
      if (refitArcSpan(o, nmd.arc, { x: Math.round(sp.x), y: Math.round(sp.y) })) {
        env.resnapSliderLength(bm, o, env.beatSnap);
        env.invalidatePath(o.id);
        env.commitDragFrame();
      }
    }
    return;
  }
  const offs = env.getStackOffsets(bm);
  const aOff = offs.get(nmd.anchor.objId);
  const a0 = nmd.orig.get(nmd.anchor.objId)?.get(nmd.anchor.idx);
  if (a0) {
    const a0d = { x: a0.x + (aOff?.dx ?? 0), y: a0.y + (aOff?.dy ?? 0) }; // 锚节点显示位置 (含堆叠偏移)
    const exclude = new Set(nmd.orig.keys()); // v96 同款: 辅助吸附排除被拖滑条自身, 防自锁
    const near = env.snapWithGeo(bm, cp, env.snapToNearby(bm, cp, exclude), exclude);
    const sp = env.gridSnapAt(bm, near ?? cp);
    const dx = Math.round(sp.x - a0d.x), dy = Math.round(sp.y - a0d.y);
    const ids = transformNodesFromSnapshot(bm, nmd.orig, pt => ({ x: pt.x + dx, y: pt.y + dy }));
    for (const id of ids) {
      const o = bm.hitObjects.find(x => x.id === id);
      if (o) env.resnapSliderLength(bm, o, env.beatSnap); // 拖拽中实时 SnapTo (与单节点拖拽同款)
      env.invalidatePath(id);
    }
    env.commitDragFrame(); // v264: 轻量逐帧提交
  }
}

export function applyNodeDrag(nd: NodeDragState, bm: Beatmap, p: Pt, env: NodeDragEnv) {
  // v233/v414: 移动阈值与 hitcircle 一致；未移动时 mouseup 视为点击, 白点切红。
  if (!nd.moved) {
    if (Math.abs(p.x - nd.startX) + Math.abs(p.y - nd.startY) <= (env.moveDeadzone2px ? 1 : 0)) return;
    nd.moved = true;
  }
  const o = bm.hitObjects.find(x => x.id === nd.objId);
  if (o) {
    // v29/v76/v96: 控制点不钳制；物件吸附 + 网格吸附, 排除被拖滑条自身辅助线。
    const near = env.snapWithGeo(bm, p, env.snapToNearby(bm, p, new Set([nd.objId])), new Set([nd.objId]));
    const sp = env.gridSnapAt(bm, near ?? p);
    const nx = Math.round(sp.x), ny = Math.round(sp.y);
    // v723: 拖动圆弧中间红锚点 M 时按 A/M/B 重构整段圆弧 (不再把 AB 固定为直径)
    if (nd.arc) {
      if (refitArcSpan(o, nd.arc, { x: nx, y: ny })) {
        env.resnapSliderLength(bm, o, env.beatSnap);
        env.invalidatePath(o.id);
        env.commitDragFrame();
      }
      return;
    }
    const setPt = (idx: number) => {
      if (idx === 0) { o.x = nx; o.y = ny; }
      else if (o.curvePoints && o.curvePoints[idx - 1]) {
        o.curvePoints[idx - 1].x = nx;
        o.curvePoints[idx - 1].y = ny;
      }
    };
    setPt(nd.pointIndex);
    if (nd.pairWith !== null) setPt(nd.pairWith); // 红锚点成对移动, 保持重复对不拆散
    // lazer DragInProgress: 拖拽中实时 SnapTo (长度按新几何全长吸附节拍, 预览即最终值)
    env.resnapSliderLength(bm, o, env.beatSnap);
    env.invalidatePath(o.id);
    env.commitDragFrame(); // v264: 轻量逐帧提交
  }
}
