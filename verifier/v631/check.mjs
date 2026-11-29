// v631: 25% 播放中/暂停中跳转及倍率切换必须作用于新时间，不得恢复旧流位置
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9566;
const { proc, profile } = launchIsolatedElectron(root, port, {
  exePath: process.env.PACKAGED_EXE ?? null,
  settingsPatch: {
    songsDir: 'F:\\Backup\\D\\osu!\\Songs',
    recents: [{ folderRel: 'beatmap-639217845366573336-audio', file: 'cygnus - Book of Dark Magic (None1637) [Magic].osu', label: 'v631' }],
  },
});
let ws, msgId = 0, failures = 0;
const pending = new Map(), exceptions = [];
const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
}
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
try {
  let target;
  for (let i = 0; i < 80 && !target; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); target = list.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url)); } catch { }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('找不到 Electron 页面');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text);
  };
  await send('Runtime.enable');
  await normalizeEnv(evalJs);
  await evalJs(`(() => { const s = window.__osuStore; s.setVolume('master', 0); s.seek(10000); s.setRate(0.25); s.play(); })()`);
  await sleep(1000);
  const started = await evalJs('window.__osuStore.positionMs()');
  ok(started >= 10000 && started < 10500, `25% 从指定位置起播 (${started.toFixed(1)}ms)`);

  await evalJs('window.__osuStore.seek(12000)');
  await sleep(400);
  const playingSeek = await evalJs('window.__osuStore.positionMs()');
  ok(playingSeek >= 12000 && playingSeek < 12400, `播放中跳转到 12000ms (${playingSeek.toFixed(1)}ms)`);

  await evalJs('window.__osuStore.pause(); window.__osuStore.seek(15000)');
  const pausedSeek = await evalJs('window.__osuStore.positionMs()');
  ok(Math.abs(pausedSeek - 15000) < 1, `暂停中跳转保持 15000ms (${pausedSeek.toFixed(1)}ms)`);
  await evalJs('window.__osuStore.play()');
  await sleep(400);
  const resumedSeek = await evalJs('window.__osuStore.positionMs()');
  ok(resumedSeek >= 15000 && resumedSeek < 15400, `暂停后跳转再从新位置播放 (${resumedSeek.toFixed(1)}ms)`);

  const beforeRate = await evalJs('window.__osuStore.positionMs()');
  await evalJs(`document.querySelector('[data-speed-input="0.5"]').click()`);
  await sleep(150);
  const afterRate = await evalJs('window.__osuStore.positionMs()');
  ok(afterRate >= beforeRate && afterRate - beforeRate < 250, `25%→50% 不跳到其他时间 (${(afterRate - beforeRate).toFixed(1)}ms)`);
  const native = await evalJs('window.__osuStore.bassSync?.seconds * 1000');
  ok(native >= afterRate - 100 && native < afterRate + 150, `原生流也切换到当前时间 (native=${native.toFixed(1)} timeline=${afterRate.toFixed(1)})`);
  await sleep(400);
  const nativeLater = await evalJs('window.__osuStore.bassSync?.seconds * 1000');
  const nativeAdvance = nativeLater - native;
  ok(nativeAdvance > 140 && nativeAdvance < 280, `50% 原生流按新倍率推进 (${nativeAdvance.toFixed(1)}ms/400ms)`);

  await evalJs('window.__osuStore.pause()');
  ok(exceptions.length === 0, `无页面异常 (${exceptions.join('; ')})`);
} catch (e) { failures++; console.error('  FAIL:', e?.stack ?? e); }
finally { if (ws) ws.close(); await killIsolated(proc, profile); }
console.log(failures ? `VERIFIER_V631_FAILED: ${failures}` : 'VERIFIER_V631_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
