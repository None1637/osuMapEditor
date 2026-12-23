// v696: 批量复制实时预览 — 修改原始物件 (拖动/改控制点/改时间) 时副本预览跟随更新
// 反馈: soulten 2026-12-23 22:50「要實時預覽」/「我調了用來複製的基底 但後面複製的物件不會隨著基底物件的改變而變化」
// 根因: DuplicateDialog 的 objs useMemo 只依赖 bm/selected/historySeq 等引用, 源物件原地修改 (x/y/curvePoints/time 等)
//   引用不变 → memo 不重算 → result/timing 不重算 → 预览停在旧位置。
// 运行: npm run build 后 node verifier/v696/check.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

{
  const dlg = read('src/components/convert/DuplicateDialog.tsx');
  assert(/const sourceObjs = bm \? bm\.hitObjects\.filter\(o => store\.selected\.has\(o\.id\)\) : \[\];/.test(dlg), '每次渲染取当前选中源物件 (不依赖旧 memo 引用)');
  assert(/const sourceSig = sourceObjs\.map\(o => JSON\.stringify\(o\)\)\.join\('\|'\);/.test(dlg), 'v696 源物件内容签名 sourceSig');
  assert(/\(\) => sourceObjs,[\s\S]{0,220}\[bm, store\.conversionDialog, store\.historySeq, sourceSig\]/.test(dlg), 'objs useMemo 依赖源签名 (保留 conversionDialog/historySeq 兼容)');
  assert(/computeDuplicate\(bm, objs, origin, params\)/.test(dlg) && /computeDuplicateTiming\(bm, objs, params\)/.test(dlg) && /computeDuplicateScaleTiming\(bm, objs, params, timing\)/.test(dlg), 'result/timing/scaleTiming 都基于重新生成的 objs 数组');
}

{
  const PORT = 9696;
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
      const time = Math.round(red.time + red.beatLength * 8);
      const slider = { id: 696001, type: 'slider', x: 100, y: 120, time, newCombo: true, comboSkip: 0, hitSound: 0,
        curveType: 'B', curvePoints: [{ x: 180, y: 120 }, { x: 180, y: 120 }, { x: 260, y: 180 }], slides: 1, length: 300 };
      store.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(time); store.select([696001]);
      store.setDupOriginMode('playfield'); store.openConversion('duplicate');
    })()`);
    await sleep(320);
    const snap = () => evalJs(`(() => {
      const store = window.__osuStore; const p = store.conversionPreview;
      const src = store.beatmap.hitObjects.find(o => o.id === 696001);
      return { n: p ? p.objects.length : 0, src: { x: src.x, y: src.y, time: src.time, cps: src.curvePoints.map(q => [q.x, q.y]), len: src.length },
        copies: p ? p.objects.map(o => ({ x: o.x, y: o.y, time: o.time, cps: (o.curvePoints || []).map(q => [q.x, q.y]), len: o.length })) : [] };
    })()`);
    const pre = await snap();
    assert(pre.n === 2 && pre.copies[0].x === 100 && pre.copies[0].cps[2][0] === 260, `打开时预览 2 份且随源物件 (${JSON.stringify(pre.copies[0])})`);

    // 1) 拖动整个源滑条 (+40,+25) — 模拟画布拖拽的逐帧 commitDragFrame (只 bump version, 引用不变)
    await evalJs(`(() => { const store = window.__osuStore; const o = store.beatmap.hitObjects[0];
      o.x += 40; o.y += 25; for (const p of o.curvePoints) { p.x += 40; p.y += 25; } store.commitDragFrame(); })()`);
    await sleep(160);
    const drag = await snap();
    assert(drag.copies[0].x === 140 && drag.copies[0].y === 145 && drag.copies[1].x === 140 && drag.copies[1].y === 145,
      `拖动源滑条后: 两份副本头坐标实时跟随到 (140,145) (实际 ${drag.copies.map(c => c.x + ',' + c.y).join(' / ')})`);
    assert(JSON.stringify(drag.copies[0].cps) === JSON.stringify(drag.src.cps) && JSON.stringify(drag.copies[1].cps) === JSON.stringify(drag.src.cps), '拖动源滑条后: 副本控制点全部同步跟随');
    assert(drag.src.cps[2][0] === 300 && drag.copies[0].cps[2][0] === 300, '控制点也随拖动更新 (260→300)');

    // 稳定性: 预览更新后 store 不应持续 bump version (无无限重算) — 每 100ms 采样 8 次, 尾部必须稳定
    const vlog = await evalJs(`(async () => { const out = []; for (let i = 0; i < 8; i++) { out.push(window.__osuStore.getVersion()); await new Promise(r => setTimeout(r, 100)); } return out; })()`);
    assert(new Set(vlog.slice(-3)).size === 1, `实时预览更新后重渲染收敛, 无循环 (version samples ${vlog.join(',')})`);

    // 2) 拖滑条节点 (只改尾控制点) — commitDragFrame 后副本控制点 / length 跟着变
    await evalJs(`(() => { const store = window.__osuStore; const o = store.beatmap.hitObjects[0];
      o.curvePoints[2].x += 30; o.curvePoints[2].y -= 20; o.length += 15; store.commitDragFrame(); })()`);
    await sleep(160);
    const node = await snap();
    assert(node.src.cps[2][0] === 330 && node.copies[0].cps[2][0] === 330 && node.copies[0].cps[2][1] === node.src.cps[2][1],
      `节点拖动后: 副本尾控制点跟随 (${JSON.stringify(node.copies[0].cps[2])})`);
    assert(Math.abs(node.copies[1].len - node.src.len) < 0.01, `节点拖动改 length 后副本长度同步 (${node.copies[1].len} vs ${node.src.len})`);

    // 3) 改源物件时间 (模拟时间轴拖动) — store.emit 后副本时间也随之更新
    const beforeTime = node.copies[0].time;
    await evalJs(`(() => { const store = window.__osuStore; const o = store.beatmap.hitObjects[0]; o.time += 500; store.emit(); })()`);
    await sleep(180);
    const timed = await snap();
    assert(timed.copies[0].time === beforeTime + 500, `改源时间 +500ms 后第1份副本时间跟随 (+${timed.copies[0].time - beforeTime}ms)`);
    assert(timed.copies[1].time > timed.copies[0].time, '第2份仍按间隔拍排在后面');

    // 4) 取消/关闭仍干净 (不残留预览)
    await evalJs(`window.__osuStore.closeConversion()`);
    await sleep(120);
    const closed = await evalJs(`({ dialog: window.__osuStore.conversionDialog, preview: !!window.__osuStore.conversionPreview })`);
    assert(closed.dialog === null && closed.preview === false, '关闭批量复制窗口后清理预览');
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 700));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V696_FAILED: ${failures} 处失败` : '\nVERIFIER_V696_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
