// v686: stable 放置语义 — 预拉滑条出现红锚点后整条强制 Bezier (新锚点不再重置为 L/P)
// 反馈: soulten 2026-12-22 18:00 — 现在编辑器要放两个白点后才变贝塞尔, 放新锚点后又会重置。
// 运行: node verifier/v686/check.mjs
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v686/_bundle.mjs');
buildSync({
  entryPoints: [path.join(root, 'verifier/v686/tests.ts')],
  bundle: true, format: 'esm', platform: 'node', outfile: out,
  alias: { '@': path.join(root, 'src') },
});

let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

await import('file://' + out);
fs.unlinkSync(out);

const sp = readSrc('src/osu/sliderPath.ts');
assert(/anchorForcesBezier: boolean/.test(sp), 'PendingPathResult 暴露 anchorForcesBezier');
assert(/const anchorForcesBezier = hasRed && !bspline;/.test(sp), '有红锚点强制 B (手绘 bspline 除外)');
assert(/SliderPath\.computeRawPath\(anchorForcesBezier \? 'B' : inferSegmentType\(s\.length\), s\)/.test(sp), '逐段求值统一走 anchorForcesBezier 分支');
assert(/const hasRed = pend\.some\(p => p\.redAnchor\);/.test(sp), '红锚点检测基于 pend');
assert(/return \{ raw, length, curveType, controlPoints, anchorForcesBezier \};/.test(sp), '返回 anchorForcesBezier');
assert(/hasRed \? 'B' : inferSegmentType/.test(sp), '导出 curveType 维持 有红点→B');

const ec = readSrc('src/components/EditorCanvas.tsx');
assert(/const finalCtrl = bspline \|\| computed\.anchorForcesBezier \? computed\.controlPoints : preserveArcsForBezier\(computed\.curveType, computed\.controlPoints\);/.test(ec),
  '放置幽灵: 有红锚点时不走 preserveArcsForBezier (预览=落盘纯 B)');
assert(/const finalCtrl = computed\.anchorForcesBezier \? computed\.controlPoints : preserveArcsForBezier\(computed\.curveType, computed\.controlPoints\);/.test(ec),
  'finishSlider: 有红锚点时不走 preserveArcsForBezier');
assert((ec.match(/preserveArcsForBezier\(computed\.curveType, computed\.controlPoints\)/g) || []).length >= 2,
  'v75 无红锚点弧段转换接线保留');

if (failures) { console.error(`\nVERIFIER_V686_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nVERIFIER_V686_ALL_TESTS_PASSED');
