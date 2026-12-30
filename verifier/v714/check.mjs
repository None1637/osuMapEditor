// v714: 对齐 1/48 时滑条头绿线随头迁移 — 防止头部微移后读取上一条 SV, 尾部多移一整格 / 旧绿线悬空
// 运行: npm run build 后 node verifier/v714/check.mjs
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 714, `package: osuMapEditorBuild ≥ 714 (实际 ${pkg.osuMapEditorBuild})`);

  const align = read('src/osu/alignAll.ts');
  assert(/function migrateSliderHeadGreenLines\(/.test(align), 'alignAll: 新增滑条头绿线迁移函数');
  assert(/migrateSliderHeadGreenLines\(bm, headMoves\)/.test(align), 'alignAll: 起点吸附后调用迁移');
  assert(/headMoves\.push\(\{ oldTime: o\.time, newTime: start \}\)/.test(align), 'alignAll: 只记录移动过的滑条头');
  assert(/if \(p\.uninherited\) return;/.test(align) && /near\(m\.oldTime, p\.time\)/.test(align), 'alignAll: 迁移仅针对旧头时刻的绿线, 红线不动');
  assert(/for \(const win of winners\.values\(\)\)/.test(align) && /remove\.add\(p\)/.test(align), 'alignAll: 同一新时刻去重, 保留迁移前最后生效的绿线');
  assert(/OBJECT_ALIGN_DIVISOR = 48/.test(align) && /setGreenAt\(bm, group\[0\]!\.time, state\.beatLength\)/.test(align), 'alignAll: v712 语义保留 (起点 1/48 / 尾部按节拍网格写 SV)');
  assert(/sliderGroupState\(bm, group, beatSnap\)/.test(align) && /sliderTailTime\(bm, o\)/.test(align), 'alignAll: 尾部检测与计算保留');
}

console.log('== B: 纯函数');
{
  const out = buildSync({
    entryPoints: [path.join(root, 'verifier/v714/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}

console.log('== C: 真实 Electron — 1/48 对齐时头部绿线迁移/尾部刻度/撤销');
{
  const PORT = 9714;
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
      const slider = (id, time, length) => ({ id, type: 'slider', x: 100, y: 100, time, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length, newCombo: false, comboSkip: 0, hitSound: 0 });
      s.load({ ...base, difficulty: { ...base.difficulty, sliderMultiplier: 1.4 },
        timingPoints: [tp(80, 374.990625234369), tp(107327, -14.4619, false), tp(107515, -16.3991638629284, false), tp(107609, -18.269960283688, false)],
        hitObjects: [slider(714001, 107327, 364), slider(714002, 107515, 107), slider(714003, 107609, 94)] }, s.audioUrl);
      s.pause && s.pause();
      s.beatSnap = 48;
      s.emit();
      await sleep(500);
      const read = () => {
        const b = s.beatmap, tps = b.timingPoints;
        const dur = (o) => {
          let sv = 1, red = null;
          for (const p of tps) { if (p.time > o.time + 1e-6) break; if (p.uninherited) { red = p; sv = 1; } else if (p.beatLength < 0) sv = -100 / p.beatLength; }
          return o.length * (o.slides ?? 1) * red.beatLength / (100 * b.difficulty.sliderMultiplier * sv);
        };
        return {
          reds: tps.filter(p => p.uninherited).map(p => [p.time, p.beatLength]),
          greens: tps.filter(p => !p.uninherited).map(p => [p.time, p.beatLength]),
          heads: b.hitObjects.map(o => o.time),
          tails: b.hitObjects.map(o => o.type === 'slider' ? o.time + dur(o) : o.time),
          snap: s.beatSnap,
          aligned: s.alignmentReport()?.aligned,
          oldButton: !!document.querySelector('[data-align-all]'),
        };
      };
      const before = read();
      await window.__osuMenuCmd({ type: 'timing-align-all' });
      await sleep(700);
      const after = read();
      const second = s.alignAll();
      await sleep(100);
      const after2 = read();
      s.undo();
      s.emit();
      await sleep(500);
      const undo = read();
      return { before, after, after2, second, undo };
    })()`);

    assert(r.before.snap === 48 && r.before.aligned === false && r.before.oldButton === false, `对齐前: beatSnap=48, 侧栏旧按钮已移除 (${JSON.stringify({ snap: r.before.snap, aligned: r.before.aligned, oldButton: r.before.oldButton })})`);
    assert(JSON.stringify(r.before.reds) === JSON.stringify([[80, 374.990625234369]]) && r.before.greens.length === 3,
      `对齐前红线/三条头绿线: ${JSON.stringify(r.before.greens.map(g => g[0]))}`);
    assert(near(r.before.heads[0], 107327) && near(r.before.heads[1], 107515) && near(r.before.heads[2], 107609)
      && near(r.before.tails[0], 107468) && near(r.before.tails[1], 107562) && near(r.before.tails[2], 107655),
      `对齐前头/尾: ${r.before.heads.join(',')} → ${r.before.tails.join(',')}`);

    assert(r.after.snap === 48 && r.after.aligned === true, '通过 Timing 菜单 timing-align-all 对齐后报告 aligned=true');
    assert(near(r.after.heads[0], 107327) && near(r.after.heads[1], 107514) && near(r.after.heads[2], 107608),
      `头部按 1/48 吸附: ${r.after.heads.map(v => +v.toFixed(4)).join(', ')}`);
    assert(near(r.after.tails[0], 107467.94030149243) && near(r.after.tails[1], 107561) && near(r.after.tails[2], 107655.43561410962),
      `尾部保持目标刻度: ${r.after.tails.map(v => +v.toFixed(4)).join(', ')}`);
    assert(!near(r.after.tails[1], 107553.87565310864, 1e-3), '6.10x 滑条尾部没有被上一条 6.91x 带偏一格');
    assert(r.after.greens.length === 3 && near(r.after.greens[0][0], 107327) && near(r.after.greens[1][0], 107514) && near(r.after.greens[2][0], 107608),
      `绿线随移动的头迁移; 未移动的 107327 保留: ${JSON.stringify(r.after.greens.map(g => [+g[0].toFixed(4), g[1]]))}`);
    assert(near(r.after.greens[0][1], -14.455776923073769, 1e-8) && near(r.after.greens[1][1], -16.3991638629284, 1e-8) && near(r.after.greens[2][1], -18.840147517720226, 1e-8),
      '迁移后的绿线按新头更新 SV, 尾部仍落在节拍网格');
    assert(JSON.stringify(r.after.reds) === JSON.stringify([[80, 374.990625234369]]), '红线时间/拍长未移动');
    assert(r.second === false && JSON.stringify(r.after2.heads) === JSON.stringify(r.after.heads)
      && JSON.stringify(r.after2.tails) === JSON.stringify(r.after.tails) && JSON.stringify(r.after2.greens) === JSON.stringify(r.after.greens),
      '再次 alignAll 不改动任何数据 (幂等, 已对齐时无撤销步)');
    assert(JSON.stringify(r.undo.reds) === JSON.stringify(r.before.reds) && JSON.stringify(r.undo.greens) === JSON.stringify(r.before.greens)
      && JSON.stringify(r.undo.heads) === JSON.stringify(r.before.heads) && JSON.stringify(r.undo.tails) === JSON.stringify(r.before.tails)
      && r.undo.aligned === false && r.undo.oldButton === false,
      '一次 Undo 恢复头/尾/绿线, 报告回到未对齐状态');
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1200));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V714_FAILED: ${failures} 处失败` : '\nVERIFIER_V714_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
