// Electron 主进程: 独立窗口 + 内嵌 HTTP 服务器 (静态 dist + /api/local-fs/*)
// 配置存 <userData>/settings.json: { osuPath, songsDir, skinDir }
// 首跑由渲染进程向导驱动 (IPC: get-settings / pick-osu-dir / list-skin-dirs / save-settings)
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, screen } = require("electron")
const fs = require("node:fs")
const path = require("node:path")
const http = require("node:http")
const https = require("node:https") // v493: 更新检测 (GitHub API)
const { spawn } = require("node:child_process")
const { createBassAudio } = require("./bassAudio.cjs") // v599
let win = null
// v611: 当前显式打开的 Songs 外谱面目录; 仅在未保存确认通过后由渲染端注册
let externalBeatmapDir = null
const bassAudio = createBassAudio(app, readSettings)
// 端点逻辑与 vite 中间件共用 (ESM 模块, 由 main() 动态 import 后赋值; createServer 闭包请求时才解引用)
let handleLocalFs = null
// v77: 最近难度列表维护 (ESM 纯函数, main() 动态 import)
let pushRecent = null
let pruneMissingRecents = null // v661
// v185: 谱面备份核心 (ESM, main() 动态 import)
let backupCore = null
// v493: GitHub Releases 更新检测核心 (ESM 纯函数, main() 动态 import)
let updateCheckCore = null
let timingHandler = null // v672: Timing Lab 分析接口 (与 vite dev 共用 server/timingCore.mjs)
// v185: 备份根目录 = exe 同目录/backup_beatmaps (开发时 = app/backup_beatmaps)
const BACKUP_ROOT = () => process.env.OSU_EDITOR_BACKUP_ROOT || path.join(app.isPackaged ? path.dirname(app.getPath("exe")) : path.join(__dirname, ".."), "backup_beatmaps")

// ---------- 设置持久化 ----------
const settingsFile = () => path.join(app.getPath("userData"), "settings.json")

function readSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), "utf-8")) } catch { return {} }
}
function writeSettings(s) {
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2) + "\n", "utf-8")
  try { syncSongsWatcher() } catch { /* 监听重建失败不影响配置保存 */ } // v733: songsDir 变化时重建监听
}
function dirExists(p) {
  try { return !!p && fs.statSync(p).isDirectory() } catch { return false }
}

// ---------- v733: Songs 目录文件系统监听 (Windows ReadDirectoryChangesW; Node fs.watch recursive) ----------
// 主进程持续监听歌曲目录, 按顶层目录累积变动, 通过 IPC 通知渲染端只刷新变动目录;
// 曲库面板未打开时累积到下次打开再处理. 外部新增/修改/删除 .osu 文件都会产生事件.
let songsWatcher = null
let songsWatchedDir = null
const songsDirtyDirs = new Set()
let songsDirtyAll = false
let songsDirtyTimer = null

function songsTopDir(filename) {
  if (!filename) return null
  const parts = String(filename).replace(/\\/g, "/").split("/").filter(Boolean)
  return parts.length ? parts[0] : null
}

function songDirtyScheduled() {
  if (songsDirtyTimer) return
  songsDirtyTimer = setTimeout(() => {
    songsDirtyTimer = null
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send("songs-changed")
    }
  }, 400)
}

/** 与 settings.json 的 songsDir 同步监听 (目录未变时不重建; writeSettings 后调用) */
function syncSongsWatcher() {
  const s = readSettings()
  const dir = dirExists(s.songsDir) ? path.resolve(s.songsDir) : null
  if (dir === songsWatchedDir) return
  if (songsWatcher) { try { songsWatcher.close() } catch { /* already closed */ } }
  songsWatcher = null
  songsWatchedDir = dir
  songsDirtyDirs.clear()
  songsDirtyAll = false
  if (!dir) return
  try {
    songsWatcher = fs.watch(dir, { recursive: true }, (_eventType, filename) => {
      const top = songsTopDir(filename)
      if (top) songsDirtyDirs.add(top)
      else songsDirtyAll = true // filename 缺失时无法定位: 让渲染端做一次完整校验
      songDirtyScheduled()
    })
    songsWatcher.on("error", () => {
      try { songsWatcher?.close() } catch { /* ignore */ }
      songsWatcher = null
      songsWatchedDir = null
      songsDirtyAll = true // 监听失效: 让渲染端做一次完整校验
      songDirtyScheduled()
      logCrash("songs-watch-error", "watcher closed; fallback to full verification")
    })
  } catch (e) {
    songsWatcher = null
    songsWatchedDir = null
    songsDirtyAll = true
    logCrash("songs-watch-start", e?.message ?? e)
  }
}

app.on("will-quit", () => {
  if (songsDirtyTimer) { clearTimeout(songsDirtyTimer); songsDirtyTimer = null }
  if (songsWatcher) { try { songsWatcher.close() } catch { /* ignore */ } songsWatcher = null }
})

// v661: 难度改名或文件移动后，旧最近记录不能继续留在菜单/启动恢复里指向不存在的文件。
function readExistingRecents() {
  const s = readSettings()
  const before = Array.isArray(s.recents) ? s.recents : []
  const fileExists = (r) => {
    const folder = r.root === "external"
      ? r.folderAbs
      : r.folderAbs || (s.songsDir && r.folderRel != null ? path.join(s.songsDir, r.folderRel) : null)
    if (!folder) return false
    try { return fs.statSync(path.join(folder, r.file)).isFile() } catch { return false }
  }
  const valid = pruneMissingRecents ? pruneMissingRecents(before, fileExists) : before
  if (valid.length !== before.length) writeSettings({ ...s, recents: valid })
  return valid
}

// ---------- 内嵌服务器 ----------
function makeLocalFsHandler(createLocalFsHandler) {
  return createLocalFsHandler(() => {
    const s = readSettings()
    return {
      songs: dirExists(s.songsDir) ? s.songsDir : null,
      skin: dirExists(s.skinDir) ? s.skinDir : null,
      external: dirExists(externalBeatmapDir) ? externalBeatmapDir : null, // v611
    }
  })
}

// v187: 撤销 v182 的 disable-frame-rate-limit — 实测部分机器上该开关让合成器非节流连发,
// rAF 每秒数百次触发全量 React 重渲染, CPU 打满导致界面帧率暴跌。
// 原生 rAF 本身跟随显示器 vsync (高刷屏自动跑 144/165Hz), 无需开关干预; 保持硬件加速开启即可。
// v247: 强制 ANGLE OpenGL 后端 — Chromium 150 默认 D3D11 呈现路径在 2K 等大窗口下每帧合成/呈现
// 耗时 ~11ms (实测 2560x1511 最大化仅 ~88fps, 与页面内容无关); GL 后端同场景满帧 240fps。
// (实测对比: vulkan 34fps 软件光栅不可用; d3d11on12 与默认 d3d11 同样 83fps; 小窗口下各后端均满帧)
app.commandLine.appendSwitch("use-angle", "gl")
const DIST_DIR = path.join(__dirname, "..", "dist")
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".gif": "image/gif", ".ico": "image/x-icon",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
}

