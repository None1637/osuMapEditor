// v729: 网页新增需求 + Timing 红绿线独立选择/框选
//  - 滑条转连打: 镜像重复在重复次数 1 时不再改变结果; 移除指数底数, 只保留末端间距比例 (效果明显);
//  - timing 页面框选 timing 线 (红/绿各自选中) + 同刻红绿线可独立选择/删除.
// 运行: npm run build 后 node verifier/v729/check.mjs
import { build } from 'esbuild';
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 729, `package: 0.1.4 + osuMapEditorBuild ≥ 729 (实际 ${pkg.osuMapEditorBuild})`);
  const stream = read('src/osu/convert/stream.ts');
  assert(/const mirrorSample = p\.mirrorRepeat && reps > 1/.test(stream) && /\(j \+ \(mirrorSample \? 0\.5 : 1\)\) \/ \(n - 1\)/.test(stream),
    'stream: 镜像重复仅在 repeats>1 时改变采样点, repeats=1 勾选镜像不再影响结果');
  const dlg = read('src/components/convert/StreamDialog.tsx');
  assert(!/testid="expo-base"/.test(dlg) && /data-conv="stream-ramp-hint"/.test(dlg), 'StreamDialog: 移除指数底数, 只保留末端间距比例与说明');
  assert(/expoBase: 1, mirrorRepeat: p\.repeats > 1 \? p\.mirrorRepeat : false/.test(dlg), 'StreamDialog: 加载时指数底数归一为线性, repeats=1 时镜像归一关闭');
  assert(/disabled=\{Math\.max\(1, Math\.round\(params\.repeats\)\) <= 1\}/.test(dlg) && /stream_mirror_need_repeats/.test(dlg), 'StreamDialog: repeats=1 时禁用镜像重复');
  const store = read('src/osu/store.ts');
  assert(/selectedRedLines = new Set<number>\(\);/.test(store) && /selectedRedLines: Set<number>;/.test(store), 'store: 红线选区 selectedRedLines 独立保存');
  assert(/clickTimingLine\(time: number, mods: \{ ctrl\?: boolean; shift\?: boolean \}, visibleTimes: number\[\], uninherited = false\)/.test(store)
    && /const set = uninherited \? this\.selectedRedLines : this\.selectedGreenLines/.test(store), 'store.clickTimingLine: 按红线/绿线分别选中');
  assert(/selectTimingLines\(ids: number\[\], greenTimes: number\[\], redTimes: number\[\]\)/.test(store) && /selectRedLines\(times: number\[\], additive = false\)/.test(store),
    'store: 框选 timing 线 / 红线选区 API');
  assert(/if \(this\.selectedRedLines\.size\) \{\s*this\.beatmap\.timingPoints = this\.beatmap\.timingPoints\.filter\(tp => !tp\.uninherited \|\| !this\.selectedRedLines\.has\(tp\.time\)\)/.test(store),
    'store.deleteSelected: 红线选区独立删除');
  const panel = read('src/components/TimingPanel.tsx');
  assert(/selReds = bm\.timingPoints\.filter\(tp => tp\.uninherited && store\.selectedRedLines\.has\(tp\.time\)\)/.test(panel)
    && /const isSel = tp\.uninherited \? store\.selectedRedLines\.has\(tp\.time\) : store\.selectedGreenLines\.has\(tp\.time\)/.test(panel)
    && /visibleTimes, tp\.uninherited\)/.test(panel), 'TimingPanel: 行高亮/红线批量栏/行点击均按线型区分');
  const tl = read('src/components/Timelines.tsx');
  assert(/export function TopTimeline\(\{ timingMode = false \}/.test(tl) && /marqueeRedTimes\(bm\.timingPoints, msA, msB\)/.test(tl)
    && /store\.selectTimingLines\(\[\.\.\.mq\.base, \.\.\.objIds\], \[\.\.\.mq\.baseGreens, \.\.\.greens\], \[\.\.\.mq\.baseReds, \.\.\.reds\]\)/.test(tl),
    'TopTimeline: Timing 页签下框选红/绿 timing 线 (红绿各自选区)');
  assert(/timingMode && pill\.tp\.uninherited/.test(tl), 'TopTimeline: Timing 页签下红线药丸可点击选中');
  const app = read('src/App.tsx');
  assert(/<TopTimeline timingMode=\{tab === 'timing'\} \/>/.test(app), 'App: Timing 页签传入 timingMode');
  const dict = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(dict.includes("'convert.stream_ramp_percent': '末端间距比例 (%)'") && dict.includes("'convert.stream_ramp_hint'") && dict.includes("'convert.stream_mirror_need_repeats'"),
    'zh-CN: 末端间距比例/说明/镜像条件文案');
  const align = read('src/osu/alignAll.ts');
  assert(/import \{ sliderLengthSnapDivisor \} from '\.\/sliderPath'/.test(align) && /const divisor = sliderLengthSnapDivisor\(beatSnap\)/.test(align)
    && /alignedObjectTime\(bm\.timingPoints, tail, divisor\)/.test(align),
    'alignAll: 滑条尾对齐与 Alt 拖尾共用 sliderLengthSnapDivisor (开启 1/2 细分时不再落在分割正中央)');
}

