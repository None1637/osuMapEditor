// v672: Timing Lab 集成验证 — 纯函数、源码接线、vendored Python/model、Node bridge、截图产物。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeTimingOptions, resolveAudioPath, createTimingHandler } from '../../server/timingCore.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')

// A. Pure TS model/client tests.
execFileSync(process.execPath, [path.join(root, 'node_modules/esbuild/bin/esbuild'), 'verifier/v672/tests.ts', '--bundle', '--format=esm', '--platform=node', '--outfile=verifier/v672/.tests.mjs', '--log-level=error', '--alias:@=./src'], { cwd: root, stdio: 'pipe' })
const pure = execFileSync(process.execPath, ['verifier/v672/.tests.mjs'], { cwd: root, encoding: 'utf8' })
assert.match(pure, /V672_PURE_PASSED/)

// B. Server bridge options whitelist + path confinement.
const opt = normalizeTimingOptions({ mode: 'refine', splitP90: 52, splitPenalty: 'bad', tuneBpm: true, lambda: 999999 })
assert.equal(opt.mode, 'refine'); assert.equal(opt.splitP90, 52); assert.equal(opt.splitPenalty, 30000); assert.equal(opt.lambda, 500000); assert.equal(opt.tuneBpm, true)
assert.equal(normalizeTimingOptions({ mode: 'drop-table' }).mode, 'refine')
const roots = { songs: path.join(root, 'verifier/v672'), skin: null, external: null }
const audio = await resolveAudioPath({ root: 'songs', folderRel: '', filename: 'expected-bpms.json' }, () => roots)
assert.equal(audio, path.join(root, 'verifier/v672/expected-bpms.json'))
assert.equal(await resolveAudioPath({ root: 'songs', folderRel: '', filename: '../../../package.json' }, () => roots), null)
assert.equal(await resolveAudioPath({ root: 'songs', folderRel: '', filename: '/etc/passwd' }, () => roots), null)

// Health endpoint of shared handler (fake response object).
{
  const h = createTimingHandler({ appRoot: root, getRoots: () => roots })
  let body = '', status = 0, headers = {}
  const res = { set statusCode(v) { status = v }, get statusCode() { return status }, setHeader(k, v) { headers[k] = v }, end(b) { body = String(b) } }
  assert.equal(await h({ method: 'GET', url: '/api/timing/health' }, res, undefined), true)
  const health = JSON.parse(body)
  assert.equal(status, 200); assert.equal(health.ok, true); assert.equal(health.modelPresent, true); assert.match(health.engine, /final0/)
  assert.ok(fs.statSync(path.join(root, 'models/final0.ckpt')).size > 80_000_000)
}

// C. Source wiring: the new dialog uses the Python/NDJSON engine and never instantiates old worker.
const dlg = read('src/components/BpmDetectDialog.tsx')
for (const id of ['bpm-detect-dialog', 'bpm-detect-progress', 'bpm-detect-error', 'bpm-detect-apply', 'timing-candidate-list', 'timing-candidate-row-', 'timing-inspector', 'timing-audition', 'timing-run', 'timing-mode-refine', 'timing-mode-auto', 'timing-split', 'timing-tune-bpm']) assert.ok(dlg.includes(id), `missing test hook ${id}`)
assert.match(dlg, /runTimingAnalysis\(request/); assert.match(dlg, /TimingOverview/); assert.match(dlg, /toApplyPoints\(result\.redlines, excluded, range\)/)
assert.match(dlg, /applyDetectedTiming\(points, range \?\? undefined\)/)
assert.ok(!dlg.includes("bpmDetectWorker"), 'old DSP worker must not be instantiated by the dialog')
assert.ok(!dlg.includes("from '@/osu/bpmDetect'"), 'old bpmDetect pipeline must not be imported by the dialog')
for (const token of ['/api/timing/analyze', 'consumeTimingStream', 'makeTimingSource', 'encodeTimingWavBase64']) assert.ok(read('src/osu/timingClient.ts').includes(token), `timingClient missing ${token}`)
const overview = read('src/components/TimingOverview.tsx')
for (const token of ['INTEGER BPM', 'CANDIDATE REDLINES', 'fillRect', 'roundRect', 'data-testid="timing-overview"', 'data-testid="timing-overview-canvas"']) assert.ok(overview.includes(token), `overview missing ${token}`)
const main = read('electron/main.cjs')
assert.ok(main.includes('/api/timing/') && main.includes('createTimingHandler') && main.includes('server/timingCore.mjs'))
assert.ok(read('vite.config.ts').includes('/api/timing/') && read('vite.config.ts').includes('createTimingHandler'))
const core = read('server/timingCore.mjs')
for (const token of ["'osu_timing.worker'", 'application/x-ndjson', 'application/octet-stream', 'normalizeTimingOptions', 'resolveAudioPath', 'timing_cache']) assert.ok(core.includes(token), `timingCore missing ${token}`)
for (const f of ['worker.py', 'audio.py', 'beats.py', 'segment.py', 'osu.py']) assert.ok(fs.existsSync(path.join(root, 'python_timing/osu_timing', f)), `missing vendored python ${f}`)
assert.ok(fs.readFileSync(path.join(root, 'python_timing/osu_timing/worker.py'), 'utf8').includes('"type": "result"'))

// D. Screenshot artifacts from real Electron CDP run.
for (const [name, min] of [['v672-timing-lab.png', 200000], ['v672-timing-lab-review.png', 200000], ['v672-timing-lab-confirm.png', 200000], ['v672-timing-lab-full.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing screenshot ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small: ${size}`)
  const png = fs.readFileSync(f); assert.equal(png.toString('ascii', 1, 4), 'PNG')
}
console.log('V672_CHECK_PASSED pure+bridge+wiring+vendored-engine+screenshots')
