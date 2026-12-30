// v702: ① 当前放置 note 的预览也显示辅助线 (辅助线面板新增预览开关)
//       ② 滑条间距辅助线改为真正镂空: 擦除用不透明色, 去掉滑条与橙色环带之间的黄色残底
// 反馈: 「把辅助线改成当前放置note的预览也显示辅助线（并在辅助线界面中提供当前放置note的预览的辅助线开关）」
//       「辅助线的滑条周围填满黄色去掉，只保留橙色显示间距辅助线，不要天满辅助线与滑条之间的区域」
// 运行: npm run build 后 node verifier/v702/check.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A) 源码: 预览辅助线开关 + 不透明擦除镂空');
{
  const store = read('src/osu/store.ts');
  assert(/geoPreview = true;/.test(store) && /setGeoPreview\(b: boolean\)/.test(store), 'store: geoPreview 默认开 + setGeoPreview');
  const panel = read('src/components/GeoSnapPanel.tsx');
  assert(/data-geo-toggle="geoPreview"/.test(panel) && /store\.setGeoPreview\(!store\.geoPreview\)/.test(panel), '辅助线面板: 预览辅助线开关 data-geo-toggle="geoPreview"');
  const canvas = read('src/components/EditorCanvas.tsx');
  assert(/let placedPreviewObjs: HitObject\[\] = \[\];/.test(canvas) && /placedPreviewObjs = ghosts;/.test(canvas), 'EditorCanvas: 每帧保存当前放置幽灵物件');
  assert(/store\.geoEnabled && store\.geoPreview\) helperSources\.push\(\.\.\.placedPreviewObjs\.filter\(o => o\.type === 'slider'\)\)/.test(canvas), '几何辅助线来源追加当前滑条预览 (geoPreview 开)');
  assert(/if \(store\.geoPreview\) distSources\.push\(\.\.\.placedPreviewObjs\.filter\(o => o\.type === 'circle' \|\| o\.type === 'slider'\)\)/.test(canvas), '间距辅助线来源追加当前圆圈/滑条预览 (geoPreview 开)');
  const ui = read('src/i18n/dicts/zh-CN/geo.ts');
  assert(/geo\.preview_name/.test(ui) && /geo\.preview_desc/.test(ui), 'zh-CN: 预览辅助线开关文案');
  const rn = read('src/osu/renderer.ts');
  const i = rn.indexOf('export function drawDistanceGuideRing');
  const body = rn.slice(i, i + 1800);
  assert(/og\.strokeStyle = style;\s*trace\(distR \* 2 \+ w\);\s*og\.globalCompositeOperation = 'destination-out';\s*\/\/ v702:[^\n]*\n\s*og\.strokeStyle = '#000';\s*trace\(Math\.max\(0\.001, distR \* 2 - w\)\);/.test(body),
    'v702: destination-out 内描边改用不透明 #000, 内部完全擦除 (不再残留 20% 黄色半透明底)');
  assert(/og\.strokeStyle = style;/.test(body) && /trace\(distR \* 2 \+ w\)/.test(body), '外描边仍使用调用方橙色 style');
}