console.log('== B) 纯函数');
{
  const res = await build({
    entryPoints: [path.join(root, 'verifier/v729/tests.ts')], bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 连打对话框参数 + timing 红绿线独立选择');
{
  const PORT = 9729;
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
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 500));
    };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    const setInput = async (selector, value) => evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);

    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(350);

    // 1) 滑条转连打对话框
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 729101, type: 'slider', x: 100, y: 150, time, newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'L', curvePoints: [{ x: 300, y: 150 }, { x: 500, y: 150 }], slides: 1, length: 400 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(time); s.select([729101]);
    })()`);
    await sleep(220);
    await evalJs(`window.__osuStore.openConversion('stream')`);
    await sleep(320);
    const baseInfo = await evalJs(`(() => ({
      noExpo: !document.querySelector('[data-conv="expo-base"]'),
    }))()`);
    assert(baseInfo.noExpo, '对话框没有指数底数输入框');
    await evalJs(`document.querySelector('[data-conv="custom-spacing"]').click()`);
    await sleep(180);
    const customInfo = await evalJs(`(() => ({
      noExpo: !document.querySelector('[data-conv="expo-base"]'),
      ramp: !!document.querySelector('[data-conv="ramp-percent"]'),
      mirrorDisabled: document.querySelector('[data-conv="mirror-repeat"]')?.disabled ?? null,
      mirrorChecked: document.querySelector('[data-conv="mirror-repeat"]')?.checked ?? null,
    }))()`);
    assert(customInfo.noExpo && customInfo.ramp && customInfo.mirrorDisabled === true && customInfo.mirrorChecked === false,
      '勾选自定义间距后仍无指数底数; 有末端间距比例; repeats=1 镜像禁用且未勾选');
    const ptsOf = () => evalJs(`(() => { const pv = window.__osuStore.conversionPreview?.objects ?? []; return pv.map(o => Math.round(o.x) + ',' + Math.round(o.y)).join('|'); })()`);
    await setInput('[data-conv="ramp-percent"]', 50);
    await sleep(220);
    const pts50 = await ptsOf();
    await setInput('[data-conv="ramp-percent"]', 200);
    await sleep(220);
    const pts200 = await ptsOf();
    assert(pts50 !== '' && pts200 !== '' && pts50 !== pts200, `末端间距比例 50% 与 200% 预览明显不同 (${pts50.slice(0, 80)} vs ${pts200.slice(0, 80)})`);
    await setInput('[data-conv="repeats"]', 2);
    await sleep(220);
    const afterRepeats = await evalJs(`(() => ({
      mirrorDisabled: document.querySelector('[data-conv="mirror-repeat"]')?.disabled ?? null,
      mirrorChecked: document.querySelector('[data-conv="mirror-repeat"]')?.checked ?? null,
    }))()`);
    assert(afterRepeats.mirrorDisabled === false, 'repeats=2: 镜像重复恢复可用');
    const ptsNoMirror = await ptsOf();
    await evalJs(`document.querySelector('[data-conv="mirror-repeat"]')?.click()`);
    await sleep(220);
    const ptsMirror = await ptsOf();
    assert(ptsMirror !== ptsNoMirror, 'repeats=2 勾选镜像重复后预览变化');
    await evalJs(`window.__osuStore.closeConversion()`);
    await sleep(160);

    // 2) Timing 红绿同刻线独立选择/删除
    const timing = await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap;
      s.load({ ...base, timingPoints: [
        { time: 1000, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 50, uninherited: true, effects: 0 },
        { time: 1000, beatLength: -100, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 50, uninherited: false, effects: 0 },
        { time: 2000, beatLength: 400, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 50, uninherited: true, effects: 0 },
        { time: 3000, beatLength: -200, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 50, uninherited: false, effects: 0 },
      ], hitObjects: [] }, s.audioUrl);
      const times = [1000, 1000, 2000, 3000];
      const snap = () => ({ red: [...s.selectedRedLines], green: [...s.selectedGreenLines] });
      const out = {};
      s.clickTimingLine(1000, {}, times, true); out.redOnly = snap();
      s.clickTimingLine(1000, { ctrl: true }, times, false); out.both = snap();
      s.clickTimingLine(1000, { ctrl: true }, times, true); out.greenOnly = snap();
      s.clickTimingLine(3000, {}, times, false); out.plainGreen = snap();
      s.clickTimingLine(2000, {}, times, true); out.plainRed = snap();
      s.selectTimingLines([], [1000], [1000, 2000]); out.box = snap();
      s.selectRedLines([1000]); s.deleteSelected();
      out.afterDeleteRed = s.beatmap.timingPoints.map(p => (p.uninherited ? 'r' : 'g') + p.time);
      s.undo();
      out.afterUndo = s.beatmap.timingPoints.map(p => (p.uninherited ? 'r' : 'g') + p.time);
      return out;
    })()`);
    assert(timing.redOnly.red.join(',') === '1000' && timing.redOnly.green.length === 0, `点击红线只选中红线 1000 (${JSON.stringify(timing.redOnly)})`);
    assert(timing.both.red.join(',') === '1000' && timing.both.green.join(',') === '1000', 'Ctrl 加选同刻绿线后红绿同时选中');
    assert(timing.greenOnly.red.length === 0 && timing.greenOnly.green.join(',') === '1000', 'Ctrl 取消红线后只剩同刻绿线');
    assert(timing.plainGreen.red.length === 0 && timing.plainGreen.green.join(',') === '3000', '普通点击绿线只选绿线');
    assert(timing.plainRed.red.join(',') === '2000' && timing.plainRed.green.length === 0, '普通点击红线只选红线');
    assert(timing.box.red.join(',') === '1000,2000' && timing.box.green.join(',') === '1000', '框选同时设置红/绿选区 (同刻 1000 各自独立)');
    assert(timing.afterDeleteRed.join(',') === 'g1000,r2000,g3000', `删除选中红线只删红线, 保留同刻绿线 (${timing.afterDeleteRed.join(',')})`);
    assert(timing.afterUndo.join(',') === 'r1000,g1000,r2000,g3000', '一次 undo 恢复被删红线');

    assert(errors.length === 0, `隔离 Electron 无渲染异常 (${errors.slice(0, 2).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V729_FAILED: ${failures} 处失败` : '\nVERIFIER_V729_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
