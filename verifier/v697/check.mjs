// v697: 检查更新加入小版本号 vNNN (本地 v696) — 语义版本 + 小版本号一起判断; 更新窗口显示当前/最新小版本号
// 用户 2026-12-23 23:05: 「当前最新版其实是 0.1.4。这个检查更新功能需要再加上小版本号v696」
//   「需要通过小版本号来判断是否更新，且在更新窗口中显示这个小版本号」
// 运行: npm run build 后 node verifier/v697/check.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { launchIsolatedElectron, killIsolated, normalizeEnv } from '../_lib/env.mjs';
import { parseSemverTag, parseBuildVersion, parseReleaseSemver, isNewer, pickUpdateInfo } from '../../server/updateCheckCore.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

console.log('== A) 纯函数: 语义版本 + 小版本号');
{
  assert(parseBuildVersion('v696') === 696 && parseBuildVersion('v0.1.4-v697') === 697 && parseBuildVersion('v0.1.4+v697') === 697
    && parseBuildVersion('v0.1.4 (v697)') === 697 && parseBuildVersion('v0.1.4 · v697') === 697, '解析 vNNN: 独立/后缀/括号/间隔写法');
  assert(parseBuildVersion('v0.1.4') === null && parseBuildVersion('v1.0.4') === null && parseBuildVersion('') === null && parseBuildVersion(null) === null,
    '纯语义版本无小版本号 → null');
  assert(JSON.stringify(parseSemverTag('v0.1.4')) === '[0,1,4]' && parseSemverTag('v696') === null, 'parseSemverTag 原行为保持 (vNNN 本身不是语义版本)');
  assert(JSON.stringify(parseReleaseSemver('v0.1.4 · v697')) === '[0,1,4]' && JSON.stringify(parseReleaseSemver('Release v0.1.4')) === '[0,1,4]', '从 release name 复合文本取主语义版本');
  assert(isNewer([0,1,4], [0,1,4], 697, 696) && !isNewer([0,1,4], [0,1,4], 696, 696) && !isNewer([0,1,4], [0,1,4], 695, 696), '主版本相同: 小版本 697>696 更新, 696 不更新, 695 不更新');
  assert(!isNewer([0,1,4], [0,1,4], null, 696) && !isNewer([0,1,4], [0,1,4], undefined, 696), '远端无小版本号 = 0, 不比本地 696 新 → 不更新');
  assert(isNewer([0,1,5], [0,1,4], null, 696) && !isNewer([0,1,3], [0,1,4], 999, 696), '语义版本优先: 0.1.5>0.1.4 更新; 0.1.3<0.1.4 即使小版本 999 不更新');
}

console.log('== B) 当前真实 Release 的误写 tag 不再触发更新; 新小版本/新主版本会触发');
{
  const actual = { tag_name: 'v1.0.4', name: 'v0.1.4', body: '把版本号升到了1.0.4\n尝试加入了测bpm、UI编辑功能，效果很差\n将慢放调整为与osu!一致\n修复开启间距锁定时Ctrl+G会使物件间距异常的bug',
    html_url: 'https://github.com/None1637/osuMapEditor/releases/tag/v1.0.4', published_at: '2026-10-22T15:52:01Z', draft: false };
  assert(pickUpdateInfo(actual, '0.1.4', 696) === null, '当前 GitHub latest (tag 误写 v1.0.4 / name v0.1.4) vs 本地 0.1.4+v696 → 不提示更新');
  const suffix = { ...actual, tag_name: 'v0.1.4-v697', name: 'v0.1.4' };
  const a = pickUpdateInfo(suffix, '0.1.4', 696);
  assert(a && a.version === '0.1.4' && a.build === 697, '推荐格式 tag=v0.1.4-v697: 主版本 0.1.4 + 小版本 697 → 可更新');
  assert(pickUpdateInfo({ ...suffix, tag_name: 'v0.1.4-v696' }, '0.1.4', 696) === null, '同主版本同小版本 (v696=v696) → 不提示');
  const pureTag = { ...actual, tag_name: 'v697', name: 'v0.1.4' };
  const pt = pickUpdateInfo(pureTag, '0.1.4', 696);
  assert(pt && pt.version === '0.1.4' && pt.build === 697, 'tag=v697 + name=v0.1.4: 小版本从 tag 取, 主版本从 name 取');
  const nameBuild = { ...actual, tag_name: 'v0.1.4', name: 'v0.1.4 · v697' };
  const nb = pickUpdateInfo(nameBuild, '0.1.4', 696);
  assert(nb && nb.version === '0.1.4' && nb.build === 697, 'name="v0.1.4 · v697": 小版本从 release name 取');
  const bodyBuild = { ...actual, tag_name: 'v0.1.4', name: 'v0.1.4', body: '小版本号 v697\n修复若干问题' };
  const bb = pickUpdateInfo(bodyBuild, '0.1.4', 696);
  assert(bb && bb.build === 697, 'body 明确标注「小版本号 v697」也识别');
  const major = { ...actual, tag_name: 'v0.1.5', name: 'v0.1.5', body: '新主版本' };
  const mj = pickUpdateInfo(major, '0.1.4', 696);
  assert(mj && mj.version === '0.1.5' && mj.build == null, '新语义版本 0.1.5 (无小版本号) 仍提示更新');
  assert(pickUpdateInfo(suffix, '0.1.4')?.build === 697, '不传 currentBuild 的旧调用把本地小版本视为 0 (主进程始终传 APP_BUILD, 纯函数兼容旧签名)');
  assert(pickUpdateInfo(actual, '0.1.4') === null, '旧调用遇当前 actual (无小版本) 同样不提示');
}

