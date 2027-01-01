// v672: Timing Lab — 替代旧浏览器 DSP 测速。后端为 vendored Python 引擎 (HPSS onset + Beat This! final0 +
// 整数 BPM 动态规划)，本组件负责 NDJSON 进度、波形/速度阶梯图、候选红线复核、排除与安全应用。
// 专业音频工具布局：传输控制 + 分析参数条 + 主波形/节拍图 + 候选列表/红线检查器 + 汇总应用栏。
// v673: 全部界面文案（标题、选项、进度、检查器、警告、按钮、错误）接入 useT()，中/繁/英即时切换。
// v674: 配色回归原编辑器 — 中性炭黑/紫灰面板 (#1b1b24/#20202b/#16161d/#101016)、白色透明度层级、
//   原对话框主色 #e6437d/#f0558e 用于运行/应用/选中；波形/BPM 数据保留编辑器青色，警告/错误保留语义色。
// v675: 面向 mapper 的文案 — 去掉 RMS/P90/DP/seed/残差/相位/置信度等实现术语；界面显示
//   平均偏差 / 较大偏差 / 整体偏差 / 建议补一条红线，并保留悬停释义；后端/字段名仍保持原技术标识。
// v679: 顶部 BPM 范围由只读数字改为可编辑的最低/最高整数输入，带合法性校验并传入分析后端。
import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AudioLines, AudioWaveform, CheckCircle2, CircleAlert, Eye, EyeOff, Gauge, Maximize2, Pause, Play, RefreshCw, Settings2, SlidersHorizontal, Target, TriangleAlert, ZoomIn, ZoomOut } from 'lucide-react'
import { DraggableDialog } from './DraggableDialog'
import { store, useEditor, usePlaybackFrame } from '@/osu/store'
import { formatMsTime } from '@/osu/timingEdit'
import { useT } from '@/i18n'
import {
  TIMING_DEFAULTS, encodeTimingWavBase64, makeTimingSource, runTimingAnalysis,
  type TimingAnalysisOptions, type TimingAnalyzeRequest, type TimingAnalyzeResult, type TimingProgress, type TimingRedLine,
} from '@/osu/timingClient'
import {
  GRADE_COLOR, applyPreview, gradeTimingLine, nextTimingSensitivity, summarizeTiming, toApplyPoints,
  type TimingGrade,
} from '@/osu/timingLab'
import { TimingOverview } from './TimingOverview'

type Phase = 'idle' | 'running' | 'done' | 'error'
type Density = 'conservative' | 'balanced' | 'sensitive'
type ListFilter = 'all' | 'review' | 'stable'

// v734: 分析任务缓存 — 对话框关闭后任务继续运行, 重新打开同一谱面/区间/参数直接恢复进度或结果
interface LabJob {
  key: string
  promise: Promise<TimingAnalyzeResult>
  progress: TimingProgress
  startedAt: number
  elapsedMs?: number
  result?: TimingAnalyzeResult
  error?: string
  listeners: Set<(p: TimingProgress) => void>
}
const labJobs = new Map<string, LabJob>()
function labJobKey(request: TimingAnalyzeRequest): string {
  const { audioWavBase64: _audio, ...rest } = request
  return JSON.stringify(rest)
}
function trimLabJobs() {
  if (labJobs.size <= 12) return
  for (const [key, job] of labJobs) {
    if (job.result || job.error) { labJobs.delete(key); if (labJobs.size <= 12) break }
  }
}
// v734: 本次应用会话记住上次的分析模式/补线倾向/范围, 重新打开对话框时使用同一请求键, 可复用任务缓存
let lastLabChoice: { options: TimingAnalysisOptions; density: Density } | null = null

const STAGES = [
  { id: 'features', icon: AudioWaveform },
  { id: 'beats', icon: Activity },
  { id: 'segment', icon: SlidersHorizontal },
  { id: 'verify', icon: Target },
] as const

const short = (ms: number) => formatMsTime(ms).slice(2)

function Metric({ label, value, unit, tone = 'text-white/90', hint }: { label: string; value: string; unit?: string; tone?: string; hint?: string }) {
  return <div className="rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5" title={hint}>
    <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/40">{label}</div>
    <div className={`mt-0.5 font-mono text-[15px] font-bold leading-5 tabular-nums ${tone}`}>{value}<span className="ml-1 text-[10px] font-normal text-white/40">{unit}</span></div>
  </div>
}

