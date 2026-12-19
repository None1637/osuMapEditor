// v678: 自动扫描假 220 BPM 红线回归 — 半速→逐拍切换时不插入不存在的子拍；v682整理后真实 Electron 结果 23 条且尾部连续 180。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const py = read('python_timing/osu_timing/beats.py')
assert.match(py, /dense_interval_ratio: float = 0\.6/)
assert.match(py, /sparse_gap = d\[i\] >= dense_interval_ratio \* local/)
assert.match(py, /ms\[i\] = 2 if local >= configured_sparse and sparse_gap else 1/)
assert.ok(py.includes('v678: At a half-time'))

// A synthetic transition: five sparse gaps, three already-every-beat raw gaps, then sparse again.
// The old local-median-only rule inserted synthetic points at 3.465/3.795s; the guarded expansion must not.
const code = [
  'import numpy as np, json',
  'from osu_timing.beats import expand_unit_beats',
  'raw=np.array([0.,.66,1.32,1.98,2.64,3.30,3.63,3.96,4.62,5.28])',
  'o=expand_unit_beats(raw,np.ones(len(raw)))',
  'print(json.dumps({"unit":[float(x) for x in o.unit_times],"synthetic":[float(x) for x,q in zip(o.unit_times,o.unit_observed) if q==0]}))',
].join('\n')
const env = { ...process.env, PYTHONPATH: path.join(root, 'python_timing'), PYTHONIOENCODING: 'utf-8' }
const out = execFileSync('python', ['-c', code], { cwd: root, env, encoding: 'utf8' }).trim()
const got = JSON.parse(out)
assert.equal(got.synthetic.length, 6, `expected 6 sparse-gap midpoints, got ${JSON.stringify(got.synthetic)}`)
assert.ok(got.synthetic.every(t => t < 3.30 || t > 3.63), `dense transition still got synthetic sub-beats: ${JSON.stringify(got.synthetic)}`)
assert.ok(got.synthetic.some(t => Math.abs(t - 0.33) < 1e-9), 'normal half-time midpoint must still be inserted')
assert.deepEqual(got.unit.filter(t => t >= 3.30 && t <= 3.96), [3.3, 3.63, 3.96], 'every-beat raw peaks should stay one observation per beat')

// Real Electron run at the reporter's settings (Auto scan + Fewer lines): 23 candidates, no 07:26.535/220 line,
// and the tail continues at 05:47.893 / 180 BPM through the end of the song.
const last = JSON.parse(read('verifier/v678/last-run.json'))
assert.equal(last.rows, 23)
assert.equal(last.bogus220Present, false)
assert.ok(last.tail.at(-1).includes('05:47.893') && last.tail.at(-1).includes('180'))
assert.ok(last.tail.join(' ').includes('169') || last.tail.join(' ').includes('93'), 'preceding transition candidates should remain visible for review')

// Balanced seeded run still yields 39 candidates but with the corrected integer BPM sequence.
const expected = JSON.parse(read('verifier/v672/expected-bpms.json'))
assert.equal(expected.length, 39)
assert.equal(expected[5], 191); assert.equal(expected[6], 188)
assert.ok(!expected.slice(0, 7).includes(192) && !expected.slice(0, 7).includes(190), 'old transition-inflated BPMs should be gone from the early transition segment')
for (const [name, min] of [['v678-auto-conservative-zh-CN.png', 200000], ['v678-auto-conservative-full-zh-CN.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log('V678_CHECK_PASSED dense-transition guard + 23 auto candidates + continuous 180 tail + 39 seeded')
