// v723: 插入图形后解锁 Alt 选区; 圆弧改为过 A / 中间红点 M / B 的三点圆弧
// 反馈: 「alt+點選會鎖定滑條點平行移動 應該在插入圖形時解鎖」
//       「圓弧中間的紅點還是不能拖動 (拖動後可以調整圓弧大小 不要強制2紅點距離作為直徑)」
// 运行: node verifier/v723/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 723, `package: 0.1.4 + osuMapEditorBuild ≥ 723 (实际 ${pkg.osuMapEditorBuild})`);

  const sg = read('src/osu/convert/shapeGen.ts');
  assert(/export function semicircleMidPoint\(a: Vec2, b: Vec2, direction: ShapeDirection\): Vec2/.test(sg),
    'shapeGen: 导出 semicircleMidPoint (默认半圆弧顶点 M)');
  assert(/export function threePointArcPoints\(a: Vec2, middle: Vec2, b: Vec2\): Vec2\[\]/.test(sg),
    'shapeGen: 导出 threePointArcPoints (过 A/M/B 三点的正圆弧)');
  assert(/export interface ShapeGenTwoAnchorOptions[\s\S]{0,200}arcMid\?: Vec2/.test(sg),
    'shapeGen: 导出 ShapeGenTwoAnchorOptions.arcMid');
  assert(/export function generateShapeBetweenAnchors\(o: HitObject, firstIndex: number, secondIndex: number, params: ShapeGenParams, opts: ShapeGenTwoAnchorOptions = \{\}\): ShapeGenResult/.test(sg),
    'shapeGen: generateShapeBetweenAnchors 增加可选 opts (旧 4 参调用兼容)');
  assert(/params\.kind === 'arc' && opts\.arcMid[\s\S]{0,140}span = threePointArcPoints\(a, opts\.arcMid, b\)/.test(sg),
    'shapeGen: 圆弧分支传 opts.arcMid 时改用 threePointArcPoints');
  assert(/Math\.abs\(d\) < 1e-9[\s\S]{0,260}segmentsToPoints/.test(sg) && /A、M、B 共线时退化为/.test(sg),
    'shapeGen: A/M/B 共线退化为 A→M→B 直线');

  const dlg = read('src/components/convert/ShapeGenDialog.tsx');
  assert(/let target: \{ id: number; indices: number\[\] \} \| null = null;[\s\S]{0,300}store\.selectedNodes\.size === 1[\s\S]{0,220}store\.selectedNodes\.entries\(\)/.test(dlg),
    'ShapeGenDialog (v727): 实时读取 store.selectedNodes 计算 A/B (每次渲染重算)');
  assert(!/useState<\{ id: number; indices: number\[\] \} \| null>/.test(dlg) && !/useEffect\(\(\) => \{\s*if \(store\.selectedNodes\.size\) store\.clearNodeSelection\(\);\s*\}, \[\]\);/.test(dlg),
    'ShapeGenDialog (v727): 不再固定目标, 打开时不再清空 Alt 节点选区');
  assert(/const \[arcRel, setArcRel\] = useState<\{ u: number; v: number \}>\(\(\) => \(\{\s*u: 0\.5, v: \(params\.direction === -1 \? -1 : 1\) \* 0\.5,/.test(dlg),
    'ShapeGenDialog: 圆弧中点默认位于半圆顶点 (u=0.5, v=±0.5)');
  assert(/generateShapeBetweenAnchors\(slider, firstIdx, secondIdx, params, \{\s*arcMid: arcMidX !== null && arcMidY !== null \? \{ x: arcMidX, y: arcMidY \} : undefined,\s*\}\)/.test(dlg),
    'ShapeGenDialog: 圆弧预览把拖动后的 M 传给 generateShapeBetweenAnchors');
  assert(/\[bm, slider, firstIdx, secondIdx, params, sourceSig, arcMidX, arcMidY\]/.test(dlg),
    'ShapeGenDialog: result useMemo 依赖拖动后的 M');
  assert(!/generateShapeAfterNode\(/.test(dlg),
    'ShapeGenDialog: 不再走旧单点/手动半径分支');
  assert(/data-shape-arc-handle/.test(dlg) && /data-arc-mid-x=\{arcMidPoint!\.x\}/.test(dlg) && /data-arc-mid-y=\{arcMidPoint!\.y\}/.test(dlg),
    'ShapeGenDialog: 预览中间红点手柄带 data-shape-arc-handle 与 M 坐标');
  assert(/className="fixed z-\[60\][^"]*"/.test(dlg) && /onPointerDown=\{arcHandleDown\}/.test(dlg)
    && /onPointerMove=\{arcHandleMove\}/.test(dlg) && /onPointerUp=\{arcHandleUp\}/.test(dlg),
    'ShapeGenDialog: 手柄固定定位在画布之上并处理 pointer 拖拽');
  assert(/setPointerCapture\(e\.pointerId\)/.test(dlg) && /clientToOsu\(\{ clientX: e\.clientX, clientY: e\.clientY \}, rect\)/.test(dlg)
    && /setArcRel\(\{[\s\S]{0,160}u: \(\(mx - aPoint\.x\) \* dx \+ \(my - aPoint\.y\) \* dy\) \/ len2,/.test(dlg),
    'ShapeGenDialog: 手柄拖拽用 clientToOsu 换回 osu 坐标并更新 arcRel (u/v)');
  assert(/zoom: 1 \/ uiZoom\(\)/.test(dlg) && /uiZoom, zoomRect/.test(dlg),
    'ShapeGenDialog: 手柄自身 zoom = 1/uiZoom 抵消全局缩放, 与画布视觉 client 坐标对齐');
  assert(/setArcRel\(r => \(\{ u: r\.u, v: -r\.v \}\)\)/.test(dlg),
    'ShapeGenDialog: 切换 Turn 时把当前弧中点镜像到另一侧');
  assert(/store\.clearNodeSelection\(\);\s*\/\/ v723: 应用前先解锁 Alt 选区\s*store\.applyConversion\(\[slider\.id\], \[result\.object\]\);\s*store\.clearNodeSelection\(\);/.test(dlg),
    'ShapeGenDialog: 应用前、应用后都清空节点选区 (插入图形后解锁)');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  for (const [key, text] of [
    ['convert.shape_arc', '正圆弧 (可拖动中点调整弧度)'],
    ['convert.shape_edge_as_diameter', '= 初始半圆直径 (半径 {r} px；拖动中间红点可调整)'],
    ['convert.shape_arc_mid_hint', '拖动中间的红点调整圆弧大小'],
  ]) {
    assert(zh.includes(`'${key}': '${text}'`), `zh-CN 文案 ${key}`);
  }
  assert(/shape_arc_hint[\s\S]{0,300}拖动圆弧中间的红点可改变圆弧大小\/弧度/.test(zh),
    'zh-CN shape_arc_hint 说明可拖动中间红点调整弧度');

  const ae = read('src/osu/convert/arcEdit.ts');
  for (const fn of ['findArcDragContext', 'refitArcSpan', 'isArcMidSelection']) {
    assert(new RegExp(`export function ${fn}\\(`).test(ae), `arcEdit: 导出 ${fn}`);
  }
  assert(/threePointArcPoints\(l\.p, m, r\.p\)/.test(ae) && /gen\.every\(\(p, i\) => p\.x === actual\[i\]!\.x && p\.y === actual\[i\]!\.y\)/.test(ae),
    'arcEdit: 只有路径与 threePointArcPoints(A, M, B) 生成结果完全一致才识别为圆弧段');
  assert(/const finalPts: Vec2\[\] = \[\.\.\.ctx\.prefix, \.\.\.span\.slice\(1\), \.\.\.ctx\.suffix\.slice\(1\)\];/.test(ae) && /o\.curvePoints = finalPts\.slice\(1\)/.test(ae),
    'arcEdit: 重构 = 固定前缀 + 新三点圆弧 + 固定后缀, 原地写回滑条');
  const nda = read('src/osu/nodeDragApply.ts');
  assert(/import \{ refitArcSpan, type ArcDragContext \}/.test(nda) && /refitArcSpan\(o, nmd\.arc, \{ x: Math\.round\(sp\.x\), y: Math\.round\(sp\.y\) \}\)/.test(nda)
    && /if \(nd\.arc\) \{\s*if \(refitArcSpan\(o, nd\.arc, \{ x: nx, y: ny \}\)\)/.test(nda),
    'nodeDragApply: 整组/单点两种节点拖拽在 M 圆弧上按 A/新M/B 重构');
  const ec = read('src/components/EditorCanvas.tsx');
  assert(/arc: findArcDragContext\(so, hitIdx\)/.test(ec) && /isArcMidSelection\(ctx, sel\.keys\(\)\)/.test(ec) && /arc,/.test(ec),
    'EditorCanvas: 节点拖拽开始时捕获圆弧上下文 (仅选区恰为 M 红锚点组)');
}

console.log('== B) 纯函数几何');
{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v723/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 打开即解锁 Alt 选区 / 预览红点拖拽 / 应用后 M 拖拽保持圆弧');
{
  const PORT = 9723;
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
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 500));
    };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    const mouseDrag = async (p0, p1, steps = 8) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p0.x, y: p0.y, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t, button: 'left', buttons: 1 });
        await sleep(24);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p1.x, y: p1.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(200);
    };
    const clickAt = async p => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(180);
    };
    await send('Runtime.enable');
    // v723: 缩到 1600×900 让全局 uiZoom < 1, 验证红点手柄在缩放下的视觉定位
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(600);
    const viewport = await evalJs(`({ w: window.innerWidth, h: window.innerHeight, z: Math.max(0.6, Math.min(1, Math.min(window.innerWidth / 2560, window.innerHeight / 1440))) })`);
    assert(viewport.z < 1, `测试视口 ${viewport.w}×${viewport.h}, uiZoom=${viewport.z.toFixed(3)} < 1`);
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(350);

    // 源 L 滑条 (100,120)→(160,120)→(220,120)→(280,120); 用 Alt 点选两个锚点 (下标 0 与 2) 后打开插入图形
    await evalJs(`(() => {
      const s = window.__osuStore, base = s.beatmap, red = base.timingPoints.find(p => p.uninherited);
      const time = Math.round(red.time + red.beatLength * 8);
      window.__v723 = { time, red };
      s.load({ ...base, timingPoints: [{ ...red }], hitObjects: [
        { id: 723101, type: 'slider', x: 100, y: 120, time, newCombo: false, comboSkip: 0, hitSound: 0, curveType: 'L',
          curvePoints: [{ x: 160, y: 120 }, { x: 220, y: 120 }, { x: 280, y: 120 }], slides: 1, length: 180 },
      ] }, s.audioUrl);
      s.pause(); s.tool = 'select'; s.gridType = 'none'; s.setGeoEnabled(false); s.seek(time); s.select([723101]);
      s.setSelectedNodes([[723101, 0], [723101, 2]]);
      s.openConversion('shapeGen');
    })()`);
    await sleep(400);
    const opened = await evalJs(`(() => {
      const s = window.__osuStore, el = document.querySelector('[data-dialog="shapeGen"]');
      const h = document.querySelector('[data-shape-arc-handle]');
      const pv = s.conversionPreview?.objects?.[0] ?? null;
      const pts = pv ? [{ x: pv.x, y: pv.y }, ...(pv.curvePoints ?? [])] : [];
      const r = h?.getBoundingClientRect();
      const hc = h ? { x: Number(h.getAttribute('data-arc-mid-x')), y: Number(h.getAttribute('data-arc-mid-y')) } : null;
      return {
        count: el?.querySelector('[data-conv="shape-anchor-count"]')?.textContent ?? '',
        nodes: s.nodeSelectionCount, previewLen: pv?.length ?? null, pts,
        handle: h ? { cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, w: r.width, x: hc.x, y: hc.y, client: window.__osuToClient(hc.x, hc.y) } : null,
        source: { id: s.beatmap.hitObjects[0].id, curveType: s.beatmap.hitObjects[0].curveType, n: s.beatmap.hitObjects[0].curvePoints?.length ?? 0 },
      };
    })()`);
    assert(opened.count.includes('2 / 2') && opened.previewLen !== null, `弹窗捕获 Alt 选中的 2/2 锚点并生成预览 (${opened.count})`);
    assert(opened.nodes === 2, `打开弹窗保留 Alt 节点选区 (当前 ${opened.nodes} 个选中下标)`);
    assert(opened.handle && Math.abs(opened.handle.x - 160) < 0.01 && Math.abs(opened.handle.y - 60) < 0.01,
      `默认圆弧中间红点 M=(160,60) (实际 ${opened.handle?.x?.toFixed(2)},${opened.handle?.y?.toFixed(2)})`);
    assert(opened.handle && Math.hypot(opened.handle.cx - opened.handle.client.x, opened.handle.cy - opened.handle.client.y) < 3,
      `红点手柄视觉位置与画布坐标一致 (偏差 ${opened.handle ? Math.hypot(opened.handle.cx - opened.handle.client.x, opened.handle.cy - opened.handle.client.y).toFixed(2) : '?'}px, zoom=${await evalJs('window.innerWidth + "x" + window.innerHeight')})`);
    assert(opened.previewLen !== null && near(opened.previewLen, Math.PI * 60 + 60, 1.2),
      `默认 AB 直径半圆弧预览总长 ≈ π×60+60 = 248.50 (实际 ${opened.previewLen?.toFixed(2)})`);

    // v727: 窗口保持打开, 直接改选区 → 预览与 A/B 立即跟随 (无需重开)
    await evalJs(`window.__osuStore.setSelectedNodes([[723101, 0], [723101, 1]])`);
    await sleep(220);
    const liveChanged = await evalJs(`(() => {
      const s = window.__osuStore, el = document.querySelector('[data-dialog="shapeGen"]');
      const pv = s.conversionPreview?.objects?.[0] ?? null;
      return { count: el?.querySelector('[data-conv="shape-anchor-count"]')?.textContent ?? '', nodes: s.nodeSelectionCount,
        previewLen: pv?.length ?? null, handle: document.querySelector('[data-shape-arc-handle]')?.getAttribute('data-arc-mid-y') ?? null };
    })()`);
    assert(liveChanged.count.includes('2 / 2') && liveChanged.nodes === 2 && liveChanged.previewLen !== null
      && Math.abs(liveChanged.previewLen - opened.previewLen) > 10,
      `窗口不重开, 选区改为相邻两锚点后预览立即变化 (${opened.previewLen?.toFixed(2)} → ${liveChanged.previewLen?.toFixed(2)})`);
    await evalJs(`window.__osuStore.setSelectedNodes([[723101, 0], [723101, 2]])`);
    await sleep(220);

    // 真实鼠标拖动预览红点: (160,60) → (160,90), 向 AB 靠近 → 圆弧变浅
    const dragFrom = { x: opened.handle.cx, y: opened.handle.cy };
    const dragTo = await evalJs(`window.__osuToClient(160, 90)`);
    await mouseDrag(dragFrom, dragTo, 8);
    await sleep(180);
    const previewDragged = await evalJs(`(() => {
      const s = window.__osuStore, h = document.querySelector('[data-shape-arc-handle]');
      const pv = s.conversionPreview?.objects?.[0] ?? null;
      const src = s.beatmap.hitObjects[0];
      const pts = pv ? [{ x: pv.x, y: pv.y }, ...(pv.curvePoints ?? [])] : [];
      const same = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.01;
      const m = { x: Number(h?.getAttribute('data-arc-mid-x')), y: Number(h?.getAttribute('data-arc-mid-y')) };
      return { handle: !!h, m, previewLen: pv?.length ?? null,
        mCount: pts.filter(p => same(p, m)).length,
        hasA: pts.some(p => same(p, { x: 100, y: 120 })), hasB: pts.some(p => same(p, { x: 220, y: 120 })),
        nodes: s.nodeSelectionCount, src: { id: src.id, curveType: src.curveType, n: src.curvePoints?.length ?? 0 } };
    })()`);
    assert(previewDragged.handle && Math.abs(previewDragged.m.x - 160) < 3 && previewDragged.m.y > 84 && previewDragged.m.y < 96,
      `真实拖动预览中间红点: (160,60) → (${previewDragged.m.x.toFixed(1)},${previewDragged.m.y.toFixed(1)})`);
    assert(previewDragged.previewLen !== null && opened.previewLen !== null && previewDragged.previewLen < opened.previewLen - 20,
      `拖动红点向 AB 靠近: 圆弧变浅, 预览长度 ${opened.previewLen?.toFixed(2)} → ${previewDragged.previewLen?.toFixed(2)}`);
    assert(previewDragged.mCount === 2 && previewDragged.hasA && previewDragged.hasB, '预览经过新的 M 红锚点重复对, A/B 保持不动');
    assert(previewDragged.nodes === 2 && previewDragged.src.id === opened.source.id && previewDragged.src.curveType === opened.source.curveType && previewDragged.src.n === opened.source.n,
      '预览拖动不改源滑条, 原 Alt 选区保持');

    // 应用: 结果应使用拖动后的 M; 应用后选区清空, 窗口关闭
    const applyPt = await evalJs(`(() => { const r = document.querySelector('[data-dialog="shapeGen"] [data-conv="apply"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await clickAt(applyPt);
    await sleep(400);
    // 页面内评估: 结果滑条 A→B 圆弧段采样点到「过 A/中间红锚点/B 的圆」的最大径向误差
    await evalJs(`(() => {
      window.__arcCheck723 = (A, B) => {
        const s = window.__osuStore, o = s.beatmap.hitObjects[0];
        const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? []).map(p => ({ x: p.x, y: p.y }))];
        const eq = (p, q) => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
        const aIdx = pts.findIndex(p => eq(p, A));
        let bIdx = -1;
        for (let i = aIdx + 1; i < pts.length; i++) if (eq(pts[i], B)) { bIdx = i; break; }
        if (aIdx < 0 || bIdx < 0) return { ok: false, why: 'anchors' };
        let mIdx = -1;
        for (let i = aIdx + 1; i + 1 < bIdx; i++) if (Math.hypot(pts[i].x - pts[i + 1].x, pts[i].y - pts[i + 1].y) < 1e-6) { mIdx = i; break; }
        if (mIdx < 0) return { ok: false, why: 'mid' };
        const M = pts[mIdx];
        const d = 2 * (A.x * (M.y - B.y) + M.x * (B.y - A.y) + B.x * (A.y - M.y));
        const a2 = A.x * A.x + A.y * A.y, m2 = M.x * M.x + M.y * M.y, b2 = B.x * B.x + B.y * B.y;
        const cx = (a2 * (M.y - B.y) + m2 * (B.y - A.y) + b2 * (A.y - M.y)) / d;
        const cy = (a2 * (B.x - M.x) + m2 * (A.x - B.x) + b2 * (M.x - A.x)) / d;
        const R = Math.hypot(A.x - cx, A.y - cy);
        const arc = pts.slice(aIdx, bIdx + 1);
        if (arc.length < 8 || arc.length % 4 !== 0) return { ok: false, why: 'arcLen', arcN: arc.length, pts };
        let maxErr = 0;
        for (let k = 0; k + 3 < arc.length; k += 4) {
          const q = arc.slice(k, k + 4);
          for (let j = 0; j <= 20; j++) {
            const t = j / 20, u = 1 - t;
            const x = u * u * u * q[0].x + 3 * u * u * t * q[1].x + 3 * u * t * t * q[2].x + t * t * t * q[3].x;
            const y = u * u * u * q[0].y + 3 * u * u * t * q[1].y + 3 * u * t * t * q[2].y + t * t * t * q[3].y;
            maxErr = Math.max(maxErr, Math.abs(Math.hypot(x - cx, y - cy) - R));
          }
        }
        const hasPair = q => { for (let i = 0; i + 1 < pts.length; i++) if (Math.hypot(pts[i].x - q.x, pts[i].y - q.y) < 1e-6 && Math.hypot(pts[i + 1].x - q.x, pts[i + 1].y - q.y) < 1e-6) return true; return false; };
        return { ok: true, m: M, segs: arc.length / 4, arcN: arc.length, maxErr, totalN: pts.length, len: o.length, pts,
          hasA: hasPair(A), hasB: hasPair(B), suffix: pts.slice(bIdx + 1) };
      };
    })()`);
    const applied = await evalJs(`(() => {
      const s = window.__osuStore, o = s.beatmap.hitObjects[0];
      return { n: s.beatmap.hitObjects.length, id: o?.id, len: o?.length, nodes: s.nodeSelectionCount, dialog: s.conversionDialog,
        handle: !!document.querySelector('[data-shape-arc-handle]'), selected: [...s.selected] };
    })()`);
    assert(applied.n === 1 && applied.id !== 723101 && applied.dialog === null && applied.nodes === 0 && !applied.handle && applied.selected.includes(applied.id),
      `应用后替换为新滑条, 关闭窗口并保持选区解锁 (nodes=${applied.nodes})`);
    assert(applied.len !== null && opened.previewLen !== null && previewDragged.previewLen !== null && Math.abs(applied.len - previewDragged.previewLen) < 0.05,
      `应用结果使用拖动后的圆弧: 长度 ${applied.len?.toFixed(2)} = 预览 ${previewDragged.previewLen?.toFixed(2)}`);
    const hasPointAt = (pts, q, eps = 0.01) => !!pts && pts.some(p => Math.hypot(p.x - q.x, p.y - q.y) < eps);
    const hasPairAt = (pts, q, eps = 2) => { for (let i = 0; i + 1 < pts.length; i++) if (Math.hypot(pts[i].x - q.x, pts[i].y - q.y) < eps && Math.hypot(pts[i + 1].x - q.x, pts[i + 1].y - q.y) < eps) return true; return false; };
    let arcState = await evalJs(`window.__arcCheck723({ x: 100, y: 120 }, { x: 220, y: 120 })`);
    assert(arcState.ok && arcState.maxErr < 0.6, `应用结果 A→B 圆弧采样点在同一圆上 (最大径向误差 ${arcState.maxErr?.toFixed(4)}px, ${arcState.segs} 段)`);
    assert(arcState.ok && hasPointAt(arcState.pts, { x: 100, y: 120 }) && hasPointAt(arcState.pts, { x: 220, y: 120 }) && arcState.pts.some(p => Math.hypot(p.x - previewDragged.m.x, p.y - previewDragged.m.y) < 0.01)
      && arcState.suffix.some(p => Math.abs(p.x - 280) < 0.01 && Math.abs(p.y - 120) < 0.01),
      '应用结果含 A/B 红锚点、拖动后的 M 红锚点与后缀 (280,120)');

    // 应用后真实拖动 M (向上拉远 90 → 45): M 拖动后按 A/新M/B 重算, 圆弧变大并自动增段, A/B/后缀不动
    const midClient = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0];
      const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
      const i = pts.findIndex((p, k) => k < pts.length - 1 && Math.hypot(p.x - pts[k + 1].x, p.y - pts[k + 1].y) < 1e-6);
      return window.__osuToClient(pts[i].x, pts[i].y); })()`);
    const toFar = await evalJs(`window.__osuToClient(160, 45)`);
    await mouseDrag(midClient, toFar, 10);
    arcState = await evalJs(`window.__arcCheck723({ x: 100, y: 120 }, { x: 220, y: 120 })`);
    const farState = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0];
      return { nodes: s.nodeSelectionCount, sel: [...s.selected], len: o.length, id: o.id }; })()`);
    assert(arcState.ok && hasPairAt(arcState.pts, { x: 160, y: 45 }), `应用后拖动中间红锚点: M 移到 (160,45) (${arcState.ok ? 'ok' : arcState.why})`);
    assert(arcState.ok && arcState.segs === 4 && arcState.maxErr < 0.6, `M 拉远成 >180° 大弧: 自动拆成 4 段且采样点保持在同一圆上 (最大误差 ${arcState.maxErr?.toFixed(4)}px)`);
    assert(arcState.ok && hasPointAt(arcState.pts, { x: 100, y: 120 }) && hasPointAt(arcState.pts, { x: 220, y: 120 }) && arcState.suffix.some(p => Math.abs(p.x - 280) < 0.01 && Math.abs(p.y - 120) < 0.01),
      '拖动 M 调整圆弧时 A/B 红锚点与后缀 (280,120) 不动 (没有整组平行移动)');
    assert(farState.nodes > 0 && farState.sel.includes(farState.id) && farState.len !== applied.len, '拖动后仍是同一结果滑条, 节点选区与长度已刷新');

    // 第二次拖动 M (45 → 100, 已选中的 M 走整组拖拽通道): 圆弧变浅并恢复 2 段, 仍保持正圆弧
    const fromFar = await evalJs(`(() => { const s = window.__osuStore, o = s.beatmap.hitObjects[0];
      const pts = [{ x: o.x, y: o.y }, ...(o.curvePoints ?? [])];
      let idx = -1; for (let i = 0; i + 1 < pts.length; i++) if (Math.abs(pts[i].x - 160) < 2 && Math.abs(pts[i].y - 45) < 2 && Math.hypot(pts[i].x - pts[i + 1].x, pts[i].y - pts[i + 1].y) < 1e-6) { idx = i; break; }
      return idx >= 0 ? window.__osuToClient(pts[idx].x, pts[idx].y) : null; })()`);
    const toShallow = await evalJs(`window.__osuToClient(160, 100)`);
    await mouseDrag(fromFar, toShallow, 10);
    arcState = await evalJs(`window.__arcCheck723({ x: 100, y: 120 }, { x: 220, y: 120 })`);
    assert(arcState.ok && hasPairAt(arcState.pts, { x: 160, y: 100 }), `再次拖动 M (已选中, 整组通道) → (160,100) (${arcState.ok ? 'ok' : arcState.why})`);
    assert(arcState.ok && arcState.segs === 2 && arcState.maxErr < 0.6, `拖回浅弧恢复 2 段正圆弧 (最大误差 ${arcState.maxErr?.toFixed(4)}px)`);
    assert(arcState.ok && hasPointAt(arcState.pts, { x: 100, y: 120 }) && hasPointAt(arcState.pts, { x: 220, y: 120 }) && arcState.suffix.some(p => Math.abs(p.x - 280) < 0.01 && Math.abs(p.y - 120) < 0.01),
      '第二次拖动后 A/B 红锚点与后缀仍在原位');

    assert(errors.length === 0, `隔离 Electron 无渲染异常 (${errors.slice(0, 2).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V723_FAILED: ${failures} 处失败` : '\nVERIFIER_V723_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
