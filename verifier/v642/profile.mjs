// v642: 指定大型谱面的暂停滚轮性能采样。MAP_FILE 指向真实 .osu 文件。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const mapFile = process.env.MAP_FILE;
if (!mapFile) throw new Error('请通过 MAP_FILE 指定 .osu 文件');
const port = Number(process.env.CDP_PORT ?? 9642);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const parserBundle = path.join(root, 'verifier/v642/.parser.mjs');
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
  await evalJs(`window.__osuStore.load(${JSON.stringify(beatmap)}, null)`);
  await sleep(2000);
  const map = await evalJs(`(() => { const s = window.__osuStore; return {
    title: s.beatmap?.metadata.title, objects: s.beatmap?.hitObjects.length,
    timing: s.beatmap?.timingPoints.length, dataVersion: s.getDataVersion(),
  }; })()`);
  console.log('map:', map);
  if (map.title !== 'A Capriccio in Blue' && process.env.REQUIRE_CAPRICCIO === '1') throw new Error('目标谱面加载失败');
  await evalJs(`(() => {
    const s = window.__osuStore;
    s.pause(); s.tool = 'select'; s.clearSelection();
    const p = window.__v642 = { seek: [], dirty: [], emit: [], dataBefore: s.getDataVersion() };
    for (const name of ['seek', 'refreshDirty', 'emit']) {
      const original = s[name];
      s[name] = function(...args) {
        const start = performance.now();
        try { return original.apply(this, args); }
        finally { p[name === 'refreshDirty' ? 'dirty' : name].push(performance.now() - start); }
      };
    }
    for (const key of ['__perfRender', '__perfScene', '__perfSel', '__perfTlA', '__perfTlB']) window[key] = [];
  })()`);
  await send('Profiler.enable');
  await send('Profiler.setSamplingInterval', { interval: 100 });
  await send('Profiler.start');
  const result = await evalJs(`(async () => {
    const s = window.__osuStore, p = window.__v642;
    const canvas = document.querySelector('canvas.cursor-crosshair');
    if (!canvas) throw new Error('找不到游玩区画布');
    const rect = canvas.getBoundingClientRect();
    const start = performance.now();
    let frames = 0;
    const count = () => { frames++; if (performance.now() - start < 30000) requestAnimationFrame(count); };
    requestAnimationFrame(count);
    for (let i = 0; i < 80; i++) {
      canvas.dispatchEvent(new WheelEvent('wheel', {
        clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
        deltaY: 120, deltaMode: 0, bubbles: true, cancelable: true,
      }));
      await new Promise(r => setTimeout(r, 16));
    }
    const wall = performance.now() - start;
    const stats = values => {
      const a = [...values].sort((x, y) => x - y);
      return { count: a.length, total: +(a.reduce((n, v) => n + v, 0)).toFixed(1),
        avg: +(a.reduce((n, v) => n + v, 0) / Math.max(1, a.length)).toFixed(2),
        p95: +(a[Math.floor(a.length * .95)] ?? 0).toFixed(2), max: +(a.at(-1) ?? 0).toFixed(2) };
    };
    return { wall: +wall.toFixed(1), frames, fps: +(frames / wall * 1000).toFixed(1),
      time: s.currentTime, dataVersionDelta: s.getDataVersion() - p.dataBefore,
      seek: stats(p.seek), dirty: stats(p.dirty), emit: stats(p.emit),
      render: stats(window.__perfRender), scene: stats(window.__perfScene), selection: stats(window.__perfSel),
      timelineTop: stats(window.__perfTlA), timelineBottom: stats(window.__perfTlB) };
  })()`);
  const { profile: cpu } = (await send('Profiler.stop')).result;
  const rows = cpu.nodes.filter(n => n.hitCount).map(n => ({
    fn: n.callFrame.functionName || '(anonymous)', line: n.callFrame.lineNumber + 1,
    url: n.callFrame.url.split('/').pop(), hits: n.hitCount,
  })).sort((a, b) => b.hits - a.hits).slice(0, 30);
  const report = { map, result, cpuTop: rows };
  fs.writeFileSync(path.join(root, 'verifier/v642/profile-results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  ws?.close();
  await killIsolated(proc, profile);
}
