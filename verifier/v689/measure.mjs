// v689 baseline measurement: opening "自定义控件布局" (Custom UI Layout) causes severe lag/recursive UI_CONTROLS growth
// run: npm run build; node verifier/v689/measure.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 9689;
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
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
    return r.result?.result?.value;
  };
  await normalizeEnv(evalJs);
  const res = await evalJs(`(async () => {
    const countUi = () => document.querySelectorAll('[data-ui-id]').length;
    const snap = () => ({ ui: countUi(), nodes: document.querySelectorAll('[data-ui-tree-node]').length, rows: document.querySelectorAll('[data-dialog="ui-layout-editor"] [data-ui-tree-node]').length });
    const before = snap();
    const t0 = performance.now();
    document.querySelector('[data-ui-layout-open]').click();
    await new Promise(r => setTimeout(r, 0));
    const t1 = performance.now();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
    const t2 = performance.now();
    const s1 = snap();
    await new Promise(r => setTimeout(r, 400));
    const s2 = snap();
    // event loop latency after it settles
    let ticks = 0; const s0 = performance.now();
    await new Promise(res => { const id = setInterval(() => { ticks++; if (ticks >= 5) { clearInterval(id); res(); } }, 20); });
    const settleMs = Math.round(performance.now() - s0);
    const s3 = snap();
    // measure a simple click on the search field + delay
    const inp = document.querySelector('[data-ui-layout="search"]');
    const inpExists = !!inp;
    return { before, s1, s2, s3, openMs: Math.round(t1 - t0), rafMs: Math.round(t2 - t0), settleMs, inpExists,
      dialogText: document.querySelector('[data-dialog="ui-layout-editor"]')?.innerText.slice(0, 300) };
  })()`);
  console.log(JSON.stringify(res, null, 2));
} catch (e) { console.error('MEASURE_FAILED', String(e)); process.exitCode = 1; }
finally { try { ws?.close(); } catch {} await killIsolated(electron, profile); }
