// Electron 桥接: preload (electron/preload.cjs) 注入的 window.osuEditor 类型化访问。
// 浏览器 / vite dev 下为 undefined → isElectron() = false, 走现有浏览器行为 (调试直进编辑器)。

export interface ElectronSettings {
  osuPath: string | null;
  songsDir: string | null;
  skinDir: string | null;
  skinName: string | null;
  /** true = 曲库目录未配置或已失效 → 显示首跑向导 */
  firstRun: boolean;
  /** 探测到的默认 osu! 路径 (%LOCALAPPDATA%/osu!), 无则 null */
  suggestedOsuPath: string | null;
  /** v263: 窗口条隐藏 (重启生效) */
  hideTitleBar: boolean;
}

export interface PickOsuDirResult {
  osuPath: string;
  hasSongs: boolean;
  hasSkins: boolean;
}

export interface SaveSettingsResult {
  songsDir: string;
  skinDir: string | null;
  skinName: string | null;
}

export interface ElectronAPI {
  isElectron: true;
  getSettings(): Promise<ElectronSettings>;
  /** v733: 外部歌曲文件变化信号 (主进程 Windows 文件系统监听) */
  onSongsChanged(cb: () => void): () => void;
  /** v733: 取走累计变动的顶层目录 (取走后清空; all=true 表示无法定位、需要完整校验) */
  drainSongsChanges(): Promise<{ dirs: string[]; all: boolean }>;
  pickOsuDir(defaultPath?: string | null): Promise<PickOsuDirResult | null>;
  /** v609/v611: 原生选择指定 .osu; Songs 内返回相对路径, 目录外返回 external 根与绝对目录 */
  pickBeatmap(): Promise<{ root: 'songs' | 'external'; folderRel: string; file: string; folderAbs?: string } | null>;
  /** v611: 未保存确认通过后注册本次外部谱面目录 */
  useExternalBeatmapDir(dir: string): Promise<boolean>;
  listSkinDirs(osuPath: string): Promise<string[]>;
  saveSettings(cfg: { osuPath: string; skinName: string | null }): Promise<SaveSettingsResult>;
  onOpenSetup(cb: () => void): void;
  /** v77: 上报当前谱面状态给原生 "文件" 菜单 */
  menuState(state: ElectronMenuState): void;
  /** v77: 订阅原生菜单命令; 返回退订函数 */
  onMenuCommand(cb: (cmd: ElectronMenuCommand) => void): () => void;
  /** v94: 最近难度列表 (新条目置顶; 启动时取 [0] 恢复上次谱面) */
  getRecents(): Promise<ElectronRecentEntry[]>;
  /** v120: 上报未保存改动状态 (主进程据此拦截窗口关闭) */
  dirtyState(b: boolean): void;
  /** v120: 订阅主进程的关闭请求 (窗口关闭被拦截时触发, 渲染端弹保存/废弃提示); 返回退订函数 */
  onCloseRequest(cb: () => void): () => void;
  /** v120: 确认关闭 (保存/废弃后调用, 主进程真正关窗) */
  confirmClose(): void;
  /** v156: 上报 Timing 菜单勾选状态 (节拍类型 radio = 当前生效红线拍号; 节拍器 checkbox) */
  menuTimingState(state: { meter: number | null; metronome: boolean }): void;
  /** v386: 上报设置菜单勾选状态 (editorPrefs: 数值框拖动调值 / 物件移动死区 2px; 值变化才发) */
  menuEditorPrefsState(state: ElectronEditorPrefsState): void;
  /** v185: 谱面备份 (主进程写 exe 同目录 backup_beatmaps/<艺术家_歌曲名>/<原名_时间戳>.osu) */
  backupBeatmap(payload: { artist: string; title: string; origFile: string; content: string }): Promise<{ ok: boolean; action?: string; folder?: string; file?: string; error?: string }>;
  /** v185: 打开当前谱面的备份文件夹 */
  openBackupFolder(info: { artist: string; title: string }): Promise<{ ok: boolean; error?: string }>;
  /** v707: 当前难度备份列表 (新→旧) */
  listBackups(info: { artist: string; title: string; origFile: string }): Promise<{ ok: boolean; files: { name: string; size: number; mtimeMs: number }[]; error?: string }>;
  /** v707: 读取指定备份 .osu 全文 (仅预览, 不写当前文件) */
  readBackup(info: { artist: string; title: string; origFile: string; file: string }): Promise<{ ok: boolean; content?: string; error?: string }>;
  /** v209: 上报编辑菜单置灰状态 (有谱面/有选中/剪贴板有内容; 值变化才发) */
  menuEditState(state: ElectronEditMenuState): void;
  /** v263: 窗口条隐藏开关 (写 settings.json, 重启后生效) */
  setHideTitleBar(b: boolean): Promise<boolean>;
  /** v280: 应用内菜单栏 — 拉取当前菜单定义 (挂载时) */
  getMenuDefinition(): Promise<ElectronMenuNode[] | null>;
  /** v280: 订阅菜单定义更新 (每次 buildMenu 推送); 返回退订函数 */
  onMenuDefinition(cb: (def: ElectronMenuNode[]) => void): () => void;
  /** v280: 应用内菜单项点击 (id 由菜单定义携带, 主进程查表执行) */
  menuItemClick(id: string): void;
  /** v286: 自定义改键 — 推送 accelerator 覆盖 (menuId → Electron accelerator 如 "CmdOrCtrl+S"), 主进程重建菜单 */
  setAcceleratorOverrides(map: Record<string, string>): void;
  /** v336: 订阅主进程转发的 Alt 按下/松开态 (Alt 被 before-input-event 拦截, DOM 收不到); 返回退订函数 */
  onAltKey(cb: (down: boolean) => void): () => void;
  /** v338: 渲染端错误上报 (主进程写 <userData>/crash.log) */
  reportError(msg: string): void;
  /** v346: 上报当前界面语言 (主进程据此重建菜单标签; 启动一次 + 切换时) */
  menuLang(lang: string): void;
  /** v526: 菜单布局覆盖 (路径 ID → 当前语言文本/visible/enabled) */
  uiMenuOverrides(value: Record<string, { text?: string; visible?: boolean; enabled?: boolean }>): void;
  /** v493: GitHub Releases 更新检测 (主进程请求; update = null 表示已是最新) */
  checkUpdate(): Promise<ElectronUpdateResult>;
  /** v493: 系统浏览器打开 https 链接 (确认更新后打开 release 页) */
  openExternal(url: string): Promise<boolean>;
  /** v599: 原生 BASS Tempo 播放; ok=false 时调用方回退 Web Audio */
  bassPlay(payload: BassPlayPayload): Promise<{ ok: boolean; error?: string; requestId?: number; seconds?: number }>;
  bassPause(): Promise<boolean>; // v623: 原生暂停, 保留流
  bassResume(): Promise<{ ok: boolean; error?: string; requestId?: number; seconds?: number }>;
  bassStop(): Promise<boolean>;
  bassVolume(value: number): Promise<boolean>;
  bassPosition(): Promise<{ requestId?: number; seconds?: number; ok?: boolean; error?: string }>;
}

