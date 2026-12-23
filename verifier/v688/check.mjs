// v688: 修复弹簧锚点 (插入锚点 / 弹簧) 因记住的超密集设置一打开就冻结
// 反馈: soulten 2026-12-22 18:50「一點彈簧功能就會凍結 (記憶了之前太密集導致凍結的設定)」+ 18:49 屏幕录像
// 运行: npm run build 后 node verifier/v688/check.mjs (需要未被 ELECTRON_RUN_AS_NODE 污染的 Electron 环境)
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v688/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v688/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });

let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

await import('file://' + out);
fs.unlinkSync(out);

{
  const src = read('src/osu/convert/anchorStamp.ts');
  assert(/export const ANCHOR_STAMP_LIMITS = \{[\s\S]{0,400}?maxRules: 24,[\s\S]{0,200}?maxWork: 4000,/.test(src), '纯计算层暴露防冻预算 (maxRules=24, maxWork=4000)');
  assert(/work \+= tpl\.points\.length \+ 2;/.test(src), '每印章累计 模板点数+2 的工作量');
  assert(/if \(work > ANCHOR_STAMP_LIMITS\.maxWork\) \{[\s\S]{0,500}?convert\.astamp_warn_too_dense[\s\S]{0,500}?return none;/.test(src), '超预算立即返回空预览 + too_dense 警告 (不展开海量节点)');
  assert(/tpl\.points\.length > ANCHOR_STAMP_LIMITS\.maxTemplatePoints/.test(src), '超大模板跳过');
  assert(/slice\(0, ANCHOR_STAMP_LIMITS\.maxRules\)/.test(src), 'load normalize 封顶规则数');
  const dlg = read('src/components/convert/AnchorStampDialog.tsx');
  assert(/disabled=\{params\.rules\.length >= ANCHOR_STAMP_LIMITS\.maxRules\}/.test(dlg), '浮窗规则数达到上限时禁用 Add rule');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(/'convert\.astamp_warn_too_dense'/.test(zh) && /弹簧太密/.test(zh), 'zh-CN 警告文案注册');
  assert(/'convert\.astamp_warn_template_complex'/.test(zh), 'zh-CN 超大模板警告注册');
}

{
  const PORT = 9688;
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
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
      return r.result?.result?.value;
    };
    await normalizeEnv(evalJs);
    await evalJs(`(() => {
      const store = window.__osuStore;
      const base = store.beatmap;
      const red = base.timingPoints.find(p => p.uninherited);
      window.__v688Open = async (len, den) => {
        const id = 688000 + len + den;
        const main = { id, type: 'slider', x: 100, y: 192, time: Math.round(red.time + red.beatLength * 8), newCombo: true, comboSkip: 0, hitSound: 0,
          curveType: 'L', curvePoints: [{ x: 100 + len, y: 192 }], slides: 1, length: len };
        store.load({ ...base, hitObjects: [main] }, store.audioUrl);
        store.pause && store.pause(); store.tool = 'select'; store.select([id]); store.seek(main.time);
        localStorage.setItem('osu-editor:conv:anchorStamp', JSON.stringify({ rules: [{ uid: 'dense', priority: 1,
          template: { curveType: 'L', points: [{ x: 0, y: 0 }, { x: 64, y: 0 }] },
          intervalNum: 1, intervalDen: den, offsetNum: 0, offsetDen: 4, eraseNum: 0, eraseDen: 32, rotate: 90 }], keepDuration: true }));
        const t0 = performance.now();
        store.openConversion('anchorStamp');
        await new Promise(r => setTimeout(r, 0));
        const t1 = performance.now();
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
        const obj = store.conversionPreview && store.conversionPreview.objects[0];
        const el = document.querySelector('[data-dialog="anchorStamp"]');
        let ticks = 0; const s0 = performance.now();
        await new Promise(res => { const id = setInterval(() => { ticks++; if (ticks >= 6) { clearInterval(id); res(); } }, 20); });
        const result = { openMs: Math.round(t1 - t0), settleMs: Math.round(performance.now() - s0),
          cps: obj ? (obj.curvePoints || []).length + 1 : 0,
          warnings: el ? [...el.querySelectorAll('div')].filter(x => typeof x.className === 'string' && x.className.includes('amber-300')).map(x => x.textContent) : [],
          applyDisabled: el ? [...el.querySelectorAll('button')].find(b => /Apply/i.test(b.textContent))?.disabled ?? null : null };
        store.closeConversion();
        await new Promise(r => setTimeout(r, 80));
        return result;
      };
    })()`);

    const safe = await evalJs(`window.__v688Open(300, 16)`);
    assert(safe.cps > 100, `普通密度 (300px, 1/16 拍) 仍正常预览 (cps=${safe.cps})`);
    assert(!safe.warnings.some(w => /too dense/i.test(w)), '普通密度没有 too dense 警告');
    assert(safe.openMs < 500 && safe.settleMs < 700, `普通密度打开流畅 (open=${safe.openMs}ms, settle=${safe.settleMs}ms)`);

    const dense = await evalJs(`window.__v688Open(5000, 64)`);
    assert(dense.cps === 0, `记住的超密集设置不再生成预览节点 (cps=${dense.cps})`);
    assert(dense.warnings.some(w => /too dense/i.test(w)), `弹出可操作警告: ${dense.warnings.join(' | ').slice(0, 160)}`);
    assert(dense.openMs < 500, `密集设置打开也不卡住主线程 (open=${dense.openMs}ms < 500ms)`);
    assert(dense.settleMs < 700, `浮窗保持打开时事件循环流畅 (6×20ms 定时器实际 ${dense.settleMs}ms)`);
    assert(dense.applyDisabled !== false, `预览为空时 Apply 禁用 (disabled=${dense.applyDisabled})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 500));
  } finally {
    try { ws?.close(); } catch { /* already closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V688_FAILED: ${failures} 处失败` : '\nVERIFIER_V688_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
