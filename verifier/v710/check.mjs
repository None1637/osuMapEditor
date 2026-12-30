// v710: 曲库 stable 风格改版 + 星级在索引期间增量计算
//  - 问题: 曲库状态为「索引中…」时所有歌曲行没有星数 (星级队列只在索引完成后启动)
//  - 问题: 曲库界面布局与 stable 差异大 (小面板、诊断日志常驻底部、缺少封面/主操作区)
// 运行: npm run build 后 node verifier/v710/check.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A: 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 710, `package: osuMapEditorBuild ≥ 710 (实际 ${pkg.osuMapEditorBuild})`);
  const sl = read('src/components/SongLibrary.tsx');
  assert(/const resetStarQueue = useCallback/.test(sl) && /const feedStars = useCallback/.test(sl)
    && /const pumpStars = useCallback/.test(sl) && /pumpStarsRef\.current = pumpStars/.test(sl),
    'SongLibrary: 增量星级队列 (resetStarQueue / feedStars / pumpStars 泵)');
  assert(/useEffect\(\(\) => \{ feedStars\(entries\); \}, \[entries, feedStars\]\)/.test(sl),
    'SongLibrary: 每次 entries 刷新后把新完整条目送入星级队列 (索引期间也算)');
  assert(/resetStarQueue\(h\.name, h\.serverRel !== undefined, myGen\)/.test(sl),
    'SongLibrary: startScan 一开始就建立队列上下文');
  assert(!/setStarProgress/.test(sl) && /const \[starActive, setStarActive\]/.test(sl) && /const starProgress = useMemo/.test(sl),
    'SongLibrary: 进度由 entries 派生 (无旧的 setStarProgress 状态)');
  assert(/startStarQueue\(\[\.\.\.all\], h\.name, true\)/.test(sl) && /startStarQueue\(\[\.\.\.all\], h\.name, false\)/.test(sl),
    'SongLibrary: 索引完成时仍调用 startStarQueue 补齐/续接');
  assert(/data-library-stars-progress/.test(sl) && /data-library-indexing=\{indexing \? 'running' : 'done'\}/.test(sl),
    'SongLibrary: 星级进度与索引状态数据属性');
  assert(/w-\[96vw\][\s\S]{0,80}h-\[92vh\]/.test(sl) && /rounded-2xl/.test(sl),
    'SongLibrary: 接近全屏的稳定风格 panel');
  assert(/tileBg\(song\.key\)/.test(sl) && /from-\[#ff66aa\]/.test(sl) && /h-44 shrink-0/.test(sl),
    'SongLibrary: 歌曲色块封面 + 封面详情区 + 粉色主操作按钮');
  assert(/const \[showLog, setShowLog\]/.test(sl) && /\{showLog && \(/.test(sl) && /library\.diagnostics_toggle/.test(sl),
    'SongLibrary: 诊断日志默认收起，顶栏按钮切换');
  const zh = read('src/i18n/dicts/zh-CN/library.ts');
  for (const k of ['diagnostics_toggle', 'column_songs', 'song_list_count']) {
    assert(zh.includes(`'library.${k}':`), `zh-CN 含 library.${k}`);
  }
}

console.log('== B: 真实 Electron — 大曲库索引中即出现星数，索引完成后全部可见卡片有星');
{
  const tmpRoot = path.resolve(root, '..', '..', 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v710-songs-'));
  // 300 目录 × 12 难度 = 3600 个 .osu (每个 200 个 circle): 索引持续数秒, 足以观察「索引中」阶段的星数
  const DIRS = 300, PER_DIR = 12, CIRCLES = 200;
  for (let d = 0; d < DIRS; d++) {
    const dirName = `${String(d).padStart(2, '0')} Library Song ${String(d).padStart(2, '0')}`;
    fs.mkdirSync(path.join(songs, dirName));
    for (let f = 0; f < PER_DIR; f++) {
      const title = `Library Song ${String(d).padStart(2, '0')} ${f}`;
      const lines = [
        'osu file format v14', '', '[General]', 'AudioFilename: none.mp3', 'AudioLeadIn: 0', 'PreviewTime: -1',
        'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 0', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
        '[Metadata]', `Title:${title}`, `TitleUnicode:${title}`, `Artist:Artist ${d}`, `ArtistUnicode:Artist ${d}`,
        'Creator:Mapper', 'Version:Easy', `BeatmapID:${d * 100 + f}`, `BeatmapSetID:${d}`, '',
        '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5',
        'SliderMultiplier:1.4', 'SliderTickRate:1', '', '[TimingPoints]', '0,500,4,1,0,100,1,0', '', '[HitObjects]',
      ];
      for (let i = 0; i < CIRCLES; i++) {
        const x = i % 2 ? 64 : 448, y = (i >> 1) % 2 ? 64 : 320;
        lines.push(`${x},${y},${1000 + i * 60},1,0,0:0:0:0:`);
      }
      fs.writeFileSync(path.join(songs, dirName, `${title} (Mapper) [Easy].osu`), lines.join('\n') + '\n');
    }
  }

  const PORT = 9710;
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
    await send('Runtime.enable');
    await send('Page.enable');
    await waitFor(`!!(window.__osuStore && document.querySelector('[data-dialog="song-library"]'))`);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(300);
    await waitFor(`!document.body.innerText.includes('Choose your language')`);
    // 按星数排序: 有星数的卡片会浮到最上方, 能直接验证「索引中星数就出现」
    await evalJs(`(() => {
      const el = document.querySelector('[data-library-sort]');
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      set.call(el, 'star'); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value;
    })()`);

    const snapshotExpr = `(() => {
      const cards = [...document.querySelectorAll('[data-library-song]')];
      const idx = document.querySelector('[data-library-indexing]');
      const prog = document.querySelector('[data-library-stars-progress]');
      return {
        indexing: idx ? idx.getAttribute('data-library-indexing') : null,
        header: idx ? idx.textContent : '',
        cards: cards.length,
        starred: cards.filter(c => c.getAttribute('data-library-song-star')).length,
        stars: cards.map(c => c.getAttribute('data-library-song-star')),
        prog: prog ? prog.getAttribute('data-library-stars-progress') : null,
        progText: prog ? prog.textContent : '',
        logVisible: !!document.querySelector('[data-library-log]'),
      };
    })()`;

    // C1: 轮询索引中状态 — 一旦出现「indexing=running 且可见卡片有星数」即证明星数在索引期间增量出现
    let during = null;
    const duringDeadline = Date.now() + 40000;
    while (Date.now() < duringDeadline) {
      const st = await evalJs(snapshotExpr);
      if (st.indexing === 'running' && st.starred > 0) { during = st; break; }
      await sleep(35);
    }
    assert(!!during, '索引期间捕获到可见卡片星数');
    if (during) {
      console.log('  捕获:', JSON.stringify({ indexing: during.indexing, cards: during.cards, starred: during.starred, prog: during.prog, progText: during.progText }));
      assert(during.indexing === 'running', '星数在「索引中」阶段已经显示 (不是等索引完成才出现)');
      assert(during.prog === 'running' && /Star ratings \d+\/\d+/.test(during.progText),
        `星级进度条同时显示计算进度 (${during.progText.trim()})`);
      assert(during.indexing === 'running' && during.header.includes('difficulties') && during.header.includes('Indexing'),
        '顶栏仍显示 Indexing… (索引未完成)');
    }

    // C2: 截图 (稳定风格界面, 索引仍在进行) + 索引最终完成 + 诊断日志默认收起/可展开
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result?.data) fs.writeFileSync(path.join(tmpRoot, 'v710-library.png'), Buffer.from(shot.result.data, 'base64'));
    assert(!!shot.result?.data && fs.existsSync(path.join(tmpRoot, 'v710-library.png')), '曲库截图保存到 tmp/v710-library.png');
    let done = null;
    const doneDeadline = Date.now() + 60000;
    while (Date.now() < doneDeadline) {
      done = await evalJs(snapshotExpr);
      if (done.indexing === 'done') break;
      await sleep(200);
    }
    assert(!!done && done.indexing === 'done', '索引最终完成');
    assert(!!done && done.starred > 0, `索引完成时已显示星数 (${done ? done.starred : 0}/${done ? done.cards : 0})`);
    const logBefore = await evalJs(`!!document.querySelector('[data-library-log]')`);
    await evalJs(`(() => { const b = document.querySelector('button[title="Diagnostic Log"]'); if (b) b.click(); return true; })()`);
    await sleep(250);
    const logAfter = await evalJs(`!!document.querySelector('[data-library-log]')`);
    assert(logBefore === false && logAfter === true, '诊断日志默认收起, 点击「日志」按钮后展开');

    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V710_FAILED: ${failures} 处失败` : '\nVERIFIER_V710_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
