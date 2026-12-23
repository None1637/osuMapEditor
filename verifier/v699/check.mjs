// v699: 修复 v698 发布后两个反馈 — ① 错误提示发现 v698 更新; ② 有自定义布局时打开显示设置白屏 (React #185)
// 反馈: soulten 2026-12-23 23:42「刚下载的版本跳出这个 (发现新版本 v0.1.4 · v698 / 当前版本 v0.1.4 · v696)」+「按显示设置后就白掉了; 恢复自定义布局后就能开了」
// 根因1: 发布 v698 时 package.json osuMapEditorBuild 忘了从 696 升到 698 → 本地看远端 v0.1.4-v698 永远更新。修复: osuMapEditorBuild = 699。
// 根因2: DraggableDialog useLayoutEffect 中「外部 layout.x/y → setPos(layout 原坐标)」与「pos 超视口 → setPos(clamped)」
//        两个分支来回 setState (旧自定义布局的 dialog.display-panel 位置超出当前窗口) → React #185 Maximum update depth exceeded
//        → 整棵树卸载 = 白屏。修复: layout 目标先钳到视口再 setPos; pos 已等于钳制结果时不再 setPos。
// 运行: npm run build 后 node verifier/v699/check.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';
import { pickUpdateInfo } from '../../server/updateCheckCore.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A) 更新误报: 本地小版本号必须已经是 699 (> 远端 v0.1.4-v698)');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild === 700, `package.json version=0.1.4, osuMapEditorBuild=700 (实际 ${pkg.osuMapEditorBuild})`);
  const latest = { tag_name: 'v0.1.4-v698', name: 'v0.1.4', draft: false,
    body: '把版本号升到了1.0.4\n修了一堆bug\n尝试加入了测bpm、UI编辑功能，效果很差。因为加了一个模型自动测timing，体积+80MB\n将慢放调整为与osu!一致\n修复开启间距锁定时Ctrl+G会使物件间距异常的bug',
    html_url: 'https://github.com/None1637/osuMapEditor/releases/tag/v0.1.4-v698', published_at: '2026-10-22T15:52:01Z' };
  assert(pickUpdateInfo(latest, '0.1.4', 700) === null, '本地 0.1.4+v700 vs 远端 0.1.4+v698 → 不提示更新 (误报已消)');
  assert(pickUpdateInfo(latest, '0.1.4', 696)?.build === 698, '对照: 旧包本地还报 696 时确实会把 v698 当更新 (定位根因)');
  const main = read('electron/main.cjs');
  assert(/currentBuild: APP_BUILD/.test(main) && /pickUpdateInfo\(rel, APP_VERSION, APP_BUILD\)/.test(main), 'main.cjs 仍把 APP_BUILD (699) 用于比较/返回');
}

