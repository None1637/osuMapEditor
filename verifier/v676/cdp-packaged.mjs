// v676 真实打包产物验收：从 portable exe / win-unpacked exe 启动（app.isPackaged=true），
// 验证 resources 下的 Python+模型可用、缓存位于 userData、39 条结果能产出并截图。
// 通过 OSU_PACKAGED_EXE 指定待测 exe；默认 release 下的 portable exe。隔离 profile，不写真实谱面。
import path from 'path';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { realSettingsPath, normalizeEnv } from '../_lib/env.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const runs = path.join(root, 'verifier', 'runs');
fs.mkdirSync(runs, { recursive: true });
const exe = process.env.OSU_PACKAGED_EXE || path.join(root, 'release', 'osu! Map Editor 0.1.4.exe');
assert.ok(fs.existsSync(exe), `missing packaged exe: ${exe}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9676;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-verifier-v676-'));
const isolatedSettings = JSON.parse(fs.readFileSync(realSettingsPath(), 'utf8'));
isolatedSettings.recents = [{ folderRel: 'Various Artist - AI Generated Map Pack 1', file: 'Various Artist - AI Generated Map Pack 1 (None1637) [Chroma - Suite[Magic of Halloween] ~Suite Magic of Halloween].osu', label: 'Timing Lab packaged regression · Halloween' }];
fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify(isolatedSettings, null, 2) + '\n');
const env = { ...process.env, OSU_VERIFIER: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const proc = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`], {
  cwd: path.dirname(exe), env, stdio: process.env.OSU_VERIFIER_STDIO === 'pipe' ? ['ignore', 'pipe', 'pipe'] : 'ignore',
});
proc.stderr?.on('data', d => process.stderr.write(`[packaged] ${d}`));
proc.stdout?.on('data', d => process.stdout.write(`[packaged-out] ${d}`));
let ws;
let passed = false;
async function cleanup() {
  if (ws) { try { ws.close(); } catch { /* ignore */ } }
  try { if (proc.pid) execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* already exited */ }
  for (let i = 0; i < 30; i++) { await sleep(300); try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch { /* handles releasing */ } }
}
try {
  let target;
  for (let i = 0; i < 320 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = list.find(t => t.type === 'page' && /^http:\/\/127\.0\.0\.1:/.test(t.url));
    } catch { /* portable extraction / startup */ }
    if (!target) await sleep(300);
  }
  assert.ok(target, `packaged Electron page not found (exe=${exe})`);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise(resolve => { const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })); });
  const evalJs = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1200));
    return r.result?.result?.value;
  };
  const capture = async (name, clip) => {
    const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false, ...(clip ? { clip } : {}) });
    assert.ok(shot.result?.data, `screenshot ${name} failed`);
    fs.writeFileSync(path.join(runs, name), Buffer.from(shot.result.data, 'base64'));
    console.log('shot', name);
  };
  await send('Runtime.enable'); await send('Page.enable');
  const norm = await normalizeEnv(evalJs);
  console.log('env', JSON.stringify(norm));
  const health = await evalJs(`fetch('/api/timing/health').then(r=>r.json())`);
  console.log('health', JSON.stringify(health));
  assert.equal(health.ok, true, 'packaged timing health is not ready');
  assert.equal(health.modelPresent, true, 'packaged final0 model missing');
  for (const k of ['model', 'pythonPackage', 'cacheRoot']) {
    assert.ok(typeof health[k] === 'string' && path.isAbsolute(health[k]), `${k} should be absolute: ${health[k]}`);
    assert.ok(!health[k].toLowerCase().includes('app.asar'), `${k} must not point inside app.asar: ${health[k]}`);
  }
  assert.equal(path.basename(health.cacheRoot), 'timing_cache');
  assert.ok(fs.existsSync(path.join(health.pythonPackage, 'osu_timing', 'worker.py')), 'packaged worker.py missing on disk');
  assert.ok(fs.statSync(health.model).size > 80_000_000, 'packaged model truncated');
  // v677: the extracted packaged resources must also carry the attribution files users receive.
  const licenseRoot = path.join(path.dirname(path.dirname(health.model)), 'licenses');
  const licenseFiles = ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md'];
  for (const name of licenseFiles) {
    const p = path.join(licenseRoot, name);
    assert.ok(fs.existsSync(p), `packaged resources missing licenses/${name}`);
  }
  assert.match(fs.readFileSync(path.join(licenseRoot, 'THIRD_PARTY_NOTICES.md'), 'utf8'), /Copyright \(c\) 2024 Institute of Computational Perception, JKU Linz, Austria/);
  assert.match(fs.readFileSync(path.join(licenseRoot, 'NOTICE'), 'utf8'), /THIRD_PARTY_NOTICES\.md/);
  for (let i = 0; i < 240; i++) {
    if (await evalJs(`!!window.__osuStore.getAudioBuffer()`)) break;
    await sleep(500);
  }
  assert.ok(await evalJs(`!!window.__osuStore.getAudioBuffer()`), 'audio buffer not decoded in packaged app');
  const before = await evalJs(`(() => ({ file:window.__osuStore.mapSource?.fileName, red:window.__osuStore.beatmap.timingPoints.filter(t=>t.uninherited).length, green:window.__osuStore.beatmap.timingPoints.filter(t=>!t.uninherited).length }))()`);
  assert.equal(before.red, 29); assert.equal(before.green, 167);
