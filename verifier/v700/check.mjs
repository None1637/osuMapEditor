// v700: ShapeGen 尺寸改为「选中锚点 → 下一个锚点」距离 (圆弧=直径, 多边形/星形=边长; 末点回退手动半径)
//       + 所有源数据生成新数据的预览对话框实时刷新 (ShapeGen / Stream / Split; SymSlider/AnchorStamp 已有签名, Duplicate 已 v696)
// 反馈: soulten 2026-12-23 23:43/23:45 — "我想的是用兩個滑條點中間的距離當邊 然後生成正多邊形與圓弧"
//   + "滑条中插入多边形/圆弧锚点也需要支持修改原始数据后实时预览，事实上是所有这类根据原始数据生成新数据的都要实时预览"
// 澄清: 当前选中锚点 → 下一个锚点 (没有下一个 → 退化现在的手动 radius)；圆弧用该距离当直径。
// 运行: npm run build 后 node verifier/v700/check.mjs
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

const out = path.join(root, 'verifier/v700/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v700/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
await import('file://' + out);
fs.unlinkSync(out);

console.log('== A) 源码: 尺寸来源 + 所有源数据转换的实时刷新');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild === 732, '当前小版本号 = 711 (v711 一键对齐 + 曲库排序方向后递增)');
  const sg = read('src/osu/convert/shapeGen.ts');
  assert(/export function shapeAnchorEdgeLength\(o: HitObject, nodeIndex: number\): number \| null/.test(sg), 'v700: 导出 shapeAnchorEdgeLength');
  assert(/export interface ShapeGenOptions[\s\S]{0,200}useAnchorEdge\?: boolean/.test(sg), 'v700: ShapeGenOptions.useAnchorEdge');
  assert(/opts: ShapeGenOptions = \{\}/.test(sg) && /const edge = opts\.useAnchorEdge \? shapeAnchorEdgeLength\(o, nodeIndex\) : null;/.test(sg), '生成器显式开启才按锚点距离取尺寸 (旧调用兼容)');
  assert(/R = edgeForSize \/ 2; \/\/ 半圆弧半径 = AB\/2 \(AB 为直径\)/.test(sg), '圆弧: AB = 直径 → R = AB/2');
  assert(/export function semicircleArcPoints/.test(sg) && /if \(edge !== null && params\.kind === 'arc'\) \{/.test(sg)
    && /semicircleArcPoints\(start, target, params\.direction\)/.test(sg)
    && /\[\.\.\.points\.slice\(0, insertAfter \+ 1\), \.\.\.arc\.slice\(1\), \.\.\.points\.slice\(endIdx \+ 1\)\]/.test(sg),
    'v701: 有下一锚点的圆弧只替换 A→B 段 (prefix + 半圆弧 + B 后原后缀), 不再 + 整圆环');
  assert(/R = edgeForSize \/ \(2 \* Math\.abs\(Math\.sin\(step \* Math\.PI \/ n\)\)\);/.test(sg), '多边形/星形: 路径边长 = d → 反算外接半径');
  const dlg = read('src/components/convert/ShapeGenDialog.tsx');
  assert(/const sourceSig = slider \? JSON\.stringify\(slider\) : '';/.test(dlg), 'ShapeGenDialog: 源滑条内容签名 (原地改节点也刷新)');
  assert(/\[bm, slider, firstIdx, secondIdx, params, sourceSig, arcMidX, arcMidY\]/.test(dlg),
    'ShapeGenDialog (v723) result useMemo 依赖 sourceSig + 两选中锚点 + 拖动后的圆弧中点 M');
  assert(/generateShapeBetweenAnchors\(slider, firstIdx, secondIdx, params\)/.test(dlg), 'ShapeGenDialog 调用 v719 两点替换');
  assert(/data-conv="shape-edge-distance"/.test(dlg) && /shapeAnchorGroupsForSelection/.test(dlg) && !/testid="shape-radius"/.test(dlg), 'ShapeGenDialog: 两个选中锚点显示距离, 不再有手动半径回退');
  const st = read('src/components/convert/StreamDialog.tsx');
  assert(/selectedSliders\.map\(o => JSON\.stringify\(o\)\)\.join\('\|'\)/.test(st) && /\[bm, store\.conversionDialog, store\.historySeq, sourceSig\]/.test(st), 'StreamDialog: selectedSliders 按源滑条内容签名刷新');
  const sp = read('src/components/convert/SplitDialog.tsx');
  assert(/JSON\.stringify\(selectedSliders\[0\]\)/.test(sp) && /\[bm, store\.conversionDialog, store\.historySeq, sourceSig\]/.test(sp) && /\[bm, slider, params, sourceSig\]/.test(sp), 'SplitDialog: 源滑条内容签名刷新 (slider 与 result 两处 memo 都带 sourceSig)');
  const sym = read('src/components/convert/SymSliderDialog.tsx');
  assert(/const sig = obj[\s\S]{0,500}\[bm, obj, params, sig\]/.test(sym), 'SymSliderDialog 已有 sig 实时刷新 (v236)');
  const stamp = read('src/components/convert/AnchorStampDialog.tsx');
  assert(/\[bm, main, params, sig\]/.test(stamp), 'AnchorStampDialog 已有 main 签名实时刷新 (v486/v688)');
  const dup = read('src/components/convert/DuplicateDialog.tsx');
  assert(/const sourceSig = sourceObjs\.map\(o => JSON\.stringify\(o\)\)\.join\('\|'\);/.test(dup) && /\[bm, store\.conversionDialog, store\.historySeq, sourceSig\]/.test(dup), 'DuplicateDialog v696 sourceSig 实时刷新保留');
}

