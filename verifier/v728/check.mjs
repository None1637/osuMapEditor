// v728: Discord 2027-01-01 新反馈批次
//  - 合并窗口: 合成排复制语义/源排保留序号、逻辑锚点编号、框选实时高亮、边缘自动滚动、Ctrl+C/V/Delete/Ctrl+G、
//    点排标题单独显示、合成排样式统一;
//  - 编辑器底部信息: 单点逻辑编号 + 前后箭头/滚轮切换 + 点击编号输入 + x/y 直接输入 (.osu 坐标格式)、hover 优先;
//  - Timing 批量修改只应用调整过的字段 (effects 按位修改); number 输入框隐藏原生箭头并聚焦扩展;
//  - 曲库搜索框清除按钮、歌曲图标颜色说明 tooltip; 物件时间轴显示预览时间黄线;
//  - Alt+拖滑条尾 SV 扩程: 消除可回 0, 偏移允许负值。
// 运行: npm run build 后 node verifier/v728/check.mjs
import { build } from 'esbuild';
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 728, `package: 0.1.4 + osuMapEditorBuild ≥ 728 (实际 ${pkg.osuMapEditorBuild})`);

  const md = read('src/components/convert/MergeOrderDialog.tsx');
  assert(/cloneTokensForResult/.test(md) && /fromResult: inResult/.test(md) && /rows, resultTokens: insertTokensAt\(remainingResult, copies, finalDrop\.index\)/.test(md),
    'MergeOrderDialog: 拖入合成排复制令牌 (新 id), 源排保留原点与序号');
  assert(/boxHitsFor/.test(md) && /data-merge-box-preview=/.test(md) && /sc\.scrollLeft \+= dx/.test(md),
    'MergeOrderDialog: 框选实时高亮 + 边缘自动滚动');
  assert(/mergeOrderActionStep/.test(md) && /case 'copy': return copySelectedTokens\(\)/.test(md) && /case 'delete': return deleteSelectedResult\(\)/.test(md)
    && /case 'reverse': return reverseSelectedTokens\(\)/.test(md) && /data-merge-paste-drop="1"/.test(md) && /onPointerDown=.*stopPropagation/.test(md),
    'MergeOrderDialog: 窗口内复制/粘贴/删除/反转 + 黄色粘贴条 + 点排标题');
  assert(/data-merge-solo-row/.test(md) && /setSoloKey\(k => k === row\.key \? null : row\.key\)/.test(md) && /soloSlider/.test(md),
    'MergeOrderDialog: 点排标题单独显示来源滑条/合成排 (再点取消)');
  const app = read('src/App.tsx');
  assert(/import \{ MergeOrderDialog, mergeOrderActionStep, mergeOrderHistoryStep \}/.test(app)
    && /mergeOrderActionStep\(idMerge\)/.test(app) && /cmd\.type === 'edit-copy'/.test(app) && /cmd\.type === 'edit-reverse'/.test(app),
    'App: 合并窗口内 Ctrl+C/V/Delete/Ctrl+G 与菜单路由到窗口动作');

  const tl = read('src/components/Timelines.tsx');
  assert(/data-sel-node-prev/.test(tl) && /data-sel-node-next/.test(tl) && /data-sel-node-index/.test(tl) && /onWheel=/.test(tl)
    && /selectAnchor\(singleNode!\.index/.test(tl), 'SelectionInfoPanel: 单点逻辑编号 + 前后箭头 + 滚轮切换 + 点击编号输入');
  assert(/data-sel-xy/.test(tl) && /data-sel-xy-input/.test(tl) && /store\.setSelectedNodePosition\(x, y\)/.test(tl)
    && /store\.setSelectedObjectPosition\(x, y\)/.test(tl), 'SelectionInfoPanel: x,y 点击输入 (节点/其他物件)');
  assert(/hoverPt && !xyEdit && idxEdit === null/.test(tl) && /import \{ anchorGroupAt, logicalAnchorAt, logicalAnchorGroups \}/.test(tl),
    'SelectionInfoPanel: hover 其他滑条点优先显示 + 逻辑锚点编号');
  assert(/v728: 预览时间点黄线/.test(tl) && /g\.fillRect\(px - 1, 0, 2, r\.height\)/.test(tl),
    'TopTimeline: 物件时间轴显示 [General] PreviewTime 黄线');

  const st = read('src/osu/store.ts');
  assert(/nudgeSelectedNodes\(dx: number, dy: number\)/.test(st) && /setSelectedNodePosition\(x: number, y: number\)/.test(st) && /setSelectedObjectPosition\(x: number, y: number\)/.test(st),
    'store: Ctrl+方向键微调节点 / 节点与物件 x,y 输入 API');
  assert(/updateGreenLinesAt\(times: Iterable<number>, patch: Partial<TimingPoint>, effectBits\?:/.test(st)
    && /updateTimingPointsAt\(times: Iterable<number>, patch: Partial<TimingPoint>, effectBits\?:/.test(st)
    && /effectBits\?\.kiai !== undefined/.test(st), 'store: Timing 批量修改支持只改指定效果位');
  const dlg = read('src/components/TimingBatchDialog.tsx');
  assert(/const \[dirty, setDirty\]/.test(dlg) && /patch\('beatLength'/.test(dlg) && /if \(dirty\.has\('volume'\)\) out\.volume/.test(dlg)
    && /store\.updateTimingPointsAt\(selectedTimes, out, bits\)/.test(dlg), 'TimingBatchDialog: 只应用用户调整过的字段');
  const css = read('src/index.css');
  assert(/input\[type="number"\]::-webkit-inner-spin-button/.test(css) && /appearance: textfield/.test(css) && /input\[type="number"\]:focus[\s\S]{0,40}min-width: 8ch/.test(css),
    'index.css: number 输入框隐藏原生箭头, 聚焦后扩展宽度');
  const lib = read('src/components/SongLibrary.tsx');
  assert(/data-library-search-clear/.test(lib) && /setFilter\(''\)/.test(lib) && /library\.tile_color_tip/.test(lib),
    'SongLibrary: 搜索框有文字时显示清除 X + 图标颜色说明 tooltip');
  const ast = read('src/components/convert/AnchorStampDialog.tsx');
  assert(/Erase[\s\S]{0,220}minNum=\{0\}/.test(ast) && /offset-num[\s\S]{0,120}minNum=\{-99\}/.test(ast),
    'AnchorStampDialog: 消除可调到 0, 偏移允许负值');
  const zhConvert = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(zhConvert.includes("'convert.merge_solo_tip'") && zhConvert.includes('拖入是复制'), 'zh-CN: 合并窗口复制语义与单独显示提示');
  const zhTimeline = read('src/i18n/dicts/zh-CN/timeline.ts');
  assert(zhTimeline.includes("'timeline.edit_xy_tip'") && zhTimeline.includes("'timeline.edit_node_index_tip'"), 'zh-CN: 节点信息编辑提示');
  const zhTiming = read('src/i18n/dicts/zh-CN/timing.ts');
  assert(zhTiming.includes("'timing.batch_only_changed'"), 'zh-CN: Timing 批量只改调整字段提示');
  const zhLibrary = read('src/i18n/dicts/zh-CN/library.ts');
  assert(zhLibrary.includes("'library.clear_search'") && zhLibrary.includes("'library.tile_color_tip'"), 'zh-CN: 搜索框清除与图标颜色说明');
}

console.log('== B) 纯函数');
{
  const res = await build({
    entryPoints: [path.join(root, 'verifier/v728/tests.ts')], bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 合并窗口新交互 / 底部节点信息 / Timing 批量字段');
{
  const PORT = 9728;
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
    const mouseDrag = async (p0, p1, steps = 8, hold = false) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p0.x, y: p0.y, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t, button: 'left', buttons: 1 });
        await sleep(26);
      }
      if (!hold) {
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p1.x, y: p1.y, button: 'left', buttons: 0, clickCount: 1 });
        await sleep(240);
      }
    };
    const releaseAt = async p => { await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(240); };
    const clickAt = async (btn, p) => {
      const buttons = btn === 'right' ? 2 : btn === 'middle' ? 4 : 1;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: btn, buttons, clickCount: 1 });
      await sleep(40);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: btn, buttons: 0, clickCount: 1 });
      await sleep(220);
    };
    const pressCtrl = async key => {
      const code = 'Key' + key.toUpperCase();
      const vk = key.toUpperCase().charCodeAt(0);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 2 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 0 });
      await sleep(260);
    };
    const pressDelete = async () => {
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46, nativeVirtualKeyCode: 46, modifiers: 0 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46, nativeVirtualKeyCode: 46, modifiers: 0 });
      await sleep(260);
    };
    const pressCtrlArrow = async key => {
      const map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const vk = { ArrowLeft: 37, ArrowRight: 39, ArrowUp: 38, ArrowDown: 40 }[key];
      const code = key;
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 2 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 0 });
      await sleep(240);
      return map[key];
    };
    const setInput = async (selector, value) => evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set;
      setter.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);

    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(350);

    // ---- C1) 合并窗口: 复制/框选预览/粘贴/反转/删除/单独显示 ----
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const t = Math.round(red.time + red.beatLength * 8), t2 = t + red.beatLength * 2;
      window.__v728 = { t, t2 };
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 728101, type: 'slider', x: 100, y: 150, time: t, newCombo: true, comboSkip: 0, hitSound: 4, curveType: 'L', curvePoints: [{ x: 200, y: 150 }, { x: 300, y: 150 }], slides: 1, length: 200 },
        { id: 728102, type: 'slider', x: 100, y: 250, time: t2, newCombo: false, comboSkip: 0, hitSound: 8, curveType: 'L', curvePoints: [{ x: 200, y: 250 }, { x: 300, y: 250 }], slides: 1, length: 200 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(t);
      s.select([728101, 728102]); s.setSelectedNodes([]);
    })()`);
    await sleep(240);
    await evalJs(`window.__osuStore.openConversion('mergeOrder')`);
    await sleep(420);
    const tokenRects = () => evalJs(`(() => {
      const out = {};
      for (const el of document.querySelectorAll('[data-merge-token]')) {
        const r = el.getBoundingClientRect();
        out[el.getAttribute('data-merge-token')] = { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2, inResult: el.getAttribute('data-merge-in-result') === '1' };
      }
      return out;
    })()`);
    const mergeState = () => evalJs(`(() => {
      const s = window.__osuStore, el = document.querySelector('[data-dialog="mergeOrder"]');
      return {
        rows: [...document.querySelectorAll('[data-merge-row]')].map(r => [...r.querySelectorAll('[data-merge-token]')].map(t => t.getAttribute('data-merge-token'))),
        result: [...document.querySelectorAll('[data-merge-result-row] [data-merge-token]')].map(t => ({ id: t.getAttribute('data-merge-token'), anchor: t.getAttribute('data-merge-anchor'), num: t.querySelector('[data-merge-number]')?.textContent ?? '' })),
        tokenCount: document.querySelectorAll('[data-merge-token]').length,
        selected: document.querySelectorAll('[data-merge-token][data-merge-selected="1"]').length,
        preview: s.conversionPreview,
      };
    })()`);
    let m = await mergeState();
    assert(m.rows.length === 2 && m.tokenCount === 6 && m.result.length === 0, '合并窗口初始: 2 源排 6 令牌');
    let tr = await tokenRects();
    let resultRect = await evalJs(`(() => { const r = document.querySelector('[data-merge-result-row]').getBoundingClientRect(); return { left: r.left, top: r.top, cy: r.top + r.height / 2 }; })()`);
    await mouseDrag({ x: tr['728102:1'].cx, y: tr['728102:1'].cy }, { x: resultRect.left + 120 + 18 + 22, y: resultRect.cy });
    m = await mergeState();
    const cloneId = m.result[0]?.id ?? '';
    assert(m.result.length === 1 && cloneId.startsWith('r') && m.rows[1].join(',') === '728102:0,728102:1,728102:2',
      `拖入合成排为复制: 新 id ${cloneId}, 源排仍保留 3 个点 (${m.rows[1]?.join(',')})`);

    // 框选预览 (松手前)
    tr = await tokenRects();
    const aTok = tr['728101:0'], bTok = tr['728101:1'];
    const box0 = { x: aTok.x - 8, y: aTok.y - 6 }, box1 = { x: bTok.x + bTok.w + 8, y: bTok.y + bTok.h + 6 };
    await mouseDrag(box0, box1, 5, true);
    await sleep(140);
    const previewCount = await evalJs(`document.querySelectorAll('[data-merge-token][data-merge-box-preview="1"]').length`);
    assert(previewCount === 2, `框选松手前实时高亮 2 个令牌 (实际 ${previewCount})`);
    await releaseAt(box1);
    m = await mergeState();
    assert(m.selected === 2, `框选松手后选中 2 个令牌 (实际 ${m.selected})`);

    // Ctrl+C / 黄色粘贴条 / Ctrl+V
    tr = await tokenRects();
    await clickAt('left', { x: tr['728101:0'].cx, y: tr['728101:0'].cy });
    await pressCtrl('c');
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control' }))`);
    resultRect = await evalJs(`(() => { const r = document.querySelector('[data-merge-result-row]').getBoundingClientRect(); return { left: r.left, top: r.top, cy: r.top + r.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: resultRect.left + 120 + 18 + 44, y: resultRect.cy, button: 'none', buttons: 0 });
    await sleep(200);
    const hasPasteDrop = await evalJs(`!!document.querySelector('[data-merge-paste-drop="1"]')`);
    await evalJs(`window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control' }))`);
    await sleep(120);
    const beforePaste = (await mergeState()).result.length;
    await pressCtrl('v');
    m = await mergeState();
    assert(hasPasteDrop, '按住 Ctrl 且剪贴板有内容时显示黄色粘贴插入条');
    assert(m.result.length === beforePaste + 1, `Ctrl+C / Ctrl+V 复制粘贴到合成排 (${beforePaste} -> ${m.result.length})`);

    // 框选合成排全部令牌 → Ctrl+G 反转
    const resultTokens = await evalJs(`(() => [...document.querySelectorAll('[data-merge-result-row] [data-merge-token]')].map(t => { const r = t.getBoundingClientRect(); return { id: t.getAttribute('data-merge-token'), x: r.left, y: r.top, r: r.right, b: r.bottom }; }))()`);
    const z0 = { x: Math.min(...resultTokens.map(t => t.x)) - 8, y: Math.min(...resultTokens.map(t => t.y)) - 6 };
    const z1 = { x: Math.max(...resultTokens.map(t => t.r)) + 8, y: Math.max(...resultTokens.map(t => t.b)) + 6 };
    await mouseDrag(z0, z1, 5);
    m = await mergeState();
    assert(m.selected === resultTokens.length && resultTokens.length >= 2, `框选合成排全部令牌 (选中 ${m.selected}/${resultTokens.length})`);
    const beforeReverse = m.result.map(r => r.id).join(',');
    await pressCtrl('g');
    m = await mergeState();
    const afterReverse = m.result.map(r => r.id).join(',');
    assert(afterReverse === resultTokens.map(t => t.id).reverse().join(','), `Ctrl+G 反转选中点群顺序 (${beforeReverse} -> ${afterReverse})`);
    await pressDelete();
    m = await mergeState();
    assert(m.result.length === 0, 'Delete 删除选中的合成排令牌');
    await pressCtrl('z');
    m = await mergeState();
    assert(m.result.length === resultTokens.length, 'Ctrl+Z 撤销删除');

    // 点排标题单独显示
    await evalJs(`document.querySelector('[data-merge-solo-row="s0"]').click()`);
    await sleep(260);
    const solo = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview; return { hide: pv?.hideIds ?? [], objs: pv?.objects?.length ?? 0 }; })()`);
    assert(!solo.hide.includes(728101) && solo.hide.includes(728102) && solo.objs === 0, `点击第 1 排标题单独显示来源滑条 728101 (${JSON.stringify(solo)})`);
    await evalJs(`document.querySelector('[data-merge-solo-row="s0"]').click()`);
    await sleep(260);
    const unsolo = await evalJs(`(() => { const s = window.__osuStore, pv = s.conversionPreview; return { hide: pv?.hideIds ?? [], objs: pv?.objects?.length ?? 0 }; })()`);
    assert(unsolo.hide.includes(728101) && unsolo.hide.includes(728102) && unsolo.objs === 1, '再次点击取消单独显示, 恢复合成预览');
    await evalJs(`document.querySelector('[data-merge-solo-row="result"]').click()`);
    await sleep(220);
    const soloResult = await evalJs(`(() => { const pv = window.__osuStore.conversionPreview; return { hide: pv?.hideIds ?? [], objs: pv?.objects?.length ?? 0 }; })()`);
    assert(soloResult.hide.includes(728101) && soloResult.hide.includes(728102) && soloResult.objs === 1, '点击合成排标题单独显示合成结果');
    await evalJs(`window.__osuStore.closeConversion(); window.__osuStore.clearNodeSelection()`);
    await sleep(220);

    // ---- C2) 底部节点信息面板: 编号/箭头/滚轮/x,y 输入/hover 优先 ----
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      window.__v728.nodeId = 728201;
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 728201, type: 'slider', x: 100, y: 120, time, newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'L', curvePoints: [{ x: 160, y: 120 }, { x: 220, y: 120 }], slides: 1, length: 120 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(time);
      s.select([728201]); s.setSelectedNodes([[728201, 0]]);
    })()`);
    await sleep(320);
    const panelText = () => evalJs(`document.querySelector('#timeline\\\\.selection-info')?.innerText ?? document.querySelector('[id="timeline.selection-info"]')?.innerText ?? document.body.innerText`);
    let ptxt = await panelText();
    assert(/Slider Point #1\/3/.test(ptxt), `单点选择显示逻辑编号 #1/3 (${ptxt.slice(0, 120).replace(/\s+/g, ' ')})`);
    await evalJs(`document.querySelector('[data-sel-node-next]').click()`);
    await sleep(200);
    const nodeAfterNext = await evalJs(`(() => { const s = window.__osuStore; return [...s.selectedNodes.entries()].map(([id, set]) => [id, [...set].sort((a, b) => a - b)]); })()`);
    assert(nodeAfterNext.length === 1 && nodeAfterNext[0][0] === 728201 && nodeAfterNext[0][1].join(',') === '1', `点击下一个箭头选择 #2 锚点 (${JSON.stringify(nodeAfterNext)})`);
    await evalJs(`(() => { const el = document.querySelector('[data-sel-node-nav]'); el.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })); })()`);
    await sleep(200);
    const nodeAfterWheel = await evalJs(`(() => { const s = window.__osuStore; return [...s.selectedNodes.entries()].map(([id, set]) => [id, [...set].sort((a, b) => a - b)]); })()`);
    assert(nodeAfterWheel[0]?.[1]?.join(',') === '2', `节点信息面板滚轮切到下一个点 (${JSON.stringify(nodeAfterWheel)})`);
    await evalJs(`document.querySelector('[data-sel-node-index]').click()`);
    await sleep(160);
    assert(await evalJs(`!!document.querySelector('[data-sel-node-index-input]')`), '点击编号出现编号输入框');
    await setInput('[data-sel-node-index-input]', '2');
    await evalJs(`document.querySelector('[data-sel-node-index-input]')?.blur()`);
    await sleep(220);
    const nodeAfterIndex = await evalJs(`(() => { const s = window.__osuStore; return [...s.selectedNodes.entries()].map(([id, set]) => [id, [...set].sort((a, b) => a - b)]); })()`);
    assert(nodeAfterIndex[0]?.[1]?.join(',') === '1', `输入编号 2 选中第二个锚点 (${JSON.stringify(nodeAfterIndex)})`);
    await evalJs(`window.__osuStore.setHoverNode({ objId: 728201, idx: 2 })`);
    await sleep(180);
    ptxt = await panelText();
    assert(/Slider Point #3\/3/.test(ptxt) && /x:220 y:120/.test(ptxt), `hover 其他滑条点时优先显示该点信息 (${ptxt.slice(0, 120).replace(/\s+/g, ' ')})`);
    await evalJs(`window.__osuStore.setHoverNode(null)`);
    await evalJs(`document.querySelector('[data-sel-xy]').click()`);
    await sleep(160);
    assert(await evalJs(`!!document.querySelector('[data-sel-xy-input]')`), '点击 x,y 出现坐标输入框');
    await setInput('[data-sel-xy-input]', '202,162');
    await evalJs(`document.querySelector('[data-sel-xy-input]')?.blur()`);
    await sleep(240);
    const nodeMoved = await evalJs(`(() => { const o = window.__osuStore.beatmap.hitObjects[0]; return { x: o.curvePoints[0].x, y: o.curvePoints[0].y }; })()`);
    assert(nodeMoved.x === 202 && nodeMoved.y === 162, `.osu 坐标格式输入移动选中节点 (实际 ${nodeMoved.x},${nodeMoved.y})`);
    await evalJs(`window.__osuStore.undo()`);
    await sleep(200);
    await evalJs(`window.__osuStore.clearNodeSelection(); window.__osuStore.setSelectedNodes([[728201, 1]])`);
    await sleep(160);
    const beforeNudge = await evalJs(`window.__osuStore.beatmap.hitObjects[0].curvePoints[0].x`);
    await pressCtrlArrow('ArrowRight');
    const afterNudge = await evalJs(`window.__osuStore.beatmap.hitObjects[0].curvePoints[0].x`);
    assert(afterNudge === beforeNudge + 1, `选中滑条点时 Ctrl+→ 移动节点 1px (${beforeNudge} -> ${afterNudge})`);
    await evalJs(`window.__osuStore.undo()`);
    await sleep(180);
    await evalJs(`window.__osuStore.clearNodeSelection(); window.__osuStore.select([728201])`);
    await sleep(220);
    await evalJs(`document.querySelector('[data-sel-xy]').click()`);
    await sleep(160);
    await setInput('[data-sel-xy-input]', '150,130');
    await evalJs(`document.querySelector('[data-sel-xy-input]')?.blur()`);
    await sleep(240);
    const objMoved = await evalJs(`(() => { const o = window.__osuStore.beatmap.hitObjects[0]; return { x: o.x, y: o.y, cx: o.curvePoints[0].x, cy: o.curvePoints[0].y }; })()`);
    assert(objMoved.x === 150 && objMoved.y === 130 && objMoved.cx === beforeNudge + 50 && objMoved.cy === 130, `其他物件 x,y 输入生效 (${JSON.stringify(objMoved)})`);
    await evalJs(`window.__osuStore.undo()`);
    await sleep(180);

    // ---- C3) Timing 批量有效位: 只改指定字段/位, 其他保持原值 ----
    const timingBatch = await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap;
      const t1 = 10000, t2 = 12000;
      s.load({ ...base, timingPoints: [
        { time: t1, beatLength: 500, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 50, uninherited: true, effects: 0 },
        { time: t2, beatLength: 600, meter: 3, sampleSet: 1, sampleIndex: 0, volume: 60, uninherited: true, effects: 3 },
        { time: t1, beatLength: -50, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 50, uninherited: false, effects: 0 },
      ], hitObjects: [] }, s.audioUrl);
      s.updateTimingPointsAt([t1, t2], { volume: 77 }, { kiai: false });
      const reds = s.beatmap.timingPoints.filter(p => p.uninherited).map(p => ({ volume: p.volume, effects: p.effects, meter: p.meter }));
      s.updateGreenLinesAt([t1], { volume: 66 }, { kiai: true });
      const greens = s.beatmap.timingPoints.filter(p => !p.uninherited).map(p => ({ volume: p.volume, effects: p.effects, sv: -p.beatLength }));
      return { reds, greens };
    })()`);
    assert(timingBatch.reds[0].volume === 77 && timingBatch.reds[1].volume === 77 && timingBatch.reds[0].meter === 4 && timingBatch.reds[1].meter === 3,
      `红线批量: volume 应用到两条, 未改的 meter 保持原值 (${JSON.stringify(timingBatch.reds)})`);
    assert(timingBatch.reds[0].effects === 0 && timingBatch.reds[1].effects === 2, `红线批量: kiai 只清 kiai 位, 保留 omit bar 位 (${JSON.stringify(timingBatch.reds)})`);
    assert(timingBatch.greens[0].volume === 66 && timingBatch.greens[0].effects === 1 && timingBatch.greens[0].sv === 50, '绿线批量: 只改 volume/kiai, SV 保持原值');

    assert(errors.length === 0, `隔离 Electron 无渲染异常 (${errors.slice(0, 2).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V728_FAILED: ${failures} 处失败` : '\nVERIFIER_V728_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
