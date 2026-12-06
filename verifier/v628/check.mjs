// v628: 完整便携 EXE + 真实界面 100%→25% + WASAPI 回环录音对齐 (与用户使用方式一致)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execSync } from 'node:child_process';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = path.join(root, 'verifier/v628');
const sourcePath = path.join(dir, 'alignment-source.wav');
const audioFilename = process.env.AUDIO_FILENAME ?? 'alignment-source.wav';
const mapFile = process.env.MAP_FILE ?? 'test.osu';
const songsDir = process.env.SONGS_DIR ?? dir;
const folderRel = process.env.FOLDER_REL ?? '.';
const recordSeconds = Number(process.env.RECORD_SECONDS ?? 18);
const recordPath = path.join(dir, 'loopback-ui-25.wav');
const resultPath = path.join(dir, 'result.json');
const recorderExe = path.join(root, 'native/AudioLoopbackRecorder/bin/Release/net8.0-windows/AudioLoopbackRecorder.exe');
const editorExe = process.env.PACKAGED_EXE ?? path.join(root, 'node_modules/electron/dist/electron.exe');
const sampleRate = 48000, rate = 0.25;
// v637: 可从中途起播，覆盖真实歌曲的大偏移 seek；默认值保持原有用例不变。
const impulseTimes = process.env.IMPULSE_TIMES?.split(',').map(Number) ?? [0.5, 1.5, 2.5, 4.0];
const sourceSeconds = Number(process.env.SOURCE_SECONDS ?? Math.max(...impulseTimes) + 1);
const impulseBaseMs = Number(process.env.IMPULSE_BASE_MS ?? 0);
const timelineVisualOffsetMs = Number(process.env.TIMELINE_VISUAL_OFFSET_MS ?? 0);
const alignmentThresholdMs = Number(process.env.OFFSET_THRESHOLD_MS ?? 25);
const markerHz = Number(process.env.MARKER_HZ ?? 0);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const source = Buffer.alloc(44 + sampleRate * sourceSeconds * 2);
source.write('RIFF', 0); source.writeUInt32LE(36 + sampleRate * sourceSeconds * 2, 4); source.write('WAVEfmt ', 8);
source.writeUInt32LE(16, 16); source.writeUInt16LE(1, 20); source.writeUInt16LE(1, 22); source.writeUInt32LE(sampleRate, 24);
source.writeUInt32LE(sampleRate * 2, 28); source.writeUInt16LE(2, 32); source.writeUInt16LE(16, 34);
source.write('data', 36); source.writeUInt32LE(sampleRate * sourceSeconds * 2, 40);
for (const t of impulseTimes) for (let i = 0; i < 48; i++) source.writeInt16LE(Math.round(28000 * (1 - i / 48)), 44 + Math.round(t * sampleRate) * 2 + i * 2);
if (!process.env.MAP_FILE) {
  if (process.env.CUSTOM_SOURCE) fs.copyFileSync(process.env.CUSTOM_SOURCE, sourcePath);
  else fs.writeFileSync(sourcePath, source);
  if (audioFilename !== 'alignment-source.wav') {
    execSync(`ffmpeg -y -loglevel error -i "${sourcePath}" "${path.join(dir, audioFilename)}"`);
  }
  fs.writeFileSync(path.join(dir, 'test.osu'), `osu file format v14\n\n[General]\nAudioFilename: ${audioFilename}\nMode: 0\n\n[Metadata]\nTitle:Loopback\nArtist:Test\nCreator:Test\nVersion:25\n\n[TimingPoints]\n0,500,4,2,0,100,1,0\n\n[HitObjects]\n`);
}

