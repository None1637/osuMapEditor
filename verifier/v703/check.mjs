// v703: 曲库改版 — 同曲多难度合并、组内按星数、排序加「加入时间」、排序/分组记忆、
//   星级筛选/排序真正生效 (后台 Worker 计算星级), 顶部「分组 / 排序」参考 stable/lazer。
// 运行: npm run build 后 node verifier/v703/check.mjs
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

// A. 纯函数: 分组/排序/持久化/星数搜索
{
  const result = buildSync({
    entryPoints: [path.join(root, 'verifier/v703/tests.ts')],
    bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  const code = result.outputFiles[0].text;
  await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
}

// B. 源码契约
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild === 729, `package.json: 0.1.4 + osuMapEditorBuild=729 (实际 ${pkg.osuMapEditorBuild})`);

  const view = read('src/osu/libraryView.ts');
  assert(/export function buildLibrarySongs/.test(view) && /byDir\.get\(e\.dirName\)/.test(view),
    'libraryView: buildLibrarySongs 按 dirName 合并同曲难度');
  assert(/export function sortLibrarySongs/.test(view) && /case 'added': d = orderedMetric/.test(view) && /sortDir: LibrarySortDir/.test(view),
    'libraryView: sortLibrarySongs 支持 added 与 sortDir 正/倒序 (v711)');
  assert(/export function groupLibrarySongs/.test(view) && /case 'duration'/.test(view) === false && /case 'length':/.test(view)
    && /case 'star':/.test(view) && /case 'artist':/.test(view),
    'libraryView: groupLibrarySongs 支持艺术家/星级/时长/加入时间等分组');
  assert(/LIBRARY_VIEW_STORAGE_KEY = 'osu-editor:library-view'/.test(view) && /export function saveLibraryViewPrefs/.test(view),
    'libraryView: localStorage 键 osu-editor:library-view + saveLibraryViewPrefs');
  assert(/export function compareSongDifficulties/.test(view) && /if \(as == null && bs != null\) return 1;/.test(view),
    'libraryView: 组内难度星数升序, null 末尾');

  const stars = read('src/osu/libraryStars.ts');
  assert(/export async function runLibraryStarQueue/.test(stars) && /e\.mode === 0 && e\.star == null && !e\.partial/.test(stars),
    'libraryStars: 仅 osu!standard 完整条目缺星数入队');
  assert(/new Worker\(new URL\('\.\/libraryStar\.worker\.ts', import\.meta\.url\), \{ type: 'module' \}\)/.test(stars)
    && /const STAR_BATCH = 8;/.test(stars) && /opts\.onBatch\(updates\)/.test(stars),
    'libraryStars: Worker 计算 + 每 8 张一批 onBatch (不再逐张 setState)');
  assert(/getPriorityDir/.test(stars) && /e\.dirName === prio/.test(stars), 'libraryStars: 选中歌曲/目录优先出星');
  assert(/signal\?\.addEventListener\('abort', onAbort/.test(stars) && /worker\.terminate\(\)/.test(stars), 'libraryStars: 关闭/重扫经 AbortSignal 终止 Worker');
  const worker = read('src/osu/libraryStar.worker.ts');
assert(/computeStarRatingFromText\(job\.text\)/.test(worker) && /post\(\{ type: 'result'/.test(worker),
'libraryStar.worker: 在 worker 内安全计算星数 (含 v717 极端谱面保护) 并回传结果');

  const sl = read('src/components/SongLibrary.tsx');
  assert(/import \{ runLibraryStarQueue \} from '\.\.\/osu\/libraryStars'/.test(sl) && !/import[^;]*\brunStarQueue\b/.test(sl),
    'SongLibrary: 使用新 Worker 队列, 不再 import 旧主线程 runStarQueue');
  assert(/startStarQueue\(\[\.\.\.all\], h\.name, true\)/.test(sl) && /startStarQueue\(\[\.\.\.all\], h\.name, false\)/.test(sl),
    'SongLibrary: 服务器与本地索引完成后都启动星级队列');
  assert(/startStarQueue\(libraryCache\.entries, mem\.dir\.name, true\)/.test(sl)
    && /startStarQueue\(entriesRef\.current, mem\.dir\.name, false\)/.test(sl),
    'SongLibrary: 完整会话缓存恢复后也补齐缺失星数');
  assert(/saveLibraryViewPrefs\(\{ sortBy, sortDir, groupBy, metadataMode \}\)/.test(sl) && /loadLibraryViewPrefs\(\)\.sortBy/.test(sl)
    && /loadLibraryViewPrefs\(\)\.groupBy/.test(sl) && /loadLibraryViewPrefs\(\)\.sortDir/.test(sl)
    && /loadLibraryViewPrefs\(\)\.metadataMode/.test(sl),
    'SongLibrary: 排序/方向/分组/显示语言初值读取与变更写回 localStorage (v711)');
  assert(/data-library-group\b/.test(sl) && /data-library-sort\b/.test(sl) && /library\.sort_added/.test(sl),
    'SongLibrary: 顶部「分组/排序」下拉含 added 排序');
  assert(/data-library-difficulty-count/.test(sl) && /data-library-difficulty=/.test(sl) && /library\.song_difficulties_sorted/.test(sl),
    'SongLibrary: 右侧选中歌曲显示难度列表 (带数量与星序说明)');
  assert(/if \(row\.kind === 'group'\)/.test(sl) && /rows\.slice\(winStart, winEnd\)/.test(sl) && /rowTops/.test(sl),
    'SongLibrary: 左栏歌曲卡片 + 分组标题混合行虚拟化');

  const zh = read('src/i18n/dicts/zh-CN/library.ts');
  for (const k of ['group_label', 'group_none', 'group_artist', 'group_star', 'sort_label', 'sort_added',
    'song_diff_count', 'song_difficulties', 'song_difficulties_sorted', 'stars_progress', 'stars_search_hint', 'added_label']) {
    assert(zh.includes(`'library.${k}':`), `zh-CN 词典含 library.${k}`);
  }
  assert(/library\.group_song_count|library\.group_unknown|library\.star_pending/.test(zh), 'zh-CN 词典含分组数量/未知/待算星数兜底');
}

// C. 真实 Electron: 临时 Songs 曲库 → 索引/星数/分组/排序/记忆
{
  const tmpRoot = path.resolve(root, '..', '..', 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v703-songs-'));
  const writeMap = (dir, file, meta, count, step, spread) => {
    fs.mkdirSync(path.join(songs, dir), { recursive: true });
    const lines = [
      'osu file format v14', '', '[General]', 'AudioFilename: audio.mp3', 'Mode: 0', '',
      '[Metadata]', `Title:${meta.title}`, `TitleUnicode:${meta.title}`, `Artist:${meta.artist}`, `ArtistUnicode:${meta.artist}`,
      `Creator:${meta.creator}`, `Version:${meta.version}`, `BeatmapID:${meta.id}`, `BeatmapSetID:${meta.set}`, '',
      '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5',
      'SliderMultiplier:1.4', 'SliderTickRate:1', '', '[TimingPoints]', '0,500,4,1,0,100,1,0', '', '[HitObjects]',
    ];
    for (let i = 0; i < count; i++) {
      const x = spread === 0 ? 256 : (i % 2 ? 64 : 448);
      const y = spread === 0 ? 192 : (i % 2 ? 64 : 320);
      lines.push(`${x},${y},${1000 + i * step},1,0,0:0:0:0:`);
    }
    const p = path.join(songs, dir, file);
    fs.writeFileSync(p, lines.join('\n') + '\n');
    return p;
  };
  const p1 = writeMap('10 Alpha - Song One', 'easy.osu', { title: 'Song One', artist: 'Alpha', creator: 'Mapper A', version: 'Easy', id: 1, set: 10 }, 5, 500, 0);
  const p2 = writeMap('10 Alpha - Song One', 'hard.osu', { title: 'Song One', artist: 'Alpha', creator: 'Mapper A', version: 'Hard', id: 2, set: 10 }, 80, 160, 380);
  const p3 = writeMap('20 Beta - Song Two', 'medium.osu', { title: 'Song Two', artist: 'Beta', creator: 'Mapper B', version: 'Medium', id: 3, set: 20 }, 30, 220, 100);
  const p4 = writeMap('30 Gamma - Song Three', 'easy.osu', { title: 'Song Three', artist: 'Gamma', creator: 'Mapper C', version: 'Easy', id: 4, set: 30 }, 6, 600, 0);
  fs.utimesSync(p1, new Date('2024-01-01T00:00:00Z'), new Date('2024-01-01T00:00:00Z'));
  fs.utimesSync(p2, new Date('2024-01-01T00:00:00Z'), new Date('2024-01-01T00:00:00Z'));
  fs.utimesSync(p3, new Date('2024-06-01T00:00:00Z'), new Date('2024-06-01T00:00:00Z'));
  fs.utimesSync(p4, new Date('2024-12-01T00:00:00Z'), new Date('2024-12-01T00:00:00Z'));

  const PORT = 9703;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT, {
    settingsPatch: { songsDir: songs, osuPath: tmpRoot, recents: [] },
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
        await sleep(300);
      }
      throw new Error('等待超时: ' + expression + ' last=' + JSON.stringify(last));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await waitFor(`!!(window.__osuStore && document.querySelector('[data-dialog="song-library"]'))`);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(300);
    await waitFor(`!document.body.innerText.includes('Choose your language')`);
    await evalJs(`(() => {
      window.__v703Set = (el, value) => {
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      return 'helpers';
    })()`);

    console.log('== C1) 同曲多难度合并 + 星数后台补齐');
    const cardsExpr = `[...document.querySelectorAll('[data-library-song]')]`;
    await waitFor(`(() => { const c = ${cardsExpr}; return c.length === 3 && c.every(x => x.getAttribute('data-library-song-star')) && !document.querySelector('[data-library-stars-progress="running"]') ? true : false; })()`);
    let cards = await evalJs(`(${cardsExpr}).map(x => ({ key: x.getAttribute('data-library-song'), star: x.getAttribute('data-library-song-star'), diffs: x.getAttribute('data-library-song-difficulty-count') }))`);
    assert(cards.length === 3, `4 个难度文件合并为 3 张歌曲卡片 (${cards.map(c => c.key).join(' / ')})`);
    const one = cards.find(c => c.key === '10 Alpha - Song One');
    assert(one && one.diffs === '2' && one.star, `歌曲 One 含 2 个难度且已显示最高星数 (${JSON.stringify(one)})`);
    assert(cards.every(c => Number(c.star) > 0), `后台 Worker 已为全部 osu!standard 条目算出星数 (${cards.map(c => c.star).join(', ')})`);

    console.log('== C2) 选中歌曲 → 右侧难度列表按星数升序');
    await evalJs(`document.querySelector('[data-library-song="10 Alpha - Song One"]').click()`);
    await sleep(350);
    const right = await evalJs(`(() => ({
      count: document.querySelector('[data-library-difficulty-count]')?.getAttribute('data-library-difficulty-count'),
      rows: [...document.querySelectorAll('[data-library-difficulty]')].map(e => ({ key: e.getAttribute('data-library-difficulty'), star: e.getAttribute('data-library-difficulty-star') })),
    }))()`);
    assert(right.count === '2' && right.rows.length === 2, `右侧显示选中歌曲的 2 个难度 (${JSON.stringify(right.rows)})`);
    assert(right.rows.every(r => r.star) && Number(right.rows[0].star) <= Number(right.rows[1].star)
      && right.rows[0].key.endsWith('easy.osu') && right.rows[1].key.endsWith('hard.osu'),
      `右侧难度按星数升序 Easy→Hard (${right.rows.map(r => r.star).join(' → ')})`);

    console.log('== C3) 星级排序生效');
    await evalJs(`window.__v703Set(document.querySelector('[data-library-sort]'), 'star')`);
    await sleep(350);
    cards = await evalJs(`(${cardsExpr}).map(x => ({ key: x.getAttribute('data-library-song'), star: Number(x.getAttribute('data-library-song-star')) }))`);
    assert(cards.every((c, i) => i === 0 || cards[i - 1].star <= c.star), `按星级排序后歌曲卡片为升序 (${cards.map(c => c.key + ':' + c.star).join(' | ')})`);
    assert(new Set(cards.map(c => c.star)).size >= 2, '不同难度的歌曲最高星数不同, 排序有可观察结果');
    const savedSort = await evalJs(`JSON.parse(localStorage.getItem('osu-editor:library-view') || '{}')`);
    assert(savedSort.sortBy === 'star', `排序类别 star 已写入 localStorage (${JSON.stringify(savedSort)})`);

    console.log('== C4) 分组下拉生效 + 加入时间排序');
    await evalJs(`window.__v703Set(document.querySelector('[data-library-group]'), 'artist')`);
    await sleep(350);
    const groupInfo = await evalJs(`(() => ({
      groups: [...document.querySelectorAll('[data-library-group-row]')].map(e => ({ key: e.getAttribute('data-library-group-row'), label: e.getAttribute('data-library-group-label') })),
      cards: ${cardsExpr}.length,
    }))()`);
    assert(groupInfo.groups.length === 3 && groupInfo.groups.map(g => g.label).join(',') === 'Alpha,Beta,Gamma' && groupInfo.cards === 3,
      `艺术家分组: 3 组 + 3 张歌曲卡片 (${JSON.stringify(groupInfo.groups)})`);
    await evalJs(`window.__v703Set(document.querySelector('[data-library-group]'), 'none'); window.__v703Set(document.querySelector('[data-library-sort]'), 'added')`);
    await sleep(350);
    const addedOrder = await evalJs(`(${cardsExpr}).map(x => x.getAttribute('data-library-song'))`);
    assert(JSON.stringify(addedOrder) === JSON.stringify(['10 Alpha - Song One', '20 Beta - Song Two', '30 Gamma - Song Three']),
      `加入时间正序: 最早修改时间在前 (${addedOrder.join(' | ')})`);
    assert((await evalJs(`JSON.parse(localStorage.getItem('osu-editor:library-view') || '{}')`)).sortBy === 'added', '排序类别 added 写入 localStorage');

    console.log('== C5) 星级筛选生效 (按全部歌曲最高星数动态取阈值)');
    const maxStars = (await evalJs(`(${cardsExpr}).map(x => Number(x.getAttribute('data-library-song-star')))`)).sort((a, b) => a - b);
    const distinct = [...new Set(maxStars)];
    assert(distinct.length >= 2, `存在可用于筛选的星数差异 (${distinct.join(', ')})`);
    const threshold = (distinct[0] + distinct[1]) / 2;
    const expected = maxStars.filter(x => x > threshold).length;
    await evalJs(`window.__v703Set(document.querySelector('#library-search input') || document.querySelector('[data-library-search]') || document.querySelector('input[placeholder^="Search"]'), 'star>${threshold.toFixed(3)}')`);
    await sleep(400);
    await waitFor(`(${cardsExpr}).length === ${expected}`);
    const filtered = await evalJs(`(() => ({ count: ${cardsExpr}.length, text: document.body.innerText }))()`);
    assert(filtered.count === expected && expected > 0 && expected < 3,
      `搜索 star>${threshold.toFixed(3)} 只留下 ${expected} 首符合条件的歌曲 (实际 ${filtered.count})`);
    await evalJs(`window.__v703Set(document.querySelector('input[placeholder^="Search"]'), '')`);
    await sleep(350);
    await waitFor(`(${cardsExpr}).length === 3`);

    console.log('== C6) 排序/分组记忆 (刷新后恢复)');
    await evalJs(`window.__v703Set(document.querySelector('[data-library-sort]'), 'star'); window.__v703Set(document.querySelector('[data-library-group]'), 'artist')`);
    await sleep(400);
    const preReload = await evalJs(`JSON.parse(localStorage.getItem('osu-editor:library-view') || '{}')`);
    assert(preReload.sortBy === 'star' && preReload.groupBy === 'artist', `刷新前偏好为 star/artist (${JSON.stringify(preReload)})`);
    await send('Page.reload', { ignoreCache: true });
    await waitFor(`!!(window.__osuStore && document.querySelector('[data-dialog="song-library"]'))`, 40000);
    await waitFor(`(() => { const c = ${cardsExpr}; return c.length === 3 && c.every(x => x.getAttribute('data-library-song-star')) && document.querySelectorAll('[data-library-group-row]').length === 3 ? true : false; })()`, 40000);
    await evalJs(`(() => {
      window.__v703Set = (el, value) => {
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
        el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      return 'helpers-reloaded';
    })()`);
    const afterReload = await evalJs(`(() => ({
      sort: document.querySelector('[data-library-sort]')?.value,
      group: document.querySelector('[data-library-group]')?.value,
      groups: document.querySelectorAll('[data-library-group-row]').length,
      stars: (${cardsExpr}).map(x => Number(x.getAttribute('data-library-song-star'))),
      stored: JSON.parse(localStorage.getItem('osu-editor:library-view') || '{}'),
    }))()`);
    assert(afterReload.sort === 'star' && afterReload.group === 'artist' && afterReload.groups === 3,
      `刷新后仍为 排序=star / 分组=artist, 且 3 个分组恢复正常 (${JSON.stringify(afterReload)})`);
    assert(afterReload.stored.sortBy === 'star' && afterReload.stored.groupBy === 'artist', '刷新后 localStorage 偏好保留');
    await evalJs(`window.__v703Set(document.querySelector('[data-library-group]'), 'none')`);
    await sleep(350);
    const sortedStars = await evalJs(`(${cardsExpr}).map(x => Number(x.getAttribute('data-library-song-star')))`);
    assert(sortedStars.every((x, i) => i === 0 || sortedStars[i - 1] <= x), `刷新后切回不分组, 星级排序仍生效 (${sortedStars.join(', ')})`);
    await evalJs(`window.__v703Set(document.querySelector('[data-library-group]'), 'artist')`);
    await sleep(350);

    await evalJs(`window.__osuSetLang && window.__osuSetLang('zh-CN')`);
    await sleep(300);
    await evalJs(`document.querySelector('[data-library-song="10 Alpha - Song One"]')?.click()`);
    await sleep(350);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result?.data) fs.writeFileSync(path.join(tmpRoot, 'v703-library.png'), Buffer.from(shot.result.data, 'base64'));
    assert(!!shot.result?.data && fs.existsSync(path.join(tmpRoot, 'v703-library.png')), '曲库界面截图已保存到 tmp/v703-library.png');
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 900));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V703_FAILED: ${failures} 处失败` : '\nVERIFIER_V703_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
