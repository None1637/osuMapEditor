// v690: 在选中控制点后插入图形 (圆弧环/正多边形环) + 现有「多边形生成」输出多边形滑条
// 反馈: soulten 2026-12-22 18:30「加個功能 選擇滑條中的點 在點後生成圖形(正圓弧&正多邊形) 生成圓弧的時候可以多一個點用來調整大小」
//       18:43「正多邊形可以加這個功能」19:03「生成多邊形滑條」; 21:55 确认: 保留前后所有锚点 / 同一条滑条内插入 / 圆弧中间白点调大小
// 运行: node verifier/v690/check.mjs (纯函数+源码断言); npm run build 后 node verifier/v690/cdp.mjs (Electron 端到端)
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v690/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v690/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

await import('file://' + out);
fs.unlinkSync(out);

{
  const sg = read('src/osu/convert/shapeGen.ts');
  assert(/export function generateShapeAfterNode\(o: HitObject, nodeIndex: number, params: ShapeGenParams, opts: ShapeGenOptions = \{\}\): ShapeGenResult/.test(sg), '纯函数 generateShapeAfterNode 导出 (v700 增可选 opts: ShapeGenOptions)');
  assert(/export function circleLoopPoints/.test(sg) && /export function polygonLoopPoints/.test(sg), '圆弧/多边形环生成函数导出');
  assert(/loop\[0\] 与选中点同坐标/.test(sg) || /loop, \/\/ loop\[0\]/.test(sg), '插入槽位：loop[0] 与选中点同坐标形成红锚点边界');
  assert(/\.\.\.loop, \/\/ loop\[0\][\s\S]{0,220}\.\.\.\(suffix\.length \? \[\{ x: start\.x, y: start\.y \}\] : \[\]\)[\s\S]{0,100}\.\.\.suffix/.test(sg), '前后缀与闭合回点的重复起点拼接');
  assert(/handleIndex: params\.kind === 'arc' \? insertAfter \+ 4 : null/.test(sg), '圆弧大小手柄 index (中间白点) 返回');
  assert(/const locals: \[number, number\]\[\] = \[\[1, 0\], \[1, 1\.7\], \[-29 \/ 15, 1\.4\], \[-1, 0\], \[-29 \/ 15, -1\.4\], \[1, -1\.7\], \[1, 0\]\]/.test(sg), '6 次闭合贝塞尔圆弧环模板 (中点白点 = 对面点)');
  assert(/type === 'P'[\s\S]{0,500}splitBezier\(segs\[hit\.seg\], hit\.t\)/.test(sg), 'P 圆弧中间白点: 在弧上 de Casteljau 分割出新边界');
  assert(/const \[left, right\] = splitBezier/.test(sg), '保形分割接线');
  assert(/parseBSplineType\(type\) !== null\) return \{ error: 'bspline' \}/.test(sg), 'B4 明确报错不损坏');

  const dlg = read('src/components/convert/ShapeGenDialog.tsx');
  assert(/generateShapeBetweenAnchors\(slider, firstIdx, secondIdx, params\)/.test(dlg), '弹窗调用纯函数生成预览 (v719: 两个选中锚点之间替换)');
  assert(/useConversionPreview\(slider && previewObject \? \{ hideIds: \[slider\.id\], objects: \[previewObject\] \} : null, \[previewObject\]\)/.test(dlg), '实时预览: 隐藏原滑条 + 幽灵显示新滑条');
  assert(/store\.applyConversion\(\[slider\.id\], \[result\.object\]\)/.test(dlg), '应用: applyConversion 一次 undo 替换源滑条');
  assert(/store\.clearNodeSelection\(\)/.test(dlg), '应用后清旧节点选区, 新红锚点可直接拖动');
  assert(/data-conv="shape-kind"/.test(dlg) && /data-conv="shape-anchor-count"/.test(dlg) && /data-conv="shape-direction"/.test(dlg), '弹窗字段: 类型/已选锚点 2/2/转向');
  assert(/testid="shape-sides"/.test(dlg) && /data-conv="shape-star"/.test(dlg) && /testid="shape-star-step"/.test(dlg), '正多边形字段: 边数/n角星/隔点数');
  assert(!/testid="shape-rotate"/.test(dlg) && !/testid="shape-radius"/.test(dlg), 'v719: 两点图形由 AB 决定, 无手动半径/旋转分支');

  const insp = read('src/components/Inspector.tsx');
  assert(/data-conv-open="shapeGen"/.test(insp) && /executeEditorCommand\('shape-gen'\)/.test(insp), 'Inspector 单选滑条分支: 新按钮接线');
  assert(/id="inspector\.shape-gen"/.test(insp), '按钮永久 UI 控件 ID');
  const cmd = read('src/osu/editorCommands.ts');
