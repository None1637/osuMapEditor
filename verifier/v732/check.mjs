// v732: 「把尾端改为红锚点 (保持形状)」按钮 — 只在尾端还不是红锚点时显示, 锁定物件时禁用
// 运行: npm run build 后 node verifier/v732/check.mjs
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
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 732, `package: 0.1.4 + osuMapEditorBuild ≥ 732 (实际 ${pkg.osuMapEditorBuild})`);
  const sp = read('src/osu/sliderPath.ts');
  assert(/export function sliderTailIsRed\(/.test(sp) && /export function sliderTailCanBeRed\(/.test(sp),
    'sliderPath: 导出尾端红锚点判断与按钮显示条件');
  assert(/return \(o\.curvePoints\?\.length \?\? 0\) >= 1 && !sliderTailIsRed\(o\)/.test(sp),
    'sliderPath: 至少头+1 控制点且尾端非红锚点才可转换');
  const st = read('src/osu/store.ts');
  assert(/import \{[^}]*sliderTailIsRed[^}]*\} from '\.\/sliderPath'/.test(st) && /if \(sliderTailIsRed\(o\)\) return null; \/\/ 已经是红尾/.test(st),
    'store: 行为函数与显示条件共用 sliderTailIsRed 判断');
  const insp = read('src/components/Inspector.tsx');
  assert(/import \{[^}]*sliderTailCanBeRed[^}]*\} from '@\/osu\/sliderPath'/.test(insp), 'Inspector: 引入 sliderTailCanBeRed');
  assert(/\{sliderTailCanBeRed\(o\) && \([\s\S]{0,260}<UiControl id="inspector\.tail-red"><Btn data-conv-apply="tail-red" disabled=\{store\.lockNotes\}/.test(insp),
    'Inspector: 只在尾端非红锚点时渲染按钮, 物件锁定时禁用');
}

console.log('== B) 纯函数: 尾端红锚点判断');
{
  const res = await build({
    entryPoints: [path.join(root, 'verifier/v732/tests.ts')], bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 显示/隐藏/锁定禁用/点击转换/撤销恢复');
{
  const PORT = 9732;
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
      if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 500));
    };
    const send = (method, params = {}) => new Promise(resolve => {
      const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 700));
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(400);

    const loadSlider = async (curveType, curvePoints, id = 732001) => {
      await evalJs(`(() => {
        const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
        const time = Math.round(red.time + red.beatLength * 8);
        s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [{
          id: ${id}, type: 'slider', x: 100, y: 120, time, newCombo: false, comboSkip: 0, hitSound: 0,
          curveType: ${JSON.stringify(curveType)}, curvePoints: ${JSON.stringify(curvePoints)}, slides: 1, length: 120,
        }] }, s.audioUrl);
        s.pause(); s.tool = 'select'; s.lockNotes = false; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(time);
        s.select([${id}]); s.setSelectedNodes([]);
      })()`);
      await sleep(320);
    };
    const btnState = () => evalJs(`(() => { const b = document.querySelector('[data-conv-apply="tail-red"]'); return b ? { exists: true, disabled: b.disabled } : { exists: false }; })()`);

    // 1) 尾端还不是红锚点: 按钮显示且可用
    await loadSlider('L', [{ x: 160, y: 120 }, { x: 220, y: 120 }]);
    const b1 = await btnState();
    assert(b1.exists === true && b1.disabled === false, `非红尾滑条: 按钮显示且可用 (${JSON.stringify(b1)})`);

    // 2) 点击转换: 尾端成为重复点, 按钮随后隐藏
    await evalJs(`document.querySelector('[data-conv-apply="tail-red"]').click()`);
    await sleep(320);
    const after = await evalJs(`(() => {
      const o = window.__osuStore.beatmap.hitObjects[0];
      const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
      const a = pts[pts.length - 1], b = pts[pts.length - 2];
      return { type: o.curveType, len: o.length, tailPair: a.x === b.x && a.y === b.y, tail: a.x + ',' + a.y };
    })()`);
    const b2 = await btnState();
    assert(after.type === 'B' && after.tailPair && after.tail === '220,120' && near(after.len, 120),
      `点击后: 尾端成为红锚点重复对 (220,120), 曲线 L→B, 长度保持 120 (${JSON.stringify(after)})`);
    assert(b2.exists === false, '尾端已是红锚点: 按钮隐藏');

    // 3) 撤销恢复非红尾: 按钮重新显示
    await evalJs(`window.__osuStore.undo()`);
    await sleep(320);
    const b3 = await btnState();
    assert(b3.exists === true && b3.disabled === false, '撤销后恢复非红尾: 按钮重新显示且可用');

    // 4) 锁定物件: 按钮显示但禁用, 点击无效
    await evalJs(`(() => { const s = window.__osuStore; s.lockNotes = true; s.emitSelection(); })()`);
    await sleep(260);
    const b4 = await btnState();
    assert(b4.exists === true && b4.disabled === true, `锁定物件: 按钮显示但禁用 (${JSON.stringify(b4)})`);
    await evalJs(`document.querySelector('[data-conv-apply="tail-red"]')?.click()`);
    await sleep(260);
    const lockedAfter = await evalJs(`(() => { const s = window.__osuStore; return { type: s.beatmap.hitObjects[0].curveType, lock: s.lockNotes }; })()`);
    assert(lockedAfter.type === 'L' && lockedAfter.lock === true, `锁定期间点击无效: 曲线保持 L, 锁定保持 (${JSON.stringify(lockedAfter)})`);
    await evalJs(`(() => { const s = window.__osuStore; s.lockNotes = false; s.emitSelection(); })()`);
    await sleep(260);
    const b5 = await btnState();
    assert(b5.exists === true && b5.disabled === false, '解除锁定后按钮恢复可用');

    // 5) 加载尾端已是重复点的滑条: 按钮从一开始就不显示
    await loadSlider('L', [{ x: 160, y: 120 }, { x: 220, y: 120 }, { x: 220, y: 120 }], 732002);
    const b6 = await btnState();
    assert(b6.exists === false, '尾端已是红锚点的滑条: 即使锁定解除且被选中, 按钮不显示');

    // 6) 选中非滑条物件: 不显示该按钮
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [{ id: 732003, type: 'circle', x: 100, y: 100, time, newCombo: false, comboSkip: 0, hitSound: 0 }] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.select([732003]);
    })()`);
    await sleep(300);
    const b7 = await btnState();
    assert(b7.exists === false, '选中 circle: 不显示尾端红锚点按钮');

    assert(errors.length === 0, `全程无未捕获页面异常 (${errors.slice(0, 1).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 900));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V732_FAILED: ${failures} 处失败` : '\nVERIFIER_V732_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
