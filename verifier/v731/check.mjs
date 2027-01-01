// v731: release/服务器曲库持久索引 — 完整扫描写入完整性标记; 再次启动直接复用缓存, 不再每次遍历整棵 Songs 目录
//  - 现象: 每次打开曲库都显示「索引中」很久; 实测每次启动都拉取全部分页清单并对每个 .osu 重新 stat (53k 文件数分钟)
//  - 修复: 完整扫描结束写元数据 (完成/条目数/Songs 绝对路径); 启动有完整标记时直接恢复, 只在手动「重新扫描」/无标记时完整校验
//  - 扫描开始时先把标记置为未完成, 扫描中的完成条目仍写回作为续扫进度; 只有完整结束才标记可复用
// 运行: npm run build 后 node verifier/v731/check.mjs
import { build } from 'esbuild';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 731, `package: 0.1.4 + osuMapEditorBuild ≥ 731 (实际 ${pkg.osuMapEditorBuild})`);
  const lib = read('src/osu/library.ts');
  const helper = read('src/osu/libraryCache.ts');
  assert(/export interface LibraryIndexMeta/.test(helper) && /export function canTrustServerIndexCache/.test(helper)
    && /export function makeCompleteIndexMeta/.test(helper), 'libraryCache: 完整性标记类型 + 信任判断纯函数 + 完整元数据构造');
  assert(/export async function idbLibraryIndexMetaGet/.test(lib) && /export async function idbLibraryIndexMetaPut/.test(lib),
    'library: 索引完整性标记独立存取 (settings store, 不改条目数组结构)');
  const sl = read('src/components/SongLibrary.tsx');
  assert(/idbLibraryIndexMetaGet/.test(sl) && /idbLibraryIndexMetaPut\(h\.name, makeCompleteIndexMeta\(completeEntries\.length, scanRootPath\)\)/.test(sl),
    'SongLibrary: 启动读标记, 完整扫描写标记 (含 Songs 绝对路径)');
  assert(/canTrustServerIndexCache\(meta, cachedNow\.length, rootPath\)/.test(sl),
    'SongLibrary: 只有完整标记 + 条目数一致 + 目录归属一致才直接复用缓存');
  const trustedAt = sl.indexOf('canTrustServerIndexCache(meta, cachedNow.length, rootPath)');
  const fastLogAt = sl.indexOf('library.restored_from_index_cache_fast');
  const manifestAt = sl.indexOf('for await (const files of scanServerFileManifest');
  assert(trustedAt > 0 && fastLogAt > trustedAt && manifestAt > fastLogAt,
    'SongLibrary: 完整缓存恢复在分页清单遍历之前');
  const trustedBlock = sl.slice(trustedAt, manifestAt);
  assert(/scanDoneRef\.current = true;[\s\S]{0,400}startStarQueue\(\[\.\.\.cached\], h\.name, true\);/.test(trustedBlock)
    && /verifyServerIndexInBackground\(h, rootPath, myGen\)/.test(trustedBlock) && /return;/.test(trustedBlock),
    'v733: 完整缓存恢复后立即显示; 本次会话首次在后台静默校验一次 (自动发现关闭期间的外部改动)');
  const invalidateServerAt = sl.indexOf('idbLibraryIndexMetaPut(h.name, makeIncompleteIndexMeta(rootPath))');
  assert(invalidateServerAt > fastLogAt && invalidateServerAt < manifestAt,
    'SongLibrary: 进入完整校验前先把完整性标记置为未完成 (中途关闭的进度下次继续校验)');
  assert(/void idbLibraryIndexPut\(ctx\.rootName, entriesRef\.current\.filter\(e => !e\.partial\)\)/.test(sl),
    'SongLibrary: 星级队列仍写回已完成条目作为续扫进度 (不会影响完整性判断)');
  assert(/idbLibraryIndexMetaPut\(h\.name, makeIncompleteIndexMeta\(\)\)/.test(sl), 'SongLibrary: 原生模式扫描开始同样置为未完成');
  assert(/idbLibraryIndexPut\(h\.name, completeEntries\)/.test(sl) && !/idbLibraryIndexPut\(h\.name, all\.filter\(e => !e\.partial\)\)/.test(sl),
    'SongLibrary: 完整写入使用 entriesRef (保留已算星级), 不再写未含星数的 all');
  assert(/startScan\(dir, null, false, false, server\.songsDir\)/.test(sl), 'SongLibrary: 服务器启动传入 Songs 绝对路径');
  const zh = read('src/i18n/dicts/zh-CN/library.ts');
  assert(zh.includes("'library.restored_from_index_cache_fast':"), 'zh-CN: 新增「直接恢复索引缓存」日志文案');
  const main = read('electron/main.cjs');
  assert(/OSU_VERIFIER_PORT/.test(main) && /preferredPort/.test(main), 'main: 验证器可指定服务端口 (两次启动共用 origin 才能验证持久缓存)');
}

