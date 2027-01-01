import { useEffect, useRef, useState, type CSSProperties } from 'react';
// v181: 图标统一用 Lucide (规范: 界面禁用 emoji 图标, 见 AGENTS.md)
import { Volume2, Eye, Keyboard, FolderOpen, Palette, Ruler, Lock, LockOpen, Crosshair, Box, Magnet, Settings2, Package, AudioWaveform, Star, Undo2, Redo2, Grid3x3, MousePointer2, Circle, Spline, Disc, Move, Target, RefreshCw, LayoutDashboard } from 'lucide-react'; // v390: Play 移除 (测试游玩按钮挪到底栏); v716: 侧栏 Align All 按钮移除 (改 AiMod 窗口)
import { store, useEditor, type Tool } from '@/osu/store';
import { loadDifficulty } from '@/osu/library'; // v350: 刷新谱面 (从磁盘重载)
import { seekByBeats } from '@/osu/seekSnapping';
import { BEAT_SNAP_OPTIONS } from '@/osu/sliderPath'; // v218: 节拍细分配置项 (与滑条长度吸附同一来源)
import { normalizeRotation, rotationPeriod } from '@/osu/gridSnap';
import { createSampleBeatmap, generateDemoAudio } from '@/osu/sampleBeatmap';
import { EditorCanvas } from '@/components/EditorCanvas';
import { TopTimeline, BottomTimeline, SelectionInfoPanel } from '@/components/Timelines';
import { TimingPage } from '@/components/TimingPanel';
import { SetupPage } from '@/components/SetupPage';
import { Inspector } from '@/components/Inspector';
import { StreamDialog } from '@/components/convert/StreamDialog';
import { GeoSnapPanel } from '@/components/GeoSnapPanel';
import { DisplayPanel } from '@/components/DisplayPanel'; // v132: 显示设置面板
import { LangSwitcher } from '@/components/LangSwitcher'; // v346: 语言切换
import { HotkeyPanel } from '@/components/HotkeyPanel'; // v286: 快捷键设置面板 (自定义改键)
import { TestPlayOverlay } from '@/components/TestPlayOverlay'; // v287: 测试游玩覆盖层 (lazer EditorPlayer)
import { findHotkeyAction, hotkeyCaptureActive, hotkeyLabel } from '@/osu/hotkeys'; // v286: 快捷键注册表派发; v321: hotkeyLabel (F21 提示动态化)
import { executeEditorCommand, isEditorCommandId } from '@/osu/editorCommands'; // v646: 共享编辑命令
import { MenuBar } from '@/components/MenuBar'; // v280: 应用内菜单栏 (hideTitleBar 时)
import { VolumePanel } from '@/components/VolumePanel'; // v144: 音量设置面板
import { PatternPanel } from '@/components/PatternPanel';
import { TimingPointDialog } from '@/components/TimingPointDialog';
import { PolygonDialog } from '@/components/convert/PolygonDialog';
import { DuplicateDialog } from '@/components/convert/DuplicateDialog';
import { SymSliderDialog } from '@/components/convert/SymSliderDialog'; // v236: 对称滑条
import { AnchorStampDialog } from '@/components/convert/AnchorStampDialog'; // v486: 批量插入锚点 (弹簧)
import { ShapeGenDialog } from '@/components/convert/ShapeGenDialog'; // v690: 在选中点后插入图形
import { MergeOrderDialog, mergeOrderActionStep, mergeOrderHistoryStep } from '@/components/convert/MergeOrderDialog'; // v719: 自定义锚点顺序合并; v727: 窗口内撤销重做; v728: 窗口内复制粘贴/删除/反转
import { SplitDialog } from '@/components/convert/SplitDialog';
import { SongLibrary } from '@/components/SongLibrary';
import { BackupBrowserDialog } from '@/components/BackupBrowserDialog'; // v707: 备份列表/预览/恢复
import { SkinPicker } from '@/components/SkinPicker';
import { applySkinFromDir } from '@/osu/skin';
import { asDirLike, collectSampleFiles, rememberSongsDir, restoreSkinDir, restoreSongsDir } from '@/osu/library';
import { fetchServerDirs, serverDir } from '@/osu/serverFs';
import { applyServerSkin } from '@/osu/serverSkin';
import { getElectronAPI, isElectron } from '@/osu/electronBridge';
import { handleMenuCommand, openServerDifficulty } from '@/osu/electronMenu';
import { dispatchAnchorStampGeometryCommand, dispatchAnchorStampMenuCommand } from '@/osu/convert/anchorStampEditScope'; // v519: 模板局部编辑作用域
import { b4ConvertSettings, setB4ConvertFitTolerance } from '@/osu/convert/convertB4'; // v587
import { computeStarRatingSafe } from '@/osu/starRatingSafe'; // v167: 谱面星数 (lazer 移植); v717: 病态谱面跳过
import { FirstRunWizard } from '@/components/FirstRunWizard';
import { SkinListPanel } from '@/components/SkinListPanel';
import { UnsavedDialog } from '@/components/UnsavedDialog'; // v120
import { LangFirstRun } from '@/components/LangFirstRun'; // v349: 首次启动先选语言
import { UpdatePrompt, manualCheckUpdate } from '@/components/UpdatePrompt'; // v493: GitHub Releases 更新检测
import { BpmDetectDialog } from '@/components/BpmDetectDialog'; // v508: 测全曲/bookmark 区间 timing
import { BookmarkHitSoundDialog } from '@/components/BookmarkHitSoundDialog'; // v585
import { B4ConvertSettingsDialog } from '@/components/B4ConvertSettingsDialog'; // v589
import { AiModDialog } from '@/components/AiModDialog'; // v716: AiMod 问题检查窗口
import { SaveAsDifficultyDialog } from '@/components/SaveAsDifficultyDialog'; // v612
import { TransformDialog } from '@/components/TransformDialog'; // v209: 旋转/缩放独立窗口
import { FpsCounter } from '@/components/FpsCounter'; // v220: 右下角帧数显示
import { SavedFlash } from '@/components/SavedFlash'; // v460: stable 风「地图已保存」中央横条
import { UiLayoutEditor } from '@/components/uiLayout/UiLayoutEditor'; // v524
import { UiControl, UiIcon, UiText } from '@/components/uiLayout/UiControl';
import { isUiLayoutEditorOpen, openUiLayoutEditor } from '@/osu/uiLayoutEdit';
import { redoUiLayout, undoUiLayout } from '@/osu/uiLayout'; // v538
import { displaySettings } from '@/osu/displaySettings'; // v253: 帧数显示开关
import { installSelectWheelCycle } from '@/osu/selectWheel'; // v381: 枚举下拉框滚轮循环
import { installNumberWheel } from '@/osu/numberWheel'; // v388: 数值框滚轮调值
import { editorPrefs } from '@/osu/editorPrefs'; // v386: 设置菜单 editorPrefs 勾选状态上报
import { useT } from '@/i18n'; // v346: 多语言

// v191: 工具按钮文本前加 Lucide 图标; v321 (F21): key 改为动作 id, 展示名经 hotkeyLabel 动态取 (改键同步)
// v346: label = 英文原文 (i18n 回退兜底), labelKey = 词典符号键 (zh-CN 译文在 dicts/zh-CN/app.ts)
const TOOLS: { id: Tool; labelKey: string; label: string; action: string; icon: typeof MousePointer2 }[] = [
  { id: 'select', labelKey: 'app.tool_select', label: 'Select', action: 'tool-select', icon: MousePointer2 },
  { id: 'circle', labelKey: 'app.tool_circle', label: 'Hit Circle', action: 'tool-circle', icon: Circle },
  { id: 'slider', labelKey: 'app.tool_slider', label: 'Slider', action: 'tool-slider', icon: Spline },
  { id: 'spinner', labelKey: 'app.tool_spinner', label: 'Spinner', action: 'tool-spinner', icon: Disc },
];

// v646: 共享命令的快捷键 preventDefault 口径保持迁移前逐 case 行为；copy/paste/nudge/timing 维持原样不拦截。
const HOTKEY_EDITOR_COMMAND_PREVENT_DEFAULT: ReadonlySet<string> = new Set([
  'open-rotate', 'open-scale', 'duplicate', 'polygon', 'stream', 'bookmark-add', 'bookmark-remove', 'bookmark-clear',
  'undo', 'redo', 'cut', 'select-all', 'reverse',
]);
// v223: 游玩区平移/缩放数值输入 — 局部文本态 (同 GridSpacingInput): 未聚焦显示 store 值 (中键拖动时实时刷新),
// 聚焦后编辑原文 (可输负号/小数中间态), 仅有限值提交 (scale 钳 0.1..10), 失焦还原
// v224: grow = 平分父行宽度 (x/y 行); 默认固定宽 (开关行的缩放)
// v367: digits = 非聚焦态显示小数位 (Zoom 缩放框 3 位, 如 1.000; 缺省 = 原始值字符串)
function PanNumInput({ id, label, labelKey, value, step, min, max, grow, digits, onCommit }: {
  id: string; label: string; labelKey?: string; value: number; step: number; min?: number; max?: number; grow?: boolean;
  digits?: number; onCommit: (v: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <span className={`flex items-center gap-0.5 whitespace-nowrap ${grow ? 'flex-1 min-w-0' : 'shrink-0'}`}>
      <span className="text-white/50 shrink-0"><UiText id={id} textKey={labelKey ?? ''}>{label}</UiText></span>
      {/* v659: grow 输入框最小 64px，避免小窗口下 Zoom=1.000 被裁切。 */}
      <UiControl id={id}><input type="number" step={step} data-pan-input={label}
        value={text ?? (digits !== undefined ? value.toFixed(digits) : String(value))}
        onFocus={() => setText(String(value))}
        onBlur={() => setText(null)}
        onChange={e => {
          setText(e.target.value);
          let v = parseFloat(e.target.value);
          if (!isFinite(v)) return;
          if (min !== undefined) v = Math.max(min, v);
          if (max !== undefined) v = Math.min(max, v);
          onCommit(v);
        }}
        className={`${grow ? 'flex-1 min-w-16' : 'w-12'} min-w-0 bg-black/40 border border-white/15 rounded px-1 py-0.5 text-right`} /></UiControl>
    </span>
  );
}

// 网格间距输入: 局部文本态, 输入过程中不钳制 (可自由全选输入 10/20), 仅合法值 (lazer 4..256) 提交, 失焦还原
function GridSpacingInput({ disabled }: { disabled: boolean }) {
  const committed = store.gridSpacing ?? store.beatmap?.editor.gridSize ?? 4;
  const [text, setText] = useState<string | null>(null);
  // v380: committed 外部变化 (撤销/重做/刷新谱面) 时丢弃未失焦的本地文本 — 修复「撤销后输入框仍显示旧间距」
  // (输入过程中的提交也会触发, 但此刻 text 与 committed 同值, 显示无感)
  useEffect(() => { setText(null); }, [committed]);
  return (
    <UiControl id="sidebar.left.grid-spacing"><input type="number" min={4} max={256} step={1} disabled={disabled} data-grid-input="spacing"
      value={text ?? String(committed)}
      onChange={e => {
        setText(e.target.value);
        const v = parseInt(e.target.value);
        if (store.beatmap && isFinite(v) && v >= 4 && v <= 256) {
          store.gridSpacing = v;
          store.setEditorField('gridSize', v); // lazer: GridLineSpacing 写回 editorBeatmap.GridSize; v345: 入 undo
        }
      }}
      onBlur={() => setText(null)}
      // v432: w-12 → flex-1 min-w-0 (Spacing 独占一行后拉满; 固定宽堆砌是 v432 栏横向溢出源)
      className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded px-1 py-0.5 text-right" /></UiControl>
  );
}

// v156: Timing 菜单「整体平移所有物件的时间...」弹窗 (模块级组件 — 组件内定义会随 60fps 重渲染重挂载吞点击, 见 v150)
function ShiftAllDialog({ onClose }: { onClose: () => void }) {
  const t = useT(); // v346
  const [text, setText] = useState('0');
  const ms = parseFloat(text);
  const ok = isFinite(ms) && ms !== 0;
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center" onClick={onClose}>
      <UiControl id="shift-all.panel"><div className="w-72 bg-[#16161d] border border-[#333] rounded-lg p-4 flex flex-col gap-3 text-xs text-white/80"
           onClick={e => e.stopPropagation()} data-shiftall-dialog>
        <div className="text-sm font-semibold text-white">{t('app.shift_all_title', 'Shift All Objects in Time')}</div>
        <label className="flex items-center gap-2">
          {t('app.shift_all_offset', 'Offset (ms)')}
          <UiControl id="shift-all.input"><input type="number" step={1} autoFocus value={text} data-shiftall-input
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && ok) { store.timingShiftAll(ms); onClose(); } if (e.key === 'Escape') onClose(); }}
            className="flex-1 bg-black/40 border border-white/15 rounded px-2 py-1 text-right" /></UiControl>
        </label>
        <div className="text-white/40">{t('app.shift_all_hint', 'Shifts time/endTime of all objects together (negative moves earlier). Supports undo (Ctrl+Z).')}</div>
        <div className="flex justify-end gap-2">
          <UiControl id="shift-all.cancel"><button className="px-3 py-1 rounded bg-[#2c2c38] hover:bg-[#3c3c4c]" onClick={onClose}><UiText id="shift-all.cancel" textKey="app.cancel">Cancel</UiText></button></UiControl>
          <UiControl id="shift-all.apply"><button className="px-3 py-1 rounded bg-[#e6437d] hover:bg-[#f0558e] disabled:opacity-40" disabled={!ok}
            onClick={() => { store.timingShiftAll(ms); onClose(); }}><UiText id="shift-all.apply" textKey="app.apply">Apply</UiText></button></UiControl>
        </div>
      </div></UiControl>
    </div>
  );
}

