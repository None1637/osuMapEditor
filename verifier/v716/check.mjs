// v716: 移除侧栏「全部对齐」按钮, 新增 std AiMod 风格独立浮动窗口 (File > Open AiMod)
// 运行: npm run build 后 node verifier/v716/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A: 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 716, `package: osuMapEditorBuild ≥ 716 (实际 ${pkg.osuMapEditorBuild})`);

  const ai = read('src/osu/aiMod.ts');
  assert(/export function buildAiModReport/.test(ai) && /export function formatAiModTime/.test(ai), 'aiMod: 报告与时间格式导出');
  assert(/OBJECT_ALIGN_DIVISOR/.test(ai) && /aiMod\.issue_object_unsnapped/.test(ai) && /aiMod\.issue_slider_tail/.test(ai)
    && /aiMod\.issue_spinner_end/.test(ai), 'aiMod: 对齐检查 (起点 1/48 / 滑条尾 / 转盘终点)');
  assert(/aiMod\.issue_no_hitsounds/.test(ai) && /aiMod\.issue_audio_long/.test(ai) && /aiMod\.issue_no_preview/.test(ai)
    && /aiMod\.issue_no_background/.test(ai), 'aiMod: hitsound / 音频过长 / 预览点 / 背景检查');
  assert(/parseEdgeSounds/.test(ai) && /audioDurationMs - mapEnd > 60000/.test(ai), 'aiMod: 滑条端点 hitsound + 音频超过谱面 60 秒判定');
  assert(/audioDurationMs?: number \| null/.test(ai) || /audioDurationMs\?: number/.test(ai), 'aiMod: 音频时长由调用方传入');

  const dlg = read('src/components/AiModDialog.tsx');
  assert(/DraggableDialog/.test(dlg) && /testid="aimod"/.test(dlg), 'AiModDialog: 独立浮动窗口 (DraggableDialog, testid=aimod)');
  assert(/data-aimod-refresh/.test(dlg) && /data-aimod-tab=/.test(dlg) && /data-aimod-issue/.test(dlg), 'AiModDialog: 刷新 / 分类标签 / 问题行');
  assert(/data-aimod-text-key=/.test(dlg) && /data-aimod-time=/.test(dlg) && /formatAiModTime/.test(dlg), 'AiModDialog: 问题文本标识与时间链接');
  assert(/store\.select\(\[issue\.objectId\]\)/.test(dlg) && /store\.seek\(issue\.time!\)/.test(dlg), 'AiModDialog: 点击时间跳转并选中物件');
  assert(/data-aimod-list/.test(dlg) && /max-h|h-\[300px\]/.test(dlg) && /store\.setAiModOpen\(false\)/.test(dlg), 'AiModDialog: 可视列表高度 + 关闭');

  const app = read('src/App.tsx');
  assert(!/data-align-all/.test(app) && !/alignNeeded/.test(app) && !/const alignCount/.test(app) && !/AlignHorizontalDistributeCenter/.test(app),
    'App: 侧栏自动「全部对齐」按钮及其计算/图标已移除');
  assert(/import \{ AiModDialog \}/.test(app) && /store\.aiModOpen && <AiModDialog/.test(app), 'App: 挂载 AiMod 窗口');
  assert(!/store\.alignmentReport\(\)/.test(app), 'App: 不再每帧/每次渲染读取对齐按钮报告');
  const layout = read('src/osu/uiLayout.ts');
  assert(!/\['align-all', 'app\.align_all'\]/.test(layout) && !/sidebar\.left\.align-all/.test(layout), 'uiLayout: 移除 sidebar.left.align-all 注册');
  const dictApp = read('src/i18n/dicts/zh-CN/app.ts');
  assert(!/'app\.align_all':/.test(dictApp) && !/'app\.align_all_title':/.test(dictApp), 'zh-CN: 移除已无用的 app.align_all / app.align_all_title');

  const st = read('src/osu/store.ts');
  assert(/aiModOpen = false;/.test(st) && /setAiModOpen\(b: boolean\)/.test(st), 'store: aiModOpen 状态 + setter');
  assert(/alignObjectEnds\(\): boolean/.test(st) && /alignAll\(\): boolean/.test(st), 'store: v715 仅尾对齐与 alignAll 保留');

  const main = read('electron/main.cjs');
  assert(/"menu\.open_aimod": \{ en: "Open AiMod", "zh-CN": "打开 AiMod", "zh-TW": "開啟 AiMod" \}/.test(main), 'main.cjs: 三语「打开 AiMod」');
  assert(/label: mT\("menu\.open_aimod"\), enabled: !!menuState, click: \(\) => send\(\{ type: "open-aimod" \}\)/.test(main), 'main.cjs: File 菜单新增 Open AiMod');
  assert(main.indexOf('menu.open_aimod') > main.indexOf('menu.open_recent'), 'main.cjs: Open AiMod 位于打开最近难度之后');
  assert(read('src/osu/electronBridge.ts').includes("| { type: 'open-aimod' }"), 'electronBridge: open-aimod 命令类型');
  assert(read('src/osu/electronMenu.ts').includes("case 'open-aimod': store.setAiModOpen(true); return;"), 'electronMenu: open-aimod → setAiModOpen(true)');
  const lib = read('src/components/SongLibrary.tsx');
  assert(/prevStars/.test(lib) && /不能把已算好的星数清空/.test(lib), 'SongLibrary: 索引终态 flush 保留已算星数 (v710 回归)');

  const dict = read('src/i18n/dicts/zh-CN/aiMod.ts');
  for (const k of ['aiMod.title', 'aiMod.refresh', 'aiMod.tab_all', 'aiMod.tab_compose', 'aiMod.tab_design', 'aiMod.tab_timing',
    'aiMod.tab_meta', 'aiMod.tab_mapset', 'aiMod.empty', 'aiMod.empty_category', 'aiMod.issue_click_time',
    'aiMod.issue_object_unsnapped', 'aiMod.issue_spinner_end', 'aiMod.issue_slider_tail', 'aiMod.issue_no_objects',
    'aiMod.issue_no_background', 'aiMod.issue_audio_long', 'aiMod.issue_no_preview', 'aiMod.issue_no_hitsounds']) {
    assert(dict.includes(`'${k}':`), `zh-CN: ${k}`);
  }
  assert(/import \{ zhCN as aiMod \} from '\.\/dicts\/zh-CN\/aiMod'/.test(read('src/i18n/zhCN.ts'))
    && /S2T_SAME = new Set\([\s\S]*裁/.test(read('src/i18n/s2t.ts')), 'zh-CN: 词典已合并且 s2t 覆盖「裁」');
}

