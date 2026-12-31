// v726: 严格按 lazer 的 FramedBeatmapClock 结构 — BASS/Track 只回报原始位置,
//   时钟层依次应用 Interpolating 行为、平台偏移 (Windows 15ms / 实验 WASAPI -25ms, 真实时间×rate)、
//   用户全局音频偏移 (真实时间×rate)、每图偏移 (直接加谱面时间).
//   Seek = Track 定位到 目标谱面时间 − TotalAppliedOffset; 当前时间 = Track 位置 + TotalAppliedOffset.
// 反馈: 用户质疑 v725 写死 19.5ms 补偿, 要求严格按 lazer 结构做.
// 运行: npm run build && npm run build:bass 后 node verifier/v726/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A) 源码契约: lazer 结构');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 726, `package: 0.1.4 + osuMapEditorBuild ≥ 726 (实际 ${pkg.osuMapEditorBuild})`);

  const sidecar = read('native/BassAudioSidecar/Program.cs');
  assert(/return seconds;/.test(sidecar) && !/TempoLatencySourceSeconds|deviceLatencySeconds|deviceInfo\.Latency|Bass\.GetInfo\(/.test(sidecar),
    'sidecar: 只回报 BASS 原始流位置 (无 Tempo 固定补偿、无设备延迟×倍率)');
  assert(!/DataFlags\.Available/.test(sidecar), 'sidecar: 不读取 Available');

  const po = read('src/osu/playbackOffsets.ts');
  assert(/export const WINDOWS_BASE_AUDIO_OFFSET = 15;/.test(po) && /export const WINDOWS_EXPERIMENTAL_AUDIO_OFFSET = -25;/.test(po),
    'playbackOffsets: lazer Windows 平台常量 15ms / 实验 WASAPI -25ms');
  assert(/export function platformAudioOffsetMs\(windows: boolean, experimentalWasapi = false\)/.test(po) && /WINDOWS_BASE_AUDIO_OFFSET \+ \(experimentalWasapi \? WINDOWS_EXPERIMENTAL_AUDIO_OFFSET : 0\)/.test(po),
    'playbackOffsets: 平台偏移按 Windows / 实验 WASAPI 条件计算');
  assert(/export function totalAppliedOffsetMs\(platformOffsetMs: number, userAudioOffsetMs: number, beatmapOffsetMs: number, rate: number\): number \{\s*return platformOffsetMs \* rate \+ userAudioOffsetMs \* rate \+ beatmapOffsetMs;\s*\}/.test(po),
    'playbackOffsets: TotalAppliedOffset = (平台+用户)×rate + 每图 (OffsetCorrectionClock 与 FramedOffsetClock 语义)');
  assert(/export function getUserAudioOffsetMs\(\)/.test(po) && /export function setUserAudioOffsetMs\(v: number\)/.test(po)
    && /export function getBeatmapOffsetMs\(key: string\)/.test(po) && /export function setBeatmapOffsetMs\(key: string, v: number\)/.test(po)
    && /export function beatmapOffsetKey\(bm: Beatmap, source: MapSource \| null\): string/.test(po),
    'playbackOffsets: 用户全局偏移 + 每图偏移的持久化 API');
  assert(/localStorage\.setItem\(LS_KEY, JSON\.stringify\(stored\)\)/.test(po) && /osu-editor:playback-offsets-v1/.test(po),
    'playbackOffsets: 偏移设置持久化到 localStorage');

  const store = read('src/osu/store.ts');
  assert(/import \{[\s\S]{0,400}platformAudioOffsetForRuntime, totalAppliedOffsetMs, getUserAudioOffsetMs, setUserAudioOffsetMs as applyUserAudioOffsetMs/.test(store),
    'store: 引入 playbackOffsets 偏移层');
  assert(/usesBassTempo\(\): boolean \{[\s\S]{0,300}return this\.playbackRate !== 1 && !this\.rateAdjustPitch && !this\.bassUnavailable && !!this\.audioUrl && !!getElectronAPI\(\);/.test(store)
    && /platformOffsetMs\(\): number \{ return this\.usesBassTempo\(\) \? platformAudioOffsetForRuntime\(false\) : 0; \}/.test(store),
    'store: 平台偏移只应用于 BASS Tempo 通道 (lazer 该常量针对 BASS 时间)');
  assert(/appliedPlaybackOffsetMs\(\): number \{\s*return totalAppliedOffsetMs\(this\.platformOffsetMs\(\), getUserAudioOffsetMs\(\), this\.beatmapOffsetMs, this\.playbackRate\);\s*\}/.test(store),
    'store: 当前 TotalAppliedOffset 由平台/用户/每图/rate 计算');
  assert(/const bassPosition = this\.bassDriver\.positionMs\(this\.playbackRate\);[\s\S]{0,200}bassPosition !== null \? bassPosition \+ this\.appliedPlaybackOffsetMs\(\) : this\.clock\.heardNowMs\(\)/.test(store),
    'store.positionMs: BASS 原始位置 + 偏移层作为谱面时钟');
  assert(/this\.clock!\.onStartedAtCtxTime\(this\.actx!\.currentTime, seconds \* 1000 \+ this\.appliedPlaybackOffsetMs\(\)\)/.test(store),
    'store: BASS 位置锚定时钟时加同一偏移层 (hitsound 与显示同钟)');
  assert(/const appliedOffset = this\.appliedPlaybackOffsetMs\(\);[\s\S]{0,200}rawOffset0 = Math\.max\(0, \(this\.currentTime - appliedOffset\) \/ 1000\)/.test(store),
    'store.play: Track 定位 = 当前谱面时间 − TotalAppliedOffset');
  assert(/rawMs = Math\.max\(0, Math\.round\(\(t - appliedOffset\) \/ 1000 \* sr\) \/ sr \* 1000\);[\s\S]{0,100}t = rawMs \+ appliedOffset;/.test(store),
    'store.seekWhilePlaying: Track 定位 = 目标谱面时间 − 偏移, 再吸附采样网格; 时钟用 raw + 偏移');
  assert(/this\.audio\.currentTime = Math\.max\(0, \(this\.currentTime - this\.appliedPlaybackOffsetMs\(\)\) \/ 1000\);/.test(store),
    'store: HTML 回退同样 谱面时间 − 偏移 定位 Track');
  assert(/beatmapOffsetKey\(bm, source\)/.test(store) && /this\.beatmapOffsetMs = getBeatmapOffsetMs\(this\.beatmapOffsetStorageKey\)/.test(store),
    'store.load: 每图偏移按谱面键载入');
  assert(/setUserAudioOffset\(ms: number\)/.test(store) && /setBeatmapOffset\(ms: number\)/.test(store) && /reanchorAfterOffsetChange\(/.test(store),
    'store: 提供用户/每图偏移设置, 播放中改动即时重锚谱面时钟并重排 hitsound/循环');
  assert(/const beatmapOffsetStorageKey|private beatmapOffsetStorageKey/.test(store), 'store: 每图偏移存储键');

  const vp = read('src/components/VolumePanel.tsx');
  assert(/data-audio-offset-row="user"/.test(vp) && /data-audio-offset-row="beatmap"/.test(vp)
    && /testid="audio-offset-user"/.test(vp) && /testid="audio-offset-beatmap"/.test(vp)
    && /store\.setUserAudioOffset\(v\)/.test(vp) && /store\.setBeatmapOffset\(v\)/.test(vp),
    'VolumePanel: 全局音频偏移 + 本图偏移输入框');
  const zh = read('src/i18n/dicts/zh-CN/panels.ts');
  for (const k of ['volume.audio_offset', 'volume.audio_offset_desc', 'volume.beatmap_offset', 'volume.beatmap_offset_desc', 'volume.offsets_note']) {
    assert(new RegExp(`'${k.replace('.', '\\.')}'`).test(zh), `zh-CN 文案 ${k}`);
  }
}

console.log('== B) 纯函数: offset 层数学/持久化/键');
{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v726/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 平台/用户/每图偏移层 + seek + 滚轮 + UI/持久化');
{
  const dir = path.join(root, 'verifier/v726');
  const sampleRate = 48000, seconds = 6;
  const wav = Buffer.alloc(44 + sampleRate * seconds * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + sampleRate * seconds * 2, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(sampleRate * seconds * 2, 40);
  fs.writeFileSync(path.join(dir, 'offset-test.wav'), wav);
  fs.writeFileSync(path.join(dir, 'test.osu'), `osu file format v14\n\n[General]\nAudioFilename: offset-test.wav\nMode: 0\n\n[Metadata]\nTitle:SlowWheel\nArtist:Test\nCreator:Test\nVersion:25\n\n[TimingPoints]\n0,250,4,2,0,100,1,0\n\n[HitObjects]\n`);
  const PORT = 9736;
  const { proc, profile } = launchIsolatedElectron(root, PORT, { settingsPatch: { songsDir: dir, recents: [{ folderRel: '.', file: 'test.osu', label: 'v726' }] } });
  let ws, msgId = 0;
  const pending = new Map(), exceptions = [];
  const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
  const evalJs = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800)); return r.result?.result?.value; };
  try {
    let target;
    for (let i = 0; i < 100 && !target; i++) {
      try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); target = list.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url)); } catch { /* not ready */ }
      if (!target) await sleep(250);
    }
    if (!target) throw new Error('找不到 Electron 页面');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); };
    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    for (let i = 0; i < 60 && !await evalJs('!!window.__osuStore.audioBuffer'); i++) await sleep(200);
    await evalJs(`(() => { const s = window.__osuStore; const b = s.beatmap; s.load({ ...b, metadata: { ...b.metadata } }, s.audioUrl); })()`);
    await sleep(500);
    await evalJs(`window.__osuStore.setVolume('master', 0); window.__osuStore.setVolume('effects', 0);`);
    await evalJs(`document.querySelector('[data-speed-input="0.25"]').click(); window.__osuStore.togglePlay()`);
    await sleep(1500);
    const snap = () => evalJs(`(() => { const s = window.__osuStore; const raw = s.bassDriver.positionMs(s.playbackRate); const pos = s.positionMs(); return { raw, pos, clockRaw: s.clock.rawNowMs(), applied: s.appliedPlaybackOffsetMs(), platform: s.platformOffsetMs(), user: s.userAudioOffsetMs, beatmap: s.beatmapOffsetMs, rate: s.playbackRate, bass: s.bassActive, usesBass: s.usesBassTempo(), playing: s.playing }; })()`);
    let a = await snap();
    assert(a.bass && a.usesBass && a.platform === 15 && a.user === 0 && a.beatmap === 0 && Math.abs(a.applied - 3.75) < 1e-9,
      `25% BASS 默认: applied = (平台15+用户0)×0.25 + 每图0 = 3.75ms (实际 ${a.applied})`);
    assert(Math.abs((a.pos - a.raw) - a.applied) < 1.5, `显示 = BASS Track 原始位置 + applied (差 ${(a.pos - a.raw - a.applied).toFixed(2)}ms)`);
    assert(Math.abs(a.clockRaw - a.pos) < 8, `hitsound AudioClock 与显示同钟 (差 ${(a.clockRaw - a.pos).toFixed(2)}ms)`);

    await evalJs(`window.__osuStore.setUserAudioOffset(40)`); await sleep(80);
    let b = await snap();
    assert(b.user === 40 && Math.abs(b.applied - 13.75) < 1e-9, `用户偏移 40ms 真实时间: applied = (15+40)×0.25 = 13.75ms (实际 ${b.applied})`);
    assert(Math.abs((b.pos - b.raw) - 13.75) < 1.5, `用户偏移后 显示 = raw + 13.75 (差 ${(b.pos - b.raw - 13.75).toFixed(2)}ms)`);

    await evalJs(`window.__osuStore.setBeatmapOffset(16)`); await sleep(80);
    let c = await snap();
    assert(c.beatmap === 16 && Math.abs(c.applied - 29.75) < 1e-9, `每图偏移 16ms 直接加谱面时间: applied = 13.75 + 16 = 29.75ms (实际 ${c.applied})`);
    assert(Math.abs((c.pos - c.raw) - 29.75) < 1.5, `每图偏移后 显示 = raw + 29.75 (差 ${(c.pos - c.raw - 29.75).toFixed(2)}ms)`);
    assert(Math.abs((c.raw - b.raw) - (c.pos - b.pos - 16)) < 70, `播放中改偏移: 位置跳变来自谱面时钟 16ms, Track 位置连续 (raw Δ=${(c.raw - b.raw).toFixed(1)}, pos Δ=${(c.pos - b.pos).toFixed(1)})`);

    await evalJs(`window.__osuStore.seekWhilePlaying(2000)`); await sleep(800);
    let d = await snap();
    assert(d.bass && d.pos >= 2000 && d.pos < 2400, `播放中 seek 到 2000ms 后显示约 2000+ (实际 ${d.pos?.toFixed(1)})`);
    assert(Math.abs((d.pos - d.raw) - 29.75) < 2, `seek 后 显示 = raw + applied 29.75 (差 ${(d.pos - d.raw - 29.75).toFixed(2)}ms)`);
    assert(Math.abs(d.clockRaw - d.pos) < 8, `seek 后 hitsound 时钟与显示一致 (差 ${(d.clockRaw - d.pos).toFixed(2)}ms)`);
    assert(Math.abs(d.raw + 29.75 - 2000) < 1500, `BASS Track 原始位置 ≈ 目标 2000 − 偏移 29.75 (实际 raw=${d.raw?.toFixed(1)})`);

    const center = await evalJs(`(() => { const c = [...document.querySelectorAll('canvas')].find(c => c.className.includes('cursor-crosshair')); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const beforeW = await evalJs('window.__osuStore.positionMs()');
    for (let i = 0; i < 3; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: center.x, y: center.y, deltaX: 0, deltaY: 120, modifiers: 0 }); await sleep(90); }
    await sleep(300);
    const afterW = await evalJs('window.__osuStore.positionMs()');
    assert(afterW - beforeW > 1100 && afterW - beforeW < 2100, `240BPM 3 格滚轮前进约 1500ms (2 白线/格; 实际 ${(afterW - beforeW).toFixed(1)}ms)`);

    await evalJs(`window.__osuStore.setVolumePanelOpen(true)`); await sleep(250);
    const ui = await evalJs(`(() => ({ user: document.querySelector('[data-conv="audio-offset-user"]')?.value ?? null, beatmap: document.querySelector('[data-conv="audio-offset-beatmap"]')?.value ?? null, rows: [...document.querySelectorAll('[data-audio-offset-row]')].map(e => e.getAttribute('data-audio-offset-row')) }))()`);
    assert(ui.user === '40' && ui.beatmap === '16' && ui.rows.join(',') === 'user,beatmap', `音量面板显示全局/本图偏移输入框 (${JSON.stringify(ui)})`);
    await evalJs(`(() => { const el = document.querySelector('[data-conv="audio-offset-user"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '12'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(150);
    const afterUi = await evalJs(`({ user: window.__osuStore.userAudioOffsetMs, applied: window.__osuStore.appliedPlaybackOffsetMs() })`);
    assert(afterUi.user === 12 && Math.abs(afterUi.applied - ((15 + 12) * 0.25 + 16)) < 1e-9, `UI 改全局偏移 12ms 生效 (user=${afterUi.user}, applied=${afterUi.applied})`);

    await evalJs(`(() => { const s = window.__osuStore; s.pause(); const base = s.beatmap; s.setBeatmapOffset(16); s.load({ ...base, metadata: { ...base.metadata, title: 'OtherMapV726' } }, s.audioUrl); })()`);
    await sleep(600);
    const other = await evalJs(`({ off: window.__osuStore.beatmapOffsetMs, key: window.__osuStore.beatmapOffsetStorageKey })`);
    assert(other.off === 0, `加载另一张图: 每图偏移重置为 0 (实际 ${other.off}, key=${other.key})`);
    await evalJs(`(() => { const s = window.__osuStore; const base = s.beatmap; s.setUserAudioOffset(0); s.load({ ...base, metadata: { ...base.metadata, title: 'SlowWheel' } }, s.audioUrl); })()`);
    await sleep(600);
    const back = await evalJs(`({ off: window.__osuStore.beatmapOffsetMs, user: window.__osuStore.userAudioOffsetMs, key: window.__osuStore.beatmapOffsetStorageKey })`);
    assert(back.off === 16, `重新加载原图: 每图偏移恢复 16ms (实际 ${back.off}, key=${back.key}, user=${back.user})`);
    await evalJs(`window.__osuStore.setVolumePanelOpen(false)`);
    assert(exceptions.length === 0, `无页面异常 (${exceptions.slice(0, 2).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(proc, profile);
  }
}

console.log(failures ? `\nVERIFIER_V726_FAILED: ${failures} 处失败` : '\nVERIFIER_V726_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
