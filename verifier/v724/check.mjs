// v724: 播放中 Ctrl/Alt+滚轮不再让 hitsound 变大 — 事件表重建不重复排程 lookahead 内已排程的 voice
// 反馈: 「超神祕bug 在播放圖譜的時候按ctrl or alt 滾輪會讓hitsound超大聲」
// 触发链: Ctrl+wheel 改节拍细分 / Alt+wheel 缩放或调间距 → store.emit() → dataVersion++ →
//         播放每帧 rebuildEventsIfDirty() 重建事件表并 resync() 重排 lookahead → 已排程 voice 仍在响 → 同条 hitsound 叠播。
// 运行: node verifier/v724/check.mjs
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

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 724, `package: 0.1.4 + osuMapEditorBuild ≥ 724 (实际 ${pkg.osuMapEditorBuild})`);

  const sched = read('src/osu/clock/HitSoundScheduler.ts');
  assert(/function eventKey\(ev: HitSoundEvent\): string/.test(sched)
    && /return `\$\{ev\.mapTimeMs\}\|\$\{ev\.soundId\}\|\$\{\(ev\.fallbacks \?\? \[\]\)\.join\(','\)\}\|\$\{ev\.volume \?\? 100\}`;/.test(sched),
    'scheduler: 事件身份 = 时间 + 采样 + 回退链 + 音量');
  assert(/private scheduled: \{ key: string; mapTimeMs: number \}\[\] = \[\];/.test(sched),
    'scheduler: 记录已送入 sink 的 voice');
  assert(/resyncKeepScheduled\(\) \{[\s\S]{0,500}this\.scheduled = this\.scheduled\.filter\(s => s\.mapTimeMs >= now - 5\);/.test(sched),
    'scheduler: resyncKeepScheduled 对准游标但保留 lookahead 内的已排程记录');
  assert(/resync\(\) \{\s*const now = this\.clock\.rawNowMs\(\);\s*this\.cursor = 0;[\s\S]{0,400}this\.scheduled = \[\]; \/\/ seek\/重启/.test(sched),
    'scheduler: resync (seek/重启) 仍清空记录以按新时间线重排 (v122 约定保留)');
  assert(/if \(already\.some\(s => s\.key === key\)\) continue;/.test(sched)
    && /记录保留到该 event 的 map 时间过去/.test(sched)
    && /const already = this\.scheduled;/.test(sched),
    'scheduler.tick: 旧表/上一帧已排程的同一条事件不再送入 sink; 记录保留到 map 时间过去');
  assert(/this\.sink\.schedule\(at, ev\.soundId, ev\.fallbacks, ev\.volume\);\s*fresh\.push\(\{ key, mapTimeMs: ev\.mapTimeMs \}\);/.test(sched)
    && /this\.scheduled = \[\.\.\.already, \.\.\.fresh\]\.filter\(s => s\.mapTimeMs >= now - 5\);/.test(sched),
    'scheduler.tick: 新排程记入 fresh (同一 tick 内相同事件仍各自排程), 末尾合并并清理已过去记录');
  assert(/resyncKeepScheduled\(\)[\s\S]{0,200}resync\(\)/.test(sched) || sched.indexOf('resyncKeepScheduled') > 0,
    'scheduler: 新接口存在');

  const store = read('src/osu/store.ts');
  const rebuildAt = store.indexOf('private rebuildEventsIfDirty()');
  assert(rebuildAt > 0, 'store: 存在 rebuildEventsIfDirty');
  const rebuild = store.slice(rebuildAt, rebuildAt + 4000);
  assert(/this\.scheduler\.setEvents\(events\);[\s\S]{0,700}this\.scheduler\.resyncKeepScheduled\(\);/.test(rebuild),
    'store 事件表重建: 用 resyncKeepScheduled 代替 resync (播放中 emit 不重排 lookahead)');
  assert(!/this\.scheduler\.setEvents\(events\);\s*this\.scheduler\.resync\(\);/.test(store),
    'store: 不再有 setEvents 后直接 resync 的重建路径');
  assert(/const loopsChanged = JSON\.stringify\(loops\) !== JSON\.stringify\(this\.slideLoops\);\s*this\.slideLoops = loops;/.test(store)
    && /if \(loopsChanged\) this\.resyncLoops\(true\);/.test(store),
    'store: 只有滑条循环计划变化才停/重排循环音 (UI-only emit 不重启 sliderslide)');
  assert(/private metroScheduled: \{ key: string; t: number \}\[\] = \[\];/.test(store)
    && /resyncMetro\(keepScheduled = false\)/.test(store) && /this\.metroScheduled = keepScheduled \? this\.metroScheduled\.filter\(s => s\.t >= now - 5\) : \[\];/.test(store)
    && /const done = this\.metroScheduled\.findIndex\(s => s\.key === key\);\s*if \(done >= 0\) \{ this\.metroScheduled\.splice\(done, 1\); continue; \}/.test(store),
    'store 节拍器: 数据重建同样跳过已排程拍点, seek/重启才清空');
  assert(/this\.metroBeats = metronomeBeats\(bm\.timingPoints, this\.songLength\(\)\);\s*this\.resyncMetro\(true\); \/\/ v724/.test(store),
    'store: 重建拍点表后保留已排程节拍点');
  assert(/this\.scheduler\.resync\(\);\s*\/\/ seek\/重启|this\.scheduler\?\.resync\(\);/.test(store),
    'store: seek / 恢复播放 (voice 已停止) 仍走 resync 重排');

  const ec = read('src/components/EditorCanvas.tsx');
  assert(/matchesHotkeyWheel\(e, 'beat-snap-wheel'\)[\s\S]{0,500}store\.emit\(\);/.test(ec)
    && /matchesHotkeyWheel\(e, 'playfield-zoom-wheel'\)[\s\S]{0,1000}store\.emit\(\);/.test(ec),
    'EditorCanvas: Ctrl+wheel / Alt+wheel 分支确实会 store.emit (本次反馈的触发源)');
  const tl = read('src/components/Timelines.tsx');
  assert(/matchesHotkeyWheel\(e, 'beat-snap-wheel'\)[\s\S]{0,300}store\.emit\(\);/.test(tl),
    'Timelines: 物件时间轴 Ctrl+wheel 也 store.emit (同一触发源)');

  const s2t = read('src/i18n/s2t.ts');
  assert(/'强': '強'/.test(s2t) && s2t.includes('它剩初'), 's2t: 补齐圆弧新文案引入的 初(同形) / 强→強 (v728: 同形字集继续追加)');
}

console.log('== B) 纯函数: scheduler 去重语义');
{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v724/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 播放中 Ctrl/Alt+滚轮 → store.emit → 重建事件表不重复排程');
{
  const PORT = 9724;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
  let ws;
  const errors = [];
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      try { const ts = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); target = ts.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url)); } catch { /* not ready */ }
      if (!target) await sleep(500);
    }
    if (!target) throw new Error('找不到 Electron 页面目标');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0; const pending = new Map();
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 300));
    };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(300);

    // 合成 6 个 circle (1100/1200/1300/1400/1600/2000ms), 用假时钟 + playing=true 控制播放位置;
    // 真实 render loop 的 positionMs 每帧 rebuildEventsIfDirty+tick (与用户播放时一致),
    // actx 置 null 让 sink 不真的发声, 只统计 sink.schedule 调用次数.
    const setup = await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time);
      const objs = [1100, 1200, 1300, 1400, 1600, 2000].map((t, i) => ({ id: 724001 + i, type: 'circle', x: 100 + i * 40, y: 120, time: t, newCombo: false, comboSkip: 0, hitSound: 0 }));
      s.load({ ...base, timingPoints: [{ ...red, time, beatLength: 500, volume: 80 }], hitObjects: objs }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.seek(time);
      s.ensureClock();
      const sch = s.scheduler;
      if (!sch) return { err: 'no scheduler' };
      const fake = { now: 1000, running: true, rawNowMs() { return this.now; }, heardNowMs() { return this.now; }, ctxTimeForMapTime(ms) { return ms >= this.now ? 5 + (ms - this.now) / 1000 : null; }, trackPhase() {}, onStartedAtCtxTime(w, ms) { this.base = w; this.now = ms; this.running = true; } };
      s.clock = fake; sch.clock = fake;
      window.__v724 = { calls: [], fake, orig: sch.sink.schedule, sch };
      sch.sink.schedule = function (...args) { window.__v724.calls.push({ id: args[1], vol: args[3] }); return window.__v724.orig.apply(this, args); };
      s.playing = true; s.audioBuffer = { duration: 30, sampleRate: 44100 }; s.htmlAudioActive = false; s.actx = null;
      s.eventsVersion = -1; s.rebuildEventsIfDirty(); sch.resync(); sch.tick();
      return { n: window.__v724.calls.length, ids: window.__v724.calls.map(c => c.id), dv: s.dataVersion, playing: s.playing };
    })()`);
    assert(setup && setup.n === 2 && setup.playing === true, `now=1000 首帧排程 lookahead 内 1100/1200 两条并保持 playing (${setup?.n}: ${setup?.ids})`);
    const frames = async () => evalJs(`(() => { const s = window.__osuStore, v = window.__v724; for (let i = 0; i < 5; i++) { s.rebuildEventsIfDirty(); v.sch.tick(); } return { n: v.calls.length, dv: s.dataVersion }; })()`);
    let r = await frames();
    assert(r.n === 2, `无 emit 时连续 rebuild+tick 不重复排程 (${r.n})`);

    const center = await evalJs(`(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const wheel = async (modifiers, deltaY) => {
      const before = await evalJs(`({ dv: window.__osuStore.dataVersion, snap: window.__osuStore.beatSnap, scale: window.__osuStore.playfieldScale, ds: window.__osuStore.beatmap.editor.distanceSpacing })`);
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: center.x, y: center.y, deltaX: 0, deltaY, modifiers });
      await sleep(150);
      const after = await evalJs(`({ dv: window.__osuStore.dataVersion, snap: window.__osuStore.beatSnap, scale: window.__osuStore.playfieldScale, ds: window.__osuStore.beatmap.editor.distanceSpacing })`);
      return { before, after };
    };
    // 真实 Ctrl+wheel ×3: 改节拍细分 → store.emit → dataVersion 变
    for (let i = 0; i < 3; i++) {
      const w = await wheel(2, i % 2 === 0 ? -120 : 120);
      assert(w.after.dv > w.before.dv, `真实 Ctrl+wheel #${i + 1}: dataVersion ${w.before.dv}→${w.after.dv} (beatSnap ${w.before.snap}→${w.after.snap})`);
    }
    r = await frames();
    assert(r.n === 2, `Ctrl+wheel 触发事件表重建后, lookahead 内已排程的两条没有重排 (${r.n})`);

    // 真实 Alt+wheel ×3: 缩放游玩区或调锁定间距 → store.emit → dataVersion 变
    for (let i = 0; i < 3; i++) {
      const w = await wheel(1, 120);
      assert(w.after.dv > w.before.dv, `真实 Alt+wheel #${i + 1}: dataVersion ${w.before.dv}→${w.after.dv} (scale ${w.before.scale}→${w.after.scale}, distanceSpacing ${w.before.ds}→${w.after.ds})`);
    }
    r = await frames();
    assert(r.n === 2, `Alt+wheel 触发事件表重建后仍不重排 (${r.n})`);

    // 时间推进: 后面的 1300/1400 事件仍正常排程一次
    const adv = await evalJs(`(() => { const s = window.__osuStore, v = window.__v724; v.fake.now = 1300; s.clock = v.fake; v.sch.clock = v.fake; for (let i = 0; i < 5; i++) { s.rebuildEventsIfDirty(); v.sch.tick(); } return { n: v.calls.length, ids: v.calls.map(c => c.id) }; })()`);
    assert(adv.n === 4, `时间推进到 1300 后只补排 1300/1400 两条 (总 ${adv.n})`);

    // 新一轮 Ctrl/Alt+wheel 也不叠
    for (let i = 0; i < 2; i++) await wheel(2, i % 2 === 0 ? -120 : 120);
    for (let i = 0; i < 2; i++) await wheel(1, i % 2 === 0 ? 120 : -120);
    r = await frames();
    assert(r.n === 4, `新一轮 Ctrl/Alt+wheel 仍不叠响 (${r.n})`);

    // seek/重启语义: resync (voice 已停止) 后重新排当前 lookahead 的 1300/1400
    const seek = await evalJs(`(() => { const s = window.__osuStore, v = window.__v724; v.sch.resync(); v.sch.tick(); return v.calls.length; })()`);
    assert(seek === 6, `resync (seek/重启) 仍重排 lookahead 内事件 (${seek})`);
    assert(errors.length === 0, `隔离 Electron 无渲染异常 (${errors.slice(0, 2).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V724_FAILED: ${failures} 处失败` : '\nVERIFIER_V724_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
