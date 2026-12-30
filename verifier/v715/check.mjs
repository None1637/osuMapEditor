// v715: Timing 菜单新增「对齐物件尾（滑条尾 / 转盘尾）」— 只对齐尾部, 不移动物件起点与 timing 点时间
// 运行: npm run build 后 node verifier/v715/check.mjs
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 715, `package: osuMapEditorBuild ≥ 715 (实际 ${pkg.osuMapEditorBuild})`);

  const align = read('src/osu/alignAll.ts');
  assert(/export function applyAlignmentEnds/.test(align) && /export function analyzeAlignmentEnds/.test(align), 'alignAll: 物件尾执行/检测导出');
  assert(/function applySpinnerEnds\(/.test(align) && /function applySliderTails\(/.test(align), 'alignAll: 转盘终点/滑条尾逻辑抽为共用函数');
  assert(/counts\.spinnerEnds = applySpinnerEnds\(bm, beatSnap\)/.test(align) && /const tails = applySliderTails\(bm, beatSnap\)/.test(align), 'alignAll: applyAlignmentEnds 只调用尾部两段');
  assert(/function countSliderTails\(/.test(align), 'alignAll: 全量与仅尾部检测共用滑条尾计数');

  const store = read('src/osu/store.ts');
  assert(/alignObjectEnds\(\): boolean/.test(store) && /applyAlignmentEnds\(bm, this\.beatSnap\)/.test(store), 'store: alignObjectEnds 调用 applyAlignmentEnds');
  assert(/const report = analyzeAlignmentEnds\(bm, this\.beatSnap\)/.test(store), 'store: 仅尾部检测决定是否需要撤销步');
  assert(/if \(report\.spinnerEnds === 0 && report\.sliders === 0\) return false/.test(store), 'store: 尾部已对齐时不产生撤销步');

  const bridge = read('src/osu/electronBridge.ts');
  assert(/\| \{ type: 'timing-align-ends' \} \/\/ v715/.test(bridge), 'electronBridge: 新菜单命令类型');
  const em = read('src/osu/electronMenu.ts');
  assert(/case 'timing-align-ends': store\.alignObjectEnds\(\); return; \/\/ v715/.test(em), 'electronMenu: 新命令路由到 store.alignObjectEnds');
  const main = read('electron/main.cjs');
  assert(/\"menu\.align_ends\": \{ en: .*\"zh-CN\": \"对齐物件尾（滑条尾 \/ 转盘尾）\".*\"zh-TW\": \"對齊物件尾（滑條尾 \/ 轉盤尾）\"/.test(main),
    'main.cjs: 三语菜单标签「对齐物件尾（滑条尾 / 转盘尾）」');
  assert(/label: mT\(\"menu\.align_ends\"\), enabled: !!menuState, click: \(\) => send\(\{ type: \"timing-align-ends\" \}\)/.test(main),
    'main.cjs: Timing 菜单新增独立菜单项');
  assert(main.indexOf('menu.align_ends') > main.indexOf('menu.align_all') && main.indexOf('timing-align-ends') > main.indexOf('timing-align-all'),
    'main.cjs: 新菜单项位于「一键对齐全部」之后');
}

console.log('== B: 纯函数');
{
  const out = buildSync({
    entryPoints: [path.join(root, 'verifier/v715/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}

console.log('== C: 真实 Electron — Timing 菜单命令只对齐物件尾');
{
  const PORT = 9715;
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

    const r = await evalJs(`(async () => {
      const s = window.__osuStore;
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const base = s.beatmap;
      const tp = (time, beatLength, uninherited = true) => ({ time, beatLength, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited, effects: 0 });
      s.load({ ...base, difficulty: { ...base.difficulty, sliderMultiplier: 1.4 },
        timingPoints: [tp(0, 480), tp(100, -50, false)],
        hitObjects: [
          { id: 715001, type: 'circle', x: 100, y: 100, time: 1003, newCombo: false, comboSkip: 0, hitSound: 0 },
          { id: 715002, type: 'slider', x: 100, y: 100, time: 1016, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length: 320, newCombo: false, comboSkip: 0, hitSound: 0 },
          { id: 715003, type: 'spinner', x: 100, y: 100, time: 1998, endTime: 3001, newCombo: false, comboSkip: 0, hitSound: 0 },
        ] }, s.audioUrl);
      s.pause && s.pause();
      s.beatSnap = 16;
      s.emit();
      await sleep(500);
      const read = () => {
        const b = s.beatmap, tps = b.timingPoints;
        const slider = b.hitObjects.find(o => o.type === 'slider');
        const spinner = b.hitObjects.find(o => o.type === 'spinner');
        const dur = (o) => {
          let sv = 1, red = null;
          for (const p of tps) { if (p.time > o.time + 1e-6) break; if (p.uninherited) { red = p; sv = 1; } else if (p.beatLength < 0) sv = -100 / p.beatLength; }
          return o.length * (o.slides ?? 1) * red.beatLength / (100 * b.difficulty.sliderMultiplier * sv);
        };
        return {
          starts: b.hitObjects.map(o => o.time),
          sliderTail: slider.time + dur(slider), sliderLength: slider.length,
          spinnerEnd: spinner.endTime,
          timing: tps.map(p => [p.time, p.beatLength, p.uninherited]),
          fullReport: s.alignmentReport(),
          undoLen: s.undoStack ? s.undoStack.length : -1,
          oldButton: !!document.querySelector('[data-align-all]'),
        };
      };
      const before = read();
      await window.__osuMenuCmd({ type: 'timing-align-ends' });
      await sleep(700);
      const after = read();
      await window.__osuMenuCmd({ type: 'timing-align-ends' });
      await sleep(400);
      const after2 = read();
      s.undo();
      s.emit();
      await sleep(500);
      const undo = read();
      return { before, after, after2, undo };
    })()`);

    assert(r.before.starts[0] === 1003 && r.before.starts[1] === 1016 && r.before.starts[2] === 1998,
      `对齐前起点保持未对齐: ${r.before.starts.join(',')}`);
    assert(near(r.before.sliderTail, 1564.571428571429) && near(r.before.spinnerEnd, 3001)
      && r.before.timing.length === 2 && r.before.timing[0][0] === 0 && r.before.timing[1][0] === 100,
      `对齐前尾部 ${r.before.sliderTail.toFixed(4)} / ${r.before.spinnerEnd}, timing 2 条`);
    assert(r.before.fullReport.objects === 3 && r.before.fullReport.sliders === 1 && r.before.fullReport.spinnerEnds === 1
      && r.before.oldButton === false,
      `对齐前全量检测: ${JSON.stringify(r.before.fullReport)}, 侧栏旧按钮已移除`);

    assert(JSON.stringify(r.after.starts) === JSON.stringify(r.before.starts), `菜单命令后起点完全不变: ${r.after.starts.join(',')}`);
    assert(near(r.after.sliderTail, 1560) && near(r.after.sliderLength, 320) && near(r.after.spinnerEnd, 3000),
      `只对齐尾部: 滑条尾 ${r.after.sliderTail} (长度 ${r.after.sliderLength}), 转盘尾 ${r.after.spinnerEnd}`);
    assert(JSON.stringify(r.after.timing) === JSON.stringify([[0, 480, true], [100, -50, false], [1016, -49.583333333333336, false]]),
      `红线/原绿线时间不动, 新绿线写在滑条头: ${JSON.stringify(r.after.timing.map(t => [t[0], t[1]]))}`);
    assert(r.after.fullReport.objects === 3 && r.after.fullReport.sliders === 0 && r.after.fullReport.spinnerEnds === 0
      && r.after.fullReport.aligned === false && r.after.oldButton === false,
      `仅尾部对齐后全量检测仍显示起点未对齐: ${JSON.stringify(r.after.fullReport)}`);
    assert(r.after.undoLen === r.before.undoLen + 1, `尾部对齐产生一次撤销步 (${r.before.undoLen}→${r.after.undoLen})`);

    assert(JSON.stringify(r.after2.starts) === JSON.stringify(r.after.starts) && JSON.stringify(r.after2.timing) === JSON.stringify(r.after.timing)
      && near(r.after2.sliderTail, r.after.sliderTail) && near(r.after2.spinnerEnd, r.after.spinnerEnd)
      && r.after2.undoLen === r.after.undoLen,
      '再次执行菜单命令: 不改数据, 不产生新的撤销步');

    assert(JSON.stringify(r.undo.starts) === JSON.stringify(r.before.starts)
      && near(r.undo.sliderTail, r.before.sliderTail) && near(r.undo.spinnerEnd, r.before.spinnerEnd)
      && JSON.stringify(r.undo.timing) === JSON.stringify(r.before.timing) && r.undo.undoLen === r.before.undoLen,
      '一次 Undo 恢复滑条尾/转盘尾/绿线, 起点仍不变');
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1200));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V715_FAILED: ${failures} 处失败` : '\nVERIFIER_V715_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
