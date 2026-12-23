// v694: 批量复制「缩放/份」改为逐份连乘 (第 i 份 = (1 + 值)^i) — 修复 -0.5 时第2份变成 0.1x 而非 0.25x
// 反馈: soulten 2026-12-23 22:37「对了 但又错了」/「0.25應該是這個大小」/「用複製出來的又小了一圈」
// 运行: node verifier/v694/check.mjs
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v694/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v694/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

await import('file://' + out);
fs.unlinkSync(out);

{
  const dup = read('src/osu/duplicate.ts');
  assert(/export function duplicateCopyScale\(scalePerCopy: number, i: number, mode: DuplicateScaleMode = 'geometric'\): number/.test(dup), 'duplicateCopyScale 纯函数导出 (v695: 默认 geometric, 可传 mode)');
  assert(/Math\.pow\(base, i\)/.test(dup) && /Math\.max\(0\.1,/.test(dup), '等比连乘公式 + 原下限 0.1 保留');
  assert(/mode === 'arithmetic'\) return Math\.max\(0\.1, 1 \+ scalePerCopy \* i\)/.test(dup), 'v695: 等差模式恢复旧线性公式 1 + i×值 (仅显式选择时)');
  assert((dup.match(/duplicateCopyScale\(p\.scalePerCopy, i, p\.scaleMode\)/g) || []).length === 2, '几何缩放与补偿绿线共用同一 duplicateCopyScale(mode) 口径 (两处调用)');
  const dlg = read('src/components/convert/DuplicateDialog.tsx');
  assert(/copy i = \(1 \+ this\)\^i \(multiply previous\)/.test(dlg), 'DuplicateDialog 等比公式提示保持');
  const zh = read('src/i18n/dicts/zh-CN/convert.ts');
  assert(/'convert\.scale_formula': '第 i 份 = \(1 \+ 此值\)\^i \(逐份连乘\)'/.test(zh), 'zh-CN 公式提示更新');
  assert(/'convert\.scale_formula_anchor'/.test(zh), '对称滑条沿用自身提示键 (不改其算法)');
}

console.log(failures ? `\nVERIFIER_V694_FAILED: ${failures} 处失败` : '\nVERIFIER_V694_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
