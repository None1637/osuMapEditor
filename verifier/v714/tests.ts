// v714 纯函数断言:
//   物件起点吸附 1/48 后, 滑条头时刻上的绿线必须随头迁移;
//   否则头部左移会读取上一条绿线, 尾部目标多移一格, 旧绿线也会悬空/重复.
//   场景数值来自用户反馈的 Huddle [Castorice] (107515 的 6.10x 头绿线 + 107609 的 5.47x 头绿线).
import { analyzeAlignment, applyAlignment, sliderTailTime } from '../../src/osu/alignAll';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (s: string) => console.log('== ' + s);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const tp = (time: number, beatLength: number, uninherited = true): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited, effects: 0,
});
const mkSlider = (id: number, time: number, length: number, slides = 1) => ({
  id, type: 'slider', x: 100, y: 100, time, curvePoints: [{ x: 400, y: 100 }], curveType: 'L', length, slides,
  newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkBm = (timingPoints: TimingPoint[], hitObjects: HitObject[]): Beatmap => ({
  timingPoints, hitObjects,
  difficulty: { hp: 5, cs: 4, od: 5, ar: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 0.8, beatDivisor: 48, gridSize: 32, timelineZoom: 3.8, bookmarks: [] },
  general: { audioFilename: 'audio.mp3', previewTime: 0, background: '' },
  metadata: { title: 'Align', artist: 'a', creator: 'c', version: 'v714', source: '', tags: [] },
  colors: { combos: [] },
} as unknown as Beatmap);
const greens = (bm: Beatmap) => bm.timingPoints.filter(p => !p.uninherited);
const greenAt = (bm: Beatmap, time: number) => greens(bm).find(p => near(p.time, time, 1e-6));

section('v714: 滑条头绿线随头迁移; 尾部仍落在原刻度, 不被上一条绿线带偏');
{
  const bm = mkBm(
    [tp(80, 374.990625234369), tp(107327, -14.4619, false), tp(107515, -16.3991638629284, false), tp(107609, -18.269960283688, false)],
    [mkSlider(714001, 107327, 364), mkSlider(714002, 107515, 107), mkSlider(714003, 107609, 94)],
  );
  const s1 = bm.hitObjects[1]!;
  const s2 = bm.hitObjects[2]!;
  const before1 = sliderTailTime(bm, s1);
  const before2 = sliderTailTime(bm, s2);
  assert(near(before1, 107562, 1e-6) && near(before2, 107655, 1e-6),
    `吸附前自然尾 slider1=${before1.toFixed(4)} slider2=${before2.toFixed(4)}`);
  const r0 = analyzeAlignment(bm, 48);
  // v718: stable 整数毫秒 — 107327 已落 4816 类整数网格, 不再移动; 107515/107609 两处仍吸附
  assert(r0.objects === 2 && r0.sliders === 2 && !r0.aligned, `吸附前检测: ${JSON.stringify(r0)}`);

  const c = applyAlignment(bm, 48);
  assert(c.objects === 2 && c.sliders === 2 && c.greenLines === 2, `applyAlignment 计数: ${JSON.stringify(c)}`);
  assert(near(s1.time, 107514) && near(s2.time, 107608) && near(bm.hitObjects[0]!.time, 107327),
    `头部吸附到 1/48: slider1=${s1.time} slider2=${s2.time}`);
  assert(near(sliderTailTime(bm, s1), 107561) && near(sliderTailTime(bm, s2), 107655.43561410962, 1e-4),
    `尾部仍在该刻度: slider1=${sliderTailTime(bm, s1)} slider2=${sliderTailTime(bm, s2)}`);
  assert(!near(sliderTailTime(bm, s1), 107553.87565310864, 1e-3),
    '尾部没有被上一条 SV 6.91x 带偏一格 (旧错误值 107553.875653)');
  assert(greenAt(bm, 107515) === undefined && greenAt(bm, 107609) === undefined && greenAt(bm, 107327) !== undefined,
    '移动头部的旧绿线不再残留; 未移动的 107327 滑条绿线仍在');
  const g1 = greenAt(bm, 107514);
  const g2 = greenAt(bm, 107608);
  const g3 = greenAt(bm, 107327);
  assert(!!g1 && !!g2 && !!g3, `新头时刻各保留一条绿线 (${greens(bm).map(p => p.time.toFixed(3)).join(', ')})`);
  assert(!!g1 && near(g1.beatLength, -16.3991638629284, 1e-8), `6.10x 头绿线 SV 迁移到新头: ${g1?.beatLength}`);
  assert(!!g2 && near(g2.beatLength, -18.840147517720226, 1e-8), `5.47x 头绿线 SV 按新头微调: ${g2?.beatLength}`);
  assert(!!g3 && near(g3.beatLength, -14.455776923073769, 1e-8), `6.91x 滑条尾对齐更新 SV: ${g3?.beatLength}`);
  assert(greens(bm).length === 3 && near(bm.timingPoints.find(p => p.uninherited)!.time, 80), '只迁移绿线; 红线 80 未移动');
  assert(analyzeAlignment(bm, 48).aligned, '执行后检测 aligned=true');
  const snap = JSON.stringify(bm.timingPoints.map(p => [p.time, p.beatLength]).concat(bm.hitObjects.map(o => [o.time, o.length] as never)));
  const c2 = applyAlignment(bm, 48);
  assert(c2.objects === 0 && c2.sliders === 0 && c2.greenLines === 0 && JSON.stringify(bm.timingPoints.map(p => [p.time, p.beatLength]).concat(bm.hitObjects.map(o => [o.time, o.length] as never))) === snap,
    '重复执行不再改头/尾/绿线 (幂等)');
}

section('v714: 头部向右吸附时, 头时刻绿线同样随头迁移到新时刻');
{
  const bm = mkBm([tp(0, 480), tp(1016, -50, false)], [mkSlider(714011, 1016, 300)]);
  const tailBefore = sliderTailTime(bm, bm.hitObjects[0]!);
  const c = applyAlignment(bm, 16);
  const o = bm.hitObjects[0]!;
  assert(near(o.time, 1020) && near(tailBefore, 1530.2857142857142), `头部 1016→1020, 旧尾 ${tailBefore.toFixed(4)}`);
  assert(near(sliderTailTime(bm, o), 1530), `尾部对齐 1/16 网格 1530 (实际 ${sliderTailTime(bm, o)})`);
  assert(greens(bm).length === 1 && near(greens(bm)[0]!.time, 1020) && near(greens(bm)[0]!.beatLength, -49.5833333333333, 1e-8),
    `绿线从 1016 迁到 1020 并更新 SV: ${JSON.stringify(greens(bm)[0])}`);
  assert(c.objects === 1 && c.sliders === 1 && c.greenLines === 1 && analyzeAlignment(bm, 16).aligned, `计数与检测: ${JSON.stringify(c)}`);
}

section('v714: 头时刻无绿线时继承之前的 SV; 只在需要时于新头补绿线');
{
  const bm = mkBm([tp(0, 480), tp(100, -50, false)], [mkSlider(714021, 1016, 300)]);
  const before = greens(bm).map(p => [p.time, p.beatLength]);
  const c = applyAlignment(bm, 16);
  const o = bm.hitObjects[0]!;
  assert(near(o.time, 1020) && near(sliderTailTime(bm, o), 1530), `头部→1020 / 尾部→1530 (实际 ${o.time}/${sliderTailTime(bm, o)})`);
  assert(greens(bm).length === 2, `新增一条滑条头绿线 (现有 ${greens(bm).length})`);
  assert(near(greens(bm)[0]!.time, 100) && JSON.stringify([greens(bm)[0]!.time, greens(bm)[0]!.beatLength]) === JSON.stringify(before[0]),
    '之前 100 处的绿线不移动也不改 SV');
  const hg = greenAt(bm, 1020);
  assert(!!hg && near(hg.beatLength, -49.5833333333333, 1e-8) && greenAt(bm, 1016) === undefined,
    `新头绿线 beatLength=${hg?.beatLength}, 旧头 1016 无绿线`);
  assert(c.objects === 1 && c.sliders === 1 && c.greenLines === 1 && analyzeAlignment(bm, 16).aligned, `计数与检测: ${JSON.stringify(c)}`);
}

section('v714: 同刻多个滑条共用一条头绿线时只迁移一条, 不重复');
{
  const bm = mkBm([tp(0, 480), tp(1016, -100, false)], [mkSlider(714031, 1016, 280), mkSlider(714032, 1016, 140)]);
  const c = applyAlignment(bm, 16);
  assert(near(bm.hitObjects[0]!.time, 1020) && near(bm.hitObjects[1]!.time, 1020), '两个滑条头都→1020');
  assert(greens(bm).length === 1 && near(greens(bm)[0]!.time, 1020) && near(greens(bm)[0]!.beatLength, -100),
    `共用绿线仅一条, 迁移到 1020 且 SV 不变: ${JSON.stringify(greens(bm))}`);
  assert(near(sliderTailTime(bm, bm.hitObjects[0]!), 1980) && near(sliderTailTime(bm, bm.hitObjects[1]!), 1500),
    '两个滑条尾仍在 1/16 网格 1980 / 1500');
  assert(c.objects === 2 && c.sliders === 0 && c.greenLines === 0 && analyzeAlignment(bm, 16).aligned,
    `仅迁移绿线, 无需改 SV: ${JSON.stringify(c)}`);
}

if (failures) { console.error(`\nV714_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV714_TESTS_PASSED');
