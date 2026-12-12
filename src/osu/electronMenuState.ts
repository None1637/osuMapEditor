// v644: Electron 菜单状态上报适配器 — 不依赖 store，解除 store ↔ electronMenu 循环。
import { getElectronAPI } from './electronBridge';
import { listDifficulties } from './library';
import type { Beatmap } from './parser';
import type { MapSource } from './saveMap';

/** 向主进程上报当前谱面状态 (store.load 中调用; 非 Electron 或无来源时尽力而为) */
export async function reportMenuState(bm: Beatmap, source: MapSource | null): Promise<void> {
  const ed = getElectronAPI();
  if (!ed) return;
  const folderRel = source?.dir.serverRel ?? null;
  const root = source?.dir.serverRoot === 'external' ? 'external' as const : undefined;
  const folderAbs = source?.dir.serverAbs ?? null; // v611
  let difficulties: { file: string; label: string }[] = [];
  if (source && folderRel !== null) {
    try {
      const ds = await listDifficulties(source.dir);
      difficulties = ds.map(d => ({ file: d.fileName, label: d.version ? `[${d.version}] ${d.fileName}` : d.fileName }));
    } catch { /* 目录不可读则难度子菜单留空 */ }
  }
  const m = bm.metadata;
  ed.menuState({
    file: source?.fileName ?? null,
    folderRel, root, folderAbs,
    title: `${m.artist || m.artistUnicode} - ${m.title || m.titleUnicode} [${m.version}]`,
    difficulties,
  });
}

/** v120: 向主进程上报脏标记 (关闭窗口拦截用; 非 Electron 无操作) */
export function reportDirtyState(b: boolean): void {
  getElectronAPI()?.dirtyState(b);
}
