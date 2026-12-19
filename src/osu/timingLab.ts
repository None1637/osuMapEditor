// v672: Timing Lab 的纯数据模型（无 React / DOM 依赖，供 UI 与 verifier 共用）。
import type { TimingRedLine } from './timingClient'

export type TimingGrade = 'good' | 'watch' | 'review' | 'excluded'

export function gradeTimingLine(r: TimingRedLine, excluded = false): TimingGrade {
  if (excluded) return 'excluded'
  const rms = r.rms_ms
  const p90 = r.p90_ms
  if (rms == null || p90 == null) return 'review'
  if (rms > 55 || p90 > 90 || /low confidence/i.test(r.warning || '')) return 'review'
  if (rms > 30 || p90 > 50) return 'watch'
  return 'good'
}

export const GRADE_COLOR: Record<TimingGrade, string> = {
  good: '#34d399', watch: '#fbbf24', review: '#fb7185', excluded: '#64748b',
}

export interface TimingSummary {
  total: number; included: number; excluded: number
  good: number; watch: number; review: number
  weightedRms: number | null
  minBpm: number | null; maxBpm: number | null
  bestBpm: number | null
  reviewIndices: number[]
}

export function summarizeTiming(rows: TimingRedLine[], excluded: Set<number>): TimingSummary {
  let wSum = 0, wr2 = 0
  const counts = { good: 0, watch: 0, review: 0 }
  const bpmCount = new Map<number, number>()
  const reviewIndices: number[] = []
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    const ex = excluded.has(i)
    const g = gradeTimingLine(r, ex)
    if (g === 'excluded') continue
    if (g !== 'good' && g !== 'watch' && g !== 'review') continue
    counts[g]++
    if (g === 'review') reviewIndices.push(i)
    const w = Math.max(1, r.beats || 1)
    if (r.rms_ms != null) { wSum += w; wr2 += w * r.rms_ms * r.rms_ms }
    bpmCount.set(r.bpm, (bpmCount.get(r.bpm) || 0) + w)
  }
  let bestBpm: number | null = null, bestN = 0
  for (const [b, n] of bpmCount) if (n > bestN) { bestBpm = b; bestN = n }
  const bpms = rows.filter((_, i) => !excluded.has(i)).map(r => r.bpm)
  return {
    total: rows.length, included: rows.length - [...excluded].filter(i => i >= 0 && i < rows.length).length,
    excluded: [...excluded].filter(i => i >= 0 && i < rows.length).length,
    ...counts, weightedRms: wSum > 0 ? Math.sqrt(wr2 / wSum) : null,
    minBpm: bpms.length ? Math.min(...bpms) : null, maxBpm: bpms.length ? Math.max(...bpms) : null, bestBpm,
    reviewIndices,
  }
}

/** Convert included candidate rows to store.applyDetectedTiming input. */
export function toApplyPoints(rows: TimingRedLine[], excluded: Set<number>, range?: { startMs: number; endMs: number } | null) {
  return rows.map((r, i) => ({ i, r })).filter(({ i, r }) => !excluded.has(i)
    && (!range || (r.offset_ms >= range.startMs && r.offset_ms < range.endMs)))
    .sort((a, b) => a.r.offset_ms - b.r.offset_ms)
    .map(({ r }) => ({ time: Math.round(r.offset_ms), bpm: r.bpm, meter: 4 }))
}

/** Replace policy preview for the confirm panel (green/inherited lines are never removed by the store). */
export function applyPreview(currentRedCount: number, rows: TimingRedLine[], excluded: Set<number>,
  range?: { startMs: number; endMs: number } | null) {
  const points = toApplyPoints(rows, excluded, range)
  const replaced = currentRedCount
  return { replaced, inserted: points.length, delta: points.length - replaced }
}

export function nextTimingSensitivity(level: 'conservative' | 'balanced' | 'sensitive') {
  if (level === 'conservative') return { splitP90: 60, splitPenalty: 50000 }
  if (level === 'sensitive') return { splitP90: 35, splitPenalty: 20000 }
  return { splitP90: 45, splitPenalty: 30000 }
}
