// v679 真实 Electron：可调 BPM 上下限。Auto + Balanced 先设 150–200 → v682整理后19条且全部 BPM 受限；
// 再设 min>max 验证明确报错、红色输入框、Analyze 禁用；恢复后截图。隔离 profile，不写真实谱面。
import path from 'path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runs = path.join(root, 'verifier', 'runs'); fs.mkdirSync(runs, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9679;
const halloweenRecent = { folderRel: 'Various Artist - AI Generated Map Pack 1', file: 'Various Artist - AI Generated Map Pack 1 (None1637) [Chroma - Suite[Magic of Halloween] ~Suite Magic of Halloween].osu', label: 'Timing Lab regression · Halloween' };
const { proc, profile } = launchIsolatedElectron(root, port, { settingsPatch: { recents: [halloweenRecent] } });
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
  const setInput = async (testid, value) => evalJs(`(() => { const el=document.querySelector('[data-testid="${testid}"]'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); return el.value })()`);
  const readControls = () => evalJs(`(() => { const q=id=>document.querySelector('[data-testid="'+id+'"]'); return { min:q('timing-min-bpm').value, max:q('timing-max-bpm').value, runDisabled:q('timing-run').disabled, invalid:[q('timing-min-bpm').getAttribute('aria-invalid'),q('timing-max-bpm').getAttribute('aria-invalid')], error:document.querySelector('[data-testid="timing-bpm-error"]')?.innerText||'' } })()`);
  const readRows = () => evalJs(`[...document.querySelectorAll('[data-testid^="timing-candidate-row-"]')].map(r=>r.innerText)`);
  await send('Runtime.enable'); await send('Page.enable'); await normalizeEnv(evalJs);
  for (let i = 0; i < 240; i++) { if (await evalJs(`!!window.__osuStore.getAudioBuffer()`)) break; await sleep(500); }
  assert.ok(await evalJs(`!!window.__osuStore.getAudioBuffer()`), 'audio buffer not decoded');
  await evalJs(`window.__osuSetLang('zh-CN'); window.__osuStore.openBpmDetect(); true`);
  for (let i = 0; i < 300; i++) { if (await evalJs(`document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length === 39`)) break; await sleep(250); }
  assert.equal(await evalJs(`document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length`), 39, 'initial seeded run missing');
  const initial = await readControls();
  assert.equal(initial.min, '40'); assert.equal(initial.max, '300'); assert.equal(initial.runDisabled, false);
  await evalJs(`document.querySelector('[data-testid="timing-mode-auto"]').click()`);
  await sleep(120);
  assert.equal(await setInput('timing-max-bpm', '200'), '200');
  await sleep(100);
  assert.equal(await setInput('timing-min-bpm', '150'), '150');
  await sleep(150);
  const chosen = await readControls();
  assert.equal(chosen.min, '150'); assert.equal(chosen.max, '200'); assert.equal(chosen.runDisabled, false); assert.equal(chosen.error, '');
  await evalJs(`document.querySelector('[data-testid="timing-run"]').click()`);
  let rows = [];
  for (let i = 0; i < 240; i++) {
    const error = await evalJs(`document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||''`);
    assert.equal(error, '', `bounded analysis failed: ${error}`);
    rows = await readRows();
    if (rows.length === 19) break;
    await sleep(300);
  }
  assert.equal(rows.length, 19, `150–200 BPM should yield 19 candidates, got ${rows.length}`);
  const bpms = rows.map(t => Number(t.match(/\n(\d+)\nBPM\n/)?.[1]));
  assert.ok(bpms.every(n => Number.isInteger(n) && n >= 150 && n <= 200), `BPMs escaped 150–200: ${bpms}`);
  // v682 near-BPM consolidation may merge a 150 fragment into its 153 family;
  // the chosen interval is still enforced and the upper boundary remains reachable.
  assert.ok(Math.max(...bpms) === 200 && Math.min(...bpms) >= 150, `expected bounded result touching 200: ${bpms}`);
  let pageText = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').innerText`);
  assert.ok(pageText.includes('BPM 范围') && pageText.includes(`${Math.min(...bpms)}–${Math.max(...bpms)}`), 'footer/result should show the consolidated BPM range within the chosen bounds');
  const boundaryIndex = bpms.findIndex(n => n === 200);
  await evalJs(`document.querySelector('[data-testid="timing-candidate-row-${boundaryIndex}"]').click()`);
  await sleep(150);
  assert.ok((await evalJs(`document.querySelector('[data-testid="timing-inspector"]').innerText`)).includes('200'));
  let rect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  await capture('v679-bpm-bounds-zh-CN.png', { x: Math.floor(rect.x), y: Math.floor(rect.y), width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 });
  await capture('v679-bpm-bounds-full-zh-CN.png');
  // Invalid lower>upper: visible error, red aria-invalid, Analyze disabled; current result remains untouched.
  await setInput('timing-max-bpm', '120');
  await sleep(150);
  const invalid = await readControls();
  assert.equal(invalid.min, '150'); assert.equal(invalid.max, '120');
  assert.equal(invalid.runDisabled, true, 'Analyze must be disabled for invalid bounds');
  assert.deepEqual(invalid.invalid, ['false', 'true']);
  assert.ok(invalid.error.includes('最低不能高于最高'), `missing invalid-range explanation: ${invalid.error}`);
  assert.equal((await readRows()).length, 19, 'invalid draft must not discard current result');
  rect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  await capture('v679-bpm-bounds-invalid-zh-CN.png', { x: Math.floor(rect.x), y: Math.floor(rect.y), width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 });
  // Restore valid pair -> error clears and Analyze usable again.
  await setInput('timing-max-bpm', '200');
  await sleep(150);
  const restored = await readControls();
  assert.equal(restored.runDisabled, false); assert.equal(restored.error, '');
  const result = { rows: rows.length, bpms, min: chosen.min, max: chosen.max, invalidGuard: true, restored: true, timestamp: new Date().toISOString() };
  fs.writeFileSync(path.join(root, 'verifier/v679/last-run.json'), JSON.stringify(result, null, 2) + '\n');
  console.log('V679_BPM_BOUNDS_CDP_PASSED', JSON.stringify(result));
} finally {
  if (ws) ws.close();
  await killIsolated(proc, profile);
}
