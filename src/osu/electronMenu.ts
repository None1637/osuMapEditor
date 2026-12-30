// v77: Electron 原生 "文件" 菜单的渲染端 (非 Electron 环境全部无操作)
//  - open = 经服务器目录加载指定难度
//    ("打开一个难度" 与 "打开最近的难度" 共用; 目录/文件已删除时静默失败并 console.error, 不打断编辑器)。
// v644: 菜单/脏标记上报移至 electronMenuState.ts，本模块只保留命令与菜单订阅，不再被 store 反向依赖。
import { store } from './store';
import { fetchServerDirs, serverDir } from './serverFs';
import { loadDifficulty } from './library';
import { createEmptyBeatmap, createNewBeatmapSource } from './newBeatmap'; // v521
import { getElectronAPI, type ElectronMenuCommand } from './electronBridge';
import { getLang, onLangChange, tNow } from '@/i18n'; // v346: 多语言 — 语言上报主进程 (菜单标签重建)
import { editorPrefs } from './editorPrefs'; // v386: 设置菜单 editorPrefs 勾选开关
import { executeEditorCommand, type EditorCommandId } from './editorCommands'; // v646: 共享编辑命令
import { getUiLayout, subscribeUiLayout } from './uiLayout'; // v526
import { diagnostics } from './diagnostics'; // v658

// v646: Electron 命令 ID → 共享命令 ID；业务门控和参数不再在菜单 switch 中重复实现。
const MENU_EDITOR_COMMANDS: Partial<Record<ElectronMenuCommand['type'], EditorCommandId>> = {
  'timing-add-red': 'timing-add-red', 'timing-add-green': 'timing-add-green', 'timing-delete-current': 'timing-delete-current',
  'bookmark-add': 'bookmark-add', 'bookmark-remove': 'bookmark-remove', 'bookmark-clear': 'bookmark-clear',
  'edit-undo': 'undo', 'edit-redo': 'redo', 'edit-cut': 'cut', 'edit-copy': 'copy', 'edit-paste': 'paste',
  'edit-select-all': 'select-all', 'edit-duplicate': 'duplicate', 'edit-reverse': 'reverse',
  'edit-open-rotate': 'open-rotate', 'edit-open-scale': 'open-scale', 'edit-open-symmetry': 'open-symmetry',
  'edit-clear-hs-selected': 'clear-hs-selected', 'edit-clear-hs-all': 'clear-hs-all',
  'edit-reset-combo': 'reset-combo', 'edit-reset-breaks': 'reset-breaks',
  'edit-nudge-prev': 'nudge-time-prev', 'edit-nudge-next': 'nudge-time-next',
  'compose-polygon': 'polygon', 'compose-stream': 'stream', 'compose-merge': 'merge', 'compose-merge-order': 'merge-order', 'compose-sym-slider': 'sym-slider',
  'compose-convert-b4': 'convert-all-b4', 'compose-convert-bezier-b4': 'convert-all-bezier-b4',
};

// v346: 界面语言上报 — 启动时上报一次当前语言, 之后 onLangChange 订阅切换;
// 主进程收到 "menu-lang" 后重建菜单 (buildMenu → onMenuDefinition 推送, MenuBar 自动刷新)
{
  const api = getElectronAPI();
  if (api) {
    api.menuLang(getLang());
    onLangChange(() => api.menuLang(getLang()));
  }
}

// v526: 布局配置中的菜单项覆盖 → 主进程 (当前语言文本 + visible/enabled); 配置/语言变化均重建菜单
{
  const api = getElectronAPI();
  if (api) {
    const report = () => {
      const out: Record<string, { text?: string; visible?: boolean; enabled?: boolean }> = {};
      const lang = getLang();
      for (const [id, o] of Object.entries(getUiLayout().controls)) {
        if (!id.startsWith('menu.')) continue;
        out[id] = { text: o.text?.[lang === 'debug' ? 'en' : lang], visible: o.visible, enabled: o.enabled };
      }
      api.uiMenuOverrides(out);
    };
    report(); subscribeUiLayout(report); onLangChange(report);
  }
}

/** 经服务器目录加载指定难度; 成功返回 true。v120: 有未保存改动时先弹保存/废弃提示 (提示确认后重入本函数) */
export async function openServerDifficulty(
  folderRel: string, file: string, root: 'songs' | 'external' = 'songs', folderAbs?: string | null,
): Promise<boolean> {
  if (!store.guardUnsaved(() => { void openServerDifficulty(folderRel, file, root, folderAbs); })) return true;
  try {
    // v611: 文件选择器只返回路径; 确认丢弃/保存旧谱面后才切换外部根, 避免取消后旧谱面写错目录
    if (root === 'external') {
      if (!folderAbs || !(await getElectronAPI()?.useExternalBeatmapDir(folderAbs))) return false;
    }
    const dir = serverDir(root, folderRel, folderAbs || folderRel);
    if (folderAbs) dir.serverAbs = folderAbs;
    const r = await loadDifficulty(dir, file);
    if (!r) return false;
    // 与曲库 openDiff 相同: 记录来源, Ctrl+S 写回该文件
    store.load(r.bm, r.audioUrl, r.bgUrl, r.samples, { dir, fileName: file }, r.audioKey); // v444
    // v611: 不再限制 Songs 目录; 仅在找不到谱面歌曲文件时提示
    if (r.audioMissing) alert(tNow('library.audio_missing', 'Beatmap loaded, but no audio file was found (a synthesized metronome will be used).'));
    return true;
  } catch (e) {
    console.error('菜单打开难度失败:', e);
    return false;
  }
}