assert(/'shape-gen'/.test(cmd) && /case 'shape-gen': if \(selectedNodeHostSlider\(s\) \|\| selectedSingleSlider\(s\)\) s\.openConversion\('shapeGen'\)/.test(cmd), '共享命令层 case shape-gen (v727: 节点所属滑条或单选滑条)');
  const app = read('src/App.tsx');
  assert(/import \{ ShapeGenDialog \} from '@\/components\/convert\/ShapeGenDialog'/.test(app) && /\{store\.conversionDialog === 'shapeGen' && <ShapeGenDialog \/>\}/.test(app), 'App 挂载 ShapeGenDialog');
  const st = read('src/osu/store.ts');
  assert(/'anchorStamp' \| 'shapeGen' \| null = null/.test(st), 'store conversionDialog 联合类型含 shapeGen');
  const ui = read('src/osu/uiLayout.ts');
  assert(/'anchorStamp', 'shapeGen'/.test(ui) && /\['shape-gen', 'inspector\.shape_gen'\]/.test(ui), 'uiLayout 控件注册: dialog.shapeGen / inspector.shape-gen');

  // 现有 多边形生成 弹窗 + 输出滑条
  const pg = read('src/components/convert/PolygonDialog.tsx');
  assert(/DEFAULT_POLYGON_DIALOG_PARAMS/.test(pg) && /loadParams\('polygon', DEFAULT_POLYGON_DIALOG_PARAMS\)/.test(pg), '弹窗默认参数 = 多边形滑条滑条输出');
  assert(/data-conv="output-slider"/.test(pg) && /data-conv="output-circles"/.test(pg), '输出类型: 多边形滑条 / 单点 两个单选');
  assert(/params\.slider[\s\S]{0,180}polygon_summary_slider/.test(pg), '摘要随输出类型切换');
  const poly = read('src/osu/convert/polygon.ts');
  assert(/slider\?: boolean;/.test(poly) && /DEFAULT_POLYGON_DIALOG_PARAMS: PolygonParams = \{ \.\.\.DEFAULT_POLYGON_PARAMS, slider: true \}/.test(poly), 'PolygonParams.slider + 弹窗默认 true; 纯 DEFAULT 保持单点兼容');
  assert(/if \(p\.slider\) \{[\s\S]{0,800}const segs = seq\.slice\(0, -1\)\.map\([\s\S]{0,400}type: 'slider'[\s\S]{0,200}curveType: 'B'/.test(poly), 'slider 输出: 闭合折线 → B 滑条, 经过全部顶点并回到首点');
  assert(/const seq = \[\.\.\.pts, \{ x: pts\[0\]\.x, y: pts\[0\]\.y \}\]/.test(poly), '闭合回首个顶点');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  for (const k of ['shape_title', 'shape_kind', 'shape_arc', 'shape_polygon', 'shape_selection', 'shape_anchor_order', 'shape_dir', 'shape_arc_hint', 'shape_polygon_hint', 'shape_summary', 'shape_need_two_nodes', 'shape_err_bspline', 'polygon_output', 'polygon_output_slider', 'polygon_output_circles', 'polygon_summary_slider'])
    assert(new RegExp(`'convert\\.${k}'`).test(zh), `zh-CN 文案 convert.${k}`);
  assert(/'inspector\.shape_gen'/.test(read('src/i18n/dicts/zh-CN/inspector.ts')), 'zh-CN inspector.shape_gen');
}

console.log(failures ? `\nVERIFIER_V690_FAILED: ${failures} 处失败` : '\nVERIFIER_V690_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
