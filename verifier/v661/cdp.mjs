// v661 真实 Electron：recents 首条文件已不存在时，清理该记录并打开下一条有效难度。
import { fileURLToPath } from 'url';
import path from 'path';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const file = 'cygnus - Book of Dark Magic (None1637) [Magic].osu';
const folderRel = 'beatmap-639217845366573336-audio';
const { proc, profile } = launchIsolatedElectron(root, 9661, {
  settingsPatch: {
    songsDir: 'F:\\Backup\\D\\osu!\\Songs',
    recents: [
      { folderRel, file: 'cygnus - Book of Dark Magic (None1637) [Renamed-Missing].osu', label: 'missing' },
      { folderRel, file, label: 'valid' },
    ],
  },
});
let ws;
try {
  let target;
  for (let i = 0; i < 80 && !target; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9661/json')).json();
      target = list.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
    } catch { /* not ready */ }
    if (!target) await new Promise(r => setTimeout(r, 250));
  }
  if (!target) throw new Error('找不到 Electron 页面');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(resolve => {
    const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evalJs = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result?.result?.value;
  };
  await normalizeEnv(evalJs);
  const result = await evalJs(`(async () => ({
    recents: await window.osuEditor.getRecents(),
    file: window.__osuStore.mapSource?.fileName,
  }))()`);
  if (result.file !== file) throw new Error(`未打开有效难度: ${result.file}`);
  if (result.recents.length !== 1 || result.recents[0].file !== file) throw new Error(`失效记录未清理: ${JSON.stringify(result.recents)}`);
  console.log('V661_CDP_ALL_PASSED', JSON.stringify(result));
} finally {
  if (ws) ws.close();
  await killIsolated(proc, profile);
}
