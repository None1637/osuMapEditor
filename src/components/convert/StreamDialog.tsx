// F1 参数窗口: 滑条转连打 (实时预览 + 参数持久化)
import { useMemo, useState } from 'react';
import { store, useEditor } from '@/osu/store';
import { DraggableDialog, DraftNum, loadParams, saveParams, useSaveParamsOnClose } from '../DraggableDialog';
import { ConversionActions, ConversionRow } from './ConversionControls';
import { useConversionPreview } from './useConversionPreview';
import { UiAutoControl, UiAutoText } from '../uiLayout/UiControl'; // v533
import { computeStream, DEFAULT_STREAM_PARAMS, migrateStreamParams, type StreamParams } from '@/osu/convert/stream';
import { useT } from '@/i18n';

// v41: 间距改节拍下拉框 (与节拍吸附同一组分母)
const SPACINGS: [number, string][] = [1, 2, 3, 4, 6, 8, 12, 16].map(n => [1 / n, `1/${n}`]);

// v657: 行布局统一使用 ConversionRow，继续保持模块级组件身份。
/** 载入参数: v398 迁移遗留曲线值 (equal/linear/bell/bellInv/expo) 到自定义间距模型 */
function loadStreamParams(): StreamParams {
  const p = migrateStreamParams(loadParams('stream', DEFAULT_STREAM_PARAMS));
  // v729: 指数底数不再作为用户参数 (调整后变化很小/与倍率 100% 时完全无效), 加载时归一到线性;
  //   镜像重复在重复次数 1 时无意义, 一并归一为关闭.
  return { ...p, expoBase: 1, mirrorRepeat: p.repeats > 1 ? p.mirrorRepeat : false };
}

