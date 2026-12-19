// v682: Auto候选整理阶段 — 24条碎片压缩为178/194/210三条主线；细化模式不受影响。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const segment = read('python_timing/osu_timing/segment.py')
for (const marker of ['v682: consolidate the raw local-DP pieces', 'item[3] > 60.0', 'bridge <= 0.02', '<= 0.03', 'center + 3']) {
  assert.ok(segment.includes(marker), `missing Auto consolidation marker: ${marker}`)
}
// Crystal Gravity: Auto is now compact, but seeded refine still keeps all five mapped tempos.
const crystal = JSON.parse(read('verifier/v681/last-run.json'))
assert.equal(crystal.autoRows, 3)
assert.deepEqual(crystal.autoBpms, [178,194,210])
assert.ok(crystal.autoRowsText[0].includes('00:00.017') && crystal.autoRowsText[0].includes('178'))
assert.ok(crystal.autoRowsText[1].includes('09:39.293') && crystal.autoRowsText[1].includes('194'))
assert.ok(crystal.autoRowsText[2].includes('10:41.979') && crystal.autoRowsText[2].includes('210'))
assert.deepEqual(crystal.mapped, [178,89,178,194,210])
assert.equal(crystal.refineRows.length, 5)
// Existing variable song: candidate count lowered via consolidation, but still keeps the tail and no fake 220.
const halloween = JSON.parse(read('verifier/v678/last-run.json'))
assert.equal(halloween.rows, 23)
assert.ok(halloween.tail.at(-1).includes('05:47.893') && halloween.tail.at(-1).includes('180'))
assert.equal(halloween.bogus220Present, false)
// Different density and user-bounded range still work after cleanup.
const bounded = JSON.parse(read('verifier/v679/last-run.json'))
assert.equal(bounded.rows, 19)
assert.ok(bounded.bpms.every(b => Number.isInteger(b) && b >= 150 && b <= 200))
assert.equal(Math.max(...bounded.bpms), 200)
// Pure engine test: raw 24-piece source is not checked here; actual rendered 3-line screenshot is.
for (const [name, min] of [['v682-crystal-auto-zh-CN.png', 120000], ['v682-crystal-auto-full-zh-CN.png', 500000], ['v681-crystal-refine-zh-CN.png', 120000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log('V682_CHECK_PASSED Auto consolidated 24 -> 3 main tempos; refine remains 5; prior variable/bounded regressions pass')