function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost")
    if (url.pathname.startsWith("/api/timing/")) { // v672: 自动变速 timing 后端 (NDJSON 进度流)
      const chunks = []
      req.on("data", (c) => chunks.push(c))
      req.on("end", async () => {
        try {
          if (!timingHandler) { res.writeHead(503, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "Timing engine is still starting" })); return }
          await timingHandler(req, res, chunks.length ? Buffer.concat(chunks) : undefined, url)
        } catch (e) {
          if (!res.writableEnded) { res.writeHead(500, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: String(e?.message ?? e) })) }
        }
      })
      return
    }
    if (url.pathname.startsWith("/api/local-fs/")) {
      // 收集请求体 (write 端点需要; GET 立即 end)
      const chunks = []
      req.on("data", (c) => chunks.push(c))
      req.on("end", async () => {
        // v323: handler 已异步化 (fs.promises) — 主进程不再被同步磁盘 I/O 占满 (曲库索引风暴期间窗口仍响应)
        const r = await handleLocalFs(req.method ?? "GET", url.pathname, url.searchParams, chunks.length ? Buffer.concat(chunks) : undefined)
        if (!r) { res.writeHead(404); res.end("not found"); return }
        res.writeHead(r.status, { "Content-Type": r.contentType, ...(r.headers ?? {}) }) // v450: 透传端点附加头 (X-File-Mtime)
        res.end(r.body)
      })
      return
    }
    // 静态文件 (防越界; 未命中回退 index.html)
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html"
    const distAbs = path.resolve(DIST_DIR)
    const abs = path.resolve(distAbs, rel)
    let file = abs === distAbs || abs.startsWith(distAbs + path.sep) ? abs : null
    if (file && (!fs.existsSync(file) || !fs.statSync(file).isFile())) file = path.join(distAbs, "index.html")
    if (!file || !fs.existsSync(file)) { res.writeHead(404); res.end("not found"); return }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream" })
    fs.createReadStream(file).pipe(res)
  })
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", () => resolve(server.address().port))
  })
}

async function startServer() {
  const server = createServer()
  // v731: 验证器可指定端口, 使两次启动共用同一 origin (IndexedDB 曲库缓存按 origin 隔离); 正式运行仍固定 7199
  const verifierPort = process.env.OSU_VERIFIER === "1" && process.env.OSU_VERIFIER_PORT ? Number(process.env.OSU_VERIFIER_PORT) : 0
  const preferredPort = verifierPort > 0 ? verifierPort : 7199
  try { return await listen(server, preferredPort) } // v248: exe 专用固定端口 (7100 是 dev vite 端口, 同开时旧版会劫持/混乱)
  catch { return await listen(server, 0) }  // 被占用则随机端口
}

// ---------- IPC (配置向导用; 原生对话框能拿到绝对路径, 浏览器做不到) ----------
ipcMain.handle("get-settings", () => {
  const s = readSettings()
  const suggested = path.join(process.env.LOCALAPPDATA ?? "", "osu!")
  return {
    osuPath: s.osuPath ?? null,
    songsDir: s.songsDir ?? null,
    skinDir: s.skinDir ?? null,
    skinName: s.skinDir ? path.basename(s.skinDir) : null,
    firstRun: !dirExists(s.songsDir),
    suggestedOsuPath: dirExists(suggested) ? suggested : null,
    hideTitleBar: !!s.hideTitleBar, // v263: 窗口条隐藏开关 (重启生效)
  }
})

// v733: 曲库文件监听 — 渲染端取走累计的外部变动顶层目录, 取走后清空
ipcMain.handle("songs-watch-drain", () => {
  const payload = { dirs: [...songsDirtyDirs], all: songsDirtyAll }
  songsDirtyDirs.clear()
  songsDirtyAll = false
  return payload
})

// v599: 原生 BASS Tempo 音乐通道 (文件路径只在主进程解析, 渲染端不接触绝对路径)
ipcMain.handle("bass-play", (_e, payload) => bassAudio.play(payload))
ipcMain.handle("bass-pause", () => { bassAudio.pause(); return true }) // v623
ipcMain.handle("bass-resume", () => bassAudio.resume())
ipcMain.handle("bass-position", () => bassAudio.position())
ipcMain.handle("bass-stop", () => { bassAudio.stop(); return true })
ipcMain.handle("bass-volume", (_e, value) => { bassAudio.volume(value); return true })

// v263: 窗口条隐藏 — 显示设置面板开关写入 settings.json, 下次启动 createWindow 读取生效
ipcMain.handle("set-hide-title-bar", (_e, b) => {
  writeSettings({ ...readSettings(), hideTitleBar: !!b })
  return !!b
})

// v94: 最近难度列表 (渲染端启动时取 recents[0] 自动恢复上次谱面)
ipcMain.handle("get-recents", () => readExistingRecents())

ipcMain.handle("pick-osu-dir", async (_e, defaultPath) => {
  const r = await dialog.showOpenDialog(win, {
    title: mT("menu.pick_osu_dir"),
    defaultPath: defaultPath || undefined,
    properties: ["openDirectory"],
  })
  if (r.canceled || !r.filePaths.length) return null
  const p = r.filePaths[0]
  return { osuPath: p, hasSongs: dirExists(path.join(p, "Songs")), hasSkins: dirExists(path.join(p, "Skins")) }
})

// v609/v611: 曲库右上角打开指定谱面 — Songs 内返回相对路径, 目录外返回独立根与绝对目录
ipcMain.handle("pick-beatmap", async () => {
  const songsDir = readSettings().songsDir
  const r = await dialog.showOpenDialog(win, {
    title: mT("menu.pick_beatmap"), defaultPath: songsDir || undefined,
    properties: ["openFile"], filters: [{ name: "osu! Beatmap", extensions: ["osu"] }],
  })
  if (r.canceled || !r.filePaths.length) return null
  const abs = path.resolve(r.filePaths[0])
  if (songsDir) {
    const root = path.resolve(songsDir), rel = path.relative(root, abs)
    if (rel && rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel))
      return { root: "songs", folderRel: path.dirname(rel) === "." ? "" : path.dirname(rel), file: path.basename(rel) }
  }
  return { root: "external", folderRel: "", folderAbs: path.dirname(abs), file: path.basename(abs) }
})

// v611: 选择文件时尚未通过未保存确认, 因此由 openServerDifficulty 确认后再切换外部读取根
ipcMain.handle("use-external-beatmap-dir", (_e, dir) => {
  if (typeof dir !== "string" || !path.isAbsolute(dir) || !dirExists(dir)) return false
  externalBeatmapDir = path.resolve(dir)
  return true
})

