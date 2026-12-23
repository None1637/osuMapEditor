// v691: 批量复制——「同时缩放滑条」改为显式勾选框 (v687 的“缩放/份 始终作用于滑条”按用户 2026-12-23 22:28 更正值撤回)
// 反馈: 「缩放/份 现在始终作用于滑条（控制点、长度同步缩放）这个应该改成是否作用于滑条的勾选框」
// 运行: npm run build 后 node verifier/v691/check.mjs (含纯函数 + Electron 勾选框切换 e2e)
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v691/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v691/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
await import('file://' + out);
fs.unlinkSync(out);

{
  const dup = read('src/osu/duplicate.ts');
  assert(/const k = o\.type === 'slider' && !p\.scaleSlidersGreenLines \? 1 : s;/.test(dup), '几何门控恢复: 未勾选滑条 k=1, 勾选 k=s');
  assert(!/const k = s;/.test(dup), 'v687 无条件 k=s 已移除');
  const dlg = read('src/components/convert/DuplicateDialog.tsx');
  assert(/data-conv="scaleSlidersGreenLines"/.test(dlg) && /upd\(\{ scaleSlidersGreenLines: e\.target\.checked \}\)/.test(dlg), 'DuplicateDialog: 勾选框写 scaleSlidersGreenLines');
  assert(/Also scale sliders \(add green lines to keep duration\)/.test(dlg), '勾选框英文文案：Also scale sliders');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(/'convert\.dup_add_scale_lines': '同时缩放滑条 \(加绿线保持时长\)'/.test(zh), 'chinese 文案：同时缩放滑条');
  assert(/'convert\.dup_green_scale': '滑条缩放'/.test(zh), 'row 标签：滑条缩放');
}

{
  const PORT = 9691;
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
      const slider = { id: 691001, type: 'slider', x: 256, y: 192, time, newCombo: true, comboSkip: 0, hitSound: 0,
        curveType: 'L', curvePoints: [{ x: 356, y: 192 }], slides: 1, length: 100 };
      store.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(time); store.select([691001]);
      store.setDupOriginMode('playfield'); // 以游玩区中心 (256,192) 为缩放锚点, 方便验证尾 356→456
      store.openConversion('duplicate');
    })()`);
    await sleep(280);
    const initial = await evalJs(`(() => {
      const box = document.querySelector('[data-dialog="duplicate"]');
      const cb = box?.querySelector('[data-conv="scaleSlidersGreenLines"]');
      const inp = box?.querySelector('[data-conv="scalePerCopy"]');
      return { dialog: !!box, checkbox: !!cb, checked: cb?.checked, scale: inp?.value };
    })()`);
    assert(initial.dialog && initial.checkbox, '批量复制窗口与「同时缩放滑条」勾选框存在');
    assert(initial.checked === false, '默认未勾选滑条缩放');

    // 将「缩放/份」设为 1.0 (第 1 份 s=2.0), 未勾选时滑条不应变化
    await evalJs(`(() => {
      const el = document.querySelector('[data-dialog="duplicate"] [data-conv="scalePerCopy"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '1');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(220);
    const before = await evalJs(`(() => {
      const p = window.__osuStore.conversionPreview.objects;
      return { n: p.length, x: p[0].x, tx: p[0].curvePoints[0].x, len: p[0].length, checked: document.querySelector('[data-dialog="duplicate"] [data-conv="scaleSlidersGreenLines"]').checked,
        timing: (window.__osuStore.conversionPreview.timingPoints || []).length };
    })()`);
    assert(before.n === 2 && before.tx === 356 && Math.abs(before.len - 100) < 0.001, `未勾选时第1份滑条几何保持原样 (${JSON.stringify(before)})`);

    await evalJs(`document.querySelector('[data-dialog="duplicate"] [data-conv="scaleSlidersGreenLines"]').click()`);
    await sleep(250);
    const after = await evalJs(`(() => {
      const p = window.__osuStore.conversionPreview.objects;
      const cb = document.querySelector('[data-dialog="duplicate"] [data-conv="scaleSlidersGreenLines"]');
      return { checked: cb.checked, x: p[0].x, tx: p[0].curvePoints[0].x, len: p[0].length, timing: (window.__osuStore.conversionPreview.timingPoints || []).length };
    })()`);
    assert(after.checked === true, '点击后勾选状态 = true');
    assert(Math.round(after.tx) === 456 && Math.abs(after.len - 200) < 0.05, `勾选后同参数预览立即缩放: 尾 356→456, 长 100→200 (${JSON.stringify(after)})`);
    assert(after.timing >= 2, `勾选后同时出现补偿绿线 (${after.timing} 条)`);

    await evalJs(`document.querySelector('[data-dialog="duplicate"] [data-conv="scaleSlidersGreenLines"]').click()`);
    await sleep(200);
    const back = await evalJs(`(() => {
      const p = window.__osuStore.conversionPreview.objects[0];
      return { checked: document.querySelector('[data-dialog="duplicate"] [data-conv="scaleSlidersGreenLines"]').checked, tx: p.curvePoints[0].x, len: p.length };
    })()`);
    assert(back.checked === false && back.tx === 356 && Math.abs(back.len - 100) < 0.001, '再次点击取消：滑条回到不缩放（开关双向生效）');
    await evalJs(`window.__osuStore.closeConversion()`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 700));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V691_FAILED: ${failures} 处失败` : '\nVERIFIER_V691_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
