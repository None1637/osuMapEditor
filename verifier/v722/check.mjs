// v722: 加载归一化只作用于 timing 点; 物件时间不再被 timing 点小数偏移改写
// 反馈: 「修了綠線 但物件沒修 (248597在編輯器裡變成248596)」
// 运行: node verifier/v722/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 722, `package: 0.1.4 + osuMapEditorBuild ≥ 722 (实际 ${pkg.osuMapEditorBuild})`);
  const st = read('src/osu/stableTime.ts');
  assert(/export function normalizeStableTimes\(bm: Beatmap\): boolean/.test(st) && /p\.time \+= delta/.test(st),
    'stableTime: timing 点仍按自身小数偏移平移并 floor');
  assert(!/o\.time \+= delta/.test(st) && !/o\.endTime \+= delta/.test(st) && !/hitObjects\.sort/.test(st),
    'stableTime (v722): 不再平移/floor 物件与转盘终点, 也不因 timing 归一化重排物件');
  assert(/v722/.test(st) && /只把 timing 点归一化/.test(st), 'stableTime: v722 注释说明只归一化 timing 点');
  const parser = read('src/osu/parser.ts');
  assert(/normalizeStableTimes\(bm\)/.test(parser) && /加载不改写物件|物件保持/.test(parser),
    'parser: 加载仍调用 timing 归一化, 注释标明不改写物件');
  const store = read('src/osu/store.ts');
  assert(/normalizeStableTimes\(bm\)/.test(store) && /只归一化 timing 点/.test(store),
    'store: 对齐后归一化注释改为只归一化 timing 点');
}

console.log('== B) 纯函数与解析回归');
{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v722/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log(failures ? `\nVERIFIER_V722_FAILED: ${failures} 处失败` : '\nVERIFIER_V722_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