/** v521: 参考 lazer — 新建空谱面后进入 Song Setup; 返回 false = 未保存提示尚未确认/取消 */
export async function newBeatmap(onCreated?: () => void): Promise<boolean> {
  if (!store.guardUnsaved(() => { void newBeatmap(onCreated); })) return false;
  const dirs = await fetchServerDirs();
  const source = dirs?.songsDir ? createNewBeatmapSource() : null;
  store.load(createEmptyBeatmap(), null, null, undefined, source, null, true);
  onCreated?.(); //  guardUnsaved 确认后的重入也必须进入 Song Setup
  return true;
}

/** 菜单命令入口 (App.tsx 订阅 onMenuCommand; CDP 经 window.__osuMenuCmd 直接调用) */
export async function handleMenuCommand(cmd: ElectronMenuCommand, onCreated?: () => void) {
  if (cmd.type === 'new') return newBeatmap(onCreated);
  if (cmd.type === 'save') { await store.save(); return; }
  if (cmd.type === 'open') { await openServerDifficulty(cmd.folderRel, cmd.file, cmd.root, cmd.folderAbs); return; }
  // v156: Timing 菜单 (timing-open-settings / timing-shift-all 由 App.tsx 处理 — 涉及页签切换/弹窗 UI)
  const shared = MENU_EDITOR_COMMANDS[cmd.type];
  if (shared) { executeEditorCommand(shared); return; }
  switch (cmd.type) {
    case 'timing-set-meter': store.timingSetMeter(cmd.meter); return;
    case 'timing-toggle-metronome': store.toggleMetronome(); return;
    case 'timing-reset-current': store.timingResetCurrent(); return;
    case 'timing-resnap-current': store.timingResnap('current'); return;
    case 'timing-resnap-bookmarks': store.timingResnap('bookmarks'); return; // v355
    case 'timing-hitsound-bookmarks': store.openBookmarkHitSound(); return; // v585
    case 'timing-resnap-all': store.timingResnap('all'); return;
    case 'timing-align-all': store.alignAll(); return; // v711: 一键对齐 (timing/物件/转盘/滑条)
    case 'timing-align-ends': store.alignObjectEnds(); return; // v715: 只对齐物件尾 (滑条尾 / 转盘尾)
    case 'open-aimod': store.setAiModOpen(true); return; // v716: AiMod 问题检查窗口
    case 'timing-recalc-sliders': store.timingRecalcSliders(); return;
    case 'timing-delete-all': store.timingDeleteAll(); return;
    case 'timing-set-preview': store.timingSetPreview(); return;
    // ---- v209: 编辑菜单 (置灰由主进程按 edit-menu-state 处理; 变换类与快捷键同语义 — 围绕游玩区中心) ----
    case 'edit-delete': store.deleteSelected(); return;
    // v304: F08 — 有滑条锚点选区时变换作用于锚点 (原点 = 锚点点集质心 (v516)), 否则物件选区 (游玩区中心)
    // v646: 单锚点菜单/快捷键既有差异暂不改变，待单独确认契约后再统一这四个命令。
    case 'edit-flip-h': store.nodeSelectionCount ? store.flipSelectedNodes('h') : store.flipSelected('h', 'playfield'); return;
    case 'edit-flip-v': store.nodeSelectionCount ? store.flipSelectedNodes('v') : store.flipSelected('v', 'playfield'); return;
    case 'edit-rot-cw': store.nodeSelectionCount ? store.rotateSelectedNodes(90) : store.rotateSelected(90, 'playfield'); return;
    case 'edit-rot-ccw': store.nodeSelectionCount ? store.rotateSelectedNodes(-90) : store.rotateSelected(-90, 'playfield'); return;
    // ---- v386: 设置菜单 — editorPrefs 勾选开关 (翻转后 store.setEditorPref 内部 emitSelection → App.tsx 订阅回报主进程重建勾选) ----
    case 'settings-toggle-editor-pref': store.setEditorPref(cmd.key, !editorPrefs[cmd.key]); return;
    case 'settings-b4-convert': store.openB4ConvertSettings(); return; // v589
    default: return;
  }
}

// 调试暴露 (CDP 验证器用)
if (typeof window !== 'undefined') {
  diagnostics().__osuMenuCmd = handleMenuCommand;
}