console.log('== B) 纯函数: 完整性信任判断');
{
  const res = await build({
    entryPoints: [path.join(root, 'verifier/v731/tests.ts')], bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 首次完整索引写标记; 再次启动直接复用缓存 (不请求清单/批读); 旧缓存无标记时校验一次');
{
  const tmpRoot = path.resolve(root, '..', '..', 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v731-songs-'));
  const profile = fs.mkdtempSync(path.join(tmpRoot, 'v731-profile-'));
  const osuDir = path.join(tmpRoot, 'v731-osu-' + path.basename(songs));
  fs.mkdirSync(osuDir, { recursive: true });
  const DIRS = 6, PER_DIR = 2, TOTAL = DIRS * PER_DIR;
  const rootKey = path.basename(songs); // 服务器模式缓存 key = Songs 目录 basename (正式环境为 Songs)
  for (let d = 0; d < DIRS; d++) {
    const dirName = `V731 Song ${String(d).padStart(2, '0')}`;
    fs.mkdirSync(path.join(songs, dirName));
    for (let f = 0; f < PER_DIR; f++) {
      const title = `V731 Song ${String(d).padStart(2, '0')} ${f}`;
      const lines = [
        'osu file format v14', '', '[General]', 'AudioFilename: none.mp3', 'AudioLeadIn: 0', 'PreviewTime: -1',
        'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 3', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
        '[Metadata]', `Title:${title}`, `TitleUnicode:${title}`, `Artist:V731 Artist ${d}`, `ArtistUnicode:V731 Artist ${d}`,
        'Creator:Mapper', 'Version:Easy', `BeatmapID:${731000 + d * 10 + f}`, `BeatmapSetID:${731000 + d}`, '',
        '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5',
        'SliderMultiplier:1.4', 'SliderTickRate:1', '', '[TimingPoints]', '0,500,4,1,0,100,1,0', '', '[HitObjects]',
        '64,192,1000,1,0,0:0:0:0:', '192,192,1300,1,0,0:0:0:0:',
      ];
      fs.writeFileSync(path.join(songs, dirName, `${title} (Mapper) [Easy].osu`), lines.join('\n') + '\n');
    }
  }
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({
    osuPath: osuDir, songsDir: songs, skinDir: null, recents: [],
  }, null, 2) + '\n');

  const electronPath = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
  const appPort = await freePort();
  function spawnApp(cdpPort) {
    const env = { ...process.env, OSU_VERIFIER: '1', OSU_VERIFIER_PORT: String(appPort) };
    delete env.ELECTRON_RUN_AS_NODE;
    return spawn(electronPath, ['.', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`], { cwd: root, stdio: 'ignore', env });
  }
  async function stop(proc) {
    try { proc.kill(); } catch { /* exited */ }
    await new Promise(res => {
      if (proc.exitCode !== null) return res();
      const t = setTimeout(res, 8000);
      proc.once('exit', () => { clearTimeout(t); res(); });
    });
    await sleep(1000);
  }
  async function connect(cdpPort) {
    let target;
    for (let i = 0; i < 160 && !target; i++) {
      try {
        const ts = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json();
        target = ts.find(t => t.type === 'page' && /^http:\/\/127\.0\.0\.1:\d+\//.test(t.url));
      } catch { /* not ready */ }
      if (!target) await sleep(250);
    }
    if (!target) throw new Error('找不到 Electron 页面目标');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 400));
      }
    };
    const send = (method, params = {}) => new Promise(resolve => {
      const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
    });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error(JSON.stringify(r.error).slice(0, 600));
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    const waitFor = async (expression, timeoutMs = 30000) => {
      const end = Date.now() + timeoutMs;
      let last;
      while (Date.now() < end) {
        try { last = await evalJs(expression); if (last) return last; } catch { /* 页面刷新中 */ }
        await sleep(100);
      }
      throw new Error('等待超时: ' + expression + ' last=' + JSON.stringify(last));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    return { ws, send, evalJs, waitFor, errors };
  }
  const cacheInfoExpr = `(async () => {
    const req = indexedDB.open('osu-map-editor');
    const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
    const read = (store, key) => new Promise((res, rej) => {
      const tx = db.transaction(store, 'readonly');
      const r = tx.objectStore(store).get(key);
      r.onsuccess = () => res(r.result ?? null); r.onerror = () => rej(r.error);
    });
    const entries = await read('libraryIndex', ${JSON.stringify(rootKey)});
    const meta = await read('settings', ${JSON.stringify('libraryIndexMeta:' + rootKey)});
    db.close();
    return { entries: entries ? entries.length : 0, meta: meta || null };
  })()`;
  const readyExpr = `!!(window.__osuStore && document.querySelector('[data-dialog="song-library"]'))`;
  const spySource = `(() => {
    window.__v731FetchCalls = [];
    const orig = window.fetch;
    window.fetch = function(input, init) {
      try {
        const u = typeof input === 'string' ? input : (input && input.url) || '';
        if (u.indexOf('api/local-fs/') >= 0) window.__v731FetchCalls.push(u);
      } catch { /* ignore */ }
      return orig.apply(this, arguments);
    };
  })();`;
  const doneExpr = `(() => {
    const el = document.querySelector('[data-library-indexing]');
    return el && el.getAttribute('data-library-indexing') === 'done' && el.textContent.indexOf('${TOTAL} difficulties') >= 0;
  })()`;

  // 第一次启动: 无缓存 → 完整索引 → 写条目与完整性标记
  let proc = null, cdp = null;
  try {
    const cdpPort = await freePort();
    proc = spawnApp(cdpPort);
    cdp = await connect(cdpPort);
    await cdp.waitFor(readyExpr, 40000);
    await cdp.evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(300);
    let info = null;
    const firstEnd = Date.now() + 60000;
    while (Date.now() < firstEnd) {
      info = await cdp.evalJs(cacheInfoExpr).catch(() => null);
      if (info && info.entries === TOTAL && info.meta && info.meta.complete === true) break;
      await sleep(200);
    }
    assert(info?.entries === TOTAL, `首次启动完整索引写入 ${TOTAL} 条缓存 (实际 ${info?.entries})`);
    assert(info?.meta?.v === 1 && info.meta.complete === true && info.meta.entries === TOTAL,
      `首次完整索引写入完整性标记 (v/完成/条目数) (${JSON.stringify(info?.meta)})`);
    assert(info?.meta?.rootPath === songs, '完整性标记记录当前 Songs 绝对路径');
    assert(!!(await cdp.waitFor(doneExpr, 30000).catch(() => null)), '首次索引完成后界面退出「索引中」状态并显示全部难度');
    assert(cdp.errors.length === 0, `首次启动无未捕获页面异常 (${cdp.errors.slice(0, 1).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: 第一次启动异常 —', String(e).slice(0, 900));
  } finally {
    try { cdp?.ws.close(); } catch { /* closed */ }
    if (proc) await stop(proc);
  }

  // 第二次启动: 完整缓存 → 首屏直接恢复; 本次会话首次后台静默校验一次, 未变更文件不重读
  try {
    const cdpPort = await freePort();
    proc = spawnApp(cdpPort);
    cdp = await connect(cdpPort);
    await cdp.waitFor(readyExpr, 40000);
    await cdp.evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    const beforeReload = await cdp.evalJs(cacheInfoExpr).catch(() => null);
    const beforeSavedAt = beforeReload?.meta?.savedAt ?? 0;
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: spySource });
    await cdp.send('Page.reload', { ignoreCache: true });
    await cdp.waitFor(readyExpr, 40000);
    await cdp.evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await cdp.waitFor(doneExpr, 30000);
    let infoB = null;
    const endB = Date.now() + 20000;
    while (Date.now() < endB) {
      infoB = await cdp.evalJs(cacheInfoExpr).catch(() => null);
      if (infoB && infoB.meta && infoB.meta.complete === true && infoB.meta.savedAt > beforeSavedAt) break;
      await sleep(200);
    }
    assert(!!infoB && infoB.meta && infoB.meta.savedAt > beforeSavedAt, `第二次启动后台静默校验完成 (savedAt ${beforeSavedAt} → ${infoB?.meta?.savedAt})`);
    await sleep(300);
    const fetches = await cdp.evalJs(`window.__v731FetchCalls || []`);
    const manifestCalls = fetches.filter(u => u.includes('tree-page'));
    const batchCalls = fetches.filter(u => u.includes('read-batch'));
    assert(manifestCalls.length > 0, `第二次启动在后台静默校验 (tree-page ${manifestCalls.length} 次)`);
    assert(batchCalls.length === 0, `未变更文件不重新读取 (read-batch ${batchCalls.length} 次)`);
    const headerText = await cdp.evalJs(`document.querySelector('[data-library-indexing]')?.textContent || ''`);
    assert(headerText.includes(`${TOTAL} difficulties`), `第二次启动直接显示 ${TOTAL} 个难度 (${headerText.trim()})`);
    await cdp.evalJs(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.getAttribute('title') === 'Diagnostic Log'); if (b) b.click(); return !!b; })()`);
    await sleep(300);
    const logText = await cdp.evalJs(`document.querySelector('[data-library-log]')?.textContent || ''`);
    assert(logText.includes(`Restored ${TOTAL} difficulties from index cache (no rescan)`),
      `诊断日志说明直接恢复持久缓存 (末尾: ${logText.slice(-140)})`);
    assert(cdp.errors.length === 0, `第二次启动无未捕获页面异常 (${cdp.errors.slice(0, 1).join(' | ')})`);

    // 旧版缓存 (缺少完整性标记): 仍先显示旧列表, 再完整校验一次并写回标记
    await cdp.evalJs(`(async () => {
      const req = indexedDB.open('osu-map-editor');
      const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
      await new Promise((res, rej) => {
        const tx = db.transaction('settings', 'readwrite');
        tx.objectStore('settings').delete(${JSON.stringify('libraryIndexMeta:' + rootKey)});
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
      db.close(); return true;
    })()`);
    await cdp.send('Page.reload', { ignoreCache: true });
    await cdp.waitFor(readyExpr, 40000);
    await cdp.evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await cdp.waitFor(doneExpr, 30000);
    await sleep(1200);
    const fetches2 = await cdp.evalJs(`window.__v731FetchCalls || []`);
    assert(fetches2.some(u => u.includes('tree-page')), '旧版缓存缺少完整性标记 → 启动时完整校验一次 (遍历清单)');
    let info2 = null;
    const end2 = Date.now() + 30000;
    while (Date.now() < end2) {
      info2 = await cdp.evalJs(cacheInfoExpr).catch(() => null);
      if (info2 && info2.entries === TOTAL && info2.meta && info2.meta.complete === true) break;
      await sleep(200);
    }
    assert(info2?.meta?.complete === true && info2.meta.entries === TOTAL && info2.meta.rootPath === songs,
      `旧缓存校验完成后重新写入完整性标记 (${JSON.stringify(info2?.meta)})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: 第二次启动异常 —', String(e).slice(0, 900));
  } finally {
    try { cdp?.ws.close(); } catch { /* closed */ }
    if (proc) await stop(proc);
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

console.log(failures ? `\nVERIFIER_V731_FAILED: ${failures} 处失败` : '\nVERIFIER_V731_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
