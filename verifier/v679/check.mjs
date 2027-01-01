// v679: 可调 BPM 上下限 — 静态控件/校验检查 + 真实 Electron 150–200 收窄结果与非法输入保护。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const dlg = read('src/components/BpmDetectDialog.tsx')
const dict = read('src/i18n/dicts/zh-CN/timing.ts')

for (const id of ['timing-bpm-bounds', 'timing-min-bpm', 'timing-max-bpm', 'timing-bpm-error']) assert.ok(dlg.includes(id), `missing ${id}`)
assert.match(dlg, /type="number" inputMode="numeric" min=\{40\} max=\{300\} step=\{1\} value=\{bpmDraft\.min\}/)
assert.match(dlg, /type="number" inputMode="numeric" min=\{40\} max=\{400\} step=\{1\} value=\{bpmDraft\.max\}/)
assert.ok(dlg.includes("disabled={!boundsValid}"), 'v734: 运行中也允许改选项并重新开始分析')
assert.ok(dlg.includes('minBpmDraft <= maxBpmDraft'), 'min<=max validation missing')
assert.ok(dlg.includes("lo >= 40 && lo <= 300 && hi >= 40 && hi <= 400"), 'bounds limits missing')
assert.ok(dlg.includes('setOptions(o => ({ ...o, minBpm: lo, maxBpm: hi }))'), 'valid edits must flow into analysis options')
assert.ok(dlg.includes('Invalid/empty drafts never reach options'))
assert.ok(!dlg.includes('>{effective.minBpm}–{effective.maxBpm}</span>'), 'old read-only range display should be gone')
for (const token of ["'timing.lab_bpm_bounds_hint'", "'timing.lab_bpm_min_label'", "'timing.lab_bpm_max_label'", "'timing.lab_bpm_invalid'"]) {
  assert.ok(dlg.includes(token), `missing i18n call ${token}`)
  assert.ok(dict.includes(token.slice(1, -1)), `missing zh-CN key ${token}`)
}

const last = JSON.parse(read('verifier/v679/last-run.json'))
assert.equal(last.rows, 19)
assert.equal(last.min, '150'); assert.equal(last.max, '200')
assert.equal(last.bpms.length, 19)
assert.ok(last.bpms.every(n => Number.isInteger(n) && n >= 150 && n <= 200), 'analyzed BPMs must stay in chosen range')
assert.equal(Math.max(...last.bpms), 200, 'upper boundary BPM should still be reachable after consolidation')
assert.equal(last.invalidGuard, true); assert.equal(last.restored, true)
for (const [name, min] of [['v679-bpm-bounds-zh-CN.png', 200000], ['v679-bpm-bounds-invalid-zh-CN.png', 200000], ['v679-bpm-bounds-full-zh-CN.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log('V679_CHECK_PASSED editable min/max BPM + validation + 19 consolidated bounded candidates (150–200) + screenshots')