// ---- v217: 全局等比缩放 — 参数与 canvas 适配工具在 @/osu/uiZoom (共享) ----
// 窗口变小时四周控件 (页签栏/左右栏/上下时间轴) 与中间游玩区一起等比缩小,
// 不再只挤压中间 flex-1 区域; zoom 为单一系数, X/Y 永远等比不变形,
// 不等比余量仍由 flex-1 中间区吸收 (不留白)。canvas 组件经 zoomRect/zoomClientX/Y
// 在布局空间绘制与命中, 固定 px 内容随整体一致缩放。
import { useUiZoom, textZoomComp } from '@/osu/uiZoom';

export default function App() {
  useEditor();
  const t = useT(); // v346: 多语言
  const uiZoom = useUiZoom(); // v217
  const fsComp = textZoomComp(); // v225: 文本补偿系数 (resize 时随 useUiZoom 重渲染更新)
  const [tab, setTab] = useState<'edit' | 'setup' | 'timing'>('edit');
  // exe 环境启动即进曲库界面 (点难度后进入编辑器); dev/浏览器调试直进编辑界面
  const [showLibrary, setShowLibrary] = useState(() => isElectron());
  const [showSkin, setShowSkin] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const [testPlay, setTestPlay] = useState(false); // v287: 测试游玩覆盖层 (F5)
  const testPlayRef = useRef(false); testPlayRef.current = testPlay; // v287: 菜单命令门控用 (effect 空依赖)
  const [showShiftAll, setShowShiftAll] = useState(false); // v156: Timing 菜单「整体平移所有物件的时间...」
  const [showSaveAs, setShowSaveAs] = useState(false); // v612: 文件菜单「另存为新难度...」
  const [showBackups, setShowBackups] = useState(false); // v707: 备份浏览器
  const showBackupsRef = useRef(false); showBackupsRef.current = showBackups; // v707: 原生菜单命令同样避开预览期
  // 首跑向导完成后自增, 强制重挂载曲库面板 → 用刚保存的配置重新扫描
  // (面板在向导出现前已挂载, 仅靠 setShowLibrary(true) 不会重跑恢复逻辑)
  const [libraryKey, setLibraryKey] = useState(0);
  // v263: 窗口条隐藏 (Electron, 重启生效) — 生效时页签栏兼作窗口拖拽区, 右侧留白避开原生窗口按钮
  const [hideTitleBar, setHideTitleBar] = useState(false);
  const [reloadingMap, setReloadingMap] = useState(false); // v350: 刷新谱面中

  // v350: 刷新谱面 — 从磁盘重新加载当前 .osu (osu! 本体/记事本等外部修改后更新表现;
  //   未保存的改动经 guardUnsaved 确认后丢弃; 重载后尽量保持当前时间)
  const reloadMap = async () => {
    const src = store.mapSource;
    if (!src || reloadingMap) return;
    if (!store.guardUnsaved(() => { void reloadMap(); })) return;
    setReloadingMap(true);
    try {
      const r = await loadDifficulty(src.dir, src.fileName);
      const t0 = store.currentTime;
      store.load(r.bm, r.audioUrl, r.bgUrl, r.samples, src, r.audioKey, false, true); // v444/v600: 复用解码; 刷新不暂停播放
      const lastEnd = r.bm.hitObjects.reduce((m, o) => Math.max(m, o.endTime || o.time), 0);
      store.seek(Math.min(t0, lastEnd + 5000));
    } catch (e) {
      alert(t('app.reload_failed', 'Reload failed: {msg}', { msg: e instanceof Error ? e.message : String(e) }));
    } finally { setReloadingMap(false); }
  };
  // v480: 菜单命令走 ref — onMenuCommand 的 useEffect 是 [] 依赖, 直引会锁死首渲染闭包
  const reloadMapRef = useRef(reloadMap);
  reloadMapRef.current = reloadMap;

  // Electron: 首跑 (曲库目录未配置) 显示配置向导; 菜单"重新配置"也可再次打开
  useEffect(() => {
    const api = getElectronAPI();
    if (!api) return;
    api.getSettings().then(s => {
      if (s.firstRun) setShowWizard(true);
      setHideTitleBar(!!s.hideTitleBar); // v263
    }).catch(() => { });
    api.onOpenSetup(() => setShowWizard(true));
  }, []);

  // 初始加载谱面: exe 优先恢复上次打开的谱面 (recents[0]), 无记录/加载失败回退演示谱面 + 合成音频
  useEffect(() => {
    if (store.beatmap) return;
    (async () => {
      // v94: exe 启动恢复上次谱面; 成功则直进编辑器 (跳过曲库界面)
      const api = getElectronAPI();
      if (api) {
        try {
          const [r] = await api.getRecents();
          if (r && (await openServerDifficulty(r.folderRel, r.file, r.root, r.folderAbs))) {
            setShowLibrary(false);
            return;
          }
        } catch { /* 目录/文件已删等 → 回退演示谱面 */ }
      }
      if (store.beatmap) return; // 恢复等待期间用户已从曲库加载
      const bm = createSampleBeatmap();
      const audioUrl = generateDemoAudio(bm.timingPoints.filter(t => t.uninherited).map(t => ({ time: t.time, beatLength: t.beatLength })));
      store.load(bm, audioUrl);
    })();
  }, []);

  // v167: 谱面星数 — 谱面数据版本 (getDataVersion) 变化后防抖 200ms 异步重算, 避免大谱面阻塞输入;
  //   计算完成前显示上一次结果 (store.starRating), 无谱面时清空
  const dataVersion = store.getDataVersion();
  useEffect(() => {
    if (!store.beatmap) { store.setStarRating(null); return; }
    const timer = setTimeout(() => {
      try {
        store.setStarRating(store.beatmap ? computeStarRatingSafe(store.beatmap) : null);
      } catch {
        store.setStarRating(null); // 异常谱面 (坏滑条等) 不阻塞编辑
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [dataVersion]);

  // 启动时恢复曲库/皮肤目录:
  // 优先 local-dirs.json 服务器直读 (免浏览器授权, 完全静默),
  // 未配置则回退 IndexedDB 记忆 (已授权才应用; 未授权等用户在面板里授权)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const server = await fetchServerDirs();
      if (cancelled) return;
      // ---- 曲库目录: 写入会话记忆, 打开曲库面板时走快速通道立即开扫 ----
      if (server?.songsDir) {
        rememberSongsDir(serverDir('songs', '', server.songsName ?? 'Songs'), null);
      } else {
        const r = await restoreSongsDir();
        if (!cancelled && r?.granted) rememberSongsDir(asDirLike(r.handle), r.handle);
      }
      // ---- 皮肤目录 ----
      if (server?.skinDir) {
        await applyServerSkin(server.skinName ?? 'skin');
        return;
      }
      const r = await restoreSkinDir();
      if (cancelled || !r || !r.granted) return;
      const skin = asDirLike(r.handle);
      await applySkinFromDir(skin, r.handle.name).catch(() => { });
      const samples = await collectSampleFiles(skin).catch(() => new Map<string, File>());
      if (samples.size) await store.applySkinSamples(samples).catch(() => 0);
      if (cancelled) return;
      store.emitPlayback();
    })();
    return () => { cancelled = true; };
  }, []);

  // 键盘快捷键 (v286: 注册表派发 — 动作定义/默认键/覆盖在 osu/hotkeys.ts, 快捷键设置面板可改键)
  useEffect(() => {
    const jumpBookmark = (dir: -1 | 1) => {
      const bm = store.beatmap; if (!bm) return;
      const marks = [...bm.editor.bookmarks].sort((a, b) => a - b);
      if (!marks.length) return;
      const t = dir < 0 ? [...marks].reverse().find(b => b < store.currentTime - 1) : marks.find(b => b > store.currentTime + 1);
      if (t !== undefined) store.seek(t);
    };
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (showLibrary || showSkin || testPlay) return;
      if (showBackups) {
        // v718: 备份预览只读 — 屏蔽编辑类快捷键, 但放行播放与时间轴浏览
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        const idPreview = findHotkeyAction(e);
        if (idPreview === 'play-pause') { e.preventDefault(); store.togglePlay(); return; }
        if (idPreview === 'seek-left' || idPreview === 'seek-right') {
          const bm = store.beatmap;
          if (!bm) return;
          store.pause();
          store.seek(seekByBeats(bm.timingPoints, store.beatSnap, store.currentTime, idPreview === 'seek-left' ? -1 : 1, e.shiftKey ? 4 : 1));
          return;
        }
        if (idPreview === 'bookmark-prev') { jumpBookmark(-1); return; }
        if (idPreview === 'bookmark-next') { jumpBookmark(1); return; }
        if (idPreview === 'jump-last') {
          const bm = store.beatmap;
          if (bm && bm.hitObjects.length) store.seek(Math.max(...bm.hitObjects.map(o => o.time)));
          return;
        }
        if (idPreview === 'ctrl-left' || idPreview === 'ctrl-right') {
          const bm = store.beatmap;
          if (!bm) return;
          store.pause();
          const dir = idPreview === 'ctrl-left' ? -1 : 1;
          const times = bm.hitObjects.map(o => o.time).sort((a, b) => a - b);
          const t = dir < 0 ? [...times].reverse().find(x => x < store.currentTime - 1) : times.find(x => x > store.currentTime + 1);
          if (t !== undefined) store.seek(t);
          return;
        }
        return;
      }
      // v538: 布局编辑器的 undo/redo 独立于谱面; 文本框仍保留原生文本撤销
      if (isUiLayoutEditorOpen()) {
        const textEdit = tag === 'TEXTAREA' || (tag === 'INPUT' && !['number', 'checkbox', 'radio', 'range'].includes((e.target as HTMLInputElement).type));
        if (!textEdit) {
          const idLayout = findHotkeyAction(e);
          if (idLayout === 'undo') { e.preventDefault(); undoUiLayout(); return; }
          if (idLayout === 'redo') { e.preventDefault(); redoUiLayout(); return; }
        }
      }
      // v727: 合并窗口打开时 Ctrl+Z / Ctrl+Y 撤销重做窗口内编辑 (移动/删点/切换白红), 不撤销谱面
      if (store.conversionDialog === 'mergeOrder') {
        const idMerge = findHotkeyAction(e);
        if (idMerge === 'undo' || idMerge === 'redo') {
          e.preventDefault();
          mergeOrderHistoryStep(idMerge === 'redo');
          return;
        }
        // v728: 输入框聚焦时保留文本编辑/复制粘贴/删除的原生行为
        const editing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
        if (!editing && (idMerge === 'copy' || idMerge === 'paste' || idMerge === 'delete' || idMerge === 'reverse')) {
          e.preventDefault();
          mergeOrderActionStep(idMerge);
          return;
        }
      }
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
        // v380: number 输入框无原生文本撤销语义 — 放行 undo/redo (修复「网格间距输入框聚焦时 Ctrl+Z 被吞,
        //   撤销不回复间距值」的漏网路径; Electron 原生菜单 accelerator 之外的浏览器/CDP 路径)。
        //   文本输入 (text/textarea) 保留原生文本撤销, 不放行。
        if (tag === 'INPUT' && (e.target as HTMLInputElement).type === 'number' && !store.transformDialog) {
          const idNum = findHotkeyAction(e);
          if (idNum === 'undo') { e.preventDefault(); store.undo(); }
          else if (idNum === 'redo') { e.preventDefault(); store.redo(); }
        }
        return;
      }
      if (hotkeyCaptureActive()) return; // v286: 改键捕获中不派发
      // v345: 变换预览会话 (旋转/缩放/对称窗口) 中屏蔽编辑类快捷键 — 预览态物件几何不该进 undo
      //   快照 (撤销链错位, 「不能撤销到上次保存」B 类根因) 也不该被 J/K/Delete/Ctrl+G 等改动;
      //   放行 save (内部先回滚预览) / 窗口切换 / Esc 关窗
      //   v379: 放行 undo/redo — store.undo/redo 已预览会话感知 (先回滚未提交预览再撤销/重做,
      //   事后重立基准; 修复「窗口开着时不能 Ctrl+Z 撤销」)
      if (store.transformDialog) {
        const id0 = findHotkeyAction(e);
        if (id0 === 'save') { e.preventDefault(); store.save(); }
        else if (id0 === 'undo') { e.preventDefault(); store.undo(); }
        else if (id0 === 'redo') { e.preventDefault(); store.redo(); }
        else if (id0 === 'open-rotate') { e.preventDefault(); store.openTransformDialog('rotate'); }
        else if (id0 === 'open-scale') { e.preventDefault(); store.openTransformDialog('scale'); }
        else if (id0 === 'cancel') { e.preventDefault(); store.closeTransformDialog(); }
        return;
      }
      // v519: 变换窗口优先; 其后活动子滑条模板处理几何命令, 不落入主谱面选区/undo
      const idStamp = findHotkeyAction(e);
      if (idStamp && dispatchAnchorStampGeometryCommand(idStamp)) { e.preventDefault(); e.stopPropagation(); return; }
      // v321 (F26): Shift+数字 1..8 = 直接设节拍细分 (stable 同款; 用 e.code 防 Shift 变换键符如 '!';
      // 必须先于 findHotkeyAction — 其 Shift 松弛匹配会把 Shift+1 误判成 tool-select)
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && /^Digit[1-8]$/.test(e.code)) {
        const n = BEAT_SNAP_OPTIONS[parseInt(e.code.slice(5)) - 1];
        if (n !== undefined && store.beatSnap !== n) { store.beatSnap = n; store.emit(); }
        e.preventDefault();
        return;
      }
      const id = findHotkeyAction(e);
      if (!id) return;
      // v646: 已统一的共享命令在入口层直接委派；preventDefault 按迁移前动作白名单保持。
      if (isEditorCommandId(id)) {
        if (HOTKEY_EDITOR_COMMAND_PREVENT_DEFAULT.has(id)) e.preventDefault();
        executeEditorCommand(id);
        return;
      }
      switch (id) {
        case 'play-pause': e.preventDefault(); store.togglePlay(); return;
        case 'test-play': e.preventDefault(); setTestPlay(true); return; // v287: F5 测试游玩 (lazer EditorPlayer)
        case 'new': e.preventDefault(); void handleMenuCommand({ type: 'new' }, () => setTab('setup')); return; // v521
        case 'save': e.preventDefault(); store.save(); return; // Electron 下原生菜单 accelerator 先行, 浏览器走这里
        case 'tool-select': case 'tool-circle': case 'tool-slider': case 'tool-spinner':
          store.tool = id.slice(5) as Tool; store.pendingSlider = []; store.pendingSpinner = null; store.emit(); return;
        case 'tab-compose': e.preventDefault(); setTab('edit'); return; // v352: F1
        case 'tab-timing': e.preventDefault(); setTab('timing'); return; // v352: F2
        case 'tab-setup': e.preventDefault(); setTab('setup'); return; // v352: F3
        // 选区变换快捷键始终围绕游玩区中心 (256,192) — 对齐 osu!stable (v192); Inspector 面板按钮仍用界面选的原点
        // v304: F08 — 有滑条锚点选区时作用于锚点 (原点 = 锚点点集质心 (v516)), 否则物件选区
        // v485: ≥2 锚点才走节点变换 — 单锚点绕自身旋转/缩放/镜像 = 恒等 = 「移動滑條點後選轉跟縮放都不會有效果」
        //   (soulten; 拖锚点会把节点选区收敛成 1 个 — v410, 此时物件在选区, 回落物件变换; 浮窗路径 v484 已修)
        case 'rot-ccw': e.preventDefault(); store.nodeSelectionCount > 1 ? store.rotateSelectedNodes(-90) : store.rotateSelected(-90, 'playfield'); return;
        case 'rot-cw': e.preventDefault(); store.nodeSelectionCount > 1 ? store.rotateSelectedNodes(90) : store.rotateSelected(90, 'playfield'); return;
        case 'flip-h': e.preventDefault(); store.nodeSelectionCount > 1 ? store.flipSelectedNodes('h') : store.flipSelected('h', 'playfield'); return;
        case 'flip-v': e.preventDefault(); store.nodeSelectionCount > 1 ? store.flipSelectedNodes('v') : store.flipSelected('v', 'playfield'); return;
        case 'hs-newcombo': case 'hs-whistle': case 'hs-finish': case 'hs-clap': {
          // v241: 放置工具 (circle/slider/spinner) 下预设下次放下物件的 NC/音效 (stable 放置态);
          // select 工具维持原语义 (选中物件 / 时间轴选中节点 v213)
          const bit = id === 'hs-newcombo' ? 0 : id === 'hs-whistle' ? 2 : id === 'hs-finish' ? 4 : 8;
          if (store.tool !== 'select') {
            if (bit === 0) store.togglePlaceNewCombo(); else store.togglePlaceHitSound(bit);
          } else if (bit === 0) store.toggleSelectedNewCombo();
          else if (store.selectedEdges.size > 0) store.toggleEdgeHitSound(bit);
          else store.toggleSelectedHitSound(bit);
          return;
        }
        case 'jump-last': {
          const bm = store.beatmap; if (!bm || bm.hitObjects.length === 0) return;
          store.seek(Math.max(...bm.hitObjects.map(o => o.time))); return;
        }
        case 'delete':
          // v424: 节点选区非空优先批量删锚点 (物件+节点同选时优先节点 — 节点选区是更精确的
          //   用户意图, 避免误删整个物件); 节点选区为空维持删物件/绿线现状
          if (store.selectedNodes.size) { store.deleteSelectedNodes(); return; }
          store.deleteSelected(); return;
        case 'cancel':
          // v117: 节点选区优先退出 (Esc 退出节点层, 再按才清物件选区)
          if (store.selectedNodes.size) { store.clearNodeSelection(); return; }
          store.pendingSlider = []; store.pendingSpinner = null; store.clearSelection(); store.emit(); return;
        case 'ctrl-left': case 'ctrl-right': case 'ctrl-up': case 'ctrl-down': {
          const bm = store.beatmap; if (!bm) return;
          const v = ({ 'ctrl-left': [-1, 0], 'ctrl-right': [1, 0], 'ctrl-up': [0, -1], 'ctrl-down': [0, 1] } as const)[id];
          // v728: 选中滑条节点时 Ctrl+方向键移动节点 1px (红锚点对一起移动)
          if (store.nodeSelectionCount > 0 && !store.lockNotes) { e.preventDefault(); store.nudgeSelectedNodes(v[0], v[1]); return; }
          if (store.selected.size) { // v55: 有选区 = 逐 px 移动选中物件 (stable 同款)
            e.preventDefault(); store.nudgeSelectedPosition(v[0], v[1]); return;
          }
          if (id === 'ctrl-left' || id === 'ctrl-right') { // 无选区 Ctrl+←/→ = 跳到前/后一个物件
            store.pause();
            const dir = id === 'ctrl-left' ? -1 : 1;
            const times = bm.hitObjects.map(o => o.time).sort((a, b) => a - b);
            const t = dir < 0 ? [...times].reverse().find(x => x < store.currentTime - 1) : times.find(x => x > store.currentTime + 1);
            if (t !== undefined) store.seek(t);
            return;
          }
          jumpBookmark(id === 'ctrl-up' ? -1 : 1); return; // 无选区 Ctrl+↑/↓ = 书签跳转 (旧行为)
        }
        case 'seek-left': case 'seek-right': {
          const bm = store.beatmap; if (!bm) return;
          store.pause();
          // v45: 对齐 lazer EditorClock.seek — 按当前节拍吸附步进并落回节拍网格 (Shift = 4 拍)
          store.seek(seekByBeats(bm.timingPoints, store.beatSnap, store.currentTime, id === 'seek-left' ? -1 : 1, e.shiftKey ? 4 : 1));
          return;
        }
        case 'bookmark-prev': jumpBookmark(-1); return; // v158: ↑/↓ 跳到前/后一条书签 (蓝线)
        case 'bookmark-next': jumpBookmark(1); return;
        // Timing (Electron 下原生菜单注册 accelerator 先行; 浏览器走这里)
        case 'timing-open-settings': setTab('timing'); return;
        case 'align-all': e.preventDefault(); store.alignAll(); return; // v711: 一键对齐全部
        default: return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showLibrary, showSkin, testPlay, showBackups]);

  // v77: Electron 原生 "文件" 菜单命令 (保存/打开难度); 非 Electron 无操作
  useEffect(() => {
    const ed = getElectronAPI();
    if (!ed) return;
    return ed.onMenuCommand(async (cmd) => {
      if (testPlayRef.current) return; // v287: 测试游玩期间屏蔽菜单命令 (F6 等 accelerator 不切页签)
      if (showBackupsRef.current) return; // v707: 备份预览期间屏蔽编辑/换图命令
      // v538: Electron 原生菜单的 undo/redo 同样路由到布局历史
      if (isUiLayoutEditorOpen() && cmd.type === 'edit-undo') { undoUiLayout(); return; }
      if (isUiLayoutEditorOpen() && cmd.type === 'edit-redo') { redoUiLayout(); return; }
      // v727: Electron 菜单撤销/重做在合并窗口打开时同样走窗口内历史
      if (store.conversionDialog === 'mergeOrder' && (cmd.type === 'edit-undo' || cmd.type === 'edit-redo')) {
        mergeOrderHistoryStep(cmd.type === 'edit-redo');
        return;
      }
      // v728: Electron 菜单复制/粘贴/删除/反转在合并窗口内走窗口动作
      if (store.conversionDialog === 'mergeOrder') {
        if (cmd.type === 'edit-copy') { mergeOrderActionStep('copy'); return; }
        if (cmd.type === 'edit-paste') { mergeOrderActionStep('paste'); return; }
        if (cmd.type === 'edit-delete') { mergeOrderActionStep('delete'); return; }
        if (cmd.type === 'edit-reverse') { mergeOrderActionStep('reverse'); return; }
      }
      // v156: Timing 菜单 — 页签跳转/平移弹窗在 App 层处理, 其余命令走 handleMenuCommand
      if (cmd.type === 'timing-open-settings') { setTab('timing'); return; }
      if (cmd.type === 'bpm-detect-song') { store.openBpmDetect(); return; } // v508: 测全曲 timing
      if (cmd.type === 'bpm-detect-bookmark') { store.openBpmDetectBookmark(); return; } // v508: 测当前 bookmark 区间
      if (cmd.type === 'timing-shift-all') { setShowShiftAll(true); return; }
      if (cmd.type === 'save-as-difficulty') { if (store.beatmap && store.mapSource) setShowSaveAs(true); return; } // v612
      if (cmd.type === 'open-backups') { if (store.beatmap && store.mapSource) setShowBackups(true); return; } // v707: 备份浏览器
      if (cmd.type === 'reload-map') { void reloadMapRef.current(); return; } // v480: Ctrl+R 菜单命令 → 谱面刷新 (含未保存警告)
      if (cmd.type === 'check-update') { void manualCheckUpdate(); return; } // v493: 关于菜单「检查更新」
      if (!store.transformDialog && dispatchAnchorStampMenuCommand(cmd.type)) return; // v519: 变换窗口优先, 其余几何命令路由到活动模板
      await handleMenuCommand(cmd, () => setTab('setup')); // v521: 新建及未保存确认重入都进入 Song Setup
      if (cmd.type === 'open') setShowLibrary(false);
    });
  }, []);

  // v185: 每 10 分钟自动备份一次 (仅 Electron 生效; 内容与上次备份相同由主进程改名为最新时间去重)
  useEffect(() => {
    const t = setInterval(() => { void store.backupNow('auto'); }, 10 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  // v381: 枚举下拉框滚轮循环 — 一个全局监听覆盖全部 <select> (悬停滚轮切换, 首尾循环)
  useEffect(() => installSelectWheelCycle(), []);

  // v388: 数值框滚轮调值 — 一个全局监听覆盖全部 input[type=number] (悬停滚轮改值, 不滚背景)
  useEffect(() => installNumberWheel(), []);

  // v156: Timing 菜单勾选状态上报 (节拍类型 radio = 当前生效红线拍号, 节拍器 checkbox; 值变化才发)
  useEffect(() => {
    const api = getElectronAPI();
    if (!api) return;
    let last = '';
    const report = () => {
      const key = `${store.timingMeterAtCurrent()}|${store.metronome}`;
      if (key === last) return;
      last = key;
      api.menuTimingState({ meter: store.timingMeterAtCurrent(), metronome: store.metronome });
    };
    report();
    return store.subscribe(report);
  }, []);

  // v386: 设置菜单 editorPrefs 勾选状态上报 (数值框拖动调值 / 物件移动死区 2px / v443 滑条长度 1/2 细分 / v684 锚点点击; 值变化才发, 主进程据此重建勾选)
  useEffect(() => {
    const api = getElectronAPI();
    if (!api) return;
    let last = '';
    const report = () => {
      const key = `${editorPrefs.dragAdjustNumbers}|${editorPrefs.moveDeadzone2px}|${editorPrefs.sliderHalfSnap}|${editorPrefs.svRedlineBoost}|${editorPrefs.svTailRestore}|${editorPrefs.clickSelectSliderNodes}`; // v455: +svRedlineBoost; v457: +svTailRestore; v684: +clickSelectSliderNodes
      if (key === last) return;
      last = key;
      api.menuEditorPrefsState({ dragAdjustNumbers: editorPrefs.dragAdjustNumbers, moveDeadzone2px: editorPrefs.moveDeadzone2px, sliderHalfSnap: editorPrefs.sliderHalfSnap, svRedlineBoost: editorPrefs.svRedlineBoost, svTailRestore: editorPrefs.svTailRestore, clickSelectSliderNodes: editorPrefs.clickSelectSliderNodes });
    };
    report();
    return store.subscribe(report);
  }, []);

  // v209: 编辑菜单置灰状态上报 (有谱面/有选中/剪贴板有内容; 值变化才发, 主进程据此重建菜单)
  // v212: 扩 hasSlider/selMulti (作图菜单「滑条转连打」「合并滑条」置灰用)
  // v236: 扩 selSingleSlider (作图菜单「对称滑条」置灰用 — 恰好选中 1 个滑条)
  useEffect(() => {
    const api = getElectronAPI();
    if (!api) return;
    let last = '';
    const report = () => {
      const bm = store.beatmap;
      const selCount = store.selected.size;
      const s = {
        hasMap: !!bm,
        hasSelection: selCount > 0,
        hasClipboard: store.hasClipboard(),
        hasSlider: !!bm && bm.hitObjects.some(o => store.selected.has(o.id) && o.type === 'slider'),
        selMulti: selCount >= 2,
        // v719: 恰好选中 >=2 个物件且全部是滑条 — 自定义锚点顺序合并
        selMultiSliders: selCount >= 2 && !!bm && bm.hitObjects.filter(o => store.selected.has(o.id)).length >= 2
          && bm.hitObjects.filter(o => store.selected.has(o.id)).every(o => o.type === 'slider'),
        selSingleSlider: selCount === 1 && !!bm && bm.hitObjects.some(o => store.selected.has(o.id) && o.type === 'slider'),
      };
      const key = `${s.hasMap}|${s.hasSelection}|${s.hasClipboard}|${s.hasSlider}|${s.selMulti}|${s.selMultiSliders}|${s.selSingleSlider}`;
      if (key === last) return;
      last = key;
      api.menuEditState(s);
    };
    report();
    return store.subscribe(report);
  }, []);

  // v120: 未保存改动 — Electron 关窗被主进程拦下后弹保存/废弃提示; 浏览器/标签页关闭走 beforeunload 原生提示
  useEffect(() => {
    const ed = getElectronAPI();
    if (ed) return ed.onCloseRequest(() => { store.guardUnsaved(() => ed.confirmClose()); });
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (store.dirty) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // v141: 废弃「拖文件进窗口打开谱面」(.osz/.osu/补音频背景 + 拖放遮罩) — 用不到; 开谱面走曲库/菜单
  const bm = store.beatmap;

  return (
    // v217: 外层撑满窗口不缩放; 内层布局尺寸 = 视口/zoom, 经 zoom 缩放后恰好填满窗口
    <div className="h-screen w-screen overflow-hidden bg-[#0d0d12] text-white relative">
    <div
      className="ui-zoom-root flex flex-col overflow-hidden relative"
      style={{ zoom: uiZoom, width: `${100 / uiZoom}vw`, height: `${100 / uiZoom}vh`, '--fs-comp': fsComp, '--ui-zoom': uiZoom } as CSSProperties}
    >
      {/* v127: 原 h-12 顶部标题行 (粉色加粗标题文字) 已删除 — 无实际功能 */}

      {/* v280: 应用内菜单栏 — hideTitleBar 时 Windows WCO 不渲染原生菜单栏, 自绘菜单条替代 (VS Code 风格);
          v281: 两种标题栏模式统一用自绘菜单条 (非隐藏模式下原生菜单栏由主进程 autoHideMenuBar 隐藏) */}
      <MenuBar overlay={hideTitleBar} />

      {/* 页签栏 (stable 风格大页签: compose / timing / song setup) */}
      {/* v263: 窗口条隐藏模式保留自绘页签, 各按钮 no-drag; v593: 页签行本身也 no-drag, 不再拖窗口;
          v280 二轮: 页签栏不再 paddingRight — overlay 窗口按钮 (高 32px) 只覆盖窗口顶行 (= 菜单条行,
          菜单条自身留白 140), 页签栏在其下不被覆盖 (原 140 留白导致音量/显示设置按钮被无故左移) */}
      <div className="flex items-stretch gap-1 px-3 bg-[#101016] border-b border-white/10 shrink-0" data-app-chrome
        style={hideTitleBar ? { WebkitAppRegion: 'no-drag' } as CSSProperties : undefined}> {/* v593: 页签行同样禁止拖动窗口 */}
        {([['edit', 'compose', 'tab-compose'], ['timing', 'timing', 'tab-timing']] as const).map(([id, label, action]) => (
          <UiControl key={id} id={`chrome.tab.${id === 'edit' ? 'compose' : id}`}>
            <button onClick={() => setTab(id)}
              style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
              className={`px-7 py-2 text-lg tracking-wide transition-colors ${tab === id ? 'bg-[#2563eb] text-white font-bold rounded-t-md mt-1' : 'text-white/45 hover:text-white/80'}`}>
              <UiText id={`chrome.tab.${id === 'edit' ? 'compose' : id}`} textKey={`app.tab_${id === 'edit' ? 'compose' : id}`}>{label}</UiText> <span className="opacity-50 text-xs">{hotkeyLabel(action)}</span>{/* v352: F1/F2 提示 */}
            </button>
          </UiControl>
        ))}
        <UiControl id="chrome.tab.setup">
          <button onClick={() => setTab('setup')}
            style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            className={`px-7 py-2 text-lg tracking-wide transition-colors ${tab === 'setup' ? 'bg-[#2563eb] text-white font-bold rounded-t-md mt-1' : 'text-white/45 hover:text-white/80'}`}>
            <UiText id="chrome.tab.setup" textKey="app.tab_setup">song setup</UiText> <span className="opacity-50 text-xs">{hotkeyLabel('tab-setup')}</span>{/* v352: F3 提示 */}
          </button>
        </UiControl>
        {/* v184: 谱面信息从游玩区左下角移到页签栏 — v186: song setup 在谱面信息左边, flex-1 居中尽量靠窗口中间 (所有页签可见);
            仍分两个 Label: 左 = 名称 (艺术家-歌曲名[难度名], 未保存指示器/保存反馈随行), 右 = 谱面数据 (CS/AR/物件数/★星数);
            (原 v111 左下角 / v124 未保存指示器 / v169 两段拆分, 位置属性 data-dirty-indicator/data-save-message 不变) */}
        {bm && (
          <div className="flex-1 flex items-center justify-center gap-2 min-w-0 pointer-events-none">
            <div className={`text-xs bg-black/60 rounded px-2 py-1 truncate min-w-0 max-w-[28rem] ${store.saveMessage ? (store.saveMessage.startsWith(t('app.save_failed', 'Save failed')) ? 'text-red-400' : 'text-emerald-400') : 'text-white/50'}`}
              {...(store.saveMessage ? { 'data-save-message': store.saveMessage } : {})}>
              {store.dirty && <b className="text-white/90" data-dirty-indicator>[<span className="inline-block w-2 h-2 rounded-full bg-white/90 align-middle" /> {t('app.unsaved', 'Unsaved')}] </b>}
              {store.saveMessage && <b>[{store.saveMessage.split(':')[0]}] </b>}
              {bm.metadata.artist} - {bm.metadata.title} [{bm.metadata.version}]
            </div>
            <div className="text-xs bg-black/60 rounded px-2 py-1 text-white/50 whitespace-nowrap shrink-0">
              CS{bm.difficulty.cs} AR{bm.difficulty.ar} · {t('app.object_count', '{n} objects', { n: bm.hitObjects.length })}
              {store.starRating !== null && <> · <Star className="inline w-3 h-3 -mt-0.5 fill-current" />{store.starRating.toFixed(2)}</>}{/* v167: 星数 (lazer 移植, 防抖异步重算); v181: ★→lucide Star */}
            </div>
          </div>
        )}
        {!bm && <div className="flex-1" />}
        {/* v132: 显示设置 — 页签栏右侧按钮 (皮肤颜色/滑条轨迹线/缩圈/滑条渐出/点击特效) */}
        {/* v144: 音量设置 — 显示设置左侧按钮 (主音量/歌曲音量/音效音量) */}
        <UiControl id="chrome.volume">
          <button onClick={() => store.setVolumePanelOpen(!store.volumePanelOpen)}
            data-volume-panel-btn style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            className={`self-center px-3 py-1 rounded text-sm transition-colors ${store.volumePanelOpen ? 'bg-red-500/40 border border-red-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.volume_title', 'Volume settings: master / music / effects volume')}>
            <UiIcon id="chrome.volume"><Volume2 className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="chrome.volume" textKey="app.volume">Volume</UiText>
          </button>
        </UiControl>
        {/* v286: 快捷键设置 — 显示设置左侧按钮 (自定义改键) */}
        <UiControl id="chrome.hotkeys">
          <button onClick={() => store.setHotkeyPanelOpen(!store.hotkeyPanelOpen)}
            data-hotkey-panel-btn style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            className={`self-center px-3 py-1 rounded text-sm transition-colors ${store.hotkeyPanelOpen ? 'bg-red-500/40 border border-red-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.hotkeys_title', 'Hotkey settings: view/customize all hotkeys')}>
            <UiIcon id="chrome.hotkeys"><Keyboard className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="chrome.hotkeys" textKey="app.hotkeys">Hotkeys</UiText>
          </button>
        </UiControl>
        <UiControl id="chrome.display">
          <button onClick={() => store.setDisplayPanelOpen(!store.displayPanelOpen)}
            data-display-panel-btn style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            className={`self-center px-3 py-1 rounded text-sm transition-colors ${store.displayPanelOpen ? 'bg-red-500/40 border border-red-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.display_settings_title', 'Display settings: skin colors / slider track lines / approach circles / slider fade-out / note click effects toggles')}>
            <UiIcon id="chrome.display"><Eye className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="chrome.display" textKey="app.display_settings">Display Settings</UiText>
          </button>
        </UiControl>
        <UiControl id="chrome.layout-editor">
          <button onClick={openUiLayoutEditor} data-ui-layout-open
            style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            className="self-center px-3 py-1 rounded text-sm transition-colors bg-white/10 hover:bg-white/20"
            title={t('uiLayout.title', 'Customize UI Layout')}>
            <UiIcon id="chrome.layout-editor"><LayoutDashboard className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="chrome.layout-editor" textKey="uiLayout.open">Customize Layout</UiText>
          </button>
        </UiControl>
        {/* v350: 刷新谱面 — 外部修改 .osu 后从磁盘重载 (无磁盘来源时禁用) */}
        <UiControl id="chrome.reload">
          <button onClick={() => { void reloadMap(); }}
            data-reload-map-btn disabled={!store.mapSource || reloadingMap}
            style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            className="self-center px-3 py-1 rounded text-sm transition-colors bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed"
            title={t('app.reload_map_title', 'Reload the current beatmap from disk (picks up external edits, e.g. from osu! or a text editor; unsaved changes are discarded)')}>
            <UiIcon id="chrome.reload"><RefreshCw className={`inline-block w-4 h-4 mr-1 -mt-0.5${reloadingMap ? ' animate-spin' : ''}`} /></UiIcon><UiText id="chrome.reload" textKey="app.reload_map">Reload</UiText>
          </button>
        </UiControl>
        {/* v346: 语言切换 (简体中文/繁體中文/English) */}
        <UiControl id="chrome.language"><LangSwitcher /></UiControl>
      </div>

      {/* v129: 主区 = 相对容器 — edit 页签时 EditorCanvas 铺满底层 (absolute inset-0 z-0),
          上/下时间轴与左右侧栏改半透明浮层 (z-10), 能看到背后游玩的物件;
          浮层列整体 pointer-events-none, 各面板 pointer-events-auto (中央空隙点击直达画布);
          游玩区在画布内预留: 上 93+18=111px / 下 82+10=92px (见 EditorCanvas viewTransform v129; 面板行高改动需同步) */}
      <div className="flex-1 relative min-h-0">
        {tab === 'edit' && (
          <div className="absolute inset-0 z-0"><EditorCanvas /></div>
        )}
        <div className="absolute inset-0 z-10 flex flex-col pointer-events-none">
      {/* 上方大时间轴(附近物件) + 右上角选区间距信息 (v45: 同行; v70: 全部页签显示, 原 UI 排在其下; v129: 半透明浮层) */}
      {/* v404: data-ui-interactive — 可交互 UI 优先于物件穿透 (锚点仍可穿透, EditorCanvas 捕获拦截) */}
      <div className="shrink-0 border-b border-white/10 flex items-stretch pointer-events-auto" data-ui-interactive>
        {/* v127: WaveformPanel 悬浮窗已废弃 — 波形/频谱默认画在 TopTimeline 背景 (右侧按钮切模式/层级) */}
        <div className="flex-1 min-w-0 relative">
          <TopTimeline timingMode={tab === 'timing'} />
        </div>
        <SelectionInfoPanel />
      </div>

      {/* v108: 左侧栏 — 原工具栏从「曲库」到「重做」的全部控件 (控件略放大, 功能组间分隔线);
          v109: 层级移到主区域行 (上时间轴之下/下时间轴之上, 与右侧 Inspector 同级), 宽度与右栏一致 w-56;
          v129: 背景半透明 /75 (能看到背后游玩的物件) + pointer-events-auto (浮层列整体 none) */}
      <div className="flex-1 flex min-h-0">
        {/* 左侧栏 */}
        {/* v428: 同 v426 右栏方案 — 视觉宽度恒定 224px (布局宽 = 224/zoom 抵消根容器 CSS zoom), 小窗口下左栏控件不再被压换行;
            栏内按钮/标签行统一 whitespace-nowrap (含曲库皮肤半宽/工具/各开关/Grid Snap/间距旋转行/撤销重做, PanNumInput 同步), 只改样式不改功能 */}
        {/* v432: overflow-x-clip 兜底 — 左栏出现横向滚动 = bug (v432 实测 Rotation 输入溢出栏外 61px), 各行已重构为
            label shrink-0 + 输入框 flex-1 min-w-0 (主修复); 裁剪只是最后防线, 会掩盖未来的视觉溢出,
            但 ui-audit col-hscroll 按 scrollWidth 口径检测, 超出行照样被抓 — 有恃无恐才加裁剪 */}
        <UiControl id="sidebar.left.panel">
        <div className="shrink-0 bg-[#16161d]/75 border-r border-white/10 overflow-y-auto overflow-x-clip flex flex-col gap-1.5 px-2 py-2 text-sm pointer-events-auto" data-ui-interactive
          style={{ width: 224 / uiZoom }}>
          {/* 文件 (v151: 曲库/皮肤各半宽, 并排一行) */}
          <div className="flex gap-1.5">
            <UiControl id="sidebar.left.library"><button onClick={() => setShowLibrary(true)} className="flex-1 min-w-0 text-left px-3 py-1.5 rounded whitespace-nowrap bg-white/10 hover:bg-white/20" title={t('app.song_library_title', 'Browse the osu! Songs folder, pick a song and difficulty')}><UiIcon id="sidebar.left.library"><FolderOpen className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.library" textKey="app.song_library">Library</UiText></button></UiControl>{/* v428: en 'Song Library'→'Library' — 半宽钮 101px 放不下 (v430 实测 117), 砍修饰词; zh 曲库不变, 全名在 title */}
            <UiControl id="sidebar.left.skin"><button onClick={() => setShowSkin(true)} className="flex-1 min-w-0 text-left px-3 py-1.5 rounded whitespace-nowrap bg-white/10 hover:bg-white/20" title={t('app.skin_title', 'Pick an osu! skin folder (textures + hitsounds); the choice is remembered')}><UiIcon id="sidebar.left.skin"><Palette className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.skin" textKey="app.skin">Skin</UiText></button></UiControl>
          </div>
          {/* v81: 旧「打开文件」「导出」按钮已删除 (无用: 打开走曲库/拖拽, 保存走 Ctrl+S) */}
          <div className="h-px bg-white/15 mx-1 my-0.5" />
          {/* 工具 (v151: 常用按钮放大 — 一行一个, 整行宽) */}
          <div className="flex flex-col gap-1.5">
            {TOOLS.map(tool => (
              <UiControl key={tool.id} id={`sidebar.left.tool.${tool.id}`}>
                <button onClick={() => { store.tool = tool.id; store.pendingSlider = []; store.pendingSpinner = null; store.emit(); }}
                  className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap ${store.tool === tool.id ? 'bg-pink-500/30 border border-pink-400/40 font-bold' : 'bg-white/10 hover:bg-white/20'}`}>
                  <UiIcon id={`sidebar.left.tool.${tool.id}`}><tool.icon className="inline-block w-4 h-4 mr-1.5 -mt-0.5" /></UiIcon><UiText id={`sidebar.left.tool.${tool.id}`} textKey={tool.labelKey}>{tool.label}</UiText> <span className="opacity-50 text-xs">{hotkeyLabel(tool.action)}</span>
                </button>
              </UiControl>
            ))}
          </div>
          <div className="h-px bg-white/15 mx-1 my-0.5" />
          {/* 节拍吸附 */}
          <label className="flex items-center gap-1.5 text-sm text-white/70 px-1 whitespace-nowrap">
            {t('app.beat_snap_divisor', 'Beat Snap Divisor 1/')}
            <UiControl id="sidebar.left.beat-snap"><select value={store.beatSnap} onChange={e => { store.beatSnap = parseInt(e.target.value); store.emit(); }}
              className="bg-black/40 border border-white/15 rounded px-1.5 py-1">
              {BEAT_SNAP_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
            </select></UiControl>
          </label>
          <div className="h-px bg-white/15 mx-1 my-0.5" />
          {/* 锁定间距 (v351: 高亮改橘色, 与锁定物件同色系 — 用户反馈左栏颜色太杂) */}
          <UiControl id="sidebar.left.distance-toggle"><button onClick={() => { store.distanceLock = !store.distanceLock; store.emit(); }}
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap ${store.distanceLock ? 'bg-amber-500/40 border border-amber-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.distance_snap_title', 'Distance Snap: keep a fixed distance between the new object and the previous one')}>
            <UiIcon id="sidebar.left.distance-toggle"><Ruler className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.distance-toggle" textKey="app.distance_snap">Distance Snap</UiText>
          </button></UiControl>
          {/* v45: 锁定间距倍率控制 (DistanceSpacing), 与右上角 Prev/Next 同单位; v149: 上限 10x, 滑条拉满控件宽度 */}
          <label className="w-full flex items-center gap-1.5 text-sm text-white/70 px-1 whitespace-nowrap" title={t('app.distance_snap_multiplier_title', 'Distance snap multiplier: 1x = distance the slider ball travels per beat = 100×SliderMultiplier×current SV px (same as lazer, varies with SV)')}>
            <UiControl id="sidebar.left.distance-range"><input type="range" min={0.1} max={10} step={0.05} disabled={!bm} data-ds-input="range"
              value={bm?.editor.distanceSpacing ?? 1}
              onChange={e => store.setEditorField('distanceSpacing', parseFloat(e.target.value))} // v345: 入 undo (拖动连写自动合并)
              className="flex-1 min-w-0 h-7 accent-amber-400" /></UiControl> {/* v428: h-7 — 原生 range 默认太矮, 0.6 档视觉 <14px (v430 实测 9.6), 与右栏控件同高 */}
            <UiControl id="sidebar.left.distance-value"><input type="number" min={0.1} max={10} step={0.05} disabled={!bm} data-ds-input="number"
              value={bm ? Math.round(bm.editor.distanceSpacing * 100) / 100 : 1}
              onChange={e => {
                const v = parseFloat(e.target.value);
                if (store.beatmap && isFinite(v)) store.setEditorField('distanceSpacing', Math.max(0.1, Math.min(10, v))); // v345: 入 undo
              }}
              className="w-14 shrink-0 bg-black/40 border border-white/15 rounded px-1 py-0.5 text-right" /></UiControl>
            <span className="shrink-0">x</span>
          </label>
          {/* v115: 锁定物件 (stable 「编辑 > Lock Notes」): 开启后无法移动/修改/删除任何已有物件; 放置新物件/粘贴/绿线编辑不受影响 */}
          <UiControl id="sidebar.left.lock-notes"><button onClick={() => { store.lockNotes = !store.lockNotes; store.emitSelection(); }}
            data-lock-notes="toggle"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap ${store.lockNotes ? 'bg-amber-500/40 border border-amber-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.lock_notes_title', 'Lock Notes: objects cannot be moved/modified/deleted while on; placing new objects and inherited timing point editing are unaffected')}>
            <UiIcon id="sidebar.left.lock-notes" state={store.lockNotes ? 'active' : 'default'}>{store.lockNotes
              ? <Lock className="inline-block w-4 h-4 mr-1 -mt-0.5" />
              : <LockOpen className="inline-block w-4 h-4 mr-1 -mt-0.5" />}</UiIcon><UiText id="sidebar.left.lock-notes" textKey="app.lock_notes">Lock Notes</UiText>
          </button></UiControl>
          {/* v406: 滑条尾吸附节拍开关 (editorPrefs.sliderTailSnap, localStorage 持久化):
              关 = 放置拖尾与节点编辑后的滑条长度直通几何全长, 不吸附当前细分; 开 = 现状 (吸附当前细分的 1/2) */}
          <UiControl id="sidebar.left.slider-tail-snap"><button onClick={() => store.setEditorPref('sliderTailSnap', !editorPrefs.sliderTailSnap)}
            data-slider-tail-snap="toggle"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap ${editorPrefs.sliderTailSnap ? 'bg-cyan-500/40 border border-cyan-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.slider_tail_snap_title', 'Slider tail beat snap: on = slider length snaps to the beat divisor (current divisor x1/2) when placing and after node edits; off = length follows the raw geometry')}>
            <UiIcon id="sidebar.left.slider-tail-snap"><Magnet className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.slider-tail-snap" textKey="app.slider_tail_snap">Slider Tail Snap</UiText>
          </button></UiControl>
          <div className="h-px bg-white/15 mx-1 my-0.5" />
          {/* v223: 游玩区平移/缩放 — 开启后按住鼠标中键拖动游玩区域; x/y/缩放输入框实时显示并可设定 (视图辅助, 不入谱面)
              v224: 开关半宽 + 缩放同行 (放按钮后); x/y 两个输入框平分下一行
              v391: 加旋转 — 开关改独占一行 (撤销 v224 同行), 下一行缩放/旋转平分, x/y 行不变 */}
          <div className="flex items-center gap-1.5">
            <UiControl id="sidebar.left.pan-toggle"><button onClick={() => { store.playfieldPanEnabled = !store.playfieldPanEnabled; store.emit(); }}
              data-pan-input="toggle"
              className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap ${store.playfieldPanEnabled ? 'bg-cyan-500/40 border border-cyan-400/50' : 'bg-white/10 hover:bg-white/20'}`}
              title={t('app.playfield_pan_title', 'Playfield pan: hold the middle mouse button to drag the playfield; x/y = offset (osu px), zoom = scale (default 1.0), rot = rotation degrees around the playfield centre; turning off restores the default view (values are kept)')}>
              <UiIcon id="sidebar.left.pan-toggle"><Move className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.pan-toggle" textKey="app.playfield_pan">Playfield Pan</UiText>
            </button></UiControl>
          </div>
          {/* v432 曾拆两行防英文溢出; v435: 恢复单行紧凑 — Zoom/Rot 两个输入框平分一行 (同 x/y 行),
              用户反馈独占一行的输入框过大; en 标签本来就短 (Zoom/Rot), zh 缩放/旋转更短 */}
          <div className="flex items-center gap-1.5 text-sm text-white/70 px-1 whitespace-nowrap">
            {/* v367: 缩放精细度 ×10 — 步进 0.1→0.01, 显示 2 位→3 位小数 (用户反馈调整精细度不够) */}
            <PanNumInput id="sidebar.left.pan-zoom" label="Zoom" labelKey="app.playfield_zoom" grow value={Math.round(store.playfieldScale * 1000) / 1000} step={0.01} min={0.1} max={10} digits={3}
              onCommit={v => { store.playfieldScale = v; store.emit(); }} />
            {/* v391: 旋转 (度, 绕游玩区中心; 1 位小数) */}
            <PanNumInput id="sidebar.left.pan-rotation" label="Rot" labelKey="app.playfield_rot" grow value={Math.round(store.playfieldRotation * 10) / 10} step={1} digits={1}
              onCommit={v => { store.playfieldRotation = v; store.emit(); }} />
          </div>
          <div className="flex items-center gap-1.5 text-sm text-white/70 px-1 whitespace-nowrap">
            <PanNumInput id="sidebar.left.pan-x" label="x" grow value={Math.round(store.playfieldPanX * 10) / 10} step={1}
              onCommit={v => { store.playfieldPanX = v; store.emit(); }} />
            <PanNumInput id="sidebar.left.pan-y" label="y" grow value={Math.round(store.playfieldPanY * 10) / 10} step={1}
              onCommit={v => { store.playfieldPanY = v; store.emit(); }} />
          </div>
          <div className="h-px bg-white/15 mx-1 my-0.5" />
          {/* v56: 网格吸附 (lazer OsuGridToolboxGroup): 开关 + 类型 + 间距 (写回 GridSize) + 旋转 (圆形禁用);
              v151: 吸附开关与类型下拉各半宽放一行; 间距/旋转原同行, v432 拆两行 (英文放不下) */}
          <div className="flex gap-1.5">
            <UiControl id="sidebar.left.grid-toggle"><button onClick={() => { store.gridSnap = !store.gridSnap; store.emit(); }}
              className={`flex-1 min-w-0 text-left px-3 py-1.5 rounded whitespace-nowrap ${store.gridSnap ? 'bg-cyan-500/40 border border-cyan-400/50' : 'bg-white/10 hover:bg-white/20'}`}
              title={t('app.grid_snap_title', 'Grid Snap: snap placement/dragging to a position grid (priority: object snap > distance snap > grid)')}>
              <UiIcon id="sidebar.left.grid-toggle"><Grid3x3 className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.grid-toggle" textKey="app.grid_snap">Grid Snap</UiText>
            </button></UiControl>
            <UiControl id="sidebar.left.grid-type"><select value={store.gridType} data-grid-input="type"
              onChange={e => {
                store.setGridType(e.target.value as 'square' | 'triangle' | 'circle' | 'none'); // v119: none = 无网格; v321 (F25): setter 内持久化
                const period = rotationPeriod(store.gridType); // lazer: 切换类型按周期归一旋转 (正方形 ±45, 三角形 ±30)
                if (period !== null) store.setGridRotation(normalizeRotation(store.gridRotation, period)); // v278: 走 setter 持久化
                store.emit();
              }}
              className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded px-1.5 py-1 text-sm" title={t('app.grid_type_title', 'Grid type (lazer PositionSnapGridType; "no grid" disables both display and snapping, closer to gameplay)')}>
              <option value="square">{t('app.grid_square', 'Square')}</option>
              <option value="triangle">{t('app.grid_triangle', 'Triangle')}</option>
              <option value="circle">{t('app.grid_circle', 'Circle')}</option>
              <option value="none">{t('app.grid_none', 'No Grid')}</option>
            </select></UiControl>
          </div>
          {/* v432 曾拆两行防英文溢出; v435: 恢复单行紧凑 — en 'Rotation' 简写为 'Rot' (用户点名认可,
              与 Playfield Pan 的 Rot 一致), Spacing/Rot 输入框 flex-1 平分剩余宽度, 不再独占整行 */}
          <div className="flex items-center gap-1.5 text-sm text-white/70 px-1 whitespace-nowrap" title={t('app.grid_spacing_title', 'Grid spacing (lazer GridLineSpacing 4..256, written back to [Editor] GridSize)')}>
            <span className="shrink-0">{t('app.grid_spacing', 'Space')}</span> {/* v435b: en 'Spacing'→'Space' (用户反馈, 更短) */}
            <GridSpacingInput disabled={!bm} />
            <span className="shrink-0">px</span>
            <span className="shrink-0" title={t('app.grid_rotation_title', 'Grid rotation (degrees; disabled for circle grid — lazer GridLinesRotation.Disabled)')}>{t('app.grid_rotation', 'Rot')}</span>
            <UiControl id="sidebar.left.grid-rotation"><input type="number" step={1} disabled={!bm || store.gridType === 'circle' || store.gridType === 'none'} data-grid-input="rotation"
              value={Math.round(store.gridRotation * 10) / 10}
              onChange={e => {
                const v = parseFloat(e.target.value);
                if (isFinite(v)) store.setGridRotation(Math.max(-180, Math.min(180, v))); // v278: 走 setter 持久化 (内含 emit)
              }}
              className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded px-1 py-0.5 text-right disabled:opacity-30" /></UiControl>
            <span className="shrink-0">°</span>
          </div>
          {/* v78: 自定义网格中心 (lazer StartPositionX/Y 可配): 开关 + x/y 输入; 画布上青色标记可拖拽 */}
          <UiControl id="sidebar.left.grid-origin-toggle"><button onClick={() => store.setGridOriginCustom(!store.gridOriginCustom)} disabled={!bm}
            data-grid-input="origin-toggle"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap disabled:opacity-30 ${store.gridOriginCustom ? 'bg-cyan-500/40 border border-cyan-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.grid_origin_title', 'Custom grid origin: grid/snapping uses the given point as origin (default: playfield center); the cyan marker on the canvas is draggable')}>
            <UiIcon id="sidebar.left.grid-origin-toggle"><Crosshair className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.grid-origin-toggle" textKey="app.grid_origin">Grid Origin</UiText>
          </button></UiControl>
          {store.gridOriginCustom && (
            <label className="flex items-center gap-1.5 text-sm text-white/70 px-1 whitespace-nowrap" title={t('app.grid_origin_coords_title', 'Grid origin coordinates (osu px; synced with the draggable canvas marker)')}>
              <UiControl id="sidebar.left.grid-origin-x"><input type="number" step={1} data-grid-input="origin-x" value={store.gridOrigin.x}
                onChange={e => { const v = parseFloat(e.target.value); if (isFinite(v)) store.setGridOrigin({ x: v, y: store.gridOrigin.y }); }}
                className="w-14 bg-black/40 border border-white/15 rounded px-1 py-0.5 text-right" /></UiControl>
              <UiControl id="sidebar.left.grid-origin-y"><input type="number" step={1} data-grid-input="origin-y" value={store.gridOrigin.y}
                onChange={e => { const v = parseFloat(e.target.value); if (isFinite(v)) store.setGridOrigin({ x: store.gridOrigin.x, y: v }); }}
                className="w-14 bg-black/40 border border-white/15 rounded px-1 py-0.5 text-right" /></UiControl>
            </label>
          )}
          {/* v235: 吸附到物件总开关 (默认开) — 控制放置/拖拽/节点拖拽的物件中心·滑条尾吸附 + 几何辅助/间距辅助线吸附 */}
          <UiControl id="sidebar.left.object-snap"><button onClick={() => store.setObjectSnapEnabled(!store.objectSnapEnabled)} disabled={!bm}
            data-grid-input="object-snap-toggle"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap disabled:opacity-30 ${store.objectSnapEnabled ? 'bg-cyan-500/40 border border-cyan-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.object_snap_title', "Snap to objects: snap to other objects' centers and slider ends when placing/dragging (incl. geometry/distance guide snapping); off = grid snap only (default on)")}>
            <UiIcon id="sidebar.left.object-snap"><Target className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.object-snap" textKey="app.object_snap">Snap to Objects</UiText>
          </button></UiControl>
          {/* v163: 限制物件在游玩区域内 (默认开 = 既有行为); 关闭后可拖动/放置物件到游玩区外 */}
          <UiControl id="sidebar.left.limit-playfield"><button onClick={() => store.setLimitToPlayfield(!store.limitToPlayfield)} disabled={!bm}
            data-grid-input="limit-playfield"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap disabled:opacity-30 ${store.limitToPlayfield ? 'bg-cyan-500/40 border border-cyan-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.limit_playfield_title', 'Limit objects to the playfield: objects stay inside the playfield when placed/dragged (default on); off allows placing outside (for shaping)')}>
            <UiIcon id="sidebar.left.limit-playfield"><Box className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.limit-playfield" textKey="app.limit_playfield">Limit to Playfield</UiText>
          </button></UiControl>
          <div className="h-px bg-white/15 mx-1 my-0.5" />
          {/* v84/v90: 辅助线 — 按钮 = 显示/隐藏总开关 (高亮=开); 旁「辅助线配置」开面板 (圆心点/三点圆/直线延伸线 + 显示范围) */}
          <UiControl id="sidebar.left.geo-toggle"><button onClick={() => store.setGeoEnabled(!store.geoEnabled)} disabled={!bm}
            data-geo-input="toggle"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap disabled:opacity-30 ${store.geoEnabled ? 'bg-red-500/40 border border-red-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.geo_lines_title', 'Geometry guides: show/hide guide points and lines (circle centers / 3-point circles / line extensions of selected sliders; snappable when placing and dragging)')}>
            <UiIcon id="sidebar.left.geo-toggle"><Magnet className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.geo-toggle" textKey="app.geo_lines">Guides</UiText>
          </button></UiControl>
          <UiControl id="sidebar.left.geo-config"><button onClick={() => store.setGeoPanelOpen(!store.geoPanelOpen)} disabled={!bm}
            data-geo-input="panel-toggle"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap disabled:opacity-30 ${store.geoPanelOpen ? 'bg-red-500/40 border border-red-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.geo_config_title', 'Guide settings: toggles for the three guide shapes + display scope')}>
            <UiIcon id="sidebar.left.geo-config"><Settings2 className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.geo-config" textKey="app.geo_config">Guide Settings</UiText>
          </button></UiControl>
          <div className="h-px bg-white/15 mx-1 my-0.5" />
          {/* v86: pattern 库 — 收藏选中物件为 pattern, 缩略图拖到游玩区落盘 (节拍时序, 跨 BPM 保结构) */}
          <UiControl id="sidebar.left.pattern"><button onClick={() => { store.loadPatternsIfNeeded(); store.setPatternPanelOpen(!store.patternPanelOpen); }} disabled={!bm}
            data-pattern-input="panel-toggle"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap disabled:opacity-30 ${store.patternPanelOpen ? 'bg-emerald-500/40 border border-emerald-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.pattern_library_title', 'Pattern library: bookmark selected objects, drag from the panel onto the playfield to place (recorded by beat intervals, supports SV/scale alignment)')}>
            <UiIcon id="sidebar.left.pattern"><Package className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.pattern" textKey="app.pattern_library">pattern</UiText>
          </button></UiControl>
          {/* v127: 波形/频谱显示开关 — 画在上方时间轴 (默认背景层, 时间轴右侧按钮切模式/层级); 原悬浮窗 (v103) 已废弃 */}
          <UiControl id="sidebar.left.waveform"><button onClick={() => store.setWavePanelOpen(!store.wavePanelOpen)} disabled={!bm}
            data-wave-input="toggle"
            className={`w-full text-left px-3 py-1.5 rounded whitespace-nowrap disabled:opacity-30 ${store.wavePanelOpen ? 'bg-emerald-500/40 border border-emerald-400/50' : 'bg-white/10 hover:bg-white/20'}`}
            title={t('app.waveform_title', 'Waveform: show the audio waveform/spectrogram on the top timeline (buttons on the right side of the timeline switch waveform/spectrogram and background/overlay)')}>
            <UiIcon id="sidebar.left.waveform"><AudioWaveform className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.waveform" textKey="app.waveform">Waveform</UiText>
          </button></UiControl>
          <div className="h-px bg-white/15 mx-1 my-0.5" />
          {/* 历史 */}
          <div className="flex gap-1.5">
            <UiControl id="sidebar.left.undo"><button onClick={() => store.undo()} disabled={!store.canUndo} className="flex-1 px-2 py-1.5 rounded whitespace-nowrap bg-white/10 hover:bg-white/20 disabled:opacity-30" title={hotkeyLabel('undo')}><UiIcon id="sidebar.left.undo"><Undo2 className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.undo" textKey="app.undo">Undo</UiText></button></UiControl>
            <UiControl id="sidebar.left.redo"><button onClick={() => store.redo()} disabled={!store.canRedo} className="flex-1 px-2 py-1.5 rounded whitespace-nowrap bg-white/10 hover:bg-white/20 disabled:opacity-30" title={hotkeyLabel('redo')}><UiIcon id="sidebar.left.redo"><Redo2 className="inline-block w-4 h-4 mr-1 -mt-0.5" /></UiIcon><UiText id="sidebar.left.redo" textKey="app.redo">Redo</UiText></button></UiControl>
          </div>
        </div></UiControl>

      {tab === 'edit' ? (
        <>
          {/* 主区域 (v129: EditorCanvas 移到底层 absolute inset-0, 此处只留浮层提示) */}
          <div className="flex-1 flex min-h-0">
            <div className="flex-1 min-w-0 relative">
              {store.tool === 'slider' && (
                <div className="absolute top-2 left-2 text-xs bg-black/60 rounded px-2 py-1 text-white/80 pointer-events-none">
                  {t('app.slider_tool_hint', 'Click to place anchors · Ctrl+click = red anchor · double-click/right-click to finish the slider · Esc to cancel')}
                </div>
              )}
              {/* v184: 谱面信息已移到页签栏 (song setup 左侧居中), 此处不再渲染 */}
            </div>
            {/* 右侧检查器 (v129: 背景半透明 /75 + pointer-events-auto; v404: data-ui-interactive 可交互 UI 优先于物件穿透) */}
            {/* v426: 视觉宽度恒定 224px — 布局宽 = 224/zoom 抵消根容器 CSS zoom (v217), 小窗口下右栏不再被压窄; 只改右栏, 左栏不动 */}
            <UiControl id="sidebar.right.panel"><div className="shrink-0 bg-[#16161d]/75 border-l border-white/10 overflow-auto pointer-events-auto" data-ui-interactive
              style={{ width: 224 / uiZoom }}>
              {/* v244: 放置态指示移到右侧栏顶部且始终显示 (原 v241 在左栏工具区, 仅放置工具时显示) —
                  放置工具下按 Q/W/E/R 预设下次放下物件的 NC (仅一次, 放置后复位) 与音效 (保持) */}
              <div className="px-3 py-2 text-[11px] text-white/45 flex gap-x-2 flex-wrap border-b border-white/10" title={t('app.placement_state_title', "Placement state: with a placement tool, press Q/W/E/R to preset the next placed object's New Combo (one-shot, resets after placement) and hitsounds (sticky)")}>
                {t('app.placement_state', 'Place')}
                <span className={store.placeNewCombo ? 'text-pink-300 font-bold' : ''}>NC({hotkeyLabel('hs-newcombo')})</span>
                <span className={(store.placeHitSound & 2) ? 'text-pink-300 font-bold' : ''}>{t('app.hs_whistle', 'Whistle')}({hotkeyLabel('hs-whistle')})</span>
                <span className={(store.placeHitSound & 4) ? 'text-pink-300 font-bold' : ''}>Finish({hotkeyLabel('hs-finish')})</span>
                <span className={(store.placeHitSound & 8) ? 'text-pink-300 font-bold' : ''}>{t('app.hs_clap', 'Clap')}({hotkeyLabel('hs-clap')})</span>
              </div>
              {/* v387: B4 (B 样条) 滑条不兼容 stable 常驻警告条 + 一键全图转贝塞尔 (与作图菜单同一 handler) */}
              {store.b4SliderCount > 0 && (
                <div className="px-3 py-2 text-[11px] border-b border-white/10 bg-amber-500/10 text-amber-200" data-b4-warning>
                  <div>{t('app.b4_warning', '{count} B-spline (B4) slider(s) — stable osu! cannot read them', { count: store.b4SliderCount })}</div>
                  <label className="mt-1 flex items-center gap-1">{t('app.b4_fit_tolerance', 'Fit tolerance (px)')}
                    <UiControl id="sidebar.right.b4-tolerance"><input type="number" min={0.25} max={20} step={0.25} value={b4ConvertSettings.fitTolerance} data-b4-tolerance
                      onChange={e => { setB4ConvertFitTolerance(parseFloat(e.target.value)); store.emitSelection(); }}
                      className="w-16 bg-black/30 border border-amber-300/20 rounded px-1 py-0.5 text-amber-100" /></UiControl>
                  </label>
                  <UiControl id="sidebar.right.b4-convert"><button onClick={() => store.convertAllBSplineSliders()} className="mt-1 px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 text-amber-100">
                    <UiText id="sidebar.right.b4-convert" textKey="app.b4_convert_all">Convert all to Bezier</UiText>
                  </button></UiControl>
                </div>
              )}
              <Inspector />
              {/* v404: data-ui-pass — 快捷键注释是不可交互 UI, 其下方物件仍可穿透拖拽 (soulten) */}
              <div className="p-3 text-xs text-white/40 space-y-1 border-t border-white/10" data-ui-pass>
                <div className="font-bold text-white/60">{t('app.hotkeys', 'Hotkeys')}</div>
                <div>{t('app.hotkeys_customize_hint', 'Use the "Hotkeys" button (top right) to customize bindings')}</div>
                {/* v321 (F21): 提示全部经 hotkeyLabel 取当前生效绑定, 改键后同步 */}
                <div>{hotkeyLabel('play-pause')} {t('app.hk_play_pause', 'play/pause')}</div>
                <div>{TOOLS.map(tool => hotkeyLabel(tool.action)).join('/')} {t('app.hk_switch_tool', 'switch tool')}</div>
                <div>{hotkeyLabel('copy')}/{hotkeyLabel('paste')} {t('app.hk_copy_paste', 'copy/paste (objects / selected anchors)')}</div>
                <div>{hotkeyLabel('undo')}/{hotkeyLabel('redo')} {t('app.undo', 'Undo')}/{t('app.redo', 'Redo')}</div>
                <div>{hotkeyLabel('save')} {t('app.hk_save', 'save beatmap')}</div>
                <div>{hotkeyLabel('bookmark-add')} {t('app.hk_bookmark_add', 'add bookmark')} · {hotkeyLabel('bookmark-remove')} {t('app.hk_bookmark_remove', 'remove bookmark')} · {hotkeyLabel('bookmark-clear')} {t('app.hk_bookmark_clear', 'remove all bookmarks')}</div>
                <div>{hotkeyLabel('bookmark-prev')}/{hotkeyLabel('bookmark-next')} {t('app.hk_bookmark_jump', 'jump to previous/next bookmark')}</div>
                <div>{hotkeyLabel('delete')} {t('app.hk_delete', 'delete selection (objects / selected anchors)')}</div>
                <div>{t('app.hk_box_select', 'drag on empty area: box select (Shift to add)')}</div>
                <div>{t('app.hk_ctrl_click', 'Ctrl+click object: add/remove from selection')}</div>
                <div>{hotkeyLabel('reverse')} {t('app.hk_reverse', 'reverse selection (time mirror + path reversal)')}</div>
                <div>{hotkeyLabel('rot-ccw')}/{hotkeyLabel('rot-cw')} {t('app.hk_rotate', 'rotate 90° (CCW/CW, around playfield center)')}</div>
                <div>{hotkeyLabel('flip-h')}/{hotkeyLabel('flip-v')} {t('app.hk_flip', 'flip horizontally/vertically (around playfield center)')}</div>
                <div>{hotkeyLabel('hs-newcombo')}/{hotkeyLabel('hs-whistle')}/{hotkeyLabel('hs-finish')}/{hotkeyLabel('hs-clap')} {t('app.hk_hitsounds', 'new combo/Whistle/Finish/Clap')}</div>
                <div>{hotkeyLabel('nudge-time-prev')}/{hotkeyLabel('nudge-time-next')} {t('app.hk_nudge_time', 'nudge selected objects one snap earlier/later')}</div>
                <div>{hotkeyLabel('jump-last')} {t('app.hk_jump_last', 'jump to the last object')}</div>
                <div>{t('app.hk_wheel', 'mouse wheel: move time by beats')}</div>
                <div>{hotkeyLabel('seek-left')}/{hotkeyLabel('seek-right')} {t('app.hk_seek', 'move time by beats (Shift = 4 beats)')}</div>
                <div>{hotkeyLabel('ctrl-left')}/{hotkeyLabel('ctrl-right')} {t('app.hk_jump_object', 'jump to previous/next object')}</div>
                <div>{t('app.hk_node_edit', 'with a slider selected, drag the white nodes to edit its shape')}</div>
                {/* v433: 固定手势盘点补全 — 不在可改键注册表 (hotkeys.ts) 的鼠标手势/修饰组合/固定按键,
                    此前面板只列可改键动作, Alt+拖滑条尾改 SV (v407) 等固定手势无处可查; 按区两组补全。
                    可改键的固定默认 (中键平移/Alt+滚轮缩放/QWER 放置预设等) 在快捷键设置面板可见, 不重复 */}
                <div className="font-bold text-white/50 pt-1">{t('app.hk_grp_playfield', 'Playfield gestures')}</div>
                <div>{t('app.hk_rc_delete', 'right-click object: delete (deletes selection if selected)')}</div>
                <div>{t('app.hk_handles', 'selection handles: drag to rotate/scale (Shift = snap 15°/lock ratio, Alt = default origin)')}</div>
                <div>{t('app.hk_anchor_select', 'anchors: click to select · Alt+click to toggle · Alt+drag empty area = box select · Shift = subtract')}</div>
                <div>{t('app.hk_anchor_ctrl', 'Ctrl+click slider: insert anchor · Ctrl+click anchor: drag, release to toggle red')}</div>
                <div>{t('app.hk_anchor_rc', 'right-click anchor: delete white point / merge red to white')}</div>
                <div>{t('app.hk_snap_wheel', 'Ctrl+wheel: beat snap ×2/÷2 · Shift+1..8: set snap divisor directly')}</div>
                <div>{t('app.hk_slider_place', 'slider placement: Ctrl+click = red anchor · hold & drag = freehand · double-click last point = red · right-click/click head = finish')}</div>
                <div>{t('app.hk_marker_drag', 'dialog markers (duplicate vector / symmetry anchors / grid origin) are draggable on the playfield')}</div>
                <div className="font-bold text-white/50 pt-1">{t('app.hk_grp_timeline', 'Timeline gestures')}</div>
                <div>{t('app.hk_tl_drag', 'drag object/bar/green line: retime · drag spinner right edge: duration')}</div>
                <div>{t('app.hk_tl_tail', 'drag slider tail: repeat count · Alt+drag tail: SV (green line) · click repeat circle: select node')}</div>
                <div>{t('app.hk_tl_pill', 'double-click BPM/SV pill: edit dialog · right-click object/green line: delete')}</div>
                <div>{t('app.hk_tl_seek', 'bottom timeline: click/drag to seek')}</div>
              </div>
            </div></UiControl>
          </div>
        </>
      ) : tab === 'setup' ? (
        <div className="flex-1 min-w-0 overflow-auto flex flex-col pointer-events-auto"><SetupPage /></div>
      ) : (
        <div className="flex-1 min-w-0 overflow-auto flex flex-col pointer-events-auto"><TimingPage /></div>
      )}
      </div>{/* /主区域行 (左侧栏 + 内容; v109: 上时间轴之下/下时间轴之上) */}

      {/* 下方全局时间轴 + 播放控制(两个页签都显示; v129: 半透明浮层; v404: data-ui-interactive — 点击跳转优先于物件穿透) */}
      <div className="shrink-0 border-t-2 border-white/15 pointer-events-auto" data-ui-interactive>
        <BottomTimeline onTestPlay={() => setTestPlay(true)} />{/* v390: 测试游玩按钮挪入底栏右下角 */}
      </div>
        </div>{/* /v129 浮层列 */}
      </div>{/* /v129 主区相对容器 */}

      {showLibrary && <SongLibrary key={libraryKey} onClose={() => setShowLibrary(false)} />}
      {showSkin && (isElectron()
        ? <SkinListPanel onClose={() => setShowSkin(false)} />
        : <SkinPicker onClose={() => setShowSkin(false)} />)}
      {showWizard && <FirstRunWizard onDone={() => { setShowWizard(false); setLibraryKey(k => k + 1); setShowLibrary(true); }} />}
      {store.conversionDialog === 'stream' && <StreamDialog />}
      {store.geoPanelOpen && <GeoSnapPanel />}
      {store.displayPanelOpen && <DisplayPanel />}
      {store.volumePanelOpen && <VolumePanel />}{/* v144: 音量设置面板 */}
      {store.hotkeyPanelOpen && <HotkeyPanel />}{/* v286: 快捷键设置面板 */}
      {testPlay && <TestPlayOverlay onClose={() => setTestPlay(false)} />}{/* v287: 测试游玩覆盖层 */}
      {store.patternPanelOpen && <PatternPanel />}
      {store.conversionDialog === 'split' && <SplitDialog />}
      {store.conversionDialog === 'polygon' && <PolygonDialog />}
      {store.conversionDialog === 'duplicate' && <DuplicateDialog />}
      {store.conversionDialog === 'symSlider' && <SymSliderDialog />}{/* v236: 对称滑条 */}
      {store.conversionDialog === 'anchorStamp' && <AnchorStampDialog />}{/* v486: 批量插入锚点 (弹簧) */}
      {store.conversionDialog === 'shapeGen' && <ShapeGenDialog />}{/* v690: 在选中点后插入图形 */}
      {store.conversionDialog === 'mergeOrder' && <MergeOrderDialog />}{/* v719: 自定义锚点顺序合并 */}
      {store.timingPointDialog && <TimingPointDialog />}
      {store.transformDialog && <TransformDialog mode={store.transformDialog} />}{/* v209: 旋转/缩放独立窗口 (编辑菜单 / Ctrl+Shift+R/S) */}
      {showShiftAll && <ShiftAllDialog onClose={() => setShowShiftAll(false)} />}{/* v156 */}
      {showSaveAs && <SaveAsDifficultyDialog onClose={() => setShowSaveAs(false)} onSaved={() => { setShowSaveAs(false); setTab('edit'); }} />}{/* v612 */}
      {showBackups && <BackupBrowserDialog onClose={() => setShowBackups(false)} />}{/* v707 */}
      {store.aiModOpen && <AiModDialog />}{/* v716: AiMod 问题检查窗口 (File > Open AiMod) */}
      <UiLayoutEditor />{/* v524: 自定义控件布局 */}
      {/* v120: 未保存改动提示 (z 层级最高, 盖住曲库等弹窗) */}
      <UnsavedDialog />
      {/* v349: 首次启动先选语言 (悬浮于所有控件之上, 选后不再出现) */}
      <LangFirstRun />
      {/* v493: 更新提示徽章 + 确认窗口 (自动检测/手动检查共用) */}
      <UpdatePrompt />
      {store.bpmDetectOpen && <BpmDetectDialog onClose={() => store.closeBpmDetect()} />}{/* v508: 测全曲/bookmark 区间 timing */}
      {store.bookmarkHitSoundOpen && <BookmarkHitSoundDialog />}{/* v585 */}
      {store.b4ConvertSettingsOpen && <B4ConvertSettingsDialog />}{/* v589 */}
    </div>
    {/* v220: 右下角帧数显示 — 悬浮于所有控件之上; 挂在 v217 zoom 容器外, 不随界面缩放; v253: 显示设置可关 */}
    {displaySettings.showFps && <FpsCounter />}
    {/* v460: stable 风「地图已保存」中央横条 — 同样挂在 zoom 容器外, 悬浮于所有控件之上 */}
    <SavedFlash />
    </div>
  );
}
