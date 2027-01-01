// preload: 把主进程能力以最小面暴露给页面 (contextIsolation 下唯一通道)
const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("osuEditor", {
  isElectron: true,
  getSettings: () => ipcRenderer.invoke("get-settings"),
  // v733: Songs 目录文件系统变动 (主进程 fs.watch) — 信号 + 取走累计变动的顶层目录
  onSongsChanged: (cb) => {
    const listener = () => cb()
    ipcRenderer.on("songs-changed", listener)
    return () => ipcRenderer.removeListener("songs-changed", listener)
  },
  drainSongsChanges: () => ipcRenderer.invoke("songs-watch-drain"),
  pickOsuDir: (defaultPath) => ipcRenderer.invoke("pick-osu-dir", defaultPath),
  pickBeatmap: () => ipcRenderer.invoke("pick-beatmap"),
  useExternalBeatmapDir: (dir) => ipcRenderer.invoke("use-external-beatmap-dir", dir), // v611
  listSkinDirs: (osuPath) => ipcRenderer.invoke("list-skin-dirs", osuPath),
  saveSettings: (cfg) => ipcRenderer.invoke("save-settings", cfg),
  onOpenSetup: (cb) => { ipcRenderer.on("open-setup", () => cb()) },
  // v77: 原生 "文件" 菜单: 渲染端上报当前谱面状态 / 接收菜单命令 ({type:'save'} | {type:'open', folderRel, file})
  menuState: (state) => ipcRenderer.send("menu-state", state),
  // v94: 最近难度列表 (启动恢复上次谱面用)
  getRecents: () => ipcRenderer.invoke("get-recents"),
  onMenuCommand: (cb) => {
    const listener = (_e, cmd) => cb(cmd)
    ipcRenderer.on("menu-cmd", listener)
    return () => ipcRenderer.removeListener("menu-cmd", listener)
  },
  // v120: 未保存改动 — 渲染端上报脏标记; 主进程拦截窗口关闭并发回 close-request; 渲染端确认后 confirmClose 真正关窗
  dirtyState: (b) => ipcRenderer.send("dirty-state", b),
  onCloseRequest: (cb) => {
    const listener = () => cb()
    ipcRenderer.on("close-request", listener)
    return () => ipcRenderer.removeListener("close-request", listener)
  },
  confirmClose: () => ipcRenderer.send("close-confirmed"),
  // v156: Timing 菜单勾选状态 (节拍类型 radio / 节拍器 checkbox)
  menuTimingState: (s) => ipcRenderer.send("timing-menu-state", s),
  // v386: 设置菜单勾选状态 (editorPrefs: 拖动调值 / 物件移动死区)
  menuEditorPrefsState: (s) => ipcRenderer.send("editor-prefs-state", s),
  // v185: 谱面备份 (主进程写 exe 同目录 backup_beatmaps; 内容与上次相同则改名去重)
  backupBeatmap: (payload) => ipcRenderer.invoke("backup-beatmap", payload),
  openBackupFolder: (info) => ipcRenderer.invoke("open-backup-folder", info),
  listBackups: (info) => ipcRenderer.invoke("list-backups", info), // v707
  readBackup: (info) => ipcRenderer.invoke("read-backup", info), // v707
  // v209: 编辑菜单置灰状态 (有谱面/有选中/剪贴板有内容)
  menuEditState: (s) => ipcRenderer.send("edit-menu-state", s),
  // v263: 窗口条隐藏开关 (写 settings.json, 重启生效)
  setHideTitleBar: (b) => ipcRenderer.invoke("set-hide-title-bar", b),
  // v280: 应用内菜单栏 (hideTitleBar 模式下自绘) — 拉取/订阅菜单定义 + 点击回传
  getMenuDefinition: () => ipcRenderer.invoke("get-menu-definition"),
  onMenuDefinition: (cb) => {
    const listener = (_e, def) => cb(def)
    ipcRenderer.on("menu-definition", listener)
    return () => ipcRenderer.removeListener("menu-definition", listener)
  },
  menuItemClick: (id) => ipcRenderer.send("menu-item-click", id),
  // v286: 自定义改键 — 渲染端推送 accelerator 覆盖 (menuId → Electron accelerator), 主进程重建菜单
  setAcceleratorOverrides: (map) => ipcRenderer.send("menu-accelerator-overrides", map),
  // v336: 主进程拦截 Alt (防 OS 菜单抢焦点) 后转发的 Alt 按下/松开态; 返回退订函数
  onAltKey: (cb) => {
    const listener = (_e, down) => cb(down)
    ipcRenderer.on("alt-key", listener)
    return () => ipcRenderer.removeListener("alt-key", listener)
  },
  // v338: 渲染端错误上报 (主进程写 <userData>/crash.log — 远程白屏排查用)
  reportError: (msg) => ipcRenderer.send("renderer-error", msg),
  // v346: 界面语言上报 (主进程按语言重建菜单标签)
  menuLang: (lang) => ipcRenderer.send("menu-lang", lang),
  // v526: 菜单布局覆盖 (文本/显示/启用)
  uiMenuOverrides: (value) => ipcRenderer.send("ui-menu-overrides", value),
  // v493: GitHub Releases 更新检测 (主进程请求 API + 版本比较) / 确认后系统浏览器打开 release 页
  checkUpdate: () => ipcRenderer.invoke("check-update"),
  openExternal: (url) => ipcRenderer.invoke("open-external", url),
  // v599: 原生 BASS Tempo 音乐通道
  bassPlay: (payload) => ipcRenderer.invoke("bass-play", payload),
  bassPause: () => ipcRenderer.invoke("bass-pause"), // v623
  bassResume: () => ipcRenderer.invoke("bass-resume"),
  bassStop: () => ipcRenderer.invoke("bass-stop"),
  bassVolume: (value) => ipcRenderer.invoke("bass-volume", value),
  bassPosition: () => ipcRenderer.invoke("bass-position"),
})
