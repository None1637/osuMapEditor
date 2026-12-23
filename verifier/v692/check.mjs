// v692: 没点选滑条时，鼠标悬停在可见滑条的控制点上也要在右上角显示详细信息 (Slider Point #i/n + 坐标)
// 反馈: soulten 2026-12-23 22:13「沒點選滑條時 游標放上滑條點 右上角也應該顯示詳細資訊」
// 运行: npm run build 后 node verifier/v692/check.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

{
  const ec = read('src/components/EditorCanvas.tsx');
  const fnStart = ec.indexOf('const refreshHover = () =>');
  const fn = ec.slice(fnStart, fnStart + 5600);
  assert(fn.includes('v692: 没点选滑条时'), 'refreshHover 有 v692 分支');
  assert(/} else \{[\s\S]{0,900}?const sliders = bm\.hitObjects\.filter\(o => o\.type === 'slider'[\s\S]{0,260}?const hn = nearestNode\(sliders, getStackOffsets\(bm\), cp, devicePxPerOsu\(\)\);[\s\S]{0,120}?if \(hn\) hoverNodeRef\.current = hn;/.test(fn),
    '未单选滑条时：跨可见滑条 nearestNode -> hoverNodeRef (含堆叠偏移/同源命中半径)');
  assert(/if \(selObjs\.length === 1 && selObjs\[0\]\.type === 'slider'\) \{/.test(fn), '原单选滑条 hover 分支保留');
  const tl = read('src/components/Timelines.tsx');
  assert(/hoverPt \?[\s\S]{0,350}timeline\.hover_node/.test(tl) && /hoverPt\.x/.test(tl) && /hoverPt\.y/.test(tl), 'SelectionInfoPanel hover 分支显示序号+坐标');
  assert(/!dragPt && !nodeInfo && bm && store\.hoverNode/.test(tl), '右上面板 hover 优先级 (无 drag/node 选区时) 保留');
}

{
  const PORT = 9692;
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
    let msgId = 0; const pending = new Map();
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 650));
      return r.result?.result?.value;
    };
    await normalizeEnv(evalJs);
    await evalJs(`(() => {
      const store = window.__osuStore;
      const base = store.beatmap;
      const red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 4);
      // 未选中滑条: 一条普通两控制点滑条 (控制点: 头(100,120)+尾(200,120))
      const slider = { id: 692001, type: 'slider', x: 100, y: 120, time, newCombo: true, comboSkip: 0, hitSound: 0,
        curveType: 'L', curvePoints: [{ x: 200, y: 120 }], slides: 1, length: 100 };
      store.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.clearSelection(); store.setSelectedNodes([]); store.seek(time);
      window.__v692MoveTo = async (x, y) => {
        const pt = window.__osuToClient(x, y);
        const c = document.querySelector('canvas.cursor-crosshair');
        c.dispatchEvent(new MouseEvent('mousemove', { clientX: pt.x, clientY: pt.y, bubbles: true }));
        await new Promise(r => setTimeout(r, 80));
      };
    })()`);
    const pre = await evalJs(`({ selected: window.__osuStore.selected.size, hover: window.__osuStore.hoverNode, text: document.querySelector('[data-ui-id="timeline.selection-info"]')?.textContent })`);
    assert(pre.selected === 0 && pre.hover === null, `起始: 未选中任何物件且无 hover (${JSON.stringify(pre)})`);

    // 悬停到未选中滑条的尾控制点 (200,120)
    await evalJs(`window.__v692MoveTo(200, 120)`);
    const onPoint = await evalJs(`(() => {
      const store = window.__osuStore;
      const text = document.querySelector('[data-ui-id="timeline.selection-info"]')?.textContent ?? '';
      return { selected: store.selected.size, nodes: store.nodeSelectionCount, hover: store.hoverNode, text };
    })()`);
    assert(onPoint.selected === 0 && onPoint.nodes === 0, '悬停仍不改变物件/节点选区 (只读反馈)');
    assert(onPoint.hover && onPoint.hover.objId === 692001 && onPoint.hover.idx === 1, `hoverNode 上报未选中滑条的控制点 (${JSON.stringify(onPoint.hover)})`);
    assert(/Slider Point #1\/1/.test(onPoint.text) && /x:200 y:120/.test(onPoint.text), `右上角显示详细资讯 (${JSON.stringify(onPoint.text)})`);

    // 移到空白处 -> 清空 hover 信息
    await evalJs(`window.__v692MoveTo(450, 350)`);
    const away = await evalJs(`(() => ({ hover: window.__osuStore.hoverNode, text: document.querySelector('[data-ui-id="timeline.selection-info"]')?.textContent ?? '' }))()`);
    assert(away.hover === null && /No Object Selected/.test(away.text), `离开控制点后 hover 清空并回退空态 (${JSON.stringify(away)})`);

    // 再悬停一次验证可重复; 另选一条滑条也不应破坏
    await evalJs(`window.__v692MoveTo(100, 120)`);
    const head = await evalJs(`({ hover: window.__osuStore.hoverNode, text: document.querySelector('[data-ui-id="timeline.selection-info"]')?.textContent ?? '' })`);
    assert(head.hover && head.hover.idx === 0 && /Slider Point #0\/1/.test(head.text) && /x:100 y:120/.test(head.text), '悬停头控制点同样显示 #0/1 与坐标');
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 700));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V692_FAILED: ${failures} 处失败` : '\nVERIFIER_V692_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
