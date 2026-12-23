// v693: 滑条控制点悬停互动反馈 (橙/红圆环) 可关 — 显示设置新增「滑条点互动反馈」开关 (默认开; 关后右上角悬停详情仍保留)
// 反馈: soulten 2026-12-23 22:14「點選滑條後的滑條點互動反饋應該要可以關掉 (剛剛因為這個框框一直瞄不準)」+ 红锚点被橙环套住的截图
// 运行: npm run build 后 node verifier/v693/check.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

{
  const ds = read('src/osu/displaySettings.ts');
  assert(/sliderPointHoverFeedback: boolean;/.test(ds) && /sliderPointHoverFeedback: true,/.test(ds), 'DisplaySettings 新增 sliderPointHoverFeedback 默认 true');
  assert(/sliderPointHoverFeedback: p\.sliderPointHoverFeedback !== false/.test(ds), '旧 localStorage 缺键时默认开启 (可持久化关闭)');
  const dp = read('src/components/DisplayPanel.tsx');
  assert(/key: 'sliderPointHoverFeedback'/.test(dp) && /slider_point_hover_feedback_name/.test(dp), '显示设置面板新增开关行');
  const ec = read('src/components/EditorCanvas.tsx');
  assert(/hn && ho && ho\.type === 'slider' && displaySettings\.sliderPointHoverFeedback &&/.test(ec), '渲染悬停环前受开关门控');
  const zh = read('src/i18n/dicts/zh-CN/display.ts');
  assert(/'display\.slider_point_hover_feedback_name'/.test(zh) && /滑条点互动反馈/.test(zh), 'zh-CN 开关文案');
  assert(/'display\.slider_point_hover_feedback_desc'/.test(zh), 'zh-CN 开关说明');
}

{
  const PORT = 9693;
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
      const slider = { id: 693001, type: 'slider', x: 100, y: 120, time, newCombo: true, comboSkip: 0, hitSound: 0,
        curveType: 'B', curvePoints: [{ x: 180, y: 120 }, { x: 180, y: 120 }, { x: 260, y: 180 }], slides: 1, length: 260 };
      store.load({ ...base, timingPoints: [{ ...red }], hitObjects: [slider] }, store.audioUrl);
      store.pause && store.pause(); store.tool = 'select'; store.seek(time); store.select([693001]); store.setSelectedNodes([]);
      window.__v693Hover = async (x, y) => {
        const pt = window.__osuToClient(x, y);
        const c = document.querySelector('canvas.cursor-crosshair');
        c.dispatchEvent(new MouseEvent('mousemove', { clientX: pt.x, clientY: pt.y, bubbles: true }));
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
        await new Promise(r => setTimeout(r, 60));
      };
      // 在点 (180,120) 周围数 #f5a623 (245,166,35) 橙环像素 — 其他渲染 (蓝高亮/红点) 不落入该颜色窗口
      window.__v693RingPixels = (x, y) => {
        const c = document.querySelector('canvas.cursor-crosshair');
        const pt = window.__osuToClient(x, y);
        const rect = c.getBoundingClientRect();
        const sx = c.width / rect.width, sy = c.height / rect.height;
        const cx = Math.round((pt.x - rect.left) * sx), cy = Math.round((pt.y - rect.top) * sy);
        const rx = Math.round(22 * sx), ry = Math.round(22 * sy);
        const d = c.getContext('2d').getImageData(Math.max(0, cx - rx), Math.max(0, cy - ry), rx * 2, ry * 2).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          if (r > 205 && g > 120 && g < 205 && b < 110) n++;
        }
        return n;
      };
    })()`);

    // 默认开启: 选中滑条 -> 悬停锚点 -> 橙环可见 + hover info 仍在
    await evalJs(`window.__v693Hover(180, 120)`);
    const onState = await evalJs(`(() => {
      const s = window.__osuDisplaySettings;
      const store = window.__osuStore;
      return { flag: s.sliderPointHoverFeedback, hover: store.hoverNode, ringPx: window.__v693RingPixels(180, 120),
        info: document.querySelector('[data-ui-id="timeline.selection-info"]')?.textContent ?? '' };
    })()`);
    assert(onState.flag === true, '默认开启滑条点互动反馈');
    assert(onState.hover && onState.hover.objId === 693001 && onState.hover.idx === 1, '选中滑条悬停锚点仍上报 hoverNode');
    assert(onState.ringPx > 20, `开启时看到橙/红悬停环 (橙色像素 ${onState.ringPx})`);
    assert(/Slider Point/.test(onState.info) && /x:180 y:120/.test(onState.info), `悬停详情仍可见 (${JSON.stringify(onState.info)})`);

    // 打开显示设置 -> 关掉「滑条点互动反馈」 -> 橙环消失, 但 hoverNode/右上角详情保留
    await evalJs(`window.__osuStore.setDisplayPanelOpen(true)`);
    await sleep(200);
    const hasRow = await evalJs(`!!document.querySelector('[data-display-toggle="sliderPointHoverFeedback"]')`);
    assert(hasRow, '显示设置面板有 sliderPointHoverFeedback 开关');
    await evalJs(`document.querySelector('[data-display-toggle="sliderPointHoverFeedback"]').click()`);
    await sleep(200);
    await evalJs(`window.__osuStore.setDisplayPanelOpen(false)`);
    await sleep(120);
    await evalJs(`window.__v693Hover(180, 120)`);
    const offState = await evalJs(`(() => {
      const store = window.__osuStore;
      const stored = JSON.parse(localStorage.getItem('osu-editor:display-settings') || '{}');
      return { flag: window.__osuDisplaySettings.sliderPointHoverFeedback, storedFlag: stored.sliderPointHoverFeedback, hover: store.hoverNode,
        ringPx: window.__v693RingPixels(180, 120), info: document.querySelector('[data-ui-id="timeline.selection-info"]')?.textContent ?? '',
        selected: store.selected.size };
    })()`);
    assert(offState.flag === false && offState.storedFlag === false, '开关关闭并写入 localStorage');
    // 区域内还有滑条选中描边等橙/黄色像素; 悬停环自身约贡献数十像素 — 比较开关前后差值
    assert(onState.ringPx - offState.ringPx >= 20, `关闭后悬停环像素消失 (开=${onState.ringPx}, 关=${offState.ringPx}, 差=${onState.ringPx - offState.ringPx})`);
    assert(offState.hover && offState.hover.objId === 693001 && /Slider Point/.test(offState.info) && /x:180 y:120/.test(offState.info),
      `关闭互动环后 hoverNode 与右上角详情仍保留 (${JSON.stringify(offState.info)})`);
    assert(offState.selected === 1, '关闭反馈不影响滑条选中状态');

    // 再打开 -> 橙环回来
    await evalJs(`window.__osuStore.setDisplayFlag('sliderPointHoverFeedback', true)`);
    await sleep(80);
    await evalJs(`window.__v693Hover(180, 120)`);
    const backOn = await evalJs(`({ flag: window.__osuDisplaySettings.sliderPointHoverFeedback, ringPx: window.__v693RingPixels(180, 120) })`);
    assert(backOn.flag === true && backOn.ringPx - offState.ringPx >= 20, `重新开启后橙环恢复 (关=${offState.ringPx}, 重开=${backOn.ringPx})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 700));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V693_FAILED: ${failures} 处失败` : '\nVERIFIER_V693_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
