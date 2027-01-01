// v730: Alt 拖滑条尾 SV 扩程 — 复用已有 1ms 红线窗口, 再次拖动不再每轮后退 1ms / 累积红线
// 运行: node verifier/v730/check.mjs
import { build } from 'esbuild';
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
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 730, `package: 0.1.4 + osuMapEditorBuild ≥ 730 (实际 ${pkg.osuMapEditorBuild})`);
  const sv = read('src/osu/timingSv.ts');
  assert(/export function svBoostWindowAt\(/.test(sv) && /\(boostRed\.effects & 8\)/.test(sv) && /\(restoreRed\.effects & 8\)/.test(sv)
    && /Math\.abs\(boostRed\.beatLength - restoreRed\.beatLength\) < 1e-9/.test(sv),
    'timingSv: 导出 svBoostWindowAt, 按 T0-1/T0 红线 + effects|8 + BPM 差识别扩程窗口');
  const tl = read('src/components/Timelines.tsx');
  assert(/svBoostWindowAt/.test(tl) && /if \(e\.altKey\) \{\s*const bw = svBoostWindowAt\(bm\.timingPoints, o\.time\)/.test(tl)
    && /tr\.boostShifted = true/.test(tl) && /tr\.boostRedOn = bw\.boostRed/.test(tl) && /tr\.redOld = bw\.restoreRed\.beatLength/.test(tl),
    'Timelines: Alt 起手时识别已有扩程窗口, 沿用原 BPM/红线/绿线');
  assert(/tr\.boostRedOnCreated = true/.test(tl) && /tr\.boostGreen = bw\.boostGreen/.test(tl) && /tr\.headGreen = bw\.headGreen/.test(tl),
    'Timelines: 已有窗口按本次创建跟踪, 退回非扩程时清理旧变速线');
  assert(/boostShifted: false, boostGreen: null, boostGreenCreated: false, boostGreenOrig: -100,\s*\n\s*boostRedOn: null, boostRedOnCreated: false, redOnOrig: 0, boostRedRestore: null/.test(tl),
    'Timelines: 保留默认拖拽状态初始化 (v466 断言兼容)');
}

console.log('== B) 纯函数');
{
  const res = await build({
    entryPoints: [path.join(root, 'verifier/v730/tests.ts')], bundle: true, format: 'esm', platform: 'node', write: false,
    alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log(failures ? `\nVERIFIER_V730_FAILED: ${failures} 处失败` : '\nVERIFIER_V730_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