const port = 9565;
const { proc, profile } = launchIsolatedElectron(root, port, {
  exePath: editorExe,
  settingsPatch: { songsDir, recents: [{ folderRel, file: mapFile, label: 'loopback' }] },
});
let ws, msgId = 0, failures = 0, sawBass = false;
const pending = new Map(), positions = [], exceptions = [];
let startWall = 0, pageTimeOffset = 0;
const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
async function evalJs(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
}
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
proc.stdout?.on('data', d => process.stdout.write(d));
proc.stderr?.on('data', d => process.stderr.write(d));
let recorder;
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); target = list.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url)); } catch { }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('找不到完整编辑器页面');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text);
  };
  await send('Runtime.enable');
  await normalizeEnv(evalJs);
  await evalJs(`window.__osuStore.setVolume('master', 70)`);
  await evalJs(`window.__osuStore.setVolume('effects', 0)`);
  if (process.env.START_MS) await evalJs(`window.__osuStore.seek(${Number(process.env.START_MS)})`);
  if (process.env.MAP_FILE) {
    const browserWav = await evalJs(`(() => {
      const b = window.__osuStore.audioBuffer, start = ${Number(process.env.START_MS ?? 0)} / 1000;
      const sr = b.sampleRate, begin = Math.floor(start * sr), count = Math.min(Math.floor(6 * sr), b.length - begin);
      const left = b.getChannelData(0), right = b.numberOfChannels > 1 ? b.getChannelData(1) : left;
      const buffer = new ArrayBuffer(44 + count * 2), view = new DataView(buffer), bytes = new Uint8Array(buffer);
      const text = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
      text(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); text(8, 'WAVEfmt ');
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, sr, true); view.setUint32(28, sr * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
      text(36, 'data'); view.setUint32(40, count * 2, true);
      for (let i = 0; i < count; i++) view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round((left[begin+i] + right[begin+i]) * 16383))), true);
      let binary = ''; for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(binary);
    })()`);
    fs.writeFileSync(path.join(dir, 'browser-source.wav'), Buffer.from(browserWav, 'base64'));
  }
  // WAV 样本与 CDP 样本必须共用录音启动原点；不能用 Electron 启动或录音器初始化前的时间原点。
  let readyResolve;
  const recorderReady = new Promise(resolve => { readyResolve = resolve; });
  recorder = spawn(recorderExe, [recordPath, String(recordSeconds)], { stdio: ['ignore', 'pipe', 'pipe'] });
  recorder.stdout.on('data', d => {
    process.stdout.write(d);
    if (d.toString().includes('ready')) { startWall = performance.now(); readyResolve(); }
  });
  recorder.stderr.on('data', d => process.stderr.write(d));
  const recorderExit = new Promise(resolve => recorder.once('exit', resolve));
  await Promise.race([recorderReady, sleep(3000).then(() => { throw new Error('录音器未上报 ready'); })]);
  await sleep(300);
  // v637: 录音 WAV、页面时钟、谱面位置共用同一测量原点；一次 CDP 求值同时取样，
  // 避免旧版三次往返把主线程/CDP 延迟误算成音画 offset。
  pageTimeOffset = performance.now() - await evalJs('performance.now()');
  // 用户路径: 先以 100% 播放, 再点击底部 25% 页签
  const initialRate = process.env.SKIP_INITIAL === '1' ? 0.25 : 1;
  await evalJs(`document.querySelector('[data-speed-input="${initialRate}"]').click(); window.__osuStore.togglePlay()`);
  if (initialRate === 1) await sleep(1000);
  const before = await evalJs('window.__osuStore.positionMs()');
  await evalJs(`document.querySelector('[data-speed-input="0.25"]').click()`);
  await sleep(100);
  const after = await evalJs('window.__osuStore.positionMs()');
  const jump = after - before;
  ok(Math.abs(jump) < 200, `100%→25% 不跳转到其他时间点 (${jump.toFixed(1)}ms)`);
  const poll = setInterval(async () => {
    try {
      const sample = await evalJs(`(() => { const s = window.__osuStore; return { time: s.positionMs(), sync: s.bassSync, bass: s.bassActive, pageNow: performance.now() }; })()`);
      if (sample.bass) sawBass = true;
      positions.push({ wall: sample.pageNow + pageTimeOffset - startWall, time: sample.time, syncSeconds: sample.sync?.seconds, syncAtMs: sample.sync?.atMs });
    } catch { }
  }, 50);
  await recorderExit;
  clearInterval(poll);
  const audioState = await evalJs(`(() => { const s = window.__osuStore; return { tempo: s.tempoActive, html: s.htmlAudioActive, bass: s.bassActive, playing: s.playing, time: s.currentTime }; })()`);
  console.log('  音频支路状态:', JSON.stringify(audioState));
  ok(sawBass, '25% 使用原生 BASS 慢放支路');
  await evalJs('window.__osuStore.pause()');

  if (process.env.MAP_FILE) {
    const report = { editorExe, mapFile, songsDir, folderRel, startMs: Number(process.env.START_MS ?? 0), rate, recordSeconds, audioState, positions };
    fs.writeFileSync(resultPath, JSON.stringify(report, null, 2) + '\n');
    console.log(`  实际歌曲诊断样本: ${positions.length} 个, 录音: ${recordPath}`);
  } else {
  const wav = fs.readFileSync(recordPath);
  let dataOffset = -1, dataLength = 0;
  for (let p = 12; p + 8 <= wav.length;) {
    const chunkLength = wav.readUInt32LE(p + 4);
    if (wav.toString('ascii', p, p + 4) === 'data') { dataOffset = p + 8; dataLength = chunkLength; break; }
    p += 8 + chunkLength + (chunkLength & 1);
  }
  if (dataOffset < 0) throw new Error('录音 WAV 缺少 data 块');
  const frames = Math.floor(dataLength / 8), peaks = [];
  // v641: 高频标记音用 RBJ 带通，回环中的其他音乐/提示音不会形成伪峰值。
  const filtered = markerHz > 0 ? new Float32Array(frames * 2) : null;
  if (filtered) {
    const w0 = 2 * Math.PI * markerHz / sampleRate, alpha = Math.sin(w0) / (2 * 5), a0 = 1 + alpha;
    const b0 = alpha / a0, b2 = -alpha / a0, a1 = -2 * Math.cos(w0) / a0, a2 = (1 - alpha) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < frames; i++) {
      const x = (wav.readFloatLE(dataOffset + i * 8) + wav.readFloatLE(dataOffset + i * 8 + 4)) * 0.5;
      const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
      filtered[i] = Math.abs(y); x2 = x1; x1 = x; y2 = y1; y1 = y;
    }
  }
  let run = null;
  for (let i = 0; i < frames; i++) {
    if (i < sampleRate * 0.5) continue;
    const energy = filtered ? filtered[i] : Math.max(Math.abs(wav.readFloatLE(dataOffset + i * 8)), Math.abs(wav.readFloatLE(dataOffset + i * 8 + 4)));
    if (energy > Number(process.env.PEAK_THRESHOLD ?? 0.08)) {
      if (!run) run = { start: i, end: i, peak: energy };
      else { run.end = i; run.peak = Math.max(run.peak, energy); }
    } else if (run && i - run.end > sampleRate * 0.08) { peaks.push(run); run = null; }
  }
  if (run) peaks.push(run);
  if (peaks.length > impulseTimes.length && peaks[0].start / sampleRate < 1.2) peaks.shift(); // 起播初始化噪声
  const positionAt = wall => {
    // 50ms CDP 采样只用于观测；在相邻样本间插值，避免把采样量化误差算成产品延迟。
    let before = null, after = null;
    for (const p of positions) {
      if (p.wall <= wall) before = p;
      if (p.wall >= wall) { after = p; break; }
    }
    if (!before || !after) return null;
    const mix = (a, b) => a === null || a === undefined || b === null || b === undefined ? null
      : after.wall === before.wall ? a : a + (b - a) * (wall - before.wall) / (after.wall - before.wall);
    return { time: mix(before.time, after.time), rawMs: mix(before.syncSeconds * 1000, after.syncSeconds * 1000) };
  };
  const wallAtTime = target => {
    let before = null, after = null;
    for (const p of positions) {
      if (p.time <= target) before = p;
      if (p.time >= target) { after = p; break; }
    }
    if (!before || !after) return null;
    if (after.time === before.time) return before.wall;
    return before.wall + (target - before.time) * (after.wall - before.wall) / (after.time - before.time);
  };
  // v640: 回环包含其他程序声音时，按时间轴反推每个标记的预期窗口，不再按峰值顺序硬配。
  const matchedPeaks = process.env.ROBUST_PEAKS === '1' ? impulseTimes.map((t, i) => {
    if (initialRate === 1 && i === 0) return peaks[0];
    const expectedWall = wallAtTime(impulseBaseMs + t * 1000);
    if (expectedWall === null) return null;
    let best = null, bestDistance = 801;
    for (const p of peaks) {
      const distance = Math.abs(p.start / sampleRate * 1000 - expectedWall);
      if (distance < bestDistance) { best = p; bestDistance = distance; }
    }
    return best;
  }) : peaks;
  const matchedCount = matchedPeaks.filter(Boolean).length;
  const results = matchedPeaks.map((p, i) => {
    const wall = p ? p.start / sampleRate * 1000 : NaN, sample = p ? positionAt(wall) : null, expected = impulseBaseMs + impulseTimes[i] * 1000;
    const time = sample?.time ?? null, rawMs = sample?.rawMs ?? null;
    const control1x = initialRate === 1 && i === 0; // 首个瞬态在切换前已经以 100% 播放，只作常速对照。
    return { index: i + 1, mode: control1x ? 1 : rate, expectedSourceMs: expected, recordedSeconds: wall / 1000, timelineMs: time, rawTrackMs: rawMs,
      offsetMs: control1x || time === null ? null : expected - time, rawOffsetMs: control1x || rawMs === null ? null : expected - rawMs };
  });
  const report = { editorExe, rate, switchBeforeMs: before, switchAfterMs: after, switchJumpMs: jump, peakCount: matchedCount, positionCount: positions.length, thresholdMs: alignmentThresholdMs, results, positions };
  fs.writeFileSync(resultPath, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  ok(matchedCount === impulseTimes.length, `录制到 4 个已知瞬态 (实际 ${matchedCount})`);
  for (const r of results) {
    if (r.mode === 1) { ok(r.recordedSeconds < 1.2, `瞬态 ${r.index} 常速对照按原始时间播放`); continue; }
    const visualOffset = r.offsetMs === null ? null : r.offsetMs - timelineVisualOffsetMs;
    ok(visualOffset !== null && Math.abs(visualOffset) <= alignmentThresholdMs, `瞬态 ${r.index} 波形与上方时间轴 offset=${r.offsetMs}ms visual=${visualOffset}ms`);
  }
  ok(exceptions.length === 0, `无页面异常 (${exceptions.join('; ')})`);
  }
} catch (e) { failures++; console.error('  FAIL:', e?.stack ?? e); }
finally {
  if (ws) ws.close();
  if (recorder && recorder.exitCode === null) recorder.kill();
  await killIsolated(proc, profile);
}
console.log(failures ? `VERIFIER_V628_FAILED: ${failures}` : 'VERIFIER_V628_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
