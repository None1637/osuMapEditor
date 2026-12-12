// v657: 转换预览生命周期共用；触发依赖由各窗口保持原样。
import { useEffect, useRef, type DependencyList } from 'react';
import { store } from '@/osu/store';

type ConversionPreview = Parameters<typeof store.setConversionPreview>[0];

/** 预览内容与触发依赖分离，避免每次 render 都重复通知 store。 */
export function useConversionPreview(preview: ConversionPreview | null, deps: DependencyList) {
  const current = useRef(preview);
  current.current = preview;
  useEffect(() => {
    store.setConversionPreview(current.current);
    return () => store.setConversionPreview(null);
    // 调用方显式传入与原 effect 相同的依赖，保持既有实时预览触发语义。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
