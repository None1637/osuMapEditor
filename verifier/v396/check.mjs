// 验证器 v396: 滑条转连加快捷键 (默认 Ctrl+Shift+F)
// 运行: cd app && node verifier/v396/check.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
function section(name) { console.log('== ' + name); }
function readSrc(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

section('hotkeys.ts: stream 动作注册');
{
  const src = readSrc('src/osu/hotkeys.ts');
  assert(/id: 'stream'[\s\S]{0,200}defaults: \['Ctrl\+Shift\+F'\][\s\S]{0,120}menuId: 'compose-stream'/.test(src),
    "stream 动作: 默认 Ctrl+Shift+F + menuId compose-stream (可改键)");
  assert(/category: '变换'/.test(src), '归入 变换 分类');
}

section('App.tsx + editorCommands.ts: keydown 派发');
{
  const src = readSrc('src/App.tsx');
  const commands = readSrc('src/osu/editorCommands.ts');
  assert(/if \(isEditorCommandId\(id\)\)/.test(src) && /executeEditorCommand\(id\)/.test(src), "stream 快捷键经统一入口执行");
  assert(/case 'stream':[\s\S]{0,250}selected\.has\(o\.id\) && o\.type === 'slider'/.test(commands), '选中集含滑条才开窗 (与 compose-stream 菜单同规则)');
}

section('main.cjs: 原生菜单快捷键显示');
{
  const src = readSrc('electron/main.cjs');
  assert(/compose-stream", mT\("menu\.stream"\), "CmdOrCtrl\+Shift\+F"/.test(src), 'compose-stream 菜单显示 CmdOrCtrl+Shift+F (acc() 同步改键)');
}

section('Inspector.tsx + zh-CN 词典: 快捷键提示');
{
  const insp = readSrc('src/components/Inspector.tsx');
  assert(/inspector\.stream_tip[\s\S]{0,120}hotkeyLabel\('stream'\)/.test(insp), '滑条转连打按钮 tooltip 带快捷键提示 (v429: 从按钮文本移入 title)');
  const hotkeyDict = readSrc('src/i18n/dicts/zh-CN/hotkey.ts');
  assert(hotkeyDict.includes("'hotkey.action.stream': '滑条转连打窗口'"), 'zh-CN: hotkey.action.stream');
  const inspDict = readSrc('src/i18n/dicts/zh-CN/inspector.ts');
  assert(inspDict.includes("滑条转连打 ({n} 条)") && inspDict.includes("'inspector.stream_tip': '把滑条转成连打单点 ({key})'"), 'zh-CN: 按钮文本不含 key，tooltip 保留 {key} (v429)');
}

if (failures) { console.error(`V396 FAILED (${failures})`); process.exit(1); }
console.log('V396 ALL PASSED');
