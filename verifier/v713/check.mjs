// v713: 调整滑条速度并保持时长 (缩放全部滑条长度) + 编辑红线 BPM 时按 lazer 默认重算区间内物件
// 运行: npm run build 后 node verifier/v713/check.mjs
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
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

console.log('== A: 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 713, `package: osuMapEditorBuild ≥ 713 (实际 ${pkg.osuMapEditorBuild})`);

  const adj = read('src/osu/timingAdjust.ts');
  assert(/export function adjustObjectsForBpmChange/.test(adj) && /export function scaleSliderLengthsForMultiplier/.test(adj)
    && /export function redTimingRange/.test(adj), 'timingAdjust: BPM 重算 / 时长保持缩放 / 红线范围 导出');
  assert(/const beat = \(o\.time - red\.time\) \/ oldBeatLength/.test(adj) || /\(oldStart - red\.time\) \* ratio/.test(adj),
    'timingAdjust: 按拍位保持重算起点');
  assert(/o\.type === 'spinner' && o\.endTime !== undefined/.test(adj) && /o\.endTime = newStart \+ \(o\.endTime - oldStart\) \* ratio/.test(adj),
    'timingAdjust: 转盘时长按 BPM 比例缩放');
  assert(/const k = to \/ from/.test(adj) && /o\.length = len \* k/.test(adj), 'timingAdjust: 保持时长 = 滑条长度 × (to/from)');

  const st = read('src/osu/store.ts');
  assert(/import \{ adjustObjectsForBpmChange \} from '\.\/timingAdjust'/.test(st)
    && /adjustObjectsForBpmChange\(bm, c\.tp, c\.oldBeatLength\)/.test(st)
    && /adjustObjectsForBpmChange\(bm, replaced!, redBpmChange\.oldBeatLength\)/.test(st),
    'store: 批量红线 BPM / 单点弹窗 BPM 修改调用 adjustObjectsForBpmChange');
  const tp = read('src/components/TimingPanel.tsx');
  assert(/import \{ adjustObjectsForBpmChange \} from '@\/osu\/timingAdjust'/.test(tp)
    && /adjustObjectsForBpmChange\(bm, tp, oldBeatLength\)/.test(tp), 'TimingPanel: 行内 BPM 修改调用 adjustObjectsForBpmChange');

  const setup = read('src/components/SetupPage.tsx');
  assert(/import \{ scaleSliderLengthsForMultiplier \} from '@\/osu\/timingAdjust'/.test(setup)
    && /const applyKeepDuration = \(\) =>/.test(setup)
    && /data-sv-comp="keep-duration"/.test(setup), 'SetupPage: 新增「保持时长」选项 (data-sv-comp=keep-duration)');
  assert(/scaleSliderLengthsForMultiplier\(bm, svComp\.from, svComp\.to\)/.test(setup) && /invalidatePath\(o\.id\)/.test(setup),
    'SetupPage: 保持时长走长度缩放并失效滑条路径缓存');
  assert(/data-sv-comp="apply"/.test(setup) && /data-sv-comp="skip"/.test(setup), 'v480 既有保持速度/不调整选项保留');
  const zh = read('src/i18n/dicts/zh-CN/setup.ts');
  assert(zh.includes("'setup.sv_comp_keep_duration':") && zh.includes("'setup.sv_comp_keep_duration_hint':"), 'zh-CN: 保持时长按钮与说明');
  assert(zh.includes("'setup.sv_comp_apply': '保持速度'"), 'zh-CN: 保持速度文案');
}