export function StreamDialog() {
  useEditor();
  const t = useT();
  const [params, setParams] = useState<StreamParams>(loadStreamParams);
  useSaveParamsOnClose('stream', params); // v242: 关窗 (含取消/X) 也保存
  const bm = store.beatmap;
  // v700: 实时预览 — 源滑条锚点/时间/长度被原地拖动时引用不变，旧 sliders memo 不失效；
  //   每次渲染取当前选中滑条内容签名，签名变则返回新数组，result/preview 跟着重算。
  const selectedSliders = bm ? bm.hitObjects.filter(o => store.selected.has(o.id) && o.type === 'slider') : [];
  const sourceSig = selectedSliders.map(o => JSON.stringify(o)).join('|');
  const sliders = useMemo(
    () => selectedSliders,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, store.conversionDialog, store.historySeq, sourceSig], // v476: historySeq — undo/redo 后 bm 引用不变; v700: sourceSig — 源滑条原地修改也刷新
  );

  // 实时预览: 参数/选区变化即重算 (预览物件 id 每次重算会变, 没关系 — 渲染层不按 id 缓存圆)
  const result = useMemo(
    () => (bm && sliders.length ? computeStream(bm, sliders, params) : []),
    [bm, sliders, params],
  );
  useConversionPreview(result.length ? { hideIds: sliders.map(s => s.id), objects: result } : null, [result, sliders]);

  if (!bm) return null;
  const upd = (patch: Partial<StreamParams>) => setParams(p => ({ ...p, ...patch }));

  return (
    <DraggableDialog title={t('convert.stream_title', 'Slider to Stream ({n} sliders)', { n: sliders.length })} testid="stream" onClose={() => store.closeConversion()}>
      <ConversionRow label={t('convert.stream_method', 'Method')}>
        {([['spacing', 'convert.stream_mode_spacing', 'By spacing'], ['count', 'convert.stream_mode_count', 'By count']] as const).map(([m, textKey, label]) => (
          <label key={m} className="flex items-center gap-0.5">
            <UiAutoControl localId={`mode-${m}`}><input type="radio" name="stream-mode" checked={params.mode === m} data-conv={`mode-${m}`} onChange={() => upd({ mode: m })} /></UiAutoControl>
            <UiAutoText localId={`mode-${m}`} textKey={textKey}>{label}</UiAutoText>
          </label>
        ))}
      </ConversionRow>
      {params.mode === 'count' && (
        <ConversionRow label={t('convert.stream_count', 'Count')}><DraftNum value={params.count} set={v => upd({ count: Math.max(1, Math.round(v)) })} testid="count" min={1} /></ConversionRow>
      )}
      {/* v42: 两种模式都有间距 (拍) — 按间距 = 生成间隔; 按数量 = 时间吸附到此节拍网格 */}
      <ConversionRow label={t('convert.stream_spacing', 'Spacing (beats)')}>
        <UiAutoControl localId="spacing"><select value={String(params.spacingBeats)} data-conv="spacing"
          onChange={e => upd({ spacingBeats: parseFloat(e.target.value) })}
          className="bg-black/40 border border-white/15 rounded px-1 py-0.5 text-white">
          {SPACINGS.map(([v, label]) => <option key={label} value={String(v)}>{label}</option>)}
          {/* 遗留持久化值不在列表时兜底显示, 避免 select 显示错位 */}
          {!SPACINGS.some(([v]) => Math.abs(v - params.spacingBeats) < 1e-9) &&
            <option value={String(params.spacingBeats)}>{params.spacingBeats}</option>}
        </select></UiAutoControl>
        {params.mode === 'count' && <span className="text-white/40">{t('convert.stream_snap_hint', 'Time snaps to grid')}</span>}
      </ConversionRow>
      {/* v398: 自定义连打间距 — 不勾 = 固定间距; 勾选后出 指数底数/倍率/重复次数+镜像重复 三项 */}
      <ConversionRow label={t('convert.stream_curve', 'Spacing curve')}>
        <label className="flex items-center gap-1 cursor-pointer select-none">
          <UiAutoControl localId="custom-spacing"><input type="checkbox" checked={params.customSpacing} data-conv="custom-spacing"
            onChange={e => upd({ customSpacing: e.target.checked })} /></UiAutoControl>
          <UiAutoText localId="custom-spacing" textKey="convert.stream_custom_spacing">Custom stream spacing</UiAutoText>
        </label>
        {!params.customSpacing && <span className="text-white/40">{t('convert.stream_fixed_hint', 'Unchecked = fixed spacing')}</span>}
      </ConversionRow>
      {params.customSpacing && (
        <ConversionRow label={t('convert.stream_ramp_percent', 'End spacing (%)')}>
          {/* 倍率 1~2000%, 正反方向调节精度相同 (step 恒 1) */}
          <DraftNum value={params.rampPercent} set={v => upd({ rampPercent: Math.max(1, Math.min(2000, v)) })} testid="ramp-percent" min={1} max={2000} />
          <span className="text-white/40">100→{params.rampPercent}% ({params.rampPercent < 100 ? t('convert.stream_denser', 'denser') : params.rampPercent > 100 ? t('convert.stream_sparser', 'sparser') : t('convert.stream_unchanged', 'unchanged')})</span>
        </ConversionRow>
      )}
      {params.customSpacing && (
        <div className="text-white/35" data-conv="stream-ramp-hint">
          {t('convert.stream_ramp_hint', '100% = equal spacing; below 100% gets denser toward the end; above 100% gets sparser toward the end')}
        </div>
      )}
      {params.customSpacing && (
        <ConversionRow label={t('convert.stream_repeats', 'Repeats')}>
          <DraftNum value={params.repeats} set={v => {
            const repeats = Math.max(1, Math.min(16, Math.round(v)));
            upd(repeats <= 1 ? { repeats, mirrorRepeat: false } : { repeats });
          }} testid="repeats" min={1} max={16} />
          <label className="flex items-center gap-1 cursor-pointer select-none">
            <UiAutoControl localId="mirror-repeat"><input type="checkbox" checked={params.mirrorRepeat} data-conv="mirror-repeat"
              disabled={Math.max(1, Math.round(params.repeats)) <= 1}
              title={t('convert.stream_mirror_need_repeats', 'Needs at least 2 repeats')}
              onChange={e => upd({ mirrorRepeat: e.target.checked })} /></UiAutoControl>
            <UiAutoText localId="mirror-repeat" textKey="convert.stream_mirror">Mirror repeat</UiAutoText>
          </label>
        </ConversionRow>
      )}
      <div className="text-white/40">{t('convert.stream_summary', 'Will create {n} Hit Circles (preview shown on Playfield)', { n: result.length })}</div>
      <ConversionActions onApply={() => { saveParams('stream', params); store.applyConversion(sliders.map(s => s.id), result); }}
        disabled={!result.length} />
    </DraggableDialog>
  );
}
