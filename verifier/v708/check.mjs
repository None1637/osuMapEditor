// v708: Setup 数值框不再每键卸载重建 — 表单组件移到模块顶层 + 本地草稿输入;
//   滑条倍率聚焦输入后一次失焦即提交 (无需重新点入再点空白).
// 运行: npm run build 后 node verifier/v708/check.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild === 734, `package: 0.1.4 + osuMapEditorBuild=734 (实际 ${pkg.osuMapEditorBuild})`);
  const sp = read('src/components/SetupPage.tsx');
  const expIdx = sp.indexOf('export function SetupPage');
  const decls = ['const Text =', 'const Num =', 'const Check =', 'const Section ='];
  for (const d of decls) {
    const i = sp.indexOf(d);
    assert(i > 0 && i < expIdx, `${d} 位于模块顶层 (export function 之前)`);
  }
  assert(!sp.slice(expIdx).includes('const Num =') && !sp.slice(expIdx).includes('const Section ='),
    'SetupPage 内不再重新声明组件类型 (避免每次 setState 生成新组件导致失焦)');
  assert(/const \[draft, setDraft\] = useState<string \| null>\(null\);/.test(sp)
    && /value=\{draft \?\? formatSetupNumber\(value\)\}/.test(sp) && /onBlur=\{\(\) => setDraft\(null\)\}/.test(sp),
    'Num: 聚焦草稿原文, 失焦才回显格式化值');
  assert(/const \[svDraft, setSvDraft\] = useState<string \| null>\(null\)/.test(sp)
    && /onBlur=\{\(\) => \{ if \(svDraft !== null\) \{ commitSliderMultiplier\(parseFloat\(svDraft\)\); setSvDraft\(null\); \} \}\}/.test(sp),
    'SliderMultiplier: 失焦提交草稿');
  const saveAs = read('src/components/SaveAsDifficultyDialog.tsx');
  assert(/const \[draft, setDraft\] = useState<string \| null>\(null\);/.test(saveAs) && /onBlur=\{\(\) => setDraft\(null\)\}/.test(saveAs),
    '另存为新难度: NumField 同样使用草稿输入');
}

{
  const PORT = 9708;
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
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 700));
    };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await normalizeEnv(evalJs);
    await send('Page.bringToFront');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(350);
    await evalJs(`document.querySelector('[data-ui-id="chrome.tab.setup"]')?.click()`);
    await sleep(400);

    console.log('== A) 连续输入多字符: 输入框节点与焦点保持');
    const typing = await evalJs(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      const hp0 = document.querySelector('[data-ui-id="setup.hp"]');
      hp0.focus(); await sleep(50);
      const node = hp0;
      const values = [];
      for (const value of ['1', '12']) {
        setter.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })); await sleep(90);
        values.push({ value: node.value, focused: document.activeElement === node, same: document.querySelector('[data-ui-id="setup.hp"]') === node, store: window.__osuStore.beatmap.difficulty.hp });
      }
      const hpFocusEnd = document.activeElement === node;
      const title = document.querySelector('[data-ui-id="setup.title"]');
      title.focus(); await sleep(50);
      const titleNode = title;
      setter.call(titleNode, 'A'); titleNode.dispatchEvent(new Event('input', { bubbles: true })); await sleep(80);
      setter.call(titleNode, 'AB'); titleNode.dispatchEvent(new Event('input', { bubbles: true })); await sleep(80);
      return { values, hpFocus: hpFocusEnd, titleFocus: document.activeElement === titleNode, titleNodeSame: document.querySelector('[data-ui-id="setup.title"]') === titleNode, title: titleNode.value, storeTitle: window.__osuStore.beatmap.metadata.title };
    })()`);
    assert(typing.values.every(v => v.focused && v.same && v.value === String(v.store)), `HP 连续输入 1→12: 焦点/节点不变, 值同步 (${JSON.stringify(typing.values)})`);
    assert(typing.hpFocus === true, 'HP 输入后仍保持焦点 (无需每字重新点击)');
    assert(typing.titleFocus && typing.titleNodeSame && typing.title === 'AB' && typing.storeTitle === 'AB', `Title 连续输入 A→AB 也保持焦点 (${typing.title})`);

    console.log('== B) 滑条倍率: 聚焦输入后一次失焦提交');
    const sv = await evalJs(`(async () => {
      const store = window.__osuStore, sleep = ms => new Promise(r => setTimeout(r, ms));
      const el = document.querySelector('[data-setup="slider-multiplier"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      const before = store.beatmap.difficulty.sliderMultiplier;
      const target = before === 0.8 ? 1.2 : 0.8;
      el.focus(); await sleep(50);
      setter.call(el, String(target)); el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(120);
      const during = { focused: document.activeElement === el, value: el.value, store: store.beatmap.difficulty.sliderMultiplier };
      el.blur(); await sleep(400);
      const after = { value: document.querySelector('[data-setup="slider-multiplier"]').value, store: store.beatmap.difficulty.sliderMultiplier };
      return { before, target, during, after };
    })()`);
    assert(sv.during.focused === true && sv.during.value === String(sv.target), `倍率聚焦编辑时焦点保持且显示草稿 ${sv.target} (${JSON.stringify(sv.during)})`);
    assert(sv.after.store === sv.target && sv.after.value === String(sv.target), `一次失焦即提交倍率 ${sv.before}→${sv.target} (${JSON.stringify(sv.after)})`);
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 900));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V708_FAILED: ${failures} 处失败` : '\nVERIFIER_V708_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
