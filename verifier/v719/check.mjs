// v719:
//  1) 圆弧/正多边形插入统一为「选中两个锚点」; 红锚点重复对算一个锚点; 替换 A→B 整段;
//     正多边形以 AB 为一边, 路径走其余 n-1 边回到 B; 圆弧结果三个红锚点 A/M/B 都可用真实鼠标拖动。
//  2) 自定义锚点顺序合并窗口: 多排令牌/来源颜色/间距与点大小/跨排插入/框选多选/只剩一排后按顺序合并。
// 运行: npm run build 后 node verifier/v719/check.mjs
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 719, `package: 0.1.4 + osuMapEditorBuild ≥ 719 (实际 ${pkg.osuMapEditorBuild})`);
  const sg = read('src/osu/convert/shapeGen.ts');
  assert(/export function shapeAnchorGroupsForSelection\(o: HitObject, selectedIndices: Iterable<number>\)/.test(sg),
    'shapeGen: 导出 shapeAnchorGroupsForSelection (选中下标归一成锚点组)');
  assert(/export function generateShapeBetweenAnchors\(o: HitObject, firstIndex: number, secondIndex: number, params: ShapeGenParams, opts: ShapeGenTwoAnchorOptions = \{\}\): ShapeGenResult/.test(sg),
    'shapeGen (v723): 导出 generateShapeBetweenAnchors (两个锚点替换 A→B 段; 可选 opts.arcMid, 旧 4 参兼容)');
  assert(/export function regularPolygonSpanPoints\(a: Vec2, b: Vec2, p: Pick<ShapeGenParams, 'sides' \| 'direction' \| 'star' \| 'starStep'>\)/.test(sg),
    'shapeGen: 导出 regularPolygonSpanPoints (AB 为一边, 其余 n-1 边)');
  assert(/params\.kind === 'arc'\s*\?[\s\S]{0,80}semicircleArcPoints\(a, b, params\.direction\)[\s\S]{0,80}:[\s\S]{0,80}regularPolygonSpanPoints\(a, b, params\)/.test(sg),
    'generateShapeBetweenAnchors 同时支持圆弧与正多边形');
  const dlg = read('src/components/convert/ShapeGenDialog.tsx');
  assert(/shapeAnchorGroupsForSelection\(slider, selectedIndices\)/.test(dlg) && /anchorGroups\.length === 2/.test(dlg),
    'ShapeGenDialog: 恰好两个锚点组才就绪 (红锚点重复对算一个)');
  assert(!/selectedIndices\.length === 2/.test(dlg) && !/requiredNodes/.test(dlg), 'ShapeGenDialog: 不再用原始点下标数量判断 (红锚点 4 个下标也能生效)');
  assert(/generateShapeBetweenAnchors\(slider, firstIdx, secondIdx, params\)/.test(dlg), 'ShapeGenDialog: 圆弧与正多边形都走两点替换');
  assert(/data-conv="shape-anchor-count"/.test(dlg) && /data-conv="shape-anchor-order"/.test(dlg), 'ShapeGenDialog: 显示锚点数 2/2 与 A→B 路径顺序');
  assert(!/testid="shape-radius"/.test(dlg) && !/testid="shape-rotate"/.test(dlg), 'ShapeGenDialog: 不再有单点手动半径/旋转分支');
  assert(/store\.clearNodeSelection\(\)/.test(dlg), 'ShapeGenDialog: 应用后清旧节点选区, 新红锚点可直接单独拖动');
  assert(/shape_need_two_nodes/.test(dlg), 'ShapeGenDialog: 圆弧与正多边形共用「先选两个锚点」提示');
  assert(!/handleIndex !== null/.test(dlg), 'ShapeGenDialog: 不再自动只选旧手柄 (替换型无白点手柄)');

  const mo = read('src/osu/convert/mergeOrder.ts');
  for (const fn of ['sliderBPoints', 'tokenizeSlider', 'initialMergeRows', 'moveTokens', 'rowsWithout', 'buildMergedSlider']) {
    assert(new RegExp(`export function ${fn}\\(`).test(mo), `mergeOrder: 导出 ${fn}`);
  }
  const md = read('src/components/convert/MergeOrderDialog.tsx');
  assert(/data-merge-token=/.test(md) && /data-merge-row=/.test(md) && /data-merge-box/.test(md), 'MergeOrderDialog: 令牌/排/框选矩形渲染挂载点');
  assert(/rowsWithout\(rows, drag\.ids\)/.test(md) && /moveTokens\(rows, drag\.ids, finalDrop\.key, finalDrop\.index\)/.test(md),
    'MergeOrderDialog: 拖动中预览移除 + 落点插入 moveTokens (v727: previewDraft / 合成排)');
  assert(/testid="merge-spacing"/.test(md) && /testid="merge-point-size"/.test(md), 'MergeOrderDialog: 点间距 / 点大小可调');
  assert(/backgroundColor: colorOf\(tok\.sourceOrder\)/.test(md), 'MergeOrderDialog: 令牌按来源滑条着色');
  assert(/e\.shiftKey \|\| e\.ctrlKey \|\| e\.metaKey/.test(md) && /kind: 'box'/.test(md), 'MergeOrderDialog: 框选 + Shift/Ctrl 加选');
  assert(/rows\.length === 1/.test(md) && /buildMergedSlider\(bm, sliders, rows\[0\]\.tokens\)/.test(md), 'MergeOrderDialog: 只剩一排才允许按该排顺序合并');
  assert(/useConversionPreview/.test(md) && /hideIds: sliders\.map\(o => o\.id\)/.test(md), 'MergeOrderDialog: 一排时实时预览合并结果');

  const insp = read('src/components/Inspector.tsx');
  assert(/data-conv-open="mergeOrder" onClick=\{\(\) => executeEditorCommand\('merge-order'\)\}/.test(insp) && /id="inspector\.merge-order"/.test(insp),
    'Inspector: 多选滑条时新增自定义锚点顺序合并入口');
  const cmd = read('src/osu/editorCommands.ts');
  assert(/'merge-order'/.test(cmd) && /function selectedMultiSliders/.test(cmd)
    && /case 'merge-order': if \(selectedMultiSliders\(s\)\) s\.openConversion\('mergeOrder'\); return;/.test(cmd),
    'editorCommands: merge-order 命令 (≥2 且全部为滑条)');
  const st = read('src/osu/store.ts');
  assert(/'mergeOrder'/.test(st), 'store.conversionDialog 联合类型含 mergeOrder');
  const app = read('src/App.tsx');
  assert(/import \{ MergeOrderDialog, mergeOrderActionStep, mergeOrderHistoryStep \} from '@\/components\/convert\/MergeOrderDialog'/.test(app)
    && /\{store\.conversionDialog === 'mergeOrder' && <MergeOrderDialog \/>\}/.test(app), 'App 挂载 MergeOrderDialog');
  assert(/selMultiSliders: selCount >= 2/.test(app) && /s\.selMultiSliders/.test(app), 'App: 上报 selMultiSliders 菜单置灰状态');
  const ui = read('src/osu/uiLayout.ts');
  assert(/'mergeOrder'/.test(ui) && /\['merge-order', 'inspector\.merge_order_to_slider'\]/.test(ui), 'uiLayout: dialog.mergeOrder + inspector.merge-order 注册');
  const main = read('electron/main.cjs');
  assert(/"menu\.merge_order"/.test(main) && /e2\("compose-merge-order", mT\("menu\.merge_order"\), null, editState\.selMultiSliders\)/.test(main),
    'main.cjs: Compose 菜单「按自定义锚点顺序合并滑条...」');
  assert(/selMultiSliders: !!s\?\.selMultiSliders/.test(main), 'main.cjs: editState 接收 selMultiSliders');
  const bridge = read('src/osu/electronBridge.ts');
  assert(/\{ type: 'compose-merge-order' \}/.test(bridge) && /selMultiSliders: boolean;/.test(bridge), 'electronBridge: compose-merge-order 与 selMultiSliders 类型');
  const em = read('src/osu/electronMenu.ts');
  assert(/'compose-merge-order': 'merge-order'/.test(em), 'electronMenu: compose-merge-order → merge-order 命令映射');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  for (const k of ['shape_selection', 'shape_anchor_order', 'shape_title', 'shape_arc_hint', 'shape_polygon_hint', 'shape_summary',
    'shape_need_two_nodes', 'shape_err_node', 'merge_order_title', 'merge_order_hint', 'merge_order_row', 'merge_order_spacing',
    'merge_order_point_size', 'merge_order_selected', 'merge_order_rows_left', 'merge_order_only_one_row', 'merge_order_need_one_row',
    'merge_order_apply', 'merge_order_summary', 'merge_order_invalid', 'merge_order_source', 'merge_order_box_hint', 'merge_order_empty']) {
    assert(new RegExp(`'convert\\.${k}'`).test(zh), `zh-CN 文案 convert.${k}`);
  }
  assert(/'inspector\.merge_order_to_slider'/.test(read('src/i18n/dicts/zh-CN/inspector.ts')), 'zh-CN inspector.merge_order_to_slider');
}