ipcMain.handle("list-skin-dirs", (_e, osuPath) => {
  const skins = path.join(osuPath, "Skins")
  if (!dirExists(skins)) return []
  return fs.readdirSync(skins, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()
})

ipcMain.handle("save-settings", (_e, { osuPath, skinName }) => {
  const songsDir = path.join(osuPath, "Songs")
  if (!dirExists(songsDir)) throw new Error(mT("menu.songs_dir_missing", { path: songsDir }))
  const skinDir = skinName ? path.join(osuPath, "Skins", skinName) : null
  if (skinDir && !dirExists(skinDir)) throw new Error(mT("menu.skin_dir_missing", { path: skinDir }))
  writeSettings({ ...readSettings(), osuPath, songsDir, skinDir })
  return { songsDir, skinDir, skinName }
})

// ---------- 窗口 ----------
// v120: 未保存改动拦截 — 渲染端经 "dirty-state" 上报; 关窗时若有脏改动则拦下并回发 "close-request",
// 渲染端弹保存/废弃提示, 确认后 "close-confirmed" 才真正关窗
let isDirty = false
ipcMain.on("dirty-state", (_e, b) => { isDirty = !!b }) // v123: 不再重建菜单 (指示器移入应用内顶栏)
ipcMain.on("close-confirmed", () => { isDirty = false; win?.close() })

// v338: 崩溃日志 — 远程用户反馈白屏但本地无法复现, 需要现场数据。
//   渲染端 window error/unhandledrejection 经 "renderer-error" 上报; 渲染进程崩溃/无响应在此直接落盘。
//   日志写 <userData>/crash.log (追加, 截断单条 4KB; 文件超 1MB 时重开), 反馈时让用户发此文件。
const crashLogFile = () => path.join(app.getPath("userData"), "crash.log")
function logCrash(kind, payload) {
  try {
    const f = crashLogFile()
    try { if (fs.statSync(f).size > 1024 * 1024) fs.writeFileSync(f, "") } catch { /* 不存在则忽略 */ }
    fs.appendFileSync(f, `[${new Date().toISOString()}] ${kind}: ${String(payload).slice(0, 4096)}\n`, "utf-8")
  } catch { /* 日志失败不影响主流程 */ }
}
ipcMain.on("renderer-error", (_e, payload) => logCrash("renderer-error", payload))

async function createWindow() {
  const port = await startServer()
  // v263: 窗口条隐藏 (显示设置面板开关 → settings.json hideTitleBar, 重启生效) —
  // titleBarStyle hidden 去标题栏但保留原生最小/最大/关闭 (Windows 经 titleBarOverlay 着色贴近应用底色;
  // 页面侧拖拽区 = 页签栏, 见 App.tsx [-webkit-app-region])
  // v279: Windows 上 titleBarStyle:'hidden' (WCO) 会连带隐藏应用菜单栏, 且
  // autoHideMenuBar:false + setMenuBarVisibility(true) 实测均不渲染 → 菜单栏改应用内自绘 (见 v280)
  const frameless = !!readSettings().hideTitleBar
  // v392: 验证器窗口让位 — OSU_VERIFIER=1 (verifier/_lib/env.mjs launchIsolatedElectron 注入) 且
  //   多屏时窗口初始位置放到非主屏 workArea 中央, 不占用主屏 (单屏/非验证器运行行为不变)
  let verifierPos = null
  const isVerifier = process.env.OSU_VERIFIER === "1" // v406: 提取共用 (窗口位置 + 不抢焦点)
  if (isVerifier) {
    try {
      const primary = screen.getPrimaryDisplay()
      const secondary = screen.getAllDisplays().find((d) => d.id !== primary.id)
      if (secondary) {
        verifierPos = {
          x: secondary.workArea.x + Math.max(0, Math.round((secondary.workArea.width - 1440) / 2)),
          y: secondary.workArea.y + Math.max(0, Math.round((secondary.workArea.height - 900) / 2)),
        }
      }
    } catch { /* screen 不可用时按默认放置 */ }
  }
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    ...(verifierPos ?? {}),
    // v406: 验证器窗口先隐藏创建, 就绪后 showInactive 显示 — 不抢焦点 (用户反馈: 跑回归测试窗口弹出让当前输入失焦);
    //   窗口仍真实可见/渲染, CDP 截图与 rAF 不受影响
    // v487: + focusable:false — showInactive 在 Windows 上仍会间歇抢焦点 (用户反馈: 测试打开的 exe 窗口还是会抢焦点);
    //   focusable:false = 窗口永不获取 OS 焦点, 页面渲染/rAF/CDP 合成事件与 Input 域注入均不受影响
    ...(isVerifier ? { show: false, focusable: false } : {}),
    backgroundColor: "#101016",
    // v281: 两种标题栏模式统一用应用内自绘菜单条 (MenuBar.tsx) — 原生菜单栏默认隐藏;
    // 原生菜单仍 setApplicationMenu (accelerator 全局快捷键保留, Alt 可临时呼出原生菜单)
    autoHideMenuBar: true,
    ...(frameless ? { titleBarStyle: "hidden", titleBarOverlay: { color: "#101016", symbolColor: "#e8e8f0", height: 32 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.on("close", (e) => {
    if (isDirty && win) {
      e.preventDefault()
      win.webContents.send("close-request")
    }
  })
  // v332: 主进程拦截 Alt 默认行为 — autoHideMenuBar 下 Alt 唤起原生菜单抢焦点 (窗口 blur →
  // altHeldRef 复位, 选中物件/滑条点 Alt 层 hover 高亮按下/松开不刷新); 渲染端 preventDefault (v328)
  // 拦不住 OS 层菜单激活, 必须 before-input-event。菜单 accelerator 无 Alt 组合, 不受影响。
  // v336 (CDP 实测修正): 只 preventDefault keyUp — Windows 菜单激活发生在 Alt 松开,
  //   拦 keyUp 即防抢焦点; 且实测 keyUp 一旦被 preventDefault 就不再下发 DOM,
  //   而 keyDown 放行让页面走原生 DOM keydown 更新 altHeldRef; keyUp 的松开态经
  //   "alt-key" IPC 转发渲染端同步 (v336 初版全拦导致 DOM 完全收不到 Alt, 框选不变色)
  win.webContents.on("before-input-event", (e, input) => {
    if (input.key === "Alt") {
      if (input.type === "keyUp") e.preventDefault() // 菜单激活在松开时发生, 拦之; DOM 收不到 keyUp, 走下方 IPC
      if (!win.isDestroyed()) win.webContents.send("alt-key", input.type !== "keyUp")
    }
  })
  // v338: 渲染进程崩溃/无响应落盘 (白屏现场 — render-process-gone 的 reason: crashed/oom/killed 等)
  win.webContents.on("render-process-gone", (_e, details) => logCrash("render-process-gone", JSON.stringify(details)))
  win.webContents.on("unresponsive", () => logCrash("unresponsive", "webContents 无响应"))
  win.on("closed", () => { win = null })
  win.maximize() // 启动默认最大化
  if (isVerifier) win.showInactive() // v406: 验证器窗口以非激活态显示 (最大化状态保留), 全程不抢焦点
  win.loadURL(`http://127.0.0.1:${port}/`)
}

// ---------- v215: 关于窗口 (菜单栏「关于」→ 版本/声明 + GitHub 源码与 Releases 链接) ----------
const APP_VERSION = require("../package.json").version
// v697: 小版本号/构建号 (项目 vNNN) — 与 0.1.4 一起参与更新判断, 并在更新窗口展示
const APP_BUILD = Number(require("../package.json").osuMapEditorBuild) || 0
let aboutWin = null

function openAboutWindow() {
  if (aboutWin) { aboutWin.focus(); return }
  aboutWin = new BrowserWindow({
    width: 460,
    height: 480,
    resizable: false,
    maximizable: false,
    parent: win ?? undefined,
    backgroundColor: "#101016",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  })
  // 链接一律交给系统浏览器打开, 不在窗口内导航
  aboutWin.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url)
    return { action: "deny" }
  })
  aboutWin.on("closed", () => { aboutWin = null })
  aboutWin.loadFile(path.join(__dirname, "about.html"), { query: { v: APP_VERSION } })
}

// ---------- v77: 原生 "文件" 菜单 (stable 风格) ----------
// 渲染进程在每次加载谱面后经 "menu-state" 上报: { file, folderRel, folderAbs, root, title, difficulties }
// folderRel = Songs 内相对路径; v611: Songs 外谱面用 folderAbs + root='external'; 非服务器来源两者均为空
let menuState = null

// v156: Timing 菜单勾选状态 (渲染进程经 "timing-menu-state" 上报, 值变化才发):
//   meter = 当前生效红线拍号 (节拍类型 radio), metronome = 节拍器开关 (checkbox)
let timingState = { meter: null, metronome: false }

// v209: 编辑菜单置灰状态 (渲染进程经 "edit-menu-state" 上报, 值变化才发):
//   hasMap = 已加载谱面, hasSelection = 有选中物件, hasClipboard = 剪贴板有内容
// v212: 扩 hasSlider (选中含滑条) / selMulti (选中 >=2) — 作图菜单置灰用
// v236: 扩 selSingleSlider (恰好选中 1 个滑条) — 作图菜单「对称滑条」置灰用
let editState = { hasMap: false, hasSelection: false, hasClipboard: false, hasSlider: false, selMulti: false, selMultiSliders: false, selSingleSlider: false }

ipcMain.on("edit-menu-state", (_e, s) => {
  editState = {
    hasMap: !!s?.hasMap, hasSelection: !!s?.hasSelection, hasClipboard: !!s?.hasClipboard,
    hasSlider: !!s?.hasSlider, selMulti: !!s?.selMulti, selMultiSliders: !!s?.selMultiSliders, selSingleSlider: !!s?.selSingleSlider,
  }
  buildMenu()
})

ipcMain.on("timing-menu-state", (_e, s) => {
  timingState = { meter: s?.meter ?? null, metronome: !!s?.metronome }
  buildMenu()
})

// v386: 设置菜单勾选状态 (渲染进程经 "editor-prefs-state" 上报, 值变化才发):
//   dragAdjustNumbers = 数值框拖动调值, moveDeadzone2px = 物件移动死区 2px (v381 起在 editorPrefs, 原快捷键面板通用区挪到菜单)
//   sliderHalfSnap = v443 滑条长度按 1/2 细分吸附 (默认关 = 当前细分整格)
//   svRedlineBoost = v455 Alt 拖尾 SV 超界插红线扩程 (默认关 = 钳制 [0.1,10])
//   svTailRestore = v457 Alt 拖尾变速后插还原绿/红线到后续滑条头 (默认开)
//   clickSelectSliderNodes = v684 左键点击选中滑条锚点 (默认开)
let editorPrefsState = { dragAdjustNumbers: true, moveDeadzone2px: true, sliderHalfSnap: false, svRedlineBoost: false, svTailRestore: true, clickSelectSliderNodes: true }
ipcMain.on("editor-prefs-state", (_e, s) => {
  editorPrefsState = { dragAdjustNumbers: s?.dragAdjustNumbers !== false, moveDeadzone2px: s?.moveDeadzone2px !== false, sliderHalfSnap: s?.sliderHalfSnap === true, svRedlineBoost: s?.svRedlineBoost === true, svTailRestore: s?.svTailRestore !== false, clickSelectSliderNodes: s?.clickSelectSliderNodes !== false }
  buildMenu()
})

ipcMain.on("menu-state", (_e, state) => {
  menuState = state && state.file ? state : null
  if (menuState && (menuState.folderRel !== null || menuState.folderAbs)) {
    const s = readSettings()
    s.recents = pushRecent(s.recents ?? [], {
      folderRel: menuState.folderRel, folderAbs: menuState.folderAbs ?? null, root: menuState.root ?? "songs",
      file: menuState.file, label: menuState.title,
    })
    writeSettings(s)
  }
  buildMenu()
})

// v185: 谱面备份 — 写 exe 同目录 backup_beatmaps/<艺术家_歌曲名>/<原名_时间戳>.osu; 内容与上次相同则重命名上次备份为最新时间
ipcMain.handle("backup-beatmap", (_e, p) => {
  try {
    if (!p || typeof p.content !== "string") return { ok: false, error: "no content" }
    const r = backupCore.performBackup({ rootDir: BACKUP_ROOT(), artist: p.artist, title: p.title, origFile: p.origFile, content: p.content })
    return { ok: true, action: r.action, folder: r.folder, file: r.file }
  } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
})

// v707: 备份浏览器 — 列出当前难度备份 + 读取全文 (不写当前 .osu; 恢复确认由渲染端显式调用)
ipcMain.handle("list-backups", (_e, p) => {
  try {
    const folder = path.join(BACKUP_ROOT(), backupCore.backupFolderName(p && p.artist, p && p.title))
    return { ok: true, files: backupCore.listBackupEntries(folder, p && p.origFile) }
  } catch (e) { return { ok: false, files: [], error: String((e && e.message) || e) } }
})
ipcMain.handle("read-backup", (_e, p) => {
  try {
    const folder = path.join(BACKUP_ROOT(), backupCore.backupFolderName(p && p.artist, p && p.title))
    const content = backupCore.readBackup(folder, p && p.origFile, p && p.file)
    return content === null ? { ok: false, error: "backup not found" } : { ok: true, content }
  } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
})

// ---------- v493: GitHub Releases 更新检测 ----------
// 主进程发请求 (渲染端 fetch 有 CORS/混合内容顾虑, 主进程 https 直连); 8s 超时, 失败静默回 {ok:false}
const RELEASES_LATEST_URL = "https://api.github.com/repos/None1637/osuMapEditor/releases/latest"
function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { "User-Agent": "osuMapEditor-update-check", Accept: "application/vnd.github+json" },
      timeout: 8000,
    }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error("HTTP " + res.statusCode)); return }
      const chunks = []
      res.on("data", (c) => chunks.push(c))
      res.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf-8"))) } catch (e) { reject(e) } })
    })
    req.on("timeout", () => req.destroy(new Error("timeout")))
    req.on("error", reject)
  })
}
ipcMain.handle("check-update", async () => {
  try {
    const rel = await fetchJson(RELEASES_LATEST_URL)
    return { ok: true, current: APP_VERSION, currentBuild: APP_BUILD, update: updateCheckCore.pickUpdateInfo(rel, APP_VERSION, APP_BUILD) }
  } catch (e) { return { ok: false, current: APP_VERSION, currentBuild: APP_BUILD, error: String((e && e.message) || e) } }
})
// 确认更新 → 系统浏览器打开 release 页 (仅放行 https, 防渲染端注入任意协议)
ipcMain.handle("open-external", (_e, url) => {
  if (typeof url === "string" && url.startsWith("https://")) { shell.openExternal(url); return true }
  return false
})

