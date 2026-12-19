// v681 真实 Electron：Crystal Gravity 680s 曲。默认 Refine current 应保留地图5个红线（含结尾194/210），
// 不再因210→半速拍点/抖动拆成碎片；Auto 不应再被错误恒速快路径压成单一178红线。
import path from 'path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runs = path.join(root, 'verifier', 'runs'); fs.mkdirSync(runs, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const folderRel = '2517708 Tanchiky vs siromaru - Crystal Gravity [Ultimate Extended Version]';
const file = 'Tanchiky vs. siromaru - Crystal Gravity [Ultimate Extended Version] (Arushii) [Gravisphere Crisis].osu';
const port = 9681;
const { proc, profile } = launchIsolatedElectron(root, port, { settingsPatch: { recents: [{ folderRel, file, label: 'Crystal Gravity · v681' }] } });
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
  const readRows = () => evalJs(`[...document.querySelectorAll('[data-testid^="timing-candidate-row-"]')].map(r=>r.innerText)`);
  const bpmOf = row => Number(row.match(/\n(\d+)\nBPM\n/)?.[1]);
  await send('Runtime.enable'); await send('Page.enable'); await normalizeEnv(evalJs);
  const opened = await evalJs(`(() => ({ file:window.__osuStore.mapSource?.fileName, red:window.__osuStore.beatmap?.timingPoints.filter(t=>t.uninherited).map(t=>[t.time,Math.round(60000/t.beatLength)]) }))()`);
  assert.ok(opened.file?.includes('Crystal Gravity'), `wrong map opened: ${opened.file}`);
  assert.deepEqual(opened.red.map(x => x[1]), [178,89,178,194,210]);
  for (let i = 0; i < 360; i++) { if (await evalJs(`!!window.__osuStore.getAudioBuffer()`)) break; await sleep(500); }
  assert.ok(await evalJs(`!!window.__osuStore.getAudioBuffer()`), 'audio buffer not decoded');
  await evalJs(`window.__osuSetLang('zh-CN'); window.__osuStore.openBpmDetect(); true`);
  let rows = [];
  for (let i = 0; i < 500; i++) {
    const error = await evalJs(`document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||''`);
    assert.equal(error, '', `refine analysis failed: ${error}`);
    rows = await readRows();
    if (rows.length === 5) break;
    await sleep(350);
  }
  assert.equal(rows.length, 5, `Refine current should return the five mapped tempos, got ${rows.length}: ${JSON.stringify(rows)}`);
  const bpms = rows.map(bpmOf);
  assert.deepEqual(bpms, [178,89,178,194,210], `tempo map mismatch: ${JSON.stringify(bpms)}`);
  assert.ok(rows[3].includes('09:38.541') && rows[4].includes('10:37.928'), `ending change offsets wrong: ${JSON.stringify(rows.slice(3))}`);
  let text = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').innerText`);
  assert.match(text, /5\s+条候选红线/);
  assert.ok(text.includes('细化现有谱面') && text.includes('均衡'));
  // Focus the final 210 line so the inspector shows it; screenshot the complete five-line tempo map.
  await evalJs(`document.querySelector('[data-testid="timing-candidate-row-4"]').click()`);
  await sleep(180);
  const inspector = await evalJs(`document.querySelector('[data-testid="timing-inspector"]').innerText`);
  assert.ok(inspector.includes('10:37.928') && inspector.includes('210'));
  const rect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  await capture('v681-crystal-refine-zh-CN.png', { x: Math.floor(rect.x), y: Math.floor(rect.y), width: Math.ceil(rect.width), height: Math.ceil(rect.height), scale: 1 });
  await capture('v681-crystal-refine-full-zh-CN.png');
  // Unseeded Auto: must no longer collapse the song to one constant 178 line.
  await evalJs(`document.querySelector('[data-testid="timing-mode-auto"]').click()`);
  await sleep(150);
  await evalJs(`document.querySelector('[data-testid="timing-run"]').click()`);
  let autoRows = [];
  for (let i = 0; i < 300; i++) {
    await sleep(300);
    autoRows = await readRows();
    const error = await evalJs(`document.querySelector('[data-testid="bpm-detect-error"]')?.innerText||''`);
    assert.equal(error, '', `auto analysis failed after detector fix: ${error}`);
    if (autoRows.length > 0 && autoRows.length !== 5) break;
  }
  assert.equal(autoRows.length, 3, `v682 Auto should consolidate to three main tempos, got ${JSON.stringify(autoRows)}`);
  const autoBpms = autoRows.map(bpmOf);
  assert.deepEqual(autoBpms, [178,194,210], `Auto should keep only main 178/194/210 tempos, got ${JSON.stringify(autoBpms)}`);
  await evalJs(`document.querySelector('[data-testid="timing-candidate-row-1"]').click()`);
  await sleep(180);
  const autoRect = await evalJs(`document.querySelector('[data-testid="bpm-detect-dialog"]').getBoundingClientRect().toJSON()`);
  await capture('v682-crystal-auto-zh-CN.png', { x: Math.floor(autoRect.x), y: Math.floor(autoRect.y), width: Math.ceil(autoRect.width), height: Math.ceil(autoRect.height), scale: 1 });
  await capture('v682-crystal-auto-full-zh-CN.png');
  const result = { file: opened.file, mapped: bpms, refineRows: rows, autoRows: autoRows.length, autoRowsText: autoRows, autoBpms, timestamp: new Date().toISOString() };
  fs.writeFileSync(path.join(root, 'verifier/v681/last-run.json'), JSON.stringify(result, null, 2) + '\n');
  console.log('V681_CRYSTAL_ENDINGS_CDP_PASSED', JSON.stringify({ refineBpms:bpms, endingRows:rows.slice(3), autoRows:autoRows.length, autoBpms }));
} finally {
  if (ws) ws.close();
  await killIsolated(proc, profile);
}
