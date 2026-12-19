// v675: Timing Lab mapper 友好文案 — 静态检查可见英文默认值与 zh-CN 译文无算法术语、有悬停解释。
import assert from 'node:assert/strict'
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
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'`])\/\/.*$/gm, '$1')

// A. Every visible English default in t()/tNow() must be mapper-facing (no algorithm abbreviations or implementation nouns).
const calls = [...(strip(dialog) + '\n' + strip(overview)).matchAll(/(?:\bt|\btNow)\(\s*'([^']+)'\s*,\s*'((?:[^'\\]|\\.)*)'/g)]
assert.ok(calls.length > 100)
const bannedEn = /\bRMS\b|\bP90\b|\bDP\b|\bseed\b|\bSeed\b|FINAL0|final0|SEED REFINED|WEIGHTED RMS|neural|Neural|residual|Residual|confidence|Confidence|HPSS|flux|penalty|inference|sub-frame|high-resolution|pipeline|PIPELINE|analysis engine|checkpoint|Cached|onsets|phase|dominant|dynamic programming|note attack/i
for (const [, key, en] of calls) assert.ok(!bannedEn.test(en), `${key} default still has implementation jargon: ${en}`)
assert.ok(!/FINAL0|final0/.test(strip(dialog)), 'model codename should not be rendered in the dialog chrome')

// B. zh-CN Timing Lab values contain only mapper language; new metric labels and explanations must be present.
const bannedZh = /RMS|P90|\bDP\b|种子|神经|残差|相位|置信|加权|动态规划|流水线|解码|亚帧|频谱|通量|高分辨率|权重|推理|惩罚|起音|引擎|模型|拟合|缓存/
for (const [key, value] of Object.entries(dict)) {
  if (!key.startsWith('timing.lab_')) continue
  assert.ok(!bannedZh.test(value), `${key} zh-CN still exposes jargon: ${value}`)
}
assert.equal(dict['timing.lab_metric_rms'], '平均偏差')
assert.equal(dict['timing.lab_metric_p90'], '较大偏差')
assert.equal(dict['timing.lab_weighted_rms'], '整体偏差')
assert.equal(dict['timing.lab_mode_seed'], '基于现有红线')
assert.ok(dict['timing.lab_metric_rms_hint'].includes('平均距离'))
assert.ok(dict['timing.lab_metric_p90_hint'].includes('90%'))
assert.ok(dict['timing.lab_weighted_rms_hint'].includes('平均偏差'))
assert.equal(dict['timing.lab_warn_dp_split'], '建议在此补一条红线')
assert.equal(dict['timing.lab_warning_hint'], '以试听为准：听起来更自然才保留，否则在应用前排除。')
assert.ok(dialog.includes("t('timing.lab_metric_rms_hint'") && dialog.includes("t('timing.lab_metric_p90_hint'") && dialog.includes("t('timing.lab_weighted_rms_hint'"))
assert.ok(dialog.includes('title={hint}') && dialog.includes('title={t(\'timing.lab_weighted_rms_hint\''))
assert.ok(!dialog.includes('FINAL0'))

// C. Real Electron plain-language run screenshots (computed colors and live language switching stay covered).
for (const [name, min] of [['v675-timing-lab-zh-CN.png', 200000], ['v675-timing-lab-review-zh-CN.png', 200000], ['v675-timing-lab-en.png', 200000], ['v675-timing-lab-zh-TW-confirm.png', 200000], ['v675-timing-lab-full-zh-CN.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log('V675_CHECK_PASSED mapper-facing English/zh-CN copy + metric explanations + screenshots')