console.log('== C) 源码接线');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild === 700, 'package.json: version 0.1.4 + osuMapEditorBuild 700 (v700 当前；v699 修复后继续递增)');
  const main = read('electron/main.cjs');
  assert(/const APP_BUILD = Number\(require\("\.\.\/package\.json"\)\.osuMapEditorBuild\) \|\| 0/.test(main), 'main.cjs 读取 APP_BUILD');
  assert(/return \{ ok: true, current: APP_VERSION, currentBuild: APP_BUILD, update: updateCheckCore\.pickUpdateInfo\(rel, APP_VERSION, APP_BUILD\) \}/.test(main), 'check-update IPC: 返回 currentBuild 并带 APP_BUILD 比较');
  const up = read('src/components/UpdatePrompt.tsx');
  assert(/const fmtVersion = \(version: string, build\?: number \| null\)/.test(up), 'fmtVersion: 版本+小版本显示');
  assert(/const versionKey = \(info: UpdateInfo\): string =>/.test(up) && /localStorage\.getItem\(SKIP_KEY\) === versionKey\(ev\.info\)/.test(up), '跳过记录按主版本+小版本区分');
  assert(/fmtVersion\(pending\.info\.version, pending\.info\.build\)/.test(up), '徽章显示新版本小版本号');
  assert(/data-update-new-version=\{fmtVersion\(dialog\.info\.version, dialog\.info\.build\)\}/.test(up), '更新窗口标题显示新版本小版本号');
  assert(/fmtVersion\(dialog\.current, dialog\.currentBuild\)/.test(up) && /data-update-current-version=/.test(up), '更新窗口当前版本显示本地小版本号 v696');
  assert(/diagnostics\(\)\.__osuUpdateTest =\s*\(info: UpdateInfo, manual = false, current = '0\.0\.0', currentBuild\?: number\)/.test(up), '测试钩子支持注入 current/currentBuild');
  const br = read('src/osu/electronBridge.ts');
  assert(/currentBuild\?: number/.test(br) && /build\?: number \| null/.test(br), 'bridge 类型含 currentBuild / update.build');
}

