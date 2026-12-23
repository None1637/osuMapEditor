// v684: 设置菜单「左键点击选中滑条锚点」默认开; 关闭后普通/Shift/Alt 点击均不改锚点选区。
// 已有锚点选区拖拽、Alt 框选、Ctrl 插入/切红与右键编辑不受影响。
// 运行: npm run build 后 node verifier/v684/check.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

{
  const prefs = read('src/osu/editorPrefs.ts');
  assert(/clickSelectSliderNodes: boolean;/.test(prefs), 'EditorPrefs 含 clickSelectSliderNodes');
  assert(/clickSelectSliderNodes: true,\s*\/\/ v684/.test(prefs), '默认开启');
  assert(/clickSelectSliderNodes: p\.clickSelectSliderNodes !== false/.test(prefs), '旧配置缺键时默认开启并支持持久化');
  const main = read('electron/main.cjs');
  assert(/menu\.click_select_slider_nodes.*zh-CN.*zh-TW/.test(main), '设置菜单三语标签');
  assert(/mT\("menu\.click_select_slider_nodes"\), type: "checkbox", checked: editorPrefsState\.clickSelectSliderNodes/.test(main), '原生设置菜单 checkbox');
  assert(/settings-toggle-editor-pref", key: "clickSelectSliderNodes"/.test(main), '菜单翻转命令');
  const bridge = read('src/osu/electronBridge.ts');
  assert(/clickSelectSliderNodes: boolean; \/\/ v684/.test(bridge), '菜单勾选状态类型');
  assert(/'svTailRestore' \| 'clickSelectSliderNodes'/.test(bridge), '菜单命令 key 类型');
  const app = read('src/App.tsx');
  assert(/clickSelectSliderNodes: editorPrefs\.clickSelectSliderNodes/.test(app), '渲染端向主进程上报勾选状态');
  const canvas = read('src/components/EditorCanvas.tsx');
  assert(/!mods\.ctrlKey && !mods\.metaKey && editorPrefs\.clickSelectSliderNodes/.test(canvas), '只有开启点选时才在按下阶段写锚点选区');
  assert(/if \(hitNode && !editorPrefs\.clickSelectSliderNodes\) return;/.test(canvas), 'Alt 点击不改锚点选区');
  assert(/!editorPrefs\.clickSelectSliderNodes && !mods\.ctrlKey && !mods\.metaKey/.test(canvas), 'v685: 未选滑条普通按下走直接拖拽');
  assert(/if \(!editorPrefs\.clickSelectSliderNodes\) return false; \/\/ v684: 可交互 UI/.test(canvas), '时间轴等覆盖区同样受控');
}

{
  const PORT = 9684;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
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
    let msgId = 0;
    const pending = new Map();
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params = {}) => new Promise(resolve => {
      const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result?.result?.value;
    };
    await normalizeEnv(evalJs);
    await evalJs(`(() => {
      const store = window.__osuStore;
      const base = store.beatmap;
      const red = base.timingPoints.find(p => p.uninherited);
      const slider = { id: 684001, type: 'slider', x: 100, y: 100, time: Math.round(red.time + red.beatLength * 8),
        newCombo: true, comboSkip: 0, hitSound: 0, curveType: 'L',
        curvePoints: [{ x: 200, y: 100 }, { x: 200, y: 200 }, { x: 300, y: 200 }], slides: 1, length: 320 };
      store.load({ ...base, hitObjects: [slider] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(slider.time); store.select([684001]);
      window.__osuClickAnchor = (x, y, mods = {}) => {
        const c = document.querySelector('canvas.cursor-crosshair');
        const pt = window.__osuToClient(x, y);
        c.dispatchEvent(new MouseEvent('mousedown', { clientX: pt.x, clientY: pt.y, button: 0, bubbles: true, cancelable: true, ...mods }));
        window.dispatchEvent(new MouseEvent('mouseup', { clientX: pt.x, clientY: pt.y, bubbles: true, ...mods }));
        return window.__osuStore.nodeSelectionCount;
      };
    })()`);

    const enabled = await evalJs(`window.__osuClickAnchor(200, 200)`);
    assert(enabled === 1, `默认开启: 普通左键选中锚点 (count=${enabled})`);

    await evalJs(`(async () => {
      await window.__osuMenuCmd({ type: 'settings-toggle-editor-pref', key: 'clickSelectSliderNodes' });
      window.__osuStore.select([684001]);
    })()`);
    const disabled = await evalJs(`window.__osuClickAnchor(200, 200)`);
    assert(disabled === 0, `菜单关闭后普通左键不选锚点 (count=${disabled})`);

    await evalJs(`window.__osuStore.select([684001])`);
    const shift = await evalJs(`window.__osuClickAnchor(200, 100, { shiftKey: true })`);
    assert(shift === 0, `关闭后 Shift+左键不选锚点 (count=${shift})`);

    await evalJs(`window.__osuStore.select([684001])`);
    const alt = await evalJs(`window.__osuClickAnchor(200, 200, { altKey: true })`);
    assert(alt === 0, `关闭后 Alt+左键不选锚点 (count=${alt})`);
    const savedOff = await evalJs(`JSON.parse(localStorage.getItem('osu-editor:editor-prefs')).clickSelectSliderNodes`);
    assert(savedOff === false, '关闭状态写入 localStorage');

    const ctrl = await evalJs(`(() => {
      const store = window.__osuStore;
      store.clearSelection();
      const before = store.beatmap.hitObjects.find(o => o.id === 684001).curvePoints.length;
      const count = window.__osuClickAnchor(200, 200, { ctrlKey: true });
      const after = store.beatmap.hitObjects.find(o => o.id === 684001).curvePoints.length;
      return { before, after, count, objectSelected: store.selected.has(684001) };
    })()`);
    assert(ctrl.after === ctrl.before + 1 && ctrl.count === 0 && ctrl.objectSelected,
      `关闭点选仍允许 Ctrl 点击切红且不改锚点选区 (${JSON.stringify(ctrl)})`);

    const dragged = await evalJs(`(async () => {
      const store = window.__osuStore;
      store.select([684001]); store.setSelectedNodes([[684001, 2]]);
      const c = document.querySelector('canvas.cursor-crosshair');
      const pt = window.__osuToClient(200, 200);
      c.dispatchEvent(new MouseEvent('mousedown', { clientX: pt.x, clientY: pt.y, button: 0, bubbles: true, cancelable: true }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: pt.x + 40, clientY: pt.y + 40, bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      window.dispatchEvent(new MouseEvent('mouseup', { clientX: pt.x + 40, clientY: pt.y + 40, bubbles: true }));
      const o = store.beatmap.hitObjects.find(o => o.id === 684001);
      return { point: { ...o.curvePoints[1] }, count: store.nodeSelectionCount };
    })()`);
    assert((dragged.point.x !== 200 || dragged.point.y !== 200) && dragged.count === 1,
      `关闭点选不影响已有锚点选区拖拽 (${JSON.stringify(dragged)})`);

    await evalJs(`(async () => {
      await window.__osuMenuCmd({ type: 'settings-toggle-editor-pref', key: 'clickSelectSliderNodes' });
      window.__osuStore.select([684001]);
    })()`);
    const current = await evalJs(`(() => {
      const o = window.__osuStore.beatmap.hitObjects.find(o => o.id === 684001);
      return window.__osuClickAnchor(o.curvePoints[1].x, o.curvePoints[1].y);
    })()`);
    assert(current === 1, `重新开启后左键点选恢复 (count=${current})`);
    const savedOn = await evalJs(`JSON.parse(localStorage.getItem('osu-editor:editor-prefs')).clickSelectSliderNodes`);
    assert(savedOn === true, '重新开启状态写入 localStorage');
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 500));
  } finally {
    try { ws?.close(); } catch { /* already closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V684_FAILED: ${failures} 处失败` : '\nVERIFIER_V684_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
