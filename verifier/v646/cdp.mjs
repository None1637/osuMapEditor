// v646: 真实 Electron 三入口一致性 — 菜单、快捷键、Inspector 不得产生不同编辑结果。
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 9646;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      target = targets.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
    } catch { /* not ready */ }
    if (!target) await sleep(500);
  }
  if (!target) throw new Error('找不到 Electron 页面目标');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let msgId = 0;
  const pending = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(resolve => {
    const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
  });
  const evalJs = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result?.result?.value;
  };
  await normalizeEnv(evalJs);
  await evalJs(`(() => {
    const store = window.__osuStore;
    const base = store.beatmap;
    const objects = [
      { id: 646001, type: 'slider', x: 100, y: 100, time: 1000, curveType: 'L', curvePoints: [{ x: 220, y: 100 }], slides: 1, length: 120, hitSound: 0 },
      { id: 646002, type: 'circle', x: 300, y: 200, time: 2000, hitSound: 0 },
    ];
    store.load({ ...base, hitObjects: objects }, store.audioUrl);
    store.pause(); store.tool = 'select'; store.select([646001]);
  })()`);
  await sleep(150);

  const openBy = async source => {
    await evalJs(`(() => {
      const store = window.__osuStore;
      store.closeConversion(); store.select([646001]); document.activeElement?.blur();
    })()`);
    await sleep(60);
    if (source === 'menu') await evalJs(`window.__osuMenuCmd({ type: 'compose-stream' })`);
    else if (source === 'hotkey') await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))`);
    else await evalJs(`document.querySelector('[data-conv-open="stream"]').click()`);
    await sleep(60);
    return evalJs(`window.__osuStore.conversionDialog`);
  };
  const opened = [];
  for (const source of ['menu', 'hotkey', 'inspector']) opened.push(await openBy(source));
  assert(JSON.stringify(opened) === JSON.stringify(['stream', 'stream', 'stream']), `转连打三入口均打开同一窗口 (${opened.join('/')})`);

  const mergeBy = async source => {
    await evalJs(`(() => {
      const store = window.__osuStore;
      const base = store.beatmap;
      store.load({ ...base, hitObjects: [
        { id: 646101, type: 'circle', x: 100, y: 100, time: 1000, hitSound: 0 },
        { id: 646102, type: 'circle', x: 220, y: 160, time: 2000, hitSound: 0 },
      ] }, store.audioUrl);
      store.pause(); store.tool = 'select'; store.select([646101, 646102]);
    })()`);
    await sleep(100);
    if (source === 'menu') await evalJs(`window.__osuMenuCmd({ type: 'compose-merge' })`);
    else await evalJs(`document.querySelector('[data-conv-apply="merge"]').click()`);
    await sleep(80);
    return evalJs(`(() => {
      const os = window.__osuStore.beatmap.hitObjects;
      return os.length === 1 ? (({ type, x, y, time, curveType, curvePoints, length }) => ({ type, x, y, time, curveType, curvePoints, length }))(os[0]) : os;
    })()`);
  };
  const menuMerge = await mergeBy('menu');
  const inspectorMerge = await mergeBy('inspector');
  assert(menuMerge?.type === 'slider' && inspectorMerge?.type === 'slider', '菜单和侧栏合并都生成一个滑条');
  assert(JSON.stringify(menuMerge) === JSON.stringify(inspectorMerge), '菜单和侧栏合并结果（除新 ID 外）逐字段一致');

  const duplicateBy = async source => {
    await evalJs(`(() => {
      const store = window.__osuStore;
      store.load({ ...store.beatmap, hitObjects: [{ id: 646201, type: 'circle', x: 120, y: 120, time: 1000, hitSound: 0 }] }, store.audioUrl);
      store.pause(); store.closeConversion(); store.select([646201]); document.activeElement?.blur();
    })()`);
    await sleep(60);
    if (source === 'menu') await evalJs(`window.__osuMenuCmd({ type: 'edit-duplicate' })`);
    else if (source === 'hotkey') await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', code: 'KeyD', ctrlKey: true, bubbles: true, cancelable: true }))`);
    else await evalJs(`document.querySelector('[data-conv-open="duplicate"]').click()`);
    await sleep(60);
    return evalJs(`window.__osuStore.conversionDialog`);
  };
  const duplicateOpened = [];
  for (const source of ['menu', 'hotkey', 'inspector']) duplicateOpened.push(await duplicateBy(source));
  assert(JSON.stringify(duplicateOpened) === JSON.stringify(['duplicate', 'duplicate', 'duplicate']), `批量复制三入口均打开同一窗口 (${duplicateOpened.join('/')})`);

  ws.close();
} catch (e) {
  failures++;
  console.error('  FAIL:', e?.stack ?? e);
} finally {
  await killIsolated(electron, profile);
}
console.log(failures ? `VERIFIER_V646_CDP_FAILED: ${failures}` : 'VERIFIER_V646_CDP_ALL_PASSED');
process.exit(failures ? 1 : 0);
