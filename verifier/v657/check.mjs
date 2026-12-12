// v657: 转换窗口共享行、预览 effect、应用/取消按钮，保留原参数和应用调用。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const dialogs = ['PolygonDialog', 'StreamDialog', 'SplitDialog', 'DuplicateDialog', 'SymSliderDialog', 'AnchorStampDialog'];
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok:', msg);
  else { failures++; console.error('  FAIL:', msg); }
}

const controls = read('src/components/convert/ConversionControls.tsx');
const preview = read('src/components/convert/useConversionPreview.ts');
assert(/export function ConversionRow/.test(controls) && /export function ConversionActions/.test(controls), '共享行与动作按钮');
assert(/textKey="convert.cancel"/.test(controls) && /data-conv="apply"/.test(controls), 'DOM 测试钩子和 i18n key 保持');
assert(/current\.current = preview/.test(preview), '预览 ref 跟随最新结果');
assert(/store\.setConversionPreview\(current\.current\)/.test(preview) && /return \(\) => store\.setConversionPreview\(null\)/.test(preview), '预览设置与卸载清理保持');

for (const name of dialogs) {
  const rel = `src/components/convert/${name}.tsx`;
  const src = read(rel);
  assert(src.includes("from './useConversionPreview'"), `${name}: 使用共享预览 effect`);
  assert(src.includes("from './ConversionControls'"), `${name}: 使用共享动作按钮`);
  assert(src.includes('saveParams(') && src.includes('store.applyConversion('), `${name}: 参数保存和应用调用保留`);
  assert(!/const Row =/.test(src), `${name}: 本地重复 Row 已移除`);
  assert(!/store\.setConversionPreview/.test(src), `${name}: 不再重复预览生命周期`);
}
for (const name of dialogs.slice(0, 5)) assert(read(`src/components/convert/${name}.tsx`).includes('<ConversionRow'), `${name}: 行布局已共享`);
assert(read('src/components/convert/DuplicateDialog.tsx').includes('wrap labelClass="min-w-16 whitespace-nowrap"'), '批量复制换行样式保持');
assert(read('src/components/convert/SplitDialog.tsx').includes('<ConversionRow labelClass="w-20"'), '拆分窗口标签宽度保持');

console.log(failures ? `\nVERIFIER_V657_FAILED (${failures})` : '\nVERIFIER_V657_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
