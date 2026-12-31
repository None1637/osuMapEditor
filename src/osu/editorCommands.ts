// v646: 共享编辑命令层 — 快捷键、Electron 菜单和右侧栏只负责入口适配，业务门控集中在此。
// 尚未统一 flip/rotate 的单锚点入口差异，也不包含删除、UI 页签和播放等上下文专属命令。
import { store } from './store';
import { computeMerge } from './convert/merge';

export const EDITOR_COMMAND_IDS = [
  'undo', 'redo', 'cut', 'copy', 'paste', 'select-all',
  'duplicate', 'reverse', 'open-rotate', 'open-scale', 'open-symmetry',
  'clear-hs-selected', 'clear-hs-all', 'reset-combo', 'reset-breaks',
  'nudge-time-prev', 'nudge-time-next', 'bookmark-add', 'bookmark-remove', 'bookmark-clear',
  'timing-add-red', 'timing-add-green', 'timing-delete-current',
  'polygon', 'stream', 'merge', 'merge-order', 'sym-slider', 'split', 'anchor-stamp', 'shape-gen',
  'convert-all-b4', 'convert-all-bezier-b4',
] as const;
export type EditorCommandId = typeof EDITOR_COMMAND_IDS[number];

const COMMAND_SET = new Set<string>(EDITOR_COMMAND_IDS);
export const isEditorCommandId = (id: string): id is EditorCommandId => COMMAND_SET.has(id);

/** 测试可注入最小 store 表面；生产默认仍是同一个 EditorStore 实例。 */
export type EditorCommandStore = Pick<typeof store,
  'beatmap' | 'selected' | 'selectedNodes' | 'currentTime' | 'beatSnap'
  | 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAllObjects'
  | 'openConversion' | 'reverseSelected' | 'openTransformDialog'
  | 'clearHitSounds' | 'resetComboFlags' | 'resetBreaks' | 'nudgeSelectedBySnap'
  | 'addBookmark' | 'removeBookmarkNear' | 'clearBookmarks' | 'timingAddPoint' | 'timingDeleteCurrent'
  | 'applyConversion' | 'convertAllBSplineSliders' | 'convertAllBezierSlidersToB4'
>;

function selectedSingleSlider(s: EditorCommandStore) {
  if (!s.beatmap || s.selected.size !== 1) return null;
  const o = s.beatmap.hitObjects.find(o => s.selected.has(o.id));
  return o?.type === 'slider' ? o : null;
}

/** v727: 节点选区只涉及一个滑条时返回该滑条 — Alt 点选/框选节点可独立于物件选区, 右侧按钮按它打开图形窗口 */
function selectedNodeHostSlider(s: EditorCommandStore) {
  if (!s.beatmap || s.selectedNodes.size !== 1) return null;
  const id = [...s.selectedNodes.keys()][0];
  const o = s.beatmap.hitObjects.find(x => x.id === id);
  return o?.type === 'slider' ? o : null;
}

/** v719: 恰好选中 2 个以上且全部是滑条才可打开自定义锚点顺序合并窗口 */
function selectedMultiSliders(s: EditorCommandStore) {
  if (!s.beatmap || s.selected.size < 2) return null;
  const sel = s.beatmap.hitObjects.filter(o => s.selected.has(o.id));
  if (sel.length < 2 || sel.some(o => o.type !== 'slider')) return null;
  return sel;
}

export function executeEditorCommand(id: EditorCommandId, s: EditorCommandStore = store): void {
  switch (id) {
    case 'undo': s.undo(); return;
    case 'redo': s.redo(); return;
    case 'cut': s.cut(); return;
    case 'copy': s.copy(); return;
    case 'paste': s.paste(s.currentTime); return;
    case 'select-all': s.selectAllObjects(); return;
    case 'duplicate': if (s.selected.size) s.openConversion('duplicate'); return;
    case 'reverse': s.reverseSelected(); return;
    case 'open-rotate': s.openTransformDialog('rotate'); return;
    case 'open-scale': s.openTransformDialog('scale'); return;
    case 'open-symmetry': s.openTransformDialog('symmetry'); return;
    case 'clear-hs-selected': s.clearHitSounds('selected'); return;
    case 'clear-hs-all': s.clearHitSounds('all'); return;
    case 'reset-combo': s.resetComboFlags(); return;
    case 'reset-breaks': s.resetBreaks(); return;
    case 'nudge-time-prev': s.nudgeSelectedBySnap(-1); return;
    case 'nudge-time-next': s.nudgeSelectedBySnap(1); return;
    case 'bookmark-add': s.addBookmark(s.currentTime); return;
    case 'bookmark-remove': s.removeBookmarkNear(s.currentTime); return;
    case 'bookmark-clear': s.clearBookmarks(); return;
    case 'timing-add-red': s.timingAddPoint(true); return;
    case 'timing-add-green': s.timingAddPoint(false); return;
    case 'timing-delete-current': s.timingDeleteCurrent(); return;
    case 'polygon': s.openConversion('polygon'); return;
    case 'stream':
      if (s.beatmap?.hitObjects.some(o => s.selected.has(o.id) && o.type === 'slider')) s.openConversion('stream');
      return;
    case 'merge': {
      const bm = s.beatmap;
      if (!bm) return;
      const sel = bm.hitObjects.filter(o => s.selected.has(o.id));
      if (sel.length < 2) return;
      const slider = computeMerge(bm, sel, s.beatSnap);
      if (slider) s.applyConversion(sel.map(o => o.id), [slider]);
      return;
    }
    case 'merge-order': if (selectedMultiSliders(s)) s.openConversion('mergeOrder'); return;
    case 'sym-slider': if (selectedSingleSlider(s)) s.openConversion('symSlider'); return;
    case 'split': if (selectedSingleSlider(s)) s.openConversion('split'); return;
    case 'anchor-stamp': if (selectedSingleSlider(s)) s.openConversion('anchorStamp'); return;
    case 'shape-gen': if (selectedNodeHostSlider(s) || selectedSingleSlider(s)) s.openConversion('shapeGen'); return;
    case 'convert-all-b4': s.convertAllBSplineSliders(); return;
    case 'convert-all-bezier-b4': s.convertAllBezierSlidersToB4(); return;
  }
}
