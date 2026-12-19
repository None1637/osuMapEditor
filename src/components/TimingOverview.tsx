// v672: Timing Lab 主图 — DAW 风格总览：波形背景、整数 BPM 阶梯曲线、按置信度着色的红线标记、
// 选中段高亮与实时播放头。纯 canvas 绘制，无图表依赖；红线/波形全部来自当前分析结果。
// v673: canvas 轴标题/提示文字也通过 tNow 随语言实时重绘。
// v674: 画布底色/网格/标签改为中性炭黑与白色透明度；数据线用编辑器原青色 #4dd8ff，选中改原主色系粉色。
// v675: 图内提示/无障碍文案同步为 mapper 用语（候选红线、速度变化图），不再提整数速度阶梯/RMS 等算法概念。
import { useEffect, useRef, useState } from 'react'
import type { TimingRedLine } from '@/osu/timingClient'
import { GRADE_COLOR, gradeTimingLine } from '@/osu/timingLab'
import { getLang, tNow, useT } from '@/i18n'

const H = 350, L = 54, R = 16, T = 24, B = 30

function shortTime(ms: number) {
  const total = Math.max(0, Math.round(ms))
  const m = Math.floor(total / 60000), s = Math.floor((total % 60000) / 1000), f = total % 1000
  return `${m}:${String(s).padStart(2, '0')}.${String(f).padStart(3, '0')}`
}

