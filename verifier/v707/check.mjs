// v707: 备份浏览器 — 列当前难度备份、选中只进编辑器预览、取消恢复原状态、确认后先备份当前态再写回
// 运行: npm run build 后 node verifier/v707/check.mjs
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
const countCircles = text => (text.split('[HitObjects]')[1] ?? '').split(/\r?\n/).filter(l => /^\d+,\d+,\d+,1,0,/.test(l)).length;

const backupCore = await import(pathToFileURL(path.join(root, 'server/backupCore.mjs')).href);
const { performBackup, listBackupEntries, readBackup, listBackups } = backupCore;

// A. 纯函数: 当前难度过滤、读取、路径穿越拒绝
{
  fs.mkdirSync(tmpRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmpRoot, 'v707-core-'));
  const args = { rootDir: dir, artist: 'CoreArtist', title: 'CoreTitle', origFile: 'CoreArtist - CoreTitle (M) [Easy].osu' };
  performBackup({ ...args, content: 'old-1', now: new Date(2026, 0, 1, 10, 0, 0) });
  performBackup({ ...args, content: 'old-2', now: new Date(2026, 0, 2, 10, 0, 0) });
  performBackup({ ...args, origFile: 'Other Diff.osu', content: 'other', now: new Date(2026, 0, 3, 10, 0, 0) });
  const folder = path.join(dir, backupCore.backupFolderName(args.artist, args.title));
  const entries = listBackupEntries(folder, args.origFile);
  assert(entries.length === 2 && entries[0].name.includes('20260102') && entries[1].name.includes('20260101'), '只列当前难度备份并按新→旧排列 (排除其他难度)');
  const newest = readBackup(folder, args.origFile, entries[0].name);
  assert(newest === 'old-2' && readBackup(folder, args.origFile, entries[1].name) === 'old-1', 'readBackup 读取对应备份全文');
  assert(readBackup(folder, args.origFile, '../outside.osu') === null && readBackup(folder, args.origFile, 'Other Diff_20260103_100000.osu') === null,
    'readBackup 拒绝路径穿越与其他难度文件');
  assert(typeof entries[0].size === 'number' && entries[0].mtimeMs > 0, '列表带大小/修改时间');
}

