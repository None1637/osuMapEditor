// v727: Discord 新反馈修复批次
//  - 无红线谱面暂停滚轮预览; 放置时间与左下角 stable 显示统一 floor (733 vs 734);
//  - 图形窗口实时选区无需重开; Alt 节点选区右侧显示分割/插入图形; 尾端转红锚点保形;
//  - 全局细滚动条; 原生下拉深色选项; 空滑条音效文件保持静音 (不回退默认);
//  - Timing Lab Python 解释器发现 (跳过 WindowsApps 占位命令);
//  - 自定义锚点顺序合并: 合成排 + 数字序号 + 白/红锚点识别 + 右键删除 + 中键切换 + 窗口内撤销重做 + 编辑器节点高亮 + 点详情。
// 运行: npm run build 后 node verifier/v727/check.mjs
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 727, `package: 0.1.4 + osuMapEditorBuild ≥ 727 (实际 ${pkg.osuMapEditorBuild})`);

  const ss = read('src/osu/seekSnapping.ts');
  assert(/if \(!reds\.length\) return Math\.max\(0, current \+ \(500 \/ divisor\) \* amount \* direction\);/.test(ss),
    'seekSnapping: 无红线时按 500ms/divisor 步进 (暂停滚轮可预览)');

  const sp = read('src/osu/sliderPath.ts');
  const ec = read('src/components/EditorCanvas.tsx');
  const st = read('src/osu/store.ts');
  assert(sp.includes("import { stableMs } from './stableTime'") && /const t = stableMs\(snapPlacementTime\(points, currentTime, beatSnap\)\)/.test(sp)
    && /const time = stableMs\(snapPlacementTime\(points, currentTime, beatSnap\)\)/.test(sp),
    'sliderPath: 放置长度基准/时间轴预览改用 stableMs 向下取整');
  assert(ec.includes("import { stableMs } from '@/osu/stableTime'") && ec.includes('stableMs(snapTime(store.currentTime))')
    && ec.includes('stableMs(snapPlacementTime(bm.timingPoints, store.currentTime, store.beatSnap))')
    && ec.includes('stableMs(spinnerPlacementEnd('),
    'EditorCanvas: 圆形/滑条/转盘放置与幽灵预览改用 stableMs 向下取整');
  assert(!/Math\.round\((snapPlacementTime|spinnerPlacementEnd|snapTime)\(/.test(ec), 'EditorCanvas: 放置时间不再使用 Math.round');
  assert(!/Math\.round\((snapPlacementTime|spinnerPlacementEnd|snapTime)\(/.test(sp), 'sliderPath: 放置时间不再使用 Math.round');
  assert(/time: stableMs\(snapPlacementTime\(bm\.timingPoints, atTime, this\.beatSnap\)\)/.test(st),
    'store: 粘贴锚点新建滑条时间同样 stableMs 向下取整');

  const sg = read('src/components/convert/ShapeGenDialog.tsx');
  assert(/let target: \{ id: number; indices: number\[\] \} \| null = null;[\s\S]{0,300}store\.selectedNodes\.size === 1[\s\S]{0,260}store\.selectedNodes\.entries\(\)/.test(sg),
    'ShapeGenDialog: 每次渲染实时读取 store.selectedNodes 计算目标');
  assert(!/useState<\{ id: number; indices: number\[\] \} \| null>/.test(sg)
    && !/useEffect\(\(\) => \{\s*if \(store\.selectedNodes\.size\) store\.clearNodeSelection\(\);\s*\}, \[\]\);/.test(sg),
    'ShapeGenDialog: 不再固定目标或打开时清空节点选区');
  assert(sg.includes('The preview updates immediately') && /store\.clearNodeSelection\(\);\s*\/\/ v723: 应用前先解锁 Alt 选区/.test(sg),
    'ShapeGenDialog: 提示语不再要求重开窗口, 应用前仍清选区解锁');

  const insp = read('src/components/Inspector.tsx');
  assert((insp.match(/data-conv-apply="split-anchors"/g) ?? []).length === 3
    && /node_selection_title/.test(insp) && /inspector\.node_selection_title/.test(insp),
    'Inspector: 节点选区独立面板 (无物件/单非滑条/单滑条三个互斥分支), 共用永久 id');
  assert(/data-conv-apply="tail-red"/.test(insp) && /store\.makeSelectedSliderTailsRed\(\)/.test(insp),
    'Inspector: 尾端转红锚点按钮接线');

  const ecCmd = read('src/osu/editorCommands.ts');
  assert(/function selectedNodeHostSlider/.test(ecCmd) && /selectedNodeHostSlider\(s\) \|\| selectedSingleSlider\(s\)/.test(ecCmd)
    && /'selectedNodes'/.test(ecCmd), 'editorCommands: shape-gen 按节点所属滑条打开 (无物件选区也可用)');

  const ui = read('src/osu/uiLayout.ts');
  assert(/\['tail-red', 'inspector\.tail_to_red'\]/.test(ui), 'uiLayout: inspector.tail-red 永久注册');
  const zhInsp = read('src/i18n/dicts/zh-CN/inspector.ts');
  assert(zhInsp.includes("'inspector.node_selection_title'") && zhInsp.includes("'inspector.tail_to_red'") && zhInsp.includes("'inspector.tail_to_red_tip'"),
    'zh-CN: 节点面板与尾端红锚点文案');
  const zhConvert = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(zhConvert.includes("'convert.shape_need_two_nodes'") && !zhConvert.includes('然后重新打开此窗口') && zhConvert.includes('预览会立即更新'),
    'zh-CN: 图形窗口提示不再要求重开');
  for (const k of ['merge_result_row', 'merge_result_empty', 'merge_result_status', 'merge_token_detail', 'merge_anchor_red', 'merge_anchor_white', 'merge_order_select_hint', 'merge_order_undo_hint']) {
    assert(zhConvert.includes(`'convert.${k}'`), `zh-CN: convert.${k}`);
  }

  const css = read('src/index.css');
  assert(css.includes('*::-webkit-scrollbar') && /scrollbar-width:\s*thin/.test(css) && /scrollbar-color:/.test(css)
    && /width:\s*8px;\s*height:\s*8px/.test(css), 'index.css: 全局细滚动条 (8px, Firefox thin + 主题色)');
  assert(/select option, select optgroup\s*\{[\s\S]{0,160}background-color:\s*#1b1b24;[\s\S]{0,80}color:\s*#e5e7eb;/.test(css),
    'index.css: 原生下拉选项深色底浅色字');

  assert(/private silencedSkinStems = new Set<string>\(\);/.test(st), 'store: silencedSkinStems 记录皮肤显式静音 stem');
  assert(/data\.byteLength > 0 \? await actx\.decodeAudioData\(data\) : null/.test(st)
    && /if \(buf && buf\.duration > 0\)/.test(st) && /this\.defaultBuffers\.delete\(stem\);\s*this\.silencedSkinStems\.add\(stem\);/.test(st),
    'store.applySkinSamples: 空文件/0 时长/解码失败按显式静音处理');
  assert(/if \(this\.silencedSkinStems\.has\(soundId\)\)/.test(st) && /const silenced = this\.silencedSkinStems\.has\(lp\.soundId\)/.test(st),
    'store: 一次性音效与 sliderslide 循环在皮肤显式静音时都不回退默认');
  assert(/this\.silencedSkinStems\.clear\(\);/.test(st) && /silencedSkinStems: \[\.\.\.this\.silencedSkinStems\]/.test(st),
    'store: 恢复默认皮肤清空静音记录, debugState 可见');

  const tc = read('server/timingCore.mjs');
  assert(/export function pythonInterpreterCandidates/.test(tc) && /export function discoverTimingPython/.test(tc),
    'timingCore: 导出 Python 候选与发现函数');
  assert(/add\('py\.exe', \['-3'\]\)/.test(tc) && /spawnSync\('where\.exe'/.test(tc) && /Programs', 'Python'/.test(tc),
    'timingCore: 探测 py 启动器 / where 全部 python / 常见安装目录');
  assert(/let pythonInfo = null/.test(tc) && /const py = getPython\(\)/.test(tc) && /spawn\(py\.interpreter\.command, \[\.\.\.py\.interpreter\.args, '-u', '-m', 'osu_timing\.worker'\]/.test(tc)
    && !/spawn\(python, \[/.test(tc), 'timingCore: 分析使用探测到的解释器 (不再是裸 python)');
  assert(/pythonFound: !!py\.interpreter/.test(tc) && /pythonMissingDeps: py\.missingDeps/.test(tc) && /找不到可用的 Python 3 分析引擎/.test(tc)
    && /pip install numpy scipy librosa torch torchaudio beat-this/.test(tc),
    'timingCore: 健康检查报告解释器, 缺失时给出安装/设置提示');

  const mo = read('src/osu/convert/mergeOrder.ts');
  assert(/sourceCount\?: number/.test(mo) && /sourceCount: j - i \+ 1/.test(mo), 'mergeOrder: 令牌记录 sourceCount');
  assert(/export function insertTokensAt/.test(mo) && /export function toggleMergeTokenAnchor/.test(mo)
    && /export function buildMergedSliderFromResult/.test(mo), 'mergeOrder: 合成排插入/白红切换/部分来源构建');
  const md = read('src/components/convert/MergeOrderDialog.tsx');
  assert(/data-merge-result-row="1"/.test(md) && /merge_result_row/.test(md), 'MergeOrderDialog: 合成排节点');
  assert(/onContextMenu=\{e => onTokenContextMenu\(e, tok, inResult\)\}/.test(md) && /e\.button === 1/.test(md) && /toggleMergeTokenAnchor/.test(md),
    'MergeOrderDialog: 合成排右键删除 + 中键切换白/红锚点');
  assert(/data-merge-anchor=\{isRed \? 'red' : 'white'\}/.test(md) && /data-merge-number/.test(md) && /data-merge-red-badge/.test(md),
    'MergeOrderDialog: 令牌数字序号 + 红/白锚点样式与角标');
  assert(/store\.setSelectedNodes\(entries\)/.test(md) && /data-conv="merge-token-detail"/.test(md) && /merge-token-detail-anchor/.test(md),
    'MergeOrderDialog: 选中令牌映射编辑器节点选区 + 单点详细资讯');
  assert(/let mergeOrderHistoryBridge/.test(md) && /export function mergeOrderHistoryStep/.test(md) && /historyRef\.current\.past\.push/.test(md)
    && /historyRef\.current\.future/.test(md), 'MergeOrderDialog: 窗口内撤销/重做历史');
  const app = read('src/App.tsx');
  assert(/import \{ MergeOrderDialog, mergeOrderActionStep, mergeOrderHistoryStep \} from '@\/components\/convert\/MergeOrderDialog'/.test(app)
    && /mergeOrderHistoryStep\(idMerge === 'redo'\)/.test(app) && /mergeOrderHistoryStep\(cmd\.type === 'edit-redo'\)/.test(app),
    'App: Ctrl+Z/Ctrl+Y 与 Electron 菜单 undo/redo 在合并窗口内路由到窗口历史');
}

console.log('== B) 纯函数');
{
  const res = await build({
    entryPoints: [path.join(root, 'verifier/v727/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
    plugins: [{
      name: 'raw-text',
      setup(build) {
        build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw-text' }));
        build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
      },
    }],
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) Timing Lab Python 解释器发现');
{
  const timingCore = await import('../../server/timingCore.mjs');
  const cands = timingCore.pythonInterpreterCandidates('py -3');
  assert(cands[0]?.command === 'py' && cands[0]?.args?.[0] === '-3', '显式 "py -3" 拆成命令 + 参数');
  const py = timingCore.discoverTimingPython(null);
  assert(!!py.interpreter, `本机找到可用 Python 3 (${py.label})`);
  assert(!/WindowsApps/i.test(py.interpreter?.command ?? ''), '跳过了 WindowsApps 占位命令 (exit 9009)');
  assert(py.missingDeps === false, '选中的解释器具备 Timing Lab 依赖 (numpy/scipy/librosa/torch/torchaudio/beat_this)');
  for (const c of py.candidates) assert(typeof c === 'string' && c.length > 0, '候选标签可读');
}

console.log('== D) 真实 Electron: 合成排交互 / 尾端红锚点 / 节点面板 / 皮肤静音 / 主题样式');
{
  const PORT = 9727;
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
    const mouseDrag = async (p0, p1, steps = 8) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p0.x, y: p0.y, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t, button: 'left', buttons: 1 });
        await sleep(26);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p1.x, y: p1.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(240);
    };
    const clickAt = async (btn, p) => {
      const buttons = btn === 'right' ? 2 : btn === 'middle' ? 4 : 1;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: btn, buttons, clickCount: 1 });
      await sleep(40);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: btn, buttons: 0, clickCount: 1 });
      await sleep(220);
    };
    const pressCtrl = async key => {
      const code = key === 'z' ? 'KeyZ' : 'KeyY';
      const vk = key === 'z' ? 90 : 89;
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 2 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers: 0 });
      await sleep(260);
    };
    const tokenRects = () => evalJs(`(() => {
      const out = {};
      for (const el of document.querySelectorAll('[data-merge-token]')) {
        const r = el.getBoundingClientRect();
        out[el.getAttribute('data-merge-token')] = {
          x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2,
          inResult: el.getAttribute('data-merge-in-result') === '1',
        };
      }
      return out;
    })()`);
    const mergeState = () => evalJs(`(() => {
      const s = window.__osuStore, el = document.querySelector('[data-dialog="mergeOrder"]');
      const resultRow = el?.querySelector('[data-merge-result-row]');
      return {
        dialog: s.conversionDialog,
        rows: [...document.querySelectorAll('[data-merge-row]')].map(r => ({ key: r.getAttribute('data-merge-row'), tokens: [...r.querySelectorAll('[data-merge-token]')].map(t => t.getAttribute('data-merge-token')) })),
        result: [...document.querySelectorAll('[data-merge-result-row] [data-merge-token]')].map(t => ({
          id: t.getAttribute('data-merge-token'), anchor: t.getAttribute('data-merge-anchor'), num: t.querySelector('[data-merge-number]')?.textContent ?? '',
        })),
        hasResultRow: !!resultRow,
        resultHint: !!el?.querySelector('[data-merge-result-hint]'),
        applyDisabled: el?.querySelector('[data-conv="apply"]')?.disabled ?? null,
        live: el?.querySelector('[data-conv="merge-order-summary"]')?.getAttribute('data-merge-live') ?? null,
        detail: el?.querySelector('[data-conv="merge-token-detail"]')?.textContent ?? null,
        tokCount: document.querySelectorAll('[data-merge-token]').length,
      };
    })()`);

    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(350);

    // ---- D1) 合成排: 打开/数字/白红识别/拖入 ----
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const t = Math.round(red.time + red.beatLength * 8), t2 = t + red.beatLength * 2;
      window.__v727 = { time: t, t2 };
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 727101, type: 'slider', x: 100, y: 150, time: t, newCombo: true, comboSkip: 0, hitSound: 4, curveType: 'L', curvePoints: [{ x: 200, y: 150 }, { x: 300, y: 150 }], slides: 1, length: 200 },
        { id: 727102, type: 'slider', x: 100, y: 250, time: t2, newCombo: false, comboSkip: 0, hitSound: 8, curveType: 'L', curvePoints: [{ x: 200, y: 250 }, { x: 300, y: 250 }], slides: 1, length: 200 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(t);
      s.select([727101, 727102]); s.setSelectedNodes([]);
    })()`);
    await sleep(240);
    await evalJs(`window.__osuStore.openConversion('mergeOrder')`);
    await sleep(420);
    let m = await mergeState();
    assert(m.dialog === 'mergeOrder' && m.rows.length === 2 && m.hasResultRow && m.resultHint && m.result.length === 0,
      '打开合并窗口: 2 源排 + 底部合成排 (空提示)');
    const numAnchors = await evalJs(`(() => [...document.querySelectorAll('[data-merge-row] [data-merge-token]')].map(t => t.querySelector('[data-merge-number]')?.textContent + ':' + t.getAttribute('data-merge-anchor')))()`);
    assert(numAnchors.join(',') === '1:white,2:red,3:white,1:white,2:red,3:white', `源排令牌带数字与白/红锚点标识 (${numAnchors.join(',')})`);

    let tr = await tokenRects();
    let resultRect = await evalJs(`(() => { const r = document.querySelector('[data-merge-result-row]').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, cy: r.top + r.height / 2 }; })()`);
    await mouseDrag({ x: tr['727102:1'].cx, y: tr['727102:1'].cy }, { x: resultRect.left + 120 + 18 + 22, y: resultRect.cy });
    m = await mergeState();
    assert(m.result.length === 1 && m.result[0].id.endsWith('727102:1') && m.result[0].anchor === 'red' && m.result[0].num === '1',
      `令牌拖入合成排: 序号 1, 红锚点 (${JSON.stringify(m.result)})`);
    assert(m.rows.length === 2 && m.rows[1].tokens.join(',') === '727102:0,727102:1,727102:2', '源排仍保留全部原点与序号 (v728 拖入合成排为复制)');

    // ---- D2) 中键切换白/红 + Ctrl+Z/Ctrl+Y + 右键删除/撤销 ----
    const cloneId = m.result[0].id;
    tr = await tokenRects();
    await clickAt('middle', { x: tr[cloneId].cx, y: tr[cloneId].cy });
    m = await mergeState();
    assert(m.result.length === 1 && m.result[0].anchor === 'white', '中键: 合成排上的红锚点切换成白锚点');
    await pressCtrl('z');
    m = await mergeState();
    assert(m.result.length === 1 && m.result[0].anchor === 'red', 'Ctrl+Z: 恢复为红锚点');
    await pressCtrl('y');
    m = await mergeState();
    assert(m.result.length === 1 && m.result[0].anchor === 'white', 'Ctrl+Y: 重做为白锚点');
    tr = await tokenRects();
    await clickAt('right', { x: tr[cloneId].cx, y: tr[cloneId].cy });
    m = await mergeState();
    assert(m.result.length === 0 && m.resultHint, '右键: 删除合成排上的点 (回到空提示)');
    await pressCtrl('z');
    m = await mergeState();
    assert(m.result.length === 1 && m.result[0].id.endsWith('727102:1') && m.result[0].anchor === 'white', 'Ctrl+Z: 删除可撤销, 点与白锚点状态恢复');

    // ---- D3) 单选点 -> 详细信息 + 编辑器节点选中 ----
    const resultTokenId = cloneId;
    tr = await tokenRects();
    await clickAt('left', { x: tr[resultTokenId].cx, y: tr[resultTokenId].cy });
    await sleep(200);
    m = await mergeState();
    const nodeSel = await evalJs(`(() => { const s = window.__osuStore; return { count: s.nodeSelectionCount, entries: [...s.selectedNodes.entries()].map(([id, set]) => [id, [...set].sort((a, b) => a - b)]) }; })()`);
    assert(m.detail && /Slider Point #2\/3/.test(m.detail) && /x:200 y:250/.test(m.detail) && /Slider 2/.test(m.detail) && /White anchor/.test(m.detail) && /1 point/.test(m.detail),
      `单选点下方显示详细信息: ${m.detail?.replace(/\s+/g, ' ').slice(0, 160)}`);
    assert(nodeSel.count === 2 && nodeSel.entries.length === 1 && nodeSel.entries[0][0] === 727102 && nodeSel.entries[0][1].join(',') === '1,2',
      `对话框选中映射到编辑器源滑条节点选区 (727102 -> 1,2): ${JSON.stringify(nodeSel)}`);

    // ---- D4) 拖第二个点到合成排末尾 -> 应用合成排 ----
    tr = await tokenRects();
    resultRect = await evalJs(`(() => { const r = document.querySelector('[data-merge-result-row]').getBoundingClientRect(); return { left: r.left, top: r.top, cy: r.top + r.height / 2 }; })()`);
    await mouseDrag({ x: tr['727102:2'].cx, y: tr['727102:2'].cy }, { x: resultRect.left + 120 + 18 + 44, y: resultRect.cy });
    m = await mergeState();
    assert(m.result.map(r => r.id.replace(/^r\d+:/, '')).join(',') === '727102:1,727102:2' && m.live === 'final' && m.applyDisabled === false,
      `合成排顺序 727102:1,727102:2 -> 可应用 (live=${m.live}, disabled=${m.applyDisabled})`);
    await evalJs(`document.querySelector('[data-dialog="mergeOrder"] [data-conv="apply"]')?.click()`);
    await sleep(360);
    const applied = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0]; return { n: s.beatmap.hitObjects.length, dialog: s.conversionDialog, nodes: s.nodeSelectionCount,
      o: o ? { id: o.id, type: o.type, curveType: o.curveType, x: o.x, y: o.y, pts: (o.curvePoints ?? []).map(p => p.x + ',' + p.y), len: o.length, time: o.time, hitSound: o.hitSound, newCombo: o.newCombo } : null,
      selected: [...s.selected], n0: window.__v727.time }; })()`);
    assert(applied.n === 1 && applied.dialog === null && applied.nodes === 0 && applied.o?.curveType === 'B' && applied.o.id !== 727101 && applied.o.id !== 727102,
      `应用合成排: 源滑条替换为一个 B 滑条, 关闭窗口并清空节点选区 (${JSON.stringify({ n: applied.n, curve: applied.o?.curveType, nodes: applied.nodes })})`);
    assert(applied.o && applied.o.x === 200 && applied.o.y === 250 && applied.o.pts.join('|') === '300,250' && near(applied.o.len, 100),
      `合成结果控制点 = 合成排令牌展开 (200,250)->(300,250), 长度 100 (实际 ${applied.o?.pts.join('|')}, ${applied.o?.len})`);
    assert(applied.o?.time === applied.n0 && applied.o?.hitSound === 4 && applied.o?.newCombo === true && applied.selected.includes(applied.o.id),
      '合成结果沿用最早源滑条的 time/音效/新 Combo 并选中新滑条');

    // ---- D5) 尾端转红锚点 (保持形状/长度) ----
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 727201, type: 'slider', x: 100, y: 120, time, newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'L', curvePoints: [{ x: 160, y: 120 }, { x: 220, y: 120 }], slides: 1, length: 120 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(time); s.select([727201]); s.setSelectedNodes([]);
    })()`);
    await sleep(300);
    const beforeTail = await evalJs(`(() => { const o = window.__osuStore.beatmap.hitObjects[0]; return { type: o.curveType, n: o.curvePoints.length, len: o.length }; })()`);
    const hasTailBtn = await evalJs(`!!document.querySelector('[data-conv-apply="tail-red"]')`);
    assert(hasTailBtn, 'Inspector 单选滑条显示「尾端转红锚点」按钮');
    await evalJs(`document.querySelector('[data-conv-apply="tail-red"]')?.click()`);
    await sleep(300);
    const afterTail = await evalJs(`(() => { const o = window.__osuStore.beatmap.hitObjects[0]; const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])]; return { type: o.curveType, len: o.length, pts: pts.map(p => p.x + ',' + p.y), tailPair: pts.length > 1 && pts[pts.length - 1].x === pts[pts.length - 2].x && pts[pts.length - 1].y === pts[pts.length - 2].y }; })()`);
    assert(afterTail.type === 'B' && afterTail.tailPair && afterTail.pts[afterTail.pts.length - 1] === '220,120' && near(afterTail.len, beforeTail.len),
      `尾端转红锚点: 曲线 L->B, 尾点重复对 (220,120), 长度保持 ${beforeTail.len} (实际 ${afterTail.len}, ${afterTail.pts.join('|')})`);
    await evalJs(`window.__osuStore.undo()`);
    await sleep(260);
    const undoneTail = await evalJs(`(() => { const o = window.__osuStore.beatmap.hitObjects[0]; return { type: o.curveType, n: o.curvePoints.length, len: o.length }; })()`);
    assert(undoneTail.type === beforeTail.type && undoneTail.n === beforeTail.n && near(undoneTail.len, beforeTail.len), '撤销恢复原曲线类型/控制点/长度');

    // ---- D6) Alt 节点选区 (无物件选区) -> 右侧节点功能 ----
    await evalJs(`(() => { const s = window.__osuStore; s.select([]); s.setSelectedNodes([[727201, 0], [727201, 2]]); })()`);
    await sleep(320);
    const nodePanel = await evalJs(`(() => {
      const s = window.__osuStore, el = document.querySelector('[data-panel="inspector"]') ?? document.body;
      const split = [...document.querySelectorAll('[data-conv-apply="split-anchors"]')];
      const shape = [...document.querySelectorAll('[data-conv-open="shapeGen"]')];
      return { selSize: s.selected.size, nodes: s.nodeSelectionCount, split: split.length, shape: shape.length, text: el.innerText.includes('Slider Nodes') };
    })()`);
    assert(nodePanel.selSize === 0 && nodePanel.nodes === 2 && nodePanel.split >= 1 && nodePanel.shape >= 1,
      `无物件选区但有节点选区时右侧出现分割/插入图形 (split=${nodePanel.split}, shape=${nodePanel.shape})`);
    await evalJs(`document.querySelector('[data-conv-open="shapeGen"]')?.click()`);
    await sleep(260);
    const openedShape = await evalJs(`({ dialog: window.__osuStore.conversionDialog, hasEl: !!document.querySelector('[data-dialog="shapeGen"]'), nodes: window.__osuStore.nodeSelectionCount })`);
    assert(openedShape.dialog === 'shapeGen' && openedShape.hasEl && openedShape.nodes === 2,
      '节点面板的插入图形按钮以节点所属滑条打开窗口, 且实时保留选区');
    await evalJs(`window.__osuStore.closeConversion(); window.__osuStore.clearNodeSelection()`);
    await sleep(200);

    // ---- D7) 皮肤空滑条音效文件 = 显式静音, 不回退默认 ----
    await sleep(600);
    const skin = await evalJs(`(async () => {
      const s = window.__osuStore;
      const n = await s.applySkinSamples(new Map([
        ['soft-sliderslide', new File([], 'soft-sliderslide.wav')],
        ['soft-slidertick', new File([], 'soft-slidertick.wav')],
      ]));
      const d = s.debugState();
      return { n, silenced: d.silencedSkinStems, hasSlide: d.defaultBuffers.includes('soft-sliderslide'), hasTick: d.defaultBuffers.includes('soft-slidertick') };
    })()`);
    assert(skin.n === 0 && skin.silenced.includes('soft-sliderslide') && skin.silenced.includes('soft-slidertick') && !skin.hasSlide && !skin.hasTick,
      `空 sliderslide/slidertick 文件标记为静音并移除内置缓冲 (${JSON.stringify(skin)})`);
    await evalJs(`window.__osuStore.resetSkinSamples()`);
    const cleared = await evalJs(`(() => { const d = window.__osuStore.debugState(); return { silenced: d.silencedSkinStems, loading: d.defaultsLoading }; })()`);
    assert(cleared.silenced.length === 0, '恢复默认皮肤清空静音记录');

    // ---- D8) 全局滚动条/下拉选项样式 ----
    const cssState = await evalJs(`(() => {
      const sel = document.createElement('select'); const o1 = document.createElement('option'); o1.textContent = 'a'; const opt = document.createElement('option'); opt.textContent = 'b'; sel.appendChild(o1); sel.appendChild(opt); document.body.appendChild(sel);
      const ocs = getComputedStyle(opt); const rootCs = getComputedStyle(document.documentElement);
      const out = { bg: ocs.backgroundColor, color: ocs.color, sb: rootCs.scrollbarColor || rootCs.getPropertyValue('scrollbar-color'), sw: rootCs.scrollbarWidth || rootCs.getPropertyValue('scrollbar-width') };
      sel.remove(); return out;
    })()`);
    assert(cssState.bg === 'rgb(27, 27, 36)' && cssState.color === 'rgb(229, 231, 235)', `select option 计算样式深色底浅色字 (${cssState.bg} / ${cssState.color})`);
    assert(String(cssState.sb).includes('236') && String(cssState.sw).includes('thin'), `根元素细滚动条与主题色生效 (${cssState.sw}; ${cssState.sb})`);

    assert(errors.length === 0, `隔离 Electron 无渲染异常 (${errors.slice(0, 2).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V727_FAILED: ${failures} 处失败` : '\nVERIFIER_V727_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
