// v680 真实 Electron：用户报告的恒速曲（真实232 BPM）。旧版自动扫描拆成14条红线；
// 现在应识别半速→逐拍切换并优先单一恒速解：Auto+Balanced → 1条 232 BPM @63ms，整曲稳定。
import path from 'path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runs = path.join(root, 'verifier', 'runs'); fs.mkdirSync(runs, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const folderRel = 'beatmap-638834346248412342-audio';
const file = 'sak feat. Myui - Unleashed World (None1637) [Final].osu';
const port = 9680;
const { proc, profile } = launchIsolatedElectron(root, port, { settingsPatch: { recents: [{ folderRel, file, label: 'Unleashed World · v680' }] } });
let ws;
try {
  let target;
  for (let i = 0; i < 160 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && /^http:\/\/127\.0\.0\.1:/.test(t.url)); } catch { /* not ready */ }
    if (!target) await sleep(250);
  }
  assert.ok(target, 'Electron page not found');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise(resolve => { const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })); });
  const evalJs = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1000)); return r.result?.result?.value; };
  const capture = async (name, clip) => { const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false, ...(clip ? { clip } : {}) }); assert.ok(shot.result?.data, `screenshot ${name} failed`); fs.writeFileSync(path.join(runs, name), Buffer.from(shot.result.data, 'base64')); console.log('shot', name); };
  await send('Runtime.enable'); await send('Page.enable'); await normalizeEnv(evalJs);
  const opened = await evalJs(`(() => ({ file:window.__osuStore.mapSource?.fileName, red:window.__osuStore.beatmap?.timingPoints.filter(t=>t.uninherited).map(t=>[t.time,60000/t.beatLength]) }))()`);
  assert.ok(opened.file?.includes('Unleashed World'), `wrong map opened: ${opened.file}`);
  assert.equal(opened.red.length, 2); assert.ok(opened.red.every(([, b]) => Math.abs(b - 232) < 0.001));
  for (let i = 0; i < 300; i++) { if (await evalJs(`!!window.__osuStore.getAudioBuffer()`)) break; await sleep(500); }
  assert.ok(await evalJs(`!!window.__osuStore.getAudioBuffer()`), 'audio buffer not decoded');
  await evalJs(`window.__osuSetLang('zh-CN'); window.__osuStore.openBpmDetect(); true`);
  let rows = [];
  for (let i = 0; i < 360; i++) {
    const error = await evalJs(`document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||''`);
    assert.equal(error, '', `seed analysis failed: ${error}`);
    rows = await evalJs(`document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length`);
    if (rows === 2) break;
    await sleep(300);
  }
  assert.equal(rows, 2, `Refine current on the 232 BPM map should stay two stable seeds, got ${rows}`);
  const initial = await evalJs(`(() => ({ min:document.querySelector('[data-testid="timing-min-bpm"]').value, max:document.querySelector('[data-testid="timing-max-bpm"]').value, text:document.querySelector('[data-testid="bpm-detect-dialog"]').innerText }))()`);
  assert.equal(initial.min, '40'); assert.equal(initial.max, '300');
  // Auto + Balanced, new default range already covers 232 BPM.
  await evalJs(`document.querySelector('[data-testid="timing-mode-auto"]').click()`);
  await sleep(120);
  await evalJs(`document.querySelector('[data-testid="timing-run"]').click()`);
  rows = [];
  for (let i = 0; i < 300; i++) {
    await sleep(300);
    const error = await evalJs(`document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||''`);
    assert.equal(error, '', `auto analysis failed: ${error}`);
    rows = await evalJs(`[...document.querySelectorAll('[data-testid^="timing-candidate-row-"]')].map(r=>r.innerText)`);
    if (rows.length === 1) break;
  }
  assert.equal(rows.length, 1, `Constant 232 BPM song should resolve to ONE redline, got ${rows.length}: ${JSON.stringify(rows.slice(0, 5))}`);
  assert.ok(rows[0].includes('00:00.063') && rows[0].includes('232'), `unexpected constant solution: ${rows[0]}`);
  const text = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').innerText`);
  assert.match(text, /1\s+条候选红线/);
  assert.ok(text.includes('232–232'), 'footer should show the detected 232 BPM range');
  assert.ok(text.includes('自动') && text.includes('均衡'), 'Auto + Balanced should be selected');
  const inspector = await evalJs(`document.querySelector('[data-testid="timing-inspector"]').innerText`);
  assert.ok(inspector.includes('00:00.063') && inspector.includes('232') && inspector.includes('稳定'), `constant redline should be stable: ${inspector}`);
  const rect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  await capture('v680-constant-232-zh-CN.png', { x: Math.floor(rect.x), y: Math.floor(rect.y), width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 });
  await capture('v680-constant-232-full-zh-CN.png');
  const result = { file: opened.file, seedCount: 2, autoRows: rows.length, row: rows[0], defaultRange: [initial.min, initial.max], timestamp: new Date().toISOString() };
  fs.writeFileSync(path.join(root, 'verifier/v678/../v680/last-run.json'), JSON.stringify(result, null, 2) + '\n');
  console.log('V680_CONSTANT_TEMPO_CDP_PASSED', JSON.stringify(result));
} finally {
  if (ws) ws.close();
  await killIsolated(proc, profile);
}