console.log('== B) 纯函数');
{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v719/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 圆弧/正多边形 + 红锚点拖拽 + 自定义顺序合并');
{
  const PORT = 9719;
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
    const mouseDrag = async (p0, p1, steps = 6) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p0.x, y: p0.y, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t, button: 'left', buttons: 1 });
        await sleep(24);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p1.x, y: p1.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(180);
    };
    const clickAt = async p => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(160);
    };
    const setSelect = async (selector, value) => {
      await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await sleep(240);
    };
    const setInput = async (selector, value) => {
      await evalJs(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(String(value))}); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await sleep(180);
    };
    const tokenRects = () => evalJs(`(() => {
      const out = {};
      for (const el of document.querySelectorAll('[data-merge-token]')) {
        const r = el.getBoundingClientRect();
        out[el.getAttribute('data-merge-token')] = {
          x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2,
          row: el.closest('[data-merge-row]')?.getAttribute('data-merge-row'),
          bg: getComputedStyle(el).backgroundColor,
        };
      }
      return out;
    })()`);
    const rowsNow = () => evalJs(`(() => [...document.querySelectorAll('[data-merge-row]')].map(row => ({
      key: row.getAttribute('data-merge-row'),
      tokens: [...row.querySelectorAll('[data-merge-token]')].map(el => el.getAttribute('data-merge-token')),
    })))()`);

    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(350);

    // ---------- C1) L 滑条: 必须选两个点 (圆弧/多边形), 两点可跳过中间锚点, 多边形以 AB 为边替换 A→B ----------
    console.log('-- C1) 两点要求 + 替换 A→B (圆弧 → 正多边形)');
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      window.__v719 = { time, red };
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 719301, type: 'slider', x: 100, y: 120, time, newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'L',
          curvePoints: [{ x: 160, y: 120 }, { x: 220, y: 120 }, { x: 280, y: 120 }], slides: 1, length: 180 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(time); s.select([719301]); s.setSelectedNodes([]);
      s.setSelectedNodes([[719301, 1]]); s.openConversion('shapeGen');
    })()`);
    await sleep(320);
    let sh = await evalJs(`(() => { const s = window.__osuStore, el = document.querySelector('[data-dialog="shapeGen"]');
      return { text: el?.innerText ?? '', hasApply: !!document.querySelector('[data-dialog="shapeGen"] [data-conv="apply"]'), pv: !!s.conversionPreview,
        warning: !!document.querySelector('[data-dialog="shapeGen"] [data-conv="shape-need-two"]'), radius: !!document.querySelector('[data-conv="shape-radius"]') }; })()`);
    assert(sh.warning && !sh.hasApply && !sh.pv && !sh.radius, '圆弧也只选 1 个点时提示需要两个锚点, 无预览/无应用/无手动半径');
    // v723: 弹窗打开时固定捕获 A/B 并清旧选区; 改选锚点需关闭 (等窗口卸载) 后重新打开
    await evalJs(`window.__osuStore.closeConversion()`);
    await sleep(220);
    await evalJs(`(() => { const s = window.__osuStore; s.setSelectedNodes([[719301, 0], [719301, 2]]); s.openConversion('shapeGen'); })()`);
    await sleep(300);
    sh = await evalJs(`(() => { const s = window.__osuStore, el = document.querySelector('[data-dialog="shapeGen"]'), pv = s.conversionPreview?.objects?.[0];
      return { count: el?.querySelector('[data-conv="shape-anchor-count"]')?.textContent ?? '', dist: el?.querySelector('[data-conv="shape-edge-distance"]')?.textContent ?? '',
        order: el?.querySelector('[data-conv="shape-anchor-order"]')?.textContent ?? '', pv: pv ? { len: pv.length, pts: [{ x: pv.x, y: pv.y }, ...(pv.curvePoints ?? [])] } : null,
        apply: !!document.querySelector('[data-dialog="shapeGen"] [data-conv="apply"]:not([disabled])') }; })()`);
    assert(sh.count.includes('2 / 2') && /120\.00/.test(sh.dist) && sh.apply, `选中锚点 0 与 2: 2/2, 距离 120.00, 可应用 (实际 "${sh.count}" "${sh.dist}")`);
    assert(sh.order.includes('(100, 120)') && sh.order.includes('(220, 120)'), `A→B 按路径顺序: (100,120) → (220,120) (实际 "${sh.order}")`);
    assert(sh.pv && near(sh.pv.len, Math.PI * 60 + 60, 1.2), `圆弧替换 A→(中间点)→B: π×60 + 后缀 60 ≈ 248.5 (实际 ${sh.pv?.len?.toFixed(2)})`);
    assert(sh.pv && !sh.pv.pts.some(p => near(p.x, 160, 0.1) && near(p.y, 120, 0.1)), 'A、B 之间的中间锚点 (160,120) 已从路径移除');
    assert(sh.pv && sh.pv.pts.some(p => near(p.x, 160, 0.1) && near(p.y, 60, 0.1)), '半圆弧顶点 (160,60) 出现 (方向 +1 鼓向上)');
    await setSelect('[data-conv="shape-kind"]', 'polygon');
    const poly = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview?.objects?.[0];
      return pv ? { len: pv.length, pts: [{ x: pv.x, y: pv.y }, ...(pv.curvePoints ?? [])] } : null; })()`);
    assert(poly && near(poly.len, 5 * 120 + 60, 1.5), `正六边形以 AB=120 为一边: 其余 5 边 600 + 后缀 60 = 660 (实际 ${poly?.len?.toFixed(2)})`);
    assert(poly && !poly.pts.some(p => near(p.x, 160, 0.1) && near(p.y, 120, 0.1)), '正多边形同样替换 A、B 之间的整段 (中间锚点消失)');
    await clickAt(await evalJs(`(() => { const r = document.querySelector('[data-dialog="shapeGen"] [data-conv="apply"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`));
    await sleep(300);
    const applied = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0];
      return { n: s.beatmap.hitObjects.length, id: o?.id, len: o?.length, pts: o ? [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])] : [],
        dialog: s.conversionDialog, nodes: s.nodeSelectionCount, selected: [...s.selected], old: !!s.beatmap.hitObjects.find(x => x.id === 719301) }; })()`);
    assert(applied.n === 1 && applied.id !== 719301 && applied.dialog === null && applied.nodes === 0 && applied.selected.includes(applied.id), '应用后替换源滑条、关闭窗口、清旧节点选区并选中新滑条');
    assert(near(applied.len, 660, 1.5) && !applied.pts.some(p => near(p.x, 160, 0.1) && near(p.y, 120, 0.1)), `实际生成六边形长度 660、中间锚点已移除 (实际 ${applied.len?.toFixed(2)})`);

    // ---------- C2) B 滑条红锚点重复对: 4 个选中下标可生效; 圆弧 A/M/B 三个红锚点都能拖 ----------
    console.log('-- C2) 红锚点选择 + 圆弧三个红锚点真实拖拽');
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, { time } = window.__v719;
      const pts = [
        { x: 60, y: 120 }, { x: 70, y: 120 }, { x: 80, y: 120 }, { x: 100, y: 120 },
        { x: 100, y: 120 }, { x: 130, y: 120 }, { x: 170, y: 160 }, { x: 200, y: 160 },
        { x: 200, y: 160 }, { x: 250, y: 200 }, { x: 280, y: 200 }, { x: 300, y: 160 },
        { x: 300, y: 160 }, { x: 320, y: 120 }, { x: 340, y: 120 }, { x: 350, y: 100 },
      ];
      window.__v719.bPts = pts; window.__v719.time2 = time;
      s.load({ ...base, timingPoints: [window.__v719.red], hitObjects: [
        { id: 719302, type: 'slider', x: pts[0].x, y: pts[0].y, time, newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'B',
          curvePoints: pts.slice(1), slides: 1, length: 700 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(time);
      s.select([719302]);
      // 模拟 Alt 点击两个红锚点: altNodeToggleGroup 会把重复对的两个下标都选入 → 共 4 个下标
      s.setSelectedNodes([[719302, 3], [719302, 4], [719302, 7], [719302, 8]]);
      s.openConversion('shapeGen');
    })()`);
    await sleep(330);
    // 上一次应用会把 shapeGen 参数持久化 (C1 保存的是 polygon) — 显式切回圆弧
    await setSelect('[data-conv="shape-kind"]', 'arc');
    const redReady = await evalJs(`(() => { const s = window.__osuStore, el = document.querySelector('[data-dialog="shapeGen"]');
      const pv = s.conversionPreview?.objects?.[0];
      return { count: el?.querySelector('[data-conv="shape-anchor-count"]')?.textContent ?? '',
        dist: el?.querySelector('[data-conv="shape-edge-distance"]')?.textContent ?? '',
        apply: !!document.querySelector('[data-dialog="shapeGen"] [data-conv="apply"]:not([disabled])'),
        pvLen: pv?.length ?? null, kind: el?.querySelector('[data-conv="shape-kind"]')?.value ?? null }; })()`);
    assert(redReady.count.includes('2 / 2') && /107\.70/.test(redReady.dist) && redReady.apply,
      `红锚点重复对选中 4 个下标仍识别成 2 个锚点: 距离 107.70、可应用 (实际 "${redReady.count}" "${redReady.dist}")`);
    assert(redReady.pvLen !== null && near(redReady.pvLen, 409.23, 0.2), `红锚点两点的圆弧预览已生成, 总长 = 原长 − AB 段 + πR ≈ 409.23 (len=${redReady.pvLen?.toFixed(2)})`);
    await setSelect('[data-conv="shape-kind"]', 'polygon');
    const redPoly = await evalJs(`(() => window.__osuStore.conversionPreview?.objects?.[0]?.length ?? null)()`);
    assert(redPoly !== null && redPoly > 700, `红锚点两点的正多边形预览已生成 (len=${redPoly?.toFixed(2)})`);
    await setSelect('[data-conv="shape-kind"]', 'arc');
    await evalJs(`document.querySelector('[data-dialog="shapeGen"] [data-conv="apply"]')?.click()`);
    await sleep(320);
    let arcObj = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0];
      const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
      const pairs = []; for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) < 1e-6) { pairs.push([i - 1, i, pts[i].x, pts[i].y]); i++; }
      return { id: o.id, len: o.length, n: pts.length, pairs, pts }; })()`);
    assert(arcObj.pairs.length === 4, `圆弧结果红锚点重复对 = A/M/B 三个新增 + 后缀原有 C 一个 (实际 ${arcObj.pairs.length})`);
    assert(arcObj.pairs.some(p => near(p[2], 170, 0.1) && near(p[3], 90, 0.1)), '圆弧结果中间红锚点 M=(170,90) 位于半圆弧上');
    const pairIds = arcObj.pairs;
    assert(pairIds.some(p => near(p[2], 100, 0.1) && near(p[3], 120, 0.1)) && pairIds.some(p => near(p[2], 200, 0.1) && near(p[3], 160, 0.1)),
      '圆弧三个红锚点含 A=(100,120) 与 B=(200,160)');
    for (let k = 0; k < 3; k++) {
      const before = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0]; const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
        const pairs = []; for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) < 1e-6) { pairs.push({ a: i - 1, b: i, x: pts[i].x, y: pts[i].y }); i++; }
        return pairs[${k}]; })()`);
      const p0 = await evalJs(`window.__osuToClient(${before.x}, ${before.y})`);
      const p1 = await evalJs(`window.__osuToClient(${before.x + 14}, ${before.y + 9})`);
      await mouseDrag(p0, p1);
      const after = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0]; const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
        const pairs = []; for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) < 1e-6) { pairs.push({ a: i - 1, b: i, x: pts[i].x, y: pts[i].y }); i++; }
        return pairs[${k}]; })()`);
      assert(after && Math.hypot(after.x - before.x, after.y - before.y) > 5,
        `圆弧结果第 ${k + 1} 个红锚点可拖动: (${before.x.toFixed(1)},${before.y.toFixed(1)}) → (${after?.x?.toFixed(1)},${after?.y?.toFixed(1)})`);
    }
    const afterDrag = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0]; return { id: o.id, sel: [...s.selected], nodes: s.nodeSelectionCount }; })()`);
    assert(afterDrag.id === arcObj.id && afterDrag.sel.includes(arcObj.id), '红锚点拖动后仍是同一条结果滑条 (未被物件拖拽替换)');
    // 重新载入 v719 需求场景来验证一个旧 B 滑条上有红锚点也能拖 (Alt 分组后的真实选中形态)
    await evalJs(`window.__osuStore.clearNodeSelection()`);
    await sleep(80);

    // ---------- C3) 自定义锚点顺序合并窗口 ----------
    console.log('-- C3) 自定义锚点顺序合并: 拖入插入 / 框选 / 只剩一排 / 应用');
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, { time, red } = window.__v719;
      const t2 = time + red.beatLength * 2;
      window.__v719.t2 = t2;
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 719401, type: 'slider', x: 100, y: 150, time, newCombo: true, comboSkip: 0, hitSound: 4, curveType: 'L',
          curvePoints: [{ x: 200, y: 150 }, { x: 300, y: 150 }], slides: 1, length: 200 },
        { id: 719402, type: 'slider', x: 100, y: 250, time: t2, newCombo: false, comboSkip: 0, hitSound: 8, curveType: 'L',
          curvePoints: [{ x: 200, y: 250 }, { x: 300, y: 250 }], slides: 1, length: 200 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(time);
      s.select([719401]); s.setSelectedNodes([]);
    })()`);
    await sleep(160);
    // 单个滑条时菜单命令不应打开窗口
    await evalJs(`window.__osuMenuCmd({ type: 'compose-merge-order' })`);
    await sleep(180);
    assert(await evalJs(`window.__osuStore.conversionDialog === null && !document.querySelector('[data-dialog="mergeOrder"]')`), '只选 1 个滑条时自定义顺序合并命令不打开窗口');
    await evalJs(`window.__osuStore.select([719401, 719402])`);
    await sleep(200);
    const inspBtn = await evalJs(`!!document.querySelector('[data-conv-open="mergeOrder"]')`);
    assert(inspBtn, '多选两个滑条时 Inspector 出现自定义锚点顺序合并按钮');
    await evalJs(`window.__osuMenuCmd({ type: 'compose-merge-order' })`);
    await sleep(350);
    let m = await evalJs(`(() => { const s = window.__osuStore, el = document.querySelector('[data-dialog="mergeOrder"]');
      return { dialog: s.conversionDialog, hasEl: !!el, rows: [...document.querySelectorAll('[data-merge-row]')].map(r => r.getAttribute('data-merge-row')),
        tokens: [...document.querySelectorAll('[data-merge-token]')].length, applyDisabled: document.querySelector('[data-dialog="mergeOrder"] [data-conv="apply"]')?.disabled ?? null,
        status: el?.querySelector('[data-conv="merge-order-status"]')?.textContent ?? '', count: el?.querySelector('[data-conv="merge-selected-count"]')?.textContent ?? '' }; })()`);
    assert(m.dialog === 'mergeOrder' && m.hasEl && m.rows.length === 2 && m.tokens === 6, `打开自定义顺序合并窗口: 2 排 6 个令牌 (实际 ${JSON.stringify(m.rows)} / ${m.tokens})`);
    assert(m.applyDisabled === true, '还剩两排时合并按钮禁用');
    let tr = await tokenRects();
    assert(tr['719401:0'] && tr['719402:2'] && tr['719401:0'].bg !== tr['719402:2'].bg, '令牌来自不同滑条时颜色不同');
    const initialRowTokens = await rowsNow();
    assert(initialRowTokens[0].tokens.join(',') === '719401:0,719401:1,719401:2'
      && initialRowTokens[1].tokens.join(',') === '719402:0,719402:1,719402:2', '初始两排各自保持滑条控制点顺序 (1 排 = 1 滑条)');
    // 间距 / 点大小可调
    await setInput('[data-conv="merge-spacing"]', 64);
    await setInput('[data-conv="merge-point-size"]', 28);
    tr = await tokenRects();
    assert(near(tr['719401:1'].x - tr['719401:0'].x, 64, 1) && near(tr['719401:0'].w, 28, 1),
      `点间距 44→64、点大小 20→28 生效 (间距 ${(tr['719401:1'].x - tr['719401:0'].x).toFixed(1)}, 宽 ${tr['719401:0'].w.toFixed(1)})`);
    // 把第 2 排的 E (719402:1) 拖到第 1 排 B 与 C 之间
    tr = await tokenRects();
    const eTok = tr['719402:1'];
    const bTok = tr['719401:1'];
    const cTok = tr['719401:2'];
    await mouseDrag({ x: eTok.cx, y: eTok.cy }, { x: (bTok.cx + cTok.cx) / 2, y: bTok.cy });
    let rows = await rowsNow();
    assert(rows.length === 2 && rows[0].tokens.join(',') === '719401:0,719401:1,719402:1,719401:2',
      `把 E 拖到 B 与 C 之间: 第 1 排 A,B,E,C (实际 ${rows[0]?.tokens.join(',')})`);
    assert(rows[1].tokens.join(',') === '719402:0,719402:2', '原排移走 E 后剩余 D,F');
    // 框选第 2 排剩余 D,F
    tr = await tokenRects();
    const dTok = tr['719402:0'], fTok = tr['719402:2'];
    const content = await evalJs(`(() => { const r = document.querySelector('[data-merge-content]').getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
    const boxStart = { x: Math.min(dTok.x, fTok.x) - 12, y: Math.min(dTok.y, fTok.y) - 10 };
    const boxEnd = { x: Math.max(dTok.x + dTok.w, fTok.x + fTok.w) + 12, y: Math.max(dTok.y + dTok.h, fTok.y + fTok.h) + 10 };
    await mouseDrag(boxStart, boxEnd, 4);
    const selAfterBox = await evalJs(`(() => ({ n: document.querySelectorAll('[data-merge-token][data-merge-selected="1"]').length, text: document.querySelector('[data-conv="merge-selected-count"]')?.textContent ?? '' }))()`);
    assert(selAfterBox.n === 2 && /2 points selected/.test(selAfterBox.text), `空白处框选同时选中 D、F 两个点 (${JSON.stringify(selAfterBox)})`);
    // 拖动已选组到第 1 排末尾 → 只剩一排
    tr = await tokenRects();
    const dropTarget = { x: Math.max(...Object.values(tr).filter(t => t.row === 's0').map(t => t.x + t.w)) + 90, y: tr['719401:2'].cy };
    await mouseDrag({ x: tr['719402:0'].cx, y: tr['719402:0'].cy }, dropTarget, 8);
    rows = await rowsNow();
    assert(rows.length === 1 && rows[0].tokens.join(',') === '719401:0,719401:1,719402:1,719401:2,719402:0,719402:2',
      `框选组拖到末尾后只剩一排: A,B,E,C,D,F (实际 ${rows[0]?.tokens.join(',')})`);
    m = await evalJs(`(() => { const s = window.__osuStore, el = document.querySelector('[data-dialog="mergeOrder"]'), pv = s.conversionPreview?.objects?.[0];
      return { applyDisabled: document.querySelector('[data-dialog="mergeOrder"] [data-conv="apply"]')?.disabled ?? null,
        pv: pv ? { len: pv.length, pts: [{ x: pv.x, y: pv.y }, ...(pv.curvePoints ?? [])] } : null, hide: s.conversionPreview?.hideIds ?? [],
        status: el?.querySelector('[data-conv="merge-order-status"]')?.textContent ?? '', summary: el?.querySelector('[data-conv="merge-order-summary"]')?.textContent ?? '' }; })()`);
    assert(m.applyDisabled === false && /One row remains/.test(m.status), '只剩一排: 合并按钮启用并提示成功');
    assert(m.pv && m.pv.pts.length === 8 && m.pv.pts.map(p => `${p.x},${p.y}`).join('|') === '100,150|200,150|200,150|200,250|200,250|300,150|100,250|300,250',
      `合并预览按最终顺序展开重复点 (实际 ${m.pv?.pts.map(p => `${p.x},${p.y}`).join('|')})`);
    assert(m.hide.includes(719401) && m.hide.includes(719402), '预览隐藏两条源滑条');
    await clickAt(await evalJs(`(() => { const r = document.querySelector('[data-dialog="mergeOrder"] [data-conv="apply"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`));
    await sleep(350);
    const merged = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0];
      return { n: s.beatmap.hitObjects.length, dialog: s.conversionDialog, o: o ? { id: o.id, type: o.type, time: o.time, curveType: o.curveType, pts: [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])], length: o.length, hitSound: o.hitSound, newCombo: o.newCombo } : null,
        selected: [...s.selected], t1: window.__v719.time, t2: window.__v719.t2 }; })()`);
    assert(merged.n === 1 && merged.dialog === null && merged.o.type === 'slider' && merged.o.curveType === 'B', '应用后两个源滑条替换为 1 个 B 滑条并关闭窗口');
    assert(merged.o.pts.map(p => `${p.x},${p.y}`).join('|') === '100,150|200,150|200,150|200,250|200,250|300,150|100,250|300,250',
      '实际合并控制点顺序 = A,B,B,E,E,C,D,F (红锚点重复对展开)');
    assert(merged.o.time === merged.t1 && merged.o.time < merged.t2, `合并后 time 取最早的源滑条 (实际 ${merged.o.time}, t1=${merged.t1}, t2=${merged.t2})`);
    assert(merged.o.hitSound === 4 && merged.o.newCombo === true, '头部采样取最早源滑条 (hitSound=4, newCombo=true)');
    assert(merged.selected.includes(merged.o.id), '应用后选中新滑条');

    assert(errors.length === 0, `隔离 Electron 无渲染异常 (${errors.slice(0, 2).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V719_FAILED: ${failures} 处失败` : '\nVERIFIER_V719_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
