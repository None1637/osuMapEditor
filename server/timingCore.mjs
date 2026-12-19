// v672: Timing Lab backend bridge — shared by Vite dev middleware and Electron's
// embedded HTTP server. The renderer talks NDJSON over /api/timing/analyze; the
// actual DSP/Beat This!/integer-BPM DP live in the vendored python_timing/osu_timing.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

const DEFAULTS = {
  mode: 'refine', split: true, tuneBpm: false,
  splitPenalty: 30000, splitP90: 45, bpmSearch: 3,
  lambda: 12800, minBpm: 80, maxBpm: 220,
  minSegmentBeats: 4, maxSegmentBeats: 96,
  device: 'auto', peakHeight: 0.25, peakDistance: 0.24, peakProminence: 0.08, sparseRatio: 0.575,
}

const clampNum = (v, lo, hi, fallback) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback
}

/** Whitelist renderer options; never pass arbitrary process flags into Python. */
export function normalizeTimingOptions(input = {}) {
  return {
    mode: input.mode === 'auto' ? 'auto' : 'refine',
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
  const python = cfg.python ?? process.env.OSU_TIMING_PYTHON ?? 'python'

  async function health() {
    return {
      ok: fs.existsSync(path.join(serviceRoot, 'osu_timing', 'worker.py')) && fs.existsSync(modelDefault),
      engine: 'Beat This! final0 + integer-BPM DP',
      model: modelDefault, modelPresent: fs.existsSync(modelDefault), python,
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
    let seed = Array.isArray(payload.seedRedlines) ? payload.seedRedlines : []
    if (options.mode === 'refine' && seed.length === 0) options.mode = 'auto'
    if (options.mode === 'auto') seed = []
    // Bound renderer input and enforce valid positive integers.
    seed = seed.slice(0, 512).map(x => ({ time: Math.round(Number(x.time ?? x.offset_ms)), bpm: Math.round(Number(x.bpm)) }))
      .filter(x => Number.isFinite(x.time) && Number.isFinite(x.bpm) && x.bpm > 0 && x.bpm < 2000)
    if (options.maxBpm < options.minBpm) { const t = options.minBpm; options.minBpm = options.maxBpm; options.maxBpm = t }

    let stat
    try { stat = fs.statSync(audioPath) } catch { jsonResult(res, 422, { error: `找不到音频文件: ${audioPath}` }); return }
    const audioKey = createHash('sha1').update(`${path.resolve(audioPath)}|${stat.size}|${stat.mtimeMs}`).digest('hex').slice(0, 16)
    const cacheDir = path.join(cacheRootDefault, audioKey)
    fs.mkdirSync(cacheDir, { recursive: true })
    const job = {
      audio: audioPath, model: modelDefault, cache_dir: cacheDir, mode: options.mode, seed_redlines: seed,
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
    try {
      child = spawn(python, ['-u', '-m', 'osu_timing.worker'], {
        cwd: appRoot,
        env: { ...process.env, PYTHONPATH: [serviceRoot, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter), PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', OSU_TIMING_MODEL: modelDefault },
        stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
      })
    } catch (e) {
      finish({ type: 'error', message: `无法启动 Python 分析引擎: ${e.message}` }); return
    }
    send({ type: 'stage', stage: 'spawn', progress: 1, title: '启动 Timing Lab 引擎', detail: `Beat This! final0 · ${options.mode === 'auto' ? '自动整数 BPM' : '细化现有红线'}` })
    child.on('error', e => finish({ type: 'error', message: `无法启动 Python 分析引擎 (${python}): ${e.message}` }))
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
        finish({ type: 'error', message: `分析引擎异常退出 (code ${code})${tail ? ': ' + tail : ''}`, stderr: stderr.slice(-4000) })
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
