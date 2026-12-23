// v695: 批量复制「缩放/份」增加等比(连乘) / 等差(线性) 下拉枚举；缩放/份=0 时隐藏该下拉
// 用户 2026-12-23 22:40: "应该通过下拉枚举框支持选择等差缩放和等比缩放两种模式，缩放不为0时才显示这个框"
// 运行: npm run build 后 node verifier/v695/check.mjs
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v695/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v695/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
await import('file://' + out);
fs.unlinkSync(out);

{
  const dup = read('src/osu/duplicate.ts');
  assert(/scaleMode\?: DuplicateScaleMode/.test(dup) && /export type DuplicateScaleMode = 'geometric' \| 'arithmetic'/.test(dup), 'DuplicateParams.scaleMode 类型 geometric|arithmetic');
  assert(/scaleMode: 'geometric'/.test(dup), '默认模式 = geometric (v694 行为)');
  assert(/if \(mode === 'arithmetic'\) return Math\.max\(0\.1, 1 \+ scalePerCopy \* i\);/.test(dup) && /Math\.pow\(base, i\)/.test(dup), '两种公式并存 (等差旧公式 + 等比连乘)');
  const dlg = read('src/components/convert/DuplicateDialog.tsx');
  assert(/\{params\.scalePerCopy !== 0 && \([\s\S]{0,500}?data-conv="scaleMode"/.test(dlg), 'DuplicateDialog: scalePerCopy≠0 才渲染缩放模式下拉 (data-conv="scaleMode")');
  assert(/<option value="geometric">/.test(dlg) && /<option value="arithmetic">/.test(dlg), '下拉包含等比/等差两个 option');
  assert(/upd\(\{ scaleMode: e\.target\.value as 'geometric' \| 'arithmetic' \}\)/.test(dlg), '下拉切换写入 params.scaleMode');
  assert(/scale_formula_arithmetic/.test(dlg) && /scale_formula/.test(dlg), '公式提示随模式切换 (等比/等差)');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  for (const k of ['scale_mode_geometric', 'scale_mode_arithmetic', 'scale_formula_arithmetic'])
    assert(new RegExp(`'convert\\.${k}'`).test(zh), `zh-CN convert.${k}`);
  assert(/等比 \(连乘\)/.test(zh) && /等差 \(线性\)/.test(zh), '下拉选项中文: 等比/等差');
}

{
  const PORT = 9695;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
  let ws;
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      try {
        const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
        target = targets.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
      } catch { /* not ready */ }
      if (!target) await sleep(500);
    }
    if (!target) throw new Error('找不到 Electron 页面目标');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0; const pending = new Map();
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 650));
      return r.result?.result?.value;
    };
    await normalizeEnv(evalJs);
    await evalJs(`(() => {
      const store = window.__osuStore;
      const base = store.beatmap;
      const red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      const slider = { id: 695001, type: 'slider', x: 256, y: 192, time, newCombo: true, comboSkip: 0, hitSound: 0,
        curveType: 'L', curvePoints: [{ x: 356, y: 192 }], slides: 1, length: 100 };
      store.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(time); store.select([695001]);
      store.setDupOriginMode('playfield'); store.openConversion('duplicate');
    })()`);
    await sleep(280);
    {
      const state0 = await evalJs(`(() => {
        const box = document.querySelector('[data-dialog="duplicate"]');
        return { dialog: !!box, selectAtZero: !!box?.querySelector('[data-conv="scaleMode"]'), scale: box?.querySelector('[data-conv="scalePerCopy"]')?.value };
      })()`);
      assert(state0.dialog, '批量复制窗口打开');
      assert(parseFloat(state0.scale) === 0, `初始缩放/份 = 0 (${state0.scale})`);
      assert(state0.selectAtZero === false, '缩放/份 = 0 时不显示缩放模式下拉框');
    }
    // 勾选「同时缩放滑条」才能看到滑条缩放预览 (默认未勾选)
    await evalJs(`document.querySelector('[data-dialog="duplicate"] [data-conv="scaleSlidersGreenLines"]').click()`);
    await sleep(180);

    // 设 缩放/份 = -0.5 → 下拉出现; 默认等比 → 第1份 50, 第2份 25
    await evalJs(`(() => {
      const el = document.querySelector('[data-dialog="duplicate"] [data-conv="scalePerCopy"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '-0.5');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(250);
    const geo = await evalJs(`(() => {
      const box = document.querySelector('[data-dialog="duplicate"]');
      const sel = box?.querySelector('[data-conv="scaleMode"]');
      const p = window.__osuStore.conversionPreview.objects;
      return { select: !!sel, value: sel?.value, options: sel ? [...sel.options].map(o => [o.value, o.textContent]) : [],
        lengths: p.map(o => Math.round(o.length * 100) / 100), text: box?.textContent ?? '' };
    })()`);
    assert(geo.select === true, '缩放/份 = -0.5 时显示缩放模式下拉框');
    assert(geo.value === 'geometric', `默认模式 = 等比 (geometric) (实际 ${geo.value})`);
    assert(JSON.stringify(geo.options.map(o => o[0])) === JSON.stringify(['geometric', 'arithmetic']), '下拉枚举含 geometric / arithmetic 两项');
    assert(JSON.stringify(geo.lengths) === JSON.stringify([50, 25]), `等比模式预览: 第1份长50, 第2份长25 (实际 ${JSON.stringify(geo.lengths)})`);
    assert(/等比|Geometric/.test(geo.text) && /等差|Arithmetic/.test(geo.text), '下拉可见中文/英文选项文案');

    // 切到 等差 → 第1份 50, 第2份 10
    await evalJs(`(() => {
      const sel = document.querySelector('[data-dialog="duplicate"] [data-conv="scaleMode"]');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'arithmetic');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(250);
    const ari = await evalJs(`(() => {
      const box = document.querySelector('[data-dialog="duplicate"]');
      const p = window.__osuStore.conversionPreview.objects;
      return { value: box.querySelector('[data-conv="scaleMode"]')?.value, lengths: p.map(o => Math.round(o.length * 100) / 100), text: box.textContent };
    })()`);
    assert(ari.value === 'arithmetic', '下拉可切到等差模式 (值 arithmetic)');
    assert(JSON.stringify(ari.lengths) === JSON.stringify([50, 10]), `等差模式预览: 第1份长50, 第2份长10 (实际 ${JSON.stringify(ari.lengths)})`);
    assert(/1 \+ i×此值|1 \+ i×this/.test(ari.text), '公式提示切换为等差线性');

    // 设 缩放/份 = 0 → 下拉消失, 预览两份都回 1x (长度 100)
    await evalJs(`(() => {
      const el = document.querySelector('[data-dialog="duplicate"] [data-conv="scalePerCopy"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '0');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(250);
    const zero = await evalJs(`(() => {
      const box = document.querySelector('[data-dialog="duplicate"]');
      const p = window.__osuStore.conversionPreview.objects;
      return { select: !!box.querySelector('[data-conv="scaleMode"]'), lengths: p.map(o => Math.round(o.length * 100) / 100) };
    })()`);
    assert(zero.select === false, '缩放/份 改回 0 时下拉框隐藏');
    assert(JSON.stringify(zero.lengths) === JSON.stringify([100, 100]), `缩放/份=0 时两份都回 1x (实际 ${JSON.stringify(zero.lengths)})`);

    // 再设 -0.5 → 下拉重新出现, 保留刚才选择的等差模式; 再切回等比恢复 25
    await evalJs(`(() => {
      const el = document.querySelector('[data-dialog="duplicate"] [data-conv="scalePerCopy"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '-0.5');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(250);
    const again = await evalJs(`(() => {
      const sel = document.querySelector('[data-dialog="duplicate"] [data-conv="scaleMode"]');
      const p = window.__osuStore.conversionPreview.objects;
      return { select: !!sel, value: sel?.value, lengths: p.map(o => Math.round(o.length * 100) / 100) };
    })()`);
    assert(again.select === true && again.value === 'arithmetic' && JSON.stringify(again.lengths) === JSON.stringify([50, 10]), '再次非0: 下拉重现且保留等差选择');
    await evalJs(`(() => {
      const sel = document.querySelector('[data-dialog="duplicate"] [data-conv="scaleMode"]');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'geometric');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(220);
    const backGeo = await evalJs(`window.__osuStore.conversionPreview.objects.map(o => Math.round(o.length * 100) / 100)`);
    assert(JSON.stringify(backGeo) === JSON.stringify([50, 25]), '切回等比: 第2份恢复 25');
    await evalJs(`window.__osuStore.closeConversion()`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 700));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V695_FAILED: ${failures} 处失败` : '\nVERIFIER_V695_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
