// v676: packaged exe Timing Lab — 验证 asar 外的引擎/模型/可写缓存路径、打包配置与真实 portable 运行产物。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveTimingEnginePaths } from '../../server/timingCore.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')

// A. Pure path resolver: dev stays as before; packaged uses real resources + writable userData.
const dev = resolveTimingEnginePaths({ appRoot: root, packaged: false })
assert.deepEqual(dev, {
  appRoot: path.resolve(root),
  serviceRoot: path.join(root, 'python_timing'),
  model: path.join(root, 'models', 'final0.ckpt'),
  cacheRoot: path.join(root, 'timing_cache'),
})
const resources = 'C:\\Program Files\\Osu Map Editor\\resources'
const userData = 'C:\\Users\\Mapper\\AppData\\Roaming\\osu-map-editor'
const pkg = resolveTimingEnginePaths({ appRoot: 'C:\\dummy\\app', packaged: true, resourcesPath: resources, userDataPath: userData })
assert.deepEqual(pkg, {
  appRoot: resources,
  serviceRoot: path.join(resources, 'python_timing'),
  model: path.join(resources, 'models', 'final0.ckpt'),
  cacheRoot: path.join(userData, 'timing_cache'),
})
for (const value of Object.values(pkg)) assert.ok(!value.toLowerCase().includes('app.asar'), `packaged path must not be inside asar: ${value}`)
assert.throws(() => resolveTimingEnginePaths({ appRoot: root, packaged: true }), /resourcesPath is required/)
assert.throws(() => resolveTimingEnginePaths({ appRoot: root, packaged: true, resourcesPath: resources }), /userDataPath is required/)

// B. electron-builder must carry the Python sources and final0 weights outside asar.
const yml = read('electron-builder.yml')
assert.match(yml, /asar:\s*true/)
assert.match(yml, /- from: python_timing\/osu_timing\s*\n\s*to: python_timing\/osu_timing\s*\n\s*filter:\s*\n\s*- "\*\.py"/)
assert.match(yml, /- from: models\/final0\.ckpt\s*\n\s*to: models\/final0\.ckpt/)
for (const f of ['worker.py', 'audio.py', 'beats.py', 'segment.py', 'cli.py', 'osu.py', '__init__.py']) assert.ok(fs.existsSync(path.join(root, 'release/win-unpacked/resources/python_timing/osu_timing', f)), `release resource missing ${f}`)
const model = path.join(root, 'release/win-unpacked/resources/models/final0.ckpt')
assert.ok(fs.existsSync(model) && fs.statSync(model).size === 81_058_141)

// C. Main process must use the resolver; cache lives in userData only in packaged mode.
const main = read('electron/main.cjs')
assert.match(main, /resolveTimingEnginePaths\(\{/)
assert.match(main, /packaged:\s*app\.isPackaged/)
assert.match(main, /resourcesPath:\s*process\.resourcesPath/)
assert.match(main, /userDataPath:\s*app\.getPath\("userData"\)/)
assert.match(main, /timingCore\.createTimingHandler\(\{\s*\n\s*\.\.\.timingPaths/)
assert.ok(!/timingHandler\s*=\s*timingCore\.createTimingHandler\(\{\s*appRoot:\s*path\.join\(__dirname/.test(main), 'handler must not receive app.asar as appRoot')
assert.ok(main.indexOf('await app.whenReady()') < main.indexOf('timingCore.resolveTimingEnginePaths({'), 'app must be ready before resolving userData path')
const core = read('server/timingCore.mjs')
assert.ok(core.includes('export function resolveTimingEnginePaths'))

// D. Actual portable exe produced by electron-builder, and the last real run from it.
const last = JSON.parse(read('verifier/v676/last-run.json'))
// v681: the running editor locks release/*.exe, so the tested repackaged
// portable may live in release-vNNN. Trust the actual path recorded by the
// packaged CDP run, but require it to be this project's portable deliverable.
const exe = path.resolve(last.exe); assert.ok(fs.existsSync(exe)); const exeSize = fs.statSync(exe).size
assert.ok(exeSize > 180_000_000, `portable exe too small (${exeSize}); missing extraResources?`)
assert.equal(path.basename(exe), 'osu! Map Editor 0.1.4.exe')
assert.ok(!path.relative(root, exe).startsWith('..'), `portable outside project: ${exe}`)
assert.equal(last.exeSize, exeSize)
assert.equal(last.rows, 39)
assert.equal(last.health.ok, true); assert.equal(last.health.modelPresent, true)
for (const k of ['model', 'pythonPackage', 'cacheRoot']) {
  assert.ok(!last.health[k].toLowerCase().includes('app.asar'), `${k} pointed inside asar: ${last.health[k]}`)
}
assert.equal(path.basename(last.health.cacheRoot), 'timing_cache')
assert.ok(last.health.pythonPackage.toLowerCase().includes('resources\\python_timing'), 'Python should run from extracted/packaged resources')
assert.ok(last.health.model.toLowerCase().includes('resources\\models\\final0.ckpt'), 'model should come from packaged resources')
assert.ok(last.cacheFiles.some(f => /beat_this_final0\.npy$/.test(f)), 'packaged beat cache missing')
assert.ok(last.cacheFiles.some(f => /features_sr22050_hop64\.npz$/.test(f)), 'packaged feature cache missing')
assert.equal(last.before.red, 29); assert.equal(last.before.green, 167)
for (const [name, min] of [['v676-packaged-zh-CN.png', 200000], ['v676-packaged-review-zh-CN.png', 200000], ['v676-packaged-full-zh-CN.png', 500000]]) {
  const f = path.join(root, 'verifier/runs', name); assert.ok(fs.existsSync(f), `missing ${name}`)
  const size = fs.statSync(f).size; assert.ok(size > min, `${name} too small (${size})`)
  assert.equal(fs.readFileSync(f).toString('ascii', 1, 4), 'PNG')
}
console.log(`V676_CHECK_PASSED packaged resources + userData cache + portable exe ${exeSize} bytes + 39 rows`)
