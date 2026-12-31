// v619: BASS 唯一时间源, hitsound 共用 AudioClock 映射; 无 Available 动态缓冲
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
const store = fs.readFileSync(path.join(root, 'src/osu/store.ts'), 'utf8');
const driver = fs.readFileSync(path.join(root, 'src/osu/clock/BassPlaybackDriver.ts'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(!sidecar.includes('positionTimer') && driver.includes('startPositionPolling'), '侧车无位置定时器, 渲染端按需查询 BASS 流位置 (v625/v649)');
ok(driver.includes('gen !== this.bassGen') && driver.includes('startPositionPolling'), '旧流查询经 bassGen 丢弃 (v625/v649)');
ok(store.includes('this.clock!.onStartedAtCtxTime(this.actx!.currentTime, seconds * 1000 + this.appliedPlaybackOffsetMs())'),
  'hitsound 的 AudioClock 使用 BASS 流位置 + lazer 偏移层 (v625/v649/v726)');
ok(driver.includes('p.seconds * 1000 + (performance.now() - p.atMs) * rate'), '时间轴由 BASS 原始位置推进 (v624/v649)');
ok(store.includes('const bassPosition = this.bassActive ? this.positionMs() : null'), '暂停保留 BASS 位置');

const port = 9561, sleep = ms => new Promise(r => setTimeout(r, ms));
const { proc, profile } = launchIsolatedElectron(root, port, {
  exePath: process.env.PACKAGED_EXE ?? null,
  settingsPatch: {
    songsDir: 'F:\\Backup\\D\\osu!\\Songs',
    recents: [{ folderRel: 'beatmap-639217845366573336-audio', file: 'cygnus - Book of Dark Magic (None1637) [Magic].osu', label: 'v619' }],
  },
});
let ws, msgId = 0;
const pending = new Map(), exceptions = [];
const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
}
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
  // 大谱面的音频解码可能晚于 beatmap 就绪；等待实际播放依赖，避免把未起播误报为 BASS 回退。
  await evalJs(`(async () => {
    const s = window.__osuStore;
    for (let i = 0; i < 120 && !(s.audioBuffer && s.actx && s.clock && s.audioUrl); i++) await new Promise(r => setTimeout(r, 250));
    if (!(s.audioBuffer && s.actx && s.clock && s.audioUrl)) throw new Error('音频未就绪');
    s.setVolume('master', 0); s.seek(0); s.playbackRate = 0.25; s.play();
  })()`);
  const sync = await evalJs(`(async () => {
    const s = window.__osuStore;
    for (let i = 0; i < 60 && !(s.bassActive && s.bassSync); i++) await new Promise(r => setTimeout(r, 250));
    return { bass: s.bassActive, sync: s.bassSync, now: performance.now(), current: s.positionMs(), clockRaw: s.clock.rawNowMs() };
  })()`);
  ok(sync.bass && sync.sync, `25% BASS 唯一时间源运行 (${JSON.stringify(sync)})`);
  if (sync.sync) {
    const expected = sync.sync.seconds * 1000 + (sync.now - sync.sync.atMs) * 0.25;
    ok(Math.abs(sync.current - expected) < 20, `时间轴与 BASS 位置差 <20ms (${(sync.current - expected).toFixed(1)}ms)`);
    ok(Math.abs(sync.clockRaw - expected) < 20, `hitsound 时钟与 BASS 位置差 <20ms (${(sync.clockRaw - expected).toFixed(1)}ms)`);
  }
  const perf = await evalJs(`(async () => {
    const s = window.__osuStore, intervals = [], positions = [];
    let prev = performance.now();
    for (let i = 0; i < 120; i++) {
      await new Promise(requestAnimationFrame);
      const now = performance.now(); intervals.push(now - prev); prev = now; positions.push(s.positionMs());
    }
    intervals.shift(); positions.shift();
    const sorted = [...intervals].sort((a,b) => a-b);
    let maxBack = 0;
    for (let i = 1; i < positions.length; i++) maxBack = Math.max(maxBack, positions[i-1] - positions[i]);
    return { avg: intervals.reduce((a,b) => a+b, 0) / intervals.length, p95: sorted[Math.floor(sorted.length*.95)], maxBack, net: positions.at(-1) - positions[0] };
  })()`);
  ok(perf.avg < 12 && perf.p95 < 25, `25% 帧耗时正常 avg=${perf.avg.toFixed(2)}ms p95=${perf.p95.toFixed(2)}ms`);
  // v637 已明确删除视觉高水位：IPC 回执的时间戳与原生采样时刻不完全相同，允许亚毫秒/数毫秒重锚定回退；
  // 必须同时验证整段持续推进，避免用旧版 <=0.01ms 断言迫使生产代码重新引入永久高水位。
  ok(perf.maxBack < 5 && perf.net > 50, `位置持续推进且采样回退 <5ms (回退=${perf.maxBack}ms, 净前进=${perf.net}ms)`);
  const paused = await evalJs(`(() => { const s = window.__osuStore, before = s.positionMs(); s.pause(); return { before, paused: s.currentTime }; })()`);
  ok(Math.abs(paused.before - paused.paused) < 20, `暂停保留 BASS 位置 (${(paused.paused - paused.before).toFixed(1)}ms)`);
  await sleep(100); await evalJs('window.__osuStore.play()'); await sleep(300);
  const resumed = await evalJs('window.__osuStore.positionMs()');
  ok(resumed >= paused.paused && resumed - paused.paused < 150, `恢复不随机提前 (${(resumed - paused.paused).toFixed(1)}ms)`);
  await evalJs('window.__osuStore.pause()');
  ok(exceptions.length === 0, `无页面异常 (${exceptions.join('; ')})`);
} catch (e) { failures++; console.error('  FAIL:', e?.stack ?? e); }
finally { if (ws) ws.close(); await killIsolated(proc, profile); }
console.log(failures ? `VERIFIER_V619_FAILED: ${failures}` : 'VERIFIER_V619_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
