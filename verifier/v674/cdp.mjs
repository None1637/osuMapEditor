// v674 真实 Electron：Timing Lab 新配色（原编辑器炭黑/原主色粉）验收，同时回归三语即时切换。
// 读取 computed color 断言原对话框底色/主色，采样 canvas 像素确认中性炭黑；隔离 profile，不写谱面。
import path from 'path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runs = path.join(root, 'verifier', 'runs');
fs.mkdirSync(runs, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9674;
const halloweenRecent = { folderRel: 'Various Artist - AI Generated Map Pack 1', file: 'Various Artist - AI Generated Map Pack 1 (None1637) [Chroma - Suite[Magic of Halloween] ~Suite Magic of Halloween].osu', label: 'Timing Lab regression · Halloween' };
const { proc, profile } = launchIsolatedElectron(root, port, { settingsPatch: { recents: [halloweenRecent] } });
let ws;
try {
  let target;
  for (let i = 0; i < 120 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && /^http:\/\/127\.0\.0\.1:/.test(t.url)); } catch { /* not ready */ }
    if (!target) await sleep(250);
  }
  assert.ok(target, 'Electron page not found');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise(resolve => { const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })); });
  const evalJs = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1000));
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await normalizeEnv(evalJs);
  for (let i = 0; i < 240; i++) {
    if (await evalJs(`!!window.__osuStore.getAudioBuffer()`)) break;
    await sleep(500);
  }
  assert.ok(await evalJs(`!!window.__osuStore.getAudioBuffer()`), 'audio buffer not decoded');
  await evalJs(`window.__osuSetLang('en'); window.__osuStore.openBpmDetect(); true`);
  for (let i = 0; i < 240; i++) {
    if (await evalJs(`document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length === 39`)) break;
    await sleep(250);
  }
  assert.equal(await evalJs(`document.querySelectorAll('[data-testid^="timing-candidate-row-"]').length`), 39, 'analysis result missing');
  const read = () => evalJs(`(() => { const d=document.querySelector('[data-testid="bpm-detect-dialog"]'); const r=d.getBoundingClientRect(); return {text:d.innerText,title:document.querySelector('[data-testid="timing-candidate-toggle-21"]').getAttribute('title'),canvas:document.querySelector('[data-testid="timing-overview-canvas"]').getAttribute('aria-label'),rect:r.toJSON(),confirm:document.querySelector('[data-testid="timing-confirm-banner"]')?.innerText||'',apply:document.querySelector('[data-testid="bpm-detect-apply"]').innerText} })()`);
  const capture = async (name, clip) => {
    const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false, ...(clip ? { clip } : {}) });
    assert.ok(shot.result?.data, `screenshot ${name} failed`);
    fs.writeFileSync(path.join(runs, name), Buffer.from(shot.result.data, 'base64'));
    console.log('shot', name);
  };
  const switchLang = async l => { await evalJs(`window.__osuSetLang(${JSON.stringify(l)})`); await sleep(220); };

  let s = await read();
  for (const needle of ['Refine current', 'CANDIDATE LINES', 'ANALYSIS COMPLETE', 'TEMPO MAP', 'Apply 39 red lines']) assert.ok(s.text.includes(needle), `English missing ${needle}`);
  assert.equal(s.canvas, 'Waveform, tempo changes and candidate redlines');
  const palette = await evalJs(`(() => { const d=document.querySelector('[data-testid="bpm-detect-dialog"]'); const cs=e=>getComputedStyle(e).backgroundColor; const cv=document.querySelector('[data-testid="timing-overview-canvas"]'); return { root:cs(d), options:cs(d.children[1]), map:cs(d.children[2].children[0]), candidates:cs(d.children[2].children[1]), footer:cs(d.children[3]), run:cs(document.querySelector('[data-testid="timing-run"]')), apply:cs(document.querySelector('[data-testid="bpm-detect-apply"]')), row:cs(document.querySelector('[data-testid="timing-candidate-row-0"]')), pixel:Array.from(cv.getContext('2d').getImageData(2,2,1,1).data) } })()`);
  assert.equal(palette.root, 'rgb(27, 27, 36)');
  assert.equal(palette.options, 'rgb(32, 32, 43)');
  assert.equal(palette.map, 'rgb(22, 22, 29)');
  assert.equal(palette.candidates, 'rgb(22, 22, 29)');
  assert.equal(palette.footer, 'rgb(32, 32, 43)');
  assert.equal(palette.run, 'rgb(230, 67, 125)');
  assert.equal(palette.apply, 'rgb(230, 67, 125)');
  assert.equal(palette.row, 'rgba(230, 67, 125, 0.15)');
  assert.ok(palette.pixel[0] === palette.pixel[1] && palette.pixel[2] - palette.pixel[0] <= 12 && palette.pixel[0] < 40, `canvas background should be neutral charcoal, got ${palette.pixel}`);
  await capture('v674-timing-lab-en.png', { x: Math.floor(s.rect.x), y: Math.floor(s.rect.y), width: Math.ceil(s.rect.width), height: Math.ceil(s.rect.height), scale: 1 });

  await switchLang('zh-CN');
  s = await read();
  for (const needle of ['细化现有谱面', '自动扫描', '补线倾向', '少补线', '均衡', '多补线', '自动补线', '重调 BPM', '速度变化图', '候选红线', '选中红线', '分析完成', '应用 39 条红线', '主要速度 180']) assert.ok(s.text.includes(needle), `zh-CN missing ${needle}`);
  for (const obsolete of ['CANDIDATE LINES', 'ANALYSIS COMPLETE', 'TEMPO MAP', 'Re-analyze', 'Refine current', 'Apply 39 red lines']) assert.ok(!s.text.includes(obsolete), `zh-CN still shows ${obsolete}`);
  assert.equal(s.title, '排除此红线');
  assert.equal(s.canvas, '波形、速度变化图与候选红线');
  await capture('v674-timing-lab-zh-CN.png', { x: Math.floor(s.rect.x), y: Math.floor(s.rect.y), width: Math.ceil(s.rect.width), height: Math.ceil(s.rect.height), scale: 1 });
  await capture('v674-timing-lab-full-zh-CN.png');
  await evalJs(`document.querySelector('[data-testid="timing-candidate-row-21"]').click()`);
  await sleep(150);
  assert.match(await evalJs(`document.querySelector('[data-testid="timing-inspector"]').innerText`), /需复核/);
  s = await read();
  await capture('v674-timing-lab-review-zh-CN.png', { x: Math.floor(s.rect.x), y: Math.floor(s.rect.y), width: Math.ceil(s.rect.width), height: Math.ceil(s.rect.height), scale: 1 });
  await evalJs(`document.querySelector('[data-testid="timing-candidate-toggle-21"]').click()`);
  await sleep(100);
  assert.equal((await read()).title, '包含此红线');
  await evalJs(`document.querySelector('[data-testid="timing-candidate-toggle-21"]').click()`);
  await sleep(100);
  await evalJs(`document.querySelector('[data-testid="bpm-detect-apply"]').click()`);
  await sleep(120);
  s = await read();
  assert.ok(s.confirm.includes('确认替换：'));
  assert.ok(s.confirm.includes('29 条旧红线将被 39 条新红线替换'));
  assert.equal(s.apply, '确认替换');

  await switchLang('zh-TW');
  s = await read();
  for (const needle of ['細化現有譜面', '自動掃描', '補線傾向', '整體偏差', '平均偏差', '較大偏差', '速度變化圖', '候選紅線', '選中紅線', '分析完成', '確認替換']) assert.ok(s.text.includes(needle), `zh-TW missing ${needle}`);
  assert.ok(s.confirm.includes('確認替換：'), 'zh-TW confirm label should be converted');
  assert.ok(s.canvas.startsWith('波形、速度變化圖'), 'zh-TW canvas aria should be converted');
  await capture('v674-timing-lab-zh-TW-confirm.png', { x: Math.floor(s.rect.x), y: Math.floor(s.rect.y), width: Math.ceil(s.rect.width), height: Math.ceil(s.rect.height), scale: 1 });

  await switchLang('en');
  s = await read();
  assert.match(s.confirm, /29 old red lines will be replaced by 39/);
  assert.equal(s.apply, 'Confirm Replace');
  assert.ok(s.text.includes('CANDIDATE LINES') && !s.text.includes('候选红线'));
  await evalJs(`document.querySelector('[data-testid="timing-cancel"]').click()`);
  await sleep(150);
  const unchanged = await evalJs(`(() => ({ open:!!document.querySelector('[data-testid="bpm-detect-dialog"]'), red:window.__osuStore.beatmap.timingPoints.filter(t=>t.uninherited).length, green:window.__osuStore.beatmap.timingPoints.filter(t=>!t.uninherited).length, dirty:window.__osuStore.dirty }))()`);
  assert.deepEqual(unchanged, { open: false, red: 29, green: 167, dirty: false });
  console.log('V674_PALETTE_CDP_PASSED', JSON.stringify({ palette, en:true, zhCN:true, zhTW:true, switchedLive:true, unchanged }));
} finally {
  if (ws) ws.close();
  await killIsolated(proc, profile);
}