console.log('== D) Electron: 更新窗口显示 + 跳过键 + 真实 currentBuild 返回');
{
  const PORT = 9697;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const { proc: electron, profile } = launchIsolatedElectron(root, PORT);
  let ws;
  try {
    let target;
    for (let i = 0; i < 60 && !target; i++) {
      try {
        const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
        target = targets.find(t => t.type === 'page' && /127\.0\.0\.1:\d+/.test(t.url));
      } catch { /* not ready */ }
      if (!target) await sleep(500);
    }
    if (!target) throw new Error('找不到 Electron 页面目标');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let msgId = 0; const pending = new Map();
    ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params = {}) => new Promise(resolve => { const id = ++msgId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
    const evalJs = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 650));
      return r.result?.result?.value;
    };
    await normalizeEnv(evalJs);
    const real = await evalJs(`window.osuEditor.checkUpdate()`);
    assert(real && real.current === '0.1.4' && real.currentBuild === 700, `真实 check-update IPC 返回 current=0.1.4, currentBuild=700 (${JSON.stringify({ ok: real?.ok, current: real?.current, currentBuild: real?.currentBuild, update: real?.update, error: real?.error })})`);
    if (real && real.ok) assert(real.update === null, '真实 GitHub latest 对当前 0.1.4+v696 判定为无更新 (tag 误写 v1.0.4 已通过 name 纠正, 远端无小版本)');
    else console.log('  (网络不可用, 跳过真实 latest 的 update===null 断言)');

    const out = await evalJs(`(async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const info = { version: '0.1.4', build: 697, name: 'v0.1.4 · v697', body: '- 小版本 697 的新内容', url: 'https://github.com/None1637/osuMapEditor/releases/tag/v0.1.4-v697', publishedAt: '2026-12-24T00:00:00Z' };
      localStorage.removeItem('osu-editor:updateSkip');
      window.__osuUpdateTest(info, false, '0.1.4', 696);
      await sleep(220);
      const badge = document.querySelector('[data-update-badge]')?.textContent ?? '';
      document.querySelector('[data-update-open]').click();
      await sleep(200);
      const dlg = document.querySelector('[data-update-dialog]');
      const res = { badge, dialog: !!dlg,
        newAttr: dlg?.querySelector('[data-update-new-version]')?.getAttribute('data-update-new-version') ?? '',
        curAttr: dlg?.querySelector('[data-update-current-version]')?.getAttribute('data-update-current-version') ?? '',
        title: dlg?.querySelector('.text-base')?.textContent ?? '', currentLine: dlg?.querySelector('[data-update-current-version]')?.textContent ?? '',
        body: dlg?.querySelector('[data-update-body]')?.textContent ?? '' };
      document.querySelector('[data-update-skip]').click();
      await sleep(160);
      res.skipKey = localStorage.getItem('osu-editor:updateSkip');
      res.goneAfterSkip = !document.querySelector('[data-update-badge]') && !document.querySelector('[data-update-dialog]');
      // 同一主版本+小版本 697: 自动检查被跳过标记抑制; 换成 698: 新小版本应再次提示
      window.__osuUpdateTest(info, false, '0.1.4', 696); await sleep(170);
      res.sameBuildSuppressed = !document.querySelector('[data-update-badge]');
      window.__osuUpdateTest({ ...info, build: 698 }, false, '0.1.4', 696); await sleep(170);
      res.newerBuildBadge = document.querySelector('[data-update-badge]')?.textContent ?? '';
      localStorage.removeItem('osu-editor:updateSkip');
      return res;
    })()`);
    assert(/v0\.1\.4 · v697/.test(out.badge), `徽章显示新版本及小版本号 (${out.badge})`);
    assert(out.dialog && out.newAttr === '0.1.4 · v697', `更新窗口标题数据含新版本 v0.1.4 · v697 (${out.newAttr})`);
    assert(out.curAttr === '0.1.4 · v696' && /(Current: |当前版本: )v0\.1\.4 · v696/.test(out.currentLine), `更新窗口当前版本显示本地小版本号 v696 (${out.currentLine})`);
    assert(/v0\.1\.4 · v697/.test(out.title) && /小版本 697 的新内容/.test(out.body), `更新窗口标题/正文正常 (${out.title} / ${out.body})`);
    assert(out.skipKey === '0.1.4+v697' && out.goneAfterSkip === true, `跳过键区分小版本: 0.1.4+v697 (${out.skipKey})`);
    assert(out.sameBuildSuppressed === true, '同一主版本+小版本 697 被跳过记录抑制');
    assert(/v0\.1\.4 · v698/.test(out.newerBuildBadge), `新小版本 698 不会被 697 的跳过记录压掉 (${out.newerBuildBadge})`);
  } catch (e) {
    failures++;
    console.error('  FAIL: CDP 段异常 —', String(e).slice(0, 700));
  } finally {
    try { ws?.close(); } catch { /* closed */ }
    await killIsolated(electron, profile);
  }
}

console.log(failures ? `\nVERIFIER_V697_FAILED: ${failures} 处失败` : '\nVERIFIER_V697_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