console.log('== B: 纯函数');
{
  const out = buildSync({
    entryPoints: [path.join(root, 'verifier/v716/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}

console.log('== C: 真实 Electron — File 菜单打开 AiMod / 分类 / 时间跳转 / 刷新 / 关闭');
{
  const PORT = 9716;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
  let ws;
  const errors = [];
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      try {
        const ts = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
        target = ts.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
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
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 800));
    };
    const send = (method, params = {}) => new Promise(resolve => {
      const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    const waitFor = async (expression, timeoutMs = 30000) => {
      const end = Date.now() + timeoutMs; let last;
      while (Date.now() < end) {
        try { last = await evalJs(expression); if (last) return last; } catch { /* reload */ }
        await sleep(100);
      }
      throw new Error('等待超时: ' + expression + ' last=' + JSON.stringify(last));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.bringToFront');
    await waitFor(`!!(window.__osuStore && window.__osuStore.beatmap)`, 30000);
    await normalizeEnv(evalJs);
    await sleep(300);

    const r = await evalJs(`(async () => {
      const s = window.__osuStore;
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const base = s.beatmap;
      const tp = (time, beatLength, uninherited = true) => ({ time, beatLength, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited, effects: 0 });
      s.load({ ...base,
        metadata: { ...base.metadata, version: 'AiMod Test' },
        general: { ...base.general, previewTime: -1, background: '' },
        difficulty: { ...base.difficulty, sliderMultiplier: 1.4 },
        timingPoints: [tp(0, 480), tp(100, -50, false)],
        hitObjects: [
          { id: 716001, type: 'circle', x: 100, y: 100, time: 1003, newCombo: false, comboSkip: 0, hitSound: 0 },
          { id: 716002, type: 'slider', x: 100, y: 100, time: 1016, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length: 300, newCombo: false, comboSkip: 0, hitSound: 0 },
          { id: 716003, type: 'spinner', x: 100, y: 100, time: 1998, endTime: 3001, newCombo: false, comboSkip: 0, hitSound: 0 },
        ] }, null, null, null, null, null, false, false);
      s.pause && s.pause();
      s.beatSnap = 16;
      s.emit();
      await sleep(400);
      const oldButtonGoneBefore = !document.querySelector('[data-align-all]');
      await window.__osuMenuCmd({ type: 'open-aimod' });
      await sleep(600);
      const readRows = () => {
        const rows = [...document.querySelectorAll('[data-aimod-issue]')];
        const byKey = {};
        const bySeverity = {};
        for (const el of rows) {
          const k = el.getAttribute('data-aimod-text-key') || '';
          const sv = el.getAttribute('data-aimod-severity') || '';
          byKey[k] = (byKey[k] || 0) + 1;
          bySeverity[sv] = (bySeverity[sv] || 0) + 1;
        }
        const tabs = {};
        for (const el of document.querySelectorAll('[data-aimod-tab]')) tabs[el.getAttribute('data-aimod-tab')] = el.getAttribute('data-aimod-active');
        const tabCounts = {};
        for (const el of document.querySelectorAll('[data-aimod-tab-count]')) tabCounts[el.getAttribute('data-aimod-tab-count')] = parseInt(el.textContent || '0', 10);
        return {
          rows: rows.length, byKey, bySeverity, tabs, tabCounts,
          dialog: !!document.querySelector('[data-dialog="aimod"]'),
          alignButtonGone: !document.querySelector('[data-align-all]'),
          difficulty: document.querySelector('[data-aimod-difficulty]')?.textContent || '',
          warnings: document.querySelector('[data-aimod-warnings]')?.textContent || '',
          errors: document.querySelector('[data-aimod-errors]')?.textContent || '',
        };
      };
      const opened = readRows();
      const composeTab = document.querySelector('[data-aimod-tab="compose"]');
      composeTab.click();
      await sleep(150);
      const composeOnly = readRows();
      const allTab = document.querySelector('[data-aimod-tab="all"]');
      allTab.click();
      await sleep(150);
      // v718: 滑条尾 1530.2857 在 stable 整数毫秒口径下视为对齐; 用转盘终点行验证时间跳转
      const jumpBtn = document.querySelector('[data-aimod-text-key="aiMod.issue_spinner_end"] [data-aimod-time]');
      if (jumpBtn) jumpBtn.click();
      await sleep(350);
      const afterSeek = { time: s.currentTime, selected: [...s.selected], dialogStillOpen: !!document.querySelector('[data-dialog="aimod"]'), jumpText: jumpBtn ? jumpBtn.textContent : '' };
      // 改数据后刷新: 背景/预览点/打击音效修正 -> 错误清零
      s.beatmap.general.background = 'bg.jpg';
      s.beatmap.general.previewTime = 1234;
      s.beatmap.hitObjects[0].hitSound = 2;
      s.emit();
      await sleep(200);
      const beforeRefresh = readRows();
      document.querySelector('[data-aimod-refresh]').click();
      await sleep(350);
      const afterRefresh = readRows();
      const closeBtn = document.querySelector('[data-dialog="aimod"] [data-ui-id="dialog.aimod.close"]');
      let closeClicked = false;
      if (closeBtn) { closeBtn.click(); closeClicked = true; }
      await sleep(300);
      return { oldButtonGoneBefore, opened, composeOnly, afterSeek, beforeRefresh, afterRefresh, closeClicked, closed: !document.querySelector('[data-dialog="aimod"]') };
    })()`);

    assert(r.opened.dialog && r.opened.alignButtonGone && r.oldButtonGoneBefore, 'File > Open AiMod 打开独立浮动窗口; 侧栏 Align All 按钮已移除');
    assert(r.opened.difficulty.includes('AiMod Test'), `窗口显示当前难度: ${r.opened.difficulty}`);
    assert(r.opened.rows === 7 && r.opened.byKey['aiMod.issue_object_unsnapped'] === 3 && r.opened.byKey['aiMod.issue_slider_tail'] === undefined
      && r.opened.byKey['aiMod.issue_spinner_end'] === 1 && r.opened.byKey['aiMod.issue_no_background'] === 1
      && r.opened.byKey['aiMod.issue_no_preview'] === 1 && r.opened.byKey['aiMod.issue_no_hitsounds'] === 1,
      `问题列表: ${JSON.stringify(r.opened.byKey)}`);
    assert(r.opened.bySeverity.error === 2 && r.opened.bySeverity.warning === 5, `严重级别计数: ${JSON.stringify(r.opened.bySeverity)}`);
    assert(r.opened.warnings.includes('5') && r.opened.errors.includes('2'), `摘要显示 Warnings 5 / Errors 2: ${r.opened.warnings} / ${r.opened.errors}`);
    assert(r.opened.tabCounts.all === 7 && r.opened.tabCounts.compose === 4 && r.opened.tabCounts.design === 1
      && r.opened.tabCounts.timing === 1 && r.opened.tabCounts.meta === 0 && r.opened.tabCounts.mapset === 1,
      `分类标签计数: ${JSON.stringify(r.opened.tabCounts)}`);
    assert(r.composeOnly.rows === 4 && r.composeOnly.byKey['aiMod.issue_slider_tail'] === undefined
      && Object.keys(r.composeOnly.byKey).every(k => k.startsWith('aiMod.issue_object') || k === 'aiMod.issue_spinner_end')
      && r.composeOnly.tabs.compose === '1', '点击作曲标签后只显示 4 条对齐问题');
    assert(Math.abs(r.afterSeek.time - 3001) < 0.001 && r.afterSeek.selected.includes(716003)
      && r.afterSeek.dialogStillOpen && r.afterSeek.jumpText.trim() === '00:03:001',
      `点击转盘终点时间: currentTime=${r.afterSeek.time}, selected=${JSON.stringify(r.afterSeek.selected)}, 文本=${r.afterSeek.jumpText}`);
    assert(r.beforeRefresh.rows === 7 && r.afterRefresh.rows === 4 && r.afterRefresh.bySeverity.error === undefined
      && r.afterRefresh.byKey['aiMod.issue_no_hitsounds'] === undefined && r.afterRefresh.byKey['aiMod.issue_no_background'] === undefined
      && r.afterRefresh.byKey['aiMod.issue_no_preview'] === undefined && r.afterRefresh.byKey['aiMod.issue_object_unsnapped'] === 3,
      `刷新前 7 条, 修正后刷新为 4 条 (${r.beforeRefresh.rows}→${r.afterRefresh.rows})`);
    assert(r.closeClicked && r.closed, '关闭按钮关闭 AiMod 窗口');
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1200));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V716_FAILED: ${failures} 处失败` : '\nVERIFIER_V716_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
