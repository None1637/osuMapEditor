// v653: 滑条节点拖拽应用独立性与画布收尾兼容。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v653/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const drag = read('src/osu/nodeDragApply.ts');
const canvas = read('src/components/EditorCanvas.tsx');
ok(drag.includes('export interface NodesMoveDragState') && drag.includes('export interface NodeDragState'), '单点与整组状态类型独立');
ok(drag.includes('export function applyNodesMoveDrag') && drag.includes('export function applyNodeDrag'), '两个节点应用函数独立');
ok(drag.includes('if (nd.pairWith !== null) setPt(nd.pairWith)') && drag.includes('transformNodesFromSnapshot'), '红锚点成对和整组变换保留');
ok(drag.includes('env.commitDragFrame()') && drag.includes('env.resnapSliderLength') && drag.includes('env.invalidatePath'), '轻量提交、实时 SnapTo 与缓存失效保留');
ok(canvas.includes('applyNodesMoveDragState(nmd, bm, cp') && canvas.includes('applyNodeDragState(nd, bm, p'), 'EditorCanvas 两个应用入口纯委派');
ok(canvas.includes('useRef<NodeDragState | null>(null)') && canvas.includes('useRef<NodesMoveDragState | null>(null)'), '两个 ref 使用独立状态类型');
ok(canvas.includes('if (nd.pending) { const q = nd.pending; nd.pending = null; applyNodeDrag(q); }') && canvas.includes('if (nmd.pending) { const q = nmd.pending; nmd.pending = null; applyNodesMoveDrag(q); }'), '末帧 flush 与提交时序保持');

try {
  await build({ entryPoints: [path.join(root, 'verifier/v653/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V653_FAILED' : 'VERIFIER_V653_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
