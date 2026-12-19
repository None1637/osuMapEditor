// v681: Crystal Gravity结尾变速 — 防止恒速快路径误吞真正变速；半速阈值覆盖210 BPM尾巴；细化不把210抖动拆碎。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const segment = read('python_timing/osu_timing/segment.py')
const beats = read('python_timing/osu_timing/beats.py')
const core = read('server/timingCore.mjs')
const worker = read('python_timing/osu_timing/worker.py')
const cli = read('python_timing/osu_timing/cli.py')
assert.ok(segment.includes('worst_block > min(70.0, 0.25 * period)'))
assert.ok(segment.includes('real tempo change in the last 15–25%'))
assert.ok(segment.includes('seed_beats / total_beats >= 0.6'))
assert.ok(segment.includes('bpm_tolerance = max(2, int(round(line.bpm * 0.05)))'))
assert.ok(beats.includes('sparse_ratio: float = 0.56'))
assert.ok(core.includes('sparseRatio: 0.56'))
assert.ok(worker.includes('sparse_ratio", 0.56'))
assert.ok(cli.includes('--sparse-ratio", type=float, default=0.56'))

const last = JSON.parse(read('verifier/v681/last-run.json'))
assert.deepEqual(last.refineRows.map(r => Number(r.match(/\n(\d+)\nBPM\n/)?.[1])), [178,89,178,194,210])
assert.equal(last.refineRows.length, 5)
assert.ok(last.refineRows[3].includes('09:38.541') && last.refineRows[3].includes('194'))
assert.ok(last.refineRows[4].includes('10:37.928') && last.refineRows[4].includes('210'))
assert.ok(last.autoRows > 5, 'constant fast path must not collapse a genuinely variable song to one 178 line')
assert.ok(last.autoBpms.includes(194) && last.autoBpms.includes(210))
for (const [name, min] of [['v681-crystal-refine-zh-CN.png', 120000], ['v681-crystal-refine-full-zh-CN.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log('V681_CHECK_PASSED local-block constant guard + 210 half-time tail + five mapped tempos with ending 194/210')
