// v717: 曲库黑屏 (renderer OOM) — 极端 slider repeats/length/BPM 的谱面在星数计算前拦截
// 运行: npm run build 后 node verifier/v717/check.mjs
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 717, `package: osuMapEditorBuild ≥ 717 (实际 ${pkg.osuMapEditorBuild})`);
  const guard = read('src/osu/starRatingSafe.ts');
  assert(/export function isStarRatingSafe\(bm: Beatmap\)/.test(guard) && /export function computeStarRatingSafe\(bm: Beatmap\)/.test(guard)
    && /export function computeStarRatingFromText\(text: string\)/.test(guard), 'starRatingSafe: 三个安全入口导出');
  assert(/MAX_SLIDER_SLIDES = 1024/.test(guard) && /MAX_SLIDER_LENGTH = 1_000_000/.test(guard)
    && /MAX_SLIDER_NESTED = 100_000/.test(guard) && /MIN_RED_BEAT_LENGTH = 10/.test(guard) && /MAX_RED_BEAT_LENGTH = 10000/.test(guard),
    'starRatingSafe: slides / length / nested / BPM 边界');
  assert(/slides > MAX_SLIDER_SLIDES/.test(guard) && /length > MAX_SLIDER_LENGTH/.test(guard)
    && /beatLength < MIN_RED_BEAT_LENGTH \|\| tp\.beatLength > MAX_RED_BEAT_LENGTH/.test(guard), 'starRatingSafe: 极端数据检查');
  const app = read('src/App.tsx');
  assert(/import \{ computeStarRatingSafe \} from '@\/osu\/starRatingSafe'/.test(app) && /computeStarRatingSafe\(store\.beatmap\)/.test(app)
    && !/computeStarRating\(store\.beatmap\)/.test(app), 'App: 编辑器星数计算走安全入口');
  const lib = read('src/components/SongLibrary.tsx');
  assert(/computeStarRatingFromText/.test(lib) || /libraryStars/.test(lib), 'SongLibrary: 使用星级队列模块 (不变)');
  const ls = read('src/osu/libraryStars.ts');
  assert(/computeStarRatingFromText/.test(ls) && !/computeStarRating\(parseOsu/.test(ls), 'libraryStars: 主线程回退走安全入口');
  const wk = read('src/osu/libraryStar.worker.ts');
  assert(/computeStarRatingFromText\(job\.text\)/.test(wk) && !/computeStarRating\(parseOsu/.test(wk), 'libraryStar.worker: worker 走安全入口');
  const li = read('src/osu/libraryIndex.ts');
  assert(/computeStarRatingFromText\(text\)/.test(li) && !/computeStarRating\(parseOsu/.test(li), 'libraryIndex: 旧星级队列走安全入口');
  assert(/function detachString\(s: string\)/.test(li) && /title: detachString\(getKey\(meta, 'Title'\)\)/.test(li)
    && /titleUnicode: detachString\(getKey\(meta, 'TitleUnicode'\)\)/.test(li)
    && /artistUnicode: detachString\(getKey\(meta, 'ArtistUnicode'\)\)/.test(li)
    && /tags: detachString\(getKey\(meta, 'Tags'\)\)/.test(li),
    'libraryIndex: 元数据字符串脱离 .osu 源文本 (53k 曲库不累积源文件全文)');
  assert(read('src/components/SongLibrary.tsx').includes('prevStars') && /flushNow/.test(read('src/components/SongLibrary.tsx')), 'SongLibrary: v716 星数保留修复仍在');
}

console.log('== B: 纯函数');
{
  const out = buildSync({
    entryPoints: [path.join(root, 'verifier/v717/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}

console.log('== C: 真实 Electron — 曲库后台星级队列遇到极端谱面不 OOM');
{
  const tmpRoot = path.resolve(root, '..', '..', 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v717-songs-'));
  const header = (title, artist) => [
    'osu file format v14', '', '[General]', 'AudioFilename: none.mp3', 'AudioLeadIn: 0', 'PreviewTime: 1000',
    'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 0', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
    '[Metadata]', `Title:${title}`, `TitleUnicode:${title}`, `Artist:${artist}`, `ArtistUnicode:${artist}`,
    'Creator:Mapper', 'Version:Easy', 'BeatmapID:1', 'BeatmapSetID:1', '',
    '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
  ];
  const normalDir = path.join(songs, '00 Normal Song');
  const dangerDir = path.join(songs, '01 Danger Song');
  fs.mkdirSync(normalDir); fs.mkdirSync(dangerDir);
  const normal = [...header('Normal Song', 'Normal Artist'), '[TimingPoints]', '0,480,4,1,0,100,1,0', '', '[HitObjects]'];
  for (let i = 0; i < 64; i++) normal.push(`${i % 2 ? 64 : 448},${(i >> 1) % 2 ? 64 : 320},${1000 + i * 120},1,0,0:0:0:0:`);
  fs.writeFileSync(path.join(normalDir, 'Normal Song (Mapper) [Easy].osu'), normal.join('\n') + '\n');
  const danger = [...header('Danger Song', 'Danger Artist'), '[TimingPoints]', '0,480,4,1,0,100,1,0', '', '[HitObjects]',
    '256,192,0,2,0,L|456:192,8191,9000000000000000000',
  ];
  fs.writeFileSync(path.join(dangerDir, 'Danger Song (Mapper) [Easy].osu'), danger.join('\n') + '\n');

  const PORT = 9717;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT, { settingsPatch: { songsDir: songs, recents: [] } });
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
    let closed = false;
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0; const pending = new Map();
    ws.onclose = () => { closed = true; };
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 800));
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => { if (closed) return reject(new Error('closed')); const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('cdp timeout ' + method)); } }, 15000); });
    const evalJs = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900)); return r.result?.result?.value; };
    const waitFor = async (expression, timeoutMs = 30000) => { const end = Date.now() + timeoutMs; let last; while (Date.now() < end) { if (closed) throw new Error('页面已崩溃/断开'); try { last = await evalJs(expression); if (last) return last; } catch (e) { last = String(e); } await sleep(150); } throw new Error('等待超时: ' + expression + ' last=' + JSON.stringify(last)); };
    await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
    await waitFor(`!!(window.__osuStore && window.__osuStore.beatmap)`, 30000);
    await normalizeEnv(evalJs);
    await evalJs(`(() => { if (document.querySelector('[data-dialog="song-library"]')) return true; const b = document.querySelector('[data-ui-id="sidebar.left.library"]'); if (b) b.click(); return true; })()`);
    await waitFor(`!!document.querySelector('[data-dialog="song-library"]') && !!document.querySelector('[data-library-song]')`, 30000);
    await waitFor(`(() => { const cards=[...document.querySelectorAll('[data-library-song]')]; const n=cards.find(c=>/Normal Song/i.test(c.textContent||'')); const d=cards.find(c=>/Danger Song/i.test(c.textContent||'')); return !!(n && d && n.getAttribute('data-library-song-star') && d.getAttribute('data-library-song-star') === ''); })()`, 30000);
    await sleep(1500);
    const out = await evalJs(`(() => {
      const cards=[...document.querySelectorAll('[data-library-song]')];
      const pick = re => { const c=cards.find(c=>re.test(c.textContent||'')); return c ? { text:c.textContent, star:c.getAttribute('data-library-song-star'), pending: !!c.querySelector('[data-library-song-pending]') } : null; };
      return { cards: cards.length, normal: pick(/Normal Song/i), danger: pick(/Danger Song/i), alive: !!(window.__osuStore && window.__osuStore.beatmap), lib: !!document.querySelector('[data-dialog="song-library"]'), indexing: document.querySelector('[data-library-indexing]')?.getAttribute('data-library-indexing'), progress: document.querySelector('[data-library-stars-progress]')?.textContent || '' };
    })()`);
    assert(!closed && out.alive && out.lib && out.cards === 2, `曲库保持运行, 2 张卡片 (alive=${out.alive}, lib=${out.lib}, cards=${out.cards})`);
    assert(!!out.normal && !!out.normal.star && Number.isFinite(parseFloat(out.normal.star)), `正常谱面得到星数: ${out.normal?.star}`);
    assert(!!out.danger && out.danger.star === '' && out.danger.pending === true, `极端谱面跳过星数 (星数位保留 —) 且卡片仍可见 (star='${out.danger?.star}')`);
    assert(!closed, '星数队列遇到极端谱面后页面未断开 (无 renderer OOM)');
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
    const crashLog = path.join(profile, 'crash.log');
    const crashText = fs.existsSync(crashLog) ? fs.readFileSync(crashLog, 'utf8') : '';
    assert(!/render-process-gone/.test(crashText), '隔离 profile 无 render-process-gone');
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1200));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V717_FAILED: ${failures} 处失败` : '\nVERIFIER_V717_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