{
  const PORT = 9702;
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
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 800)); };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900)); return r.result?.result?.value; };
    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(400);
    await evalJs(`(() => {
      window.__cv = () => [...document.querySelectorAll('canvas')].find(c => c.className.includes('cursor-crosshair'));
      window.__pixelAt = (ox, oy) => { const c = window.__cv(); const g = c.getContext('2d'); const pt = window.__osuToCanvas(ox, oy); const d = g.getImageData(Math.round(pt.x), Math.round(pt.y), 1, 1).data; return [...d]; };
      window.__orangeCount = (ox, oy, r) => { const c = window.__cv(); const g = c.getContext('2d'); const pt = window.__osuToCanvas(ox, oy); const x = Math.round(pt.x), y = Math.round(pt.y); const n = r || 8; const d = g.getImageData(x - n, y - n, n * 2 + 1, n * 2 + 1).data; let k = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 80 && d[i] > 120 && d[i + 1] > 80 && d[i + 1] < 230 && d[i + 2] < 130) k++; } return k; };
      window.__redCount = (ox, oy, r) => { const c = window.__cv(); const g = c.getContext('2d'); const pt = window.__osuToCanvas(ox, oy); const x = Math.round(pt.x), y = Math.round(pt.y); const n = r || 8; const d = g.getImageData(x - n, y - n, n * 2 + 1, n * 2 + 1).data; let k = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 80 && d[i] > 150 && d[i + 1] < 120 && d[i + 2] < 120) k++; } return k; };
      return 'helpers';
    })()`);
    const mouseMove = async (ox, oy) => { const p = await evalJs(`window.__osuToClient(${ox}, ${oy})`); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); };
    const waitGhost = async (type) => { for (let i = 0; i < 20; i++) { await sleep(200); const g = await evalJs(`window.__placeGhost`); if (Array.isArray(g) && g[0]?.type === type) return g; } return null; };

    console.log('== B) 当前放置圆圈预览: 间距辅助线跟随 preview; 面板开关控制');
    await evalJs(`(() => {
      const s = window.__osuStore; const base = s.beatmap; const red = base.timingPoints.find(p => p.uninherited); const time = Math.round(red.time + red.beatLength * 8);
      s.pause(); s.beatSnap = 4; s.distanceLock = false; s.gridSnap = false; s.setObjectSnapEnabled(false);
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [], difficulty: { ...base.difficulty, cs: 4 } }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.seek(time); s.clearSelection(); s.setSelectedNodes([]);
      s.setGeoEnabled(true); s.setGeoScope('selection'); s.setGeoFlag('geoDist', true); s.setGeoFlag('geoCenter', false); s.setGeoFlag('geoCircle', false); s.setGeoFlag('geoLines', false); s.setGeoDistValue(40); s.setGeoPreview(true);
      s.tool = 'circle'; s.emit(); return 'ready';
    })()`);
    await sleep(350);
    await mouseMove(400, 300);
    let gh = await waitGhost('circle');
    if (!gh) { await mouseMove(401, 301); gh = await waitGhost('circle'); }
    assert(!!gh && gh[0].x === 400 && gh[0].y === 300, `放置预览 circle 位于 (400,300) (${JSON.stringify(gh?.[0])})`);
    const cs = await evalJs(`window.__osuStore.beatmap.difficulty.cs`);
    const distR = (54.4 - 4.48 * cs) + 40;
    const ringCount = async () => evalJs(`window.__orangeCount(${gh[0].x} + ${distR}, ${gh[0].y}, 12)`);
    const ring1 = await ringCount();
    assert(ring1 > 20, `geoPreview=true: 当前放置圆圈预览出现橙色间距辅助线 (${ring1} 个橙色像素)`);
    assert(await evalJs(`window.__osuStore.geoPreview`) === true, 'geoPreview 默认开启');
    // 面板开关实际点击
    assert(await evalJs(`!!document.querySelector('[data-geo-toggle="geoPreview"]')`) === false, '面板尚未打开时无开关节点');
    await evalJs(`window.__osuStore.setGeoPanelOpen(true); 'panel'`); await sleep(300);
    const toggleUi = await evalJs(`(() => { const el = document.querySelector('[data-geo-toggle="geoPreview"]'); return { exists: !!el, row: document.querySelector('[data-geo-row="geoPreview"]')?.innerText ?? '' }; })()`);
    assert(toggleUi.exists && /Placement Preview/.test(toggleUi.row), `辅助线面板有预览辅助线开关 (${JSON.stringify(toggleUi.row.slice(0, 100))})`);
    await evalJs(`document.querySelector('[data-geo-toggle="geoPreview"]').click()`); await sleep(450);
    assert(await evalJs(`window.__osuStore.geoPreview`) === false, '点击面板开关 → geoPreview=false');
    const ring0 = await ringCount();
    assert(ring0 === 0, `geoPreview=false: 放置圆圈预览的橙色辅助线消失 (${ring0} 个橙色像素)`);
    await evalJs(`document.querySelector('[data-geo-toggle="geoPreview"]').click()`); await sleep(450);
    assert(await evalJs(`window.__osuStore.geoPreview`) === true, '再点面板开关 → geoPreview=true');
    const ring2 = await ringCount();
    assert(ring2 > 20, `geoPreview=true: 橙色辅助线恢复 (${ring2} 个橙色像素)`);
    await evalJs(`window.__osuStore.setGeoPanelOpen(false); 'closed'`); await sleep(150);

    console.log('== C) 当前放置滑条预览: 几何辅助线 (红虚线) 跟随; 预览开关关闭隐藏');
    await evalJs(`(() => { const s = window.__osuStore; s.setGeoFlag('geoDist', false); s.setGeoFlag('geoLines', true); s.setGeoFlag('geoCircle', false); s.setGeoFlag('geoCenter', false); s.setGeoPreview(true); s.tool = 'slider'; s.pendingSlider = [{ x: 150, y: 200, redAnchor: false }]; s.pendingCursor = null; s.emit(); return 'pending'; })()`);
    await mouseMove(300, 200);
    let gh2 = await waitGhost('slider');
    if (!gh2) { await mouseMove(301, 200); gh2 = await waitGhost('slider'); }
    assert(!!gh2 && gh2[0].curveType === 'L', `放置预览 slider 生成 L 幽灵 (${JSON.stringify(gh2?.[0])})`);
    const redScan = async () => { const vals = []; for (const x of [30, 60, 90, 120, 330, 350, 380, 420, 450]) vals.push(await evalJs(`window.__redCount(${x}, 200, 7)`)); return vals; };
    const redOn = await redScan();
    assert(redOn.reduce((a, b) => a + b, 0) > 10, `geoLines=true: 当前滑条预览显示红色几何辅助延伸线 (扫描 ${redOn.join(',')})`);
    const orangeOn = await evalJs(`window.__orangeCount(300, 300, 12)`);
    assert(orangeOn === 0, 'geoDist=false: 滑条预览不显示间距线');
    await evalJs(`window.__osuStore.setGeoPreview(false); window.__osuStore.emitSelection(); 'off'`); await sleep(450);
    const redOff = await redScan();
    assert(redOff.reduce((a, b) => a + b, 0) === 0, `geoPreview=false: 滑条预览的红色辅助延伸线消失 (${redOff.join(',')})`);

    console.log('== D) 滑条间距辅助线: 橙色环带保留, 环带与滑条之间的黄色填充消失');
    await evalJs(`(() => { const s = window.__osuStore; const base = s.beatmap; const red = base.timingPoints.find(p => p.uninherited); const time = Math.round(red.time + red.beatLength * 8);
      s.pause(); s.setObjectSnapEnabled(true); s.tool = 'select'; s.pendingSlider = []; s.pendingCursor = null;
      s.setGeoEnabled(true); s.setGeoPreview(false); s.setGeoScope('all'); s.setGeoFlag('geoLines', false); s.setGeoFlag('geoCircle', false); s.setGeoFlag('geoCenter', false); s.setGeoFlag('geoDist', false); s.setGeoDistValue(40);
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [{ id: 702001, type: 'slider', x: 150, y: 192, time, curveType: 'L', curvePoints: [{ x: 350, y: 192 }], slides: 1, length: 200, newCombo: false, comboSkip: 0, hitSound: 0 }], difficulty: { ...base.difficulty, cs: 4 } }, s.audioUrl);
      s.pause(); s.seek(time); s.clearSelection(); s.setSelectedNodes([]); s.gridType = 'none'; s.emit(); return 'ready';
    })()`);
    await sleep(500);
    const basePix = await evalJs(`({ p60: window.__pixelAt(250, 132), p70: window.__pixelAt(250, 122), ring: window.__orangeCount(250, 115.52, 8), bg: window.__pixelAt(250, 60) })`);
    assert(basePix.ring === 0 && basePix.p60[0] === 17 && basePix.p60[1] === 17 && basePix.p60[2] === 22, `geoDist 关: 滑条外 60px 处为纯背景 (${JSON.stringify(basePix.p60)}); 无环带`);
    await evalJs(`window.__osuStore.setGeoFlag('geoDist', true); window.__osuStore.emitSelection(); 'on'`);
    await sleep(500);
    const onPix = await evalJs(`({ p60: window.__pixelAt(250, 132), p70: window.__pixelAt(250, 122), ring: window.__orangeCount(250, 115.52, 8), bg: window.__pixelAt(250, 60) })`);
    assert(onPix.ring > 20, `geoDist 开: 滑条外距离 ${distR}px 处出现橙色环带 (${onPix.ring} 个橙色像素)`);
    const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
    assert(same(onPix.p60, basePix.p60) && same(onPix.p70, basePix.p70), `v702: 环带内/滑条与橙线之间完全透明无黄色残底 (p60 ${JSON.stringify(onPix.p60)}, p70 ${JSON.stringify(onPix.p70)}, 与关闭时背景一致)`);
    assert(!(onPix.p60[0] > onPix.p60[2] + 8 || onPix.p70[0] > onPix.p70[2] + 8), '环带与滑条之间没有黄色/橙色加亮');
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 900));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V702_FAILED: ${failures} 处失败` : '\nVERIFIER_V702_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
