// v705: ① Setup 删除重复的锁定间距 checkbox; SampleSet 改下拉; HP/CS/OD/AR 不限制上下限,
//          SliderMultiplier 0.4–3.6 / SliderTickRate 0.5–8 且显示去浮点尾差
//      ② 只有红线时改滑条速率, 首红线之前没有绿线的滑条也参与 SV 补偿
// 运行: npm run build 后 node verifier/v705/check.mjs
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

{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v705/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.osuMapEditorBuild >= 705, `package osuMapEditorBuild ≥ 705 (实际 ${pkg.osuMapEditorBuild})`);
  const sb = read('src/osu/setupBounds.ts');
  assert(/SLIDER_MULTIPLIER_RANGE = \{ min: 0\.4, max: 3\.6 \}/.test(sb) && /SLIDER_TICK_RATE_RANGE = \{ min: 0\.5, max: 8 \}/.test(sb),
    'setupBounds: 仅滑条倍率/点率范围');
  const sp = read('src/components/SetupPage.tsx');
  assert(!/setup\.distance-lock/.test(sp) && !/distance_lock_enable/.test(sp), 'SetupPage: 重复的锁定间距 checkbox 删除');
  const zh = read('src/i18n/dicts/zh-CN/setup.ts');
  assert(!zh.includes("'setup.distance_lock_enable'") && !zh.includes("'setup.distance_lock_enable_hint'"), 'zh-CN: 删除重复锁定间距闲置词条');
  assert(/data-setup="sample-set"/.test(sp) && /<select value=\{bm\.general\.sampleSet \|\| 'None'\}/.test(sp), 'SetupPage: SampleSet 为受控下拉');
}

