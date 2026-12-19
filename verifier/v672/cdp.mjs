// v672 真实 Electron 验收：打开当前歌曲 → Timing Lab 自动分析 → 39 条候选/检查器/应用确认 → 截图存档。
// 不写真实 userData / 真实谱面：launchIsolatedElectron 播种临时 profile，本脚本只打开对话框不点最终确认。
import path from 'path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runs = path.join(root, 'verifier', 'runs');
fs.mkdirSync(runs, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const port = 9672;
const halloweenRecent = { folderRel: 'Various Artist - AI Generated Map Pack 1', file: 'Various Artist - AI Generated Map Pack 1 (None1637) [Chroma - Suite[Magic of Halloween] ~Suite Magic of Halloween].osu', label: 'Timing Lab regression · Halloween' };
const { proc, profile } = launchIsolatedElectron(root, port, { settingsPatch: { recents: [halloweenRecent] } });
proc.stderr?.on('data', d => process.stderr.write(`[electron] ${d}`));
proc.stdout?.on('data', d => process.stdout.write(`[electron-out] ${d}`));
let ws;
try {
  let target;
  for (let i = 0; i < 120 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && /^http:\/\/127\.0\.0\.1:/.test(t.url)); } catch { /* not ready */ }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('找不到 Electron 页面');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args?.map(a => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise(resolve => { const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })); });
  const evalJs = async (expression, awaitPromise = true) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1000));
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  const norm = await normalizeEnv(evalJs);
  console.log('normalize', JSON.stringify(norm));
  // Wait until Web Audio buffer is decoded for this long track.
  for (let i = 0; i < 200; i++) {
    const ready = await evalJs(`(() => ({buf: !!window.__osuStore.getAudioBuffer(), file: window.__osuStore.mapSource?.fileName, red: window.__osuStore.beatmap?.timingPoints.filter(t=>t.uninherited).length, audio: window.__osuStore.beatmap?.general.audioFilename}))()`);
    if (i % 10 === 0) console.log('wait audio', JSON.stringify(ready));
    if (ready.buf && ready.file) break;
    await sleep(500);
  }
  const before = await evalJs(`(() => ({file: window.__osuStore.mapSource?.fileName, red: window.__osuStore.beatmap.timingPoints.filter(t=>t.uninherited).length, green: window.__osuStore.beatmap.timingPoints.filter(t=>!t.uninherited).length, audio: window.__osuStore.beatmap.general.audioFilename, dir: window.__osuStore.mapSource.dir.serverRoot, rel: window.__osuStore.mapSource.dir.serverRel}))()`);
  console.log('opened', JSON.stringify(before));
  await evalJs(`(() => { window.__osuStore.openBpmDetect(); return true })()`);
  let finished = false;
  for (let i = 0; i < 240; i++) {
    const s = await evalJs(`(() => { const p=document.querySelector('[data-testid="timing-progress-bar"]'); const rows=document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length; return {dialog:!!document.querySelector('[data-testid="bpm-detect-dialog"]'), progress:p?.style?.width||'', rows, error:document.querySelector('[data-testid="bpm-detect-error"]')?.textContent||'', txt:document.querySelector('[data-testid="bpm-detect-dialog"]')?.innerText?.slice(0,300)||''} })()`);
    if (i % 8 === 0 || s.rows > 0 || s.error) console.log('state', i, JSON.stringify({progress:s.progress,rows:s.rows,error:s.error.slice(0,300)}));
    if (s.rows > 0 || s.error) { finished = true; break; }
    await sleep(500);
  }
  assert.ok(finished, 'Timing Lab did not finish');
  const dump = await evalJs(`(() => { const d=document.querySelector('[data-testid="bpm-detect-dialog"]'); return {rect:d?.getBoundingClientRect().toJSON(), scrollH:d?.scrollHeight, html:d?.innerText||'', errors:document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||''} })()`);
  console.log('layout', JSON.stringify({rect:dump.rect,scrollH:dump.scrollH,errors:dump.errors}));
  assert.equal(dump.errors, '');
  assert.equal(await evalJs(`document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length`), 39);
  assert.match(dump.html, /Refine current 29/);
  assert.match(dump.html, /39\s+red lines proposed/);
  assert.match(dump.html, /29 current red lines replaced/);
  const capture = async (name, clip) => {
    const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false, ...(clip ? { clip } : {}) });
    assert.ok(shot.result?.data, 'screenshot failed');
    fs.writeFileSync(path.join(runs, name), Buffer.from(shot.result.data, 'base64'));
    console.log('shot', name);
  };
  await capture('v672-timing-lab-full.png');
  await capture('v672-timing-lab.png', { x: Math.floor(dump.rect.x), y: Math.floor(dump.rect.y), width: Math.ceil(dump.rect.width), height: Math.ceil(dump.rect.height), scale: 1 });
  // Select a low-confidence line: inspector must show review state + warning.
  await evalJs(`document.querySelector('[data-testid="timing-candidate-row-21"]').click()`);
  await sleep(150);
  const reviewRect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  const review = await evalJs(`(() => ({inspector:document.querySelector('[data-testid="timing-inspector"]').innerText, selected:document.querySelector('[data-testid="timing-candidate-row-21"]').className}))()`);
  assert.match(review.inspector, /SELECTED REDLINE #22/);
  assert.match(review.inspector, /126/);
  assert.match(review.inspector, /Review/);
  assert.match(review.inspector, /Extra red line suggested here — Use your ears:/);
  await capture('v672-timing-lab-review.png', { x: Math.floor(reviewRect.x), y: Math.floor(reviewRect.y), width: Math.ceil(reviewRect.width), height: Math.ceil(reviewRect.height), scale: 1 });
  // Exclude / include round-trip updates the apply count.
  await evalJs(`document.querySelector('[data-testid="timing-candidate-toggle-21"]').click()`);
  await sleep(100);
  assert.equal(await evalJs(`document.querySelector('[data-testid="timing-line-count"]').textContent`), '38');
  await evalJs(`document.querySelector('[data-testid="timing-candidate-toggle-21"]').click()`);
  await sleep(100);
  assert.equal(await evalJs(`document.querySelector('[data-testid="timing-line-count"]').textContent`), '39');
  // First apply click only arms confirmation; second click applies to the in-memory beatmap.
  await evalJs(`document.querySelector('[data-testid="bpm-detect-apply"]').click()`);
  await sleep(120);
  const confirmRect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  const confirm = await evalJs(`(() => ({banner:document.querySelector('[data-testid="timing-confirm-banner"]')?.innerText||'', btn:document.querySelector('[data-testid="bpm-detect-apply"]').innerText, open:!!document.querySelector('[data-testid="bpm-detect-dialog"]')}))()`);
  assert.match(confirm.banner, /29 old red lines will be replaced by 39/);
  assert.match(confirm.banner, /green \/ inherited lines stay untouched/);
  assert.match(confirm.btn, /Confirm Replace/);
  assert.ok(confirm.open, 'first click must not immediately replace');
  await capture('v672-timing-lab-confirm.png', { x: Math.floor(confirmRect.x), y: Math.floor(confirmRect.y), width: Math.ceil(confirmRect.width), height: Math.ceil(confirmRect.height), scale: 1 });
  const beforeApply = await evalJs(`window.__osuStore.beatmap.timingPoints.filter(t=>!t.uninherited).map(t=>({time:t.time,beatLength:t.beatLength,meter:t.meter,volume:t.volume}))`);
  await evalJs(`document.querySelector('[data-testid="bpm-detect-apply"]').click()`);
  await sleep(400);
  const after = await evalJs(`(() => { const bm=window.__osuStore.beatmap; const red=bm.timingPoints.filter(t=>t.uninherited); const green=bm.timingPoints.filter(t=>!t.uninherited); return {open:!!document.querySelector('[data-testid="bpm-detect-dialog"]'),red:red.length,green:green.length,greenPoints:green.map(t=>({time:t.time,beatLength:t.beatLength,meter:t.meter,volume:t.volume})),bpms:red.map(t=>Math.round(60000/t.beatLength)),times:red.map(t=>t.time),dirty:window.__osuStore.dirty,file:window.__osuStore.mapSource?.fileName} })()`);
  assert.equal(after.open, false);
  assert.equal(after.red, 39);
  assert.equal(after.green, 167);
  assert.deepEqual(after.greenPoints, beforeApply);
  assert.deepEqual(after.bpms, JSON.parse(fs.readFileSync(path.join(root, 'verifier/v672/expected-bpms.json'), 'utf8')));
  assert.equal(after.dirty, true);
  // Reopen on the now 39-line map and verify "Auto scan" ignores the seed and runs the unseeded DP path.
  await evalJs(`window.__osuStore.openBpmDetect()`);
  let autoDone = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    const ready = await evalJs(`(() => { const b=document.querySelector('[data-testid="timing-mode-auto"]'); return !!b && !b.disabled })()`).catch(() => false);
    if (ready) { autoDone = true; break; }
  }
  assert.ok(autoDone, 'dialog did not reopen');
  await evalJs(`document.querySelector('[data-testid="timing-mode-auto"]').click()`);
  await sleep(100);
  await evalJs(`document.querySelector('[data-testid="timing-run"]').click()`);
  let autoState = null;
  for (let i = 0; i < 160; i++) {
    await sleep(300);
    autoState = await evalJs(`(() => { const d=document.querySelector('[data-testid="bpm-detect-dialog"]'); return {rows:document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length, auto:d?.innerText.includes('AUTO'), error:document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||'', tag:[...d?.querySelectorAll('span')||[]].some(x=>x.textContent==='AUTO')} })()`);
    if (autoState.rows === 38 || autoState.error) break;
  }
  assert.equal(autoState?.error, '');
  assert.ok(autoState && autoState.rows === 38, `Auto scan should produce the corrected 38 unseeded candidates, got ${JSON.stringify(autoState)}`);
  console.log('auto-mode', JSON.stringify(autoState));
  assert.equal(autoState.tag, true, 'auto mode tag should show AUTO');
  await evalJs(`window.__osuStore.closeBpmDetect()`);
  console.log('V672_CDP_PASSED', JSON.stringify({before, rows:39, reviewSelected:22, toggleRoundTrip:'39->38->39', confirmGuard:true, after:{red:after.red,green:after.green,bpms:after.bpms.length,file:after.file}}));
  if (errors.length) console.log('PAGE_ERRORS', JSON.stringify(errors.slice(0,10)));
} finally {
  if (ws) ws.close();
  await killIsolated(proc, profile);
}
