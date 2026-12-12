// v657: 转换窗口共享的行布局、预览生命周期和应用/取消按钮；各窗口只保留自己的参数与转换规则。
import { type ReactNode } from 'react';
import { store } from '@/osu/store';
import { DialogButton } from '../DraggableDialog';

export function ConversionRow({ label, children, labelClass = 'w-16', wrap = false }: {
  label: string;
  children: ReactNode;
  labelClass?: string;
  wrap?: boolean;
}) {
  return (
    <div className={`flex items-center gap-2${wrap ? ' flex-wrap' : ''}`}>
      <span className={`${labelClass} text-white/50`}>{label}</span>
      {children}
    </div>
  );
}

// 预览 effect 位于 useConversionPreview.ts，避免 Fast Refresh 混合导出。
export function ConversionActions({ applyKey = 'convert.apply', applyText = 'Apply', onApply, disabled = false }: {
  applyKey?: string;
  applyText?: string;
  onApply: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-2 pt-1">
      <DialogButton uiId="apply" textKey={applyKey} data-conv="apply" onClick={onApply} disabled={disabled}
        className="px-3 py-1 rounded bg-pink-500 hover:bg-pink-400 disabled:opacity-40 text-white font-bold">{applyText}</DialogButton>
      <DialogButton uiId="cancel" textKey="convert.cancel" onClick={() => store.closeConversion()}
        className="px-3 py-1 rounded bg-white/10 hover:bg-white/20">Cancel</DialogButton>
    </div>
  );
}
