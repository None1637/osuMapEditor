// v687 (v691 修正后): 批量复制的滑条缩放必须由「同时缩放滑条」勾选框显式控制
// 原 v687 曾把「缩放/份」改成始终作用于滑条; 用户 2026-12-23 22:28 反馈要求改回勾选框 → v691 已改回, 本文件按最终语义回归。
// 运行: node verifier/v687/check.mjs
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v687/_bundle.mjs');
buildSync({ entryPoints: [path.join(root, 'verifier/v687/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') } });
let failures = 0;
function assert(cond, msg) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

await import('file://' + out);
fs.unlinkSync(out);

const dup = read('src/osu/duplicate.ts');
assert(/const k = o\.type === 'slider' && !p\.scaleSlidersGreenLines \? 1 : s;/.test(dup), '滑条缩放由「同时缩放滑条」勾选框门控 (v691)');
assert(!/const k = s;/.test(dup), 'v687 的「无条件 k=s」已移除');
assert(/if \(k !== 1\) cl\.length = Math\.round\(\(o\.length \?\? 0\) \* k \* 100\) \/ 100;/.test(dup), '勾选后滑条像素长度同步缩放保留');
const dlg = read('src/components/convert/DuplicateDialog.tsx');
assert(/Also scale sliders \(add green lines to keep duration\)/.test(dlg), '勾选框英文文案: 同时缩放滑条 (加绿线保持时长)');
const zh = read('src/i18n/dicts/zh-CN/convert.ts');
assert(/同时缩放滑条 \(加绿线保持时长\)/.test(zh) && /'convert\.dup_green_scale': '滑条缩放'/.test(zh), '勾选框 zh-CN 文案: 同时缩放滑条');
assert(/scaleSlidersGreenLines: e\.target\.checked/.test(dlg), '勾选框写 params.scaleSlidersGreenLines');

if (failures) { console.error(`\nVERIFIER_V687_FAILED: ${failures} 处失败`); process.exit(1); }
console.log('\nVERIFIER_V687_ALL_TESTS_PASSED');