// HP/CS/OD/AR 无 min/max
{
  const sp = read('src/components/SetupPage.tsx');
  for (const id of ['hp', 'cs', 'od', 'ar']) {
    const line = sp.split('\n').find(l => l.includes(`<Num id="${id}"`)) ?? '';
    assert(line.length > 0 && !/min=|max=/.test(line), `${id} 输入不设置上下限`);
  }
  assert(/min=\{SLIDER_MULTIPLIER_RANGE\.min\}/.test(sp) && /max=\{SLIDER_MULTIPLIER_RANGE\.max\}/.test(sp)
    && /min=\{SLIDER_TICK_RATE_RANGE\.min\}/.test(sp) && /max=\{SLIDER_TICK_RATE_RANGE\.max\}/.test(sp),
    'SetupPage: SliderMultiplier/SliderTickRate 使用范围上下限');
  const tp = read('src/components/TimingPanel.tsx');
  assert(/timing\.difficulty\.\$\{k\}`\}><input type="number" step="0\.1" value=\{bm\.difficulty\[k\]\}/.test(tp)
    && !/type="number" step="0\.1" min="0" max="10"/.test(tp),
    'TimingPanel: HP/CS/OD/AR 输入同时去掉 min=0/max=10');
  const ts = read('src/osu/timingSv.ts');
  assert(/coverageFromTime\?: number/.test(ts) && /const hasCoverage =/.test(ts) && /inserts\.push\(\{ time: start/.test(ts),
    'timingSv: 最早滑条头 coverageFromTime 补 prefix 绿线');
  assert(/planSvCompensation\(\s*bm\.timingPoints, base \/ cur,/.test(sp), 'SetupPage: 补偿计划带最早滑条头时间');
  const saveAs = read('src/components/SaveAsDifficultyDialog.tsx');
  assert(/data-save-as="sample-set"[\s\S]{0,160}<select|select value=\{draft\.general\.sampleSet \|\| 'None'\}/.test(saveAs)
    && /min=\{SLIDER_MULTIPLIER_RANGE\.min\}/.test(saveAs) && /min=\{SLIDER_TICK_RATE_RANGE\.min\}/.test(saveAs),
    '另存为新难度: SampleSet 下拉 + 同一滑块范围');
}

{
  const PORT = 9705;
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
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 700));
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
    await sleep(350);

    console.log('== A) 纯红线 + 首红线前滑条: 补偿覆盖所有滑条');
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap;
      const red = { time: 5000, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited: true, effects: 0 };
      const sliders = [1000, 3000, 6000].map((time, i) => ({ id: 705001 + i, type: 'slider', x: 100 + i * 40, y: 100, time, newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'L', curvePoints: [{ x: 260 + i * 40, y: 100 }], slides: 1, length: 160 }));
      s.load({ ...base, timingPoints: [red], hitObjects: sliders, difficulty: { ...base.difficulty, sliderMultiplier: 1.4 } }, s.audioUrl);
      s.pause(); s.tool = 'select';
      window.__duration705 = (tps, mult, o) => { let sv = 1, red = tps.find(p => p.uninherited); for (const p of tps) { if (p.time > o.time + 1e-6) break; if (p.uninherited) { sv = 1; red = p; } else if (p.beatLength < 0) sv = -100 / p.beatLength; } return (o.length * red.beatLength) / (100 * mult * sv) * o.slides; };
      window.__before705 = s.beatmap.hitObjects.map(o => window.__duration705(s.beatmap.timingPoints, 1.4, o));
      [...document.querySelectorAll('button')].find(b => /song setup/i.test(b.textContent))?.click();
    })()`);
    await sleep(350);
    const ui = await evalJs(`(() => ({
      distanceLock: !!document.querySelector('[data-ui-id="setup.distance-lock"]'),
      sampleTag: document.querySelector('[data-setup="sample-set"]')?.tagName ?? null,
      sampleOptions: [...(document.querySelector('[data-setup="sample-set"]')?.options ?? [])].map(o => o.value),
      multiplierMin: document.querySelector('[data-setup="slider-multiplier"]')?.min ?? null,
      multiplierMax: document.querySelector('[data-setup="slider-multiplier"]')?.max ?? null,
      tickMin: document.querySelector('[data-ui-id="setup.slider-tick-rate"]')?.min ?? null,
      tickMax: document.querySelector('[data-ui-id="setup.slider-tick-rate"]')?.max ?? null,
      hpMin: document.querySelector('[data-ui-id="setup.hp"]')?.min ?? null,
      hpMax: document.querySelector('[data-ui-id="setup.hp"]')?.max ?? null,
    }))()`);
    assert(ui.distanceLock === false, 'Setup 不再有重复的锁定间距控制');
    assert(ui.sampleTag === 'SELECT' && ui.sampleOptions.join(',') === 'Normal,Soft,Drum,None', `SampleSet 是下拉框 (${ui.sampleOptions})`);
    assert(ui.multiplierMin === '0.4' && ui.multiplierMax === '3.6' && ui.tickMin === '0.5' && ui.tickMax === '8', `滑条倍率/点率带正确 min/max (${JSON.stringify(ui)})`);
    assert(ui.hpMin === '' && ui.hpMax === '', 'HP 输入框没有 min/max 属性');

    await evalJs(`(() => { const el = document.querySelector('[data-setup="slider-multiplier"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '2.8'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(900);
    const comp = await evalJs(`(() => { const dlg = document.querySelector('[data-dialog="sv-comp"]'); return { open: !!dlg, text: dlg?.innerText ?? '', mult: window.__osuStore.beatmap.difficulty.sliderMultiplier }; })()`);
    assert(comp.open && comp.mult === 2.8 && /2 green line/.test(comp.text), `倍率 1.4→2.8 弹出补偿且说明插入 2 条绿线 (${comp.text.slice(0, 160)})`);
    await evalJs(`document.querySelector('[data-sv-comp="apply"]')?.click()`);
    await sleep(350);
    const after = await evalJs(`(() => { const s = window.__osuStore, tps = s.beatmap.timingPoints, m = s.beatmap.difficulty.sliderMultiplier; const greens = tps.filter(p => !p.uninherited).map(p => ({ t: p.time, sv: Math.round(-100 / p.beatLength * 10000) / 10000 })); const durations = s.beatmap.hitObjects.map(o => window.__duration705(tps, m, o)); return { greens, durations, before: window.__before705, m }; })()`);
    assert(after.greens.some(g => g.t === 1000 && g.sv === 0.5) && after.greens.some(g => g.t === 5000 && g.sv === 0.5),
      `补偿绿线覆盖最早滑条头 1000 和红线 5000 (${JSON.stringify(after.greens)})`);
    assert(after.durations.every((d, i) => Math.abs(d - after.before[i]) < 0.01),
      `3 条滑条持续时长均不变 (before ${after.before.map(d => d.toFixed(1)).join('/')} → after ${after.durations.map(d => d.toFixed(1)).join('/')})`);
    assert(after.m === 2.8, '倍率保持新值 2.8');

    console.log('== B) 输入限制: HP/CS/OD/AR 不限; SliderMultiplier/SliderTickRate 限制');
    const setNum = async (uiId, value) => {
      await evalJs(`(() => { const el = document.querySelector('[data-ui-id="${uiId}"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(String(value))}); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    };
    await setNum('setup.hp', 99.5); await setNum('setup.cs', -3); await setNum('setup.od', 100); await setNum('setup.ar', -50);
    await sleep(250);
    const free = await evalJs(`(() => { const d = window.__osuStore.beatmap.difficulty; return { hp: d.hp, cs: d.cs, od: d.od, ar: d.ar }; })()`);
    assert(free.hp === 99.5 && free.cs === -3 && free.od === 100 && free.ar === -50, `HP/CS/OD/AR 任意上下限均保留 (${JSON.stringify(free)})`);
    await evalJs(`(() => { const el = document.querySelector('[data-setup="slider-multiplier"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '9'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(200);
    await setNum('setup.slider-tick-rate', 20);
    await sleep(250);
    const clamped = await evalJs(`(() => { const s = window.__osuStore, d = s.beatmap.difficulty; return { m: d.sliderMultiplier, tick: d.sliderTickRate, mShow: document.querySelector('[data-setup="slider-multiplier"]')?.value, s: s.beatmap.general.sampleSet }; })()`);
    assert(clamped.m === 3.6 && clamped.tick === 8 && clamped.mShow === '3.6', `滑条倍率钳到 3.6 (显示 ${clamped.mShow})、点率钳到 8 (${JSON.stringify(clamped)})`);
    await evalJs(`(() => { const el = document.querySelector('[data-setup="sample-set"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, 'Soft'); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(200);
    assert((await evalJs(`window.__osuStore.beatmap.general.sampleSet`)) === 'Soft', 'SampleSet 下拉变更写回 beatmap');
    await evalJs(`document.querySelector('[data-ui-id="chrome.tab.timing"]')?.click()`);
    await sleep(300);
    const timingDiff = await evalJs(`(() => { const out = {}; for (const k of ['cs', 'ar', 'od', 'hp']) { const el = document.querySelector('[data-ui-id="timing.difficulty.' + k + '"]'); out[k] = { min: el?.min ?? null, max: el?.max ?? null, value: el?.value ?? null }; } return out; })()`);
    assert(Object.values(timingDiff).every(x => x.min === '' && x.max === '' && x.value !== null),
      `Timing 面板 HP/CS/OD/AR 也去掉上下限 (${JSON.stringify(timingDiff)})`);
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 900));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V705_FAILED: ${failures} 处失败` : '\nVERIFIER_V705_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
