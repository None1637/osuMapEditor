// v690: 「在选中滑条控制点后插入图形」弹窗 — 选中滑条上的一个点后，插入正圆弧 / 正多边形环。
// v700/v701/v704: 尺寸来源与单点替换经历多轮调整。
// v719: 圆弧与正多边形统一为「选中两个锚点才生效」; 红锚点重复对算一个锚点, A/B 按路径排序并替换 A→B 段。
// v723:
//   - 打开窗口时先捕获 A/B 目标, 再立即 clearNodeSelection 解锁 Alt 选区 (之后应用前/后也清), 新图形节点不再整组平行移动;
//   - 圆弧改为经过 A、中间红点 M、B 的三点圆弧; 预览中的 M 画成可拖拽红色手柄, 拖动实时改变圆弧大小/弧度 (AB 不再强制为直径);
//   - 默认 M 仍在半圆弧顶点 (与旧行为一致), 拖动后预览和最终结果都使用用户选择的 M。
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { store, useEditor } from '@/osu/store';
import type { Vec2 } from '@/osu/parser';
import { DraggableDialog, DraftNum, loadParams, saveParams, useSaveParamsOnClose } from '../DraggableDialog';
import { ConversionActions, ConversionRow } from './ConversionControls';
import { useConversionPreview } from './useConversionPreview';
import { UiAutoControl } from '../uiLayout/UiControl';
import {
  DEFAULT_SHAPE_GEN_PARAMS, SHAPE_GEN_LIMITS as L, generateShapeBetweenAnchors, shapeAnchorGroupsForSelection, shapeAnchorPairLength,
  type ShapeGenError, type ShapeKind, type ShapeGenParams,
} from '@/osu/convert/shapeGen';
import { useT } from '@/i18n';
import { clientToOsu, osuToClientPoint } from '@/osu/playfieldView';
import { uiZoom, zoomRect } from '@/osu/uiZoom';
import { computeStackOffsets } from '@/osu/stacking';

