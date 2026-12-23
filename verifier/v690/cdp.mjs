// v690 CDP 端到端: 在选中控制点后插入圆弧/正多边形 + 多边形生成弹窗的多边形滑条输出
// 运行: npm run build 后 node verifier/v690/cdp.mjs (需要未被 ELECTRON_RUN_AS_NODE 污染的 Electron 环境)
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 9690;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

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
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 700));
    return r.result?.result?.value;
  };
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.join(root, 'verifier/runs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'verifier/runs', name), Buffer.from(r.result.data, 'base64'));
  };
  await normalizeEnv(evalJs);

  console.log('== A) 选中 B 滑条红锚点 -> 插入正圆弧 (实时预览/调半径/应用/白点手柄/undo)');
  await evalJs(`(() => {
    const store = window.__osuStore;
    const base = store.beatmap;
    const red = base.timingPoints.find(p => p.uninherited);
    const time = Math.round(red.time + red.beatLength * 8);
    const slider = { id: 690001, type: 'slider', x: 100, y: 120, time, newCombo: true, comboSkip: 0, hitSound: 0,
      curveType: 'B', curvePoints: [{ x: 180, y: 120 }, { x: 180, y: 120 }, { x: 260, y: 180 }], slides: 1, length: 300 };
    store.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, store.audioUrl);
    store.pause && store.pause(); store.tool = 'select'; store.seek(time);
    store.select([690001]); store.setSelectedNodes([[690001, 1]]);
    store.openConversion('shapeGen');
  })()`);
  await sleep(350);
  const opened = await evalJs(`(() => {
    const store = window.__osuStore;
    const o = store.beatmap.hitObjects[0];
    const pv = store.conversionPreview;
    return { dialog: !!document.querySelector('[data-dialog="shapeGen"]'),
      origId: o.id, origPts: (o.curvePoints || []).length, origCurveType: o.curveType,
      previewN: pv ? pv.objects.length : 0, previewType: pv?.objects?.[0]?.type, previewCurveType: pv?.objects?.[0]?.curveType,
      previewPts: (pv?.objects?.[0]?.curvePoints || []).length, hide: pv?.hideIds ?? [], previewId: pv?.objects?.[0]?.id,
      origUnchanged: (o.curvePoints || []).length === 3 && o.curveType === 'B',
      btn: !!document.querySelector('[data-conv="apply"]'),
      radius: document.querySelector('[data-conv="shape-radius"]')?.value };
  })()`);
  assert(opened.dialog, 'shapeGen 弹窗打开');
  assert(opened.previewN === 1 && opened.previewType === 'slider' && opened.previewCurveType === 'B', `实时预览为 1 条 B 滑条 (${JSON.stringify({ n: opened.previewN, t: opened.previewType, c: opened.previewCurveType })})`);
  assert(opened.previewId !== opened.origId && opened.hide.includes(690001) && opened.origUnchanged, '预览隐藏原滑条, 不修改原数据');
  assert(opened.previewPts === 11, `11 个 curvePoints (3 原 + 7 环 +1 重复后缀 -头, 实际 ${opened.previewPts})`);
  assert(opened.radius === '60', `默认半径 60 (${opened.radius})`);
  await shot('v690-shape-preview.png');

  const len60 = await evalJs(`window.__osuStore.conversionPreview.objects[0].length`);
  await evalJs(`(() => {
    const el = document.querySelector('[data-dialog="shapeGen"] [data-conv="shape-radius"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '30');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(200);
  const afterRadius = await evalJs(`(() => {
    const o = window.__osuStore.conversionPreview.objects[0];
    return { len: o.length, radiusVal: document.querySelector('[data-dialog="shapeGen"] [data-conv="shape-radius"]')?.value };
  })()`);
  assert(afterRadius.len < len60 - 100, `改半径 60→30 实时缩小预览 (${Math.round(len60)} → ${Math.round(afterRadius.len)})`);

  const applied = await evalJs(`(async () => {
    document.querySelector('[data-dialog="shapeGen"] [data-conv="apply"]').click();
    await new Promise(r => setTimeout(r, 250));
    const store = window.__osuStore;
    const objs = store.beatmap.hitObjects;
    const o = objs[0];
    const nodes = [...store.selectedNodes.entries()].map(([id, s]) => [id, [...s]]);
    return { n: objs.length, id: o.id, type: o.type, curveType: o.curveType, cps: o.curvePoints.length,
      length: Math.round(o.length), dialogClosed: store.conversionDialog === null, previewGone: store.conversionPreview === null,
      selected: [...store.selected], nodes, x: o.x, y: o.y, first: o.curvePoints[0], second: o.curvePoints[1] };
  })()`);
  assert(applied.n === 1 && applied.curveType === 'B' && applied.cps === 11, `应用: 替换为 1 条新 B 滑条, curvePoints=11 (${JSON.stringify(applied)})`);
  assert(applied.dialogClosed && applied.previewGone, '应用后弹窗关闭、预览清空');
  assert(applied.selected.includes(applied.id), '应用后选中新滑条');
  // 手柄 = 插入槽位 2 的组末尾 +4 = 6 (full point index) → 白点被选中, 可直接拖
  assert(applied.nodes.length === 1 && applied.nodes[0][0] === applied.id && applied.nodes[0][1].length === 1 && applied.nodes[0][1][0] === 6,
    `应用后自动选中白点手柄 index=6 (实际 ${JSON.stringify(applied.nodes)})`);
  assert(applied.x === 100 && applied.y === 120, '滑条头/全路径起点不变');
  await shot('v690-shape-applied.png');

  const undone = await evalJs(`(async () => {
    const store = window.__osuStore;
    store.undo(); await new Promise(r => setTimeout(r, 150));
    const o = store.beatmap.hitObjects[0];
    return { id: o.id, cps: o.curvePoints.length, type: o.curveType, selected: [...store.selected] };
  })()`);
  assert(undone.id === 690001 && undone.cps === 3 && undone.type === 'B', `undo 一步还原原滑条 (${JSON.stringify(undone)})`);

  console.log('== B) 正多边形环 (选头点 / 前后锚点保留 / 可设边数)');
  await evalJs(`(() => {
    const store = window.__osuStore;
    store.clearSelection(); store.select([690001]); store.setSelectedNodes([[690001, 0]]);
    store.openConversion('shapeGen');
  })()`);
  await sleep(250);
  await evalJs(`(() => {
    const sel = document.querySelector('[data-dialog="shapeGen"] [data-conv="shape-kind"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'polygon');
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await sleep(200);
  const poly = await evalJs(`(() => {
    const pv = window.__osuStore.conversionPreview.objects[0];
    const cps = pv.curvePoints;
    // 选中头点: 环占用 points[1..12] (6 边形 12 个点), 环尾 points[12] = curvePoints[11] 回到头点; 之后还有原后缀 3 点
    const ringEnd = cps[11];
    let closed = ringEnd && ringEnd.x === pv.x && ringEnd.y === pv.y;
    const tail = cps.slice(12).map(p => [p.x, p.y]);
    return { type: pv.type, curveType: pv.curveType, n: cps.length, closed, tail, len: Math.round(pv.length),
      sidesField: !!document.querySelector('[data-dialog="shapeGen"] [data-conv="shape-sides"]') };
  })()`);
  assert(poly.type === 'slider' && poly.curveType === 'B' && poly.closed && poly.n === 16, `正多边形预览: 6 边形环在 points[12] 闭合回头点, 再接原后缀 (${JSON.stringify(poly)})`);
  assert(JSON.stringify(poly.tail) === JSON.stringify([[100, 120], [180, 120], [180, 120], [260, 180]]), `环尾后接一个重复起点分段 + 原后缀三点原样保留 (${JSON.stringify(poly.tail)})`);
  assert(poly.sidesField, '正多边形显示边数字段');
  // 关闭弹窗, 不应用
  await evalJs(`window.__osuStore.closeConversion()`); await sleep(120);

  console.log('== C) 现有「多边形生成」默认生成多边形滑条 + 可切回单点');
  await evalJs(`(async () => {
    const store = window.__osuStore;
    store.clearSelection(); store.setSelectedNodes([]);
    store.openConversion('polygon');
  })()`);
  await sleep(300);
  const pg = await evalJs(`(() => {
    const store = window.__osuStore;
    const pv = store.conversionPreview;
    return { checkedSlider: document.querySelector('[data-dialog="polygon"] [data-conv="output-slider"]')?.checked,
      checkedCircles: document.querySelector('[data-dialog="polygon"] [data-conv="output-circles"]')?.checked,
      n: pv ? pv.objects.length : 0, type: pv?.objects?.[0]?.type, curveType: pv?.objects?.[0]?.curveType,
      cps: pv?.objects?.[0]?.curvePoints?.length ?? 0, len: pv?.objects?.[0]?.length ?? 0 };
  })()`);
  assert(pg.checkedSlider === true && pg.checkedCircles === false, '默认选中「多边形滑条」输出');
  assert(pg.n === 1 && pg.type === 'slider' && pg.curveType === 'B', `预览 1 条多边形滑条 (${JSON.stringify(pg)})`);
  await shot('v690-polygon-slider-preview.png');

  await evalJs(`(() => {
    const el = document.querySelector('[data-dialog="polygon"] [data-conv="vertices"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '4');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(220);
  const four = await evalJs(`(() => {
    const o = window.__osuStore.conversionPreview.objects[0];
    return { n: window.__osuStore.conversionPreview.objects.length, cps: o.curvePoints.length, len: Math.round(o.length), closed: o.curvePoints[o.curvePoints.length - 1].x === o.x && o.curvePoints[o.curvePoints.length - 1].y === o.y };
  })()`);
  assert(four.n === 1 && four.cps === 7 && four.closed, `4 边形: 8 个控制点(7 curvePoints) 闭合 (${JSON.stringify(four)})`);
  await evalJs(`document.querySelector('[data-dialog="polygon"] [data-conv="apply"]').click()`);
  await sleep(280);
  const pgApplied = await evalJs(`(() => {
    const store = window.__osuStore; const objs = store.beatmap.hitObjects;
    const selectedObj = objs.find(o => store.selected.has(o.id));
    return { sliderCount: objs.filter(o => o.type === 'slider').length, poly: !!objs.find(o => o.type === 'slider' && o.curveType === 'B' && (o.curvePoints || []).length === 7),
      selectedType: selectedObj?.type, selectedCps: selectedObj?.curvePoints?.length, selected: [...store.selected], dialog: store.conversionDialog };
  })()`);
  assert(pgApplied.sliderCount === 2 && pgApplied.poly && pgApplied.selectedType === 'slider' && pgApplied.selectedCps === 7 && pgApplied.selected.length === 1 && pgApplied.dialog === null, `应用多边形滑条成功 (原滑条+新的 4 边形滑条): ${JSON.stringify(pgApplied)}`);
  await evalJs(`window.__osuStore.undo()`); await sleep(200);

  // 切回 circles: 4 个单点仍可用
  await evalJs(`window.__osuStore.openConversion('polygon')`); await sleep(250);
  await evalJs(`(() => {
    const el = document.querySelector('[data-dialog="polygon"] [data-conv="output-circles"]');
    el.click();
  })()`);
  await sleep(200);
  const back = await evalJs(`(() => {
    const objs = window.__osuStore.conversionPreview?.objects ?? [];
    return { n: objs.length, allCircles: objs.every(o => o.type === 'circle') };
  })()`);
  assert(back.n === 4 && back.allCircles, `切回单点: 4 个单点预览保持 (${JSON.stringify(back)})`);
  await evalJs(`window.__osuStore.closeConversion()`);
  await shot('v690-final.png');
} catch (e) {
  failures++;
  console.error('  FAIL: CDP 异常 —', String(e).slice(0, 800));
} finally {
  try { ws?.close(); } catch { /* closed */ }
  await killIsolated(electron, profile);
}
console.log(failures ? `\nVERIFIER_V690_CDP_FAILED: ${failures} 处失败` : '\nVERIFIER_V690_CDP_PASSED');
process.exit(failures ? 1 : 0);
