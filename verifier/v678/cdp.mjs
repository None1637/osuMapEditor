// v678 真实 Electron：复现用户截图参数（自动扫描 + 少补线），验证半速→逐拍切换时不再制造
// 假的 220 BPM 红线；最终尾部应为连续的 180 BPM 段。隔离 profile，不写真实谱面。
import path from 'path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runs = path.join(root, 'verifier', 'runs'); fs.mkdirSync(runs, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9678;
const halloweenRecent = { folderRel: 'Various Artist - AI Generated Map Pack 1', file: 'Various Artist - AI Generated Map Pack 1 (None1637) [Chroma - Suite[Magic of Halloween] ~Suite Magic of Halloween].osu', label: 'Timing Lab regression · Halloween' };
const { proc, profile } = launchIsolatedElectron(root, port, { settingsPatch: { recents: [halloweenRecent] } });
proc.stderr?.on('data', d => process.stderr.write(`[v678-electron] ${d}`));
proc.stdout?.on('data', d => process.stdout.write(`[v678-electron-out] ${d}`));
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
  ws.onclose = () => { for (const [, p] of pending) p({ error: { message: 'CDP socket closed' } }); pending.clear(); };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const mid = ++id; pending.set(mid, r => r.error ? reject(new Error(r.error.message || 'CDP error')) : resolve(r)); try { ws.send(JSON.stringify({ id: mid, method, params })); } catch (e) { pending.delete(mid); reject(e); } });
  const evalJs = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1000)); return r.result?.result?.value; };
  const capture = async (name, clip) => { const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false, ...(clip ? { clip } : {}) }); assert.ok(shot.result?.data, `screenshot ${name} failed`); fs.writeFileSync(path.join(runs, name), Buffer.from(shot.result.data, 'base64')); console.log('shot', name); };
  await send('Runtime.enable'); await send('Page.enable'); await normalizeEnv(evalJs);
  for (let i = 0; i < 240; i++) { if (await evalJs(`!!window.__osuStore.getAudioBuffer()`)) break; await sleep(500); }
  assert.ok(await evalJs(`!!window.__osuStore.getAudioBuffer()`), 'audio buffer not decoded');
  await evalJs(`window.__osuSetLang('zh-CN'); window.__osuStore.openBpmDetect(); true`);
  // Wait for the initial seeded run (39 candidates), then switch to the screenshot's Auto + Fewer lines.
  for (let i = 0; i < 300; i++) { if (await evalJs(`document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length === 39`)) break; await sleep(250); }
  assert.equal(await evalJs(`document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length`), 39, 'initial seeded run missing');
  await evalJs(`document.querySelector('[data-testid="timing-mode-auto"]').click(); document.querySelector('[data-testid="timing-density-conservative"]').click(); true`);
  await sleep(120);
  await evalJs(`document.querySelector('[data-testid="timing-run"]').click()`);
  let state = null;
  for (let i = 0; i < 300; i++) {
    state = await evalJs(`(() => { const d=document.querySelector('[data-testid="bpm-detect-dialog"]'); return { rows:document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length, error:document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||'', progress:document.querySelector('[data-testid="timing-progress-bar"]')?.style.width||'' } })()`);
    if (state.rows === 23 || state.error) break;
    await sleep(300);
  }
  assert.equal(state?.error, '', `auto analysis failed: ${state?.error}`);
  assert.equal(state?.rows, 23, `v682 consolidated Auto + Fewer lines should produce 23 candidates, got ${JSON.stringify(state)}`);
  const text = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').innerText`);
  const rowTexts = await evalJs(`[...document.querySelectorAll('[data-testid^="timing-candidate-row-"]')].map(r=>r.innerText)`);
  assert.ok(text.includes('23\n条候选红线') || /23\s+条候选红线/.test(text), '23 candidates should be reported in the footer');
  assert.ok(text.includes('自动') && text.includes('少补线'), 'Auto + Fewer lines selection should be visible');
  assert.ok(!rowTexts.some(t => t.includes('07:26.535')), 'bogus 07:26.535 candidate is still present');
  assert.ok(!rowTexts.some(t => /\b220\s*\n?BPM\b/.test(t) || /220\s*\nBPM\b/.test(t)), 'bogus 220 BPM candidate is still present');
  assert.ok(rowTexts.length === 23 && rowTexts.at(-1).includes('05:47.893') && rowTexts.at(-1).includes('180'), `tail should continue at 180 BPM, got ${rowTexts.at(-1)}`);
  await evalJs(`document.querySelector('[data-testid="timing-candidate-row-22"]').click()`);
  await sleep(150);
  const inspector = await evalJs(`document.querySelector('[data-testid="timing-inspector"]').innerText`);
  assert.ok(inspector.includes('05:47.893') && inspector.includes('180') && inspector.includes('稳定'), `final tail inspector unexpected: ${inspector}`);
  const rect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  await capture('v678-auto-conservative-zh-CN.png', { x: Math.floor(rect.x), y: Math.floor(rect.y), width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 });
  await capture('v678-auto-conservative-full-zh-CN.png');
  const result = { rows: state.rows, timestamp: new Date().toISOString(), tail: rowTexts.slice(-3), bogus220Present: false, inspectedTail: inspector.split('\n').slice(0, 8) };
  fs.writeFileSync(path.join(root, 'verifier/v678/last-run.json'), JSON.stringify(result, null, 2) + '\n');
  console.log('V678_AUTO_TAIL_CDP_PASSED', JSON.stringify(result));
} finally {
  if (ws) ws.close();
  await killIsolated(proc, profile);
}
