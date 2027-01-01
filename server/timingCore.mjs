// v672: Timing Lab backend bridge — shared by Vite dev middleware and Electron's
// embedded HTTP server. The renderer talks NDJSON over /api/timing/analyze; the
// actual DSP/Beat This!/integer-BPM DP live in the vendored python_timing/osu_timing.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

// v727: Timing Lab 解释器发现 — 用户机器上 `python` 常命中 WindowsApps 的占位命令 (exit 9009),
// 即使已安装 Python 或 py 启动器. 依次尝试显式配置、py -3、where 列出的 python、常见安装目录,
// 排除占位命令; 多个可用解释器时优先具备 numpy/scipy/librosa/torch/torchaudio/beat_this 的一个.
const TIMING_PY_IMPORTS = 'numpy, scipy, librosa, torch, torchaudio, beat_this'

function probePython(interp, code, timeoutMs) {
  try {
    const r = spawnSync(interp.command, [...interp.args, '-c', code], {
      encoding: 'utf8', timeout: timeoutMs, windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    })
    if (r.error || r.status !== 0) return ''
    return String(r.stdout ?? '').trim()
  } catch { return '' }
}

/** v727: 候选 Python 3 解释器 (未探测), 供 discoverTimingPython 与健康检查使用. */
export function pythonInterpreterCandidates(explicit) {
  const out = []
  const add = (command, args = []) => {
    const cmd = command && String(command).trim()
    if (!cmd) return
    if (out.some(c => c.command === cmd && c.args.join('\u0000') === args.join('\u0000'))) return
    out.push({ command: cmd, args: args.map(String) })
  }
  if (explicit) {
    const s = String(explicit).trim()
    const parts = s.split(/\s+/)
    if (parts.length > 1 && !fs.existsSync(s)) add(parts[0], parts.slice(1)) // 支持 "py -3" 形式
    else add(s)
  }
  if (process.platform === 'win32') {
    add('py.exe', ['-3'])
    add('py', ['-3'])
    // PATH 里可能有多个 python.exe (WindowsApps 占位命令常排在最前); where 列出全部后逐个探测.
    for (const exe of ['python.exe', 'python3.exe']) {
      try {
        const r = spawnSync('where.exe', [exe], { encoding: 'utf8', timeout: 4000, windowsHide: true })
        if (r.status === 0) for (const line of String(r.stdout ?? '').split(/\r?\n/)) add(line.trim())
      } catch { /* where 不可用 */ }
    }
    // 常见官方安装目录 (按版本号从新到旧).
    const roots = [
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Python') : '',
      process.env.ProgramFiles || '',
      process.env['ProgramFiles(x86)'] || '',
      'C:\\',
    ].filter(Boolean)
    for (const root of roots) {
      try {
        const dirs = fs.readdirSync(root).filter(name => /^Python3\d+$/i.test(name))
          .sort((a, b) => Number(b.replace(/\D/g, '')) - Number(a.replace(/\D/g, '')))
        for (const name of dirs) {
          const exe = path.join(root, name, 'python.exe')
          if (fs.existsSync(exe)) add(exe)
        }
      } catch { /* 目录不存在或无权限 */ }
    }
  } else {
    add('python3')
    add('python')
  }
  return out
}

/**
 * v727: 找出真正可用的 Python 3 解释器 (跳过 WindowsApps 的 9009 占位命令);
 * 优先具备 Timing Lab 所需依赖的解释器, 找不到返回 interpreter:null.
 */
export function discoverTimingPython(explicit) {
  const candidates = pythonInterpreterCandidates(explicit)
  const label = c => (c.args.length ? `${c.command} ${c.args.join(' ')}` : c.command)
  const working = []
  for (const c of candidates) {
    if (probePython(c, 'import sys; print(sys.version_info[0])', 5000) === '3') working.push(c)
  }
  if (!working.length) {
    return { interpreter: null, label: '', candidates: candidates.map(label), missingDeps: false }
  }
  for (const c of working) {
    if (probePython(c, `import ${TIMING_PY_IMPORTS}; print("ok")`, 20000) === 'ok') {
      return { interpreter: c, label: label(c), candidates: candidates.map(label), missingDeps: false }
    }
  }
  return { interpreter: working[0], label: label(working[0]), candidates: candidates.map(label), missingDeps: true }
}

const DEFAULTS = {
  mode: 'refine', split: true, tuneBpm: false,
  splitPenalty: 30000, splitP90: 45, bpmSearch: 3,
  lambda: 12800, minBpm: 40, maxBpm: 300,
  minSegmentBeats: 4, maxSegmentBeats: 96,
  device: 'auto', peakHeight: 0.25, peakDistance: 0.24, peakProminence: 0.08, sparseRatio: 0.56,
}

const clampNum = (v, lo, hi, fallback) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback
}