console.log('== B: 纯函数');
{
  const out = buildSync({
    entryPoints: [path.join(root, 'verifier/v713/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}

console.log('== C: 真实 Electron — 行内改 BPM 重算物件 / 保持时长选项');
{
  const PORT = 9713;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
  let ws;
  const errors = [];
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      try {
        const ts = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
        target = ts.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
      } catch { /* not ready */ }
      if (!target) await sleep(500);
    }
    if (!target) throw new Error('找不到 Electron 页面目标');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0;
    const pending = new Map();
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 800));
    };
    const send = (method, params = {}) => new Promise(resolve => {
      const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    const waitFor = async (expression, timeoutMs = 30000) => {
      const end = Date.now() + timeoutMs; let last;
      while (Date.now() < end) {
        try { last = await evalJs(expression); if (last) return last; } catch { /* reload */ }
        await sleep(100);
      }
      throw new Error('等待超时: ' + expression + ' last=' + JSON.stringify(last));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.bringToFront');
    await waitFor(`!!(window.__osuStore && window.__osuStore.beatmap)`, 30000);
    await normalizeEnv(evalJs);
    await sleep(300);

    // 1) Timing 面板行内 BPM 修改: 红线 0 beatLength 500→1000 (120→60 BPM), 物件起点按拍位翻倍
    const r1 = await evalJs(`(async () => {
      const s = window.__osuStore;
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const base = s.beatmap;
      const tp = (time, beatLength, uninherited = true) => ({ time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited, effects: 0 });
      s.load({ ...base, timingPoints: [tp(0, 500), tp(5000, 400)], hitObjects: [
        { id: 713001, type: 'circle', x: 100, y: 100, time: 1000, newCombo: false, comboSkip: 0, hitSound: 0 },
        { id: 713002, type: 'slider', x: 100, y: 100, time: 1200, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length: 280, newCombo: false, comboSkip: 0, hitSound: 0 },
        { id: 713003, type: 'spinner', x: 100, y: 100, time: 1500, endTime: 1800, newCombo: false, comboSkip: 0, hitSound: 0 },
        { id: 713004, type: 'circle', x: 100, y: 100, time: 6000, newCombo: false, comboSkip: 0, hitSound: 0 },
      ] }, s.audioUrl);
      s.pause && s.pause();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', code: 'F2', bubbles: true, cancelable: true }));
      await sleep(400);
      const disp = document.querySelector('[data-tp-row="0"] [data-tp-display="bpm"]');
      if (!disp) return { err: 'no timing row 0 bpm display' };
      disp.click(); await sleep(100);
      const inp = document.querySelector('[data-tp-row="0"] [data-tp-input="bpm"]');
      if (!inp) return { err: 'no timing BPM input' };
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '60'); inp.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(250);
      const b = s.beatmap; const by = id => b.hitObjects.find(o => o.id === id);
      return {
        beatLength: b.timingPoints.find(p => p.time === 0).beatLength,
        circle: by(713001)?.time, slider: by(713002)?.time, sliderLen: by(713002)?.length,
        spinner: by(713003)?.time, spinnerEnd: by(713003)?.endTime, afterNextRed: by(713004)?.time,
      };
    })()`);
    assert(!r1.err, `Timing 面板行 0 BPM 控件存在 (${r1.err ?? 'ok'})`);
    assert(near(r1.beatLength, 1000), `行内改 BPM: beatLength 500→1000 (实际 ${r1.beatLength})`);
    assert(near(r1.circle, 2000) && near(r1.slider, 2400) && near(r1.sliderLen, 280),
      `物件按拍位重算: circle 2000 / slider 2400 长度不变 280 (实际 ${r1.circle}/${r1.slider}/${r1.sliderLen})`);
    assert(near(r1.spinner, 3000) && near(r1.spinnerEnd, 3600), `转盘 1500→3000 / 终点 1800→3600 (实际 ${r1.spinner}/${r1.spinnerEnd})`);
    assert(near(r1.afterNextRed, 6000), '下一红线之后的物件不动');

    // 2) 批量红线 API 路径
    const r2 = await evalJs(`(async () => {
      const s = window.__osuStore;
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const base = s.beatmap;
      const tp = (time, beatLength, uninherited = true) => ({ time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited, effects: 0 });
      s.load({ ...base, timingPoints: [tp(0, 500), tp(0, -100, false), tp(5000, 400)], hitObjects: [
        { id: 713101, type: 'circle', x: 100, y: 100, time: 1000, newCombo: false, comboSkip: 0, hitSound: 0 },
        { id: 713102, type: 'slider', x: 100, y: 100, time: 1200, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length: 280, newCombo: false, comboSkip: 0, hitSound: 0 },
      ] }, s.audioUrl);
      await sleep(60);
      s.updateTimingPointsAt([0], { beatLength: 1000, volume: 50 });
      await sleep(120);
      const b = s.beatmap;
      const at0 = b.timingPoints.filter(p => p.time === 0);
      return {
        circle: b.hitObjects.find(o => o.id === 713101)?.time, slider: b.hitObjects.find(o => o.id === 713102)?.time,
        red: at0.find(p => p.uninherited), green: at0.find(p => !p.uninherited),
      };
    })()`);
    assert(near(r2.red?.beatLength, 1000) && near(r2.circle, 2000) && near(r2.slider, 2400) && r2.red?.volume === 50,
      `批量 API updateTimingPointsAt 修改 BPM 也重算物件 (${JSON.stringify(r2)})`);
    assert(near(r2.green?.beatLength, -100) && r2.green?.volume === 100,
      `同刻绿线不被红线批量 BPM/音量改写 (${JSON.stringify(r2.green)})`);

    // 3) SliderMultiplier 的「保持时长」选项: 缩放长度, 不碰绿线/SV
    const r3 = await evalJs(`(async () => {
      const s = window.__osuStore;
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const base = s.beatmap;
      const tp = (time, beatLength, uninherited = true) => ({ time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited, effects: 0 });
      s.load({ ...base, difficulty: { ...base.difficulty, sliderMultiplier: 1.4 }, timingPoints: [tp(0, 300), tp(500, -100 / 9, false)], hitObjects: [
        { id: 713201, type: 'slider', x: 100, y: 100, time: 1000, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length: 280, newCombo: false, comboSkip: 0, hitSound: 0 },
        { id: 713202, type: 'slider', x: 100, y: 100, time: 1500, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 2, length: 210, newCombo: false, comboSkip: 0, hitSound: 0 },
      ] }, s.audioUrl);
      s.pause && s.pause();
      await sleep(100);
      // 切到 Song Setup
      [...document.querySelectorAll('button')].find(b => /song setup/i.test(b.textContent))?.click();
      await sleep(350);
      const dur = (bm, o) => {
        let sv = 1, red = bm.timingPoints.find(p => p.uninherited);
        for (const p of bm.timingPoints) { if (p.time > o.time + 1e-6) break; if (p.uninherited) { red = p; sv = 1; } else if (p.beatLength < 0) sv = -100 / p.beatLength; }
        const vel = 100 * bm.difficulty.sliderMultiplier * sv / red.beatLength;
        return o.length / vel * (o.slides ?? 1);
      };
      const before = s.beatmap.hitObjects.map(o => dur(s.beatmap, o));
      const lensBefore = s.beatmap.hitObjects.map(o => o.length);
      const tpsBefore = s.beatmap.timingPoints.map(p => ({ t: p.time, bl: p.beatLength, u: p.uninherited }));
      const inp = document.querySelector('[data-setup="slider-multiplier"]');
      if (!inp) return { err: 'no slider-multiplier input' };
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inp, String(s.beatmap.difficulty.sliderMultiplier * 2));
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(900);
      const dialog = !!document.querySelector('[data-dialog="sv-comp"]');
      const keep = document.querySelector('[data-sv-comp="keep-duration"]');
      if (!dialog || !keep) return { err: 'keep-duration dialog missing', dialog };
      const mult = s.beatmap.difficulty.sliderMultiplier;
      keep.click(); await sleep(300);
      const b = s.beatmap;
      return {
        mult, before, after: b.hitObjects.map(o => dur(b, o)),
        lensBefore, lensAfter: b.hitObjects.map(o => o.length),
        tpsBefore, tpsAfter: b.timingPoints.map(p => ({ t: p.time, bl: p.beatLength, u: p.uninherited })),
        closed: !document.querySelector('[data-dialog="sv-comp"]'),
      };
    })()`);
    assert(!r3.err, `保持时长弹窗存在 (${r3.err ?? 'ok'})`);
    assert(r3.mult === 2.8, `SliderMultiplier 1.4→2.8 (实际 ${r3.mult})`);
    assert(r3.before.length === 2 && r3.before.every((d, i) => near(d, r3.after[i], 1e-5)),
      `保持时长: 两个滑条时长不变 (${JSON.stringify(r3.before)} → ${JSON.stringify(r3.after)})`);
    assert(near(r3.lensAfter[0], r3.lensBefore[0] * 2) && near(r3.lensAfter[1], r3.lensBefore[1] * 2),
      `滑条长度 ×2 (${r3.lensBefore} → ${r3.lensAfter})`);
    assert(JSON.stringify(r3.tpsAfter) === JSON.stringify(r3.tpsBefore), '保持时长不修改 timing 点/SV, 不插入绿线');
    assert(r3.closed, '保持时长应用后关窗');
    assert(r3.tpsAfter[1].bl === -100 / 9, `SV=9 绿线未被钳制/改写 (beatLength ${r3.tpsAfter[1].bl})`);

    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1200));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V713_FAILED: ${failures} 处失败` : '\nVERIFIER_V713_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