// v185: 文件菜单「查看备份」→ 渲染进程带回艺术家/歌曲名, 主进程开备份文件夹
ipcMain.handle("open-backup-folder", (_e, p) => {
  try {
    const folder = path.join(BACKUP_ROOT(), backupCore.backupFolderName(p && p.artist, p && p.title))
    if (!fs.existsSync(folder)) return { ok: false, error: mT("menu.no_backups") }
    shell.openPath(folder)
    return { ok: true }
  } catch (e) { return { ok: false, error: String((e && e.message) || e) } }
})

// v280: 应用内菜单栏 — Windows 上 titleBarStyle:'hidden' (WCO) 不渲染原生菜单栏 (v279 实测
// autoHideMenuBar:false + setMenuBarVisibility 均无效), 改为把菜单模板序列化推给渲染端自绘
// (VS Code 同款方案); 原生菜单仍 setApplicationMenu 保留 (accelerator 全局生效);
// v281: 非隐藏模式也统一用自绘菜单条, 原生菜单栏由 BrowserWindow autoHideMenuBar 默认隐藏
let menuActions = new Map() // id → 执行函数 (click 闭包或 role 等价实现)
let menuSeq = 0
let lastMenuDef = null
let menuUiOverrides = {} // v526: 渲染端布局配置 → 原生/自绘菜单同步
ipcMain.on("ui-menu-overrides", (_e, value) => { menuUiOverrides = value && typeof value === "object" ? value : {}; buildMenu() })

// 结构路径 ID 跨语言/菜单状态重建保持稳定; 后续菜单重排需配套迁移
function applyMenuUiOverrides(items, prefix = "menu") {
  items.forEach((it, i) => {
    const o = menuUiOverrides[`${prefix}.${i}`]
    if (o) {
      if (typeof o.text === "string") it.label = o.text
      if (o.visible === false) it.visible = false
      if (o.enabled !== undefined) it.enabled = o.enabled
    }
    if (it.submenu) applyMenuUiOverrides(it.submenu, `${prefix}.${i}`)
  })
}

function serializeMenuItems(items, prefix = "menu") {
  return items.map((it, i) => {
    const path = `${prefix}.${i}`
    if (it.type === "separator") return { type: "separator" }
    const node = { label: it.label ?? "", enabled: it.enabled !== false, uiId: path }
    if (it.type === "radio" || it.type === "checkbox") { node.type = it.type; node.checked = !!it.checked }
    if (it.accelerator) node.accelerator = String(it.accelerator)
    if (it.submenu) {
      node.submenu = serializeMenuItems(it.submenu, path)
    } else {
      const id = "mi" + (++menuSeq)
      const clickFn = it.click, role = it.role
      menuActions.set(id, () => {
        if (clickFn) clickFn()
        else if (role === "toggleDevTools") win?.webContents.toggleDevTools()
        else if (role === "quit") app.quit()
      })
      node.id = id
    }
    return node
  })
}
// 渲染端挂载时主动拉取 (首次 buildMenu 早于页面加载, send 会丢); 此后每次 buildMenu 主动 push
ipcMain.handle("get-menu-definition", () => lastMenuDef)
ipcMain.on("menu-item-click", (_e, id) => { menuActions.get(id)?.() })
// v286: 自定义改键 — 渲染端 hotkeys.ts 推送 menuId → accelerator 覆盖; 注册项 (save/timing 4 项)
// 真改键 (accelerator 注册生效), 编辑/作图菜单项 registerAccelerator:false 仅显示文字同步
let accelOverrides = {}
ipcMain.on("menu-accelerator-overrides", (_e, map) => { accelOverrides = map || {}; buildMenu() })
const acc = (id, def) => accelOverrides[id] ?? def