export function BpmDetectDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  useEditor()
  usePlaybackFrame()
  const buf = store.getAudioBuffer()
  const seedRed = (store.beatmap?.timingPoints || []).filter(tp => tp.uninherited).map(tp => ({ time: tp.time, bpm: 60000 / tp.beatLength }))
  const range = store.bpmDetectRange
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState(1)
  const [stage, setStage] = useState<TimingProgress>({ stage: 'spawn', progress: 1, title: 'Starting Timing Lab', detail: 'Preparing analysis engine' })
  const [elapsedMs, setElapsedMs] = useState(0)
  const [result, setResult] = useState<TimingAnalyzeResult | null>(null)
  const [error, setError] = useState('')
  const [options, setOptions] = useState<TimingAnalysisOptions>(() => {
    const base: TimingAnalysisOptions = lastLabChoice
      ? { ...lastLabChoice.options }
      : { ...TIMING_DEFAULTS, mode: seedRed.length ? 'refine' : 'auto' }
    if (base.mode === 'refine' && !seedRed.length) base.mode = 'auto'
    return base
  })
  const [density, setDensity] = useState<Density>(() => lastLabChoice?.density ?? 'balanced')
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [selected, setSelected] = useState<number | null>(null)
  const [filter, setFilter] = useState<ListFilter>('all')
  const [zoom, setZoom] = useState(1)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [runNonce, setRunNonce] = useState(0)
  const [bpmDraft, setBpmDraft] = useState(() => {
    const o = lastLabChoice?.options ?? TIMING_DEFAULTS
    return { min: String(o.minBpm), max: String(o.maxBpm) }
  })
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => { lastLabChoice = { options, density } }, [options, density])
  const rows = useMemo<TimingRedLine[]>(() => result?.redlines ?? [], [result])
  const totalMs = Math.max((result?.analysis.duration || buf?.duration || 0) * 1000, rows.at(-1)?.offset_ms ?? 0, 1000)
  // v734: 书签区间分析时, 图表默认视野也只显示该区间 (结果红线偏移仍是全曲绝对时间)
  const scopeStart = range ? Math.max(0, range.startMs) : 0
  const scopeEnd = range ? Math.max(range.endMs, scopeStart + 1000) : Math.max(1000, totalMs)

  const effective = useMemo<TimingAnalysisOptions>(() => {
    const tune = nextTimingSensitivity(density)
    return {
      ...options, ...(options.mode === 'refine' ? tune : {}),
      lambda: options.mode === 'auto' ? (density === 'conservative' ? 30000 : density === 'sensitive' ? 6000 : 12800) : options.lambda,
    }
  }, [options, density])
  const minBpmDraft = Number(bpmDraft.min), maxBpmDraft = Number(bpmDraft.max)
  const minDraftOk = bpmDraft.min !== '' && Number.isInteger(minBpmDraft) && minBpmDraft >= 40 && minBpmDraft <= 300
  const maxDraftOk = bpmDraft.max !== '' && Number.isInteger(maxBpmDraft) && maxBpmDraft >= 40 && maxBpmDraft <= 400
  const boundsValid = minDraftOk && maxDraftOk && minBpmDraft <= maxBpmDraft
  const changeBpmBound = (which: 'min' | 'max', raw: string) => {
    const digits = raw.replace(/[^\d]/g, '').slice(0, 3)
    const draft = { ...bpmDraft, [which]: digits }
    setBpmDraft(draft)
    const lo = Number(draft.min), hi = Number(draft.max)
    if (draft.min !== '' && draft.max !== '' && Number.isInteger(lo) && Number.isInteger(hi) && lo >= 40 && lo <= 300 && hi >= 40 && hi <= 400 && lo <= hi) {
      setOptions(o => ({ ...o, minBpm: lo, maxBpm: hi }))
      setConfirmReplace(false)
    }
  }
  const finishBpmEdit = () => {
    // Invalid/empty drafts never reach options; restore the last valid pair on blur.
    if (boundsValid) setBpmDraft({ min: String(minBpmDraft), max: String(maxBpmDraft) })
    else setBpmDraft({ min: String(options.minBpm), max: String(options.maxBpm) })
  }
  const gradeLabel: Record<TimingGrade, string> = {
    good: t('timing.lab_grade_stable', 'Stable'), watch: t('timing.lab_grade_watch', 'Watch'),
    review: t('timing.lab_grade_review', 'Review'), excluded: t('timing.lab_grade_excluded', 'Excluded'),
  }

  useEffect(() => {
    // v734: 打开窗口不自动扫描 — 用户先选模式, 点击 Analyze (runNonce 1) 才开始
    if (runNonce === 0) return
    // v734: 分析任务放模块级缓存 — 关闭对话框不取消, 重新打开同一请求直接恢复进度或结果
    let disposed = false
    let ticker = 0
    let job: LabJob | null = null
    let onProgress: ((p: TimingProgress) => void) | null = null
    const timer = window.setTimeout(() => {
      if (store.bpmDetectNoBookmark) { setError('__no_bookmark__'); setPhase('error'); return }
      if (!store.getAudioBuffer()) { setError('__no_audio__'); setPhase('error'); return }
      const seed = store.beatmap ? store.beatmap.timingPoints.filter(tp => tp.uninherited).map(tp => ({ time: tp.time, bpm: 60000 / tp.beatLength })) : []
      const source = makeTimingSource(store.mapSource?.dir as { serverRoot?: string; serverRel?: string; serverAbs?: string } | undefined, store.beatmap?.general.audioFilename ?? '')
      const request: TimingAnalyzeRequest = {
        options: { ...effective }, source, seedRedlines: effective.mode === 'refine' ? seed : [], range: range ?? null,
      }
      if (!source) {
        try { const decoded = store.getAudioBuffer(); if (decoded) request.audioWavBase64 = encodeTimingWavBase64(decoded) } catch { /* backend reports the actionable error */ }
      }
      const key = labJobKey(request)
      // 首次点击 (runNonce 1) 可复用同一请求的已完成/进行中任务; 再次点击强制重新运行
      const existing = runNonce > 1 ? undefined : labJobs.get(key)
      if (!existing) {
        const listeners = new Set<(p: TimingProgress) => void>()
        const startedAt = Date.now()
        const fresh: LabJob = {
          key, startedAt, listeners,
          progress: { stage: 'spawn', progress: 2, title: 'Starting Timing Lab', detail: 'Preparing analysis engine' },
          promise: Promise.resolve(null as never),
        }
        fresh.promise = runTimingAnalysis(request, p => {
          fresh.progress = p
          for (const listener of [...listeners]) listener(p)
        }).then(r => { fresh.result = r; fresh.elapsedMs = r.elapsedMs ?? Date.now() - startedAt; return r })
          .catch(e => { fresh.error = e instanceof Error ? e.message : String(e); throw e })
        labJobs.set(key, fresh)
        trimLabJobs()
        job = fresh
      } else job = existing
      const current = job
      if (current.result) {
        setPhase('done'); setError(''); setResult(current.result); setExcluded(new Set()); setSelected(current.result.redlines.length ? 0 : null)
        setZoom(1); setConfirmReplace(false); setProgress(100); setElapsedMs(current.elapsedMs ?? current.result.elapsedMs ?? 0)
      } else if (current.error) {
        setError(current.error); setPhase('error'); setProgress(0); setResult(null)
      } else {
        setPhase('running'); setError(''); setResult(null)
        setProgress(Math.max(1, Math.min(100, current.progress.progress || 2))); setStage(current.progress)
        setElapsedMs(Date.now() - current.startedAt)
        ticker = window.setInterval(() => { if (!disposed && !current.result && !current.error) setElapsedMs(Date.now() - current.startedAt) }, 200)
        const listener = (p: TimingProgress) => {
          if (disposed) return
          setProgress(Math.max(1, Math.min(100, p.progress || 0)))
          if (p.stage) setStage(p)
        }
        onProgress = listener
        current.listeners.add(listener)
        listener(current.progress)
      }
      const settle = () => {
        if (disposed || !job) return
        if (onProgress) { job.listeners.delete(onProgress); onProgress = null }
        window.clearInterval(ticker); ticker = 0
        if (job.result) {
          setResult(job.result); setExcluded(new Set()); setSelected(job.result.redlines.length ? 0 : null); setZoom(1); setConfirmReplace(false); setPhase('done'); setProgress(100); setElapsedMs(job.elapsedMs ?? job.result.elapsedMs ?? Date.now() - job.startedAt)
        } else if (job.error) { setError(job.error); setPhase('error') }
      }
      current.promise.then(settle, settle)
    }, 0)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      window.clearInterval(ticker)
      if (job && onProgress) job.listeners.delete(onProgress)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runNonce])

  useEffect(() => {
    if (selected == null || !listRef.current) return
    const el = listRef.current.querySelector(`[data-row="${selected}"]`) as HTMLElement | null
    el?.scrollIntoView({ block: 'nearest' })
  }, [selected, filter])

  const summary = useMemo(() => summarizeTiming(rows, excluded), [rows, excluded])
  const preview = useMemo(() => applyPreview(seedRed.length, rows, excluded, range), [seedRed.length, rows, excluded, range])
  const selectedRow = selected != null ? rows[selected] : null
  const selectedGrade = selectedRow ? gradeTimingLine(selectedRow, selected != null && excluded.has(selected)) : null
  const view = useMemo(() => {
    if (!rows.length || zoom <= 1) return { start: scopeStart, end: scopeEnd }
    const c = selectedRow?.offset_ms ?? (scopeStart + scopeEnd) / 2
    const span = Math.max(1000, scopeEnd - scopeStart)
    const s = Math.max(12000, span / zoom)
    const start = Math.max(scopeStart, Math.min(scopeEnd - s, c - s / 2))
    return { start, end: Math.min(scopeEnd, start + s) }
  }, [rows.length, zoom, selectedRow?.offset_ms, scopeStart, scopeEnd])
  const visibleRows = rows.map((r, i) => ({ r, i })).filter(({ r, i }) => {
    if (filter === 'all') return true
    const g = gradeTimingLine(r, excluded.has(i))
    return filter === 'review' ? g === 'review' || g === 'watch' : g === 'good'
  })
  const toggleExcluded = (i: number) => {
    setExcluded(old => { const n = new Set(old); if (n.has(i)) n.delete(i); else n.add(i); return n })
    setConfirmReplace(false)
  }
  const pickLine = (i: number) => { setSelected(i); if (rows[i]) store.seek(rows[i].offset_ms) }
  const apply = () => {
    if (!result) return
    const points = toApplyPoints(result.redlines, excluded, range)
    if (!points.length) { setError('__no_lines__'); return }
    if (!confirmReplace) { setConfirmReplace(true); return }
    store.applyDetectedTiming(points, range ?? undefined)
    onClose()
  }
  const scopeLabel = range ? t('timing.lab_scope_bookmark', 'BOOKMARK · {start} → {end}', { start: short(range.startMs), end: short(range.endMs) }) : t('timing.lab_scope_full', 'FULL TRACK')
  const activeStep = phase === 'done' ? 5 : STAGES.findIndex(s => s.id === stage.stage)
  const stageRows = [
    { id: 'features', label: t('timing.lab_stage_decode', 'Read audio & find beats'), detail: t('timing.lab_stage_decode_detail', 'Spot every drum hit and note start') },
    { id: 'beats', label: t('timing.lab_stage_beats', 'Track the beat'), detail: t('timing.lab_stage_beats_detail', 'Follow tempo changes') },
    {
      id: 'segment',
      label: options.mode === 'constant' ? t('timing.lab_stage_constant', 'Measure the constant BPM') : t('timing.lab_stage_dp', 'Refine red lines'),
      detail: options.mode === 'constant' ? t('timing.lab_stage_constant_detail', 'Fit one BPM for the whole range') : t('timing.lab_stage_dp_detail', 'Keep whole-number BPMs, avoid unnecessary tempo changes'),
    },
    { id: 'verify', label: t('timing.lab_stage_verify', 'Check alignment'), detail: t('timing.lab_stage_verify_detail', 'Average & larger differences') },
  ]
  let runningTitle = t('timing.lab_running_default', 'Analyzing audio')
  let runningDetail = t('timing.lab_running_default_detail', 'Finding beats and checking where the tempo changes')
  if (stage.stage === 'spawn' || stage.stage === 'starting') {
    runningTitle = t('timing.lab_run_starting', 'Starting beat analysis')
    runningDetail = t('timing.lab_run_starting_detail', 'This will only take a moment')
  } else if (stage.stage === 'features') {
    runningTitle = t('timing.lab_run_features', 'Finding drum hits and note starts')
    runningDetail = t('timing.lab_run_features_detail', 'Separating drums from melody and catching fine rhythm details')
  } else if (stage.stage === 'beats') {
    runningTitle = t('timing.lab_run_beats', 'Tracing the beat across the song')
    runningDetail = t('timing.lab_run_beats_detail', 'Placing each beat and adjusting it to the sound')
  } else if (stage.stage === 'segment') {
    if (options.mode === 'constant') {
      runningTitle = t('timing.lab_run_constant', 'Measuring the constant BPM')
      runningDetail = t('timing.lab_run_constant_detail', 'Fitting one BPM across the selected audio only')
    } else {
      runningTitle = t('timing.lab_run_segment', 'Refining red lines')
      runningDetail = t('timing.lab_run_segment_detail', 'Correcting start times and adding red lines where needed')
    }
  } else if (stage.stage === 'verify') {
    runningTitle = t('timing.lab_run_verify', 'Checking how well red lines fit the beats')
    runningDetail = t('timing.lab_run_verify_detail', 'Reviewing average and larger timing differences')
  } else if (stage.stage === 'done') {
    runningTitle = t('timing.lab_run_done', 'Analysis complete')
    runningDetail = t('timing.lab_run_done_detail', 'Candidate red lines are ready to review')
  }
  const errorText = error === '__no_bookmark__' ? t('timing.lab_err_no_bookmark', 'No bookmarks yet — add one at the current position first')
    : error === '__no_audio__' ? t('timing.lab_err_no_audio', 'Audio is still loading — please wait a moment and try again')
    : error === '__no_lines__' ? t('timing.lab_err_no_lines', 'No included red lines to apply') : error
  const translateWarning = (w: string) => {
    const s = w.toLowerCase()
    if (s.includes('constant-tempo')) return t('timing.lab_warn_constant', 'Tempo is not perfectly steady; check this single BPM by ear')
    if (s.includes('dp split')) return t('timing.lab_warn_dp_split', 'Extra red line suggested here')
    if (s.includes('low confidence') && s.includes('inspect')) return t('timing.lab_warn_low_inspect', 'Beats are less clear; listen before keeping this line')
    if (s.includes('low confidence')) return t('timing.lab_warn_low_review', 'Beats are less clear; give this line a listen')
    if (s.includes('very short')) return t('timing.lab_warn_very_short', 'This section is very short; check it by ear')
    if (s.includes('offset collision')) return t('timing.lab_warn_offset_collision', 'Refined red line overlaps another red line')
    if (s.includes('local split')) return t('timing.lab_warn_local_split', 'Could not add a red line automatically; check this section manually')
    return w
  }
  const playSelected = () => {
    if (!selectedRow) return
    if (store.playing) store.pause()
    else { store.seek(selectedRow.offset_ms); store.play() }
  }


  return <DraggableDialog title={t('timing.lab_title', 'Timing Lab · Automatic Tempo Measurement')} onClose={onClose} width={1772} testid="bpm-detect">
    <div data-testid="bpm-detect-dialog" className="w-[1724px] max-w-full rounded-xl bg-[#1b1b24] text-white/85 shadow-2xl ring-1 ring-white/10">
      {/* Command bar */}
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-2.5">
        <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-[#e6437d]/15 text-[#f472b6] ring-1 ring-[#e6437d]/35">
          <AudioWaveform className="h-5 w-5" /><span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[15px] font-extrabold tracking-[0.08em] text-white">TIMING LAB <span className="rounded border border-[#e6437d]/30 bg-[#e6437d]/15 px-1.5 py-px text-[8px] font-bold tracking-[0.16em] text-pink-200">{t('timing.lab_badge', 'AUTO TEMPO MAP')}</span></div>
          <div className="mt-0.5 text-[10px] text-white/50">{t('timing.lab_subtitle', 'Find the beat, follow tempo changes, and fill in missing red lines automatically')}</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div data-testid="timing-scope" className="hidden items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 font-mono text-[10px] text-white/70 xl:flex"><span className="h-1.5 w-1.5 rounded-full bg-[#f472b6]" />{scopeLabel}</div>
          <div className="hidden items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-[10px] text-white/70 md:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />{t('timing.lab_ready', 'Beat analysis ready')}</div>
          <button data-testid="timing-run" type="button" onClick={() => { setConfirmReplace(false); setRunNonce(n => n + 1) }} disabled={!boundsValid} title={boundsValid ? t('timing.lab_run_title_attr', 'Run analysis again with the selected options') : t('timing.lab_bpm_invalid', 'Lowest BPM must be 40–300, highest BPM 40–400, and lowest must not exceed highest.')}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#e6437d] px-3 text-[11px] font-bold text-white shadow-[0_0_18px_rgba(230,67,125,.18)] transition hover:bg-[#f0558e] disabled:cursor-wait disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${phase === 'running' ? 'animate-spin' : ''}`} />{phase === 'done' ? t('timing.lab_reanalyze', 'Re-analyze') : t('timing.lab_analyze', 'Analyze')}</button>
        </div>
      </div>

      {/* Analysis parameter strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/10 bg-[#20202b] px-4 py-2.5">
        <div className="flex items-center gap-1.5"><span className="text-[9px] font-bold tracking-[0.15em] text-white/40">{t('timing.lab_method', 'METHOD')}</span>
          <div className="flex rounded-md bg-black/25 p-0.5 ring-1 ring-white/10">
            <button data-testid="timing-mode-refine" type="button" onClick={() => setOptions(o => ({ ...o, mode: 'refine' }))} disabled={!seedRed.length} title={t('timing.lab_refine_title', 'Refine the current red lines: correct start times, keep whole-number BPMs and add missing lines')}
              className={`rounded px-2.5 py-1 text-[10px] font-semibold transition ${options.mode === 'refine' ? 'bg-[#e6437d]/25 text-pink-100 shadow-[inset_0_0_0_1px_rgba(230,67,125,.35)]' : 'text-white/50 hover:text-white/85'} disabled:opacity-35`}>{t('timing.lab_refine', 'Refine current')} <span className="ml-1 font-mono text-[9px] opacity-70">{seedRed.length}</span></button>
            <button data-testid="timing-mode-auto" type="button" onClick={() => setOptions(o => ({ ...o, mode: 'auto' }))} title={t('timing.lab_auto_title', 'Use the audio only and ignore the current red lines')}
              className={`rounded px-2.5 py-1 text-[10px] font-semibold transition ${options.mode === 'auto' ? 'bg-[#e6437d]/25 text-pink-100 shadow-[inset_0_0_0_1px_rgba(230,67,125,.35)]' : 'text-white/50 hover:text-white/85'} disabled:opacity-35`}>{t('timing.lab_auto', 'Auto scan')}</button>
            <button data-testid="timing-mode-constant" type="button" onClick={() => setOptions(o => ({ ...o, mode: 'constant' }))} title={t('timing.lab_constant_title', 'Measure one constant BPM only (no tempo changes)')}
              className={`rounded px-2.5 py-1 text-[10px] font-semibold transition ${options.mode === 'constant' ? 'bg-[#e6437d]/25 text-pink-100 shadow-[inset_0_0_0_1px_rgba(230,67,125,.35)]' : 'text-white/50 hover:text-white/85'} disabled:opacity-35`}>{t('timing.lab_constant', 'Constant')}</button>
          </div>
        </div>
        <div className="h-5 w-px bg-white/10" />
        <div className="flex items-center gap-1.5"><span className="text-[9px] font-bold tracking-[0.15em] text-white/40">{t('timing.lab_density', 'EXTRA LINES')}</span>
          {(['conservative','balanced','sensitive'] as Density[]).map(d => <button key={d} type="button" data-testid={`timing-density-${d}`} onClick={() => setDensity(d)} disabled={options.mode === 'constant'}
            className={`rounded px-2 py-1 text-[10px] capitalize transition ${density === d ? 'bg-[#e6437d]/20 text-pink-200 ring-1 ring-[#e6437d]/35' : 'text-white/50 hover:bg-white/10 hover:text-white/85'} disabled:opacity-35`}>{d === 'conservative' ? t('timing.lab_density_conservative', 'Fewer lines') : d === 'sensitive' ? t('timing.lab_density_sensitive', 'More lines') : t('timing.lab_density_balanced', 'Balanced')}</button>)}
        </div>
        <div className="h-5 w-px bg-white/10" />
        <button type="button" data-testid="timing-split" onClick={() => setOptions(o => ({ ...o, split: !o.split }))} disabled={options.mode !== 'refine'} title={t('timing.lab_gap_fill_title', 'Suggest an extra red line where the beats stop matching the current red lines')}
          className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-semibold ring-1 transition disabled:opacity-35 ${options.split && options.mode === 'refine' ? 'bg-emerald-400/10 text-emerald-200 ring-emerald-400/25' : 'bg-black/20 text-white/40 ring-white/10'}`}><span className={`h-1.5 w-1.5 rounded-full ${options.split && options.mode === 'refine' ? 'bg-emerald-400' : 'bg-white/20'}`} />{t('timing.lab_gap_fill', 'Add missing lines')}</button>
        <button type="button" data-testid="timing-tune-bpm" onClick={() => setOptions(o => ({ ...o, tuneBpm: !o.tuneBpm }))} disabled={options.mode !== 'refine'} title={t('timing.lab_retune_title', 'Try nearby whole-number BPMs. When off, keep the current BPM unless an extra red line is suggested.')}
          className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-semibold ring-1 transition disabled:opacity-35 ${options.tuneBpm && options.mode === 'refine' ? 'bg-violet-400/10 text-violet-200 ring-violet-400/25' : 'bg-black/20 text-white/40 ring-white/10'}`}><span className={`h-1.5 w-1.5 rounded-full ${options.tuneBpm && options.mode === 'refine' ? 'bg-violet-400' : 'bg-white/20'}`} />{t('timing.lab_retune', 'Retune BPM')}</button>
        <div data-testid="timing-bpm-bounds" className="ml-auto flex items-center gap-1.5 font-mono text-[9px] text-white/40">
          <span title={t('timing.lab_bpm_bounds_hint', 'Choose the BPM range used for automatic tempo search and new redline suggestions.')}><Settings2 className="h-3 w-3" /></span>
          <span className="mr-0.5 text-white/50">{t('timing.lab_integer_bpm', 'INTEGER BPM')}</span>
          <input data-testid="timing-min-bpm" type="number" inputMode="numeric" min={40} max={300} step={1} value={bpmDraft.min} aria-label={t('timing.lab_bpm_min_label', 'Lowest allowed BPM')} aria-invalid={!minDraftOk} title={t('timing.lab_bpm_min_label', 'Lowest allowed BPM')} onChange={e => changeBpmBound('min', e.target.value)} onBlur={finishBpmEdit}
            className={`h-6 w-[58px] rounded bg-black/25 px-1.5 text-center font-mono text-[11px] font-bold text-white/90 outline-none ring-1 tabular-nums transition disabled:opacity-40 ${minDraftOk ? 'ring-white/15 focus:ring-[#e6437d]/70' : 'ring-rose-400/70'}`} />
          <span className="text-white/35">–</span>
          <input data-testid="timing-max-bpm" type="number" inputMode="numeric" min={40} max={400} step={1} value={bpmDraft.max} aria-label={t('timing.lab_bpm_max_label', 'Highest allowed BPM')} aria-invalid={!maxDraftOk || (minDraftOk && maxDraftOk && minBpmDraft > maxBpmDraft)} title={t('timing.lab_bpm_max_label', 'Highest allowed BPM')} onChange={e => changeBpmBound('max', e.target.value)} onBlur={finishBpmEdit}
            className={`h-6 w-[58px] rounded bg-black/25 px-1.5 text-center font-mono text-[11px] font-bold text-white/90 outline-none ring-1 tabular-nums transition disabled:opacity-40 ${maxDraftOk && minDraftOk && minBpmDraft <= maxBpmDraft ? 'ring-white/15 focus:ring-[#e6437d]/70' : 'ring-rose-400/70'}`} />
          {!boundsValid && <span role="alert" data-testid="timing-bpm-error" className="ml-1 whitespace-nowrap text-rose-300">{t('timing.lab_bpm_invalid', 'Lowest BPM must be 40–300, highest BPM 40–400, and lowest must not exceed highest.')}</span>}
        </div>
      </div>

      {phase === 'idle' && <div data-testid="bpm-detect-idle" className="px-4 py-8">
        <div className="mx-auto flex max-w-[760px] flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#101016] px-6 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#e6437d]/15 text-[#f472b6]"><AudioLines className="h-5 w-5" /></div>
          <div className="text-[15px] font-bold text-white">{t('timing.lab_idle_title', 'Choose a method, then start analysis')}</div>
          <div className="text-[11px] leading-relaxed text-white/50">{t('timing.lab_idle_detail', 'Pick Refine current, Auto scan, or Constant, then click Analyze. Opening this window does not start a scan.')}</div>
        </div>
      </div>}

      {phase === 'running' && <div data-testid="bpm-detect-progress" className="px-4 py-4">
        <div className="grid grid-cols-[minmax(0,1fr)_320px] gap-3">
          <div className="relative h-[382px] overflow-hidden rounded-xl border border-white/10 bg-[#101016]">
            <div className="absolute inset-0 opacity-30" style={{ backgroundImage: 'linear-gradient(rgba(56,189,248,.11) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,.11) 1px, transparent 1px)', backgroundSize: '36px 36px' }} />
            <div className="absolute inset-x-0 top-1/2 h-px bg-[#e6437d]/20" />
            {[18,31,43,57,68,81,34,22].map((h,i) => <div key={i} className="absolute bottom-1/2 w-[5%] origin-bottom animate-pulse rounded-t-sm bg-gradient-to-t from-[#e6437d]/15 to-[#f472b6]/55" style={{ left: `${2+i*11.8}%`, height: `${h}%`, animationDelay: `${i*90}ms` }} />)}
            <div className="absolute inset-y-0 left-0 w-[34%] animate-[timing-scan_2.8s_ease-in-out_infinite] border-r-2 border-pink-300/80 bg-gradient-to-r from-transparent via-[#e6437d]/5 to-[#f472b6]/15 shadow-[12px_0_32px_rgba(230,67,125,.14)]" />
            <style>{`@keyframes timing-scan{0%{left:-10%;opacity:.2}50%{left:76%;opacity:1}100%{left:-10%;opacity:.2}}`}</style>
            <div className="absolute left-4 top-4 flex items-center gap-2 rounded-md border border-[#e6437d]/25 bg-black/25 px-2.5 py-1.5 font-mono text-[10px] text-pink-200"><span className="h-2 w-2 animate-ping rounded-full bg-pink-300" />{t('timing.lab_scanning_stream', 'ANALYZING THE TRACK')}</div>
            <div className="absolute bottom-4 left-4 right-4">
              <div className="mb-2 flex items-end justify-between"><div><div className="text-[16px] font-bold text-white">{runningTitle}</div><div className="mt-1 text-[11px] text-white/50">{runningDetail}</div></div><div className="font-mono text-[28px] font-bold leading-none text-pink-200">{Math.round(progress)}<span className="text-sm text-white/40">%</span></div></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div data-testid="timing-progress-bar" className="h-full rounded-full bg-gradient-to-r from-[#e6437d] via-[#f472b6] to-amber-200 shadow-[0_0_12px_rgba(230,67,125,.4)] transition-all duration-500" style={{ width: `${progress}%` }} /></div>
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/15 p-3">
            <div className="flex items-center justify-between"><div className="text-[10px] font-bold tracking-[0.15em] text-white/50">{t('timing.lab_pipeline', 'ANALYSIS STEPS')}</div><div className="inline-flex items-center gap-1 font-mono text-[10px] text-white/50"><span className="h-1.5 w-1.5 rounded-full bg-[#f472b6]" />{typeof elapsedMs === 'number' ? (elapsedMs / 1000).toFixed(1) : '0.0'}s</div></div>
            <div className="mt-3 space-y-2.5">
              {STAGES.map((s,i) => { const done = activeStep > i || (activeStep === i && progress >= 90); const active = activeStep === i; const Icon = s.icon; return <div key={s.id} className={`flex items-center gap-3 rounded-lg border px-2.5 py-2.5 transition ${active ? 'border-[#e6437d]/35 bg-[#e6437d]/10' : 'border-white/5 bg-black/10'}`}>
                <div className={`flex h-7 w-7 items-center justify-center rounded-md ${done ? 'bg-emerald-400/15 text-emerald-300' : active ? 'bg-[#e6437d]/20 text-pink-200' : 'bg-white/10 text-white/40'}`}>{done ? <CheckCircle2 className="h-4 w-4" /> : <Icon className={`h-4 w-4 ${active ? 'animate-pulse' : ''}`} />}</div>
                <div className="min-w-0 flex-1"><div className={`text-[11px] font-semibold ${active ? 'text-pink-100' : done ? 'text-white/85' : 'text-white/40'}`}>{stageRows[i].label}</div><div className="text-[9px] text-white/40">{stageRows[i].detail}</div></div>
                <span className="font-mono text-[9px] text-white/40">0{i+1}</span>
              </div> })}
            </div>
            <div className="mt-3 rounded-md border border-white/5 bg-black/15 px-2.5 py-2 text-[10px] leading-relaxed text-white/40">{t('timing.lab_pipeline_note', 'The first analysis takes a little longer. Running it again on the same song is much faster.')}</div>
          </div>
        </div>
      </div>}

      {phase === 'error' && <div className="p-4">
        <div data-testid="bpm-detect-error" role="alert" className="rounded-xl border border-rose-400/30 bg-rose-950/25 p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-400/10 text-rose-300"><CircleAlert className="h-5 w-5" /></div>
          <div className="mt-3 text-[15px] font-bold text-rose-100">{t('timing.lab_error_title', 'Timing analysis failed')}</div>
          <div className="mx-auto mt-2 max-w-[760px] whitespace-pre-wrap break-words text-[11px] leading-relaxed text-rose-200/75">{errorText}</div>
          <div className="mt-4 flex justify-center gap-2"><button type="button" onClick={() => setRunNonce(n => n + 1)} className="inline-flex items-center gap-1.5 rounded-md bg-rose-400/90 px-3 py-1.5 text-[11px] font-bold text-[#111116] hover:bg-rose-300"><RefreshCw className="h-3.5 w-3.5" />{t('timing.lab_retry', 'Retry analysis')}</button><button type="button" onClick={onClose} className="rounded-md bg-[#2c2c38] px-3 py-1.5 text-[11px] font-semibold text-white/80 hover:bg-[#3c3c4c]">{t('timing.lab_close', 'Close')}</button></div>
        </div>
      </div>}

      {phase === 'done' && result && <>
        <div className="grid grid-cols-[minmax(0,1fr)_430px] gap-3 px-4 pt-3">
          {/* Left: tempo map + selected line inspector */}
          <div className="min-w-0 overflow-hidden rounded-xl border border-white/10 bg-[#16161d] shadow-[0_16px_45px_rgba(0,0,0,.18)]">
            <div className="flex h-[38px] items-center gap-3 border-b border-white/10 px-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-white/70"><Gauge className="h-3.5 w-3.5 text-pink-300" />{t('timing.lab_tempo_map', 'TEMPO MAP')} <span className="text-white/25">/</span> <span className="font-mono font-normal tracking-normal text-white/40">{t('timing.lab_waveform_grid', 'WAVEFORM + REDLINE GRID')}</span></div>
              <div className="ml-2 flex items-center gap-2.5 text-[9px] text-white/50">{(['good','watch','review'] as TimingGrade[]).map(g => <span key={g} className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: GRADE_COLOR[g] }} />{gradeLabel[g]}</span>)}</div>
              <div className="ml-auto flex items-center gap-0.5">
                <button type="button" title={t('timing.lab_zoom_out', 'Zoom out')} onClick={() => setZoom(z => Math.max(1, z / 2))} disabled={zoom <= 1} className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-pink-200 disabled:opacity-25"><ZoomOut className="h-3.5 w-3.5" /></button>
                <span className="w-9 text-center font-mono text-[9px] text-white/40">{zoom.toFixed(0)}×</span>
                <button type="button" title={t('timing.lab_zoom_in_selected', 'Zoom in around selected line')} onClick={() => setZoom(z => Math.min(16, z * 2))} disabled={zoom >= 16} className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-pink-200 disabled:opacity-25"><ZoomIn className="h-3.5 w-3.5" /></button>
                <button type="button" title={t('timing.lab_fit_track', 'Fit whole track')} onClick={() => setZoom(1)} className="ml-1 rounded p-1 text-white/50 hover:bg-white/10 hover:text-pink-200"><Maximize2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
            <div className="px-1.5 pt-1"><TimingOverview rows={rows} excluded={excluded} selected={selected} buffer={buf} viewStart={view.start} viewEnd={view.end} currentMs={store.currentTime} onPick={pickLine} /></div>
            {/* Selected line inspector */}
            <div className="border-t border-white/10 bg-[#20202b] px-3 py-2.5" data-testid="timing-inspector">
              {selectedRow && selectedGrade ? <div className="flex items-stretch gap-2">
                <div className="flex min-w-[188px] items-center gap-2.5 rounded-lg border border-white/10 bg-black/15 px-2.5 py-1.5">
                  <button type="button" data-testid="timing-audition" onClick={playSelected} title={t('timing.lab_audition_title', 'Seek to this redline and play/pause')} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#111116] shadow-[0_0_16px_rgba(251,191,36,.2)] transition hover:brightness-110" style={{ background: '#fde047' }}>{store.playing ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="ml-0.5 h-4 w-4" fill="currentColor" />}</button>
                  <div><div className="text-[9px] font-bold tracking-[0.14em] text-white/40">{t('timing.lab_selected_redline', 'SELECTED REDLINE')} <span className="ml-1 font-mono text-pink-300">#{String((selected ?? 0) + 1).padStart(2, '0')}</span></div><div className="mt-0.5 font-mono text-[15px] font-bold tracking-tight text-white">{short(selectedRow.offset_ms)}</div><div className="mt-0.5 inline-flex items-center gap-1 text-[9px]" style={{ color: GRADE_COLOR[selectedGrade] }}><span className="h-1.5 w-1.5 rounded-full bg-current" />{gradeLabel[selectedGrade]}{excluded.has(selected!) ? t('timing.lab_not_applied', ' · not applied') : ''}</div></div>
                </div>
                <div className="grid flex-1 grid-cols-5 gap-1.5">
                  <Metric label={t('timing.lab_metric_bpm', 'BPM')} value={String(selectedRow.bpm)} unit={t('timing.lab_unit_integer', 'integer')} tone="text-cyan-300" />
                  <Metric label={t('timing.lab_metric_offset', 'Offset')} value={String(selectedRow.offset_ms)} unit="ms" />
                  <Metric label={t('timing.lab_metric_beat_length', 'Beat length')} value={(60000 / selectedRow.bpm).toFixed(3)} unit="ms" />
                  <Metric label={t('timing.lab_metric_rms', 'Avg. deviation')} hint={t('timing.lab_metric_rms_hint', 'Average distance between the detected beats and this redline. Smaller means the redline follows the beats more closely.')} value={selectedRow.rms_ms == null ? '—' : selectedRow.rms_ms.toFixed(1)} unit="ms" tone={(selectedRow.rms_ms ?? 0) > 45 ? 'text-rose-300' : (selectedRow.rms_ms ?? 0) > 25 ? 'text-amber-300' : 'text-emerald-300'} />
                  <Metric label={t('timing.lab_metric_p90', 'Larger deviation')} hint={t('timing.lab_metric_p90_hint', '90% of beats are within this much of the redline. A large value means some beats may not line up.')} value={selectedRow.p90_ms == null ? '—' : selectedRow.p90_ms.toFixed(1)} unit="ms" tone={(selectedRow.p90_ms ?? 0) > 80 ? 'text-rose-300' : (selectedRow.p90_ms ?? 0) > 50 ? 'text-amber-300' : 'text-emerald-300'} />
                </div>
              </div> : <div className="py-3 text-center text-[11px] text-white/40">{t('timing.lab_inspector_empty', 'Select a redline to see its beat length, average deviation and larger deviation.')}</div>}
              {selectedRow?.warning && <div className="mt-2 flex items-center gap-1.5 rounded-md border border-amber-400/15 bg-amber-400/5 px-2 py-1 text-[9.5px] text-amber-200/80"><TriangleAlert className="h-3.5 w-3.5 shrink-0" /><span>{translateWarning(selectedRow.warning)} — {t('timing.lab_warning_hint', 'Use your ears: keep it if the timing sounds more natural; otherwise exclude it before applying.')}</span></div>}
            </div>
          </div>

          {/* Right: candidate list */}
          <div className="flex h-[488px] min-h-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[#16161d]">
            <div className="flex items-center gap-2 border-b border-white/10 px-3 py-[9px]">
              <div className="text-[10px] font-bold tracking-[0.14em] text-white/70">{t('timing.lab_candidates', 'CANDIDATE LINES')}</div>
              <div className="ml-auto flex items-center gap-0.5 rounded-md bg-black/20 p-0.5 ring-1 ring-white/10">
                {(['all','review','stable'] as ListFilter[]).map(id => { const label = id === 'all' ? t('timing.lab_filter_all', 'All {n}', { n: rows.length }) : id === 'review' ? t('timing.lab_filter_review', 'Review {n}', { n: summary.watch + summary.review }) : t('timing.lab_filter_stable', 'Stable {n}', { n: summary.good }); return <button key={id} type="button" onClick={() => setFilter(id)} className={`rounded px-2 py-[3px] text-[9px] font-semibold transition ${filter === id ? 'bg-white/15 text-white' : 'text-white/40 hover:text-white/70'}`}>{label}</button> })}
              </div>
            </div>
            <div ref={listRef} data-testid="timing-candidate-list" className="min-h-0 flex-1 overflow-y-auto p-1.5" style={{ scrollbarWidth: 'thin', scrollbarColor: '#3c3c4c transparent' }}>
              {visibleRows.length === 0 && <div className="flex h-full flex-col items-center justify-center gap-1 text-[11px] text-white/40"><CheckCircle2 className="h-5 w-5 opacity-50" />{t('timing.lab_empty_filter', 'No lines in this filter')}</div>}
              {visibleRows.map(({ r, i }) => { const g = gradeTimingLine(r, excluded.has(i)); const sel = selected === i; return <div key={i} data-row={i} data-testid={`timing-candidate-row-${i}`} role="button" tabIndex={0} onClick={() => pickLine(i)} onKeyDown={e => { if (e.key === 'Enter') pickLine(i) }}
                className={`group mb-0.5 flex h-[37px] cursor-pointer items-center gap-2 rounded-md border px-2 transition ${sel ? 'border-[#e6437d]/50 bg-[#e6437d]/15 shadow-[inset_2px_0_0_#e6437d]' : 'border-transparent hover:border-white/10 hover:bg-white/5'}`}>
                <button type="button" data-testid={`timing-candidate-toggle-${i}`} title={excluded.has(i) ? t('timing.lab_toggle_include', 'Include this redline') : t('timing.lab_toggle_exclude', 'Exclude this redline')} onClick={e => { e.stopPropagation(); toggleExcluded(i) }} className="rounded p-1 text-white/40 hover:bg-white/10 hover:text-white">{excluded.has(i) ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</button>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: GRADE_COLOR[g], boxShadow: g === 'review' ? '0 0 6px rgba(251,113,133,.5)' : undefined }} />
                <span className="w-[24px] font-mono text-[9px] text-white/25">{String(i + 1).padStart(2, '0')}</span>
                <span className={`w-[88px] font-mono text-[12px] font-semibold tabular-nums ${excluded.has(i) ? 'text-white/25 line-through' : sel ? 'text-pink-100' : 'text-white/85'}`}>{short(r.offset_ms)}</span>
                <span className={`ml-auto min-w-[48px] rounded px-1.5 py-0.5 text-center font-mono text-[13px] font-bold tabular-nums ${excluded.has(i) ? 'bg-white/10 text-white/25 line-through' : 'bg-cyan-400/10 text-cyan-200 ring-1 ring-cyan-400/15'}`}>{r.bpm}</span>
                <span className="text-[9px] font-semibold uppercase tracking-wider text-white/25">BPM</span>
                <span className={`w-[61px] shrink-0 whitespace-nowrap text-right font-mono text-[9px] tabular-nums ${excluded.has(i) ? 'text-white/15' : (r.rms_ms ?? 0) > 45 ? 'text-rose-300/85' : (r.rms_ms ?? 0) > 25 ? 'text-amber-300/80' : 'text-white/40'}`}>{excluded.has(i) ? t('timing.lab_off', 'off') : r.rms_ms == null ? '—' : `${r.rms_ms.toFixed(1)} ms`}</span>
              </div> })}
            </div>
            <div className="flex items-center justify-between border-t border-white/10 px-3 py-1.5 text-[9px] text-white/40"><span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" />{t('timing.lab_toggle_hint', 'Toggle the eye to include / exclude a line')}</span><span className="font-mono">{t('timing.lab_active_count', '{included}/{total} active', { included: summary.included, total: summary.total })}</span></div>
          </div>
        </div>

        {/* Summary + apply bar */}
        <div className="mx-4 mb-4 mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-[#20202b] px-3 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,.15)]">
          <div className="flex items-center gap-4 pr-3">
            <div><div className="flex items-center gap-1 text-[9px] font-bold tracking-[0.14em] text-white/40"><CheckCircle2 className="h-3 w-3 text-emerald-400" />{t('timing.lab_analysis_complete', 'ANALYSIS COMPLETE')}</div><div className="mt-1 flex items-baseline gap-2"><span data-testid="timing-line-count" className="font-mono text-[21px] font-bold leading-none text-white">{summary.included}</span><span className="text-[10px] text-white/50">{t('timing.lab_red_lines_proposed', 'red lines proposed')}</span><span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-white/50">{effective.mode === 'auto' ? t('timing.lab_mode_auto', 'AUTO') : effective.mode === 'constant' ? t('timing.lab_constant', 'Constant') : t('timing.lab_mode_seed', 'BASED ON CURRENT')}</span></div></div>
            <div className="h-8 w-px bg-white/10" />
            <div title={t('timing.lab_weighted_rms_hint', 'Timing deviation across the whole song. Smaller means the red lines follow the beats more closely.')}><div className="text-[9px] font-bold tracking-[0.14em] text-white/40">{t('timing.lab_weighted_rms', 'OVERALL DEVIATION')}</div><div className="mt-1 font-mono text-[16px] font-bold leading-none text-pink-200">{summary.weightedRms == null ? '—' : `${summary.weightedRms.toFixed(1)} ms`}</div></div>
            <div className="h-8 w-px bg-white/10" />
            <div><div className="text-[9px] font-bold tracking-[0.14em] text-white/40">{t('timing.lab_bpm_range', 'BPM RANGE')}</div><div className="mt-1 font-mono text-[16px] font-bold leading-none text-white/85">{summary.minBpm ?? '—'}–{summary.maxBpm ?? '—'} <span className="text-[9px] font-normal text-white/40">{t('timing.lab_dominant', 'mostly {bpm}', { bpm: summary.bestBpm ?? '—' })}</span></div></div>
            <div className="h-8 w-px bg-white/10" />
            <div className="flex items-center gap-2"><span className="inline-flex items-center gap-1 text-[10px] text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />{t('timing.lab_count_stable', '{n} stable', { n: summary.good })}</span><span className="inline-flex items-center gap-1 text-[10px] text-amber-300"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" />{t('timing.lab_count_watch', '{n} watch', { n: summary.watch })}</span><span className="inline-flex items-center gap-1 text-[10px] text-rose-300"><span className="h-1.5 w-1.5 rounded-full bg-rose-400" />{t('timing.lab_count_review', '{n} review', { n: summary.review })}</span></div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {confirmReplace ? <div data-testid="timing-confirm-banner" className="mr-2 max-w-[330px] rounded-md border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5 text-[9.5px] leading-tight text-amber-100/90"><span className="font-bold text-amber-200">{t('timing.lab_confirm_label', 'Confirm replacement:')}</span> {t('timing.lab_confirm_banner', '{old} old red lines will be replaced by {inserted}; existing green / inherited lines stay untouched.', { old: preview.replaced, inserted: preview.inserted })}</div> : <div className="mr-2 text-right text-[9px] leading-tight text-white/40">{t('timing.lab_apply_summary', '{n} red lines will be written', { n: preview.inserted })}<br />{t('timing.lab_apply_current', '{n} current red lines replaced · green lines preserved', { n: preview.replaced })}</div>}
            <button type="button" data-testid="timing-cancel" onClick={onClose} className="h-9 rounded-md border border-white/10 bg-[#2c2c38] px-3 text-[11px] font-semibold text-white/80 hover:bg-[#3c3c4c]">{t('timing.lab_cancel', 'Cancel')}</button>
            <button type="button" data-testid="bpm-detect-apply" onClick={apply} disabled={!summary.included} className={`inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-[11px] font-bold shadow-lg transition disabled:opacity-40 ${confirmReplace ? 'bg-amber-300 text-[#111116] hover:bg-amber-200' : 'bg-[#e6437d] text-white hover:bg-[#f0558e]'}`}>{confirmReplace ? t('timing.lab_confirm_replace', 'Confirm Replace') : t('timing.lab_apply_n', 'Apply {n} red lines', { n: preview.inserted })}</button>
          </div>
        </div>
        {error && <div className="mx-4 mb-3 rounded-md border border-rose-400/25 bg-rose-950/20 px-3 py-2 text-[10px] text-rose-200">{errorText}</div>}
      </>}
    </div>
  </DraggableDialog>
}
