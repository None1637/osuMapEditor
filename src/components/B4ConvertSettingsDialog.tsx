// v589: B4 转贝塞尔参数设置 (拟合容差与最高阶数)
// v712: 弹窗内编辑只改本地草稿; 点「应用」才写入全局设置并持久化, 关闭 (不应用) 丢弃草稿
import { useState } from 'react';
import { store, useEditor } from '@/osu/store';
import { b4ConvertSettings, setB4ConvertFitTolerance, setB4ConvertMaxDegree } from '@/osu/convert/convertB4';
import { DialogButton, DraggableDialog, DraftNum } from './DraggableDialog';
import { useT } from '@/i18n';

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center gap-2">
    <span className="w-24 text-white/50">{label}</span>
    {children}
  </div>
);

export function B4ConvertSettingsDialog() {
  useEditor();
  const t = useT();
  const [fitTolerance, setFitTolerance] = useState(() => b4ConvertSettings.fitTolerance);
  const [maxDegree, setMaxDegree] = useState(() => b4ConvertSettings.maxDegree);
  const apply = () => {
    setB4ConvertFitTolerance(fitTolerance);
    setB4ConvertMaxDegree(maxDegree);
    store.emitSelection();
    store.closeB4ConvertSettings();
  };
  return (
    <DraggableDialog title={t('b4_settings.title', 'B4 to Bezier Settings')} testid="b4-convert-settings" width={360} onClose={() => store.closeB4ConvertSettings()}>
      <div className="flex flex-col gap-2 text-xs text-white/80">
        <Row label={t('b4_settings.tolerance', 'Fit tolerance (px)')}>
          <DraftNum value={fitTolerance} testid="fit-tolerance" min={0.25} max={20} step={0.25}
            set={v => setFitTolerance(v)} />
        </Row>
        <Row label={t('b4_settings.max_degree', 'Max Bezier degree')}>
          <DraftNum value={maxDegree} testid="max-degree" min={3} max={24} step={1}
            set={v => setMaxDegree(v)} />
        </Row>
        <div className="text-white/40">{t('b4_settings.hint', 'Larger tolerance usually means fewer anchors but more deviation. Higher degrees allow smoother single-segment fitting with more ordinary anchors.')}</div>
        <div className="flex gap-2 pt-1">
          <DialogButton uiId="apply" textKey="b4_settings.apply" data-b4-apply onClick={apply}
            className="px-3 py-1 rounded bg-pink-500 hover:bg-pink-400 text-white font-bold">Apply</DialogButton>
          <DialogButton uiId="cancel" textKey="convert.cancel" data-b4-cancel onClick={() => store.closeB4ConvertSettings()}
            className="px-3 py-1 rounded bg-white/10 hover:bg-white/20">Cancel</DialogButton>
        </div>
      </div>
    </DraggableDialog>
  );
}
