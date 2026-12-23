// v688 real Electron 主线程冻结测量: 记住的密集弹簧配置打开浮窗耗时 / 预览控制点数
// 运行: npm run build 后 node verifier/v688/measure.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 9688;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
let ws;
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      target = targets.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
    } catch { /* not ready */ }
    if (!target) await sleep(500);
  }
  if (!target) throw new Error('no electron target');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let msgId = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
  const evalJs = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result?.result?.value;
  };
  await normalizeEnv(evalJs);
  await evalJs(`(() => {
    const store = window.__osuStore;
    const base = store.beatmap;
    const red = base.timingPoints.find(p => p.uninherited);
    window.__v688Run = async (len, den) => {
      const id = 688000 + len + den;
      const main = { id, type: 'slider', x: 100, y: 192, time: Math.round(red.time + red.beatLength * 8), newCombo: true, comboSkip: 0, hitSound: 0,
        curveType: 'L', curvePoints: [{ x: 100 + len, y: 192 }], slides: 1, length: len };
      store.load({ ...base, hitObjects: [main] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.select([id]); store.seek(main.time);
      localStorage.setItem('osu-editor:conv:anchorStamp', JSON.stringify({ rules: [{ uid: 'dense', priority: 1,
        template: { curveType: 'L', points: [{ x: 0, y: 0 }, { x: 64, y: 0 }] },
        intervalNum: 1, intervalDen: den, offsetNum: 0, offsetDen: 4, eraseNum: 0, eraseDen: 32, rotate: 90 }], keepDuration: true }));
      const t0 = performance.now();
      store.openConversion('anchorStamp');
      await new Promise(r => setTimeout(r, 0));
      const t1 = performance.now();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      const t2 = performance.now();
      // 浮窗保持打开时的事件循环延迟 (每 20ms 定时器 10 次, 若主线程被每帧重绘拖住会远超 200ms)
      const t3 = performance.now();
      let ticks = 0;
      await new Promise(res => { const id = setInterval(() => { ticks++; if (ticks >= 10) { clearInterval(id); res(); } }, 20); });
      const settleMs = Math.round(performance.now() - t3);
      const obj = store.conversionPreview && store.conversionPreview.objects[0];
      const el = document.querySelector('[data-dialog="anchorStamp"]');
      const out = { len, den, openMs: Math.round(t1 - t0), rafMs: Math.round(t2 - t0), cps: obj ? (obj.curvePoints || []).length + 1 : 0,
        previewLen: obj ? Math.round(obj.length) : 0, openSettleMs: settleMs,
        warnings: el ? [...el.querySelectorAll('div')].filter(x => typeof x.className === 'string' && x.className.includes('amber-300')).map(x => x.textContent) : [] };
      store.closeConversion();
      await new Promise(r => setTimeout(r, 80));
      return out;
    };
    // 打开时 window.__v688Run 引用了 store/red/base; 每次 store.load 会替换 store.beatmap — base 仍是原对象没问题。
    window.__v688Base = base;
  })()`);
  for (const [len, den] of [[300, 16], [500, 32], [500, 64], [2000, 64], [5000, 64], [2000, 128], [5000, 128], [300, 128]]) {
    const out = await evalJs(`window.__v688Run(${len}, ${den})`);
    console.log(JSON.stringify(out));
  }
} catch (e) {
  console.error('MEASURE_FAILED', String(e));
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  await killIsolated(electron, profile);
}
