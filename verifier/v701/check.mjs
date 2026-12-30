// v701: ShapeGen 圆弧改法 — 选中锚点 A → 下一个锚点 B 这一段直线替换为以 AB 为直径的半圆弧;
//   不再额外插入整圆环 (v700 的 current 左图), 其他原线段/锚点全部原样保留 (用户右图).
// 反馈: soulten 2026-12-24 11:17「左邊是現在的 右邊是我想的效果 / 插入後 原本的直線會被轉換成圓弧」;
//   澄清: 只替换 A→B 一段为半圆弧. 由 v700 的 ShapeGen 演进而来.
// 运行: node verifier/v701/check.mjs (纯函数+源码; 真实 Electron 半圆弧/实时预览由更新后的 v700/check.mjs 覆盖)
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

const out = path.join(root, 'verifier/v701/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v701/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
await import('file://' + out);
fs.unlinkSync(out);

{
  const sg = read('src/osu/convert/shapeGen.ts');
  assert(/export function semicircleArcPoints\(a: Vec2, b: Vec2, direction: ShapeDirection\): Vec2\[\]/.test(sg), 'v701: 导出 semicircleArcPoints');
  assert(/两段 90° 三次贝塞尔/.test(sg) && /\(4 \/ 3\) \* Math\.tan\(Math\.PI \/ 8\)/.test(sg), '半圆弧 = 两段 90° 三次贝塞尔 (κ=4/3 tan π/8)');
  assert(/if \(edge !== null && params\.kind === 'arc'\) \{/.test(sg) && /const target = shapeAnchorEdgeTarget\(o, nodeIndex\);/.test(sg), 'v701: 有下一个锚点的圆弧走替换分支');
  assert(/const finalPts: Vec2\[\] = \[\.\.\.points\.slice\(0, insertAfter \+ 1\), \.\.\.arc\.slice\(1\), \.\.\.points\.slice\(endIdx \+ 1\)\];/.test(sg),
    'v701: finalPts = 前缀(到A) + 半圆弧控制点 + B 之后的后缀 (旧直线 A→B 段被替换, 其他段保留)');
  assert(/return \{ object, error: null, handleIndex: null, insertedPoints: finalPts\.length - points\.length \};/.test(sg), '替换型半圆弧无旧整圆环白点手柄');
  const dlg = read('src/components/convert/ShapeGenDialog.tsx');
  assert(/initial semicircle diameter/.test(dlg) && /drag the middle red point/.test(dlg)
    && /Replaces the whole slider path between the two selected anchors A and B with a circular arc\. By default it is a semicircle/.test(dlg)
    && /drag the middle red point to change the arc size\/curvature/.test(dlg),
    'ShapeGenDialog (v723): 初始为 AB 直径的半圆弧, 可拖动中间红点改变圆弧大小/弧度');
  assert(!/testid="shape-rotate"/.test(dlg) && !/testid="shape-radius"/.test(dlg), 'v719: 圆弧/正多边形固定由 AB 决定 → 不再有 Rotate/手动半径输入 (仍可改 Turn 选侧)');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(/'convert\.shape_arc': '正圆弧 \(可拖动中点调整弧度\)'/.test(zh), 'zh-CN shape_arc 名称更新为可拖动中点调整弧度');
  assert(/'convert\.shape_edge_as_diameter': '= 初始半圆直径 \(半径 \{r\} px；拖动中间红点可调整\)'/.test(zh),
    'zh-CN 距离提示 = 初始半圆直径, 拖动中间红点可调整');
}

console.log(failures ? `\nVERIFIER_V701_FAILED: ${failures} 处失败` : '\nVERIFIER_V701_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
