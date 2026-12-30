// v663: 用与编辑器一致的 AudioContext 路径解码工作区音频副本；结束后关闭临时服务和 Electron。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const audioPath = path.join(root, 'source', 'suite-magic.mp3');
const decodedRoot = path.join(root, 'decoded');
fs.mkdirSync(decodedRoot, { recursive: true });
const pendingWrites = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'GET' && url.pathname === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<html><body>v663 decoder</body></html>');
    return;
  }
  if (req.method === 'GET' && url.pathname === '/audio') {
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', fs.statSync(audioPath).size);
    fs.createReadStream(audioPath).pipe(res);
    return;
  }
  if (req.method === 'POST' && url.pathname === '/pcm') {
    const channel = Number(url.searchParams.get('channel'));
    if (!Number.isInteger(channel) || channel < 0 || channel > 8) { res.writeHead(400); res.end(); return; }
    const destination = path.join(decodedRoot, `ch${channel}.f32`);
    const output = fs.createWriteStream(destination);
    const completion = new Promise((resolve, reject) => {
      output.once('finish', () => resolve(fs.statSync(destination).size));
      output.once('error', reject);
      req.once('error', reject);
    });
    pendingWrites.set(channel, completion);
    req.pipe(output);
    completion.then(size => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, bytes: size }));
    }).catch(error => { res.writeHead(500); res.end(String(error)); });
    return;
  }
  res.writeHead(404); res.end();
});

await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
const httpPort = server.address().port;
const debugPort = await freePort();
const electron = path.join(root, '../../node_modules/electron/dist/electron.exe');
const environment = { ...process.env };
delete environment.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, [path.join(root, 'decoder-driver.cjs'), `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${path.join(root, '.browser-profile')}`, '--no-first-run', '--disable-extensions',
  `http://127.0.0.1:${httpPort}/`], { stdio: 'ignore', env: environment });
let ws;
try {
  let target;
  for (let attempt = 0; attempt < 120 && !target; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
      target = targets.find(item => item.type === 'page' && item.url.includes(`:${httpPort}/`));
    } catch { /* Electron 仍在启动 */ }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('Electron 调试页面启动超时');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const result = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('浏览器解码超时')), 180000);
    ws.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id !== 1) return;
      clearTimeout(timer);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    };
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: {
      expression: `(async () => {
        try {
          const response = await fetch('/audio');
          const bytes = await response.arrayBuffer();
          const context = new AudioContext({ sampleRate: 44100 });
          const buffer = await context.decodeAudioData(bytes);
          for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
            const write = await fetch('/pcm?channel=' + channel, { method: 'POST', body: buffer.getChannelData(channel) });
            if (!write.ok) throw new Error('PCM HTTP ' + write.status);
          }
          const value = { sampleRate: buffer.sampleRate, length: buffer.length, numberOfChannels: buffer.numberOfChannels, durationMs: buffer.duration * 1000 };
          await context.close();
          return value;
        } catch (error) { return { error: String(error), stack: error && error.stack }; }
      })()`, returnByValue: true, awaitPromise: true,
    } }));
  });
  const value = result?.result?.value;
  if (!value || value.error) throw new Error(`解码失败: ${JSON.stringify(value ?? result)}`);
  const sizes = [];
  for (let channel = 0; channel < value.numberOfChannels; channel++) {
    const size = await pendingWrites.get(channel);
    if (size !== value.length * 4) throw new Error(`ch${channel} PCM 字节数不符`);
    sizes.push(size);
  }
  const metadata = { source: 'source/suite-magic.mp3', ...value, pcmBytesPerChannel: sizes };
  fs.writeFileSync(path.join(decodedRoot, 'meta.json'), JSON.stringify(metadata, null, 2));
  console.log(JSON.stringify(metadata));
  console.log('V663_DECODE_WRITTEN');
} finally {
  if (ws) ws.close();
  child.kill();
  await new Promise(resolve => server.close(resolve));
}
