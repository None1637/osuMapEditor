// v711: 一键对齐全部 (timing 点 / 物件 / 转盘终点 / 滑条长度, 1/16 与 1/12) + 自动检测按钮 + 快捷键/菜单
//       + 曲库排序正/倒序 + 歌曲信息原始语言显示
// 运行: npm run build 后 node verifier/v711/check.mjs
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 711, `package: osuMapEditorBuild ≥ 711 (实际 ${pkg.osuMapEditorBuild})`);

  const align = read('src/osu/alignAll.ts');
  assert(/export function analyzeAlignment/.test(align) && /export function applyAlignment/.test(align),
    'alignAll: 检测与执行导出');
  assert(/OBJECT_ALIGN_DIVISOR = 48/.test(align) && /alignedObjectTime\(bm\.timingPoints, o\.time, OBJECT_ALIGN_DIVISOR\)/.test(align),
    'alignAll: 物件起点固定 1/48 拍对齐 (v712 新语义)');
  assert(/requiredGreenBeatLength/.test(align) && /setGreenAt\(bm, group\[0\]!\.time, state\.beatLength\)/.test(align)
    && /out\.greenLines\+\+/.test(align),
    'alignAll: 滑条尾通过滑条头绿线 SV 对齐 (自动计算 beatLength, 不改长度)');
  assert(!/alignedRedTime/.test(align) && !/sliderTargetLength/.test(align),
    'alignAll: 不再移动 timing 点时间, 不再改滑条长度');
  assert(/o\.type !== 'spinner' \|\| o\.endTime === undefined/.test(align)
    && /counts\.spinnerEnds = applySpinnerEnds\(bm, beatSnap\)/.test(align),
    'alignAll: 转盘终点对齐到节拍网格');

  const st = read('src/osu/store.ts');
  assert(/alignmentReport\(\): AlignmentReport \| null/.test(st) && /alignAll\(\): boolean/.test(st)
    && /private alignReportCache/.test(st),
    'store: alignmentReport 缓存 + alignAll');
  assert(/this\.pushUndo\(\);\s*\n\s*applyAlignment\(bm, this\.beatSnap\)/.test(st)
    && /invalidatePath\(o\.id\)/.test(st),
    'store: alignAll 一次 undo + 失效滑条路径');

  const app = read('src/App.tsx');
  assert(!/data-align-all/.test(app) && !/alignNeeded/.test(app) && !/const alignReport = store\.alignmentReport\(\)/.test(app)
    && /store\.aiModOpen && <AiModDialog/.test(app),
    'App: v716 移除侧栏自动对齐按钮, 改用 AiMod 浮动窗口');
  assert(/case 'align-all': e\.preventDefault\(\); store\.alignAll\(\); return;/.test(app),
    'App: 快捷键路由保留');
  const hk = read('src/osu/hotkeys.ts');
  assert(/\{ id: 'align-all'[\s\S]{0,220}defaults: \['Ctrl\+Shift\+A'\], menuId: 'timing-align-all' \}/.test(hk),
    'hotkeys: align-all (默认 Ctrl+Shift+A, 同步原生菜单)');
  assert(read('src/osu/electronBridge.ts').includes("{ type: 'timing-align-all' }")
    && read('src/osu/electronMenu.ts').includes("case 'timing-align-all': store.alignAll(); return;"),
    'bridge/electronMenu: timing-align-all 路由');
  const main = read('electron/main.cjs');
  assert(main.includes('"menu.align_all"') && /acc\("timing-align-all", "CmdOrCtrl\+Shift\+A"\)/.test(main)
    && main.includes('send({ type: "timing-align-all" })'),
    'electron/main: Timing 菜单新项「一键对齐全部」+ 快捷键');
  assert(read('src/i18n/dicts/zh-CN/hotkey.ts').includes("'hotkey.action.align_all':"),
    'zh-CN: hotkey.action.align_all');
  assert(!/\['align-all', 'app\.align_all'\]/.test(read('src/osu/uiLayout.ts')),
    'uiLayout: v716 已移除 sidebar.left.align-all 注册');

  const view = read('src/osu/libraryView.ts');
  assert(/export type LibrarySortDir = 'asc' \| 'desc'/.test(view) && /export type LibraryMetadataMode = 'original' \| 'romanised'/.test(view),
    'libraryView: 新增排序方向与元数据语言类型');
  assert(/sortBy: LibrarySortBy;[\s\S]{0,80}sortDir: LibrarySortDir;[\s\S]{0,80}groupBy: LibraryGroupBy;[\s\S]{0,80}metadataMode: LibraryMetadataMode;/.test(view)
    && /sortBy: 'dir', sortDir: 'asc', groupBy: 'none', metadataMode: 'original'/.test(view),
    'libraryView: 偏好含四项, 默认目录/正序/不分组/原文');
  assert(/function orderedMetric/.test(view) && /case 'added': d = orderedMetric/.test(view)
    && /const dir = sortDir === 'desc' \? -1 : 1;/.test(view),
    'libraryView: 统一正序 + sortDir 反转, added 走 orderedMetric');
  assert(/export const songTitle = \(s: LibrarySong, mode: LibraryMetadataMode = 'original'\)/.test(view)
    && /mode === 'romanised' \? \(s\.title \|\| s\.titleUnicode/.test(view)
    && /export function groupLibrarySongs\(/.test(view) && /metadataMode: LibraryMetadataMode = 'original'/.test(view),
    'libraryView: 原始语言优先/罗马音优先与分组模式参数');
  assert(/metadataMode = LIBRARY_METADATA_VALUES\.includes/.test(view) && /sortDir = LIBRARY_SORT_DIR_VALUES\.includes/.test(view),
    'libraryView: 偏好逐项校验回退 (旧版/非法值)');

  const sl = read('src/components/SongLibrary.tsx');
  assert(/const \[sortDir, setSortDir\] = useState<LibrarySortDir>\(\(\) => loadLibraryViewPrefs\(\)\.sortDir\)/.test(sl)
    && /const \[metadataMode, setMetadataMode\] = useState<LibraryMetadataMode>\(\(\) => loadLibraryViewPrefs\(\)\.metadataMode\)/.test(sl)
    && /saveLibraryViewPrefs\(\{ sortBy, sortDir, groupBy, metadataMode \}\)/.test(sl),
    'SongLibrary: 方向/显示语言状态读取与保存');
  assert(/data-library-sort-dir=\{sortDir\}/.test(sl) && /data-library-metadata=\{metadataMode\}/.test(sl)
    && /setSortDir\(d => d === 'asc' \? 'desc' : 'asc'\)/.test(sl) && /setMetadataMode\(m => m === 'original' \? 'romanised' : 'original'\)/.test(sl),
    'SongLibrary: 正序/倒序切换按钮 + 原文/罗马音切换按钮');
  assert(/sortLibrarySongs\(allSongs\.filter\(s => visibleSongDirs\.has\(s\.key\)\), sortBy, sortDir, metadataMode\)/.test(sl)
    && /groupLibrarySongs\(songs, groupBy, metadataMode\)/.test(sl)
    && /songArtist\(song, metadataMode\)/.test(sl) && /songTitle\(selSong, metadataMode\)/.test(sl),
    'SongLibrary: 排序/分组/列表/详情统一使用方向与显示语言');
  const zhLib = read('src/i18n/dicts/zh-CN/library.ts');
  for (const k of ['sort_asc', 'sort_desc', 'sort_dir_toggle_title', 'meta_original', 'meta_romanised', 'meta_toggle_title']) {
    assert(zhLib.includes(`'library.${k}':`), `zh-CN 含 library.${k}`);
  }
}

console.log('== B: 纯函数测试');
{
  const result = buildSync({
    entryPoints: [path.join(root, 'verifier/v711/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
}

console.log('== C: 真实 Electron — 曲库方向/原文 + 一键对齐 (按钮/菜单/快捷键/撤销)');
{
  const tmpRoot = path.resolve(root, '..', '..', 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v711-songs-'));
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
  const mapText = ({ title, titleUnicode, artist, artistUnicode, objects, set }) => [
    'osu file format v14', '', '[General]', 'AudioFilename: audio.wav', 'AudioLeadIn: 0', 'PreviewTime: -1',
    'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 0', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
    '[Editor]', 'DistanceSpacing: 1', 'BeatDivisor: 16', 'GridSize: 4', 'TimelineZoom: 2', '',
    '[Metadata]', `Title:${title}`, `TitleUnicode:${titleUnicode}`, `Artist:${artist}`, `ArtistUnicode:${artistUnicode}`,
    'Creator:Tester', 'Version:Easy', `BeatmapID:${set}`, `BeatmapSetID:${set}`, '',
    '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
    '[TimingPoints]', '0,500,4,1,0,100,1,0', '', '[HitObjects]', ...objects,
  ].join('\n') + '\n';
  const oneCircle = ['256,192,1000,1,0,0:0:0:0:'];
  const libMaps = [
    ['10 Original Song', 'Original Song (Tester) [Easy].osu', { title: 'Roman Title', titleUnicode: '原名タイトル', artist: 'Roman Artist', artistUnicode: '原名アーティスト', set: 7111 }, '2024-01-01T00:00:00Z'],
    ['20 Second Song', 'Second Song (Tester) [Easy].osu', { title: 'Second Roman', titleUnicode: '第二原名', artist: 'Second Artist', artistUnicode: '第二アーティスト', set: 7112 }, '2024-06-01T00:00:00Z'],
    ['30 Third Song', 'Third Song (Tester) [Easy].osu', { title: 'Third Roman', titleUnicode: '第三原名', artist: 'Third Artist', artistUnicode: '第三アーティスト', set: 7113 }, '2024-12-01T00:00:00Z'],
  ];
  for (const [dir, file, meta, when] of libMaps) {
    fs.mkdirSync(path.join(songs, dir), { recursive: true });
    const p = path.join(songs, dir, file);
    fs.writeFileSync(p, mapText({ ...meta, objects: oneCircle }));
    fs.utimesSync(p, new Date(when), new Date(when));
  }
  // 对齐测试图: timing (红 0/500, 绿 37/-100, 红 173/600, 绿 250/-50) + circle 100 + slider 1000 长 300 + spinner 2000→3000
  const alignDir = '40 Align Test', alignFile = 'Align Test (Tester) [Easy].osu';
  fs.mkdirSync(path.join(songs, alignDir), { recursive: true });
  fs.copyFileSync(path.join(songs, 'audio.wav'), path.join(songs, alignDir, 'audio.wav'));
  const alignObjects = [
    '256,192,100,1,0,0:0:0:0:',
    '100,100,1000,2,0,L|400:100,1,300',
    '256,192,2000,12,0,3000,0:0:0:0:',
  ];
  const alignText = [
    'osu file format v14', '', '[General]', 'AudioFilename: audio.wav', 'AudioLeadIn: 0', 'PreviewTime: -1',
    'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 0', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
    '[Editor]', 'DistanceSpacing: 1', 'BeatDivisor: 16', 'GridSize: 4', 'TimelineZoom: 2', '',
    '[Metadata]', 'Title:Align Test', 'TitleUnicode:Align Test', 'Artist:Tester', 'ArtistUnicode:Tester', 'Creator:Tester',
    'Version:Easy', 'BeatmapID:7114', 'BeatmapSetID:7114', '',
    '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
    '[TimingPoints]', '0,500,4,1,0,100,1,0', '37,-100,4,1,0,100,0,0', '173,600,4,1,0,100,1,0', '250,-50,4,1,0,100,0,0', '',
    '[HitObjects]', ...alignObjects,
  ].join('\n') + '\n';
  const alignPath = path.join(songs, alignDir, alignFile);
  fs.writeFileSync(alignPath, alignText);
  fs.utimesSync(alignPath, new Date('2025-01-01T00:00:00Z'), new Date('2025-01-01T00:00:00Z'));

  const PORT = 9711;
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
    await waitFor(`!!(window.__osuStore && document.querySelector('[data-dialog="song-library"]'))`);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(300);
    await waitFor(`!document.body.innerText.includes('Choose your language')`);
    await evalJs(`window.alert = () => {}; 1`);

    // ---- 曲库 ----
    await waitFor(`(() => { const c = [...document.querySelectorAll('[data-library-song]')]; return c.length === 4 && c.every(x => x.getAttribute('data-library-song-star')); })()`, 40000);
    const cardOrder = () => evalJs(`[...document.querySelectorAll('[data-library-song]')].map(x => x.getAttribute('data-library-song'))`);
    const rowText = key => evalJs(`document.querySelector('[data-library-song=${JSON.stringify(key)}]')?.textContent ?? ''`);
    const setSortBy = async value => {
      await evalJs(`(() => { const el = document.querySelector('[data-library-sort]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await sleep(300);
    };
    assert((await evalJs(`document.querySelector('[data-library-metadata]')?.getAttribute('data-library-metadata')`)) === 'original',
      '曲库默认: 歌曲信息以原始语言显示 (metadata=original)');
    let text10 = await rowText('10 Original Song');
    assert(text10.includes('原名アーティスト') && text10.includes('原名タイトル'),
      `默认行显示原文 (${text10.slice(0, 80).replace(/\n/g, ' ')})`);
    await setSortBy('added');
    await waitFor(`(() => { const c = [...document.querySelectorAll('[data-library-song]')].map(x => x.getAttribute('data-library-song')); return c.length === 4 && c[0] === '10 Original Song' && c[3] === '40 Align Test'; })()`, 10000);
    assert(JSON.stringify(await cardOrder()) === JSON.stringify(['10 Original Song', '20 Second Song', '30 Third Song', '40 Align Test']),
      `加入时间正序 (默认 asc): 早→晚 (${(await cardOrder()).join(' | ')})`);
    assert((await evalJs(`document.querySelector('[data-library-sort-dir]')?.getAttribute('data-library-sort-dir')`)) === 'asc', '方向按钮显示 asc');
    await evalJs(`document.querySelector('[data-library-sort-dir]').click()`);
    await waitFor(`(() => { const c = [...document.querySelectorAll('[data-library-song]')].map(x => x.getAttribute('data-library-song')); return c.length === 4 && c[0] === '40 Align Test' && c[3] === '10 Original Song'; })()`, 10000);
    assert(JSON.stringify(await cardOrder()) === JSON.stringify(['40 Align Test', '30 Third Song', '20 Second Song', '10 Original Song']),
      '点击方向按钮 → 加入时间倒序: 晚→早');
    const prefsAfterDir = await evalJs(`JSON.parse(localStorage.getItem('osu-editor:library-view') || '{}')`);
    assert(prefsAfterDir.sortDir === 'desc' && prefsAfterDir.sortBy === 'added', `方向按钮写入 localStorage (${JSON.stringify(prefsAfterDir)})`);
    await evalJs(`document.querySelector('[data-library-sort-dir]').click()`);
    await sleep(300);
    assert(JSON.stringify(await cardOrder()) === JSON.stringify(['10 Original Song', '20 Second Song', '30 Third Song', '40 Align Test']),
      '再次点击 → 恢复正序');

    await evalJs(`document.querySelector('[data-library-metadata]').click()`);
    await sleep(300);
    text10 = await rowText('10 Original Song');
    assert((await evalJs(`document.querySelector('[data-library-metadata]')?.getAttribute('data-library-metadata')`)) === 'romanised'
      && text10.includes('Roman Artist') && text10.includes('Roman Title') && !text10.includes('原名アーティスト') && !text10.includes('原名タイトル'),
      '点击原文/罗马音按钮 → 列表行改用罗马音');
    const prefsAfterMeta = await evalJs(`JSON.parse(localStorage.getItem('osu-editor:library-view') || '{}')`);
    assert(prefsAfterMeta.metadataMode === 'romanised' && prefsAfterMeta.sortDir === 'asc',
      `显示语言写入 localStorage (${JSON.stringify(prefsAfterMeta)})`);
    await evalJs(`document.querySelector('[data-library-metadata]').click()`);
    await sleep(300);
    text10 = await rowText('10 Original Song');
    assert(text10.includes('原名アーティスト') && text10.includes('原名タイトル'), '再次点击 → 恢复原始语言');
    await shot('v711-library.png');
    // 关闭曲库 (遮罩按下+松开)
    await evalJs(`(() => { const ov = document.querySelector('[data-dialog="song-library"]'); ov.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); ov.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true })); return true; })()`);
    await waitFor(`!document.querySelector('[data-dialog="song-library"]')`);

    // ---- 一键对齐 ----
    await evalJs(`window.__osuMenuCmd({ type: 'open', folderRel: ${JSON.stringify(alignDir)}, file: ${JSON.stringify(alignFile)} }).then(() => true)`);
    await waitFor(`window.__osuStore?.beatmap?.metadata?.title === 'Align Test'`, 20000);
    await evalJs(`(() => { const s = window.__osuStore; s.beatSnap = 16; s.emit(); return s.beatSnap; })()`);
    await waitFor(`window.__osuStore?.beatmap?.metadata?.title === 'Align Test'`, 8000);
    assert(!(await evalJs(`!!document.querySelector('[data-align-all]')`)), 'v716: 未对齐时侧栏不再自动显示对齐按钮');
    const readData = () => evalJs(`(() => { const b = window.__osuStore.beatmap; return {
      snap: window.__osuStore.beatSnap,
      reds: b.timingPoints.filter(p => p.uninherited).map(p => p.time).sort((a,b) => a-b),
      greens: b.timingPoints.filter(p => !p.uninherited).map(p => p.time).sort((a,b) => a-b),
      greenRows: b.timingPoints.filter(p => !p.uninherited).sort((a,b) => a.time - b.time).map(p => ({ time: p.time, beatLength: p.beatLength })),
      objects: b.hitObjects.map(o => ({ type: o.type, time: o.time, end: o.endTime ?? null, length: o.length ?? null })),
      aligned: window.__osuStore.alignmentReport()?.aligned,
    }; })()`);
    const original = await readData();
    const objs = d => Object.fromEntries(d.objects.map(o => [o.type, o]));
    assert(JSON.stringify(original.reds) === JSON.stringify([0, 173]) && JSON.stringify(original.greens) === JSON.stringify([37, 250])
      && near(objs(original).circle.time, 100) && near(objs(original).slider.time, 1000) && near(objs(original).slider.length, 300)
      && near(objs(original).spinner.time, 2000) && near(objs(original).spinner.end, 3000) && original.aligned === false,
      `载入初始未对齐谱面 (${JSON.stringify({ reds: original.reds, greens: original.greens, aligned: original.aligned })})`);

    const clickAlign = async () => {
      await evalJs(`window.__osuMenuCmd({ type: 'timing-align-all' }).then(() => true)`);
      await waitFor(`window.__osuStore.alignmentReport()?.aligned === true`, 5000);
      await sleep(120);
    };
    const undoAndCheck = async () => {
      await evalJs(`window.__osuStore.undo(); 1`);
      await waitFor(`window.__osuStore.alignmentReport()?.aligned === false`, 5000);
      const d = await readData();
      assert(JSON.stringify(d.reds) === JSON.stringify([0, 173]) && JSON.stringify(d.greens) === JSON.stringify([37, 250])
        && near(objs(d).circle.time, 100) && near(objs(d).slider.time, 1000) && near(objs(d).slider.length, 300)
        && near(objs(d).spinner.time, 2000) && near(objs(d).spinner.end, 3000),
        '一次 Undo 恢复对齐前的全部 timing/物件/长度');
      return d;
    };
    const assert16 = d => {
      assert(JSON.stringify(d.reds) === JSON.stringify([0, 173]) && d.greens.length === 3
        && near(d.greens[0], 37) && near(d.greens[1], 250) && near(d.greens[2], 998),
        `1/16 timing 不移动: 红 ${d.reds.join(',')} / 绿 ${d.greens.map(x => +x.toFixed(3)).join(',')}`);
      const g = d.greenRows.find(x => near(x.time, 998));
      assert(!!g && near(g.beatLength, -49.5833333333, 1e-5), `1/16 滑条头新绿线 beatLength=-49.5833 (实际 ${g?.beatLength})`);
      const o = objs(d);
      assert(near(o.circle.time, 104) && near(o.slider.time, 998) && near(o.slider.length, 300)
        && near(o.spinner.time, 1998) && near(o.spinner.end, 2985),
        `1/16 物件 1/48 / 滑条长度不变 / 转盘尾: circle ${o.circle.time}, slider ${o.slider.time} len ${o.slider.length}, spinner ${o.spinner.time}→${o.spinner.end}`);
      assert(d.aligned === true, '1/16 对齐后检测 aligned=true');
    };
    // 1) 侧栏按钮 (1/16)
    await clickAlign();
    assert16(await readData());
    await undoAndCheck();
    // 2) 1/12
    await evalJs(`(() => { const s = window.__osuStore; s.beatSnap = 12; s.emit(); return true; })()`);
    await clickAlign();
    const d12 = await readData();
    assert(JSON.stringify(d12.reds) === JSON.stringify([0, 173]), `1/12 红线时间不移动 (${d12.reds.join(',')})`);
    assert(d12.greens.length === 3 && near(d12.greens[0], 37) && near(d12.greens[1], 250) && near(d12.greens[2], 998),
      '1/12 原绿线不移动, 滑条头新增绿线 at 998');
    const g12 = d12.greenRows.find(x => near(x.time, 998));
    assert(!!g12 && near(g12.beatLength, -48.6111111111, 1e-5), `1/12 滑条头新绿线 beatLength=-48.6111 (实际 ${g12?.beatLength})`);
    const o12 = objs(d12);
    assert(near(o12.circle.time, 104) && near(o12.slider.time, 998) && near(o12.slider.length, 300)
      && near(o12.spinner.time, 1998) && near(o12.spinner.end, 3023) && d12.snap === 12 && d12.aligned === true,
      `1/12 物件/长度/转盘: circle ${o12.circle.time.toFixed(3)}, slider ${o12.slider.time.toFixed(3)} len ${o12.slider.length}, spinner ${o12.spinner.time.toFixed(3)}→${o12.spinner.end.toFixed(3)}`);
    await undoAndCheck();
    // 3) 菜单命令
    await evalJs(`(() => { const s = window.__osuStore; s.beatSnap = 16; s.emit(); return true; })()`);
    await evalJs(`window.__osuMenuCmd({ type: 'timing-align-all' }).then(() => true)`);
    await waitFor(`window.__osuStore.alignmentReport()?.aligned === true`, 5000);
    assert16(await readData());
    await undoAndCheck();
    // 4) 快捷键 Ctrl+Shift+A
    await evalJs(`(() => { document.activeElement?.blur?.(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'A', code: 'KeyA', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })); return true; })()`);
    await waitFor(`window.__osuStore.alignmentReport()?.aligned === true`, 5000);
    assert16(await readData());
    await undoAndCheck();

    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V711_FAILED: ${failures} 处失败` : '\nVERIFIER_V711_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