/** Whitelist renderer options; never pass arbitrary process flags into Python. */
export function normalizeTimingOptions(input = {}) {
  return {
    mode: input.mode === 'auto' ? 'auto' : input.mode === 'constant' ? 'constant' : 'refine',
    split: input.split !== false,
    tuneBpm: input.tuneBpm === true,
    splitPenalty: clampNum(input.splitPenalty, 1000, 500000, DEFAULTS.splitPenalty),
    splitP90: clampNum(input.splitP90, 15, 150, DEFAULTS.splitP90),
    bpmSearch: Math.round(clampNum(input.bpmSearch, 0, 8, DEFAULTS.bpmSearch)),
    lambda: clampNum(input.lambda, 500, 500000, DEFAULTS.lambda),
    minBpm: Math.round(clampNum(input.minBpm, 40, 300, DEFAULTS.minBpm)),
    maxBpm: Math.round(clampNum(input.maxBpm, 40, 400, DEFAULTS.maxBpm)),
    minSegmentBeats: Math.round(clampNum(input.minSegmentBeats, 2, 32, DEFAULTS.minSegmentBeats)),
    maxSegmentBeats: Math.round(clampNum(input.maxSegmentBeats, 8, 256, DEFAULTS.maxSegmentBeats)),
    peakHeight: clampNum(input.peakHeight, 0.05, 0.95, DEFAULTS.peakHeight),
    peakDistance: clampNum(input.peakDistance, 0.1, 1.0, DEFAULTS.peakDistance),
    peakProminence: clampNum(input.peakProminence, 0.01, 0.9, DEFAULTS.peakProminence),
    sparseRatio: clampNum(input.sparseRatio, 0.45, 0.8, DEFAULTS.sparseRatio),
  }
}

/** v734: 书签区间 — 只分析 [startMs, endMs) 这段音频; 无效区间返回 null. */
export function normalizeTimingRange(input) {
  if (!input || typeof input !== 'object') return null
  const s = Number(input.startMs), e = Number(input.endMs)
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null
  const startMs = Math.max(0, Math.round(s)), endMs = Math.round(e)
  if (endMs - startMs < 500) return null
  return { startMs, endMs }
}

/** Resolve the selected map's audio without accepting arbitrary renderer paths. */
export async function resolveAudioPath(source, getRoots) {
  if (!source || typeof source !== 'object') return null
  const filename = String(source.filename || '')
  if (!filename || path.basename(filename) !== filename && !filename.includes('/')) return null
  const roots = await getRoots()
  let base = null
  if (source.root && roots?.[source.root]) base = roots[source.root]
  if (source.root === 'external' && source.folderAbs && fs.existsSync(source.folderAbs)) base = source.folderAbs
  if (base && typeof source.folderRel === 'string') base = path.join(base, source.folderRel)
  if (!base || !roots?.[source.root] && !fs.existsSync(base)) return null
  const rootForCheck = source.root === 'external' && source.folderAbs ? source.folderAbs : roots?.[source.root]
  if (rootForCheck) {
    const absRoot = path.resolve(rootForCheck)
    const absAudio = path.resolve(base, filename)
    if (absAudio !== absRoot && !absAudio.startsWith(absRoot + path.sep)) return null
  }
  const audio = path.resolve(base, filename)
  try { return fs.statSync(audio).isFile() ? audio : null } catch { return null }
}

function jsonResult(res, status, value) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(value))
}

/**
 * v676: Resolve runtime assets for dev vs packaged Electron.
 * Inside a packaged app `__dirname/..` is `resources/app.asar` — a real file, not a directory,
 * so it cannot be used as Python cwd or as a writable cache. Python/model live in real
 * extraResources; only the cache moves to the writable per-user data directory.
 */
export function resolveTimingEnginePaths({ appRoot, packaged = false, resourcesPath = null, userDataPath = null }) {
  if (packaged && !resourcesPath) throw new Error('resourcesPath is required for packaged Timing Lab')
  if (packaged && !userDataPath) throw new Error('userDataPath is required for packaged Timing Lab')
  const root = path.resolve(packaged ? resourcesPath : appRoot)
  const cacheBase = path.resolve(packaged ? userDataPath : appRoot)
  return {
    appRoot: root,
    serviceRoot: path.join(root, 'python_timing'),
    model: path.join(root, 'models', 'final0.ckpt'),
    cacheRoot: path.join(cacheBase, 'timing_cache'),
  }
}

/**
 * @param {{appRoot:string, getRoots:()=>Promise<object>|object, python?:string, model?:string, cacheRoot?:string, serviceRoot?:string}} cfg
 */