export interface BassPlayPayload {
  folderRel: string | null;
  audioFilename: string;
  /** 非曲库来源 (拖入/新建谱面) 的原始音频字节, 主进程落临时文件后用同一 BASS 解码器 */
  audioData?: ArrayBuffer;
  offset: number;
  rate: number;
  volume: number;
}

/** v493: 更新检测结果 (主进程 check-update IPC 返回) */
export interface ElectronUpdateResult {
  ok: boolean;
  current: string;
  /** v697: 本地小版本号/构建号 (package.json osuMapEditorBuild, 如 696) */
  currentBuild?: number;
  update: { version: string; /** v697: 远端小版本号 vNNN; 旧格式 Release 无此信息时为 null/undefined */ build?: number | null; name: string; body: string; url: string; publishedAt: string } | null;
  error?: string;
}

/** v280: 序列化菜单节点 (主进程 buildMenu 模板 → 渲染端自绘菜单条) */
export interface ElectronMenuNode {
  type?: 'separator' | 'radio' | 'checkbox';
  label?: string;
  enabled?: boolean;
  checked?: boolean;
  accelerator?: string;
  id?: string; // 叶子项 (可操作)
  uiId?: string; // v526: 永久布局 ID (菜单结构路径, 跨语言/重建稳定)
  submenu?: ElectronMenuNode[];
}

/** v94: 最近难度条目 (主进程 settings.json recents) */
export interface ElectronRecentEntry {
  folderRel: string;
  file: string;
  label?: string;
  root?: 'songs' | 'external'; // v611
  folderAbs?: string | null;
}

/** v386: 渲染端 -> 主进程的设置菜单勾选状态 (editorPrefs 两项) */
export interface ElectronEditorPrefsState {
  dragAdjustNumbers: boolean;
  moveDeadzone2px: boolean;
  sliderHalfSnap: boolean; // v443
  svRedlineBoost: boolean; // v455
  svTailRestore: boolean; // v457
  clickSelectSliderNodes: boolean; // v684
}

/** v77: 渲染端 -> 主进程的菜单状态 (folderRel = Songs 内相对路径; 非服务器来源为 null) */
export interface ElectronMenuState {
  file: string | null;
  folderRel: string | null;
  title: string;
  difficulties: { file: string; label: string }[];
  root?: 'songs' | 'external'; // v611
  folderAbs?: string | null;
}

