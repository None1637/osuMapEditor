// v690: 「在选中点后插入图形」弹窗 — 选中滑条上的一个点后，插入回到该点的正圆弧环 / 正多边形环，
//   原滑条前后的所有锚点/控制点按顺序保留 (圆弧中间白点是大小控制点，应用后已选中可直接拖动)。
import { useMemo, useState } from 'react';
import { store, useEditor } from '@/osu/store';
import type { HitObject } from '@/osu/parser';
import { DraggableDialog, DraftNum, loadParams, saveParams, useSaveParamsOnClose } from '../DraggableDialog';
import { ConversionActions, ConversionRow } from './ConversionControls';
import { useConversionPreview } from './useConversionPreview';
import { UiAutoControl } from '../uiLayout/UiControl';
import {
  DEFAULT_SHAPE_GEN_PARAMS, SHAPE_GEN_LIMITS as L, generateShapeAfterNode,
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
  let nodeIndex: number | null = null;
  if (bm && store.selectedNodes.size === 1) {
    const [id, set] = [...store.selectedNodes.entries()][0];
    if (set.size === 1) {
      const o = bm.hitObjects.find(x => x.id === id);
      if (o && o.type === 'slider') { slider = o; nodeIndex = [...set][0]; }
    }
  }
  const result = useMemo(
    () => (slider && nodeIndex !== null ? generateShapeAfterNode(slider, nodeIndex, params) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, slider, nodeIndex, params],
  );
  const previewObject = result?.object ?? null;
  useConversionPreview(slider && previewObject ? { hideIds: [slider.id], objects: [previewObject] } : null, [previewObject]);
  if (!bm) return null;

  const upd = (patch: Partial<ShapeGenParams>) => setParams(p => ({ ...p, ...patch }));
  const errMsg = (error: ShapeGenError): string => {
    switch (error) {
      case 'invalid_node': return t('convert.shape_err_node', 'Select exactly one control point on the slider first');
      case 'bspline': return t('convert.shape_err_bspline', 'B-spline (B4) sliders are not supported yet — convert to Bezier (B) first');
      case 'no_path': return t('convert.shape_err_no_path', 'The slider path is invalid');
      case 'degenerate': return t('convert.shape_err_degenerate', 'No travel direction at the selected point');
      case 'invalid_params': return t('convert.shape_err_params', 'Invalid shape parameters');
      default: return t('convert.shape_err_shape', 'Could not generate this shape');
    }
  };

  return (
    <DraggableDialog title={t('convert.shape_title', 'Generate Shape After Selected Point')} testid="shapeGen" width={390} onClose={() => store.closeConversion()}>
      {(!slider || nodeIndex === null) ? (
        <div className="text-amber-300/90">
          {t('convert.shape_need_node', 'Select one control point on a slider first (Alt+click or click the point), then reopen this window')}
        </div>
      ) : (
        <>
          <ConversionRow label={t('convert.shape_kind', 'Shape')}>
            <UiAutoControl localId="kind"><select value={params.kind} data-conv="shape-kind"
              onChange={e => upd({ kind: e.target.value as ShapeKind })}
              className="bg-black/40 border border-white/15 rounded px-1 py-0.5 text-white">
              <option value="arc">{t('convert.shape_arc', 'Perfect arc (full circle loop)')}</option>
              <option value="polygon">{t('convert.shape_polygon', 'Regular polygon')}</option>
            </select></UiAutoControl>
          </ConversionRow>
          <ConversionRow label={t('convert.shape_radius', 'Radius (px)')}>
            <DraftNum value={params.radius} testid="shape-radius" min={L.radius[0]} max={L.radius[1]} step={1}
              set={v => upd({ radius: Math.round(v) })} />
            <span className="text-white/40">{L.radius[0]}–{L.radius[1]}</span>
          </ConversionRow>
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
          <ConversionRow label={t('convert.shape_rotate', 'Rotate °')}>
            <DraftNum value={params.rotate} testid="shape-rotate" min={L.rotate[0]} max={L.rotate[1]} step={5}
              set={v => upd({ rotate: Math.round(v) })} />
            <span className="text-white/40">0 = {t('convert.shape_rotate_hint', 'continue along the current travel direction')}</span>
          </ConversionRow>
          <div className="text-white/45">
            {params.kind === 'arc'
              ? t('convert.shape_arc_hint', 'Inserts a full circular loop back to the selected point; the white point opposite is the size handle (drag it after applying). All existing anchors before and after stay.')
              : t('convert.shape_polygon_hint', 'Inserts a closed regular polygon (or n-pointed star) back to the selected point; every original anchor before and after stays.')}
          </div>
          {result?.error && <div className="text-red-300">{errMsg(result.error)}</div>}
          {result?.object && (
            <div className="text-white/40">
              {t('convert.shape_summary', 'Inserts {n} control points after the selected point; original prefix and suffix are kept.', { n: result.insertedPoints })}
            </div>
          )}
          <ConversionActions onApply={() => {
            if (!slider || !result?.object) return;
            saveParams('shapeGen', params);
            const newId = result.object.id;
            store.applyConversion([slider.id], [result.object]);
            if (result.handleIndex !== null) store.setSelectedNodes([[newId, result.handleIndex]]);
          }} disabled={!result?.object} />
        </>
      )}
    </DraggableDialog>
  );
}
