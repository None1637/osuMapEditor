// v689: 打开「自定义控件布局」卡顿/无限膨胀修复
// 反馈: soulten 2026-12-22 21:43「打開這個頁面會很卡」+ 自定义控件布局截图
// 根因: 布局编辑器只过滤 item.* 派生控件; 渲染自身的 group.* / search 等 UiAutoControl 时又注册进 UI_CONTROLS,
//   列表随之变长 -> 再渲染 -> 再注册 (实测节点数 532→1012→1412, 事件循环 623ms), 最终卡死。
// 运行: npm run build 后 node verifier/v689/check.mjs
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v689/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v689/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
await import('file://' + out);
fs.unlinkSync(out);

{
  const tree = read('src/osu/uiControlTree.ts');
  assert(/export function isUiLayoutEditorOwnControl\(id: string\): boolean/.test(tree), '纯函数 isUiLayoutEditorOwnControl 导出');
  assert(/id === UI_LAYOUT_EDITOR_SCOPE \|\| id\.startsWith\(UI_LAYOUT_EDITOR_SCOPE \+ '\.'\)/.test(tree), '匹配整个 dialog.ui-layout-editor 作用域 (含根/所有派生)');
  const editor = read('src/components/uiLayout/UiLayoutEditor.tsx');
  assert(/!isUiLayoutEditorOwnControl\(c\.id\) && c\.id\.toLowerCase\(\)\.includes\(search\.toLowerCase\(\)\)/.test(editor), '列表过滤整个自身作用域');
  assert(!/startsWith\('dialog\.ui-layout-editor\.item\.'\)/.test(editor), '旧 item.* 窄过滤已移除');
  const comp = read('src/components/uiLayout/UiControlTree.tsx');
  assert(/controls\.filter\(c => !isUiLayoutEditorOwnControl\(c\.id\)\)/.test(comp), '控件树自身也过滤该作用域 (双保险)');
  assert(/function collectButtonTexts\(\): Map<string, string>/.test(comp) && /function currentButtonText\(control: UiControlDefinition, texts: ReadonlyMap<string, string>\)/.test(comp),
    '按钮文本一次扫描建表 (不再每个按钮 querySelectorAll 整页)');
}

{
  const PORT = 9689;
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
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
      return r.result?.result?.value;
    };
    await normalizeEnv(evalJs);
    const res = await evalJs(`(async () => {
      const snapshot = () => ({
        nodes: document.querySelectorAll('[data-ui-tree-node]').length,
        rows: document.querySelectorAll('[data-dialog="ui-layout-editor"] [data-ui-tree-node]').length,
        uiIds: document.querySelectorAll('[data-ui-id]').length,
        ownListed: document.querySelectorAll('[data-ui-tree-select^="dialog.ui-layout-editor"]').length,
      });
      const before = snapshot();
      const t0 = performance.now();
      document.querySelector('[data-ui-layout-open]').click();
      await new Promise(r => setTimeout(r, 0));
      const openMs = Math.round(performance.now() - t0);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      await new Promise(r => setTimeout(r, 150));
      const a = snapshot();
      await new Promise(r => setTimeout(r, 500));
      const b = snapshot();
      const loop0 = performance.now();
      let ticks = 0;
      await new Promise(resolve => { const id = setInterval(() => { ticks++; if (ticks >= 5) { clearInterval(id); resolve(); } }, 20); });
      const settleMs = Math.round(performance.now() - loop0);
      const search = document.querySelector('[data-ui-layout="search"]');
      return { before, a, b, openMs, settleMs, hasDialog: !!document.querySelector('[data-dialog="ui-layout-editor"]'), hasSearch: !!search };
    })()`);
    assert(res.hasDialog && res.hasSearch, '自定义控件布局窗口仍可打开 (含搜索框)');
    assert(res.a.nodes > 50 && res.a.rows === res.a.nodes, `控件树仍正常渲染 (${res.a.nodes} 个节点)`);
    assert(res.a.nodes === res.b.nodes && res.a.uiIds === res.b.uiIds, `节点数/控件数不再增长 (${res.a.nodes} → ${res.b.nodes}, ${res.a.uiIds} → ${res.b.uiIds})`);
    assert(res.b.ownListed === 0, '列表不再包含 dialog.ui-layout-editor 自己的派生控件');
    assert(res.b.nodes < 800, `列表规模有限 (${res.b.nodes} < 800, 修复前 0.4s 已 1412 且持续膨胀)`);
    assert(res.openMs < 500, `打开迅速 (首次 timer ${res.openMs}ms < 500ms)`);
    assert(res.settleMs < 350, `保持打开事件循环不卡 (5×20ms 定时器 ${res.settleMs}ms < 350ms; 修复前 0.4s 时已 623ms)`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 600));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V689_FAILED: ${failures} 处失败` : '\nVERIFIER_V689_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
