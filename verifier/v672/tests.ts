// v672: Timing Lab 纯函数测试（esbuild 打包到 Node 运行）。
import {
  encodeTimingWavBase64, makeTimingSource, consumeTimingStream, TIMING_DEFAULTS,
  type TimingAnalyzeResult, type TimingProgress, type TimingRedLine,
} from '@/osu/timingClient'
import {
  applyPreview, gradeTimingLine, nextTimingSensitivity, summarizeTiming, toApplyPoints,
} from '@/osu/timingLab'
import assert from 'node:assert/strict'

const rows: TimingRedLine[] = [
  { offset_ms: 1000, bpm: 178, rms_ms: 10, p90_ms: 20, beats: 30, warning: null },
  { offset_ms: 5000, bpm: 178, rms_ms: 35, p90_ms: 45, beats: 20, warning: null },
  { offset_ms: 9000, bpm: 164, rms_ms: 60, p90_ms: 100, beats: 10, warning: 'DP split candidate' },
  { offset_ms: 13000, bpm: 164, rms_ms: 8, p90_ms: 12, beats: 15, warning: 'low confidence; inspect/refine' },
]
assert.equal(gradeTimingLine(rows[0]), 'good')
assert.equal(gradeTimingLine(rows[1]), 'watch')
assert.equal(gradeTimingLine(rows[2]), 'review')
assert.equal(gradeTimingLine(rows[3]), 'review')
assert.equal(gradeTimingLine(rows[0], true), 'excluded')
const s0 = summarizeTiming(rows, new Set())
assert.equal(s0.included, 4); assert.equal(s0.good, 1); assert.equal(s0.watch, 1); assert.equal(s0.review, 2)
assert.deepEqual(s0.reviewIndices, [2, 3]); assert.equal(s0.bestBpm, 178); assert.equal(s0.minBpm, 164); assert.equal(s0.maxBpm, 178)
assert.ok(s0.weightedRms && Math.abs(s0.weightedRms - Math.sqrt((30 * 100 + 20 * 1225 + 10 * 3600 + 15 * 64) / 75)) < 1e-9)
const s1 = summarizeTiming(rows, new Set([2, 3]))
assert.equal(s1.included, 2); assert.equal(s1.excluded, 2); assert.equal(s1.review, 0); assert.equal(s1.bestBpm, 178)

assert.deepEqual(toApplyPoints(rows, new Set([1])), [
  { time: 1000, bpm: 178, meter: 4 }, { time: 9000, bpm: 164, meter: 4 }, { time: 13000, bpm: 164, meter: 4 },
])
assert.deepEqual(toApplyPoints(rows, new Set(), { startMs: 4000, endMs: 10000 }), [
  { time: 5000, bpm: 178, meter: 4 }, { time: 9000, bpm: 164, meter: 4 },
])
assert.deepEqual(applyPreview(2, rows, new Set([1]), null), { replaced: 2, inserted: 3, delta: 1 })
assert.deepEqual(applyPreview(2, rows, new Set([1]), { startMs: 4000, endMs: 10000 }), { replaced: 2, inserted: 1, delta: -1 })
assert.deepEqual(nextTimingSensitivity('conservative'), { splitP90: 60, splitPenalty: 50000 })
assert.deepEqual(nextTimingSensitivity('balanced'), { splitP90: 45, splitPenalty: 30000 })
assert.deepEqual(nextTimingSensitivity('sensitive'), { splitP90: 35, splitPenalty: 20000 })
assert.equal(TIMING_DEFAULTS.mode, 'refine'); assert.equal(TIMING_DEFAULTS.split, true); assert.equal(TIMING_DEFAULTS.tuneBpm, false)

assert.deepEqual(makeTimingSource({ serverRoot: 'songs', serverRel: 'folder', name: 'x' }, 'song.mp3'),
  { root: 'songs', folderRel: 'folder', filename: 'song.mp3' })
assert.deepEqual(makeTimingSource({ serverAbs: 'D:\\Map Folder' }, 'song.mp3'),
  { root: 'external', folderRel: '', folderAbs: 'D:\\Map Folder', filename: 'song.mp3' })
assert.equal(makeTimingSource({ name: 'native-handle' }, 'song.mp3'), undefined)

// NDJSON parser handles progress lines split across arbitrary chunks + final result.
{
  const final: TimingAnalyzeResult = {
    format: 'osu-timing-measurement/v1', analysis: { model: 'final0', duration: 10, raw_peaks: 5, unit_beats: 8, synthetic_beats: 2 },
    settings: {}, redlines: rows,
  }
  const raw = [
    JSON.stringify({ type: 'stage', stage: 'features', progress: 8, title: 'Extract' }) + '\n',
    JSON.stringify({ type: 'stage', stage: 'segment', progress: 66, title: 'DP' }) + '\n',
    JSON.stringify({ type: 'result', result: final }) + '\n',
  ].join('')
  const bytes = new TextEncoder().encode(raw)
  const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes.slice(0, 17)); c.enqueue(bytes.slice(17, 83)); c.enqueue(bytes.slice(83)); c.close() } })
  const seen: TimingProgress[] = []
  const got = await consumeTimingStream(stream, p => seen.push(p))
  assert.equal(got.redlines.length, 4); assert.equal(got.redlines[2].bpm, 164)
  assert.deepEqual(seen.map(x => x.stage), ['features', 'segment']); assert.equal(seen[1].progress, 66)
  const bad = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode(JSON.stringify({ type: 'error', message: 'boom' }) + '\n')); c.close() } })
  await assert.rejects(() => consumeTimingStream(bad, () => {}), /boom/)
}

// WAV fallback: 44-byte RIFF header, mono PCM16 at target rate.
{
  const sr = 44100, n = 4410
  const samples = new Float32Array(n)
  for (let i = 0; i < n; i++) samples[i] = Math.sin(2 * Math.PI * 440 * i / sr) * .5
  const fake = { sampleRate: sr, numberOfChannels: 1, length: n, getChannelData: () => samples }
  const b64 = encodeTimingWavBase64(fake, 22050)
  const buf = Buffer.from(b64, 'base64')
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF'); assert.equal(buf.toString('ascii', 8, 12), 'WAVE')
  assert.equal(buf.readUInt32LE(24), 22050); assert.equal(buf.readUInt16LE(22), 1); assert.equal(buf.readUInt16LE(34), 16)
  const outN = Math.floor(n / 2)
  assert.equal(buf.length, 44 + outN * 2); assert.equal(buf.readUInt32LE(40), outN * 2)
  const pcm = buf.readInt16LE(44); assert.ok(pcm > -32768 && pcm < 32768)
}
console.log('V672_PURE_PASSED grade/summary/range/wav/ndjson')