{
  const PORT = 9700;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
  let ws;
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      try { const ts = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); target = ts.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url)); } catch { /* not ready */ }
      if (!target) await sleep(500);
    }
    if (!target) throw new Error('找不到 Electron 页面目标');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0; const pending = new Map(); const errors = [];
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 500)); };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 700)); return r.result?.result?.value; };
    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(400);

    console.log('== B) ShapeGen: 选中点→下一个锚点距离作直径; 实时改源锚点; 末点回退手动半径');
    await evalJs(`(() => {
      const store = window.__osuStore; const base = store.beatmap; const red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      const slider = { id: 700101, type: 'slider', x: 100, y: 120, time, newCombo: true, comboSkip: 0, hitSound: 0,
        curveType: 'L', curvePoints: [{ x: 160, y: 120 }, { x: 220, y: 120 }], slides: 1, length: 120 };
      store.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(time);
      store.select([700101]); store.setSelectedNodes([[700101, 0], [700101, 1]]); store.openConversion('shapeGen');
    })()`);
    await sleep(330);
    const shape1 = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview, el = document.querySelector('[data-dialog="shapeGen"]');
      return { dialog: !!el, edge: el?.querySelector('[data-conv="shape-edge-distance"]')?.textContent ?? '', radius: el?.querySelector('[data-conv="shape-radius"]')?.value ?? null,
        origLen: s.beatmap.hitObjects[0].length, plen: pv?.objects?.[0]?.length ?? null, hint: el?.innerText.slice(0, 500) ?? '' }; })()`);
    assert(shape1.dialog && /60\.00/.test(shape1.edge), `默认 L 头点 (100,120) → 下一锚点 (160,120) = 60.00px (实际 "${shape1.edge}")`);
    assert(shape1.radius === null, '有下一个锚点时隐藏手动半径输入 (用距离)');
    assert(shape1.plen !== null && near(shape1.plen, shape1.origLen - 60 + Math.PI * 60 / 2, 2), `半圆弧替换 A→B 段(直径60): 原长120 − 直线60 + 半圆弧π×30=94.25 → ≈154.25 (实际 ${shape1.plen?.toFixed(1)})`);
    assert(errors.length === 0, 'ShapeGen 打开无异常');

    // 原地移动「下一个锚点」160→180: d 从60→80; 源锚点形状变化应实时刷新预览
    // 真实拖拽路径 (nodeDragApply): 原地改点 → invalidatePath(id) → commitDragFrame()
    await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0]; o.curvePoints[0].x = 180; window.__invalidatePath(o.id); s.commitDragFrame(); })()`);
    await sleep(260);
    const shape2 = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview, el = document.querySelector('[data-dialog="shapeGen"]');
      return { edge: el?.querySelector('[data-conv="shape-edge-distance"]')?.textContent ?? '', radius: el?.querySelector('[data-conv="shape-radius"]')?.value ?? null, plen: pv?.objects?.[0]?.length ?? null }; })()`);
    assert(/80\.00/.test(shape2.edge) && shape2.radius === null, `实时: 把下一个锚点拖到180 → 距离显示 80.00px (实际 "${shape2.edge}")`);
    assert(shape2.plen !== null && near(shape2.plen, 165.66, 2) && shape2.plen > shape1.plen, `源锚点改动后预览自动重算: 直径60→80, 原长120 − 直线80 + 半圆弧π×40=125.66 → ≈165.66 (${shape1.plen?.toFixed(1)} → ${shape2.plen?.toFixed(1)})`);
    assert(errors.length === 0, '源改动预览重算无异常');

    // v719: 单点不再生效 (无手动半径回退); 改选 0 与 2 两个锚点 → A→B 整段替换
    // v723: 弹窗打开时固定捕获 A/B 并清旧选区; 改选锚点需关闭 (等窗口卸载) 后重新打开
    await evalJs(`window.__osuStore.closeConversion()`);
    await sleep(220);
    await evalJs(`(() => { const s = window.__osuStore; s.setSelectedNodes([[700101, 2]]); s.openConversion('shapeGen'); })()`);
    await sleep(260);
    const shapeSingle = await evalJs(`(() => { const s = window.__osuStore, el = document.querySelector('[data-dialog="shapeGen"]');
      return { warning: !!el?.querySelector('[data-conv="shape-need-two"]'), apply: !!document.querySelector('[data-dialog="shapeGen"] [data-conv="apply"]'), pv: !!s.conversionPreview }; })()`);
    assert(shapeSingle.warning && !shapeSingle.apply && !shapeSingle.pv, '只选 1 个锚点: 提示需要两个锚点, 无预览/无手动半径回退');
    await evalJs(`window.__osuStore.closeConversion()`);
    await sleep(220);
    await evalJs(`(() => { const s = window.__osuStore; s.setSelectedNodes([[700101, 0], [700101, 2]]); s.openConversion('shapeGen'); })()`);
    await sleep(260);
    const shape3 = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview, el = document.querySelector('[data-dialog="shapeGen"]');
      return { edge: el?.querySelector('[data-conv="shape-edge-distance"]')?.textContent ?? null, radius: el?.querySelector('[data-conv="shape-radius"]')?.value ?? null, plen: pv?.objects?.[0]?.length ?? null, origLen: s.beatmap.hitObjects[0].length }; })()`);
    assert(/120\.00/.test(shape3.edge ?? '') && shape3.radius === null, `选 0 与 2 两个锚点: 距离 120.00, 无手动半径输入 (实际 "${shape3.edge}")`);
    assert(shape3.plen !== null && near(shape3.plen, Math.PI * 60, 1.2), `A→(中间点)→B 被替换为直径 120 半圆弧: 总长≈π×60≈188.50 (实际 ${shape3.plen?.toFixed(1)})`);
    assert(errors.length === 0, '两锚点替换无异常');
    await evalJs(`window.__osuStore.closeConversion()`); await sleep(150);

    console.log('== C) StreamDialog: 原地拖动源滑条, 预览连打跟着移动');
    await evalJs(`(() => { const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited); const time = Math.round(red.time + red.beatLength * 8);
      const slider = { id: 700201, type: 'slider', x: 100, y: 200, time, curveType: 'L', curvePoints: [{ x: 300, y: 200 }], slides: 1, length: 200, newCombo: false, comboSkip: 0, hitSound: 0 };
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, s.audioUrl);
      s.pause && s.pause(); s.tool = 'select'; s.seek(time); s.select([700201]); s.setSelectedNodes([]); s.openConversion('stream'); })()`);
    await sleep(330);
    const stream1 = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview; return { n: pv?.objects.length ?? 0, xs: (pv?.objects ?? []).map(o => Math.round(o.x)), ys: (pv?.objects ?? []).map(o => Math.round(o.y)) }; })()`);
    assert(stream1.n > 2 && stream1.xs[0] === 100, `Stream 预览有 ${stream1.n} 个 circle, 首点 x=100`);
    await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0]; o.x += 50; for (const p of o.curvePoints) p.x += 50; window.__invalidatePath(o.id); s.commitDragFrame(); })()`);
    await sleep(260);
    const stream2 = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview; return { n: pv?.objects.length ?? 0, xs: (pv?.objects ?? []).map(o => Math.round(o.x)), ys: (pv?.objects ?? []).map(o => Math.round(o.y)) }; })()`);
    assert(stream2.n === stream1.n && stream2.xs.every((x, i) => x === stream1.xs[i] + 50) && stream2.ys.every((y, i) => y === stream1.ys[i]), `Stream 源滑条整体右移50 → 预览每个 circle x 都 +50 (${stream1.xs.slice(0, 4)} → ${stream2.xs.slice(0, 4)})`);
    assert(errors.length === 0, 'Stream 实时预览无异常');
    await evalJs(`window.__osuStore.closeConversion()`); await sleep(150);

    console.log('== D) SplitDialog: 原地拖控制点, 拆分预览跟着变');
    await evalJs(`(() => { const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited); const time = Math.round(red.time + red.beatLength * 8);
      const slider = { id: 700301, type: 'slider', x: 100, y: 140, time, curveType: 'L', curvePoints: [{ x: 200, y: 140 }, { x: 300, y: 140 }], slides: 1, length: 200, newCombo: false, comboSkip: 0, hitSound: 0 };
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, s.audioUrl);
      s.pause && s.pause(); s.tool = 'select'; s.seek(time); s.select([700301]); s.setSelectedNodes([]); s.openConversion('split'); })()`);
    await sleep(330);
    const split1 = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview; return { n: pv?.objects.length ?? 0, geo: (pv?.objects ?? []).map(o => ({ x: o.x, y: o.y, cps: o.curvePoints, length: o.length })), raw: JSON.stringify((pv?.objects ?? []).map(o => ({ x: o.x, y: o.y, cps: o.curvePoints }))) }; })()`);
    assert(split1.n === 2 && split1.raw.length > 30, `Split 预览 2 段 (${split1.n})`);
    await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0]; o.curvePoints[0].y += 40; window.__invalidatePath(o.id); s.commitDragFrame(); })()`);
    await sleep(260);
    const split2 = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview; return { n: pv?.objects.length ?? 0, raw: JSON.stringify((pv?.objects ?? []).map(o => ({ x: o.x, y: o.y, cps: o.curvePoints }))) }; })()`);
    assert(split2.n === 2 && split2.raw !== split1.raw, 'Split 源滑条控制点 y +40 后预览几何即时变化');
    assert(errors.length === 0, 'Split 实时预览无异常');
    await evalJs(`window.__osuStore.closeConversion()`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 800));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V700_FAILED: ${failures} 处失败` : '\nVERIFIER_V700_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