function axisTime(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function niceTimeStep(span: number) {
  const steps = [1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000]
  return steps.find(s => span / s <= 9) ?? 120000
}

export function TimingOverview({ rows, excluded, selected, buffer, viewStart, viewEnd, currentMs, onPick }: {
  rows: TimingRedLine[]; excluded: Set<number>; selected: number | null; buffer: AudioBuffer | null
  viewStart: number; viewEnd: number; currentMs: number; onPick: (index: number) => void
}) {
  const t = useT()
  const lang = getLang()
  const boxRef = useRef<HTMLDivElement>(null)
  const cvRef = useRef<HTMLCanvasElement>(null)
  const [w, setW] = useState(840)
  useEffect(() => {
    if (!boxRef.current) return
    const ro = new ResizeObserver(entries => {
      const nw = Math.max(480, Math.round(entries[0].contentRect.width))
      setW(old => Math.abs(old - nw) > 1 ? nw : old)
    })
    ro.observe(boxRef.current)
    return () => ro.disconnect()
  }, [])
  const span = Math.max(1000, viewEnd - viewStart)
  useEffect(() => {
    const cv = cvRef.current
    if (!cv) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr)
    const g = cv.getContext('2d')
    if (!g) return
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const plotW = w - L - R, plotH = H - T - B, plotBottom = T + plotH
    const xOf = (t: number) => L + ((t - viewStart) / span) * plotW
    const included = rows.map((r, i) => ({ r, i })).filter(x => !excluded.has(x.i))
    const bpms = included.map(x => x.r.bpm)
    const lo0 = bpms.length ? Math.min(...bpms) : 90, hi0 = bpms.length ? Math.max(...bpms) : 200
    const yMin = Math.floor((lo0 - Math.max(6, (hi0 - lo0) * .1)) / 5) * 5
    const yMax = Math.ceil((hi0 + Math.max(6, (hi0 - lo0) * .1)) / 5) * 5
    const yOf = (bpm: number) => T + ((yMax - bpm) / Math.max(10, yMax - yMin)) * (plotH - 10) + 4

    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#17171f'); bg.addColorStop(.55, '#14141b'); bg.addColorStop(1, '#111116')
    g.fillStyle = bg; g.fillRect(0, 0, w, H)
    // Plot frame
    g.fillStyle = 'rgba(77,216,255,0.018)'; g.fillRect(L, T, plotW, plotH)
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1; g.strokeRect(L + .5, T + .5, plotW - 1, plotH - 1)

    // Time grid + labels
    const step = niceTimeStep(span)
    g.font = '11px ui-monospace, SFMono-Regular, Consolas, monospace'; g.textBaseline = 'top'
    for (let t = Math.ceil(viewStart / step) * step; t <= viewEnd; t += step) {
      const x = xOf(t)
      g.strokeStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.moveTo(x + .5, T); g.lineTo(x + .5, plotBottom); g.stroke()
      g.fillStyle = 'rgba(255,255,255,0.46)'; g.textAlign = 'center'; g.fillText(axisTime(t), x, plotBottom + 9)
    }
    // BPM grid + labels
    const range = yMax - yMin
    const bpmStep = range <= 30 ? 5 : range <= 70 ? 10 : range <= 120 ? 20 : 40
    for (let b = Math.ceil(yMin / bpmStep) * bpmStep; b <= yMax; b += bpmStep) {
      const y = yOf(b)
      g.strokeStyle = 'rgba(255,255,255,0.065)'; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(L, y + .5); g.lineTo(L + plotW, y + .5); g.stroke(); g.setLineDash([])
      g.fillStyle = 'rgba(255,255,255,0.46)'; g.textAlign = 'right'; g.fillText(String(b), L - 8, y - 6)
    }
    g.save(); g.translate(12, T + plotH / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.32)'; g.font = '10px sans-serif'; g.fillText(tNow('timing.lab_chart_axis_bpm', 'INTEGER BPM'), 0, 0); g.restore()

    // Low-alpha waveform silhouette behind the tempo curve.
    if (buffer) {
      const ch0 = buffer.getChannelData(0), ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0
      const mid = T + plotH * .72, maxA = plotH * .19
      const grad = g.createLinearGradient(0, mid - maxA, 0, mid + maxA)
      grad.addColorStop(0, 'rgba(77,216,255,0.07)'); grad.addColorStop(.5, 'rgba(77,216,255,0.24)'); grad.addColorStop(1, 'rgba(77,216,255,0.07)')
      g.fillStyle = grad; g.beginPath()
      for (let x = 0; x < plotW; x++) {
        const ta = viewStart + (x / plotW) * span, tb = viewStart + ((x + 1) / plotW) * span
        const ia = Math.max(0, Math.floor(ta / 1000 * buffer.sampleRate)), ib = Math.min(buffer.length - 1, Math.ceil(tb / 1000 * buffer.sampleRate))
        const stride = Math.max(1, Math.floor((ib - ia) / 80)); let peak = 0
        for (let k = ia; k <= ib; k += stride) peak = Math.max(peak, Math.abs((ch0[k] + ch1[k]) * .5))
        const hgt = Math.pow(peak, .72) * maxA
        g.rect(L + x, mid - hgt, 1, Math.max(1, hgt * 2))
      }
      g.fill()
    }

    // Tempo step curve (included redlines only).
    if (included.length) {
      type Piece = { a: number; b: number; bpm: number }
      const pieces: Piece[] = []
      for (let k = 0; k < included.length; k++) {
        const cur = included[k], next = included[k + 1]
        const a = Math.max(viewStart, cur.r.offset_ms), b = Math.min(viewEnd, next ? next.r.offset_ms : viewEnd)
        if (b > a) pieces.push({ a, b, bpm: cur.r.bpm })
      }
      if (pieces.length) {
        // Area fill to bottom.
        const fill = g.createLinearGradient(0, T, 0, plotBottom)
        fill.addColorStop(0, 'rgba(77,216,255,0.16)'); fill.addColorStop(.65, 'rgba(77,216,255,0.04)'); fill.addColorStop(1, 'rgba(77,216,255,0)')
        g.beginPath(); g.moveTo(xOf(pieces[0].a), plotBottom)
        for (const p of pieces) { const y = yOf(p.bpm); g.lineTo(xOf(p.a), y); g.lineTo(xOf(p.b), y) }
        g.lineTo(xOf(pieces[pieces.length - 1].b), plotBottom); g.closePath(); g.fillStyle = fill; g.fill()
        // Glow line.
        g.save(); g.shadowColor = 'rgba(77,216,255,0.75)'; g.shadowBlur = 8; g.strokeStyle = '#4dd8ff'; g.lineWidth = 2.2; g.lineJoin = 'miter'
        g.beginPath()
        for (let k = 0; k < pieces.length; k++) { const p = pieces[k], y = yOf(p.bpm); if (k === 0) g.moveTo(xOf(p.a), y); else g.lineTo(xOf(p.a), y); g.lineTo(xOf(p.b), y) }
        g.stroke(); g.restore()
      }
      // Selected segment band.
      if (selected != null && selected < rows.length && !excluded.has(selected)) {
        const r = rows[selected]
        const next = rows.slice(selected + 1).find((_, j) => !excluded.has(selected + 1 + j))
        const a = Math.max(viewStart, r.offset_ms), b = Math.min(viewEnd, next ? next.offset_ms : viewEnd)
        if (b > a) { g.fillStyle = 'rgba(230,67,125,0.12)'; g.fillRect(xOf(a), T, xOf(b) - xOf(a), plotH) }
      }
    }

    // Redline markers, color-coded by confidence grade.
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]; if (r.offset_ms < viewStart || r.offset_ms > viewEnd) continue
      const x = xOf(r.offset_ms), grade = gradeTimingLine(r, excluded.has(i)), color = GRADE_COLOR[grade]
      const isSel = selected === i
      g.save()
      g.strokeStyle = isSel ? '#f472b6' : color; g.globalAlpha = excluded.has(i) ? .42 : isSel ? 1 : .72; g.lineWidth = isSel ? 2.6 : 1.15
      if (excluded.has(i)) g.setLineDash([4, 4])
      g.beginPath(); g.moveTo(x + .5, T); g.lineTo(x + .5, plotBottom); g.stroke()
      g.setLineDash([])
      if (isSel) {
        const y = yOf(r.bpm)
        g.globalAlpha = 1; g.shadowColor = '#e6437d'; g.shadowBlur = 12
        g.fillStyle = '#16161d'; g.beginPath(); g.arc(x, y, 6.5, 0, Math.PI * 2); g.fill()
        g.strokeStyle = '#f472b6'; g.lineWidth = 2.4; g.stroke()
        g.fillStyle = '#f9a8d4'; g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill()
        g.shadowBlur = 0
        const label = `${r.bpm} BPM  ${shortTime(r.offset_ms)}`
        g.font = '700 11px ui-monospace, SFMono-Regular, Consolas, monospace'
        const tw = g.measureText(label).width + 16, lx = Math.max(L + 2, Math.min(x - tw / 2, w - R - tw - 2))
        g.fillStyle = '#e6437d'; g.beginPath(); g.roundRect(lx, 3, tw, 18, 4); g.fill()
        g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(label, lx + 8, 12.5)
      } else if (!excluded.has(i)) {
        g.globalAlpha = .95; g.fillStyle = color; g.beginPath(); g.moveTo(x, T); g.lineTo(x - 3, T - 5); g.lineTo(x + 3, T - 5); g.closePath(); g.fill()
      }
      g.restore()
    }
    g.fillStyle = 'rgba(255,255,255,0.38)'; g.font = '10px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'
    g.fillText(tNow('timing.lab_chart_hint', 'CANDIDATE REDLINES  ·  CLICK ONE TO REVIEW'), L + 1, H - 4)
    g.textAlign = 'right'; g.fillText(tNow('timing.lab_chart_active', '{active} ACTIVE / {total} PROPOSED', { active: included.length, total: rows.length }), w - R, H - 4)
  }, [rows, excluded, selected, buffer, viewStart, viewEnd, span, w, lang])

  const px = L + ((currentMs - viewStart) / span) * (w - L - R)
  const inView = currentMs >= viewStart && currentMs <= viewEnd
  return (
    <div ref={boxRef} className="relative w-full select-none" data-testid="timing-overview" style={{ height: H }}>
      <canvas ref={cvRef} data-testid="timing-overview-canvas" aria-label={t('timing.lab_chart_aria', 'Waveform, tempo changes and candidate redlines')}
        style={{ width: '100%', height: H, display: 'block', borderRadius: 10, cursor: 'crosshair' }}
        onClick={e => {
          const rect = e.currentTarget.getBoundingClientRect()
          const x = (e.clientX - rect.left) * (w / rect.width)
          const t = viewStart + ((x - L) / Math.max(1, w - L - R)) * span
          let best = -1, bd = Infinity
          rows.forEach((r, i) => { if (r.offset_ms < viewStart || r.offset_ms > viewEnd) return; const d = Math.abs(r.offset_ms - t); if (d < bd) { bd = d; best = i } })
          if (best >= 0) onPick(best)
        }} />
      {inView && <div data-testid="timing-overview-playhead" className="pointer-events-none absolute z-10 top-[24px]" style={{ left: px, height: H - T - B, width: 0, borderLeft: '1px solid rgba(250,204,21,.9)', boxShadow: '0 0 6px rgba(250,204,21,.55)' }}>
        <div className="absolute -left-[5px] -top-[5px] h-[9px] w-[9px] rotate-45 bg-yellow-300 shadow-[0_0_8px_rgba(250,204,21,.8)]" />
      </div>}
    </div>
  )
}
