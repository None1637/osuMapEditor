// v654: 物件/节点框选状态转换与 store 提交兼容。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v654/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const marquee = read('src/osu/marqueeSelection.ts');
const canvas = read('src/components/EditorCanvas.tsx');
ok(marquee.includes('export function syncMarqueeMode') && marquee.includes('export function recomputeMarqueeSelection'), '模式迁移与选区重算独立');
ok(marquee.includes('firstFramedSliderId') && marquee.includes('node.subtract') && marquee.includes('keepHidden'), '首滑条收窄、对称差和隐藏物件保留');
ok(canvas.includes('syncMarqueeModeState(nodeMarqueeRef.current, marqueeRef.current') && canvas.includes('recomputeMarqueeSelectionState(bm, nodeMarqueeRef.current'), 'EditorCanvas 两个框选入口纯委派');
ok(canvas.includes('if (next.clearNodes) store.setSelectedNodes([])') && canvas.includes('select: ids => store.select(ids)'), '节点清理与最终物件选区仍由 store 提交');
ok(canvas.includes('useRef<MarqueeState | null>(null)') && canvas.includes('useRef<NodeMarqueeState | null>(null)'), '两个框选 ref 使用独立状态类型');

try {
  await build({ entryPoints: [path.join(root, 'verifier/v654/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V654_FAILED' : 'VERIFIER_V654_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
