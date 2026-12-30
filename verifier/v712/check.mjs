// v712: 曲库长时间黑屏修复 / TimelineZoom 上限 40 + 等比曲线 / B4 关闭不应用 /
//       对齐改为 1/48 + 滑条尾绿线 SV + 转盘尾 / 滑条头音量 / 批量 timing 音量 / 删除全部书签
// 运行: npm run build 后 node verifier/v712/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

console.log('== A: 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 712, `package: osuMapEditorBuild ≥ 712 (实际 ${pkg.osuMapEditorBuild})`);

  const align = read('src/osu/alignAll.ts');
  assert(/OBJECT_ALIGN_DIVISOR = 48/.test(align) && /requiredGreenBeatLength/.test(align) && /setGreenAt\(bm, group\[0\]!\.time, state\.beatLength\)/.test(align),
    'alignAll: 物件起点 1/48 + 滑条尾自动写绿线 SV');
  assert(/counts\.spinnerEnds = applySpinnerEnds\(bm, beatSnap\)/.test(align) && /nextBeatAfter/.test(align), 'alignAll: 转盘终点对齐到节拍网格 (至少 1 tick)');
  assert(!/alignedRedTime/.test(align) && !/sliderTargetLength/.test(align), 'alignAll: 不移动 timing 点、不改滑条长度');

  const st = read('src/osu/store.ts');
  assert(/clearBookmarks\(\) \{[\s\S]{0,140}bm\.editor\.bookmarks = \[\]/.test(st), 'store: clearBookmarks 一次清空');
  assert(/inheritObjectVolumeAt\(times: Iterable<number>\)/.test(st) && /const src = green \?\? red;/.test(st),
    'store: 批量改音量后清除受影响区间物件的 hitSample 音量覆盖');
  assert(/if \(volumeChanged\.length\) this\.inheritObjectVolumeAt\(volumeChanged\)/.test(st), 'store: 红/绿批量修改接入音量继承');
  assert(/applyAlignment\(bm, this\.beatSnap\)/.test(st), 'store: alignAll 走新对齐');

  const hs = read('src/osu/clock/hitSounds.ts');
  assert(/const volume = objectVolume\(bm\.timingPoints, timeMs, hs\.volume\)/.test(hs)
    && /const startVolume = objectVolume\(bm\.timingPoints, o\.time, hs\.volume\)/.test(hs),
    'hitSounds: 滑条头/边缘/tick/slide 读物件 hitSample.volume');
  assert(!/只取 bank \(banksOnly\)/.test(hs) || /v712:/.test(hs), 'hitSounds: 旧只取 bank 说明已更新');

  const tz = read('src/osu/timelineZoom.ts');
  assert(/TL_ZOOM_MIN = 0\.25/.test(tz) && /TL_ZOOM_MAX = 40/.test(tz), 'timelineZoom: 上限 40 / 下限 0.25');
  assert(/Math\.pow\(TL_ZOOM_MAX \/ TL_ZOOM_MIN, units \* TL_ZOOM_SENSITIVITY\)/.test(tz), 'timelineZoom: 等比步进');
  const tl = read('src/components/Timelines.tsx');
  assert(/nextTimelineZoom\(z, units\)/.test(tl) && !/z \+ units \* \(TL_ZOOM_MAX - TL_ZOOM_MIN\)/.test(tl),
    'Timelines: 使用新等比缩放, 旧加性步进已替换');
  assert(/clampTimelineZoom\(v\)/.test(read('src/components/SetupPage.tsx')) && /clampTimelineZoom\(v\)/.test(read('src/components/SaveAsDifficultyDialog.tsx')),
    'Setup/另存为新难度: TimelineZoom 输入钳制到 0.25..40');

  const b4 = read('src/components/B4ConvertSettingsDialog.tsx');
  assert(/const \[fitTolerance, setFitTolerance\] = useState/.test(b4) && /const \[maxDegree, setMaxDegree\] = useState/.test(b4),
    'B4 弹窗: 容差/阶数为本地草稿');
  assert(/set=\{v => setFitTolerance\(v\)\}/.test(b4) && /set=\{v => setMaxDegree\(v\)\}/.test(b4),
    'B4 弹窗: 输入只改本地草稿, 不直接写全局');
  assert((b4.match(/setB4ConvertFitTolerance\(/g) || []).length === 1 && (b4.match(/setB4ConvertMaxDegree\(/g) || []).length === 1,
    'B4 弹窗: 只有 apply 调用两个 setter');
  assert(/const apply = \(\) => \{[\s\S]{0,260}store\.closeB4ConvertSettings\(\);/.test(b4) && /data-b4-apply/.test(b4),
    'B4 弹窗: 应用按钮写入并关闭; 右上角关闭不调用 setter');
  assert(read('src/i18n/dicts/zh-CN/app.ts').includes("'b4_settings.apply':"), 'B4 弹窗: zh-CN 应用文案');

  const lib = read('src/components/SongLibrary.tsx');
  assert(!/className="[^"]*(?:blur-3xl|backdrop-blur)/.test(lib), '曲库: 移除 blur-3xl / backdrop-blur 高开销图层');
  assert(/starMergeRef = useRef<Map<string, number \| null> \| null>/.test(lib) && /starMergeTimerRef/.test(lib)
    && /flushStarMerges/.test(lib) && /250\)/.test(lib),
    '曲库: 星级结果先合并到 Map, 250ms 批量回写 (避免每 8 张一次全列表重渲染)');
  assert(/bgSeqRef/.test(lib) && /seq !== bgSeqRef\.current/.test(lib) && /URL\.revokeObjectURL\(url\)/.test(lib),
    '曲库: 背景请求带序号, 过期结果释放 objectURL 不显示');

  const editor = read('src/osu/editorCommands.ts');
  assert(/'bookmark-clear'/.test(editor) && /case 'bookmark-clear': s\.clearBookmarks\(\); return;/.test(editor), 'editorCommands: bookmark-clear 路由');
  const hk = read('src/osu/hotkeys.ts');
  assert(/\{ id: 'bookmark-clear'[\s\S]{0,160}defaults: \['Ctrl\+Alt\+B'\] \}/.test(hk), 'hotkeys: bookmark-clear (Ctrl+Alt+B)');
  assert(read('src/osu/electronBridge.ts').includes("{ type: 'bookmark-clear' }")
    && read('src/osu/electronMenu.ts').includes("'bookmark-clear': 'bookmark-clear'"),
    'bridge/electronMenu: bookmark-clear 路由');
  const main = read('electron/main.cjs');
  assert(main.includes('"menu.bookmark_clear"') && /acc\("bookmark-clear", "CmdOrCtrl\+Alt\+B"\)/.test(main)
    && main.includes('send({ type: "bookmark-clear" })'),
    'electron/main: Bookmarks 菜单新增「删除所有书签」+ 快捷键');
  assert(read('src/i18n/dicts/zh-CN/hotkey.ts').includes("'hotkey.action.bookmark_clear':"), 'zh-CN: 删除所有书签快捷键文案');

  assert(read('src/components/TimingPanel.tsx').includes('store.inheritObjectVolumeAt([tp.time])'), 'TimingPanel: 单行音量修改也清除物件音量覆盖');
}

console.log('== B: 纯函数');
{
  const out = buildSync({
    entryPoints: [path.join(root, 'verifier/v712/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}

console.log('== C: 真实 Electron — 曲库稳定 / 对齐 / 缩放 / B4 / 音量 / 书签');
{
  const tmpRoot = path.resolve(root, '..', '..', 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v712-songs-'));
  // 6 秒 44.1kHz 单声道 16bit 静音 WAV
  {
    const rate = 44100, seconds = 6, dataSize = rate * seconds * 2;
    const wav = Buffer.alloc(44 + dataSize);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + dataSize, 4); wav.write('WAVE', 8);
    wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write('data', 36); wav.writeUInt32LE(dataSize, 40);
    fs.writeFileSync(path.join(songs, 'audio.wav'), wav);
  }
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', 'base64');
  const SONG_COUNT = 24;
  for (let i = 0; i < SONG_COUNT; i++) {
    const n = String(i + 1).padStart(2, '0');
    const dir = `${n} Song ${n}`;
    const d = path.join(songs, dir);
    fs.mkdirSync(d, { recursive: true });
    fs.copyFileSync(path.join(songs, 'audio.wav'), path.join(d, 'audio.wav'));
    fs.writeFileSync(path.join(d, 'bg.png'), png);
    const text = [
      'osu file format v14', '', '[General]', 'AudioFilename: audio.wav', 'AudioLeadIn: 0', 'PreviewTime: -1',
      'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 0', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
      '[Editor]', 'DistanceSpacing: 1', 'BeatDivisor: 16', 'GridSize: 4', 'TimelineZoom: 2', '',
      '[Metadata]', `Title:Song ${n}`, `TitleUnicode:Song ${n}`, `Artist:Tester ${n}`, `ArtistUnicode:Tester ${n}`, 'Creator:Tester',
      `Version:Easy`, `BeatmapID:${71200 + i}`, `BeatmapSetID:${71200 + i}`, '',
      '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
      '[Events]', '0,0,"bg.png",0,0', '', '[TimingPoints]', '0,500,4,1,0,80,1,0', '', '[HitObjects]', '256,192,1000,1,0,0:0:0:0:',
    ].join('\n') + '\n';
    const p = path.join(d, `Song ${n} (Tester) [Easy].osu`);
    fs.writeFileSync(p, text);
    fs.utimesSync(p, new Date(2025, 0, 1 + (i % 27)), new Date(2025, 0, 1 + (i % 27)));
  }

  const PORT = 9712;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT, {
    settingsPatch: { songsDir: songs, recents: [] },
  });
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
      const end = Date.now() + timeoutMs;
      let last;
      while (Date.now() < end) {
        try { last = await evalJs(expression); if (last) return last; } catch { /* reload context */ }
        await sleep(100);
      }
      throw new Error('等待超时: ' + expression + ' last=' + JSON.stringify(last));
    };
    const shot = async name => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result?.data) fs.writeFileSync(path.join(tmpRoot, name), Buffer.from(r.result.data, 'base64'));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.bringToFront');
    await waitFor(`!!(window.__osuStore && document.querySelector('[data-dialog="song-library"]'))`, 30000);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(300);
    await waitFor(`!document.body.innerText.includes('Choose your language')`);
    await evalJs(`window.alert = () => {}; 1`);

    // ---- 曲库: 24 首; 等星级队列跑起来, 反复切换选中, 页面必须仍然可用; 不再有模糊图层 ----
    await waitFor(`document.querySelectorAll('[data-dialog="song-library"] [data-library-song]').length >= 4`, 40000);
    await waitFor(`!!document.querySelector('[data-dialog="song-library"] [data-library-song-star]:not([data-library-song-star=""])')`, 40000);
    const lib0 = await evalJs(`(() => {
      const root = document.querySelector('[data-dialog="song-library"]');
      const cards = [...root.querySelectorAll('[data-library-song]')];
      return { count: cards.length, stars: cards.filter(c => c.getAttribute('data-library-song-star')).length };
    })()`);
    assert(lib0.count >= 4 && lib0.stars >= 1, `曲库索引+星级队列运行中仍有可见卡片 (${JSON.stringify(lib0)})`);
    for (let i = 0; i < 14; i++) {
      await evalJs(`(() => { const c = [...document.querySelectorAll('[data-dialog="song-library"] [data-library-song]')][${i} % 5]; if (c) c.click(); return true; })()`);
      await sleep(100);
    }
    await sleep(600);
    const lib1 = await evalJs(`(() => {
      const root = document.querySelector('[data-dialog="song-library"]');
      if (!root) return { alive: false };
      const cls = e => (typeof e.className === 'string' ? e.className : e.getAttribute('class') || '');
      const heavy = [...root.querySelectorAll('*')].filter(e => /blur-3xl|backdrop-blur/.test(cls(e))).length;
      return { alive: true, heavy, cards: root.querySelectorAll('[data-library-song]').length, bg: !!root.querySelector('[style*="background-image"]') };
    })()`);
    assert(lib1.alive && lib1.cards >= 4, `曲库反复切换后仍可用 (${JSON.stringify(lib1)})`);
    assert(lib1.heavy === 0, `曲库 DOM 无 blur-3xl/backdrop-blur 元素 (实际 ${lib1.heavy})`);
    await shot('v712-library.png');
    // 关闭曲库 (遮罩按下+松开)
    await evalJs(`(() => { const ov = document.querySelector('[data-dialog="song-library"]'); ov.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); ov.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true })); return true; })()`);
    await waitFor(`!document.querySelector('[data-dialog="song-library"]')`);
    await sleep(200);

    // ---- 功能: 对齐 / 批量音量 / 书签 / B4 弹窗 ----
    const feature = await evalJs(`(async () => {
      const s = window.__osuStore;
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const base = s.beatmap;
      if (!base) return { err: 'no base beatmap' };
      const tp = (time, beatLength, uninherited = true, volume = 100) => ({ time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume, uninherited, effects: 0 });
      const vol = raw => { const p = (raw || '').split(':'); return parseInt(p[3] || '0') || 0; };
      const out = {};

      // 对齐: 红线 0/173 不动; 滑条长度 300 不动; 滑条头新增绿线; 转盘尾/物件起点对齐
      const points = [tp(0, 500), tp(37, -100, false), tp(173, 600), tp(250, -50, false)];
      const objs = [
        { id: 712001, type: 'circle', x: 256, y: 192, time: 100, newCombo: false, comboSkip: 0, hitSound: 0 },
        { id: 712002, type: 'slider', x: 100, y: 100, time: 1000, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length: 300, newCombo: false, comboSkip: 0, hitSound: 0 },
        { id: 712003, type: 'spinner', x: 256, y: 192, time: 2000, endTime: 3000, newCombo: false, comboSkip: 0, hitSound: 0 },
      ];
      s.load({ ...base, timingPoints: points, hitObjects: objs }, s.audioUrl);
      s.beatSnap = 16; s.emit();
      await sleep(80);
      const snapAlign = () => {
        const b = s.beatmap;
        return {
          reds: b.timingPoints.filter(p => p.uninherited).map(p => p.time).sort((a, b) => a - b),
          greens: b.timingPoints.filter(p => !p.uninherited).map(p => ({ time: p.time, beatLength: p.beatLength })).sort((a, b) => a.time - b.time),
          circle: b.hitObjects.find(o => o.type === 'circle').time,
          slider: (() => { const o = b.hitObjects.find(o => o.type === 'slider'); return { time: o.time, length: o.length }; })(),
          spinner: (() => { const o = b.hitObjects.find(o => o.type === 'spinner'); return { time: o.time, end: o.endTime }; })(),
          aligned: s.alignmentReport()?.aligned,
        };
      };
      const alignBefore = snapAlign();
      const did = s.alignAll();
      await sleep(80);
      const alignAfter = snapAlign();
      s.undo(); await sleep(80);
      const alignUndo = snapAlign();
      out.align = { before: alignBefore, did, after: alignAfter, undo: alignUndo };

      // 批量 timing 音量: 物件 hitSample 音量 100 覆盖 → 改绿线音量后清除覆盖, 回到 timing 音量
      s.load({ ...base,
        timingPoints: [tp(0, 500, true, 100), tp(500, -100, false, 70)],
        hitObjects: [
          { id: 712101, type: 'circle', x: 256, y: 192, time: 600, newCombo: false, comboSkip: 0, hitSound: 0, hitSampleRaw: '0:0:0:100:' },
          { id: 712102, type: 'slider', x: 100, y: 100, time: 700, curveType: 'L', curvePoints: [{ x: 300, y: 100 }], slides: 1, length: 100, newCombo: false, comboSkip: 0, hitSound: 0, hitSampleRaw: '0:0:0:100:' },
        ] }, s.audioUrl);
      await sleep(80);
      const volSnap = () => ({
        timing: s.beatmap.timingPoints.filter(p => !p.uninherited).map(p => p.volume),
        objects: s.beatmap.hitObjects.map(o => vol(o.hitSampleRaw)),
      });
      const volBefore = volSnap();
      s.updateGreenLinesAt([500], { volume: 40 }); await sleep(80);
      const volApplied = volSnap();
      s.undo(); await sleep(80);
      const volUndo = volSnap();
      out.batchVolume = { before: volBefore, applied: volApplied, undo: volUndo };

      // 书签: 快捷键 Ctrl+Alt+B 清空全部; 一次 undo 恢复; 菜单命令同样可用
      s.addBookmark(1000); s.addBookmark(2000); s.addBookmark(3000);
      await sleep(60);
      document.activeElement?.blur?.();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'B', code: 'KeyB', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
      await sleep(100);
      const marksAfterKey = [...s.beatmap.editor.bookmarks];
      s.undo(); await sleep(80);
      const marksAfterUndo = [...s.beatmap.editor.bookmarks];
      await window.__osuMenuCmd({ type: 'bookmark-clear' });
      await sleep(80);
      const marksAfterMenu = [...s.beatmap.editor.bookmarks];
      out.bookmarks = { afterKey: marksAfterKey, afterUndo: marksAfterUndo, afterMenu: marksAfterMenu };

      // B4 设置弹窗: 输入后点关闭 (不应用) 不改值; 重新打开点应用才写入 localStorage
      const setNum = (id, value) => {
        const el = document.querySelector('[data-conv="' + id + '"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, String(value)); el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const b4ls = () => ({
        fit: localStorage.getItem('osu-editor:b4-fit-tolerance'),
        deg: localStorage.getItem('osu-editor:b4-max-degree'),
        dialog: !!document.querySelector('[data-dialog="b4-convert-settings"]'),
      });
      await window.__osuMenuCmd({ type: 'settings-b4-convert' }); await sleep(150);
      const b4Before = b4ls();
      setNum('fit-tolerance', 7.25); setNum('max-degree', 9); await sleep(120);
      document.querySelector('[data-dialog="b4-convert-settings"] button[title]').click(); await sleep(150);
      const b4AfterCancel = b4ls();
      await window.__osuMenuCmd({ type: 'settings-b4-convert' }); await sleep(150);
      setNum('fit-tolerance', 3.5); setNum('max-degree', 12); await sleep(120);
      document.querySelector('[data-b4-apply]').click(); await sleep(150);
      const b4AfterApply = b4ls();
      out.b4 = { before: b4Before, afterCancel: b4AfterCancel, afterApply: b4AfterApply };
      return out;
    })()`);

    if (feature.err) throw new Error(feature.err);

    const a = feature.align;
    assert(a.before.reds.join(',') === '0,173' && a.before.greens.length === 2 && a.did === true,
      `对齐前: 红线 0/173, 绿线 2 条 (${JSON.stringify(a.before)})`);
    assert(a.after.reds.join(',') === '0,173', `对齐后红线时间不移动 (${a.after.reds.join(',')})`);
    assert(a.after.greens.length === 3 && near(a.after.greens[0].time, 37) && near(a.after.greens[1].time, 250) && near(a.after.greens[2].time, 998),
      `对齐后原绿线保留 + 滑条头新增绿线 at 998 (${a.after.greens.map(g => g.time).join(',')})`);
    assert(near(a.after.greens[2].beatLength, -49.5833333333, 1e-5), `新绿线 beatLength=-49.5833 (实际 ${a.after.greens[2].beatLength})`);
    assert(near(a.after.circle, 104) && near(a.after.slider.time, 998) && near(a.after.slider.length, 300)
      && near(a.after.spinner.time, 1998) && near(a.after.spinner.end, 2985),
      `1/16 对齐: circle ${a.after.circle}, slider ${a.after.slider.time}/${a.after.slider.length}, spinner ${a.after.spinner.time}→${a.after.spinner.end}`);
    assert(a.after.aligned === true, '对齐后检测 aligned=true');
    assert(a.undo.reds.join(',') === '0,173' && a.undo.greens.length === 2 && near(a.undo.circle, 100)
      && near(a.undo.slider.time, 1000) && near(a.undo.slider.length, 300) && near(a.undo.spinner.time, 2000) && near(a.undo.spinner.end, 3000),
      `一次 Undo 恢复对齐前的 timing/物件/长度 (${JSON.stringify(a.undo)})`);

    const bv = feature.batchVolume;
    assert(bv.before.timing.join(',') === '70' && bv.before.objects.every(v => v === 100), `批量音量前: 绿线 70, 物件 hitSample 100 (${JSON.stringify(bv.before)})`);
    assert(bv.applied.timing.join(',') === '40' && bv.applied.objects.every(v => v === 0),
      `批量改绿线音量: timing=40 且物件音量清零继承 (${JSON.stringify(bv.applied)})`);
    assert(bv.undo.timing.join(',') === '70' && bv.undo.objects.every(v => v === 100), `一次 Undo 恢复音量与物件覆盖 (${JSON.stringify(bv.undo)})`);

    const bm = feature.bookmarks;
    assert(bm.afterKey.length === 0, `Ctrl+Alt+B 清空全部书签 (剩 ${bm.afterKey.length})`);
    assert(bm.afterUndo.length === 3, `一次 Undo 恢复 3 条书签 (实际 ${bm.afterUndo.length})`);
    assert(bm.afterMenu.length === 0, `菜单命令 bookmark-clear 同样清空 (剩 ${bm.afterMenu.length})`);

    const b4 = feature.b4;
    assert(b4.afterCancel.fit === b4.before.fit && b4.afterCancel.deg === b4.before.deg && b4.afterCancel.dialog === false,
      `B4 右上角关闭 (不应用): localStorage 未变 (${JSON.stringify(b4)})`);
    assert(b4.afterApply.fit === '3.5' && b4.afterApply.deg === '12' && b4.afterApply.dialog === false,
      `B4 点应用: 写入 fitTolerance=3.5 / maxDegree=12 并关闭 (${JSON.stringify(b4.afterApply)})`);

    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1200));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V712_FAILED: ${failures} 处失败` : '\nVERIFIER_V712_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