console.log('== B) 白屏: 自定义布局中 dialog.display-panel 旧位置超出当前窗口时打开显示设置不崩溃、被钳到视口内');
{
  const dlg = read('src/components/DraggableDialog.tsx');
  assert(/const lx = Math\.max\(0, Math\.min\(layout\.x, window\.innerWidth - r\.width\)\);/.test(dlg)
    && /const ly = Math\.max\(chrome, Math\.min\(layout\.y, window\.innerHeight - r\.height\)\);/.test(dlg),
    'v699: layout 的 x/y 先各自 clamp 到视口/顶栏范围');
  assert(/if \(!pos \|\| Math\.abs\(lx - pos\.x\) > 0\.5 \|\| Math\.abs\(ly - pos\.y\) > 0\.5\) \{ setPos\(\{ x: lx, y: ly \}\); return; \}/.test(dlg),
    'v699: 写入 pos 的是钳制后的 lx/ly (不再直接 setPos(layout 原坐标))');
  assert(!/setPos\(\{ x: layout\.x, y: layout\.y \}\)/.test(dlg), '旧的未钳制 setPos(layout) 分支已移除');

  const PORT = 9699;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
  let ws;
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      try { const ts = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); target = ts.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url)); } catch { /* not ready */ }
      if (!target) await sleep(500);
    }
    if (!target) throw new Error('找不到 Electron 页面目标');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0; const pending = new Map(); const errors = [];
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push((d.exception?.description || d.text || '').slice(0, 500)); }
    };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
      return r.result?.result?.value;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await normalizeEnv(evalJs);
    const real = await evalJs(`window.osuEditor.checkUpdate()`);
    assert(real && real.current === '0.1.4' && real.currentBuild === 700, `check-update IPC 返回 currentBuild=700 (${JSON.stringify({ ok: real?.ok, currentBuild: real?.currentBuild })})`);

    const waitReady = async () => { let ok = false; for (let i = 0; i < 80 && !ok; i++) { await sleep(300); try { ok = await evalJs('!!(window.__osuStore && window.__osuStore.beatmap && window.__osuToClient)'); } catch { /* loading */ } } if (!ok) throw new Error('reload 后页面未就绪'); };

    // B1: 复现用户情况 — 保存的 dialog.display-panel 位于旧的大坐标 (1818,432)，当前窗口放不下 → 旧版 React #185 白屏
    const offscreen = { schemaVersion: 1, application: 'osu-map-editor', controls: { 'dialog.display-panel': { layout: { x: 1818, y: 432 } } } };
    await evalJs(`localStorage.setItem('osu-editor:ui-layout:v1', ${JSON.stringify(JSON.stringify(offscreen))})`);
    await send('Page.reload', { ignoreCache: true });
    await waitReady();
    errors.length = 0;
    await evalJs(`window.__osuStore.setDisplayPanelOpen(true)`);
    await sleep(900);
    const st = await evalJs(`(() => { const el = document.querySelector('[data-dialog="display-panel"]'); const r = el?.getBoundingClientRect();
      return { panel: !!el, bodyLen: document.body.innerText.length, rootChildren: document.getElementById('root')?.children.length ?? 0,
        rect: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null,
        vw: innerWidth, vh: innerHeight, text: el?.innerText ?? '', bodyBg: getComputedStyle(document.body).backgroundColor,
        open: !!window.__osuStore.displayPanelOpen }; })()`);
    assert(errors.length === 0, `打开显示设置无未捕获异常 / 无 React #185 (errors=${errors.length ? errors[0] : '0'})`);
    assert(st.panel === true && st.open === true && st.rootChildren > 0, `显示设置窗口仍在 DOM 中 (root children=${st.rootChildren}, bodyLen=${st.bodyLen})`);
    assert(st.text.includes('Display Settings') && st.text.includes('Slider Point Hover Feedback'), '显示设置内容正常渲染（含 v693 新开关 Slider Point Hover Feedback）');
    assert(st.rect && st.rect.left >= -0.5 && st.rect.right <= st.vw + 0.5 && st.rect.top >= -0.5 && st.rect.bottom <= st.vh + 0.5,
      `旧离屏位置 (1818,432) 被钳回视口: rect=${JSON.stringify(st.rect)} viewport=${st.vw}x${st.vh}`);
    assert(st.rect.left < st.vw - 10 && st.rect.left <= st.vw - st.rect.width + 1, '钳制后窗口完整可见 (未被旧坐标留在屏外)');
    await evalJs(`window.__osuStore.setDisplayPanelOpen(false)`);
    await sleep(150);

    // B2: 合法范围内的保存位置仍按 layout 生效 (v525 不回归): (50,80)
    const inside = { schemaVersion: 1, application: 'osu-map-editor', controls: { 'dialog.display-panel': { layout: { x: 50, y: 80 } } } };
    await evalJs(`localStorage.setItem('osu-editor:ui-layout:v1', ${JSON.stringify(JSON.stringify(inside))})`);
    await send('Page.reload', { ignoreCache: true });
    await waitReady(); errors.length = 0;
    await evalJs(`window.__osuStore.setDisplayPanelOpen(true)`); await sleep(650);
    const st2 = await evalJs(`(() => { const el = document.querySelector('[data-dialog="display-panel"]'); const r = el?.getBoundingClientRect(); return { panel: !!el, left: r?.left, top: r?.top, vw: innerWidth, vh: innerHeight }; })()`);
    assert(errors.length === 0 && st2.panel === true, '范围内自定义位置重新加载后打开显示设置正常');
    assert(Math.abs(st2.left - 50) <= 1 && Math.abs(st2.top - 80) <= 1, `合法 layout 位置 (50,80) 被保留 (实际 ${st2.left},${st2.top})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 800));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V699_FAILED: ${failures} 处失败` : '\nVERIFIER_V699_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
