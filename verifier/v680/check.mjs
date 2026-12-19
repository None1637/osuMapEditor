// v680: 恒速曲误分裂回归 — 自适应半速/逐拍重建 + 恒速单一 BPM 优先；并以用户给出的232 BPM曲验证。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const beats = read('python_timing/osu_timing/beats.py')
const segment = read('python_timing/osu_timing/segment.py')
assert.ok(beats.includes('configured_sparse = min(configured_sparse, m * 0.6)'))
assert.ok(beats.includes('ms[i] = 2 if local >= configured_sparse and sparse_gap else 1'))
assert.ok(beats.includes('mad_ratio <= 0.08 and main_share >= 0.65'))
assert.ok(segment.includes('def detect_constant_tempo'))
assert.ok(segment.includes('constant = detect_constant_tempo(obs, min_bpm=min_bpm, max_bpm=max_bpm)'))
assert.ok(segment.includes('if constant is not None:\n        return [constant]'))
assert.ok(segment.includes('all(r.bpm == constant.bpm for r in initial)'))

// Pure Python regressions.
const code = [
  'import json, numpy as np',
  'from osu_timing.beats import expand_unit_beats, BeatObservations',
  'from osu_timing.segment import detect_constant_tempo',
  '# 10 half-time gaps, 10 every-beat gaps, 10 half-time gaps: old fixed threshold left these unnormalized.',
  'gaps=np.array([.517]*10+[.259]*10+[.517]*10)',
  'raw=np.r_[0,np.cumsum(gaps)]',
  'o=expand_unit_beats(raw,np.ones(len(raw)))',
  '# jittered constant 232 BPM pulse train',
  'rng=np.random.default_rng(0)',
  't=np.arange(0,60,60/232); t=t+rng.normal(0,.010,len(t)); t=t[t>0]',
  'obs=BeatObservations(50,t,np.ones(len(t)),t,np.ones(len(t)),np.ones(len(t),int))',
  'c=detect_constant_tempo(obs,min_bpm=40,max_bpm=300)',
  '# genuinely variable pulse train should NOT be forced to constant',
  'u=np.r_[np.arange(0,30,60/120),30+np.arange(0,30,60/165)]',
  'obs2=BeatObservations(50,u,np.ones(len(u)),u,np.ones(len(u)),np.ones(len(u),int))',
  'c2=detect_constant_tempo(obs2,min_bpm=40,max_bpm=300)',
  'print(json.dumps({"unit":len(o.unit_times),"synthetic":int((o.unit_observed==0).sum()),"minGapMs":float(np.diff(o.unit_times).min()*1000),"maxGapMs":float(np.diff(o.unit_times).max()*1000),"constant":c.to_dict() if c else None,"variable":c2.bpm if c2 else None}))',
].join('\n')
const env = { ...process.env, PYTHONPATH: path.join(root, 'python_timing'), PYTHONIOENCODING: 'utf-8' }
const got = JSON.parse(execFileSync('python', ['-c', code], { cwd: root, env, encoding: 'utf8' }).trim())
assert.equal(got.synthetic, 20, 'all 20 half-time gaps need midpoint interpolation')
assert.ok(got.minGapMs > 258 && got.maxGapMs < 259.5, `normalized gaps should all be ~258.5ms, got ${got.minGapMs}..${got.maxGapMs}`)
assert.equal(got.constant.bpm, 232)
assert.equal(got.constant.warning, null)
assert.ok(got.constant.rms_ms < 20)
assert.equal(got.variable, null, 'variable tempo must not be forced to constant')

// Tune-safe defaults must cover both slow ballads and fast songs like the reported 232 BPM track.
const client = read('src/osu/timingClient.ts'); const core = read('server/timingCore.mjs')
assert.ok(client.includes('minBpm: 40, maxBpm: 300')); assert.ok(core.includes('minBpm: 40, maxBpm: 300'))
assert.match(read('python_timing/osu_timing/cli.py'), /--min-bpm[^\n]*default=40/)
assert.match(read('python_timing/osu_timing/cli.py'), /--max-bpm[^\n]*default=300/)

// Real Electron report: Refine on the two-seed 232 map stays 2; Auto+Balanced becomes ONE 232 BPM redline.
const last = JSON.parse(read('verifier/v680/last-run.json'))
assert.equal(last.seedCount, 2); assert.equal(last.autoRows, 1)
assert.ok(last.row.includes('00:00.063') && last.row.includes('232'))
assert.deepEqual(last.defaultRange, ['40', '300'])
for (const [name, min] of [['v680-constant-232-zh-CN.png', 100000], ['v680-constant-232-full-zh-CN.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log('V680_CHECK_PASSED adaptive octave + constant-tempo detector + one 232 BPM redline + variable guard')
