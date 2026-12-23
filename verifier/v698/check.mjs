// v698: Alt 节点框选锁定本次手势第一次命中的滑条 (不再随鼠标移动 A→B→C 切目标)
// 反馈: soulten 2026-12-23 23:10「alt選取先選到的滑條獨佔算法好像有點問題」+ 澄清: 从左到右框选会先选中 A 锚点再 B 再 C
// 修复: NodeMarqueeState.lockedSliderId — 第一次 inRect 非空时选一次 (多条同帧沿用 firstFramedSliderId 最近者), 之后整个手势只过滤该 id; 松开/模式迁移重置。
// 运行: npm run build 后 node verifier/v698/check.mjs
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

const out = path.join(root, 'verifier/v698/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v698/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
await import('file://' + out);
fs.unlinkSync(out);

{
  const mq = read('src/osu/marqueeSelection.ts');
  const ec = read('src/components/EditorCanvas.tsx');
  assert(/lockedSliderId\?: number \| null/.test(mq), 'NodeMarqueeState.lockedSliderId?: number|null');
  assert(/base: \[\], lockedSliderId: null \}/.test(mq), 'v698: syncMarqueeMode 物件框→节点框时 lockedSliderId=null');
  assert(/if \(node\.lockedSliderId == null && inRect0\.length\) \{/.test(mq), '只在尚未锁定时在第一次命中帧选择目标');
  assert(/node\.lockedSliderId = first \?\? firstEntry/.test(mq) && /node\.lockedSliderId = firstEntry/.test(mq), '首帧多条按 firstFramedSliderId 决胜; 单条直接锁');
  assert(/inRect = inRect0\.filter\(\(\[objId\]\) => objId === node\.lockedSliderId\)/.test(mq), '之后每帧只按锁定 id 过滤 (不重新 argmin)');
  assert(/lockedSliderId: null, \/\/ v698/.test(ec), 'nodeAltPress 新框选从 unlocked 开始 (手势结束 nodeMarqueeRef=null 即清除)');
}

{
  const PORT = 9698;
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
    const getNodes = () => evalJs(`(() => { const s = window.__osuStore, ids = {}; for (const [objId, set] of s.selectedNodes) ids[objId] = [...set].sort((a,b)=>a-b); return ids; })()`);
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(700);

    // 起点 (20,20)。A head (200,30): 起点距 A=180.3; B head (60,150): 起点距 B=135.9 (更近但首帧不在框内)。
    // 初始拖到 (220,50) 只框到 A (目标越过节点一点, 防坐标舍入正好落在边界); 再移到 (220,160) 时 B 的 head/cp 也进框,
    // 旧算法会因 B 更近切到 B, 新算法锁 A。
    await evalJs(`(() => {
      const store = window.__osuStore; const base = store.beatmap;
      const red = base.timingPoints.find(p => p.uninherited); const t = Math.round(red.time + red.beatLength * 8);
      const mk = (id, x, y, cpx, cpy) => ({ id, type: 'slider', x, y, time: t, newCombo: false, comboSkip: 0, hitSound: 0,
        curveType: 'L', curvePoints: [{ x: cpx, y: cpy }], slides: 1, length: 200 });
      store.load({ ...base, hitObjects: [mk(698001, 200, 30, 260, 30), mk(698002, 60, 150, 180, 150)] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(t + 5);
      store.clearSelection(); store.setSelectedNodes([]);
    })()`);
    const toClient = async (x, y) => evalJs(`window.__osuToClient(${x}, ${y})`);
    const pStart = await toClient(20, 20), pA = await toClient(220, 50), pAB = await toClient(220, 160), pBOnly = await toClient(100, 170);

    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 });
    await sleep(400);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pStart.x, y: pStart.y, button: 'left', buttons: 1, clickCount: 1, modifiers: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pA.x, y: pA.y, button: 'left', buttons: 1, modifiers: 1 });
    await sleep(160);
    const sA = await getNodes();
    assert(Object.keys(sA).join(',') === '698001' && Array.isArray(sA['698001']) && sA['698001'].length === 1,
      `首次命中 A: selectedNodes 只含 698001 头锚点 (${JSON.stringify(sA)})`);

    // 继续扩大到同时覆盖 A + B (B 的 head 距起点 135.9 < A 180.3 — 旧算法会切到 B)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pAB.x, y: pAB.y, button: 'left', buttons: 1, modifiers: 1 });
    await sleep(180);
    const sAB = await getNodes();
    assert(Object.keys(sAB).join(',') === '698001', `扩大到同时框到 A/B 后仍只选 A (未切到更近的 B) (${JSON.stringify(sAB)})`);
    assert(!sAB['698002'], '扩大后 B 的锚点没有被并入');

    // 移动使矩形只覆盖 B (A 在框外): 锁仍是 A, 应为空选区, 不能改选 B
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pBOnly.x, y: pBOnly.y, button: 'left', buttons: 1, modifiers: 1 });
    await sleep(180);
    const sBOnly = await getNodes();
    assert(Object.keys(sBOnly).length === 0, `矩形只覆盖 B 时选区为空中止, 不切 B (${JSON.stringify(sBOnly)})`);

    // 再扩回: 锁 A 仍生效, 重新选中 A
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pAB.x, y: pAB.y, button: 'left', buttons: 1, modifiers: 1 });
    await sleep(180);
    const sBack = await getNodes();
    assert(Object.keys(sBack).join(',') === '698001' && sBack['698001'].length === 1, `扩回后重新框到 A (${JSON.stringify(sBack)})`);

    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pAB.x, y: pAB.y, button: 'left', buttons: 0, clickCount: 1, modifiers: 1 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 });
    await sleep(120);

    // 新一次 Alt 框选重新从「第一次命中」开始: 从左侧开始先碰到 B 的矩形 → 这次锁 B (确认锁不会跨手势残留)
    await evalJs(`window.__osuStore.setSelectedNodes([])`);
    const pStart2 = await toClient(20, 130), pB = await toClient(80, 170);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 }); await sleep(400);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pStart2.x, y: pStart2.y, button: 'left', buttons: 1, clickCount: 1, modifiers: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pB.x, y: pB.y, button: 'left', buttons: 1, modifiers: 1 }); await sleep(160);
    const sNew = await getNodes();
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pB.x, y: pB.y, button: 'left', buttons: 0, clickCount: 1, modifiers: 1 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 });
    assert(Object.keys(sNew).join(',') === '698002', `新一次框选重新锁首次命中的 B (${JSON.stringify(sNew)})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 700));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V698_FAILED: ${failures} 处失败` : '\nVERIFIER_V698_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
