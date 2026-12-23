// v64 多边形生成弹窗 (lazer PolygonGenerationPopover): 圆心固定游玩区中心 (256,192), 实时预览 + 参数记忆 + 一次 undo
import { useMemo, useState } from 'react';
import { store, useEditor } from '@/osu/store';
import { DraggableDialog, DraftNum, loadParams, saveParams, useSaveParamsOnClose } from '../DraggableDialog';
import { ConversionActions, ConversionRow } from './ConversionControls';
import { useConversionPreview } from './useConversionPreview';
import { UiAutoControl, UiAutoText } from '../uiLayout/UiControl'; // v533
import { computePolygon, DEFAULT_POLYGON_DIALOG_PARAMS, POLYGON_LIMITS as L, type PolygonParams } from '@/osu/convert/polygon';
import { useT } from '@/i18n';

// v657: 行布局统一使用 ConversionRow。
export function PolygonDialog() {
  useEditor();
  const t = useT();
  const bm = store.beatmap;
  const [params, setParams] = useState<PolygonParams>(() => {
    const p = loadParams('polygon', DEFAULT_POLYGON_DIALOG_PARAMS); // v690: 默认输出多边形滑条
    // 首个物件 newCombo 跟随当前选区 NC 状态 (lazer 绑定 SelectionNewComboState)
    p.newCombo = !!bm && store.selected.size > 0
      && bm.hitObjects.filter(o => store.selected.has(o.id)).every(o => !!o.newCombo);
    return p;
  });
  useSaveParamsOnClose('polygon', params); // v242: 关窗 (含取消/X) 也保存

  const result = useMemo(
    () => (bm ? computePolygon(bm, store.currentTime, store.beatSnap, params) : { objects: [], outOfBounds: false, startTime: 0 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, params, store.currentTime, store.beatSnap],
  );
  useConversionPreview(result.objects.length ? { hideIds: [], objects: result.objects } : null, [result]);

  if (!bm) return null;
  const upd = (patch: Partial<PolygonParams>) => setParams(p => ({ ...p, ...patch }));

  return (
    <DraggableDialog title={t('convert.polygon_title', 'Polygon Generation')} testid="polygon" onClose={() => store.closeConversion()}>
      {/* v690: 输出类型 — 多边形滑条 (闭合, 回到首点; 支持 n 角星走法) 或原版单点串 */}
      <ConversionRow label={t('convert.polygon_output', 'Output')}>
        <label className="flex items-center gap-1 cursor-pointer select-none">
          <UiAutoControl localId="output-slider"><input type="radio" name="polygon-output" checked={!!params.slider} data-conv="output-slider"
            onChange={() => upd({ slider: true })} /></UiAutoControl>
          <UiAutoText localId="output-slider" textKey="convert.polygon_output_slider">Polygon slider</UiAutoText>
        </label>
        <label className="flex items-center gap-1 cursor-pointer select-none">
          <UiAutoControl localId="output-circles"><input type="radio" name="polygon-output" checked={!params.slider} data-conv="output-circles"
            onChange={() => upd({ slider: false })} /></UiAutoControl>
          <UiAutoText localId="output-circles" textKey="convert.polygon_output_circles">Hit circles</UiAutoText>
        </label>
      </ConversionRow>
      <ConversionRow label={t('convert.polygon_vertices', 'Vertices')}>
        <DraftNum value={params.vertices} testid="vertices" min={L.vertices[0]} max={L.vertices[1]}
          set={v => upd({ vertices: Math.round(v) })} />
        <span className="text-white/40">{L.vertices[0]}–{L.vertices[1]}</span>
      </ConversionRow>
      <ConversionRow label={t('convert.polygon_repeats', 'Repeats')}>
        <DraftNum value={params.repeats} testid="repeats" min={L.repeats[0]} max={L.repeats[1]}
          set={v => upd({ repeats: Math.round(v) })} />
        <span className="text-white/40">{L.repeats[0]}–{L.repeats[1]}</span>
      </ConversionRow>
      <ConversionRow label={t('convert.polygon_offset_angle', 'Start angle °')}>
        <DraftNum value={params.offsetAngle} testid="offsetAngle" min={L.offsetAngle[0]} max={L.offsetAngle[1]}
          set={v => upd({ offsetAngle: Math.round(v) })} />
        <span className="text-white/40">{L.offsetAngle[0]}–{L.offsetAngle[1]}</span>
      </ConversionRow>
      <ConversionRow label={t('convert.polygon_distance_snap', 'Distance multiplier')}>
        <DraftNum value={params.distanceSnap} testid="distanceSnap" min={L.distanceSnap[0]} max={L.distanceSnap[1]} step={0.1}
          set={v => upd({ distanceSnap: Math.round(v * 10) / 10 })} />
        <span className="text-white/40">{L.distanceSnap[0]}–{L.distanceSnap[1]} {t('convert.polygon_ds_hint', '(same as Distance Snap 1x)')}</span>
      </ConversionRow>
      <ConversionRow label={t('convert.polygon_star', 'N-pointed star')}>
        <label className="flex items-center gap-1 cursor-pointer select-none">
          <UiAutoControl localId="star"><input type="checkbox" checked={params.star} data-conv="star"
            onChange={e => upd({ star: e.target.checked })} /></UiAutoControl>
          <UiAutoText localId="star" textKey="convert.polygon_star_hint">All vertices on the outer circle, connected every other point</UiAutoText>
        </label>
      </ConversionRow>
      {params.star && (
        <ConversionRow label={t('convert.polygon_star_step', 'Star step')}>
          <DraftNum value={params.starStep} testid="starStep" min={L.starStep[0]} max={L.starStep[1]}
            set={v => upd({ starStep: Math.round(v) })} />
          <span className="text-white/40">{t('convert.polygon_star_step_hint', '1 = every other vertex, 2 = every third vertex')}</span>
        </ConversionRow>
      )}
      <ConversionRow label={t('convert.polygon_new_combo', 'New Combo')}>
        <UiAutoControl localId="new-combo"><input type="checkbox" checked={params.newCombo} data-conv="newCombo"
          onChange={e => upd({ newCombo: e.target.checked })} /></UiAutoControl>
        <span className="text-white/40"><UiAutoText localId="new-combo" textKey="convert.polygon_first_only">First object only</UiAutoText></span>
      </ConversionRow>
      <div className="text-white/40">
        {params.slider
          ? t('convert.polygon_summary_slider', 'Start {time}ms · center (256,192) · will create 1 polygon slider ({n} vertices)', { time: result.startTime, n: Math.round(params.vertices) * Math.round(params.repeats) })
          : t('convert.polygon_summary', 'Start {time}ms · center (256,192) · will create {n} Hit Circles', { time: result.startTime, n: params.vertices * params.repeats })}
      </div>
      {/* v395: 顶点出游玩区照常生成, 原红色拦截提示移除 */}
      <ConversionActions applyKey="convert.create" applyText="Create"
        onApply={() => { saveParams('polygon', params); store.applyConversion([], result.objects); }}
        disabled={!result.objects.length} />
    </DraggableDialog>
  );
}
