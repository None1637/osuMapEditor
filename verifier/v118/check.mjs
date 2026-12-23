// v118 源码接线断言: 滑条节点编辑对齐 stable — 按住 Ctrl 点击才插白点/白点转红, 直接点击仅选中/拖拽
// 运行: node verifier/v118/check.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }

const cv = read('src/components/EditorCanvas.tsx');

// mousedown: nodeDragRef 记录按下时 Ctrl 状态
assert(/export interface NodeDragState \{[\s\S]*?toggleRed: boolean/.test(read('src/osu/nodeDragApply.ts')), 'nodeDragRef/NodeDragState: toggleRed 字段');
// v685 适配: 单锚点拖拽通道抽为 startSingleNodeDrag(..., toggleRed) — 入口仍传 mods.ctrlKey || mods.metaKey
assert(/startSingleNodeDrag\(so, hitIdx, ctrl, p, mods\.ctrlKey \|\| mods\.metaKey\)/.test(cv), 'mousedown: toggleRed = 按下时 Ctrl/Meta (singleSliderNodePress mods)');

// mousedown: 插点包在 Ctrl 判定内 (v319: 对齐 lazer — 无线段距离上限, 原位置插入;
// v326: stable 语义 — Ctrl+左键点击任何位置都插点, 命中门槛/落空守卫移除)
assert(/v118\/v319: 按住 Ctrl 点击选中滑条 = 新增白色节点[\s\S]*?if \(mods\.ctrlKey \|\| mods\.metaKey\) \{[\s\S]*?applySliderPoints\(so, newPts\)/.test(cv),
  '插点: 仅 Ctrl+点击生效 (v319: lazer 原位置插入)');
assert(/if \(mods\.ctrlKey \|\| mods\.metaKey\) \{[\s\S]*?applySliderPoints\(so, newPts\)/.test(cv), 'v326: Ctrl+点击任何位置插点 (无命中门槛, stable 语义)');
assert(!/onBody/.test(cv), 'v326: 滑条身命中门槛 (onBody) 已移除');

// onMouseUp: 白点切红要求按下时带 Ctrl
assert(/const next = ctrl && nd\.toggleRed && !isRedPairPoint\(ctrl, nd\.pointIndex\) \? toggleSliderPointRed/.test(cv),
  '白点切红: 需按下时带 Ctrl (nd.toggleRed)');
assert(/v118: stable 行为 — 只有按下时带 Ctrl \(nd\.toggleRed\) 才切红/.test(cv), '切红分支注释 (stable 行为)');

// 不受影响: 节点拖拽 (mousemove) 与右键操作保持原样
assert(/if \(nd\.pairWith !== null\) setPt\(nd\.pairWith\)/.test(read('src/osu/nodeDragApply.ts')), '节点拖拽成对移动不受影响 (v653 独立应用)');
assert(/onContextMenu[\s\S]*?isRedPairPoint\(ctrl, i\)[\s\S]*?toggleSliderPointRed[\s\S]*?else[\s\S]*?deleteSliderPoint/.test(cv), '右键: 红转白/删白点不受影响 (不需 Ctrl)');

console.log(failures ? `\nV118_CHECK_FAILED: ${failures}` : '\nV118_CHECK_PASSED');
process.exit(failures ? 1 : 0);
