// v718: stable 整数毫秒口径 + 时间轴/对齐/绿线/AiMod/备份预览/更新窗口 6 组反馈
// 运行: npm run build 后 node verifier/v718/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmpRoot = path.resolve(root, '..', '..', 'tmp');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const backupCore = await import(pathToFileURL(path.join(root, 'server/backupCore.mjs')).href);
const { performBackup } = backupCore;

console.log('== A: 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 718, `package: osuMapEditorBuild ≥ 718 (实际 ${pkg.osuMapEditorBuild})`);
  const st = read('src/osu/stableTime.ts');
  assert(/export function stableMs\(ms: number\): number/.test(st) && /return Math\.floor\(ms \+ 1e-6\)/.test(st), 'stableTime: 整数毫秒向下取整');
  assert(/export function normalizeStableTimes\(bm: Beatmap\): boolean/.test(st) && /p\.time \+= delta/.test(st)
    && !/o\.time \+= delta/.test(st) && !/o\.endTime \+= delta/.test(st),
    'stableTime (v722): 只归一化 timing 点, 不按 timing 点小数偏移改写物件/转盘终点');
  assert(/export function compareTimingPoints/.test(st) && /a\.uninherited \? -1 : 1/.test(st), 'stableTime: 同刻红线先于绿线');
  const parser = read('src/osu/parser.ts');
  assert(/normalizeStableTimes\(bm\)/.test(parser) && /const t = Math\.max\(0, stableMs\(ms\)\)/.test(parser), 'parser: 加载归一化 + stableTimestamp 向下取整');
  const te = read('src/osu/timingEdit.ts');
  assert(/const t = Math\.max\(0, stableMs\(ms\)\)/.test(te), 'formatMsTime: 毫秒向下取整 (stable 显示)');
  const inspector = read('src/components/Inspector.tsx');
  assert(/value=\{stableMs\(o\.time\)\}/.test(inspector) && /value=\{stableMs\(o\.endTime \?\? 0\)\}/.test(inspector), 'Inspector: 时间显示 stableMs');
  const ai = read('src/osu/aiMod.ts');
  assert(/stableMs\(o\.time\) !== stableMs\(alignedObjectTime/.test(ai) && /issue_duplicate_timing/.test(ai)
    && /g\.count > 1/.test(ai) && /stableMs\(p\.time\)\}:\$\{p\.uninherited \? 'r' : 'g'\}/.test(ai), 'AiMod: 4816 口径 + 同刻同类 timing 重复检查');
  const aiZh = read('src/i18n/dicts/zh-CN/aiMod.ts');
  assert(/'aiMod\.issue_duplicate_timing':/.test(aiZh), 'zh-CN: aiMod 重复 timing 文案');
  const align = read('src/osu/alignAll.ts');
  assert(/stableMs\(alignedObjectTime\(bm\.timingPoints, o\.time, OBJECT_ALIGN_DIVISOR\)\)/.test(align)
    && /if \(stableMs\(o\.time\) !== start\)/.test(align)
    && /stableMs\(o\.time\) !== stableMs\(alignedObjectTime/.test(align), 'alignAll: 物件起点检测/执行都按 stable 整数毫秒');
  assert(/export function migrateSliderHeadGreenLines/.test(align) && /bm\.timingPoints\.sort\(compareTimingPoints\)/.test(align)
    && /stableMs\(m\.oldTime\) === stableMs\(p\.time\)/.test(align), 'alignAll: 绿线迁移按同毫秒匹配并排到红线后');
  const tl = read('src/components/Timelines.tsx');
  assert(/return stableMs\(snapAcrossRedLine\(bm\.timingPoints, t, snapped\)\)/.test(tl), '时间轴吸附落点 = stable 整数毫秒');
  assert(/migrateSliderHeadGreenLines\(bm, movedSliders\)/.test(tl) && /o\.type === 'slider' && o\.time !== nt/.test(tl),
    '时间轴拖动滑条头: 迁移旧头绿线');
  assert(/matchesHotkeyWheel\(e, 'beat-snap-wheel'\)/.test(tl) && /nextBeatSnapDivisor\(cur, e\.deltaY < 0\)/.test(tl)
    && tl.indexOf("matchesHotkeyWheel(e, 'beat-snap-wheel')") < tl.indexOf("matchesHotkeyWheel(e, 'timeline-zoom-wheel')"),
    '物件时间轴: Ctrl+滚轮分支先于缩放并调整吸附细分');
  const hk = read('src/osu/hotkeys.ts');
  assert(/\{ id: 'beat-snap-wheel'[\s\S]{0,220}defaults: \['Ctrl\+Wheel'\]/.test(hk)
    && /\{ id: 'timeline-zoom-wheel'[\s\S]{0,220}defaults: \['Alt\+Wheel'\]/.test(hk), 'hotkeys: Ctrl+Wheel=beat-snap-wheel, 缩放仅 Alt+Wheel');
  const ec = read('src/components/EditorCanvas.tsx');
  assert(/matchesHotkeyWheel\(e, 'beat-snap-wheel'\)/.test(ec), 'EditorCanvas: Ctrl+滚轮也走已注册 beat-snap-wheel');
  const backup = read('src/components/BackupBrowserDialog.tsx');
  assert(/!store\.backupPreviewActive && <div className="fixed inset-0 z-30 bg-black\/35" data-backup-backdrop \/>/.test(backup),
    '备份预览: 预览生效时撤掉全屏遮罩');
  const app = read('src/App.tsx');
  assert(/if \(showBackups\) \{[\s\S]{0,800}if \(idPreview === 'play-pause'\)[\s\S]{0,900}seek-left/.test(app), 'App: 备份预览放行播放/时间轴浏览快捷键');
  const up = read('src/components/UpdatePrompt.tsx');
  const currentLine = up.split('\n').find(l => l.includes('data-update-current-version')) || '';
  assert(!currentLine.includes('publishedAt'), '更新窗口: 当前版本行不再附带发布日期');
  assert(/data-update-release-date/.test(up) && /dialog\.info\.publishedAt\.slice\(0, 10\)/.test(up), '更新窗口: 发布日期单独标注在新版本下');
  const appZh = read('src/i18n/dicts/zh-CN/app.ts');
  assert(/'update\.release_date':/.test(appZh), 'zh-CN: update.release_date 文案');
}

console.log('== B: 纯函数');
{
  const out = buildSync({
    entryPoints: [path.join(root, 'verifier/v718/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}

console.log('== C: 真实 Electron — 版本日期 / 备份预览 / Ctrl+滚轮 / 拖动滑条头绿线迁移');
{
  fs.mkdirSync(tmpRoot, { recursive: true });
  const work = fs.mkdtempSync(path.join(tmpRoot, 'v718-run-'));
  const songs = path.join(work, 'Songs');
  const backupRoot = path.join(work, 'backups');
  const dir = '10 Alpha - V718 Test';
  const fileName = 'Alpha - V718 Test (Mapper) [Easy].osu';
  const mapPath = path.join(songs, dir, fileName);
  fs.mkdirSync(path.join(songs, dir), { recursive: true });
  const osuText = (version, count) => [
    'osu file format v14', '', '[General]', 'AudioFilename: audio.wav', 'AudioLeadIn: 0', 'PreviewTime: 500',
    'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 0', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
    '[Metadata]', 'Title:V718 Test', 'TitleUnicode:V718 Test', 'Artist:Alpha', 'ArtistUnicode:Alpha',
    'Creator:Mapper', 'Version:' + version, 'Source:', 'Tags:', 'BeatmapID:1', 'BeatmapSetID:1', '',
    '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
    '[TimingPoints]', '0,480,4,1,0,100,1,0', '', '[HitObjects]',
    ...Array.from({ length: count }, (_, i) => `${100 + i * 30},120,${1000 + i * 500},1,0,0:0:0:0:`), '',
  ].join('\n');
  fs.writeFileSync(mapPath, osuText('Current', 3));
  const sr = 8000, samples = 800, data = Buffer.alloc(samples * 2), wav = Buffer.alloc(44 + data.length);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + data.length, 4); wav.write('WAVE', 8); wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sr, 24);
  wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(data.length, 40);
  fs.writeFileSync(path.join(songs, dir, 'audio.wav'), wav);
  const meta = { artist: 'Alpha', title: 'V718 Test' };
  performBackup({ rootDir: backupRoot, ...meta, origFile: fileName, content: osuText('Old', 2), now: new Date(2026, 0, 1, 10, 0, 0) });

  const PORT = 9718;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT, {
    settingsPatch: {
      songsDir: songs, osuPath: work,
      recents: [{ folderRel: dir, file: fileName, root: 'songs', label: 'Alpha - V718 Test [Current]' }],
    },
    envPatch: { OSU_EDITOR_BACKUP_ROOT: backupRoot },
  });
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
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 800));
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('cdp timeout ' + method)); } }, 20000);
    });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 1000));
      return r.result?.result?.value;
    };
    const waitFor = async (expression, timeoutMs = 30000) => {
      const end = Date.now() + timeoutMs; let last;
      while (Date.now() < end) {
        try { last = await evalJs(expression); if (last) return last; } catch (e) { last = String(e); }
        await sleep(150);
      }
      throw new Error('等待超时: ' + expression + ' last=' + JSON.stringify(last));
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
    await waitFor(`!!(window.__osuStore && window.__osuStore.beatmap && window.__osuStore.mapSource)`, 30000);
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(400);

    // C1. 更新窗口: 发布日期不再挂在当前版本行
    const update = await evalJs(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const info = { version: '0.1.4', name: 'v0.1.4', build: 718, body: '- 修复若干问题', url: 'https://github.com/None1637/osuMapEditor/releases/tag/v0.1.4-v718', publishedAt: '2026-10-22T15:52:01Z' };
      window.__osuUpdateTest(info, true, '0.1.4', 717);
      await sleep(250);
      const q = s => document.querySelector(s);
      const out = {
        dialog: !!q('[data-update-dialog]'),
        current: q('[data-update-current-version]')?.textContent || '',
        currentAttr: q('[data-update-current-version]')?.getAttribute('data-update-current-version') || '',
        newVersion: q('[data-update-new-version]')?.textContent || '',
        release: q('[data-update-release-date]')?.textContent || '',
      };
      q('[data-update-later]')?.click();
      await sleep(150);
      out.closed = !q('[data-update-dialog]');
      return out;
    })()`);
    assert(update.dialog && update.closed, '更新确认窗可打开/关闭');
    assert(update.newVersion.includes('v718') && update.current.includes('v717') && update.currentAttr === '0.1.4 · v717',
      `新版本 v718 / 当前版本 v717 (${update.newVersion} | ${update.current} | ${update.currentAttr})`);
    assert(!update.current.includes('2026-10-22') && update.release.includes('2026-10-22'),
      `发布日期只显示在新版本日期行: 当前="${update.current}" 日期="${update.release}"`);

    // C2. 备份预览: 撤掉遮罩, 时间轴可见且快捷键可浏览
    const openBackup = await evalJs(`(async () => {
      const api = window.osuEditor; const def = await api.getMenuDefinition();
      let id = null; const walk = items => { for (const it of items || []) { if (it.id && /View Backups|查看备份|檢視備份/.test(it.label)) id = it.id; if (it.submenu) walk(it.submenu); } };
      walk(def); if (id) api.menuItemClick(id); return id;
    })()`);
    assert(!!openBackup, 'File 菜单含 View Backups');
    await waitFor(`!!document.querySelector('[data-dialog="backups"]')`);
    await waitFor(`document.querySelectorAll('[data-backup-file]').length === 1`, 5000);
    await evalJs(`document.querySelector('[data-backup-file]')?.click()`);
    await waitFor(`window.__osuStore.backupPreviewActive === true`, 10000);
    const previewUi = await evalJs(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const s = window.__osuStore;
      const wrap = document.querySelector('[data-ui-id="timeline.top.canvas"]');
      const r = wrap?.getBoundingClientRect();
      let hits = 0;
      if (r) {
        for (let i = 1; i < 20; i++) {
          const el = document.elementFromPoint(r.left + (r.width * i) / 20, r.top + (r.height * 30) / 92);
          if (el && el.closest('[data-ui-id="timeline.top.canvas"]')) hits++;
        }
      }
      s.pause();
      const before = s.currentTime;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true, cancelable: true }));
      await sleep(180);
      const after = s.currentTime;
      return { backdrop: !!document.querySelector('[data-backup-backdrop]'), hits, before, after, active: s.backupPreviewActive, objects: s.beatmap.hitObjects.length };
    })()`);
    assert(previewUi.active && previewUi.objects === 2, '备份预览生效 (2 个物件)');
    assert(previewUi.backdrop === false, '预览时无全屏遮罩 (不再压暗)');
    assert(previewUi.hits > 0, `时间轴有无遮挡的可见/可点区域 (命中 ${previewUi.hits}/19 个采样点)`);
    assert(Math.abs(previewUi.after - previewUi.before) > 1, `预览中 ArrowRight 可浏览时间轴 (${previewUi.before} → ${previewUi.after})`);
    await evalJs(`document.querySelector('[data-backup-action="cancel-preview"]')?.click()`);
    await waitFor(`window.__osuStore.backupPreviewActive === false`, 5000);
    await evalJs(`document.querySelector('[data-backup-action="close"]')?.click()`);
    await waitFor(`!document.querySelector('[data-dialog="backups"]')`, 5000);

    // C3. 物件时间轴 Ctrl+滚轮 = 吸附细分, 不缩放; Alt+滚轮仍缩放
    const wheel = await evalJs(`(async () => {
      const s = window.__osuStore;
      s.beatSnap = 4; s.beatmap.editor.timelineZoom = 2; s.emit();
      await new Promise(r => setTimeout(r, 80));
      const c = document.querySelector('canvas[class*="h-[92px]"]');
      if (!c) return { err: 'no timeline canvas' };
      const z0 = s.beatmap.editor.timelineZoom || 1;
      c.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }));
      const z1 = s.beatmap.editor.timelineZoom || 1, snap1 = s.beatSnap;
      c.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, bubbles: true, cancelable: true }));
      const z2 = s.beatmap.editor.timelineZoom || 1, snap2 = s.beatSnap;
      c.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, altKey: true, bubbles: true, cancelable: true }));
      const z3 = s.beatmap.editor.timelineZoom || 1, snap3 = s.beatSnap;
      return { z0, z1, z2, z3, snap1, snap2, snap3 };
    })()`);
    if (wheel.err) throw new Error(wheel.err);
    assert(wheel.snap1 === 8 && wheel.snap2 === 4 && wheel.z0 === 2 && wheel.z1 === 2 && wheel.z2 === 2,
      `Ctrl+滚轮只改吸附细分且不缩放 (snap 4→${wheel.snap1}→${wheel.snap2}, zoom ${wheel.z0}→${wheel.z1}→${wheel.z2})`);
    assert(wheel.z3 > wheel.z2 && wheel.snap3 === 4, `Alt+滚轮仍缩放时间轴 (zoom ${wheel.z2}→${wheel.z3}, snap ${wheel.snap3})`);

    // C4. 实际拖动: 滑条头吸附到红锚点 2000 后旧头绿线跟随, 且绿线在红线之后生效
    const prep = await evalJs(`(async () => {
      const s = window.__osuStore; const base = s.beatmap;
      const tp = (time, beatLength, uninherited = true) => ({ time, beatLength, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited, effects: 0 });
      s.load({
        ...base,
        difficulty: { ...base.difficulty, sliderMultiplier: 1.4 },
        timingPoints: [tp(0, 480), tp(1000, -75, false), tp(2000, 480)],
        hitObjects: [{ id: 718001, type: 'slider', x: 100, y: 180, time: 1000, curveType: 'L', curvePoints: [{ x: 400, y: 180 }], slides: 1, length: 100, newCombo: false, comboSkip: 0, hitSound: 0 }],
      }, s.audioUrl);
      s.pause(); s.beatSnap = 4; s.beatmap.editor.timelineZoom = 2; s.seek(1500); s.emit();
      await new Promise(r => setTimeout(r, 500));
      const c = document.querySelector('canvas[class*="h-[92px]"]');
      const r = c.getBoundingClientRect();
      const win = 6000 / (s.beatmap.editor.timelineZoom || 1);
      const t0 = s.currentTime - win / 2;
      const cx = t => r.left + ((t - t0) / win) * r.width;
      const cy = r.top + (r.height * 30) / 92;
      return { x1: cx(1000), x2: cx(2000), y: cy, currentTime: s.currentTime, t0, win, rect: { left: r.left, top: r.top, width: r.width, height: r.height } };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: prep.x1, y: prep.y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(80);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (prep.x1 + prep.x2) / 2, y: prep.y, button: 'left', buttons: 1 });
    await sleep(80);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: prep.x2, y: prep.y, button: 'left', buttons: 1 });
    await sleep(120);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: prep.x2, y: prep.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(400);
    const drag = await evalJs(`(() => {
      const s = window.__osuStore, bm = s.beatmap, tps = bm.timingPoints;
      const slider = bm.hitObjects.find(o => o.type === 'slider');
      let sv = 1;
      for (const p of tps) { if (p.time > slider.time + 1e-6) break; if (p.uninherited) sv = 1; else if (p.beatLength < 0) sv = -100 / p.beatLength; }
      return {
        time: slider.time,
        greens: tps.filter(p => !p.uninherited).map(p => [p.time, p.beatLength]),
        orderAtRed: tps.filter(p => Math.abs(p.time - 2000) < 1e-6).map(p => p.uninherited ? 'R' : 'G'),
        sv,
        selected: [...s.selected],
      };
    })()`);
    assert(Math.abs(drag.time - 2000) < 0.001, `拖动滑条头吸附到红锚点 2000 (实际 ${drag.time})`);
    assert(drag.greens.length === 1 && drag.greens[0][0] === 2000 && Math.abs(drag.greens[0][1] + 75) < 1e-6,
      `旧头绿线迁到 2000 且保留 4/3x: ${JSON.stringify(drag.greens)}`);
    assert(drag.orderAtRed.join('') === 'RG', `同刻红线先于绿线: ${drag.orderAtRed.join('')}`);
    assert(Math.abs(drag.sv - 100 / 75) < 1e-9, `拖到红锚点后生效 SV=4/3x (实际 ${drag.sv})`);

    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
    const crashLog = path.join(profile, 'crash.log');
    const crashText = fs.existsSync(crashLog) ? fs.readFileSync(crashLog, 'utf8') : '';
    assert(!/render-process-gone/.test(crashText), '隔离 profile 无 render-process-gone');
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1400));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V718_FAILED: ${failures} 处失败` : '\nVERIFIER_V718_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