/** v77: 主进程 -> 渲染端的菜单命令; v156: Timing 菜单命令组 */
export type ElectronMenuCommand =
  | { type: 'new' } // v521: 新建谱面
  | { type: 'save' }
  | { type: 'save-as-difficulty' } // v612
  | { type: 'open'; folderRel: string; file: string; root?: 'songs' | 'external'; folderAbs?: string | null }
  | { type: 'timing-set-meter'; meter: number }
  | { type: 'timing-toggle-metronome' }
  | { type: 'bpm-detect-song' }
  | { type: 'bpm-detect-bookmark' }
  | { type: 'timing-add-red' }
  | { type: 'timing-add-green' }
  | { type: 'timing-reset-current' }
  | { type: 'timing-delete-current' }
  | { type: 'timing-resnap-current' }
  | { type: 'timing-resnap-bookmarks' } // v355
  | { type: 'timing-hitsound-bookmarks' } // v585
  | { type: 'bookmark-add' } // v597: lazer BookmarkController — Timing/Bookmarks 菜单
  | { type: 'bookmark-remove' }
  | { type: 'bookmark-clear' } // v712: 删除所有书签
  | { type: 'timing-resnap-all' }
  | { type: 'timing-align-all' } // v711
  | { type: 'timing-align-ends' } // v715: 只对齐物件尾 (滑条尾 / 转盘尾)
  | { type: 'open-aimod' } // v716: 打开 AiMod 问题检查窗口
  | { type: 'timing-open-settings' }
  | { type: 'timing-shift-all' }
  | { type: 'timing-recalc-sliders' }
  | { type: 'timing-delete-all' }
  | { type: 'timing-set-preview' }
  | { type: 'open-backups' } // v185: 文件菜单「查看备份」
  | { type: 'reload-map' } // v480: 设置菜单「刷新」(Ctrl+R) — 渲染端 reloadMap (含未保存警告), 原为整页重载
  // ---- v209: 编辑菜单 (stable 同款; 快捷键仅显示, 实际按键仍走 App.tsx keydown) ----
  | { type: 'edit-undo' }
  | { type: 'edit-redo' }
  | { type: 'edit-cut' }
  | { type: 'edit-copy' }
  | { type: 'edit-paste' }
  | { type: 'edit-delete' }
  | { type: 'edit-select-all' }
  | { type: 'edit-duplicate' } // 仿制 → 打开批量复制窗口
  | { type: 'edit-reverse' }
  | { type: 'edit-flip-h' }
  | { type: 'edit-flip-v' }
  | { type: 'edit-rot-cw' }
  | { type: 'edit-rot-ccw' }
  | { type: 'edit-open-rotate' } // 打开旋转窗口
  | { type: 'edit-open-scale' } // 打开缩放窗口
  | { type: 'edit-open-symmetry' } // v210: 打开对称窗口 (无快捷键)
  | { type: 'edit-clear-hs-selected' }
  | { type: 'edit-clear-hs-all' }
  | { type: 'edit-reset-combo' }
  | { type: 'edit-reset-breaks' }
  | { type: 'edit-nudge-prev' } // 前移 (J)
  | { type: 'edit-nudge-next' } // 后移 (K)
  // ---- v212: 作图菜单 (stable 同款; 多边形生成/滑条转连打 = 打开参数窗口, 合并滑条 = 直接应用) ----
  | { type: 'compose-polygon' }
  | { type: 'compose-stream' }
  | { type: 'compose-merge' }
  | { type: 'compose-merge-order' } // v719: 自定义锚点顺序合并窗口
  | { type: 'compose-sym-slider' } // v236: 对称滑条 (恰好选中 1 个滑条时可用)
  | { type: 'compose-convert-b4' } // v387: B4 全图转贝塞尔 (stable 兼容)
  | { type: 'compose-convert-bezier-b4' } // v464: 贝塞尔全图转 B4 (反向)
  // ---- v386: 设置菜单 — editorPrefs 勾选开关 (翻转, 状态经 menuEditorPrefsState 回报主进程重建勾选) ----
  | { type: 'check-update' } // v493: 关于菜单「检查更新」(手动检查, 带反馈)
  | { type: 'settings-toggle-editor-pref'; key: 'dragAdjustNumbers' | 'moveDeadzone2px' | 'sliderHalfSnap' | 'svRedlineBoost' | 'svTailRestore' | 'clickSelectSliderNodes' } // v443: +sliderHalfSnap; v455: +svRedlineBoost; v457: +svTailRestore; v684: +clickSelectSliderNodes
  | { type: 'settings-b4-convert' } // v589

/** v209: 渲染端 -> 主进程的编辑菜单置灰状态; v212: 扩 hasSlider/selMulti (作图菜单置灰用) */
export interface ElectronEditMenuState {
  hasMap: boolean;
  hasSelection: boolean;
  hasClipboard: boolean;
  /** 选中物件中含滑条 (「滑条转连打」可用) */
  hasSlider: boolean;
  /** 选中物件 >= 2 (「合并滑条」可用) */
  selMulti: boolean;
  /** v719: 选中 >= 2 个物件且全部是滑条 (「按自定义锚点顺序合并滑条」可用) */
  selMultiSliders: boolean;
  /** v236: 恰好选中 1 个滑条 (「对称滑条」可用) */
  selSingleSlider: boolean;
}

export function getElectronAPI(): ElectronAPI | null {
  if (typeof window === 'undefined') return null; // v120: node 单测环境 (无 window) 一律视为非 Electron
  return (window as unknown as { osuEditor?: ElectronAPI }).osuEditor ?? null;
}

export function isElectron(): boolean {
  return getElectronAPI() !== null;
}

/** ipcMain.handle 抛错时 Electron 会加 "Error invoking remote method ..." 前缀, 剥掉以显示原始信息 */
export function ipcErrorMessage(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e);
  return s.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}