// v346: 菜单多语言 — 主进程 CJS 不能 import src/i18n, 内嵌三语标签表 (en 默认 + zh-CN + zh-TW);
// 渲染端经 "menu-lang" 上报当前语言 (electronMenu.ts: 启动一次 + onLangChange 订阅), 收到即 buildMenu 重建,
// 应用内菜单条经现有 onMenuDefinition 推送链路自动刷新
const MENU_LABELS = {
  "menu.file": { en: "File", "zh-CN": "文件", "zh-TW": "檔案" },
  "menu.new": { en: "New Beatmap", "zh-CN": "新建谱面", "zh-TW": "新建譜面" },
  "menu.save": { en: "Save", "zh-CN": "保存", "zh-TW": "儲存" },
  "menu.save_as_difficulty": { en: "Save as New Difficulty...", "zh-CN": "另存为新难度...", "zh-TW": "另存為新難度..." }, // v612
  "menu.open_difficulty": { en: "Open a Difficulty", "zh-CN": "打开一个难度", "zh-TW": "開啟一個難度" },
  "menu.no_beatmap": { en: "(no beatmap loaded)", "zh-CN": "(未加载谱面)", "zh-TW": "(未載入譜面)" },
  "menu.open_recent": { en: "Open Recent Difficulty", "zh-CN": "打开最近的难度", "zh-TW": "開啟最近的難度" },
  "menu.open_aimod": { en: "Open AiMod", "zh-CN": "打开 AiMod", "zh-TW": "開啟 AiMod" }, // v716
  "menu.none": { en: "(none)", "zh-CN": "(无)", "zh-TW": "(無)" },
  "menu.open_song_folder": { en: "Open Song Folder", "zh-CN": "打开歌曲文件夹", "zh-TW": "開啟歌曲資料夾" },
  "menu.view_backups": { en: "View Backups", "zh-CN": "查看备份", "zh-TW": "檢視備份" },
  "menu.open_osu_in_notepad": { en: "Open .osu File in Notepad", "zh-CN": "在记事本中打开.osu文件", "zh-TW": "在記事本中開啟 .osu 檔案" },
  "menu.edit": { en: "Edit", "zh-CN": "编辑", "zh-TW": "編輯" },
  "menu.undo": { en: "Undo", "zh-CN": "撤消", "zh-TW": "復原" },
  "menu.redo": { en: "Redo", "zh-CN": "重做", "zh-TW": "重做" },
  "menu.cut": { en: "Cut", "zh-CN": "剪切", "zh-TW": "剪下" },
  "menu.copy": { en: "Copy", "zh-CN": "复制", "zh-TW": "複製" },
  "menu.paste": { en: "Paste", "zh-CN": "粘贴", "zh-TW": "貼上" },
  "menu.delete": { en: "Delete", "zh-CN": "删除", "zh-TW": "刪除" },
  "menu.select_all": { en: "Select All", "zh-CN": "全选", "zh-TW": "全選" },
  "menu.duplicate": { en: "Duplicate...", "zh-CN": "批量复制...", "zh-TW": "批次複製..." },
  "menu.reverse": { en: "Reverse Selection", "zh-CN": "反选", "zh-TW": "反轉選取" },
  "menu.flip_h": { en: "Flip Horizontally", "zh-CN": "左右翻转", "zh-TW": "水平翻轉" },
  "menu.flip_v": { en: "Flip Vertically", "zh-CN": "上下翻转", "zh-TW": "垂直翻轉" },
  "menu.rot_cw": { en: "Rotate 90° Clockwise", "zh-CN": "顺时针旋转90°", "zh-TW": "順時針旋轉90°" },
  "menu.rot_ccw": { en: "Rotate 90° Counter-Clockwise", "zh-CN": "逆时针旋转90°", "zh-TW": "逆時針旋轉90°" },
  "menu.rotate": { en: "Rotate...", "zh-CN": "旋转...", "zh-TW": "旋轉..." },
  "menu.scale": { en: "Scale...", "zh-CN": "缩放...", "zh-TW": "縮放..." },
  "menu.symmetry": { en: "Symmetry...", "zh-CN": "对称...", "zh-TW": "對稱..." },
  "menu.clear_hs_selected": { en: "Clear Hit Sounds of Selected Objects", "zh-CN": "清除所选物件的音效", "zh-TW": "清除所選物件的音效" },
  "menu.clear_hs_all": { en: "Clear All Hit Sounds", "zh-CN": "清除所有音效", "zh-TW": "清除所有音效" },
  "menu.reset_combo": { en: "Reset Combo Colours", "zh-CN": "重置combo组的颜色", "zh-TW": "重置combo組的顏色" },
  "menu.reset_breaks": { en: "Reset Breaks", "zh-CN": "重置休息时段", "zh-TW": "重置休息時段" },
  "menu.nudge_prev": { en: "Nudge Backward", "zh-CN": "前移", "zh-TW": "前移" },
  "menu.nudge_next": { en: "Nudge Forward", "zh-CN": "后移", "zh-TW": "後移" },
  "menu.compose": { en: "Compose", "zh-CN": "作图", "zh-TW": "作圖" },
  "menu.polygon": { en: "Create Polygon...", "zh-CN": "多边形生成...", "zh-TW": "多邊形生成..." },
  "menu.stream": { en: "Convert Slider to Stream...", "zh-CN": "滑条转连打...", "zh-TW": "滑條轉連打..." },
  "menu.merge": { en: "Merge Sliders", "zh-CN": "合并滑条", "zh-TW": "合併滑條" },
  "menu.merge_order": { en: "Merge Sliders (Custom Anchor Order)...", "zh-CN": "按自定义锚点顺序合并滑条...", "zh-TW": "按自訂錨點順序合併滑條..." }, // v719
  "menu.sym_slider": { en: "Symmetrical Slider...", "zh-CN": "对称滑条...", "zh-TW": "對稱滑條..." },
  "menu.convert_b4": { en: "Convert All B4 Sliders to Bezier", "zh-CN": "全部B4滑条转贝塞尔", "zh-TW": "全部B4滑條轉貝塞爾" }, // v387
  "menu.convert_bezier_b4": { en: "Convert All Bezier Sliders to B4", "zh-CN": "全部贝塞尔滑条转B4", "zh-TW": "全部貝塞爾滑條轉B4" }, // v464
  "menu.meter": { en: "Time Signature", "zh-CN": "节拍类型", "zh-TW": "節拍類型" },
  "menu.meter_common": { en: "4/4 (common)", "zh-CN": "4/4 (普通/四拍子)", "zh-TW": "4/4 (普通/四拍子)" },
  "menu.meter_waltz": { en: "3/4 (waltz)", "zh-CN": "3/4 (华尔兹/三拍子)", "zh-TW": "3/4 (華爾滋/三拍子)" },
  "menu.metronome": { en: "Metronome", "zh-CN": "节拍器", "zh-TW": "節拍器" },
  "menu.add_timing": { en: "Add Timing Point (red line)", "zh-CN": "添加Timing区间 (即红线)", "zh-TW": "新增Timing區間 (即紅線)" },
  "menu.add_inherited": { en: "Add Inherited Timing Point (green line)", "zh-CN": "添加继承区间 (即绿线)", "zh-TW": "新增繼承區間 (即綠線)" },
  "menu.reset_current": { en: "Reset Current Section", "zh-CN": "重置当前区间", "zh-TW": "重置當前區間" },
  "menu.delete_timing": { en: "Delete Timing Point", "zh-CN": "删除Timing区间", "zh-TW": "刪除Timing區間" },
  "menu.resnap_current": { en: "Resnap Current Timing Point", "zh-CN": "重新对齐当前Timing区间", "zh-TW": "重新對齊當前Timing區間" },
  "menu.resnap_bookmarks": { en: "Resnap Current Bookmark Section", "zh-CN": "重新对齐Bookmark区间", "zh-TW": "重新對齊Bookmark區間" }, // v355
  "menu.hitsound_bookmarks": { en: "Adjust Bookmark Section Hitsound...", "zh-CN": "调整Bookmark区间Hitsound...", "zh-TW": "調整Bookmark區間Hitsound..." }, // v585
  "menu.b4_convert_settings": { en: "B4 to Bezier Settings...", "zh-CN": "B4转贝塞尔设置...", "zh-TW": "B4轉貝塞爾設置..." }, // v589
  "menu.timing_setup": { en: "Timing Setup...", "zh-CN": "Timing设置...", "zh-TW": "Timing設置..." },
  "menu.resnap_all": { en: "Resnap All Objects", "zh-CN": "全部重新对齐", "zh-TW": "全部重新對齊" },
  "menu.align_all": { en: "Align All (Objects 1/48 / Slider Tails / Spinner Ends)", "zh-CN": "一键对齐全部（物件 1/48 / 滑条尾 / 转盘尾）", "zh-TW": "一鍵對齊全部（物件 1/48 / 滑條尾 / 轉盤尾）" }, // v711; v712: 新对齐语义
  "menu.align_ends": { en: "Align Object Ends (Slider Tails / Spinner Ends)", "zh-CN": "对齐物件尾（滑条尾 / 转盘尾）", "zh-TW": "對齊物件尾（滑條尾 / 轉盤尾）" }, // v715
  "menu.shift_all": { en: "Shift All Objects' Time...", "zh-CN": "整体平移所有物件的时间...", "zh-TW": "整體平移所有物件的時間..." },
  "menu.recalc_sliders": { en: "Recalculate Slider Lengths", "zh-CN": "重新计算滑条长度", "zh-TW": "重新計算滑條長度" },
  "menu.delete_all_timing": { en: "Delete All Timing Points", "zh-CN": "删除所有Timing区间", "zh-TW": "刪除所有Timing區間" },
  "menu.bpm_detect_song": { en: "Detect BPM (Whole Song)", "zh-CN": "测量全曲 timing", "zh-TW": "測量全曲 timing" },
  "menu.bpm_detect_bookmark": { en: "Detect BPM (Bookmark Range)", "zh-CN": "测量当前 bookmark 区间 timing", "zh-TW": "測量當前 bookmark 區間 timing" },
  "menu.set_preview": { en: "Set Current Position as Preview Point", "zh-CN": "把当前位置设为预览点", "zh-TW": "把當前位置設為預覽點" },
  "menu.pick_beatmap": { en: "Open Beatmap", "zh-CN": "打开指定谱面", "zh-TW": "開啟指定譜面" }, // v609
  "menu.bookmarks": { en: "Bookmarks", "zh-CN": "书签", "zh-TW": "書籤" }, // v597
  "menu.bookmark_add": { en: "Add Bookmark", "zh-CN": "添加书签", "zh-TW": "新增書籤" },
  "menu.bookmark_remove": { en: "Remove Closest Bookmark", "zh-CN": "删除最近的书签", "zh-TW": "刪除最近的書籤" },
  "menu.bookmark_clear": { en: "Remove All Bookmarks", "zh-CN": "删除所有书签", "zh-TW": "刪除所有書籤" }, // v712
  "menu.settings": { en: "Settings", "zh-CN": "设置", "zh-TW": "設置" },
  "menu.reconfigure": { en: "Reconfigure osu! Folder & Skin", "zh-CN": "重新配置 osu! 目录与皮肤", "zh-TW": "重新配置 osu! 目錄與皮膚" },
  // v386: 设置菜单可勾选项 (editorPrefs, 原快捷键设置面板通用区)
  "menu.drag_adjust_numbers": { en: "Drag to Adjust Number Inputs", "zh-CN": "按住拖动调整输入框数值", "zh-TW": "按住拖動調整輸入框數值" },
  "menu.move_deadzone": { en: "Object Move Deadzone (2px)", "zh-CN": "物件移动死区 2px", "zh-TW": "物件移動死區 2px" },
  // v443: 滑条长度吸附细分 ×2 开关 (默认关)
  "menu.slider_half_snap": { en: "Snap Slider Length to Half Divisor (Finer)", "zh-CN": "滑条长度按 1/2 细分吸附 (更细)", "zh-TW": "滑條長度按 1/2 細分吸附 (更細)" },
  "menu.sv_redline_boost": { en: "Alt Tail-drag SV beyond 0.1x-10x via Redline (BPM x2^n)", "zh-CN": "Alt拖滑条尾变速通过变BPM突破sv上限", "zh-TW": "Alt拖滑條尾變速通過變BPM突破sv上限" }, // v455; v456: 文案简化 (用户要求)
  "menu.sv_tail_restore": { en: "Alt Tail-drag: Restore SV/BPM for Later Sliders", "zh-CN": "Alt拖滑条尾变速还原后续sv", "zh-TW": "Alt拖滑條尾變速還原後續sv" }, // v457
  "menu.click_select_slider_nodes": { en: "Click to Select Slider Anchors", "zh-CN": "左键点击选中滑条锚点", "zh-TW": "左鍵點擊選中滑條錨點" }, // v684
  "menu.reload": { en: "Reload", "zh-CN": "刷新", "zh-TW": "重新整理" },
  "menu.devtools": { en: "Developer Tools", "zh-CN": "开发者工具", "zh-TW": "開發者工具" },
  "menu.quit": { en: "Quit", "zh-CN": "退出", "zh-TW": "結束" },
  "menu.about": { en: "About", "zh-CN": "关于", "zh-TW": "關於" },
  "menu.about_app": { en: "About osu! Map Editor (v{v})", "zh-CN": "关于 osu! Map Editor (v{v})", "zh-TW": "關於 osu! Map Editor (v{v})" },
  "menu.check_update": { en: "Check for Updates", "zh-CN": "检查更新", "zh-TW": "檢查更新" }, // v493
  "menu.pick_osu_dir": { en: "Select osu! install folder (containing Songs / Skins)", "zh-CN": "选择 osu! 安装目录 (含 Songs / Skins 文件夹)", "zh-TW": "選擇 osu! 安裝目錄 (含 Songs / Skins 資料夾)" },
  "menu.songs_dir_missing": { en: "Songs folder does not exist: {path}", "zh-CN": "Songs 目录不存在: {path}", "zh-TW": "Songs 目錄不存在: {path}" },
  "menu.skin_dir_missing": { en: "Skin folder does not exist: {path}", "zh-CN": "皮肤目录不存在: {path}", "zh-TW": "皮膚目錄不存在: {path}" },
  "menu.no_backups": { en: "No backups yet", "zh-CN": "尚无备份", "zh-TW": "尚無備份" },
}
// 渲染端上报前默认 zh-CN (保持既有行为); "debug" 等未识别值同样回退 zh-CN
let menuLang = "zh-CN"
ipcMain.on("menu-lang", (_e, l) => {
  menuLang = l === "en" || l === "zh-TW" ? l : "zh-CN"
  buildMenu()
})
function mT(key, vars) {
  const e = MENU_LABELS[key]
  let s = (e && (e[menuLang] ?? e.en)) ?? key
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
  return s
}

