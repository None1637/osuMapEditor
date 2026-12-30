// v663: 隐藏 Electron 渲染进程，仅用于目标歌曲的本地 AudioContext 解码。
const { app, BrowserWindow } = require('electron');

app.whenReady().then(async () => {
  const url = process.argv[process.argv.length - 1];
  const window = new BrowserWindow({ show: false, webPreferences: { offscreen: true, sandbox: true } });
  await window.loadURL(url);
});
