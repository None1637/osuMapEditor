// v725:
//  1) 慢速播放音频与显示物件时间对齐 — BASS Tempo 流位置按源时间固定 19.5ms 补偿, 不再按倍率加设备延迟
//     (旧写法在 25% 仅补 7.9ms, 留下约 12ms 谱面提前 = 约 50ms 实际提前; 50% 剩约 5ms, 75% 剩约 0.8ms).
//  2) 播放中滚轮步长改为 stable 口径 BeatLength × (1+250/(int)BeatLength), 去掉 BPM/120 放大
//     (240BPM 图从一格 4 白线改为一格 2 白线, 与 stable 实测一致; 其他图不再约为 stable 两倍).
//  3) BASS 异步 play 回执按世代丢弃旧请求, 连续滚轮时旧回执不再把时钟反复锚到旧目标.
// 运行: npm run build && npm run build:bass 后 node verifier/v725/check.mjs
// 说明: 回环录音需要 Windows + native/AudioLoopbackRecorder 构建产物; 缺录音器时只跳过回环段.
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rates = (process.env.V725_RATES ?? '0.25,0.5,0.75').split(',').map(Number).filter(v => v > 0 && v < 1);
const recordSeconds = Number(process.env.V725_RECORD_SECONDS ?? 14);

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 725, `package: 0.1.4 + osuMapEditorBuild ≥ 725 (实际 ${pkg.osuMapEditorBuild})`);
  const sidecar = read('native/BassAudioSidecar/Program.cs');
  assert(/private const double TempoLatencySourceSeconds = 0\.0195;/.test(sidecar), 'sidecar: Tempo 流前瞻源时间补偿 19.5ms 谱面时间');
  assert(/return seconds \+ TempoLatencySourceSeconds;/.test(sidecar), 'sidecar: PositionSeconds = BASS 流位置 + 源时间常数');
  assert(!/deviceLatencySeconds/.test(sidecar) && !/Bass\.GetInfo\(/.test(sidecar),
    'sidecar (v725): 不再按倍率加设备报告延迟 (旧写法 25% 只补 7.9ms, 留下约 12ms 谱面提前)');
  assert(!/DataFlags\.Available|PendingBufferMs|RenderSlowed/.test(sidecar), 'sidecar: 不使用 Available / 周期校准 / 预渲染等待');
  assert(/ChannelAttribute\.TempoSequenceMilliseconds, 10/.test(sidecar) && /ChannelAttribute\.TempoOverlapMilliseconds, 4/.test(sidecar),
    'sidecar: 保留实测 Tempo 参数 (sequence 10ms / overlap 4ms)');

  const driver = read('src/osu/clock/BassPlaybackDriver.ts');
  const at = driver.indexOf('const r = await o.api.bassPlay(');
  const seg = at >= 0 ? driver.slice(at, at + 700) : '';
  assert(at >= 0 && /v725: 播放中连续滚轮会产生多个异步 play 请求/.test(seg) && /if \(gen !== this\.bassGen\) return;/.test(seg),
    'BassPlaybackDriver: bassPlay await 之后校验世代, 丢弃旧请求回执');
  assert(/if \(gen !== this\.bassGen \|\| !this\.hooks\.canAnchor\(\) \|\| typeof r\.seconds !== 'number'\) return;/.test(driver),
    'BassPlaybackDriver: resume 分支同样校验世代');

  const seek = read('src/osu/seekSnapping.ts');
  const fnAt = seek.indexOf('export function playingWheelStepMs');
  const fn = fnAt >= 0 ? seek.slice(fnAt, fnAt + 700) : '';
  assert(!/bpm\s*\/\s*120|60000\s*\/\s*bl/.test(fn), 'playingWheelStepMs (v725): 去掉 BPM/120 放大');
  assert(/const ibl = Math\.floor\(bl\);\s*if \(ibl <= 0\) return 500;\s*return bl \* \(1 \+ Math\.floor\(250 \/ ibl\)\);/.test(fn),
    'playingWheelStepMs (v725): stable 口径 BeatLength × (1+250/(int)BeatLength)');
  const store = read('src/osu/store.ts');
  assert(/const step = playingWheelStepMs\(bm\.timingPoints, this\.currentTime\);\s*this\.seekWhilePlaying\(this\.positionMs\(\) \+ steps \* step\);/.test(store),
    'store: 播放中滚轮仍把 playingWheelStepMs 作为唯一寻址步长');
}

