// v704: ① 正多边形必须选中同一滑条两个锚点, 两点距离作为边长, A 为插入点
//      ② 关闭旋转/缩放窗口后自定义原点指示器隐藏/不可拖
//      ③ 拖选文字/链接进入曲库不再触发“松开以导入 Songs 文件夹”
// 运行: npm run build 后 node verifier/v704/check.mjs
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
const near2 = (a, b, eps = 0.01) => typeof a === 'number' && Math.abs(a - b) <= eps;

{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v704/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.osuMapEditorBuild >= 704, `package osuMapEditorBuild ≥ 704 (实际 ${pkg.osuMapEditorBuild})`);
  const sg = read('src/osu/convert/shapeGen.ts');
  assert(/export function shapeAnchorPairLength/.test(sg) && /useAnchorPair\?: \[number, number\]/.test(sg), 'shapeGen: 两锚点距离 API + useAnchorPair 选项');
  const dlg = read('src/components/convert/ShapeGenDialog.tsx');
  assert(/shapeAnchorGroupsForSelection\(slider, selectedIndices\)/.test(dlg) && /anchorGroups\.length === 2/.test(dlg),
    'ShapeGenDialog: v719 圆弧与正多边形都要求恰好两个选中锚点组');
  assert(/shape_need_two_nodes/.test(dlg) && /store\.clearNodeSelection\(\)/.test(dlg),
    'ShapeGenDialog: 单锚点提示 + 应用后清理节点选区');
  const canvas = read('src/components/EditorCanvas.tsx');
  assert(/\(store\.transformDialog === 'rotate' \|\| store\.transformDialog === 'scale'\)\s*&& store\.originMode === 'custom' && store\.selected\.size > 0;/.test(canvas)
    && /const originMarkerVisible = \(\) => store\.conversionDialog === 'duplicate'/.test(canvas),
    'EditorCanvas: 自定义原点仅在 rotate/scale 窗口且自定义+有选区时显示 (duplicate 独立保留)');
  const sl = read('src/components/SongLibrary.tsx');
  assert(/const isFileDrag = \(e: React\.DragEvent\) => \[\.\.\.e\.dataTransfer\.types\]\.includes\('Files'\)/.test(sl)
    && /if \(!isFileDrag\(e\)\) return;/.test(sl)
    && /onDragOver=\{e => \{\s*if \(!isFileDrag\(e\)\) return;\s*e\.preventDefault\(\)/.test(sl),
    'SongLibrary: dragover/drop 只接受包含 Files 的拖放');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(zh.includes("'convert.shape_need_two_nodes':"), 'zh-CN: 两锚点提示');
}

{
  const PORT = 9704;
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
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 700));
    };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(350);

    console.log('== A) 正多边形: 选中两个锚点后用两点距离作边长');
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      window.__shape704 = { id: 704101, type: 'slider', x: 100, y: 120, time: Math.round(red.time + red.beatLength * 8),
        newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'L',
        curvePoints: [{ x: 160, y: 120 }, { x: 100, y: 220 }], slides: 1, length: 200 };
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [window.__shape704] }, s.audioUrl);
      s.pause(); s.tool = 'select';
      s.select([704101]); s.setSelectedNodes([[704101, 0], [704101, 2]]);
      s.openConversion('shapeGen');
    })()`);
    await sleep(250);
    await evalJs(`(() => { const el = document.querySelector('[data-conv="shape-kind"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, 'polygon'); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(300);
    let sh = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview, el = document.querySelector('[data-dialog="shapeGen"]');
      return { edge: el?.querySelector('[data-conv="shape-edge-distance"]')?.textContent ?? '', apply: !!document.querySelector('[data-conv="apply"]:not([disabled])'), len: pv?.objects?.[0]?.length ?? null }; })()`);
    assert(/100\.00/.test(sh.edge) && sh.apply && near2(sh.len, 500, 1), `两锚点 0→2 距离 100.00 显示并出现多边形预览: 以 AB 为一边的六边形其余 5 边 = 500 (len=${sh.len})`);
    const lenTwo = sh.len;
    // v723: 弹窗打开时固定捕获 A/B; 改选锚点需关闭 (等窗口卸载) 后重新打开
    await evalJs(`window.__osuStore.closeConversion()`);
    await sleep(220);
    await evalJs(`(() => { const s = window.__osuStore; s.setSelectedNodes([[704101, 0]]); s.openConversion('shapeGen'); })()`);
    await sleep(280);
    sh = await evalJs(`(() => { const el = document.querySelector('[data-dialog="shapeGen"]');
      return { text: el?.innerText ?? '', hasApply: !!document.querySelector('[data-conv="apply"]'), pv: !!window.__osuStore.conversionPreview }; })()`);
    assert(/two anchors/i.test(sh.text) && sh.hasApply === false, '只选一个锚点时提示需要两个锚点且不显示应用按钮');
    await evalJs(`window.__osuStore.closeConversion()`);
    await sleep(220);
    await evalJs(`(() => { const s = window.__osuStore; s.setSelectedNodes([[704101, 0], [704101, 2]]); s.openConversion('shapeGen'); })()`);
    await sleep(250);
    sh = await evalJs(`(() => ({ len: window.__osuStore.conversionPreview?.objects?.[0]?.length ?? null }))()`);
    assert(sh.len === lenTwo, '重新选中两个锚点后预览恢复');
    await evalJs(`document.querySelector('[data-conv="apply"]')?.click()`);
    await sleep(350);
    const applied = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0];
      return { objects: s.beatmap.hitObjects.length, points: o?.curvePoints?.length ?? 0, nodes: s.nodeSelectionCount, dialog: s.conversionDialog }; })()`);
    assert(applied.objects === 1 && applied.points > 2 && applied.nodes === 0 && applied.dialog === null,
      `应用后生成多边形控制点且清空旧锚点选区 (${JSON.stringify(applied)})`);

    console.log('== B) 关闭旋转窗口后自定义原点指示器隐藏');
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [{ id: 704102, type: 'circle', x: 100, y: 120, time: Math.round(red.time + red.beatLength * 8), newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'L', curvePoints: [], slides: 1, length: 0 }] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(Math.round(red.time + red.beatLength * 8));
      s.select([704102]); s.openTransformDialog('rotate'); s.setOriginMode('custom'); s.setCustomOrigin({ x: 420, y: 90 });
      window.__cv = () => [...document.querySelectorAll('canvas')].find(c => c.className.includes('cursor-crosshair'));
      window.__orange = (ox, oy, r) => { const c = window.__cv(); const g = c.getContext('2d'); const p = window.__osuToCanvas(ox, oy); const n = r; const d = g.getImageData(Math.round(p.x) - n, Math.round(p.y) - n, n * 2 + 1, n * 2 + 1).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 50 && d[i] > 150 && d[i + 1] > 80 && d[i + 1] < 220 && d[i + 2] < 80) k++; return k; };
    })()`);
    await sleep(450);
    const on = await evalJs(`window.__orange(420, 90, 12)`);
    assert(on > 5, `旋转窗口打开 + 自定义原点: 画布出现橙黄色指示器 (${on} 像素)`);
    await evalJs(`window.__osuStore.closeTransformDialog()`);
    await sleep(450);
    const off = await evalJs(`window.__orange(420, 90, 12)`);
    assert(off === 0, `关闭旋转窗口后指示器隐藏 (${off} 像素)`);
    await evalJs(`window.__osuStore.setOriginMode('selection')`);

    console.log('== C) 文字拖放不触发 Songs 导入遮罩');
    await evalJs(`document.querySelector('[data-ui-id="sidebar.left.library"]')?.click()`);
    await sleep(500);
    const textDrag = await evalJs(`(async () => {
      const panel = document.querySelector('[data-ui-id="library.panel"]'); if (!panel) return { err: 'no panel' };
      const dt = new DataTransfer(); dt.setData('text/plain', 'world fragm');
      const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt });
      panel.dispatchEvent(ev); await new Promise(r => setTimeout(r, 120));
      return { prevented: ev.defaultPrevented, overlay: document.body.innerText.includes('Release to import') };
    })()`);
    assert(!textDrag.err && textDrag.prevented === false && textDrag.overlay === false,
      `拖文字: 未阻止原生处理且没有导入遮罩 (${JSON.stringify(textDrag)})`);
    const fileDrag = await evalJs(`(async () => {
      const panel = document.querySelector('[data-ui-id="library.panel"]');
      const dt = new DataTransfer(); dt.items.add(new File(['x'], 'x.png', { type: 'image/png' }));
      const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt });
      panel.dispatchEvent(ev); await new Promise(r => setTimeout(r, 180));
      return { prevented: ev.defaultPrevented, overlay: document.body.innerText.includes('Release to import') };
    })()`);
    assert(fileDrag.prevented === true && fileDrag.overlay === true, `真实文件拖放仍显示导入遮罩 (${JSON.stringify(fileDrag)})`);
    await evalJs(`document.querySelector('[data-ui-id="library.panel"]')?.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }))`);
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 900));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V704_FAILED: ${failures} 处失败` : '\nVERIFIER_V704_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
