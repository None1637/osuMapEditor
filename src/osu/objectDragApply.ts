// v652: 普通物件拖拽应用状态机 — 吸附、限界和坐标更新独立于 React 画布。
import type { Beatmap, HitObject } from './parser';
import { rebaseObjectDragAfterTransform, type ObjectDragOrigin } from './objectDrag';
import { snapDragDelta, objectSnapPoints, type Pt } from './objectSnap';
import { geoDragCorrection } from './geometryHelpers';
import { distanceLockRef, distanceLockDistance } from './spacing';
import { snapToGrid, type GridType } from './gridSnap';
import { isVisibleAt } from './lifecycle';
import { PW, PH } from './playfieldView';

export interface ObjectDragState {
  ids: number[];
  startX: number;
  startY: number;
  orig: Map<number, ObjectDragOrigin>;
  moved: boolean;
  deltaX: number;
  deltaY: number;
  uniform: boolean;
  tails: Map<number, Pt>;
  pending: Pt | null;
  transformSeq: number;
  lastP: Pt;
  objs: Map<number, HitObject>;
}

export interface ObjectDragEnv {
  transformSeq: number;
  moveDeadzone2px: boolean;
  objectSnapEnabled: boolean;
  geoSnap: (bm: Beatmap, p: Pt, exclude?: ReadonlySet<number>) => Pt | null;
  geoDistSnap: (bm: Beatmap, p: Pt, exclude?: ReadonlySet<number>) => Pt | null;
  distanceLock: boolean;
  gridSnap: boolean;
  gridType: GridType;
  currentGridOrigin: () => Pt;
  gridSpacing: number | null;
  gridRotation: number;
  limitToPlayfield: boolean;
  selected: ReadonlySet<number>;
  currentTime: number;
  emitSelection: () => void;
  invalidatePath: (id: number) => void;
  onAfter?: (startedAt: number) => void;
}

  // v341: 物件拖拽应用 (帧循环/onMouseUp 收尾调用; 原在 onMouseMove 内每事件全量执行)
  export function applyObjectDrag(d: ObjectDragState, bm: Beatmap, p: Pt, env: ObjectDragEnv) {
    if (!d || !bm) return;
    // v613/v614: 拖拽中反转/旋转/镜像/微调已改变真实物件 — 以变换后几何和最后已应用指针重建基准,
    //   再从最后指针应用当前增量; 不用变换前 orig+delta 覆盖新形状, 也无需额外移动一次才继续拖动
    if (d.transformSeq !== env.transformSeq) {
      rebaseObjectDragAfterTransform(d, d.lastP, env.transformSeq, d.objs);
      if (p.x === d.startX && p.y === d.startY) return;
    }
    const __mt0 = performance.now(); // v341 调试分段
    let dx = Math.round(p.x - d.startX), dy = Math.round(p.y - d.startY);
    // v381: 起始移动死区可选 — 开 = 2px (v233 起现状); 关 = 1px (v386: 菜单栏「设置」菜单; 仅物件/note 拖拽,
    //   包围框缩放/旋转手柄与滑条锚点拖拽不走此死区, 各自逻辑不动)
    if (Math.abs(dx) + Math.abs(dy) > (env.moveDeadzone2px ? 1 : 0)) d.moved = true;
    // v381: 死区内直接不应用位移 — 原实现死区内仍实时改写坐标 (只是 moved=false 不 emit/不入 undo),
    //   松手 cancelDragNoop 弹空快照不还原, 1px 微拖会静默移位且无撤销记录
    if (!d.moved) return;
    // v55: 拖拽吸附到附近物件 (lazer checkSnappingBlueprintToNearbyObjects):
    // 被拖物件的头 + 滑条尾 (快照几何, 活物件 slides/length) 逐点试探可见非选中物件, 命中最近一对则修正位移
    {
      const dragPts: { x: number; y: number }[] = [];
      for (const id of d.ids) {
        const orig = d.orig.get(id);
        if (!orig) continue;
        dragPts.push({ x: orig.x, y: orig.y });
        const tail = d.tails.get(id); // v341: 拖拽起点预算, 不再逐 mousemove new SliderPath
        if (tail) dragPts.push(tail);
      }
      const corr = env.objectSnapEnabled // v235: 吸附到物件总开关; v341: 目标点预算也收进开关内 (关时不白算)
        ? snapDragDelta(dragPts, objectSnapPoints(bm, bm.hitObjects.filter(o => !env.selected.has(o.id) && isVisibleAt(bm, o, env.currentTime))), dx, dy) : null;
      let corrDist: number | null = null;
      if (corr) { corrDist = Math.hypot(corr.dx - dx, corr.dy - dy); dx = corr.dx; dy = corr.dy; }
      // v91: 拖拽吸附辅助线/点 (lazer 蓝图吸附同款语义: 与物件修正取更近者; 排除被拖物件自身辅助, 防自锁)
      const gc = geoDragCorrection(dragPts, dx, dy, p => env.geoSnap(bm, p, env.selected), corrDist);
      if (gc) { corrDist = Math.hypot(gc.dx - dx, gc.dy - dy); dx = gc.dx; dy = gc.dy; } // v134: 修正量传递, 供间距辅助线比较
      // v134: 拖拽吸附间距辅助线 (被拖头/尾边缘贴金色环带; 与物件/几何辅助修正取更近者; 排除被拖物件自身, 防自锁)
      const gdc = geoDragCorrection(dragPts, dx, dy, q => env.geoDistSnap(bm, q, env.selected), corrDist);
      if (gdc) { dx = gdc.dx; dy = gdc.dy; }
    }
    // v145: 拖拽锁定间距 (lazer CircularDistanceSnapGrid.GetSnappedPosition: 被拖首件头投影到
    // 以前件结束位置为圆心、期望距离为半径的圆上; 多选整体同 delta; 网格吸附仍在最后应用并覆盖)
    if (env.distanceLock && bm.editor.distanceSpacing > 0 && d.ids.length) {
      const anchor = bm.hitObjects.find(x => x.id === d.ids[0]);
      const aOrig = d.orig.get(d.ids[0]);
      if (anchor && aOrig) {
        const ref = distanceLockRef(bm, anchor.time, new Set(d.ids));
        if (ref) {
          const dist = distanceLockDistance(bm, ref.endTime, anchor.time);
          const rx = aOrig.x + dx - ref.endX, ry = aOrig.y + dy - ref.endY;
          const rl = Math.hypot(rx, ry);
          if (rl > 1e-6) {
            dx = Math.round(ref.endX + rx / rl * dist - aOrig.x);
            dy = Math.round(ref.endY + ry / rl * dist - aOrig.y);
          }
        }
      }
    }
    // v56: 网格吸附 (lazer TryMoveBlueprints: 位置网格最后应用并覆盖; 锚 = 第一个被拖物件的头)
    if (env.gridSnap && d.ids.length) {
      const orig = d.orig.get(d.ids[0]);
      if (orig) {
        const snapped = snapToGrid({ x: orig.x + dx, y: orig.y + dy }, env.gridType, env.currentGridOrigin(), env.gridSpacing ?? bm.editor.gridSize, env.gridRotation);
        dx = Math.round(snapped.x - orig.x); dy = Math.round(snapped.y - orig.y);
      }
    }
    // v369: 限界钳制改按当前帧实时位置计算 (修复: 原按拖拽起始 orig 判定「界内才纳入钳制」,
    //   起始在界外的头/尾整段拖拽被排除在钳制点集外 — 拖回界内后再出界也不钳, 必须停拖
    //   下次才正常; 且下方逐件头部钳会把起始界外的头强制拉回界内)。
    //   规则: 当前在界内的点保持界内; 当前在界外的点不许比起始 orig 更往外 (不压回),
    //   可向界内移动, 一旦进入界内即按界内点钳制 — 全程与拖拽起始状态无关。
    // v302: F04 — 滑条尾也受约束: 共享 delta 按被拖物件的头/尾中心钳到界内 (原只钳头部)
    // v352: 钳制点集收窄为「头/尾中心」— 控制点出界成形合法, 不参与钳制
    if (env.limitToPlayfield && d.ids.length) {
      let xLo = -Infinity, xHi = Infinity, yLo = -Infinity, yHi = Infinity;
      for (const id of d.ids) {
        const orig = d.orig.get(id);
        if (!orig) continue;
        const pts = [{ x: orig.x, y: orig.y }]; // v352: 只钳头 (+尾), 控制点不参与
        const tail = d.tails.get(id); // v341: 预算尾点 (同上)
        if (tail) pts.push(tail);
        for (const p of pts) {
          const cx = p.x + d.deltaX, cy = p.y + d.deltaY; // v369: 上一帧应用后的当前位置
          // 每点给出本帧允许的 dx 区间 (各区间恒含 0 → 交集非空):
          //   界内 [-p.x, PW-p.x] (保持界内); 界外左 [0, PW-p.x] / 界外右 [-p.x, 0]
          //   (不许比起始更往外, 可向界内移动直到穿入界内; 不压回)
          let x0: number, x1: number;
          if (cx < 0) { x0 = 0; x1 = PW - p.x; }
          else if (cx > PW) { x0 = -p.x; x1 = 0; }
          else { x0 = -p.x; x1 = PW - p.x; }
          xLo = Math.max(xLo, x0); xHi = Math.min(xHi, x1);
          let y0: number, y1: number;
          if (cy < 0) { y0 = 0; y1 = PH - p.y; }
          else if (cy > PH) { y0 = -p.y; y1 = 0; }
          else { y0 = -p.y; y1 = PH - p.y; }
          yLo = Math.max(yLo, y0); yHi = Math.min(yHi, y1);
        }
      }
      if (xLo <= xHi) dx = Math.max(xLo, Math.min(xHi, dx));
      if (yLo <= yHi) dy = Math.max(yLo, Math.min(yHi, dy));
    }
    // v341: 记录本帧实际位移与全体一致性; v369: 逐件不再各自钳制 (位移恒一致,
    //   uniform 恒 true, 字段保留供渲染路径判断)
    d.deltaX = dx; d.deltaY = dy; d.uniform = true;
    let firstAx: number | null = null, firstAy: number | null = null;
    for (const id of d.ids) {
      const o = d.objs.get(id); // v341: 预算映射, 原逐 id find 是 O(n²)
      const orig = d.orig.get(id);
      if (o && orig) {
        // 共享 delta 已按全部头/尾实时位置钳好 (v369), 逐件直接应用;
        // 滑条控制点整体同步平移 (否则只动头会把滑条拉变形)
        // v163: 关闭"限制物件在游玩区域内"时上方钳制块跳过, dx/dy 原样 → 物件可拖出游玩区
        const ax = dx, ay = dy;
        if (firstAx === null) { firstAx = ax; firstAy = ay; }
        else if (ax !== firstAx || ay !== firstAy) d.uniform = false;
        const changed = o.x !== orig.x + ax || o.y !== orig.y + ay;
        o.x = orig.x + ax;
        o.y = orig.y + ay;
        if (o.type === 'slider') {
          o.curvePoints?.forEach((pt, i) => {
            const c = orig.curve?.[i];
            if (c) { pt.x = c.x + ax; pt.y = c.y + ay; }
          });
          if (changed || ax || ay) env.invalidatePath(o.id);
        }
      }
    }
    // v145: 拖动中原地改坐标不经任何 emit, React 面板不刷新 — 通知选区订阅者 (间距面板实时更新)
    if (d.moved) env.emitSelection();
    d.lastP = p; // v613: 只记录已应用帧指针; mousemove 的 pending 不能提前覆盖反转重定位基准
    env.onAfter?.(__mt0);
  };
