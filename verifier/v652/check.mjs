// v652: 普通物件拖拽状态机独立性与画布环境接线。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v652/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const drag = read('src/osu/objectDragApply.ts');
const canvas = read('src/components/EditorCanvas.tsx');
ok(drag.includes('export interface ObjectDragState') && drag.includes('export interface ObjectDragEnv'), '拖拽状态与环境类型独立');
ok(drag.includes('export function applyObjectDrag') && drag.includes('env.emitSelection()') && drag.includes('env.invalidatePath(o.id)'), '应用逻辑通过环境提交副作用');
ok(drag.includes('rebaseObjectDragAfterTransform') && drag.includes('env.limitToPlayfield') && drag.includes('env.gridSnap'), '离散变换重定位、限界与网格规则保留');
ok(canvas.includes("import { applyObjectDrag as applyObjectDragState") && canvas.includes('applyObjectDragState(d, bm, p'), 'EditorCanvas 仅委派独立状态机');
ok(canvas.includes('useRef<ObjectDragState | null>(null)'), 'dragRef 复用独立状态类型');
ok(canvas.includes('d0?.pending') && canvas.includes('dragRef.current.pending') && canvas.includes('store.commitDrag()') && canvas.includes('store.cancelDragNoop()'), 'rAF 节流、末帧 flush、commit/cancel 收尾保持');

try {
  const rawText = {
    name: 'raw-text',
    setup(build) {
      build.onResolve({ filter: /\?raw$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'raw-text' }));
      build.onLoad({ filter: /.*/, namespace: 'raw-text' }, args => ({ contents: fs.readFileSync(args.path.replace(/\?raw$/, ''), 'utf8'), loader: 'text' }));
    },
  };
  await build({ entryPoints: [path.join(root, 'verifier/v652/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, plugins: [rawText] });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V652_FAILED' : 'VERIFIER_V652_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
