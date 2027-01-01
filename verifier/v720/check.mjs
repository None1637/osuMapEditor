// v720: 手动锚点顺序合并全程实时预览
//  - 打开窗口 (仍有多排) 就按当前排顺序压平出 B 滑条预览, 画布隐藏源滑条并显示预览;
//  - 拖动令牌/框选组时, 松手前的预览按当前落点实时插入; 只剩一排后沿用同一预览并允许应用。
// 运行: npm run build 后 node verifier/v720/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 720, `package: 0.1.4 + osuMapEditorBuild ≥ 720 (实际 ${pkg.osuMapEditorBuild})`);
  const mo = read('src/osu/convert/mergeOrder.ts');
  assert(/export function flattenRowTokens\(rows: MergeRow\[\]\): MergeToken\[\]/.test(mo), 'mergeOrder: 导出 flattenRowTokens (多排压平成令牌序列)');
  const md = read('src/components/convert/MergeOrderDialog.tsx');
  assert(/import \{[\s\S]{0,160}flattenRowTokens/.test(md), 'MergeOrderDialog 引入 flattenRowTokens');
  assert(/const previewDraft: Draft = /.test(md) && /moveTokens\(rows, drag\.ids, drop\.key, drop\.index\)/.test(md),
    'v720: 拖动中 previewDraft = 把被拖令牌按落点插入后的排/合成排 (v727 实时落点)');
  assert(/flattenRowTokens\(previewDraft\.rows\)/.test(md) && /buildMergedSlider\(bm, sliders, previewOrder\)/.test(md),
    'v720: previewMerged 对所有排 (不要求 rows.length===1) 按当前压平顺序构建');
  assert(/useConversionPreview\([\s\S]{0,220}previewConfig[\s\S]{0,220}\[previewMerged, soloKey\]/.test(md),
    'v720: useConversionPreview 始终使用全程预览 previewMerged (v728: previewConfig / 单排单独显示)');
  assert(/previewMerged && sliders\.length \? \{ hideIds: sliders\.map\(o => o\.id\), objects: \[previewMerged\] \} : null/.test(md),
    'v720: 预览隐藏源滑条并显示当前合并结果 (多排时也显示)');
  assert(/data-merge-live=\{finalReady \? 'final' : 'tentative'\}/.test(md) && /merge_order_preview_summary/.test(md),
    'v720: 多排时摘要显示 tentative 实时预览文案 (v727: 合成排有内容时为 final)');
  assert(/const merged = useMemo\([\s\S]{0,400}rows\.length === 1[\s\S]{0,140}buildMergedSlider\(bm, sliders, rows\[0\]\.tokens\)/.test(md)
    && /disabled=\{!merged\} \/>/.test(md) && /if \(merged\) store\.applyConversion/.test(md),
    '合并仍只在只剩一排时启用; 多排预览不代表允许应用');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(/'convert\.merge_order_preview_summary'/.test(zh), 'zh-CN: merge_order_preview_summary 实时预览文案');
  assert(/实时预览/.test(zh), 'zh-CN: 提示包含实时预览字样');
}

console.log('== B) 纯函数');
{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v720/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 多排打开即有预览, 拖动中松手前预览随落点更新');
{
  const PORT = 9720;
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
    const press = p => send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
    const release = async p => {
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(260);
    };
    const moveSteps = async (p0, p1, steps = 8) => {
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t, button: 'left', buttons: 1 });
        await sleep(28);
      }
    };
    const tokenRects = () => evalJs(`(() => {
      const out = {};
      for (const el of document.querySelectorAll('[data-merge-token]')) {
        const r = el.getBoundingClientRect();
        out[el.getAttribute('data-merge-token')] = { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2, row: el.closest('[data-merge-row]')?.getAttribute('data-merge-row') };
      }
      return out;
    })()`);
    const state = () => evalJs(`(() => {
      const s = window.__osuStore, el = document.querySelector('[data-dialog="mergeOrder"]'), pv = s.conversionPreview, o = pv?.objects?.[0];
      const sum = el?.querySelector('[data-conv="merge-order-summary"]');
      return {
        dialog: s.conversionDialog, hasEl: !!el,
        rows: [...document.querySelectorAll('[data-merge-row]')].map(r => ({ key: r.getAttribute('data-merge-row'), tokens: [...r.querySelectorAll('[data-merge-token]')].map(t => t.getAttribute('data-merge-token')) })),
        selCount: document.querySelectorAll('[data-merge-token][data-merge-selected="1"]').length,
        applyDisabled: document.querySelector('[data-dialog="mergeOrder"] [data-conv="apply"]')?.disabled ?? null,
        drop: !!el?.querySelector('[data-merge-drop="1"]'),
        pv: pv && o ? { pts: [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])].map(p => p.x + ',' + p.y).join('|'), hide: pv.hideIds, len: o.length } : null,
        summary: sum?.textContent ?? '', live: sum?.getAttribute('data-conv') === 'merge-order-summary' ? sum?.getAttribute('data-merge-live') ?? null : null,
      };
    })()`);

    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(350);

    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const t = Math.round(red.time + red.beatLength * 8), t2 = t + red.beatLength * 2;
      window.__v720 = { time: t, t2 };
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 720101, type: 'slider', x: 100, y: 150, time: t, newCombo: true, comboSkip: 0, hitSound: 4, curveType: 'L', curvePoints: [{ x: 200, y: 150 }, { x: 300, y: 150 }], slides: 1, length: 200 },
        { id: 720102, type: 'slider', x: 100, y: 250, time: t2, newCombo: false, comboSkip: 0, hitSound: 8, curveType: 'L', curvePoints: [{ x: 200, y: 250 }, { x: 300, y: 250 }], slides: 1, length: 200 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(t);
      s.select([720101, 720102]); s.setSelectedNodes([]);
    })()`);
    await sleep(220);
    await evalJs(`window.__osuMenuCmd({ type: 'compose-merge-order' })`);
    await sleep(400);

    let st = await state();
    const initial = '100,150|200,150|200,150|300,150|100,250|200,250|200,250|300,250';
    assert(st.dialog === 'mergeOrder' && st.hasEl && st.rows.length === 2, '打开合并窗口 (2 排)');
    assert(st.pv && st.pv.pts === initial, `v720: 仍有两排时画布已有合并预览 = 当前排顺序压平 A,B,B,C,D,E,E,F (实际 ${st.pv?.pts})`);
    assert(st.pv && st.pv.hide.includes(720101) && st.pv.hide.includes(720102), '全程预览隐藏两条源滑条');
    assert(st.applyDisabled === true && st.live === 'tentative' && /Live preview/.test(st.summary), `多排: 预览标记 tentative、摘要为实时预览、应用仍禁用 (live=${st.live}, summary="${st.summary.slice(0, 80)}")`);

    // 1) 按下 E 并拖到 row0 的 A/B 之间, 松手前检查预览已按落点更新
    let tr = await tokenRects();
    const e = tr['720102:1'];
    await press({ x: e.cx, y: e.cy });
    const start1 = { x: e.cx + 5, y: e.cy + 2 };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start1.x, y: start1.y, button: 'left', buttons: 1 });
    await sleep(160);
    tr = await tokenRects();
    const a0 = tr['720101:0'], b0 = tr['720101:1'];
    const t1 = { x: (a0.cx + b0.cx) / 2, y: a0.cy };
    await moveSteps(start1, t1, 8);
    await sleep(420);
    st = await state();
    assert(st.drop && st.pv?.pts === '100,150|200,250|200,250|200,150|200,150|300,150|100,250|300,250',
      `松手前拖动落点 A/B 预览 = A,E,E,B,B,C,D,F (实际 ${st.pv?.pts})`);
    assert(st.applyDisabled === true && st.rows.length === 2, '拖动中仍为两排, 应用不可用 (仅形状预览更新)');
    await release(t1);
    st = await state();
    assert(st.rows[0].tokens.join(',') === '720101:0,720102:1,720101:1,720101:2' && st.rows[1].tokens.join(',') === '720102:0,720102:2',
      '松手后 E 插入 A/B 之间: row0 A,E,B,C; row1 D,F');
    assert(st.pv?.pts === '100,150|200,250|200,250|200,150|200,150|300,150|100,250|300,250', '松手后预览保持 A,E,E,B,B,C,D,F');

    // 2) 再把 E 拖到 B/C 之间, 松手前预览应变为 A,B,B,E,E,C,D,F
    tr = await tokenRects();
    const e2 = tr['720102:1'];
    await press({ x: e2.cx, y: e2.cy });
    // 按下后令牌会被抽离并重排 (E 从 row0 移除后 B/C 左移一格), 按重排后的 B/C 位置取落点
    const start2 = { x: e2.cx + 5, y: e2.cy + 2 };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start2.x, y: start2.y, button: 'left', buttons: 1 });
    await sleep(160);
    tr = await tokenRects();
    const b2 = tr['720101:1'], c2 = tr['720101:2'];
    const t2 = { x: (b2.cx + c2.cx) / 2, y: b2.cy };
    await moveSteps(start2, t2, 8);
    await sleep(420);
    st = await state();
    assert(st.pv?.pts === '100,150|200,150|200,150|200,250|200,250|300,150|100,250|300,250',
      `松手前落点 B/C 预览 = A,B,B,E,E,C,D,F (实际 ${st.pv?.pts})`);
    await release(t2);
    st = await state();
    assert(st.rows[0].tokens.join(',') === '720101:0,720101:1,720102:1,720101:2' && st.pv?.pts === '100,150|200,150|200,150|200,250|200,250|300,150|100,250|300,250',
      '松手后 E 位于 B/C 之间, 预览保持 A,B,B,E,E,C,D,F');

    // 3) 框选 row1 的 D,F (仅选择不改变预览), 再整组拖到 row0 的 A/B 之间; 松手前预览按组插入
    tr = await tokenRects();
    const d = tr['720102:0'], f = tr['720102:2'];
    const boxStart = { x: Math.min(d.x, f.x) - 12, y: Math.min(d.y, f.y) - 10 };
    const boxEnd = { x: Math.max(d.x + d.w, f.x + f.w) + 12, y: Math.max(d.y + d.h, f.y + f.h) + 10 };
    await press(boxStart); await moveSteps(boxStart, boxEnd, 4); await release(boxEnd);
    st = await state();
    assert(st.selCount === 2 && st.pv?.pts === '100,150|200,150|200,150|200,250|200,250|300,150|100,250|300,250',
      `框选 D,F 两个令牌不改变合并预览 (selected=${st.selCount})`);
    tr = await tokenRects();
    const d2 = tr['720102:0'];
    await press({ x: d2.cx, y: d2.cy });
    const start3 = { x: d2.cx + 5, y: d2.cy + 2 };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start3.x, y: start3.y, button: 'left', buttons: 1 });
    await sleep(160);
    tr = await tokenRects();
    const a3 = tr['720101:0'], b3 = tr['720101:1'];
    const tg = { x: (a3.cx + b3.cx) / 2, y: a3.cy };
    await moveSteps(start3, tg, 8);
    await sleep(420);
    st = await state();
    assert(st.pv?.pts === '100,150|100,250|300,250|200,150|200,150|200,250|200,250|300,150',
      `松手前整组落点 A/B 预览 = A,D,F,B,B,E,E,C (实际 ${st.pv?.pts})`);
    await release(tg);
    st = await state();
    assert(st.rows.length === 1 && st.rows[0].tokens.join(',') === '720101:0,720102:0,720102:2,720101:1,720102:1,720101:2',
      '松手后只剩一排: A,D,F,B,E,C');
    assert(st.pv?.pts === '100,150|100,250|300,250|200,150|200,150|200,250|200,250|300,150' && st.applyDisabled === false && st.live === 'final',
      '只剩一排: 预览为最终合并对象, 应用按钮启用, 摘要切到 final');

    // 4) 应用 (仍在同一预览对象上)
    await evalJs(`document.querySelector('[data-dialog="mergeOrder"] [data-conv="apply"]')?.click()`);
    await sleep(350);
    const final = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0]; return { n: s.beatmap.hitObjects.length, dialog: s.conversionDialog, type: o?.type, curveType: o?.curveType,
      pts: o ? [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])].map(p => p.x + ',' + p.y).join('|') : null, time: o?.time, t1: window.__v720.time, t2: window.__v720.t2, sound: o?.hitSound, combo: o?.newCombo, sel: [...s.selected] }; })()`);
    assert(final.n === 1 && final.dialog === null && final.type === 'slider' && final.curveType === 'B', '应用后两个源滑条替换为 1 个 B 滑条并关闭窗口');
    assert(final.pts === '100,150|100,250|300,250|200,150|200,150|200,250|200,250|300,150', `实际合并控制点 = 全程预览的最终顺序 (实际 ${final.pts})`);
    assert(final.time === final.t1 && final.time < final.t2 && final.sound === 4 && final.combo === true, 'time/hitSound/newCombo 仍取最早源滑条');
    assert(final.sel.includes(await evalJs(`window.__osuStore.beatmap.hitObjects[0].id`)), '应用后选中新滑条');
    assert(errors.length === 0, `隔离 Electron 无渲染异常 (${errors.slice(0, 2).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V720_FAILED: ${failures} 处失败` : '\nVERIFIER_V720_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
