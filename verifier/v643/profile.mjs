// v643: 大型谱面暂停后恢复播放的主线程长任务采样。MAP_FILE 指向真实 .osu。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mapFile = process.env.MAP_FILE;
if (!mapFile) throw new Error('请通过 MAP_FILE 指定 .osu 文件');
const port = Number(process.env.CDP_PORT ?? 9643);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const parserBundle = path.join(root, 'verifier/v643/.parser.mjs');
await build({ entryPoints: [path.join(root, 'src/osu/parser.ts')], bundle: true, format: 'esm', platform: 'node', outfile: parserBundle });
const { parseOsu } = await import(pathToFileURL(parserBundle).href);
fs.unlinkSync(parserBundle);
const beatmap = parseOsu(fs.readFileSync(mapFile, 'utf8'));
const { proc, profile } = launchIsolatedElectron(root, port, {
  exePath: process.env.PACKAGED_EXE,
  settingsPatch: { firstRun: false, recents: [] },
});
let ws;
try {
  let target;
  for (let i = 0; i < 90 && !target; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = targets.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
    } catch { }
    if (!target) await sleep(500);
  }
  if (!target) throw new Error('找不到 Electron 页面');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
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
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
    return r.result?.result?.value;
  };
  await normalizeEnv(evalJs, { timeoutS: 60 });
  await evalJs(`(() => { const s = window.__osuStore; const audio = s.audioUrl; s.load(${JSON.stringify(beatmap)}, audio); s.seek(1000); })()`);
  await evalJs(`(async () => { const s = window.__osuStore; for (let i = 0; i < 120 && !s.audioBuffer; i++) await new Promise(r => setTimeout(r, 250)); return !!s.audioBuffer; })()`);
  await sleep(2000);
  await evalJs(`(() => {
    const s = window.__osuStore;
    s.pause(); s.seek(1000); s.setRate(1);
    const p = window.__v643 = { start: 0, dataBefore: 0, dirty: [], emit: [], stars: [], longtasks: [] };
    for (const name of ['refreshDirty', 'emit']) {
      const original = s[name];
      s[name] = function(...args) {
        const begin = performance.now();
        try { return original.apply(this, args); }
        finally { p[name === 'refreshDirty' ? 'dirty' : name].push({ at: begin - p.start, ms: performance.now() - begin }); }
      };
    }
    const setStar = s.setStarRating;
    s.setStarRating = function(...args) { p.stars.push(performance.now() - p.start); return setStar.apply(this, args); };
    window.__v643Observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) p.longtasks.push({ at: e.startTime - p.start, ms: e.duration });
    });
    window.__v643Observer.observe({ type: 'longtask', buffered: false });
    for (const key of ['__perfRender', '__perfScene', '__perfSel', '__perfTlA', '__perfTlB']) window[key] = [];
  })()`);
  await sleep(1500);
  await send('Profiler.enable');
  await send('Profiler.setSamplingInterval', { interval: 100 });
  await send('Profiler.start');
  const result = await evalJs(`(async () => {
    const s = window.__osuStore, p = window.__v643;
    p.dataBefore = s.getDataVersion(); p.start = performance.now();
    const gaps = []; let previous = p.start; let frames = 0;
    const frame = now => { gaps.push(now - previous); previous = now; frames++; if (now - p.start < 2000) requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
    const pauseBegin = performance.now(); s.pause(); const pauseMs = performance.now() - pauseBegin;
    const playBegin = performance.now(); s.play(); const playMs = performance.now() - playBegin;
    await new Promise(r => setTimeout(r, 2100));
    s.pause(); window.__v643Observer.disconnect();
    const sorted = [...gaps].sort((a, b) => a - b);
    const stats = values => ({ count: values.length,
      total: +values.reduce((n, v) => n + v.ms, 0).toFixed(1),
      max: +Math.max(0, ...values.map(v => v.ms)).toFixed(1) });
    return { pauseMs: +pauseMs.toFixed(2), playMs: +playMs.toFixed(2), frames,
      dataVersionDelta: s.getDataVersion() - p.dataBefore,
      dirty: stats(p.dirty), emit: stats(p.emit), stars: p.stars, longtasks: p.longtasks,
      frameP95: +(sorted[Math.floor(sorted.length * .95)] ?? 0).toFixed(1),
      frameMax: +Math.max(0, ...gaps).toFixed(1), framesOver34: gaps.filter(v => v > 34).length };
  })()`);
  const { profile: cpu } = (await send('Profiler.stop')).result;
  const cpuTop = cpu.nodes.filter(n => n.hitCount).map(n => ({
    fn: n.callFrame.functionName || '(anonymous)', line: n.callFrame.lineNumber + 1,
    url: n.callFrame.url.split('/').pop(), hits: n.hitCount,
  })).sort((a, b) => b.hits - a.hits).slice(0, 30);
  const report = { result, cpuTop };
  fs.writeFileSync(path.join(root, 'verifier/v643/profile-results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  ws?.close();
  await killIsolated(proc, profile);
}
