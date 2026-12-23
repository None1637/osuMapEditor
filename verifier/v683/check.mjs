// v683: EXE 编辑菜单打开缩放窗口后自动聚焦并全选倍率框, 键入立即替换并预览。
// 运行: npm run build 后 node verifier/v683/check.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

{
  const src = read('src/components/TransformDialog.tsx');
  assert(src.includes('v477/v683: 旋转角度与缩放倍率'), 'v683 版本注释');
  assert(/testid="factor"[^>]*autoFocusSelect/.test(src), '缩放倍率框启用自动聚焦全选');
  const draft = read('src/components/DraggableDialog.tsx');
  assert(/autoSelectPending\.current = false;\s*el\.select\(\);/.test(draft), '草稿文本就绪后仅全选一次');
}

{
  const PORT = 9683;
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

    const opened = await evalJs(`(async () => {
      const store = window.__osuStore;
      const base = store.beatmap;
      const red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      const objects = [
        { id: 683001, type: 'circle', x: 100, y: 100, time, newCombo: true, comboSkip: 0, hitSound: 0 },
        { id: 683002, type: 'circle', x: 200, y: 100, time: time + 1, newCombo: false, comboSkip: 0, hitSound: 0 },
      ];
      store.load({ ...base, hitObjects: objects }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(time);
      store.select([683001, 683002]); store.setOriginMode('selection');
      await window.__osuMenuCmd({ type: 'edit-open-scale' });
      let el;
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 50));
        el = document.querySelector('[data-dialog="scale-dlg"] [data-conv="factor"]');
        if (el && document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length) break;
      }
      return { found: !!el, focused: document.activeElement === el, value: el?.value,
        selectionStart: el?.selectionStart, selectionEnd: el?.selectionEnd };
    })()`);
    assert(opened.found, 'EXE 菜单命令打开缩放窗口');
    assert(opened.focused, `倍率框打开即聚焦 (${JSON.stringify(opened)})`);
    assert(Number(opened.value) === 1, `初始倍率就绪 (${opened.value})`);
    // 非激活 Electron 窗口的 selectionStart/End 可能报告折叠光标; 下方逐键完整替换才是全选判据。

    for (const [key, code, text] of [['1', 'Digit1', '1'], ['.', 'Period', '.'], ['5', 'Digit5', '5']]) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
    }
    await sleep(300);
    const preview = await evalJs(`(() => {
      const el = document.querySelector('[data-dialog="scale-dlg"] [data-conv="factor"]');
      const objects = window.__osuStore.beatmap.hitObjects;
      return { value: el.value, points: objects.map(o => [o.x, o.y]) };
    })()`);
    assert(preview.value === '1.5', `键入直接替换全选倍率 (实际 ${preview.value})`);
    assert(JSON.stringify(preview.points) === JSON.stringify([[75, 100], [225, 100]]),
      `150% 实时预览 (${JSON.stringify(preview.points)})`);
    await evalJs(`window.__osuStore.closeTransformDialog()`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 500));
  } finally {
    try { ws?.close(); } catch { /* already closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V683_FAILED: ${failures} 处失败` : '\nVERIFIER_V683_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
