// v672: Timing Lab 前端 API — 只通过 /api/timing/analyze 的 NDJSON 进度流与 Python 引擎通信。
// Electron 内嵌服务器与 Vite dev middleware 共用同一后端，不把 Python 细节泄漏进 React。

export interface TimingRedLine {
  offset_ms: number
  bpm: number
  beat_length_ms?: number
  source?: string
  rms_ms?: number | null
  p90_ms?: number | null
  beats?: number | null
  confidence?: number | null
  warning?: string | null
}

export interface TimingAnalysisInfo {
  model: string
  duration: number
  raw_peaks: number
  unit_beats: number
  synthetic_beats: number
  sample_rate?: number
  hop_length?: number
}

export interface TimingAnalyzeResult {
  format: string
  analysis: TimingAnalysisInfo
  settings: Record<string, unknown>
  redlines: TimingRedLine[]
  range?: { startMs: number; endMs: number } | null
  elapsedMs?: number
}

export interface TimingProgress {
  type?: 'stage'
  stage: string
  progress: number
  title?: string
  detail?: string
}

export interface TimingAnalysisOptions {
  mode: 'refine' | 'auto' | 'constant'
  split: boolean
  tuneBpm: boolean
  splitPenalty: number
  splitP90: number
  bpmSearch: number
  lambda: number
  minBpm: number
  maxBpm: number
  minSegmentBeats: number
  maxSegmentBeats: number
}

export interface TimingAudioSource {
  root?: 'songs' | 'external' | 'skin' | string
  folderRel?: string
  folderAbs?: string | null
  filename: string
}

export interface TimingAnalyzeRequest {
  source?: TimingAudioSource
  /** 非服务器文件句柄的兜底：由 UI 从已解码 AudioBuffer 生成的单声道 WAV（base64）。 */
  audioWavBase64?: string
  seedRedlines?: { time: number; bpm: number }[]
  options: TimingAnalysisOptions
  /** v734: 只分析选区 (书签区间), 不传/ null = 全曲; 后端在切片音频上运行模型与拟合 */
  range?: { startMs: number; endMs: number } | null
}

export const TIMING_DEFAULTS: TimingAnalysisOptions = {
  mode: 'refine', split: true, tuneBpm: false,
  splitPenalty: 30000, splitP90: 45, bpmSearch: 3,
  lambda: 12800, minBpm: 40, maxBpm: 300, minSegmentBeats: 4, maxSegmentBeats: 96,
}

/** Server-directory handles carry root + relative folder; native handles need the WAV fallback. */
export function makeTimingSource(dir: {
  serverRoot?: string; serverRel?: string; serverAbs?: string; name?: string
} | null | undefined, audioFilename: string): TimingAudioSource | undefined {
  if (!dir || !audioFilename) return undefined
  if (dir.serverRoot) {
    return {
      root: dir.serverRoot, folderRel: dir.serverRel ?? '', filename: audioFilename,
      ...(dir.serverAbs ? { folderAbs: dir.serverAbs } : {}),
    }
  }
  if (dir.serverAbs) return { root: 'external', folderRel: '', folderAbs: dir.serverAbs, filename: audioFilename }
  return undefined
}

/** Parse an NDJSON byte stream and dispatch progress/final events as they arrive. */
export async function consumeTimingStream(
  stream: ReadableStream<Uint8Array>,
  onProgress: (p: TimingProgress) => void,
): Promise<TimingAnalyzeResult> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let result: TimingAnalyzeResult | null = null
  const consumeLine = (line: string) => {
    const s = line.trim()
    if (!s) return
    let ev: { type?: string; stage?: string; progress?: number; title?: string; detail?: string; result?: TimingAnalyzeResult; message?: string }
    try { ev = JSON.parse(s) } catch { return }
    if (ev.type === 'result' && ev.result) result = ev.result
    else if (ev.type === 'error') throw new Error(ev.message || 'Timing analysis failed')
    else onProgress({ stage: ev.stage || '', progress: ev.progress || 0, title: ev.title, detail: ev.detail })
  }
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      let nl = buf.indexOf('\n')
      while (nl >= 0) { consumeLine(buf.slice(0, nl)); buf = buf.slice(nl + 1); nl = buf.indexOf('\n') }
    }
    buf += decoder.decode()
    if (buf.trim()) consumeLine(buf)
  } finally { reader.releaseLock() }
  if (!result) throw new Error('Timing engine ended without returning a result')
  return result
}

export async function runTimingAnalysis(
  req: TimingAnalyzeRequest,
  onProgress: (p: TimingProgress) => void,
  signal?: AbortSignal,
): Promise<TimingAnalyzeResult> {
  const res = await fetch('/api/timing/analyze', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal,
  })
  if (!res.ok) {
    let msg = `Timing API error (${res.status})`
    try { const body = await res.json(); if (body?.error) msg = body.error } catch { /* keep status */ }
    throw new Error(msg)
  }
  if (!res.body) throw new Error('Timing API returned no stream')
  return consumeTimingStream(res.body, onProgress)
}

/** Fallback for browser-native (non-server) handles: mono 22.05 kHz 16-bit WAV -> base64. */
export function encodeTimingWavBase64(ctx: Pick<AudioBuffer, 'sampleRate'|'numberOfChannels'|'length'|'getChannelData'>, targetSr = 22050): string {
  const ch0 = ctx.getChannelData(0)
  const ch1 = ctx.numberOfChannels > 1 ? ctx.getChannelData(1) : ch0
  const ratio = ctx.sampleRate / targetSr
  const outN = Math.max(1, Math.floor(ctx.length / ratio))
  const bytes = new Uint8Array(44 + outN * 2)
  const dv = new DataView(bytes.buffer)
  const ascii = (off: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)) }
  ascii(0, 'RIFF'); dv.setUint32(4, 36 + outN * 2, true); ascii(8, 'WAVE'); ascii(12, 'fmt ')
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true)
  dv.setUint32(24, targetSr, true); dv.setUint32(28, targetSr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true)
  ascii(36, 'data'); dv.setUint32(40, outN * 2, true)
  for (let i = 0; i < outN; i++) {
    const x = i * ratio, j = Math.floor(x), f = x - j, k = Math.min(ctx.length - 1, j + 1)
    const v = (((ch0[j] + ch1[j]) * 0.5) * (1 - f) + ((ch0[k] + ch1[k]) * 0.5) * f)
    dv.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(v * 32767))), true)
  }
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) binary += String.fromCharCode(...bytes.subarray(i, i + step))
  return btoa(binary)
}