function buildMenu() {
  const songsDir = readSettings().songsDir
  const curFolderAbs = menuState?.folderAbs || (menuState?.folderRel != null && songsDir ? path.join(songsDir, menuState.folderRel) : null) // v611: 外部谱面用绝对目录
  const curFileAbs = curFolderAbs && menuState ? path.join(curFolderAbs, menuState.file) : null
  const recents = readExistingRecents() // v661: 菜单只展示仍可定位的文件
  const send = (cmd) => win?.webContents.send("menu-cmd", cmd)
  const template = [
    {
      label: mT("menu.file"),
      submenu: [
        { label: mT("menu.new"), accelerator: acc("new", "CmdOrCtrl+N"), click: () => send({ type: "new" }) }, // v521
        { label: mT("menu.save"), accelerator: acc("save", "CmdOrCtrl+S"), enabled: !!menuState, click: () => send({ type: "save" }) },
        { label: mT("menu.save_as_difficulty"), enabled: !!menuState, click: () => send({ type: "save-as-difficulty" }) }, // v612
        { type: "separator" },
        {
          label: mT("menu.open_difficulty"),
          submenu: menuState?.difficulties?.length
            ? menuState.difficulties.map((d) => ({
                label: (d.file === menuState.file ? "✓ " : "") + d.label,
                click: () => send({ type: "open", folderRel: menuState.folderRel, file: d.file, root: menuState.root, folderAbs: menuState.folderAbs }),
              }))
            : [{ label: mT("menu.no_beatmap"), enabled: false }],
        },
        {
          label: mT("menu.open_recent"),
          submenu: recents.length
            ? recents.map((r) => ({
                label: r.label ?? r.file,
                click: () => send({ type: "open", folderRel: r.folderRel, file: r.file, root: r.root, folderAbs: r.folderAbs }),
              }))
            : [{ label: mT("menu.none"), enabled: false }],
        },
        { label: mT("menu.open_aimod"), enabled: !!menuState, click: () => send({ type: "open-aimod" }) }, // v716: AiMod 问题检查窗口
        { type: "separator" },
        {
          label: mT("menu.open_song_folder"),
          enabled: !!curFolderAbs,
          click: () => { if (curFolderAbs) shell.openPath(curFolderAbs) },
        },
        // v185: 打开当前谱面的备份文件夹 (exe 同目录 backup_beatmaps/<艺术家_歌曲名>)
        { label: mT("menu.view_backups"), enabled: !!menuState, click: () => send({ type: "open-backups" }) },
        {
          label: mT("menu.open_osu_in_notepad"),
          enabled: !!curFileAbs,
          click: () => {
            if (!curFileAbs) return
            try { spawn("notepad.exe", [curFileAbs], { detached: true, stdio: "ignore" }).unref() } catch { /* 忽略 */ }
          },
        },
      ],
    },
    // v209: 原生 "编辑" 菜单 (stable 同款; 快捷键 accelerator 仅作显示 registerAccelerator:false,
    // 实际按键仍走渲染进程 App.tsx keydown — 避免全局截获 Ctrl+C/V/X/A/Z/Y 破坏输入框编辑)
    {
      label: mT("menu.edit"),
      submenu: (() => {
        const e = (type, label, accelerator, enabled) => ({
          label, enabled, click: () => send({ type }),
          ...(accelerator ? { accelerator: acc(type, accelerator), registerAccelerator: false } : {}), // v286: acc() 改键后菜单文字同步
        })
        const map = editState.hasMap, sel = editState.hasSelection, clip = editState.hasClipboard
        return [
          e("edit-undo", mT("menu.undo"), "CmdOrCtrl+Z", map),
          e("edit-redo", mT("menu.redo"), "CmdOrCtrl+Y", map),
          { type: "separator" },
          e("edit-cut", mT("menu.cut"), "CmdOrCtrl+X", sel),
          e("edit-copy", mT("menu.copy"), "CmdOrCtrl+C", sel),
          e("edit-paste", mT("menu.paste"), "CmdOrCtrl+V", clip),
          e("edit-delete", mT("menu.delete"), "Delete", sel),
          { type: "separator" },
          e("edit-select-all", mT("menu.select_all"), "CmdOrCtrl+A", map),
          e("edit-duplicate", mT("menu.duplicate"), "CmdOrCtrl+D", sel),
          { type: "separator" },
          e("edit-reverse", mT("menu.reverse"), "CmdOrCtrl+G", sel),
          e("edit-flip-h", mT("menu.flip_h"), "CmdOrCtrl+H", sel),
          e("edit-flip-v", mT("menu.flip_v"), "CmdOrCtrl+J", sel),
          e("edit-rot-cw", mT("menu.rot_cw"), "CmdOrCtrl+.", sel),
          e("edit-rot-ccw", mT("menu.rot_ccw"), "CmdOrCtrl+,", sel),
          e("edit-open-rotate", mT("menu.rotate"), "CmdOrCtrl+Shift+R", map), // v379: 无选区也可开窗 (先开窗后选物件)
          e("edit-open-scale", mT("menu.scale"), "CmdOrCtrl+Shift+S", map), // v379: 同上
          e("edit-open-symmetry", mT("menu.symmetry"), null, sel), // v210: 无快捷键
          { type: "separator" },
          e("edit-clear-hs-selected", mT("menu.clear_hs_selected"), null, sel),
          e("edit-clear-hs-all", mT("menu.clear_hs_all"), null, map),
          e("edit-reset-combo", mT("menu.reset_combo"), null, map),
          e("edit-reset-breaks", mT("menu.reset_breaks"), null, map),
          { type: "separator" },
          e("edit-nudge-prev", mT("menu.nudge_prev"), "J", sel),
          e("edit-nudge-next", mT("menu.nudge_next"), "K", sel),
        ]
      })(),
    },
    // v212: 原生 "作图" 菜单 (stable 同款; 转连打需选中滑条, 合并需 >=2 选中, 多边形只需已加载谱面)
    {
      label: mT("menu.compose"),
      submenu: (() => {
        const e2 = (type, label, accelerator, enabled) => ({
          label, enabled, click: () => send({ type }),
          ...(accelerator ? { accelerator: acc(type, accelerator), registerAccelerator: false } : {}), // v286: acc() 改键后菜单文字同步
        })
        return [
          e2("compose-polygon", mT("menu.polygon"), "CmdOrCtrl+Shift+D", editState.hasMap),
          e2("compose-stream", mT("menu.stream"), "CmdOrCtrl+Shift+F", editState.hasSlider), // v396: 默认快捷键 (改键经 acc() 同步)
          e2("compose-merge", mT("menu.merge"), null, editState.selMulti),
          e2("compose-merge-order", mT("menu.merge_order"), null, editState.selMultiSliders), // v719
          e2("compose-sym-slider", mT("menu.sym_slider"), null, editState.selSingleSlider), // v236
          e2("compose-convert-b4", mT("menu.convert_b4"), null, editState.hasMap), // v387: B4 全图转贝塞尔 (无 B4 时渲染端 toast 提示)
          e2("compose-convert-bezier-b4", mT("menu.convert_bezier_b4"), null, editState.hasMap), // v464: 反向 — 贝塞尔全图转 B4
        ]
      })(),
    },
    // v156: 原生 Timing 菜单 (stable 同款; 全部命令经 menu-cmd 转发渲染进程执行, 勾选状态由渲染进程上报)
    {
      label: "Timing",
      submenu: [
        {
          label: mT("menu.meter"),
          submenu: [2, 3, 4, 5, 6, 7].map((m) => ({
            label: m === 4 ? mT("menu.meter_common") : m === 3 ? mT("menu.meter_waltz") : `${m}/4`,
            type: "radio",
            checked: timingState.meter === m,
            enabled: !!menuState,
            click: () => send({ type: "timing-set-meter", meter: m }),
          })),
        },
        { label: mT("menu.metronome"), type: "checkbox", checked: timingState.metronome, enabled: !!menuState, click: () => send({ type: "timing-toggle-metronome" }) },
        { type: "separator" },
        { label: mT("menu.add_timing"), accelerator: acc("timing-add-red", "CmdOrCtrl+P"), enabled: !!menuState, click: () => send({ type: "timing-add-red" }) },
        { label: mT("menu.add_inherited"), accelerator: acc("timing-add-green", "CmdOrCtrl+Shift+P"), enabled: !!menuState, click: () => send({ type: "timing-add-green" }) },
        { label: mT("menu.reset_current"), enabled: !!menuState, click: () => send({ type: "timing-reset-current" }) },
        { label: mT("menu.delete_timing"), accelerator: acc("timing-delete-current", "CmdOrCtrl+I"), enabled: !!menuState, click: () => send({ type: "timing-delete-current" }) },
        { label: mT("menu.resnap_current"), enabled: !!menuState, click: () => send({ type: "timing-resnap-current" }) },
        { label: mT("menu.resnap_bookmarks"), enabled: !!menuState, click: () => send({ type: "timing-resnap-bookmarks" }) }, // v355
        { label: mT("menu.hitsound_bookmarks"), enabled: !!menuState, click: () => send({ type: "timing-hitsound-bookmarks" }) }, // v585
        { label: mT("menu.bpm_detect_song"), enabled: !!menuState, click: () => send({ type: "bpm-detect-song" }) },
        { label: mT("menu.bpm_detect_bookmark"), enabled: !!menuState, click: () => send({ type: "bpm-detect-bookmark" }) },
        { label: mT("menu.timing_setup"), accelerator: acc("timing-open-settings", "F6"), click: () => send({ type: "timing-open-settings" }) },
        { type: "separator" },
        { label: mT("menu.align_all"), accelerator: acc("timing-align-all", "CmdOrCtrl+Shift+A"), enabled: !!menuState, click: () => send({ type: "timing-align-all" }) }, // v711
        { label: mT("menu.align_ends"), enabled: !!menuState, click: () => send({ type: "timing-align-ends" }) }, // v715: 单独对齐物件尾 (不移动起点)
        { label: mT("menu.resnap_all"), enabled: !!menuState, click: () => send({ type: "timing-resnap-all" }) },
        { label: mT("menu.shift_all"), enabled: !!menuState, click: () => send({ type: "timing-shift-all" }) },
        { label: mT("menu.recalc_sliders"), enabled: !!menuState, click: () => send({ type: "timing-recalc-sliders" }) },
        { label: mT("menu.delete_all_timing"), enabled: !!menuState, click: () => send({ type: "timing-delete-all" }) },
        { type: "separator" },
        { label: mT("menu.set_preview"), enabled: !!menuState, click: () => send({ type: "timing-set-preview" }) },
        { type: "separator" },
        {
          label: mT("menu.bookmarks"), // v597: 对齐 lazer BookmarkController.Menu, 提供可见入口
          submenu: [
            { label: mT("menu.bookmark_add"), accelerator: acc("bookmark-add", "CmdOrCtrl+B"), enabled: !!menuState, click: () => send({ type: "bookmark-add" }) },
            { label: mT("menu.bookmark_remove"), accelerator: acc("bookmark-remove", "CmdOrCtrl+Shift+B"), enabled: !!menuState, click: () => send({ type: "bookmark-remove" }) },
            { label: mT("menu.bookmark_clear"), accelerator: acc("bookmark-clear", "CmdOrCtrl+Alt+B"), enabled: !!menuState, click: () => send({ type: "bookmark-clear" }) }, // v712
          ],
        },
      ],
    },
    {
      label: mT("menu.settings"),
      submenu: [
        { label: mT("menu.reconfigure"), click: () => win?.webContents.send("open-setup") },
        { label: mT("menu.b4_convert_settings"), click: () => send({ type: "settings-b4-convert" }) }, // v589
        { type: "separator" },
        // v386: 编辑器行为偏好 (checkbox, 勾选状态渲染端经 editor-prefs-state 上报; 点击 → menu-cmd 翻转 editorPrefs)
        { label: mT("menu.drag_adjust_numbers"), type: "checkbox", checked: editorPrefsState.dragAdjustNumbers, click: () => send({ type: "settings-toggle-editor-pref", key: "dragAdjustNumbers" }) },
        { label: mT("menu.move_deadzone"), type: "checkbox", checked: editorPrefsState.moveDeadzone2px, click: () => send({ type: "settings-toggle-editor-pref", key: "moveDeadzone2px" }) },
        { label: mT("menu.slider_half_snap"), type: "checkbox", checked: editorPrefsState.sliderHalfSnap, click: () => send({ type: "settings-toggle-editor-pref", key: "sliderHalfSnap" }) }, // v443
        { label: mT("menu.sv_redline_boost"), type: "checkbox", checked: editorPrefsState.svRedlineBoost, click: () => send({ type: "settings-toggle-editor-pref", key: "svRedlineBoost" }) }, // v455
        { label: mT("menu.sv_tail_restore"), type: "checkbox", checked: editorPrefsState.svTailRestore, click: () => send({ type: "settings-toggle-editor-pref", key: "svTailRestore" }) }, // v457
        { label: mT("menu.click_select_slider_nodes"), type: "checkbox", checked: editorPrefsState.clickSelectSliderNodes, click: () => send({ type: "settings-toggle-editor-pref", key: "clickSelectSliderNodes" }) }, // v684
        { type: "separator" },
        // v480: Ctrl+R 刷新圖譜不跳保存警告 (soulten, 极度危险) — role:reload 是整页重载,
        //   未保存改动直接丢弃; 改发 menu-cmd 走渲染端 reloadMap (v350, 内含 guardUnsaved 确认)
        { label: mT("menu.reload"), accelerator: "CmdOrCtrl+R", enabled: !!menuState, click: () => send({ type: "reload-map" }) },
        { role: "toggleDevTools", label: mT("menu.devtools") },
        { type: "separator" },
        { role: "quit", label: mT("menu.quit") },
      ],
    },
    // v215: 关于窗口 (版本/声明 + GitHub 源码与 Releases 链接)
    {
      label: mT("menu.about"),
      submenu: [
        { label: mT("menu.about_app", { v: APP_VERSION }), click: openAboutWindow },
        { label: mT("menu.check_update"), click: () => send({ type: "check-update" }) }, // v493: 渲染端弹更新窗口 (手动检查带反馈)
      ],
    },
    // (v123: v121 的菜单栏指示器已移除 — 原生菜单项无法右对齐, 改为应用内顶栏最右侧浮层)
  ]
  applyMenuUiOverrides(template) // v526: 原生菜单与自绘菜单共用同一布局覆盖
  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
  // v280: 推送应用内菜单栏定义 (hideTitleBar 模式下渲染端自绘菜单条)
  menuActions.clear()
  lastMenuDef = serializeMenuItems(template)
  win?.webContents.send("menu-definition", lastMenuDef)
}

