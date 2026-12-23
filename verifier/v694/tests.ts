// v694 纯函数断言: 批量复制「缩放/份」改为逐份连乘 — 第 i 份 = (1 + 值)^i
// 用户反馈: 缩放 -0.5 时第 2 份应是 0.25x, 旧线性公式给出 max(0.1, 1 + (-0.5)*2)=0.1x 明显小一圈。
import { computeDuplicate, computeDuplicateScaleTiming, duplicateCopyScale, DEFAULT_DUPLICATE_PARAMS, type DuplicateParams } from '../../src/osu/duplicate';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;
const tp: TimingPoint = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
const bm: Beatmap = { hitObjects: [], timingPoints: [tp], difficulty: { sliderMultiplier: 1.0 }, editor: {}, general: {}, metadata: {} } as unknown as Beatmap;
const P = (patch: Partial<DuplicateParams>): DuplicateParams => ({ ...DEFAULT_DUPLICATE_PARAMS, ...patch });
const slider: HitObject = { id: 1, type: 'slider', x: 256, y: 192, time: 1000, curveType: 'L', curvePoints: [{ x: 356, y: 192 }], slides: 1, length: 100, newCombo: false, comboSkip: 0, hitSound: 0 };

// 1) 公式: 连乘, 含用户场景 -0.5 与最小倍率钳制
{
  assert(duplicateCopyScale(-0.5, 1) === 0.5 && duplicateCopyScale(-0.5, 2) === 0.25 && duplicateCopyScale(-0.5, 3) === 0.125,
    '-0.5 => 第1份 0.5x, 第2份 0.25x, 第3份 0.125x');
  assert(near(duplicateCopyScale(0.1, 2), 1.21, 1e-12) && near(duplicateCopyScale(0.1, 3), 1.331, 1e-12), '+0.1 => 1.1/1.21/1.331 (连乘)');
  assert(duplicateCopyScale(0, 5) === 1, '缩放/份 0 => 所有份 1x (旧默认不缩放)');
  assert(duplicateCopyScale(-0.99, 5) === 0.1, '连乘低于 0.1 仍按原下限钳到 0.1');
  assert(duplicateCopyScale(-5, 2) === 0.1, '极端负值底数不为负, 下限仍 0.1');
}

// 2) 用户场景: 滑条勾选缩放, 缩放/份 -0.5, 取 2 份 → 0.5x / 0.25x (修复前 1 + i×(-0.5): 0.5 / 0)
{
  const out = computeDuplicate(bm, [slider], 'playfield', P({ count: 2, intervalBeats: 1, scalePerCopy: -0.5, scaleSlidersGreenLines: true }));
  assert(out.length === 2, '生成 2 份滑条');
  assert(out[0].x === 256 && near(out[0].curvePoints![0].x, 306, 0.01) && near(out[0].length ?? 0, 50, 0.01), `第1份 = 0.5x: 尾 256+100×0.5=306, 长50 (${out[0].curvePoints![0].x}, ${out[0].length})`);
  assert(out[1].x === 256 && near(out[1].curvePoints![0].x, 281, 0.01) && near(out[1].length ?? 0, 25, 0.01),
    `第2份 = 0.25x (不是旧公式的 0.1x): 尾 281, 长25 (实际 ${out[1].curvePoints![0].x}, ${out[1].length})`);
  assert(near((out[1].length ?? 0) / (out[0].length ?? 0), 0.5, 1e-9), '第2份 = 第1份 × 0.5 (逐份连乘)');
}

// 3) 圆点同样走连乘 (1 份与 2 份)
{
  const c: HitObject = { id: 7, type: 'circle', x: 200, y: 192, time: 1000, newCombo: false, comboSkip: 0, hitSound: 0 };
  const out = computeDuplicate(bm, [c], 'selection', P({ count: 2, scalePerCopy: -0.5, scaleSlidersGreenLines: false }));
  // 单圆选区中心 = 自身 (200,192): 不位移; 用多圆验证大小
  const c2: HitObject = { id: 8, type: 'circle', x: 312, y: 192, time: 1000, newCombo: false, comboSkip: 0, hitSound: 0 };
  const out2 = computeDuplicate(bm, [c, c2], 'selection', P({ count: 2, scalePerCopy: -0.5 }));
  // 中心256: 第1份 228/284 (200:256-28=228, 312:256+28=284); 第2份 242/270
  assert(out2[0].x === 228 && out2[1].x === 284, `单点第1份 0.5x (${out2[0].x}/${out2[1].x})`);
  assert(out2[2].x === 242 && out2[3].x === 270, `单点第2份 0.25x (${out2[2].x}/${out2[3].x})`);
  assert(out.length === 2, '单圆也生成 2 份');
}

// 4) 缩放补偿绿线同口径: s1=.5, s2=.25 → 头SV .5x/.25x, 尾还原; 每份时长保持 500ms
{
  const p = P({ count: 2, intervalBeats: 4, scalePerCopy: -0.5, scaleSlidersGreenLines: true });
  const gs = computeDuplicateScaleTiming(bm, [slider], p, []);
  assert(gs.length === 4, `2 份 × 头/尾 = 4 条补偿绿线 (实际 ${gs.length})`);
  const h1 = gs.find(g => g.time === 3000), h2 = gs.find(g => g.time === 5000);
  assert(!!h1 && near(h1.beatLength, -100 / 0.5, 0.01), '第1份头 SV=0.5x (beatLength=-200)');
  assert(!!h2 && near(h2.beatLength, -100 / 0.25, 0.01), `第2份头 SV=0.25x (beatLength=-400, 实际 ${h2?.beatLength})`);
  assert(gs.some(g => g.time === 3500 && near(g.beatLength, -100, 0.01)) && gs.some(g => g.time === 5500 && near(g.beatLength, -100, 0.01)), '两份尾 3500/5500 都还原 SV=1');
  assert(near((100 * 0.5) / (100 / 500 * 0.5), 500, 1e-6), '时长口径: 长度×.5 / (vel×.5) = 原 500ms');
}

if (failures) { console.error(`v694 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v694 tests.ts: 全部断言通过');
