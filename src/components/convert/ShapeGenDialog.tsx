// v690: 「在选中滑条控制点后插入图形」弹窗 — 选中滑条上的一个点后，插入正圆弧 / 正多边形环。
// v700/v701/v704: 尺寸来源与单点替换经历多轮调整。
// v719: 圆弧与正多边形统一为「选中两个锚点才生效」:
//   - 红锚点重复对/同坐标控制点归为同一个锚点 (shapeAnchorGroupsForSelection), 不再因选中 4 个下标而失败;
//   - 两个选中点按路径顺序取 A 在前、B 在后, 用 generateShapeBetweenAnchors 替换 A→B 之间的既有滑条段;
//   - 圆弧 = 以 AB 为直径的半圆弧; 正多边形 = 以 AB 为一边, 路径沿其余 n-1 条边从 A 回到 B;
//   - 结果不再保留旧的单点手动半径 / 整圆环 / 旋转分支。
//   源物件内容签名驱动 useMemo，同一窗口开着拖节点/改锚点预览即时重算。
import { useMemo, useState } from 'react';
import { store, useEditor } from '@/osu/store';
import type { HitObject } from '@/osu/parser';
import { DraggableDialog, DraftNum, loadParams, saveParams, useSaveParamsOnClose } from '../DraggableDialog';
import { ConversionActions, ConversionRow } from './ConversionControls';
import { useConversionPreview } from './useConversionPreview';
import { UiAutoControl } from '../uiLayout/UiControl';
import {
  DEFAULT_SHAPE_GEN_PARAMS, SHAPE_GEN_LIMITS as L, generateShapeBetweenAnchors, shapeAnchorGroupsForSelection, shapeAnchorPairLength,
  type ShapeGenError, type ShapeKind, type ShapeGenParams,
} from '@/osu/convert/shapeGen';
import { useT } from '@/i18n';

export function ShapeGenDialog() {
  useEditor();
  const t = useT();
  const bm = store.beatmap;
  const [params, setParams] = useState<ShapeGenParams>(() => loadParams('shapeGen', DEFAULT_SHAPE_GEN_PARAMS));
  useSaveParamsOnClose('shapeGen', params);

  // 节点选区 = 唯一的操作目标 (v265 节点选区可不并入物件选区, 所以直接看 selectedNodes)
  let slider: HitObject | null = null;
  let selectedIndices: number[] = [];
  if (bm && store.selectedNodes.size === 1) {
    const [id, set] = [...store.selectedNodes.entries()][0];
    const o = bm.hitObjects.find(x => x.id === id);
    if (o && o.type === 'slider') { slider = o; selectedIndices = [...set]; }
  }
  // v719: 红锚点重复对 (两个下标) 算同一个锚点; 必须恰好选中两个锚点组
  const anchorGroups = slider ? shapeAnchorGroupsForSelection(slider, selectedIndices) : [];
  const pair: [number, number] | null = anchorGroups.length === 2
    ? [anchorGroups[0].indices[0], anchorGroups[1].indices[0]] : null;
  const firstIdx = pair ? pair[0] : null;
  const secondIdx = pair ? pair[1] : null;
  const ready = !!slider && pair !== null;
  const distance = slider && pair ? shapeAnchorPairLength(slider, pair[0], pair[1]) : null;
  // v700: 源物件原地修改 (拖锚点/控制点) 时引用不变；用内容签名驱动重算 (预览 emit 不改源物件，不会循环)
  const sourceSig = slider ? JSON.stringify(slider) : '';
  const result = useMemo(
    () => {
      if (!slider || firstIdx === null || secondIdx === null) return null;
      return generateShapeBetweenAnchors(slider, firstIdx, secondIdx, params);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, slider, firstIdx, secondIdx, params, sourceSig],
  );
  const previewObject = result?.object ?? null;
  useConversionPreview(slider && previewObject ? { hideIds: [slider.id], objects: [previewObject] } : null, [previewObject]);
  if (!bm) return null;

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
    <DraggableDialog title={t('convert.shape_title', 'Generate Shape Between Selected Anchors')} testid="shapeGen" width={410} onClose={() => store.closeConversion()}>
      {/* v704/v719: 图形类型始终可选 — 先选两个锚点再打开时仍能从圆弧切到多边形 */}
      <ConversionRow label={t('convert.shape_kind', 'Shape')}>
        <UiAutoControl localId="kind"><select value={params.kind} data-conv="shape-kind"
          onChange={e => upd({ kind: e.target.value as ShapeKind })}
          className="bg-black/40 border border-white/15 rounded px-1 py-0.5 text-white">
          <option value="arc">{t('convert.shape_arc', 'Circular arc (semicircle on the A→B segment)')}</option>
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
              ? t('convert.shape_edge_as_diameter', '= semicircle diameter (radius {r} px)', { r: ((distance ?? 0) / 2).toFixed(2) })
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
              onChange={e => upd({ direction: Number(e.target.value) === -1 ? -1 : 1 })}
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
              ? t('convert.shape_arc_hint', 'Replaces the whole slider path between the two selected anchors A and B with a semicircle whose diameter is AB (Turn picks the side). Intermediate anchors and segments between A and B are replaced; the prefix before A and suffix after B stay.')
              : t('convert.shape_polygon_hint', 'Replaces the whole slider path between the two selected anchors A and B with the other n−1 sides of a regular polygon whose closing side is AB (Turn picks the side). Intermediate anchors and segments between A and B are replaced; the prefix before A and suffix after B stay.')}
          </div>
          {result?.error && <div className="text-red-300" data-conv="shape-error">{errMsg(result.error)}</div>}
          {result?.object && (
            <div className="text-white/40" data-conv="shape-summary">
              {t('convert.shape_summary', 'Replaces the selected A→B section; {n} control points are added to the path while the original prefix and suffix stay.', { n: result.insertedPoints })}
            </div>
          )}
          <ConversionActions onApply={() => {
            if (!slider || !result?.object) return;
            saveParams('shapeGen', params);
            store.applyConversion([slider.id], [result.object]);
            store.clearNodeSelection(); // v719: 旧选区清掉后, 三个红锚点都能直接单独拖动
          }} disabled={!result?.object} />
        </>
      )}
    </DraggableDialog>
  );
}
