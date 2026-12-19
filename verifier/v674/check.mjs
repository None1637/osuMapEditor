// v674: Timing Lab 配色回归原编辑器 — 中性炭黑/紫灰面板、原粉色主操作、编辑器青色数据线。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const dialog = read('src/components/BpmDetectDialog.tsx')
const overview = read('src/components/TimingOverview.tsx')
const host = read('src/components/DraggableDialog.tsx')

// A. Surfaces match existing DraggableDialog / editor palette exactly.
assert.ok(host.includes('bg-[#1b1b24]') && host.includes('bg-[#252532]'))
for (const token of ['bg-[#1b1b24]', 'bg-[#20202b]', 'bg-[#16161d]', 'bg-[#101016]', 'bg-[#2c2c38]', 'hover:bg-[#3c3c4c]', 'hover:bg-[#f0558e]']) assert.ok(dialog.includes(token), `dialog missing palette token ${token}`)
assert.ok(dialog.includes('ring-1 ring-white/10'))
const oldNavy = ['#0a111d', '#0c1625', '#091321', '#0b1321', '#0c1524', '#0d1829', '#22d3ee', '148,163,184']
for (const old of oldNavy) {
  assert.ok(!dialog.includes(old), `dialog still has old blue value ${old}`)
  assert.ok(!overview.includes(old), `overview still has old blue value ${old}`)
}
for (const [name, text] of [['dialog', dialog], ['overview', overview]]) {
  assert.ok(!/(?:bg|text|border|ring)-(?:slate|sky|blue)-[0-9]/.test(text), `${name} still uses blue-tinted Tailwind palette`)
}
// Dialog root must be 2-char neutral charcoal, not blue navy.
assert.match(dialog, /data-testid="bpm-detect-dialog"[^>]*bg-\[#1b1b24\]/)
assert.ok(overview.includes("bg.addColorStop(0, '#17171f')") && overview.includes("bg.addColorStop(.55, '#14141b')") && overview.includes("bg.addColorStop(1, '#111116')"))
assert.ok(overview.includes('rgba(255,255,255,0.46)') && overview.includes('rgba(255,255,255,0.07)'), 'canvas grid/labels should be neutral white alpha')

// B. Original editor primary pink for actions + selected states; cyan kept only for data/telemetry.
assert.ok((dialog.match(/bg-\[#e6437d\]/g) || []).length >= 3, 'run/apply/selected should use original primary #e6437d')
assert.ok(dialog.includes('hover:bg-[#f0558e]') && dialog.includes('rgba(230,67,125,.35)'))
assert.ok(dialog.includes("sel ? 'border-[#e6437d]/50 bg-[#e6437d]/15 shadow-[inset_2px_0_0_#e6437d]'"))
assert.ok(dialog.includes("'bg-[#e6437d]/25 text-pink-100 shadow-[inset_0_0_0_1px_rgba(230,67,125,.35)]'"))
assert.ok(overview.includes("'#4dd8ff'") && overview.includes("rgba(77,216,255,0.16)"), 'tempo/wave data should use editor cyan #4dd8ff')
assert.ok(overview.includes("isSel ? '#f472b6'") && overview.includes("rgba(230,67,125,0.12)") && overview.includes("g.fillStyle = '#e6437d'"), 'selected redline should use original pink family')
assert.ok(overview.includes("rgba(250,204,21,.9)"), 'playback playhead remains yellow')
assert.ok(dialog.includes('text-amber-200') && dialog.includes('text-rose-300'), 'warning/error semantic colors preserved')

// C. Real Electron computed-style run screenshots (see verifier/v674/cdp.mjs).
for (const [name, min] of [['v674-timing-lab-zh-CN.png', 220000], ['v674-timing-lab-review-zh-CN.png', 220000], ['v674-timing-lab-en.png', 220000], ['v674-timing-lab-zh-TW-confirm.png', 220000], ['v674-timing-lab-full-zh-CN.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log('V674_CHECK_PASSED neutral-charcoal + original-pink-actions + cyan-data + screenshots')