export function createTimingHandler(cfg) {
  const appRoot = path.resolve(cfg.appRoot)
  const serviceRoot = path.resolve(cfg.serviceRoot ?? path.join(appRoot, 'python_timing'))
  const modelDefault = path.resolve(cfg.model ?? process.env.OSU_TIMING_MODEL ?? path.join(appRoot, 'models', 'final0.ckpt'))
  const cacheRootDefault = path.resolve(cfg.cacheRoot ?? path.join(appRoot, 'timing_cache'))
  const explicitPython = cfg.python ?? process.env.OSU_TIMING_PYTHON ?? null
  let pythonInfo = null
  const getPython = () => {
    if (!pythonInfo) pythonInfo = discoverTimingPython(explicitPython)
    return pythonInfo
  }

  async function health() {
    const py = getPython()
    return {
      ok: fs.existsSync(path.join(serviceRoot, 'osu_timing', 'worker.py')) && fs.existsSync(modelDefault),
      engine: 'Beat This! final0 + integer-BPM DP',
      model: modelDefault, modelPresent: fs.existsSync(modelDefault), python: py.label || 'python',
      pythonFound: !!py.interpreter, pythonMissingDeps: py.missingDeps, pythonCandidates: py.candidates,
      pythonPackage: serviceRoot, cacheRoot: cacheRootDefault,
    }
  }

  async function analyze(req, res, body, url) {
    let payload
    let uploadedWav = null
    try {
      const ctype = String(req.headers?.['content-type'] || '')
      if (ctype.includes('application/octet-stream')) {
        const meta = JSON.parse(decodeURIComponent(url.searchParams.get('meta') || '{}'))
        payload = meta
        if (!body?.length) throw new Error('没有收到音频数据')
        const uploads = path.join(cacheRootDefault, 'uploads')
        fs.mkdirSync(uploads, { recursive: true })
        const h = createHash('sha1').update(body).digest('hex').slice(0, 20)
        uploadedWav = path.join(uploads, `${h}.wav`)
        if (!fs.existsSync(uploadedWav)) fs.writeFileSync(uploadedWav, body)
      } else {
        payload = JSON.parse(body?.toString('utf8') || '{}')
      }
    } catch (e) {
      jsonResult(res, 400, { error: `无效的分析请求: ${e.message}` }); return
    }

    let audioPath = uploadedWav
    if (!audioPath) {
      try { audioPath = await resolveAudioPath(payload.source, cfg.getRoots) } catch { /* below */ }
    }
    if (!audioPath) {
      // Non-server browser file handles: renderer may supply mono WAV in the JSON as base64.
      if (typeof payload.audioWavBase64 === 'string' && payload.audioWavBase64.length > 44) {
        try {
          const bytes = Buffer.from(payload.audioWavBase64, 'base64')
          const uploads = path.join(cacheRootDefault, 'uploads')
          fs.mkdirSync(uploads, { recursive: true })
          const h = createHash('sha1').update(bytes).digest('hex').slice(0, 20)
          audioPath = path.join(uploads, `${h}.wav`)
          if (!fs.existsSync(audioPath)) fs.writeFileSync(uploadPathSafe(uploads, `${h}.wav`), bytes)
        } catch { audioPath = null }
      }
    }
    if (!audioPath) {
      jsonResult(res, 422, { error: '当前谱面的音频没有可直读的本地路径。请通过“曲库/服务器目录”模式打开谱面（Electron 或 local-dirs.json），浏览器拖入的谱面请重新从曲库打开。' }); return
    }

    const options = normalizeTimingOptions(payload.options || {})
    const range = payload.range ? normalizeTimingRange(payload.range) : null
    if (payload.range && !range) { jsonResult(res, 422, { error: '无效的分析区间（至少需要 0.5 秒，结束时间必须晚于开始时间）' }); return }
    let seed = Array.isArray(payload.seedRedlines) ? payload.seedRedlines : []
    if (options.mode === 'refine' && seed.length === 0) options.mode = 'auto'
    if (options.mode === 'auto' || options.mode === 'constant') seed = []
    // Bound renderer input and enforce valid positive integers.
    seed = seed.slice(0, 512).map(x => ({ time: Math.round(Number(x.time ?? x.offset_ms)), bpm: Math.round(Number(x.bpm)) }))
      .filter(x => Number.isFinite(x.time) && Number.isFinite(x.bpm) && x.bpm > 0 && x.bpm < 2000)
    if (options.maxBpm < options.minBpm) { const t = options.minBpm; options.minBpm = options.maxBpm; options.maxBpm = t }

    let stat
    try { stat = fs.statSync(audioPath) } catch { jsonResult(res, 422, { error: `找不到音频文件: ${audioPath}` }); return }
    // v734: 缓存目录必须区分书签区间, 否则不同区间的特征/激活会互相误用
    const rangeKey = range ? `|${range.startMs}-${range.endMs}` : ''
    const audioKey = createHash('sha1').update(`${path.resolve(audioPath)}|${stat.size}|${stat.mtimeMs}${rangeKey}`).digest('hex').slice(0, 16)
    const cacheDir = path.join(cacheRootDefault, audioKey)
    fs.mkdirSync(cacheDir, { recursive: true })
    const job = {
      audio: audioPath, model: modelDefault, cache_dir: cacheDir, mode: options.mode, seed_redlines: seed, range,
      options: {
        split: options.split, tuneBpm: options.tuneBpm, splitPenalty: options.splitPenalty, splitP90: options.splitP90,
        bpmSearch: options.bpmSearch, lambda: options.lambda, minBpm: options.minBpm, maxBpm: options.maxBpm,
        minSegmentBeats: options.minSegmentBeats, maxSegmentBeats: options.maxSegmentBeats,
        peak_height: options.peakHeight, peak_distance: options.peakDistance, peak_prominence: options.peakProminence,
        sparse_ratio: options.sparseRatio,
      },
    }

    res.statusCode = 200
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('X-Accel-Buffering', 'no')
    if (typeof res.flushHeaders === 'function') res.flushHeaders()
    const started = Date.now()
    let child
    let ended = false
    let gotResult = false
    let stderr = ''
    const send = obj => { if (!res.writableEnded) res.write(JSON.stringify(obj) + '\n') }
    const finish = obj => {
      if (ended) return
      ended = true
      if (obj) send(obj)
      if (!res.writableEnded) res.end()
    }
    const py = getPython()
    if (!py.interpreter) {
      finish({
        type: 'error',
        message: '找不到可用的 Python 3 分析引擎。Timing Lab 需要本机安装 Python 3 以及依赖 numpy、scipy、librosa、torch、torchaudio、beat_this；'
          + '安装后重新打开 Timing Lab，或设置环境变量 OSU_TIMING_PYTHON 指向 python.exe。',
      })
      return
    }
    try {
      child = spawn(py.interpreter.command, [...py.interpreter.args, '-u', '-m', 'osu_timing.worker'], {
        cwd: appRoot,
        env: { ...process.env, PYTHONPATH: [serviceRoot, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter), PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', OSU_TIMING_MODEL: modelDefault },
        stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
      })
    } catch (e) {
      finish({ type: 'error', message: `无法启动 Python 分析引擎: ${e.message}` }); return
    }
    send({ type: 'stage', stage: 'spawn', progress: 1, title: '启动 Timing Lab 引擎', detail: `Beat This! final0 · ${options.mode === 'auto' ? '自动整数 BPM' : options.mode === 'constant' ? '只测恒速 BPM' : '细化现有红线'}${range ? ' · 仅书签区间' : ''}` })
    child.on('error', e => finish({ type: 'error', message: `无法启动 Python 分析引擎 (${py.label}): ${e.message}` }))
    child.stderr.on('data', c => { stderr = (stderr + c.toString()).slice(-8000) })
    const rl = readline.createInterface({ input: child.stdout })
    rl.on('line', line => {
      const s = line.trim()
      if (!s) return
      try {
        const ev = JSON.parse(s)
        if (ev.type === 'result') { gotResult = true; ev.elapsedMs = Date.now() - started; ev.engine = { model: 'Beat This! final0', options } }
        send(ev)
      } catch { /* ignore stray library output on stdout; keep stderr for diagnostics */ }
    })
    child.on('close', code => {
      if (!gotResult) {
        const tail = stderr.trim().split(/\r?\n/).slice(-6).join(' | ')
        const depsHint = (py.missingDeps || /ModuleNotFoundError|No module named/i.test(stderr))
          ? ' — Timing Lab 缺少 Python 依赖，请用该解释器安装: ' + py.label + ' -m pip install numpy scipy librosa torch torchaudio beat-this'
          : ''
        finish({ type: 'error', message: `分析引擎异常退出 (code ${code})${tail ? ': ' + tail : ''}${depsHint}`, stderr: stderr.slice(-4000) })
      } else finish()
    })
    res.on('close', () => { if (!res.writableEnded && child && !ended) { try { child.kill() } catch { /* already gone */ } } })
    child.stdin.on('error', () => { /* error is surfaced by close/error handler */ })
    child.stdin.end(JSON.stringify(job))
  }

  return async function handleTimingRequest(req, res, body, url) {
    try {
      const u = url ?? new URL(req.url ?? '/', 'http://localhost')
      if (req.method === 'GET' && u.pathname === '/api/timing/health') { jsonResult(res, 200, await health()); return true }
      if (req.method === 'POST' && u.pathname === '/api/timing/analyze') { await analyze(req, res, body, u); return true }
      jsonResult(res, 404, { error: 'timing endpoint not found' }); return true
    } catch (e) {
      if (!res.writableEnded) jsonResult(res, 500, { error: e?.message ?? String(e) })
      return true
    }
  }
}

function uploadPathSafe(dir, name) { return path.join(dir, path.basename(name)) }
