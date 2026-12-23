// F2 参数窗口: 滑条等时间拆分 (实时预览 + 参数持久化, 照 StreamDialog 模式)
import { useMemo, useState } from 'react';
import { store, useEditor } from '@/osu/store';
import { DraggableDialog, DraftNum, loadParams, saveParams, useSaveParamsOnClose } from '../DraggableDialog';
import { ConversionActions, ConversionRow } from './ConversionControls';
import { useConversionPreview } from './useConversionPreview';
import { computeSplit, DEFAULT_SPLIT_PARAMS, type SplitParams } from '@/osu/convert/split';
import { useT } from '@/i18n';

// v657: 行布局统一使用 ConversionRow，继续保持模块级组件身份。
export function SplitDialog() {
  useEditor();
  const t = useT();
  const [params, setParams] = useState<SplitParams>(() => loadParams('split', DEFAULT_SPLIT_PARAMS));
  useSaveParamsOnClose('split', params); // v242: 关窗 (含取消/X) 也保存
  const bm = store.beatmap;
  // 仅单选滑条时可用 (Inspector 只在单选滑条时给入口; 这里兜底校验)
  // v700: 实时预览 — 源滑条被原地修改时引用不变；内容签名变则返回新的 slider → result/preview 重算。
  const selectedSliders = bm ? bm.hitObjects.filter(o => store.selected.has(o.id) && o.type === 'slider') : [];
  const sourceSig = selectedSliders.length === 1 ? JSON.stringify(selectedSliders[0]) : `count=${selectedSliders.length}:${selectedSliders.map(o => o.id).join(',')}`;
  const slider = useMemo(() => {
    if (!bm) return null;
    return selectedSliders.length === 1 ? selectedSliders[0] : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bm, store.conversionDialog, store.historySeq, sourceSig]); // v476: historySeq — undo/redo 后 bm 引用不变; v700: sourceSig — 源滑条原地修改也刷新

  // 实时预览: 参数/选区变化即重算; 非法参数不生成预览
  // v346: 「未选滑条」提示在渲染期 t() (语言切换即时生效), 不塞进 useMemo 缓存
  const result = useMemo(
    () => (bm && slider ? computeSplit(bm, slider, params) : { objects: [], error: undefined }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, slider, params, sourceSig], // v700: 源滑条原地修改时 slider 引用不变 → 仍须靠内容签名触发 result 重算
  );
  const error = result.error ?? (slider ? undefined : t('convert.split_select_one', 'Please select a single slider'));
  useConversionPreview(slider && result.objects.length ? { hideIds: [slider.id], objects: result.objects } : null, [result, slider]);

  if (!bm) return null;
  const upd = (patch: Partial<SplitParams>) => setParams(p => ({ ...p, ...patch }));

  return (
    <DraggableDialog title={t('convert.split_title', 'Split Slider (equal time)')} testid="split" onClose={() => store.closeConversion()}>
      <ConversionRow labelClass="w-20" label={t('convert.split_count', 'Split count')}>
        <DraftNum value={params.count} set={v => upd({ count: Math.round(v) })} testid="count" min={2} max={64} />
        <span className="text-white/40">{t('convert.split_count_hint', '2–64 segments, equal path length')}</span>
      </ConversionRow>
      <ConversionRow labelClass="w-20" label={t('convert.split_time_gap', 'Time gap ms')}>
        <DraftNum value={params.timeGap} set={v => upd({ timeGap: Math.max(0, v) })} testid="time-gap" min={0} />
        <span className="text-white/40">{t('convert.split_time_gap_hint', '0 = end-to-start')}</span>
      </ConversionRow>
      <ConversionRow labelClass="w-20" label={t('convert.split_dist_gap', 'Distance gap px')}>
        <DraftNum value={params.distGap} set={v => upd({ distGap: Math.max(0, v) })} testid="dist-gap" min={0} />
        <span className="text-white/40">{t('convert.split_dist_gap_hint', '0 = no gap on path')}</span>
      </ConversionRow>
      {error
        ? <div className="text-red-300" data-conv="error">{error}</div>
        : <div className="text-white/40">{t('convert.split_summary', 'Will create {n} slider segments (preview shown on Playfield)', { n: result.objects.length })}</div>}
      <ConversionActions onApply={() => { if (!slider) return; saveParams('split', params); store.applyConversion([slider.id], result.objects); }}
        disabled={!slider || !result.objects.length} />
    </DraggableDialog>
  );
}
