// 验证器 v209: Electron 原生「编辑」菜单 (stable 同款) + 旋转/缩放独立窗口 + 配套 store 方法
// 运行: node verifier/v209/check.mjs
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
function section(name) { console.log('== ' + name); }
function readSrc(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

section('store 纯函数单测 (tests.ts)');
{
  const out = path.join(root, 'verifier/v209/_bundle.mjs');
  const rawText = { name: 'raw', setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw' }));
    build.onLoad({ filter: /.*/, namespace: 'raw' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
  } };
  // v646: 与近期 store 验证器一致，使用 ESM + ?raw 文本插件，避免旧 CLI 配置无法打包音频 worklet。
  await build({ entryPoints: [path.join(root, 'verifier/v209/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
  try {
    const r = execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' });
    console.log(r.trim().split('\n').map(l => '    ' + l).join('\n'));
  } finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
}

section('store.ts: 编辑菜单配套方法');
{
  const src = readSrc('src/osu/store.ts');
  assert(/selectAllObjects\(\)/.test(src), 'selectAllObjects 存在');
  assert(/cut\(\) \{[\s\S]*?this\.copy\(\);[\s\S]*?this\.deleteSelected\(\);/.test(src), 'cut = copy + deleteSelected');
  assert(/hasClipboard\(\): boolean/.test(src), 'hasClipboard 存在');
  assert(/nudgeSelectedBySnap\(dir: -1 \| 1\)/.test(src), 'nudgeSelectedBySnap 存在');
  assert(/clearHitSounds\(scope: 'selected' \| 'all'\)/.test(src), 'clearHitSounds 存在');
  assert(/o\.hitSound = 0; o\.hitSampleRaw = undefined; o\.edgeSoundsRaw = undefined; o\.edgeSetsRaw = undefined;/.test(src),
    'clearHitSounds 清零 hitSound + hitSample + 边缘音效');
  assert(/resetComboFlags\(\)/.test(src) && /o\.newCombo = false; o\.comboSkip = 0;/.test(src), 'resetComboFlags 存在');
  assert(/resetBreaks\(\)/.test(src) && /!\/\^\\s\*\(2\|Break\)\\s\*,\/\.test\(l\)/.test(src), 'resetBreaks 过滤 break 行');
  assert(/transformDialog: 'rotate' \| 'scale' \| 'symmetry' \| null/.test(src), 'transformDialog 字段存在 (v210 扩 symmetry)');
  assert(/if \(m === 'symmetry' && !this\.selected\.size\) return;/.test(src), '对称无选区不开窗；v379 起旋转/缩放允许先开窗后选物件');
  // 撤销支持: rawSections 入快照
  const doc = readSrc('src/osu/beatmapDocument.ts'); // v647: 快照与恢复移至文档层
  assert(/rawSections\?: Record<string, string\[\]>/.test(doc), 'BeatmapSnapshot 含 rawSections');
  assert(/bm\.rawSections = deepCopy\(s\.rawSections \?\? \{\}\)/.test(doc), '文档层 restore 恢复 rawSections');
  // copy 后 emitSelection (编辑菜单「粘贴」置灰刷新)
  assert(/this\.clipboardGreens = deepCopy\(greens\)[\s\S]*?\n\s*this\.emitSelection\(\);/.test(src), 'copy 后 emitSelection');
}

section('electronBridge.ts / preload.cjs: 命令与状态通道');
{
  const bridge = readSrc('src/osu/electronBridge.ts');
  for (const t of ['edit-undo', 'edit-redo', 'edit-cut', 'edit-copy', 'edit-paste', 'edit-delete', 'edit-select-all',
    'edit-duplicate', 'edit-reverse', 'edit-flip-h', 'edit-flip-v', 'edit-rot-cw', 'edit-rot-ccw',
    'edit-open-rotate', 'edit-open-scale', 'edit-clear-hs-selected', 'edit-clear-hs-all',
    'edit-reset-combo', 'edit-reset-breaks', 'edit-nudge-prev', 'edit-nudge-next'])
    assert(bridge.includes(`'${t}'`), `ElectronMenuCommand 含 ${t}`);
  assert(/menuEditState\(state: ElectronEditMenuState\): void/.test(bridge), 'ElectronAPI.menuEditState 存在');
  assert(/interface ElectronEditMenuState/.test(bridge), 'ElectronEditMenuState 类型存在');
  const preload = readSrc('electron/preload.cjs');
  assert(/menuEditState: \(s\) => ipcRenderer\.send\("edit-menu-state", s\)/.test(preload), 'preload 转发 edit-menu-state');
}

section('main.cjs: 编辑菜单 (快捷键仅显示不注册; 选中态置灰)');
{
  const src = readSrc('electron/main.cjs');
  assert(/ipcMain\.on\("edit-menu-state"/.test(src), 'edit-menu-state IPC 监听');
  // v346 i18n 适配: 菜单 label 走 mT("menu.edit")
  assert(/label: mT\("menu\.edit"\)/.test(src) && /"menu\.edit": \{[^}]*"zh-CN": "编辑"/.test(src), '编辑菜单存在');
  for (const l of ['撤消', '重做', '剪切', '复制', '粘贴', '删除', '全选', '批量复制...', '反选', // v210: 「仿制 (批量复制)...」改名「批量复制...」
    '左右翻转', '上下翻转', '顺时针旋转90°', '逆时针旋转90°', '旋转...', '缩放...',
    '清除所选物件的音效', '清除所有音效', '重置combo组的颜色', '重置休息时段', '前移', '后移'])
    assert(src.includes(`"${l}"`), `菜单项「${l}」存在`);
  assert(/registerAccelerator: false/.test(src), '快捷键 registerAccelerator: false (不全局截获, 输入框不受影响)');
  // v346 i18n 适配: 菜单 label 走 mT("menu.*"), 置灰参数位置不变
  assert(/e\("edit-paste", mT\("menu\.paste"\), "CmdOrCtrl\+V", clip\)/.test(src), '粘贴按剪贴板置灰');
  assert(/e\("edit-cut", mT\("menu\.cut"\), "CmdOrCtrl\+X", sel\)/.test(src), '剪切按选中置灰');
  assert(/e\("edit-select-all", mT\("menu\.select_all"\), "CmdOrCtrl\+A", map\)/.test(src), '全选按谱面加载置灰');
}

section('electronMenu.ts + editorCommands.ts: 编辑命令分发');
{
  const src = readSrc('src/osu/electronMenu.ts');
  const commands = readSrc('src/osu/editorCommands.ts'); // v646: 菜单只做 ID 映射
  assert(/'edit-duplicate': 'duplicate'/.test(src) && /case 'duplicate': if \(s\.selected\.size\) s\.openConversion\('duplicate'\)/.test(commands), '仿制 → 批量复制窗口');
  assert(/'edit-open-rotate': 'open-rotate'/.test(src) && /case 'open-rotate': s\.openTransformDialog\('rotate'\)/.test(commands), '旋转... → 旋转窗口');
  assert(/'edit-open-scale': 'open-scale'/.test(src) && /case 'open-scale': s\.openTransformDialog\('scale'\)/.test(commands), '缩放... → 缩放窗口');
  assert(/'edit-paste': 'paste'/.test(src) && /case 'paste': s\.paste\(s\.currentTime\)/.test(commands), '粘贴到当前时间');
  assert(/case 'edit-rot-cw': store\.nodeSelectionCount \? store\.rotateSelectedNodes\(90\) : store\.rotateSelected\(90, 'playfield'\)/.test(src), '旋转90° 围绕游玩区中心 (单锚点菜单差异按 v646 计划暂保留)');
}

section('App.tsx: 快捷键 + 状态上报 + 窗口挂载');
{
  const src = readSrc('src/App.tsx');
  assert(/if \(isEditorCommandId\(id\)\)/.test(src) && /executeEditorCommand\(id\)/.test(src), '共享编辑快捷键统一委派命令层');
  const commands = readSrc('src/osu/editorCommands.ts');
  assert(/case 'open-rotate': s\.openTransformDialog\('rotate'\)/.test(commands) && /case 'open-scale': s\.openTransformDialog\('scale'\)/.test(commands), 'Ctrl+Shift+R/S 窗口命令保持');
  assert(/case 'duplicate': if \(s\.selected\.size\)/.test(commands) && /case 'cut': s\.cut\(\)/.test(commands) && /case 'select-all': s\.selectAllObjects\(\)/.test(commands), 'Ctrl+D/X/A 命令语义保持');
  assert(/case 'nudge-time-prev': s\.nudgeSelectedBySnap\(-1\)/.test(commands) && /case 'nudge-time-next': s\.nudgeSelectedBySnap\(1\)/.test(commands), 'J/K 走 store.nudgeSelectedBySnap');
  assert(/api\.menuEditState\(s\)/.test(src), 'edit-menu-state 上报');
  assert(/store\.transformDialog && <TransformDialog mode=\{store\.transformDialog\} \/>/.test(src), 'TransformDialog 挂载');
  // v286: 带修饰组合精确相等匹配 — Ctrl+Shift+S 只命中 open-scale, 不可能误落 save (注册表语义保证)
  const hk = readSrc('src/osu/hotkeys.ts');
  assert(/open-scale[\s\S]*?defaults: \['Ctrl\+Shift\+S'\]/.test(hk) && /id: 'save'[\s\S]*?defaults: \['Ctrl\+S'\]/.test(hk), 'Ctrl+Shift+S/Ctrl+S 默认键分离 (精确匹配, 无顺序依赖)');
}

section('TransformDialog.tsx: 旋转/缩放窗口 (复制左侧栏变换功能)');
{
  const src = readSrc('src/components/TransformDialog.tsx');
  assert(/DraggableDialog/.test(src), '可拖动窗口');
  assert(/store\.setOriginMode\(m\)/.test(src) && /originMode === 'custom'/.test(src), '原点选择 (选区/中心/自定义) 复制');
  // v301: 按钮改走预览提交 (commitTransformPreview), 语义不变 (±|angle| / 双轴倍率)
  assert(/commit\(\(objs, c\) => rotateObjects\(objs, c, -Math\.abs\(angle\)\)\)/.test(src) && /commit\(\(objs, c\) => rotateObjects\(objs, c, Math\.abs\(angle\)\)\)/.test(src), '逆/顺时针旋转按钮 (v301 起预览提交)');
  assert(/commit\(\(objs, c\) => scaleObjects\(objs, c, sx, sy\)\)/.test(src), '缩放应用按钮 (v282 起双轴; 后续变量改名 sx/sy)');
}

if (failures) { console.error(`V209 FAILED: ${failures}`); process.exit(1); }
console.log('V209 ALL PASSED');
