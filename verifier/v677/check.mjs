// v677: 免费小规模分发的许可声明 — 核对第三方声明内容、打包配置、release 资源与真实 portable 运行证据。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const notices = read('THIRD_PARTY_NOTICES.md')
const notice = read('NOTICE')
const yml = read('electron-builder.yml')

// A. 随 exe 的 final0 权重归属 + 上游 MIT 全文 + 上游训练数据提醒。
for (const needle of [
  'Beat This!', 'final0.ckpt', 'https://github.com/CPJKU/beat_this',
  'Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria',
  'SHA-256：`8C328B45F59D8DD3DFF219253FF6A8D6482BE57D0133A29140E2FEBBF8EB8331`',
  'MIT License', 'Permission is hereby granted, free of charge, to any person obtaining a copy',
  'The above copyright notice and this permission notice shall be included in all',
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND',
  '部分训练音频受到完整版权保护或仅采用限制较多的 Creative Commons 许可',
  '上游 README 的 License 段说明：代码和已发布的模型权重均以 MIT 许可发布',
]) assert.ok(notices.includes(needle), `THIRD_PARTY_NOTICES missing: ${needle}`)

// B. 自有 Python 测量代码、运行时依赖（不随 exe）与项目自身 MIT 许可。
for (const needle of ['python_timing/osu_timing', '本项目为 Timing Lab 编写的原始测量工作流代码', 'Copyright (c) 2026 osu! Map Editor contributors', '当前便携版调用本机 Python 环境', 'beat-this', 'torch', 'torchaudio', 'librosa', 'soundfile', 'numpy', 'scipy', 'ffmpeg', 'ISC', 'BSD-3-Clause', 'Apache-2.0', 'LGPL-2.1-or-later', '不构成法律意见']) assert.ok(notices.includes(needle), `notice dependency/license missing: ${needle}`)
assert.match(notices, /没有把 Beat This! 的源码或 Python 运行时打进 exe/)
assert.match(notice, /Timing Lab/) && assert.ok(notice.includes('THIRD_PARTY_NOTICES.md'))
assert.ok(notice.includes('Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria'))
assert.ok(notice.includes('8C328B45F59D8DD3DFF219253FF6A8D6482BE57D0133A29140E2FEBBF8EB8331'))
assert.match(notice, /没有随当前 exe 一起分发/)

// C. 打包配置必须把三份声明放进真实 resources/licenses/（不是只留在源码里）。
for (const [from, to] of [['LICENSE', 'licenses/LICENSE'], ['NOTICE', 'licenses/NOTICE'], ['THIRD_PARTY_NOTICES.md', 'licenses/THIRD_PARTY_NOTICES.md']]) {
  const re = new RegExp(`- from: ${from.replace('.', '\\.')}\\s*\\n\\s*to: ${to.replace('.', '\\.')}`)
  assert.match(yml, re, `electron-builder.yml missing ${from} -> ${to}`)
}
for (const name of ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md']) {
  const packed = path.join(root, 'release/win-unpacked/resources/licenses', name)
  assert.ok(fs.existsSync(packed), `release resources missing licenses/${name}`)
  assert.equal(fs.readFileSync(packed, 'utf8'), read(name), `packaged license copy differs: ${name}`)
}

// D. 真实 portable exe 运行时解包出的 resources/licenses 也被核对（见 v676/cdp-packaged.mjs 的 v677 增强）。
const last = JSON.parse(read('verifier/v676/last-run.json'))
assert.deepEqual(last.licenseFiles?.sort(), ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md'].sort())
assert.ok(path.basename(last.licenseRoot) === 'licenses' && !last.licenseRoot.toLowerCase().includes('app.asar'))
assert.equal(last.rows, 39)
assert.ok(last.exeSize > 180_000_000)
const exe = path.join(root, 'release', 'osu! Map Editor 0.1.4.exe')
assert.equal(fs.statSync(exe).size, last.exeSize, 'last-run should be the current repackaged portable exe')
console.log('V677_CHECK_PASSED attribution text + packaged licenses/ + repacked portable evidence')