export function ShapeGenDialog() {
  useEditor();
  const t = useT();
  const bm = store.beatmap;
  const [params, setParams] = useState<ShapeGenParams>(() => loadParams('shapeGen', DEFAULT_SHAPE_GEN_PARAMS));
  useSaveParamsOnClose('shapeGen', params);

  // v723: 打开时捕获唯一滑条与节点选区, 随后立即解锁旧 Alt 选区; 窗口开着时不再跟随 store.selectedNodes 变化
  const [target] = useState<{ id: number; indices: number[] } | null>(() => {
    if (!bm || store.selectedNodes.size !== 1) return null;
    const [id, set] = [...store.selectedNodes.entries()][0];
    const o = bm.hitObjects.find(x => x.id === id);
    if (!o || o.type !== 'slider' || !set.size) return null;
    return { id, indices: [...set].sort((a, b) => a - b) };
  });
  useEffect(() => {
    if (store.selectedNodes.size) store.clearNodeSelection();
  }, []);
  const slider = bm && target ? (bm.hitObjects.find(x => x.id === target.id && x.type === 'slider') ?? null) : null;
  const selectedIndices = target?.indices ?? [];
  // v719: 红锚点重复对 (两个下标) 算同一个锚点; 必须恰好选中两个锚点组
  const anchorGroups = slider ? shapeAnchorGroupsForSelection(slider, selectedIndices) : [];
  const pair: [number, number] | null = anchorGroups.length === 2
    ? [anchorGroups[0].indices[0], anchorGroups[1].indices[0]] : null;
  const firstIdx = pair ? pair[0] : null;
  const secondIdx = pair ? pair[1] : null;
  const ready = !!slider && pair !== null;
  const distance = slider && pair ? shapeAnchorPairLength(slider, pair[0], pair[1]) : null;
  const aPoint = anchorGroups[0]?.point ?? null;
  const bPoint = anchorGroups[1]?.point ?? null;

  // v723: 圆弧中间红点相对 A→B 的位置 (u 沿 AB 比例, v 以 AB 长度为单位的法线偏移; v=0.5 即默认半圆顶点)
  const [arcRel, setArcRel] = useState<{ u: number; v: number }>(() => ({
    u: 0.5, v: (params.direction === -1 ? -1 : 1) * 0.5,
  }));
  let arcMidPoint: Vec2 | null = null;
  if (aPoint && bPoint) {
    const dx = bPoint.x - aPoint.x, dy = bPoint.y - aPoint.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-9) {
      const nx = dy / len, ny = -dx / len;
      arcMidPoint = {
        x: aPoint.x + arcRel.u * dx + arcRel.v * len * nx,
        y: aPoint.y + arcRel.u * dy + arcRel.v * len * ny,
      };
    }
  }
  const arcMidX = params.kind === 'arc' ? arcMidPoint?.x ?? null : null;
  const arcMidY = params.kind === 'arc' ? arcMidPoint?.y ?? null : null;

  // v700: 源物件原地修改 (拖锚点/控制点) 时引用不变；用内容签名驱动重算 (预览 emit 不改源物件，不会循环)
  const sourceSig = slider ? JSON.stringify(slider) : '';
  const result = useMemo(
    () => {
      if (!slider || firstIdx === null || secondIdx === null) return null;
      if (params.kind === 'arc') {
        return generateShapeBetweenAnchors(slider, firstIdx, secondIdx, params, {
          arcMid: arcMidX !== null && arcMidY !== null ? { x: arcMidX, y: arcMidY } : undefined,
        });
      }
      return generateShapeBetweenAnchors(slider, firstIdx, secondIdx, params);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, slider, firstIdx, secondIdx, params, sourceSig, arcMidX, arcMidY],
  );
  const previewObject = result?.object ?? null;
  useConversionPreview(slider && previewObject ? { hideIds: [slider.id], objects: [previewObject] } : null, [previewObject]);

  // v723: 固定定位的预览中间红点手柄 — 画布在 App 其他位置, 这里按真实 client 坐标覆盖在其上
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const [, setLayoutTick] = useState(0);
  useEffect(() => {
    const pick = () => {
      const c = [...document.querySelectorAll('canvas')].find(el => el.className.includes('cursor-crosshair')) as HTMLCanvasElement | undefined;
      setCanvasEl(c ?? null);
      setLayoutTick(n => n + 1);
    };
    pick();
    window.addEventListener('resize', pick);
    return () => window.removeEventListener('resize', pick);
  }, []);
  const arcDragRef = useRef<number | null>(null);
  if (!bm) return null;

  const stackOffsetForHandle = () => (slider ? computeStackOffsets(bm).get(slider.id) : undefined);
  let arcHandleClient: { x: number; y: number } | null = null;
  if (canvasEl && arcMidPoint && ready && params.kind === 'arc') {
    const off = stackOffsetForHandle();
    arcHandleClient = osuToClientPoint({ x: arcMidPoint.x + (off?.dx ?? 0), y: arcMidPoint.y + (off?.dy ?? 0) }, zoomRect(canvasEl));
  }

  const arcHandleDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    arcDragRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const arcHandleMove = (e: ReactPointerEvent) => {
    if (arcDragRef.current !== e.pointerId || !canvasEl || !aPoint || !bPoint) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = zoomRect(canvasEl);
    const off = stackOffsetForHandle();
    const p = clientToOsu({ clientX: e.clientX, clientY: e.clientY }, rect);
    const mx = p.x - (off?.dx ?? 0), my = p.y - (off?.dy ?? 0);
    const dx = bPoint.x - aPoint.x, dy = bPoint.y - aPoint.y;
    const len2 = dx * dx + dy * dy;
    if (!(len2 > 1e-9)) return;
    const len = Math.sqrt(len2);
    const nx = dy / len, ny = -dx / len;
    setArcRel({
      u: ((mx - aPoint.x) * dx + (my - aPoint.y) * dy) / len2,
      v: ((mx - aPoint.x) * nx + (my - aPoint.y) * ny) / len,
    });
  };
  const arcHandleUp = (e: ReactPointerEvent) => {
    if (arcDragRef.current !== e.pointerId) return;
    arcDragRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* 会话已结束 */ }
  };

  const upd = (patch: Partial<ShapeGenParams>) => setParams(p => ({ ...p, ...patch }));
  const errMsg = (error: ShapeGenError): string => {
    switch (error) {
      case 'invalid_node': return t('convert.shape_err_node', 'Select exactly two anchors on the same slider first (red anchor pairs count as one anchor)');
      case 'bspline': return t('convert.shape_err_bspline', 'B-spline (B4) sliders are not supported yet — convert to Bezier (B) first');
      case 'no_path': return t('convert.shape_err_no_path', 'The slider path is invalid');
      case 'degenerate': return t('convert.shape_err_degenerate', 'No travel direction at the selected point');
      case 'invalid_params': return t('convert.shape_err_params', 'Invalid shape parameters');
      default: return t('convert.shape_err_shape', 'Could not generate this shape');
    }
  };

  return (
    <>
      <DraggableDialog title={t('convert.shape_title', 'Generate Shape Between Selected Anchors')} testid="shapeGen" width={410} onClose={() => store.closeConversion()}>
        {/* v704/v719: 图形类型始终可选 — 先选两个锚点再打开时仍能从圆弧切到多边形 */}
        <ConversionRow label={t('convert.shape_kind', 'Shape')}>
          <UiAutoControl localId="kind"><select value={params.kind} data-conv="shape-kind"
            onChange={e => upd({ kind: e.target.value as ShapeKind })}
            className="bg-black/40 border border-white/15 rounded px-1 py-0.5 text-white">
            <option value="arc">{t('convert.shape_arc', 'Circular arc (adjustable middle point)')}</option>
            <option value="polygon">{t('convert.shape_polygon', 'Regular polygon')}</option>
          </select></UiAutoControl>
        </ConversionRow>
        {!ready ? (
          <div className="text-amber-300/90" data-conv="shape-need-two">
            {t('convert.shape_need_two_nodes', 'Select exactly two anchors on the same slider first (Alt+click both; a red anchor pair counts as one anchor), then reopen this window')}
          </div>
        ) : (
          <>
            <ConversionRow label={t('convert.shape_selection', 'Selected')}>
              <span className="text-white tabular-nums" data-conv="shape-anchor-count">{anchorGroups.length} / 2</span>
              {distance !== null && (
                <span className="text-white tabular-nums" data-conv="shape-edge-distance">{distance.toFixed(2)} px</span>
              )}
              <span className="text-white/40">{params.kind === 'arc'
                ? t('convert.shape_edge_as_diameter', '= initial semicircle diameter (radius {r} px; drag the middle red point to change it)', { r: ((distance ?? 0) / 2).toFixed(2) })
                : t('convert.shape_edge_as_side', '= one side length of the generated shape')}</span>
            </ConversionRow>
            <div className="text-white/40" data-conv="shape-anchor-order">
              {t('convert.shape_anchor_order', 'A → B along the path: ({ax}, {ay}) → ({bx}, {by})', {
                ax: anchorGroups[0].point.x, ay: anchorGroups[0].point.y,
                bx: anchorGroups[1].point.x, by: anchorGroups[1].point.y,
              })}
            </div>
            <ConversionRow label={t('convert.shape_dir', 'Turn')}>
              <UiAutoControl localId="direction"><select value={String(params.direction)} data-conv="shape-direction"
                onChange={e => {
                  const dir: 1 | -1 = Number(e.target.value) === -1 ? -1 : 1;
                  setArcRel(r => ({ u: r.u, v: -r.v })); // v723: 切换转向时把当前弧中点镜像到另一侧
                  upd({ direction: dir });
                }}
                className="bg-black/40 border border-white/15 rounded px-1 py-0.5 text-white">
                <option value="1">{t('convert.shape_dir_cw', 'Clockwise (turn right)')}</option>
                <option value="-1">{t('convert.shape_dir_ccw', 'Counter-clockwise (turn left)')}</option>
              </select></UiAutoControl>
            </ConversionRow>
            {params.kind === 'polygon' && (
              <>
                <ConversionRow label={t('convert.shape_sides', 'Sides')}>
                  <DraftNum value={params.sides} testid="shape-sides" min={L.sides[0]} max={L.sides[1]} step={1}
                    set={v => upd({ sides: Math.round(v) })} />
                  <span className="text-white/40">{L.sides[0]}–{L.sides[1]}</span>
                </ConversionRow>
                <ConversionRow label={t('convert.polygon_star', 'N-pointed star')}>
                  <label className="flex items-center gap-1 cursor-pointer select-none">
                    <UiAutoControl localId="shape-star"><input type="checkbox" checked={params.star} data-conv="shape-star"
                      onChange={e => upd({ star: e.target.checked })} /></UiAutoControl>
                    <span className="text-white/40">{t('convert.polygon_star_hint', 'All vertices on the outer circle, connected every other point')}</span>
                  </label>
                </ConversionRow>
                {params.star && (
                  <ConversionRow label={t('convert.polygon_star_step', 'Star step')}>
                    <DraftNum value={params.starStep} testid="shape-star-step" min={L.starStep[0]} max={L.starStep[1]} step={1}
                      set={v => upd({ starStep: Math.round(v) })} />
                    <span className="text-white/40">{t('convert.polygon_star_step_hint', '1 = every other vertex, 2 = every third vertex')}</span>
                  </ConversionRow>
                )}
              </>
            )}
            <div className="text-white/45">
              {params.kind === 'arc'
                ? t('convert.shape_arc_hint', 'Replaces the whole slider path between the two selected anchors A and B with a circular arc. By default it is a semicircle whose diameter is AB (Turn picks the side); drag the middle red point to change the arc size/curvature. AB is not forced to be the diameter. Intermediate anchors and segments between A and B are replaced; the prefix before A and suffix after B stay.')
                : t('convert.shape_polygon_hint', 'Replaces the whole slider path between the two selected anchors A and B with the other n−1 sides of a regular polygon whose closing side is AB (Turn picks the side). Intermediate anchors and segments between A and B are replaced; the prefix before A and suffix after B stay.')}
            </div>
            {params.kind === 'arc' && (
              <div className="text-white/40" data-conv="shape-arc-mid-hint">
                {t('convert.shape_arc_mid_hint', 'Drag the middle red point to adjust the arc size')}
              </div>
            )}
            {result?.error && <div className="text-red-300" data-conv="shape-error">{errMsg(result.error)}</div>}
            {result?.object && (
              <div className="text-white/40" data-conv="shape-summary">
                {t('convert.shape_summary', 'Replaces the selected A→B section; {n} control points are added to the path while the original prefix and suffix stay.', { n: result.insertedPoints })}
              </div>
            )}
            <ConversionActions onApply={() => {
              if (!slider || !result?.object) return;
              saveParams('shapeGen', params);
              store.clearNodeSelection(); // v723: 应用前先解锁 Alt 选区
              store.applyConversion([slider.id], [result.object]);
              store.clearNodeSelection(); // v719: 应用后旧选区也不残留, 新红锚点都能单独拖动
            }} disabled={!result?.object} />
          </>
        )}
      </DraggableDialog>
      {arcHandleClient && (
        <div
          data-shape-arc-handle
          data-arc-mid-x={arcMidPoint!.x}
          data-arc-mid-y={arcMidPoint!.y}
          title={t('convert.shape_arc_mid_hint', 'Drag the middle red point to adjust the arc size')}
          className="fixed z-[60] w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.55)] cursor-grab active:cursor-grabbing touch-none"
          style={{ left: arcHandleClient.x, top: arcHandleClient.y, zoom: 1 / uiZoom() }} /* v723: 抵消全局 zoom, 与画布视觉 client 坐标对齐 */
          onPointerDown={arcHandleDown}
          onPointerMove={arcHandleMove}
          onPointerUp={arcHandleUp}
          onPointerCancel={arcHandleUp}
        />
      )}
    </>
  );
}
