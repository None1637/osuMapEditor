// v706: 参考 lazer Setup > Resources 位置，在 Song Setup 增加背景图预览 + 选择/拖入图片；
//   图片写入歌曲目录 (bg/bg2…不覆盖旧图)，更新 [Events] 背景名并即时预览。
// 运行: npm run build 后 node verifier/v706/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmpRoot = path.resolve(root, '..', '..', 'tmp');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v706/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.osuMapEditorBuild >= 706, `package osuMapEditorBuild ≥ 706 (实际 ${pkg.osuMapEditorBuild})`);
  const sp = read('src/components/SetupPage.tsx');
  assert(/id="resources" title=\{t\('setup\.section_resources'/.test(sp), 'SetupPage: 新 Resources 区块 (lazer 位置)');
  assert(/data-setup="background-drop"/.test(sp) && /data-setup="background-select"/.test(sp) && /data-setup="background-input"/.test(sp),
    'SetupPage: 背景预览拖放区 + 选择按钮 + 文件输入');
  assert(/importBackground\(file\)/.test(sp) && /nextBackgroundFileName\(existing, ext\)/.test(sp) && /writeBackgroundFile\(source\.dir, name, file\)/.test(sp),
    'SetupPage: 选图/拖图 → 唯一名 → 写入歌曲目录');
  assert(/cur\.general\.background = name/.test(sp) && /store\.setBackground\(URL\.createObjectURL\(file\)\)/.test(sp), 'SetupPage: 更新背景名并即时换预览');
  const imp = read('src/osu/backgroundImport.ts');
  assert(/export function backgroundExtension/.test(imp) && /export function nextBackgroundFileName/.test(imp)
    && /export async function writeBackgroundFile/.test(imp) && /writeBinary\?\(/.test(read('src/osu/fsTypes.ts')),
    'backgroundImport: 纯函数 + 二进制写回方法');
  assert(/async writeBinary\(n: string, data: Blob \| ArrayBuffer\)/.test(read('src/osu/serverFs.ts')), 'serverFs: writeBinary 接 /api/local-fs/write');
  const zh = read('src/i18n/dicts/zh-CN/setup.ts');
  for (const k of ['section_resources', 'background', 'background_select', 'background_drag_hint', 'background_imported', 'background_invalid_type'])
    assert(zh.includes(`'setup.${k}':`), `zh-CN setup.${k}`);
}

{
  fs.mkdirSync(tmpRoot, { recursive: true });
  const songs = fs.mkdtempSync(path.join(tmpRoot, 'v706-songs-'));
  const dir = '10 Alpha - BG Song';
  const fileName = 'Alpha - BG Song (Mapper) [Easy].osu';
  fs.mkdirSync(path.join(songs, dir), { recursive: true });
  fs.writeFileSync(path.join(songs, dir, fileName), [
    'osu file format v14', '', '[General]', 'AudioFilename: audio.wav', 'Mode: 0', '',
    '[Metadata]', 'Title:BG Song', 'Artist:Alpha', 'Creator:Mapper', 'Version:Easy', 'BeatmapID:1', 'BeatmapSetID:1', '',
    '[Difficulty]', 'HPDrainRate:5', 'CircleSize:4', 'OverallDifficulty:5', 'ApproachRate:5', 'SliderMultiplier:1.4', 'SliderTickRate:1', '',
    '[TimingPoints]', '0,500,4,1,0,100,1,0', '', '[HitObjects]', '256,192,1000,1,0,0:0:0:0:', '',
  ].join('\n'));
  // 0.1s 8kHz mono 16-bit silence WAV + 1x1 PNG
  const sr = 8000, samples = 800, data = Buffer.alloc(samples * 2);
  const wav = Buffer.alloc(44 + data.length);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + data.length, 4); wav.write('WAVE', 8); wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sr, 24);
  wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(data.length, 40);
  fs.writeFileSync(path.join(songs, dir, 'audio.wav'), wav);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

  const PORT = 9706;
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT, {
    settingsPatch: {
      songsDir: songs, osuPath: tmpRoot,
      recents: [{ folderRel: dir, file: fileName, root: 'songs', label: 'Alpha - BG Song [Easy]' }],
    },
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
    assert(await evalJs(`!!(window.__osuStore.mapSource && window.__osuStore.mapSource.fileName === ${JSON.stringify(fileName)})`), '临时谱面已从最近打开载入');
    await evalJs(`[...document.querySelectorAll('button')].find(b => /song setup/i.test(b.textContent))?.click()`);
    await waitFor(`!!document.querySelector('[data-setup="background-drop"]')`);
    const drop = async (name, b64) => evalJs(`(async () => {
      const el = document.querySelector('[data-setup="background-drop"]'); if (!el) return { err: 'no drop area' };
      const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
      const dt = new DataTransfer(); dt.items.add(new File([bytes], ${JSON.stringify(name)}, { type: 'image/png' }));
      const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
      el.dispatchEvent(ev);
      await new Promise(r => setTimeout(r, 500));
      return { prevented: ev.defaultPrevented, bg: window.__osuStore.beatmap?.general.background ?? '', url: !!window.__osuStore.backgroundUrl,
        notice: document.querySelector('[data-setup="background-notice"]')?.textContent ?? '', error: document.querySelector('[data-setup="background-error"]')?.textContent ?? '' };
    })()`);

    console.log('== A) 拖入背景图 → 写入歌曲目录 + 更新背景名 + 实时预览');
    let r = await drop('pic.png', png.toString('base64'));
    assert(!r.err && r.bg === 'bg.png' && r.url, `拖入 pic.png → 背景名 bg.png, 预览已设置 (${JSON.stringify(r)})`);
    assert(fs.existsSync(path.join(songs, dir, 'bg.png')) && fs.readFileSync(path.join(songs, dir, 'bg.png')).equals(png),
      'bg.png 已写入当前歌曲目录且字节一致');
    assert(/bg\.png/.test(r.notice), `界面提示导入文件名 (${r.notice})`);

    console.log('== B) 再次导入同名图 → bg2.png, 不覆盖旧图');
    r = await drop('pic.png', png.toString('base64'));
    assert(!r.err && r.bg === 'bg2.png' && fs.existsSync(path.join(songs, dir, 'bg2.png')), `第二次 → bg2.png (${JSON.stringify(r)})`);
    assert(fs.readFileSync(path.join(songs, dir, 'bg.png')).equals(png) && fs.readFileSync(path.join(songs, dir, 'bg2.png')).equals(png), 'bg.png / bg2.png 同时保留');

    console.log('== C) 非图片 / 文字拖放不产生背景');
    const before = await evalJs(`window.__osuStore.beatmap.general.background`);
    r = await drop('note.gif', 'R0lGODlhAQABAAAAACw=');
    assert(r.bg === before && /jpg|jpeg|png|bmp|webp/i.test(r.error), `gif 被拒绝并提示图片格式 (${r.error})`);
    const textDrop = await evalJs(`(async () => {
      const el = document.querySelector('[data-setup="background-drop"]'); const dt = new DataTransfer(); dt.setData('text/plain', 'hello');
      const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }); el.dispatchEvent(ev); await new Promise(r => setTimeout(r, 200));
      return { prevented: ev.defaultPrevented, bg: window.__osuStore.beatmap.general.background };
    })()`);
    assert(textDrop.prevented === false && textDrop.bg === before, '文字拖放不进入背景导入流程');
    assert(!fs.existsSync(path.join(songs, dir, 'bg3.png')), '被拒绝的导入没有留下 bg3.png');
    assert(errors.length === 0, `无未捕获页面异常 (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 1000));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V706_FAILED: ${failures} 处失败` : '\nVERIFIER_V706_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
