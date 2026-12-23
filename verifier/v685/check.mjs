// v685: 关闭「左键点击选中滑条锚点」后, 普通左键仍能直接拖动锚点且不改变锚点选区。
// 覆盖已选滑条、未选滑条与时间轴等覆盖区穿透入口。
// 运行: npm run build 后 node verifier/v685/check.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

{
  const src = read('src/components/EditorCanvas.tsx');
  assert(/const startSingleNodeDrag = \(so: HitObject/.test(src), '单锚点直接拖拽通道独立');
  assert(/!mods\.ctrlKey && !mods\.metaKey && editorPrefs\.clickSelectSliderNodes/.test(src), '点选分支受开关控制');
  assert(/return startSingleNodeDrag\(so, hitIdx, ctrl, p, mods\.ctrlKey \|\| mods\.metaKey\)/.test(src), '已选滑条关闭点选后仍直接拖拽');
  assert(/!editorPrefs\.clickSelectSliderNodes && !mods\.ctrlKey && !mods\.metaKey[\s\S]{0,150}startSingleNodeDrag\(ho/.test(src), '未选滑条关闭点选后仍直接拖拽');
  assert(/if \(selObjs\.length === 1 && selObjs\[0\]\.type === 'slider' && selObjs\[0\]\.id === hitNode\.objId\) return true;/.test(src), '覆盖区锚点拖拽不被开关屏蔽');
}

{
  const PORT = 9685;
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
    await evalJs(`(async () => {
      const store = window.__osuStore;
      const base = store.beatmap;
      const red = base.timingPoints.find(p => p.uninherited);
      const slider = { id: 685001, type: 'slider', x: 100, y: 100, time: Math.round(red.time + red.beatLength * 8),
        newCombo: true, comboSkip: 0, hitSound: 0, curveType: 'L',
        curvePoints: [{ x: 200, y: 100 }, { x: 200, y: 200 }, { x: 300, y: 200 }], slides: 1, length: 320 };
      store.load({ ...base, hitObjects: [slider] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(slider.time);
      await window.__osuMenuCmd({ type: 'settings-toggle-editor-pref', key: 'clickSelectSliderNodes' });
      window.__v685Drag = async (x, y, overlay = false) => {
        const pt = window.__osuToClient(x, y);
        const mods = { altKey: false, shiftKey: false, ctrlKey: false, metaKey: false };
        let consumed = true;
        if (overlay) {
          consumed = store.playfieldAnchorPress(pt.x, pt.y, mods);
        } else {
          const c = document.querySelector('canvas.cursor-crosshair');
          c.dispatchEvent(new MouseEvent('mousedown', { clientX: pt.x, clientY: pt.y, button: 0, bubbles: true, cancelable: true }));
        }
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: pt.x + 40, clientY: pt.y + 40, bubbles: true }));
        await new Promise(r => setTimeout(r, 200));
        window.dispatchEvent(new MouseEvent('mouseup', { clientX: pt.x + 40, clientY: pt.y + 40, bubbles: true }));
        return consumed;
      };
    })()`);

    const selected = await evalJs(`(async () => {
      const store = window.__osuStore;
      store.select([685001]); store.setSelectedNodes([]);
      const consumed = await window.__v685Drag(200, 200);
      const o = store.beatmap.hitObjects.find(o => o.id === 685001);
      return { consumed, point: { ...o.curvePoints[1] }, nodes: store.nodeSelectionCount, objects: store.selected.size };
    })()`);
    assert(selected.consumed && (selected.point.x !== 200 || selected.point.y !== 200),
      `已选滑条: 关闭点选仍能拖动锚点 (${JSON.stringify(selected)})`);
    assert(selected.nodes === 0 && selected.objects === 1, '已选滑条: 拖动未写锚点选区, 物件选区不变');

    const unselected = await evalJs(`(async () => {
      const store = window.__osuStore;
      store.clearSelection(); store.setSelectedNodes([]);
      const consumed = await window.__v685Drag(200, 100);
      const o = store.beatmap.hitObjects.find(o => o.id === 685001);
      return { consumed, point: { ...o.curvePoints[0] }, nodes: store.nodeSelectionCount, objects: store.selected.size };
    })()`);
    assert(unselected.consumed && (unselected.point.x !== 200 || unselected.point.y !== 100),
      `未选滑条: 关闭点选仍能直接拖动锚点 (${JSON.stringify(unselected)})`);
    assert(unselected.nodes === 0 && unselected.objects === 0, '未选滑条: 直接拖动不改变物件/锚点选区');

    const overlay = await evalJs(`(async () => {
      const store = window.__osuStore;
      store.select([685001]); store.setSelectedNodes([]);
      const consumed = await window.__v685Drag(300, 200, true);
      const o = store.beatmap.hitObjects.find(o => o.id === 685001);
      return { consumed, point: { ...o.curvePoints[2] }, nodes: store.nodeSelectionCount };
    })()`);
    assert(overlay.consumed && (overlay.point.x !== 300 || overlay.point.y !== 200),
      `覆盖区入口: 关闭点选仍能拖动锚点 (${JSON.stringify(overlay)})`);
    assert(overlay.nodes === 0, '覆盖区入口: 拖动未写锚点选区');
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 500));
  } finally {
    try { ws?.close(); } catch { /* already closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V685_FAILED: ${failures} 处失败` : '\nVERIFIER_V685_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
