// v733: 外部歌曲文件自动检测 (Windows 文件系统监听 + 首次打开静默校验)
//  - 主进程 fs.watch(songsDir, { recursive: true }) → Windows ReadDirectoryChangesW; 变动按顶层目录累积, IPC 通知
//  - 渲染端只刷新变动目录 (读取该目录内 .osu, 复用未变更条目), 不遍历全库
//  - 应用未运行期间的外部改动: 本次会话首次打开曲库时后台静默完整校验 (首屏直接使用缓存, 不显示索引中)
// 运行: npm run build 后 node verifier/v733/check.mjs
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 733, `package: 0.1.4 + osuMapEditorBuild ≥ 733 (实际 ${pkg.osuMapEditorBuild})`);
  const main = read('electron/main.cjs');
  assert(/fs\.watch\(dir, \{ recursive: true \}/.test(main) && /songsTopDir\(filename\)/.test(main),
    'main: fs.watch 递归监听 Songs 目录 (Windows ReadDirectoryChangesW) 并按顶层目录归类');
  assert(/songsDirtyDirs\.add\(top\)/.test(main) && /songsDirtyAll = true/.test(main) && /BrowserWindow\.getAllWindows\(\)/.test(main),
    'main: 累积变动目录; 无法定位时标记完整校验; 通知所有窗口');
  assert(/ipcMain\.handle\("songs-watch-drain"/.test(main) && /w\.webContents\.send\("songs-changed"\)/.test(main),
    'main: songs-changed 信号 + drain IPC');
  assert(/function syncSongsWatcher\(\)/.test(main) && /try \{ syncSongsWatcher\(\) \}/.test(main) && /syncSongsWatcher\(\) \/\/ v733/.test(main),
    'main: settings 写入后与 app.whenReady 后同步监听');
  const preload = read('electron/preload.cjs');
  assert(/onSongsChanged:/.test(preload) && /drainSongsChanges:/.test(preload), 'preload: 暴露 onSongsChanged / drainSongsChanges');
  const bridge = read('src/osu/electronBridge.ts');
  assert(/onSongsChanged\(cb: \(\) => void\): \(\) => void;/.test(bridge) && /drainSongsChanges\(\): Promise<\{ dirs: string\[\]; all: boolean \}>/.test(bridge),
    'electronBridge: 监听信号与 drain 类型');
  const sync = read('src/osu/serverLibrarySync.ts');
  assert(/export async function fetchServerDirsEntries/.test(sync) && /readServerFileBatch/.test(sync) && /serverDir\('songs', dirName, dirName\)/.test(sync),
    'serverLibrarySync: 变动目录 → 枚举 .osu + 批量读取 (不遍历全库)');
  assert(/export function mergeServerDirEntries/.test(sync) && /old\.size === e\.size && old\.lastModified === e\.lastModified/.test(sync),
    'serverLibrarySync: 目录内未变更条目 (size+mtime) 复用旧数据/星级');
  assert(/export async function fetchServerLibrarySnapshot/.test(sync) && /scanServerFileManifest/.test(sync) && /scanServerLibraryIndex\(manifest, prev/.test(sync),
    'serverLibrarySync: 首次静默完整校验复用分页清单 + 增量 reconcile');
  const sl = read('src/components/SongLibrary.tsx');
  assert(/api\.onSongsChanged\(\(\) => \{ void run\(\); \}\)/.test(sl) && /api\.drainSongsChanges\(\)/.test(sl),
    'SongLibrary: 订阅文件系统监听信号并取走变动目录');
  assert(/enqueueServerSync/.test(sl) && /refreshServerDirsFromWatcher/.test(sl) && /verifyServerIndexInBackground/.test(sl),
    'SongLibrary: 增量目录刷新与静默完整校验串行执行');
  assert(/if \(indexing\) return; \/\/ 完整扫描进行中/.test(sl) && /pendingWatchDirs/.test(sl) && /pendingWatchAll/.test(sl),
    'SongLibrary: 扫描中不并发刷新; 面板关闭时未处理目录保留到下次挂载');
  assert(/autoVerifiedRoots/.test(sl) && /autoVerifyInFlight/.test(sl), 'SongLibrary: 每个应用会话每个 Songs 根最多一次静默完整校验');
  assert(/verifyServerIndexInBackground\(h, rootPath, myGen\)/.test(sl), 'SongLibrary: 可信缓存恢复后排队静默校验 (自动发现关闭期间的外部改动)');
  assert(/makeCompleteIndexMeta\(complete\.length, rootAbs\)/.test(sl) && /if \(!same\) await idbLibraryIndexPut\(h\.name, complete\)/.test(sl),
    'SongLibrary: 静默校验无变化时只更新时间标记, 不重写整份索引');
  assert(/if \(!same\) startStarQueue\(\[\.\.\.next\], h\.name, true\)/.test(sl), 'SongLibrary: 静默校验发现变化后把新/变更条目送入星级队列');
}

console.log('== B) 纯函数: 变动目录增量合并');
{
  const res = await build({
    entryPoints: [path.join(root, 'verifier/v733/tests.ts')], bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log('== C) 真实 Electron: 监听外部新增/修改/删除 → 自动刷新; 关闭期间改动 → 再启动静默校验自动补上');
{
  const tmpRoot = path.resolve(root, '..', '..', 'tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v733-songs-'));
  const profile = fs.mkdtempSync(path.join(tmpRoot, 'v733-profile-'));
  const osuDir = path.join(tmpRoot, 'v733-osu-' + path.basename(songs));
  fs.mkdirSync(osuDir, { recursive: true });
  const rootKey = path.basename(songs);
  const makeOsu = (title) => [
    'osu file format v14', '', '[General]', 'AudioFilename: none.mp3', 'AudioLeadIn: 0', 'PreviewTime: -1',
    'Countdown: 0', 'SampleSet: Normal', 'StackLeniency: 0.7', 'Mode: 3', 'LetterboxInBreaks: 0', 'WidescreenStoryboard: 1', '',
    '[Metadata]', `Title:${title}`, `TitleUnicode:${title}`, 'Artist:V733 Artist', 'ArtistUnicode:V733 Artist',
    'Creator:Mapper', 'Version:Easy', 'BeatmapID:733001', 'BeatmapSetID:733000', '',
    '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5',
    'SliderMultiplier:1.4', 'SliderTickRate:1', '', '[TimingPoints]', '0,500,4,1,0,100,1,0', '', '[HitObjects]',
    '64,192,1000,1,0,0:0:0:0:', '192,192,1300,1,0,0:0:0:0:',
  ].join('\n') + '\n';
  const writeSong = (dir, file, title) => {
    fs.mkdirSync(path.join(songs, dir), { recursive: true });
    fs.writeFileSync(path.join(songs, dir, file), makeOsu(title));
  };
  writeSong('A Song', 'A (Mapper) [Easy].osu', 'Live A Title');
  writeSong('B Song', 'B (Mapper) [Easy].osu', 'Live B Title');
  writeSong('C Song', 'C (Mapper) [Easy].osu', 'Live C Title');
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
        errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 500));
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
    return {
      count: entries ? entries.length : 0,
      items: entries ? entries.map(e => ({ d: e.dirName, f: e.fileName, t: e.title, star: e.star })) : [],
      meta: meta || null,
    };
  })()`;
  const readyExpr = `!!(window.__osuStore && document.querySelector('[data-dialog="song-library"]'))`;
  const spySource = `(() => {
    window.__v733Fetches = [];
    const orig = window.fetch;
    window.fetch = function(input, init) {
      try {
        const u = typeof input === 'string' ? input : (input && input.url) || '';
        if (u.indexOf('api/local-fs/') >= 0) window.__v733Fetches.push(u);
      } catch { /* ignore */ }
      return orig.apply(this, arguments);
    };
  })();`;
  const doneExprFor = n => `(() => {
    const el = document.querySelector('[data-library-indexing]');
    return el && el.getAttribute('data-library-indexing') === 'done' && el.textContent.indexOf('${n} difficulties') >= 0;
  })()`;
  const waitCache = async (cdp, predicate, timeoutMs, label) => {
    const end = Date.now() + timeoutMs;
    let info = null;
    const pred = new Function('info', 'return (' + predicate + ')(info)');
    while (Date.now() < end) {
      info = await cdp.evalJs(cacheInfoExpr).catch(() => null);
      if (info && pred(info)) return info;
      await sleep(200);
    }
    throw new Error('等待缓存状态超时: ' + label + ' 最后=' + JSON.stringify(info && { count: info.count, items: info.items, meta: info.meta && { c: info.meta.complete, e: info.meta.entries, s: info.meta.savedAt } }));
  };

  let proc = null, cdp = null;
  try {
    // 第一次启动: 无缓存 → 完整索引 3 条 + 完整标记
    const cdpPort = await freePort();
    proc = spawnApp(cdpPort);
    cdp = await connect(cdpPort);
    await cdp.waitFor(readyExpr, 40000);
    await cdp.evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(300);
    let info = await waitCache(cdp, `info => info.count === 3 && info.meta && info.meta.complete === true`, 60000, '首次完整索引 3 条');
    assert(info.meta.rootPath === songs && info.meta.entries === 3, '首次完整索引写入完整性标记 (3 条 + Songs 路径)');
    await cdp.waitFor(doneExprFor(3), 30000);
    assert(cdp.errors.length === 0, `首次启动无未捕获页面异常 (${cdp.errors.slice(0, 1).join(' | ')})`);

    // 注入 fetch 记录后 reload: 后台静默校验一次 (本次会话首次打开), 校验完成后清空记录, 再做实时外部改动
    const beforeSavedAt = info.meta.savedAt;
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: spySource });
    await cdp.send('Page.reload', { ignoreCache: true });
    await cdp.waitFor(readyExpr, 40000);
    await cdp.evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await cdp.waitFor(doneExprFor(3), 30000);
    info = await waitCache(cdp, `info => info.meta && info.meta.savedAt > ${beforeSavedAt}`, 20000, '后台静默校验完成 (savedAt 更新)');
    const verifyFetches = await cdp.evalJs(`window.__v733Fetches || []`);
    assert(verifyFetches.some(u => u.includes('tree-page')), '首次打开在后台静默校验 (拉取分页清单)');
    assert(!verifyFetches.some(u => u.includes('read-batch')), '静默校验中未变更文件不重新读取 (无 read-batch)');
    await cdp.evalJs(`window.__v733Fetches = []`);

    // 实时外部改动: 新增目录 D、修改 A 标题、删除 B 的文件、删除整个目录 C
    writeSong('D Song', 'D (Mapper) [Easy].osu', 'Live D Title');
    fs.writeFileSync(path.join(songs, 'A Song', 'A (Mapper) [Easy].osu'), makeOsu('Live A Edited'));
    fs.rmSync(path.join(songs, 'B Song', 'B (Mapper) [Easy].osu'), { force: true });
    fs.rmSync(path.join(songs, 'C Song'), { recursive: true, force: true });
    info = await waitCache(cdp, `info => info.count === 2 && info.items.some(e => e.d === 'A Song' && e.t === 'Live A Edited') && info.items.some(e => e.d === 'D Song' && e.t === 'Live D Title') && !info.items.some(e => e.d === 'B Song' || e.d === 'C Song')`, 30000, '监听自动刷新后的条目');
    assert(info.meta.complete === true && info.meta.entries === 2 && info.meta.rootPath === songs,
      '监听增量刷新后完整性标记仍为完整 (2 条, 目录归属不变)');
    await cdp.waitFor(doneExprFor(2), 15000);
    await sleep(800);
    const liveFetches = await cdp.evalJs(`window.__v733Fetches || []`);
    assert(!liveFetches.some(u => u.includes('tree-page')), `实时改动由变动目录增量刷新, 未遍历全库清单 (tree-page 次数 ${liveFetches.filter(u => u.includes('tree-page')).length})`);
    assert(liveFetches.some(u => u.includes('read-batch')), '实时改动读取了变动目录内的 .osu (read-batch)');
    assert(cdp.errors.length === 0, `实时刷新无未捕获页面异常 (${cdp.errors.slice(0, 1).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: 第一次启动/实时监听异常 —', String(e).slice(0, 1000));
  } finally {
    try { cdp?.ws.close(); } catch { /* closed */ }
    if (proc) await stop(proc);
  }

  // 关闭期间的外部改动: 修改 D 标题、新增 E、删除目录 A; 重新启动后应自动补上 (无需点击重新扫描)
  try {
    fs.writeFileSync(path.join(songs, 'D Song', 'D (Mapper) [Easy].osu'), makeOsu('Offline D Edited'));
    writeSong('E Song', 'E (Mapper) [Easy].osu', 'Offline E Title');
    fs.rmSync(path.join(songs, 'A Song'), { recursive: true, force: true });
    const cdpPort = await freePort();
    proc = spawnApp(cdpPort);
    cdp = await connect(cdpPort);
    await cdp.waitFor(readyExpr, 40000);
    await cdp.evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await cdp.waitFor(doneExprFor(2), 30000);
    const info = await waitCache(cdp, `info => info.count === 2 && info.items.some(e => e.d === 'D Song' && e.t === 'Offline D Edited') && info.items.some(e => e.d === 'E Song' && e.t === 'Offline E Title') && !info.items.some(e => e.d === 'A Song')`, 40000, '关闭期间改动由启动静默校验补上');
    assert(info.meta.complete === true && info.meta.entries === 2, '关闭期间的外部新增/修改/删除由静默完整校验自动同步并写回标记');
    await cdp.waitFor(doneExprFor(2), 15000);
    assert(cdp.errors.length === 0, `重新启动无未捕获页面异常 (${cdp.errors.slice(0, 1).join(' | ')})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: 关闭期间改动/重新启动异常 —', String(e).slice(0, 1000));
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

console.log(failures ? `\nVERIFIER_V733_FAILED: ${failures} 处失败` : '\nVERIFIER_V733_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
