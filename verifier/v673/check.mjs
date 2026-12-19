// v673: Timing Lab 多语言接入 — 静态 key/占位符/三语翻译 + 即时切换 CDP 截图产物。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const dialog = read('src/components/BpmDetectDialog.tsx')
const overview = read('src/components/TimingOverview.tsx')
const dictSrc = read('src/i18n/dicts/zh-CN/timing.ts')
const dict = Object.fromEntries([...dictSrc.matchAll(/'([^']+)':\s*'((?:[^'\\]|\\.)*)'/g)].map(m => [m[1], m[2]]))

// A. Every static t()/tNow() call in the Timing Lab UI is literal (extractable) and has a zh-CN key.
const calls = [...(dialog + '\n' + overview).matchAll(/(?:\bt|\btNow)\(\s*'([^']+)'\s*,\s*'((?:[^'\\]|\\.)*)'/g)]
const used = new Map()
for (const [, key, en] of calls) { if (!used.has(key)) used.set(key, new Set()); used.get(key).add(en) }
assert.ok(calls.length > 100, `expected >100 static calls, got ${calls.length}`)
for (const [key, defaults] of used) {
  assert.ok(key in dict, `missing zh-CN key ${key}`)
  assert.equal(defaults.size, 1, `English default conflict for ${key}`)
  const en = [...defaults][0]
  for (const m of en.matchAll(/\{(\w+)\}/g)) assert.ok(dict[key].includes(`{${m[1]}}`), `${key}: zh-CN lost placeholder ${m[1]}`)
}
assert.ok(dialog.includes('const t = useT()'), 'dialog must subscribe to language changes')
assert.ok(!/['"`][^'"`\n]*[\u4e00-\u9fff][^'"`\n]*['"`]/.test(dialog.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'`])\/\/.*$/gm, '$1')), 'dialog must not contain loose CJK literals outside i18n')
assert.ok(overview.includes('useT') && overview.includes("getLang()") && overview.includes("tNow('timing.lab_chart_hint'") && /\[.*\blang\]\)/.test(overview), 'canvas must redraw on language changes')
assert.ok(!dict['timing.bpmdetect_apply'], 'obsolete v672 literal English dialog keys should be removed')
assert.ok(!dict['timing.bpmdetect_cancel'] && !dict['timing.bpmdetect_confirm_apply'])

// B. Real translate() behavior for English / Simplified / Traditional + interpolation.
execFileSync(process.execPath, [path.join(root, 'node_modules/esbuild/bin/esbuild'), 'verifier/v673/entry.ts', '--bundle', '--format=esm', '--platform=node', '--outfile=verifier/v673/.i18n-tests.mjs', '--log-level=error', '--alias:@=./src'], { cwd: root, stdio: 'pipe' })
const i18n = await import(`file:///${path.join(root, 'verifier/v673/.i18n-tests.mjs').replace(/\\/g, '/')}`)
const tr = (lang, key, en, vars) => i18n.translate(lang, key, en, vars)
assert.equal(tr('en', 'timing.lab_refine', 'Refine current'), 'Refine current')
assert.equal(tr('zh-CN', 'timing.lab_refine', 'Refine current'), '细化现有谱面')
assert.equal(tr('zh-TW', 'timing.lab_refine', 'Refine current'), '細化現有譜面')
assert.equal(tr('zh-CN', 'timing.lab_apply_n', 'Apply {n} red lines', { n: 39 }), '应用 39 条红线')
assert.equal(tr('zh-TW', 'timing.lab_apply_n', 'Apply {n} red lines', { n: 39 }), '應用 39 條紅線')
assert.equal(tr('zh-CN', 'timing.lab_chart_axis_bpm', 'INTEGER BPM'), '整数 BPM')
assert.equal(tr('zh-TW', 'timing.lab_chart_axis_bpm', 'INTEGER BPM'), '整數 BPM')
const banner = tr('zh-CN', 'timing.lab_confirm_banner', '{old} old red lines will be replaced by {inserted}; existing green / inherited lines stay untouched.', { old: 29, inserted: 39 })
assert.match(banner, /29 条旧红线将被 39 条新红线替换/); assert.match(banner, /现有绿线\/继承点保持不变/)
const bannerTw = tr('zh-TW', 'timing.lab_confirm_banner', '{old} old red lines will be replaced by {inserted}; existing green / inherited lines stay untouched.', { old: 29, inserted: 39 })
assert.match(bannerTw, /29 條舊紅線將被 39 條新紅線替換/); assert.match(bannerTw, /現有綠線\/繼承點保持不變/)
assert.equal(i18n.s2t(i18n.applyTwPhrases('自动扫描候选红线，细节密度，需复核')), '自動掃描候選紅線，細節密度，需複核')
assert.equal(tr('en', 'timing.lab_refine', 'Refine current'), 'Refine current')

// C. Screenshots from real Electron live language switching.
for (const [name, min] of [['v673-timing-lab-zh-CN.png', 200000], ['v673-timing-lab-zh-TW-confirm.png', 200000], ['v673-timing-lab-full-zh-CN.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log(`V673_CHECK_PASSED calls=${calls.length} keys=${used.size} en/zh-CN/zh-TW+canvas+screenshots`)