console.log('== B) 纯函数: 播放中滚轮步长');
{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v725/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron + WASAPI 回环: 慢速播放音频与显示时间对齐 (滚轮前后各档)');
{
  const dir = path.join(root, 'verifier/v725');
  const recorderExe = path.join(root, 'native/AudioLoopbackRecorder/bin/Release/net8.0-windows/AudioLoopbackRecorder.exe');
  if (!fs.existsSync(recorderExe)) {
    console.log('  SKIP: 未找到 AudioLoopbackRecorder, 跳过真实回环段');
  } else {
    const sampleRate = 48000, sourceSeconds = 24;
    const marks = []; for (let t = 0.5; t < sourceSeconds - 0.1; t += 0.25) marks.push(t);
    const wav = Buffer.alloc(44 + sampleRate * sourceSeconds * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + sampleRate * sourceSeconds * 2, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sampleRate, 24);
    wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write('data', 36); wav.writeUInt32LE(sampleRate * sourceSeconds * 2, 40);
    for (const t of marks) for (let i = 0; i < 240; i++) {
      const env = Math.min(1, i / 24, (239 - i) / 24);
      wav.writeInt16LE(Math.round(28000 * env * Math.sin(2 * Math.PI * 12000 * i / sampleRate)), 44 + Math.round(t * sampleRate) * 2 + i * 2);
    }
    fs.writeFileSync(path.join(dir, 'markers.wav'), wav);
    // 240BPM: 播放中一格 new=500ms (2 白线) / 旧=1000ms (4 白线); 用于同时验证滚轮步长与音频对齐
    fs.writeFileSync(path.join(dir, 'test.osu'), `osu file format v14\n\n[General]\nAudioFilename: markers.wav\nMode: 0\n\n[Metadata]\nTitle:SlowWheel\nArtist:Test\nCreator:Test\nVersion:25\n\n[TimingPoints]\n0,250,4,2,0,100,1,0\n\n[HitObjects]\n`);

    for (const rate of rates) {
      const PORT = 9730 + Math.round(rate * 100);
      const { proc, profile } = launchIsolatedElectron(root, PORT, { settingsPatch: { songsDir: dir, recents: [{ folderRel: '.', file: 'test.osu', label: 'v725' }] } });
      let ws, msgId = 0, recorder;
      const pending = new Map(), positions = [], exceptions = [];
      let startWall = 0, pageTimeOffset = 0;
      const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
      const evalJs = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 700)); return r.result?.result?.value; };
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
        await evalJs(`window.__osuStore.setVolume('master', 70); window.__osuStore.setVolume('effects', 0)`);
        const recordPath = path.join(dir, `loopback-${rate}.wav`);
        let readyResolve; const ready = new Promise(resolve => { readyResolve = resolve; });
        recorder = spawn(recorderExe, [recordPath, String(recordSeconds)], { stdio: ['ignore', 'pipe', 'pipe'] });
        recorder.stdout.on('data', d => { if (d.toString().includes('ready')) { startWall = performance.now(); readyResolve(); } });
        const recorderExit = new Promise(resolve => recorder.once('exit', resolve));
        await Promise.race([ready, sleep(3000).then(() => { throw new Error('录音器未上报 ready'); })]);
        await sleep(200);
        pageTimeOffset = performance.now() - await evalJs('performance.now()');
        await evalJs(`document.querySelector('[data-speed-input="${rate}"]').click(); window.__osuStore.togglePlay()`);
        const poll = setInterval(async () => {
          try {
            const sample = await evalJs(`(() => { const s = window.__osuStore; return { time: s.positionMs(), bass: s.bassActive, playing: s.playing, pageNow: performance.now() }; })()`);
            positions.push({ wall: sample.pageNow + pageTimeOffset - startWall, time: sample.time, bass: sample.bass });
          } catch { /* recorder done */ }
        }, 40);
        await sleep(4500);
        const before = await evalJs('window.__osuStore.positionMs()');
        const canvas = await evalJs(`(() => { const c = [...document.querySelectorAll('canvas')].find(c => c.className.includes('cursor-crosshair')); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        for (let i = 0; i < 3; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: canvas.x, y: canvas.y, deltaX: 0, deltaY: 120, modifiers: 0 }); await sleep(60); }
        await sleep(300);
        const after = await evalJs(`({ time: window.__osuStore.positionMs(), playing: window.__osuStore.playing, bass: window.__osuStore.bassActive })`);
        await recorderExit;
        clearInterval(poll);
        await evalJs('window.__osuStore.pause()');
        const jump = after.time - before;
        assert(after.playing && positions.some(p => p.bass), `${Math.round(rate * 100)}%: 使用原生 BASS 慢放支路`);
        assert(jump > 1100 && jump < 2100, `${Math.round(rate * 100)}%: 240BPM 图 3 格滚轮前进约 1500ms (2 白线/格; 旧版约 3000ms) — 实际 ${jump.toFixed(1)}ms`);

        const rec = fs.readFileSync(recordPath);
        let dataOffset = -1, dataLength = 0;
        for (let p = 12; p + 8 <= rec.length;) { const len = rec.readUInt32LE(p + 4); if (rec.toString('ascii', p, p + 4) === 'data') { dataOffset = p + 8; dataLength = len; break; } p += 8 + len + (len & 1); }
        const frames = Math.floor(dataLength / 8);
        const w0 = 2 * Math.PI * 12000 / sampleRate, alpha = Math.sin(w0) / 10, a0 = 1 + alpha;
        const b0 = alpha / a0, b2 = -alpha / a0, a1 = -2 * Math.cos(w0) / a0, a2 = (1 - alpha) / a0;
        const filt = new Float32Array(frames); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < frames; i++) { const x = (rec.readFloatLE(dataOffset + i * 8) + rec.readFloatLE(dataOffset + i * 8 + 4)) * 0.5; const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2; filt[i] = Math.abs(y); x2 = x1; x1 = x; y2 = y1; y1 = y; }
        const peaks = []; let run = null;
        for (let i = 0; i < frames; i++) {
          if (i < sampleRate * 0.3) continue;
          if (filt[i] > 0.25) { if (!run) run = { start: i, end: i }; else run.end = i; }
          else if (run && i - run.end > sampleRate * 0.05) { peaks.push(run); run = null; }
        }
        if (run) peaks.push(run);
        const positionAt = wall => {
          let beforeP = null, afterP = null;
          for (const p of positions) { if (p.wall <= wall) beforeP = p; if (p.wall >= wall) { afterP = p; break; } }
          if (!beforeP || !afterP) return null;
          return afterP.wall === beforeP.wall ? beforeP.time : beforeP.time + (afterP.time - beforeP.time) * (wall - beforeP.wall) / (afterP.wall - beforeP.wall);
        };
        const wallAtTime = targetT => {
          let beforeP = null, afterP = null;
          for (const p of positions) { if (p.time <= targetT) beforeP = p; if (p.time >= targetT) { afterP = p; break; } }
          if (!beforeP || !afterP) return null;
          return afterP.time === beforeP.time ? beforeP.wall : beforeP.wall + (targetT - beforeP.time) * (afterP.wall - beforeP.wall) / (afterP.time - beforeP.time);
        };
        const markWalls = marks.map(t => ({ t, wall: wallAtTime(t * 1000) }));
        const samples = [];
        for (const p of peaks) {
          const wall = p.start / sampleRate * 1000;
          let best = null;
          for (const mk of markWalls) { if (mk.wall === null) continue; const d = Math.abs(mk.wall - wall); if (!best || d < best.d) best = { ...mk, d }; }
          if (!best || best.d > 150) continue;
          const time = positionAt(wall);
          if (time === null) continue;
          const offsetMs = best.t * 1000 - time;
          if (Math.abs(offsetMs) > 50) continue; // 滚轮切点附近被跳过/误配的标记
          samples.push({ mark: best.t, wallMs: wall, offsetMs });
        }
        // 滚轮发生在录音开始后约 4.5s + 0.3s; 两端分段
        const pre = samples.filter(s => s.wallMs < 4700);
        const post = samples.filter(s => s.wallMs > 5300);
        const avg = a => a.length ? a.reduce((s, o) => s + o.offsetMs, 0) / a.length : NaN;
        const preAvg = avg(pre), postAvg = avg(post);
        console.log(`  ${Math.round(rate * 100)}%: pre n=${pre.length} avg=${preAvg.toFixed(2)}ms map; post n=${post.length} avg=${postAvg.toFixed(2)}ms map (+ = 音乐比显示早; 换算实际时间 = map/rate)`);
        assert(pre.length >= 2 && post.length >= 2, `${Math.round(rate * 100)}%: 回环录制到滚轮前后各至少 2 个已知瞬态 (pre ${pre.length}, post ${post.length})`);
        assert(Number.isFinite(preAvg) && Number.isFinite(postAvg), `${Math.round(rate * 100)}%: 可计算显示-音频偏移`);
        assert(Math.abs(preAvg) / rate <= 10 && Math.abs(postAvg) / rate <= 10,
          `${Math.round(rate * 100)}%: 音频与显示偏差 ≤ 10ms 实际时间 (pre ${(Math.abs(preAvg) / rate).toFixed(1)}ms, post ${(Math.abs(postAvg) / rate).toFixed(1)}ms; 旧版 25% 约 50ms)`);
        assert(Math.abs(postAvg - preAvg) <= 5, `${Math.round(rate * 100)}%: 播放中滚轮不引入额外错位 (post-pre ${(postAvg - preAvg).toFixed(2)}ms)`);
        assert(exceptions.length === 0, `${Math.round(rate * 100)}%: 无页面异常 (${exceptions.slice(0, 2).join(' | ')})`);
        fs.writeFileSync(path.join(dir, `result-${rate}.json`), JSON.stringify({ rate, before, after, jump, samples, positions, peaks, preAvg, postAvg }, null, 2));
      } catch (e) {
        failures++;
        console.error(`  FAIL: ${Math.round(rate * 100)}% CDP/回环段异常 —`, String(e).slice(0, 900));
      } finally {
        try { ws?.close(); } catch { /* closed */ }
        if (recorder && recorder.exitCode === null) recorder.kill();
        await killIsolated(proc, profile);
      }
    }
  }
}

console.log(failures ? `\nVERIFIER_V725_FAILED: ${failures} 处失败` : '\nVERIFIER_V725_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