// B. 源码接线
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild === 724, `package: 0.1.4 + osuMapEditorBuild=724 (实际 ${pkg.osuMapEditorBuild})`);
  const bc = read('server/backupCore.mjs');
  assert(/export function listBackupEntries/.test(bc) && /export function readBackup/.test(bc), 'backupCore: 列表/读取导出');
  const main = read('electron/main.cjs');
  assert(/ipcMain\.handle\("list-backups"/.test(main) && /ipcMain\.handle\("read-backup"/.test(main), 'main: list-backups/read-backup IPC');
  const preload = read('electron/preload.cjs');
  assert(/listBackups:.*invoke\("list-backups"/.test(preload) && /readBackup:.*invoke\("read-backup"/.test(preload), 'preload: 暴露 listBackups/readBackup');
  const bridge = read('src/osu/electronBridge.ts');
  assert(/listBackups\(info/.test(bridge) && /readBackup\(info/.test(bridge), 'electronBridge: 类型化备份 API');
  const store = read('src/osu/store.ts');
  assert(/previewBackup\(content: string, fileName: string\)/.test(store) && /cancelBackupPreview\(\)/.test(store) && /confirmBackupPreview\(\)/.test(store),
    'store: previewBackup / cancelBackupPreview / confirmBackupPreview');
  assert(/private backupPreviewState:/.test(store) && /if \(this\.backupPreviewState\) \{\s*this\.saveMessage = tNow\('store\.backup_preview_save_guard'/.test(store),
    'store: 预览期禁止普通保存');
  assert(/await api\.backupBeatmap\(\{\s*artist: m\.artist \|\| m\.artistUnicode/.test(store) && /const r = await saveBeatmap\(this\.beatmap, p\.mapSource\)/.test(store),
    'store.confirm: 先备份当前编辑态, 再写回当前 .osu');
  const dlg = read('src/components/BackupBrowserDialog.tsx');
  assert(/api\.listBackups\(info\)/.test(dlg) && /store\.previewBackup\(r\.content, name\)/.test(dlg) && /store\.confirmBackupPreview\(\)/.test(dlg),
    'BackupBrowserDialog: 列表 → 只读预览 → 确认写回');
  assert(/store\.cancelBackupPreview\(\)/.test(dlg) && /data-backup-action="restore"/.test(dlg) && /data-backup-action="cancel-preview"/.test(dlg),
    'BackupBrowserDialog: 取消/恢复探针与取消回调');
  const app = read('src/App.tsx');
  assert(/import \{ BackupBrowserDialog \}/.test(app) && /const \[showBackups, setShowBackups\]/.test(app)
    && /if \(showBackups\) \{[\s\S]{0,900}seek-left/.test(app) && /\{showBackups && <BackupBrowserDialog/.test(app),
    'App: 备份浏览器状态, 预览期间仅放行时间轴浏览快捷键, 挂载弹窗 (v718)');
  const zh = read('src/i18n/dicts/zh-CN/backend.ts');
  for (const k of ['title', 'preview_hint', 'previewing', 'restore', 'cancel_preview', 'confirm', 'restore_failed'])
    assert(zh.includes(`'backup.${k}':`), `zh-CN backup.${k}`);
}

// C. 真实 Electron: 列表/预览不写盘/取消/确认
{
  fs.mkdirSync(tmpRoot, { recursive: true });
  const work = fs.mkdtempSync(path.join(tmpRoot, 'v707-run-'));
  const songs = path.join(work, 'Songs');
  const backupRoot = path.join(work, 'backups');
  const dir = '10 Alpha - Backup Song';
  const fileName = 'Alpha - Backup Song (Mapper) [Easy].osu';
  const mapPath = path.join(songs, dir, fileName);
  fs.mkdirSync(path.join(songs, dir), { recursive: true });
  const osuText = (version, count) => [
    'osu file format v14', '', '[General]', 'AudioFilename: audio.wav', 'Mode: 0', '',
    '[Metadata]', 'Title:Backup Song', 'Artist:Alpha', 'Creator:Mapper', `Version:${version}`, 'BeatmapID:1', 'BeatmapSetID:1', '',
    '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
    '[TimingPoints]', '0,500,4,1,0,100,1,0', '', '[HitObjects]',
    ...Array.from({ length: count }, (_, i) => `${100 + i * 30},120,${1000 + i * 500},1,0,0:0:0:0:`), '',
  ].join('\n');
  const currentText = osuText('Current', 3);
  const backupOldText = osuText('Old One', 1);
  const backupNewText = osuText('Old Two', 2);
  fs.writeFileSync(mapPath, currentText);
  const sr = 8000, samples = 800, data = Buffer.alloc(samples * 2), wav = Buffer.alloc(44 + data.length);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + data.length, 4); wav.write('WAVE', 8); wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sr, 24);
  wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(data.length, 40);
  fs.writeFileSync(path.join(songs, dir, 'audio.wav'), wav);

  const meta = { artist: 'Alpha', title: 'Backup Song' };
  performBackup({ rootDir: backupRoot, ...meta, origFile: fileName, content: backupOldText, now: new Date(2026, 0, 1, 10, 0, 0) });
  performBackup({ rootDir: backupRoot, ...meta, origFile: fileName, content: backupNewText, now: new Date(2026, 0, 2, 10, 0, 0) });
  const backupFolder = path.join(backupRoot, backupCore.backupFolderName(meta.artist, meta.title));
  assert(listBackupEntries(backupFolder, fileName).length === 2, '临时备份目录已含当前难度 2 个备份');

  const PORT = 9707;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT, {
    settingsPatch: {
      songsDir: songs, osuPath: work,
      recents: [{ folderRel: dir, file: fileName, root: 'songs', label: 'Alpha - Backup Song [Current]' }],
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
      if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 700));
    };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
      return r.result?.result?.value;
    };
    const waitFor = async (expr, timeoutMs = 20000) => {
      const end = Date.now() + timeoutMs; let last;
      while (Date.now() < end) { try { last = await evalJs(expr); if (last) return last; } catch { /* loading */ } await sleep(250); }
      throw new Error('等待超时: ' + expr + ' last=' + JSON.stringify(last));
    };
    await send('Runtime.enable');
    await normalizeEnv(evalJs);
    await evalJs(`window.__osuSetLang && window.__osuSetLang('en')`);
    await sleep(400);
    const initial = await evalJs(`(() => { const s = window.__osuStore; return { objects: s.beatmap.hitObjects.length, file: s.mapSource?.fileName ?? null, dirty: s.dirty, source: !!s.mapSource }; })()`);
    assert(initial.objects === 3 && initial.file === fileName && initial.source && initial.dirty === false,
      `最近谱面加载成功 (${JSON.stringify(initial)})`);
    // 造一个未保存改动: 当前内存 4 个物件, 磁盘仍 3 个
    await evalJs(`(() => { const s = window.__osuStore, o = structuredClone(s.beatmap.hitObjects[0]); o.id = 707999; o.time = 99999; s.pushUndo(); s.beatmap.hitObjects.push(o); s.emit(); })()`);
    await sleep(150);
    assert((await evalJs(`window.__osuStore.beatmap.hitObjects.length`)) === 4 && fs.readFileSync(mapPath, 'utf8') === currentText, '准备未保存状态: 内存 4 项, 磁盘仍为原始 3 项');

    await evalJs(`(async () => {
      const api = window.osuEditor; const def = await api.getMenuDefinition();
      let id = null; const walk = (items) => { for (const it of items || []) { if (it.id && /View Backups|查看备份|檢視備份/.test(it.label)) id = it.id; if (it.submenu) walk(it.submenu); } };
      walk(def); if (id) api.menuItemClick(id); return id;
    })()`);
    await waitFor(`!!document.querySelector('[data-dialog="backups"]')`);
    await waitFor(`document.querySelectorAll('[data-backup-file]').length === 2`, 5000); // v711: 等待后端列表返回后再断言 (原读取存在竞态)
    const listed = await evalJs(`({ count: document.querySelectorAll('[data-backup-file]').length, names: [...document.querySelectorAll('[data-backup-file]')].map(e => e.getAttribute('data-backup-file')), text: document.body.innerText.slice(0, 0) })`);
    assert(listed.count === 2 && listed.names[0].includes('20260102'), `备份浏览器列出当前难度 2 个备份, 最新在前 (${listed.names.join(' | ')})`);

    console.log('== A) 选中备份 → 编辑器预览, 当前 .osu 不写');
    await evalJs(`document.querySelector('[data-backup-file]')?.click()`);
    await waitFor(`window.__osuStore.backupPreviewActive === true`);
    const preview = await evalJs(`(() => { const s = window.__osuStore; return { active: s.backupPreviewActive, file: s.backupPreviewFileName, objects: s.beatmap.hitObjects.length, version: s.beatmap.metadata.version, dirty: s.dirty, restoreDisabled: document.querySelector('[data-backup-action="restore"]')?.disabled ?? null, text: document.querySelector('[data-backup-preview]')?.innerText ?? '' }; })()`);
    assert(preview.active && preview.file === listed.names[0] && preview.objects === 2 && preview.version === 'Old Two' && preview.restoreDisabled === false,
      `预览最新备份: 2 个物件 / 版本 Old Two (${JSON.stringify(preview)})`);
    assert(fs.readFileSync(mapPath, 'utf8') === currentText, '预览期间当前 .osu 仍为原始内容 (未覆盖)');
    assert(errors.length === 0, '预览无未捕获页面异常');

    console.log('== B) 取消预览 → 恢复未保存的当前编辑态');
    await evalJs(`document.querySelector('[data-backup-action="cancel-preview"]')?.click()`);
    await waitFor(`window.__osuStore.backupPreviewActive === false`);
    const cancelled = await evalJs(`(() => { const s = window.__osuStore; return { objects: s.beatmap.hitObjects.length, version: s.beatmap.metadata.version, dirty: s.dirty }; })()`);
    assert(cancelled.objects === 4 && cancelled.version === 'Current' && cancelled.dirty === true, `取消预览恢复到预览前的未保存状态 (${JSON.stringify(cancelled)})`);
    assert(fs.readFileSync(mapPath, 'utf8') === currentText, '取消预览后当前 .osu 仍未改');

    console.log('== C) 确认恢复 → 先备份当前编辑态, 再写回');
    await evalJs(`document.querySelector('[data-backup-file]')?.click()`);
    await waitFor(`window.__osuStore.backupPreviewActive === true`);
    await evalJs(`window.confirm = () => true`);
    await evalJs(`document.querySelector('[data-backup-action="restore"]')?.click()`);
    await waitFor(`window.__osuStore.backupPreviewActive === false && !document.querySelector('[data-dialog="backups"]')`, 20000);
    const after = await evalJs(`(() => { const s = window.__osuStore; return { objects: s.beatmap.hitObjects.length, version: s.beatmap.metadata.version, dirty: s.dirty, file: s.mapSource?.fileName ?? null }; })()`);
    assert(after.objects === 2 && after.version === 'Old Two' && after.dirty === false && after.file === fileName,
      `恢复后当前谱面 = 备份内容 (${JSON.stringify(after)})`);
    const written = fs.readFileSync(mapPath, 'utf8');
    assert(countCircles(written) === 2 && /Version:\s*Old Two/.test(written), '当前 .osu 已写回所选备份内容 (2 个物件 / Old Two)');
    const entries = listBackupEntries(backupFolder, fileName);
    const safety = entries.length === 3 ? readBackup(backupFolder, fileName, entries[0].name) : null;
    assert(entries.length === 3 && safety !== null && countCircles(safety) === 4,
      `写回前先把当前编辑态 (4 项) 保存为备份 (备份数 ${entries.length})`);
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V707_FAILED: ${failures} 处失败` : '\nVERIFIER_V707_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