app.on("window-all-closed", () => { bassAudio.dispose(); app.quit() })
app.on("before-quit", () => bassAudio.dispose())

// 启动: 先加载共享 ESM 端点模块 (CJS 无顶层 await, 统一在异步入口里做), 再建窗
async function main() {
  const { createLocalFsHandler } = await import("../server/localFsCore.mjs")
  handleLocalFs = makeLocalFsHandler(createLocalFsHandler)
  const recentsCore = await import("../server/recentsCore.mjs")
  pushRecent = recentsCore.pushRecent
  pruneMissingRecents = recentsCore.pruneMissingRecents // v661
  backupCore = await import("../server/backupCore.mjs") // v185: 谱面备份
  updateCheckCore = await import("../server/updateCheckCore.mjs") // v493: 更新检测
  const timingCore = await import("../server/timingCore.mjs") // v672: Timing Lab
  await app.whenReady()
  // v676: packaged app 的 __dirname/.. 是 app.asar 文件，不能拿来做 Python cwd / 缓存目录。
  // 引擎与模型放 extraResources（真实目录），缓存写到可写的 userData。
  const timingPaths = timingCore.resolveTimingEnginePaths({
    appRoot: path.join(__dirname, ".."),
    packaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    userDataPath: app.getPath("userData"),
  })
  timingHandler = timingCore.createTimingHandler({
    ...timingPaths,
    getRoots: () => {
      const s = readSettings()
      return { songs: dirExists(s.songsDir) ? s.songsDir : null, skin: dirExists(s.skinDir) ? s.skinDir : null, external: dirExists(externalBeatmapDir) ? externalBeatmapDir : null }
    },
  })
  buildMenu()
  syncSongsWatcher() // v733: 启动即监听 Songs 目录 (配置由 settings.json 恢复)
  await createWindow()
}
main().catch(e => { console.error(e); app.quit() })
