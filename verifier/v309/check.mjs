// 验证器 v309: 三 bug — Alt 松开框选逻辑跟随 / 红锚点 Alt 单击整对取消 / 节点黄框内按下整组拖
// 运行: node verifier/v309/check.mjs (probe-verify.mjs 为 CDP 实机验证, 需 7100 dev server, 单独跑)
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
function section(name) { console.log('== ' + name); }
function readSrc(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

const src = readSrc('src/components/EditorCanvas.tsx');

section('bug1: 框选逻辑随 Alt 实时切换 (syncMarqueeMode)');
{
  assert(/const syncMarqueeMode = \(\) => \{/.test(src), 'syncMarqueeMode 存在');
  const sync = readSrc('src/osu/marqueeSelection.ts');
  assert(/if \(node && !alt\)[\s\S]{0,250}?obj: \{ x0: node\.x0/.test(sync),
    'Alt 松开: 节点框选 → 物件框选 (起点/当前点迁移; v654)');
  assert(/if \(obj && alt && !lockNotes\)[\s\S]{0,250}?node: \{ x0: obj\.x0/.test(sync),
    'Alt 按下: 物件框选 → 节点框选 (v654)');
  assert(/clearNodes: true/.test(sync) && /if \(next\.clearNodes\) store\.setSelectedNodes\(\[\]\)/.test(src), '转物件框选时清节点选区');
  // mousemove 与 mouseup 双入口 (松开 Alt 后直接松鼠标无 mousemove 也按当前 Alt 态收尾)
  assert(/节点框选拖拽: 实时更新节点选区[^\n]*\n\s*syncMarqueeMode\(\);/.test(src), 'mousemove 入口同步');
  assert(/节点框选收尾[^\n]*\n\s*syncMarqueeMode\(\);/.test(src), 'mouseup 入口同步');
}

section('bug2: 红锚点 Alt+单击整组切换 (v401 起扩为同坐标整组)');
{
  assert(/v401: 同坐标锚点整组切换/.test(src), 'Alt+单击同坐标整组切换 (注释标注, 取代 v309 单配对切换)');
  assert(/altNodeToggleGroup\(hctrl, hitNode\.idx/.test(src), 'altNodeToggleGroup 算切换组');
  assert(!/const partner = redPairPartner\(hctrl, hitNode\.idx\);/.test(src), 'v309 单配对切换已移除 (太密红锚点取消不掉)');
}

section('bug3: 节点黄框内部按下 = 整组拖');
{
  const i266 = src.indexOf('const nodeGroupDragPress'); // v360: 抽函数 (穿透共用)
  const iHit = src.indexOf('const hit = hitTest(p.x, p.y);');
  const blk = i266 > 0 && iHit > i266 ? src.slice(i266, iHit) : '';
  assert(blk.length > 0, '节点整组拖分支在 hitTest 之前');
  assert(/currentQuads\(bm\)/.test(blk) && /nbox\.dq\.x/.test(blk), '按下点在节点黄框 dq 内 → 整组拖');
  assert(/!insideNode && !insideBox/.test(blk), '命中已选节点 或 框内 均触发 (v360 早返形态)');
  assert(/距按下点最近的已选节点/.test(blk), '框内按下时吸附锚 = 最近已选节点');
}

section('编译');
{
  execSync('npx tsc -b', { cwd: root, stdio: 'pipe' });
  console.log('  ok: tsc -b 通过');
}

console.log(failures ? `\n${failures} 个断言失败` : '\nv309 全部通过');
process.exit(failures ? 1 : 0);