await evalJs(`window.__osuSetLang('zh-CN'); window.__osuStore.openBpmDetect(); true`);
// v734: Timing Lab 打开后不再自动扫描 — 等待窗口就绪并手动点击 Analyze
for (let i = 0; i < 50; i++) { if (await evalJs(`!!document.querySelector('[data-testid="timing-run"]')`)) break; await sleep(100); }
await evalJs(`document.querySelector('[data-testid="timing-run"]').click()`);
  let state = null;
  for (let i = 0; i < 360; i++) {
    state = await evalJs(`(() => { const d=document.querySelector('[data-testid="bpm-detect-dialog"]'); return { rows:document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length, error:document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||'', progress:document.querySelector('[data-testid="timing-progress-bar"]')?.style.width||'', body:d?.innerText||'' } })()`);
    if (state.rows > 0 || state.error) break;
    if (i % 10 === 0) console.log('wait', i, state.progress);
    await sleep(500);
  }
  assert.equal(state?.error, '', `packaged analysis failed: ${state?.error}`);
  assert.equal(state.rows, 39, `packaged analysis returned ${state.rows} rows`);
  for (const plain of ['平均偏差', '较大偏差', '整体偏差', '基于现有红线', '节拍分析已就绪', '应用 39 条红线']) assert.ok(state.body.includes(plain), `packaged UI missing ${plain}`);
  assert.ok(!/\bRMS\b|\bP90\b|\bDP\b|FINAL0|种子|残差|相位|置信/.test(state.body), 'packaged UI exposed jargon');
  const rect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  await capture('v676-packaged-zh-CN.png', { x: Math.floor(rect.x), y: Math.floor(rect.y), width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 });
  await capture('v676-packaged-full-zh-CN.png');
  await evalJs(`document.querySelector('[data-testid="timing-candidate-row-21"]').click()`);
  await sleep(180);
  const inspector = await evalJs(`document.querySelector('[data-testid="timing-inspector"]').innerText`);
  assert.match(inspector, /建议在此补一条红线/); assert.match(inspector, /以试听为准/);
  const rect2 = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  await capture('v676-packaged-review-zh-CN.png', { x: Math.floor(rect2.x), y: Math.floor(rect2.y), width: Math.ceil(rect2.width), height: Math.ceil(rect2.height), scale: 1 });
  const cacheFiles = fs.existsSync(health.cacheRoot) ? fs.readdirSync(health.cacheRoot, { recursive: true }).map(String) : [];
  assert.ok(cacheFiles.some(f => /beat_this_final0\.npy$/.test(f)), 'packaged run did not write beat cache in userData');
  assert.ok(cacheFiles.some(f => /features_sr22050_hop64\.npz$/.test(f)), 'packaged run did not write feature cache in userData');
  const summary = { exe, exeSize: fs.statSync(exe).size, profile, health, licenseRoot, licenseFiles, rows: state.rows, cacheFiles: cacheFiles.slice(0, 12), before };
  fs.writeFileSync(path.join(root, 'verifier/v676/last-run.json'), JSON.stringify(summary, null, 2) + '\n');
  passed = true;
  console.log('V676_PACKAGED_CDP_PASSED', JSON.stringify({ exe: path.basename(exe), exeMB: Math.round(summary.exeSize / 1e6), health, rows: state.rows, cacheFiles: cacheFiles.slice(0, 4) }));
} finally {
  await cleanup();
  if (!passed) process.exitCode = 1;
}
