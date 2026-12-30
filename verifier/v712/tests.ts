// v712 纯函数断言:
//   - 物件时间轴缩放: 上限 40 / 下限 0.25 / 等比曲线 / 首尾钳制
//   - 一键对齐新语义: 物件起点 1/48 / 滑条尾写绿线 SV / 不移动 timing 点 / 不改滑条长度
//   - 滑条节点音量读取物件 hitSample.volume
import { nextTimelineZoom, clampTimelineZoom, TL_ZOOM_MIN, TL_ZOOM_MAX, TL_ZOOM_SENSITIVITY } from '../../src/osu/timelineZoom';
import { analyzeAlignment, applyAlignment, OBJECT_ALIGN_DIVISOR, sliderTailTime } from '../../src/osu/alignAll';
import { parseOsu, type Beatmap, type HitObject, type TimingPoint } from '../../src/osu/parser';
import { planSliderSounds } from '../../src/osu/clock/hitSounds';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (s: string) => console.log('== ' + s);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const tp = (time: number, beatLength: number, uninherited = true): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited, effects: 0,
});
const mkBm = (timingPoints: TimingPoint[], hitObjects: HitObject[]): Beatmap => ({
  timingPoints, hitObjects,
  difficulty: { hp: 5, cs: 4, od: 5, ar: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 1, beatDivisor: 16, gridSize: 4, timelineZoom: 2, bookmarks: [] },
  metadata: {}, general: {},
} as unknown as Beatmap);
const slider = (id: number, time: number, length = 200) => ({
  id, type: 'slider', x: 100, y: 100, time, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], slides: 1, length,
  newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);

section('物件时间轴缩放: 上限 40 + 等比曲线');
{
  assert(TL_ZOOM_MIN === 0.25 && TL_ZOOM_MAX === 40, `范围 0.25..40 (实际 ${TL_ZOOM_MIN}..${TL_ZOOM_MAX})`);
  const ratio = Math.pow(TL_ZOOM_MAX / TL_ZOOM_MIN, TL_ZOOM_SENSITIVITY);
  assert(near(ratio, 1.1070, 1e-3), `每刻度倍率 ≈ 1.1070 (实际 ${ratio})`);
  assert(near(nextTimelineZoom(2, 1), 2 * ratio, 1e-9), '1 刻度放大 = 当前值 × 固定倍率 (等比)');
  assert(near(nextTimelineZoom(2, 2), 2 * ratio * ratio, 1e-9), '按钮 2 刻度 = 两次固定倍率 (曲线线性于对数空间)');
  assert(nextTimelineZoom(39.9, 1) === 40 && nextTimelineZoom(40, 1) === 40, '上限 40 钳制');
  assert(nextTimelineZoom(0.26, -1) === 0.25 && nextTimelineZoom(0.25, -1) === 0.25, '下限 0.25 钳制');
  assert(clampTimelineZoom(100) === 40 && clampTimelineZoom(0.01) === 0.25 && clampTimelineZoom(NaN) === 1,
    'Setup 输入钳制到 0.25..40, 非法值回 1');
  let z = 1;
  for (let i = 0; i < 80; i++) z = nextTimelineZoom(z, 1);
  assert(z === 40, `连续放大可达 40 (实际 ${z})`);
  let out = 40;
  for (let i = 0; i < 80; i++) out = nextTimelineZoom(out, -1);
  assert(out === 0.25, `连续缩小可达 0.25 (实际 ${out})`);
}

section('一键对齐 (v712): 已有绿线更新 SV, timing/长度不变');
{
  assert(OBJECT_ALIGN_DIVISOR === 48, '物件起点固定 1/48');
  const bm = mkBm([tp(0, 500), tp(1000, -100, false)], [slider(1, 1000, 200)]);
  const r = analyzeAlignment(bm, 16);
  assert(r.objects === 0 && r.spinnerEnds === 0 && r.sliders === 1 && !r.aligned, `检测滑条尾未对齐 (${JSON.stringify(r)})`);
  const c = applyAlignment(bm, 16);
  assert(c.objects === 0 && c.sliders === 1 && c.greenLines === 1, `执行计数 (${JSON.stringify(c)})`);
  assert(bm.timingPoints.length === 2 && near(bm.timingPoints[0]!.time, 0) && near(bm.timingPoints[1]!.time, 1000),
    '不新增重复绿线、不移动 timing 点');
  const g = bm.timingPoints.find(p => !p.uninherited)!;
  assert(near(g.beatLength, -100.625, 1e-6), `滑条头绿线更新为 beatLength=-100.625 (实际 ${g.beatLength})`);
  assert(near(bm.hitObjects[0]!.length!, 200), '滑条长度保持 200');
  assert(near(sliderTailTime(bm, bm.hitObjects[0]!), 1718.75), `滑条尾落到 1/16 网格 1718.75 (实际 ${sliderTailTime(bm, bm.hitObjects[0]!)})`);
  assert(analyzeAlignment(bm, 16).aligned, '执行后检测全部对齐');
}

section('一键对齐 (v712): 物件起点与节拍细分无关, 固定 1/48');
{
  const starts: number[] = [];
  for (const snap of [4, 12, 16]) {
    const bm = mkBm([tp(0, 500)], [{ id: 1, type: 'circle', x: 256, y: 192, time: 100, newCombo: false, comboSkip: 0, hitSound: 0 } as HitObject]);
    applyAlignment(bm, snap);
    starts.push(bm.hitObjects[0]!.time);
  }
  assert(starts.every(t => near(t, 104)), `1/4、1/12、1/16 下物件起点都对齐 1/48 → 104 (实际 ${starts.join(',')})`);
}

section('一键对齐 (v712): 同时刻多滑条共用一条绿线; 无法共用时不反复改写');
{
  // 长度 200 与 400 的尾部时长成 1:2, 同一 SV 可同时落到 1/16 网格
  const bm = mkBm([tp(0, 500), tp(1000, -100, false)], [slider(1, 1000, 200), slider(2, 1000, 400)]);
  const r = analyzeAlignment(bm, 16);
  assert(r.sliders === 2, `同刻 2 个滑条都计入未对齐 (实际 ${r.sliders})`);
  const c = applyAlignment(bm, 16);
  assert(c.sliders === 2 && c.greenLines === 1 && bm.timingPoints.length === 2, `只写 1 条绿线, 覆盖同刻 2 个滑条 (${JSON.stringify(c)})`);
  const g = bm.timingPoints.find(p => !p.uninherited)!;
  assert(near(g.beatLength, -100.625, 1e-6), `共同绿线 beatLength=-100.625 (实际 ${g.beatLength})`);
  assert(near(sliderTailTime(bm, bm.hitObjects[0]!), 1718.75) && near(sliderTailTime(bm, bm.hitObjects[1]!), 2437.5),
    `两条滑条尾同时对齐 (${sliderTailTime(bm, bm.hitObjects[0]!)}, ${sliderTailTime(bm, bm.hitObjects[1]!)})`);
  assert(analyzeAlignment(bm, 16).aligned, '同刻共用 SV 后组内全部对齐');

  // 长度 200 与 300: 不存在候选共同 SV; 整组跳过, 不反复改写
  const bm2 = mkBm([tp(0, 500), tp(1000, -100, false)], [slider(1, 1000, 200), slider(2, 1000, 300)]);
  const r2 = analyzeAlignment(bm2, 16);
  const c2 = applyAlignment(bm2, 16);
  assert(c2.sliders === 0 && c2.greenLines === 0 && near(bm2.timingPoints.find(p => !p.uninherited)!.beatLength, -100),
    `无法共用 SV 的组保持原样, 不写绿线 (${JSON.stringify(c2)})`);
  assert(r2.sliders === 0, '无法共用 SV 的组不显示为可对齐项 (避免按钮无法消失)');
}

section('滑条音量: hitSample.volume 覆盖 timing point volume');
{
  const text = [
    'osu file format v14', '', '[General]', 'SampleSet: Normal', '', '[Difficulty]',
    'CircleSize:4', 'ApproachRate:9', 'SliderMultiplier:1.4', '', '[TimingPoints]',
    '1000,500,4,1,0,80,1,0', '9000,-100,4,1,0,40,0,0', '', '[HitObjects]',
    '256,192,10000,2,0,B|356:192|356:192,1,140,,,0:0:0:60:',
  ].join('\n') + '\n';
  const bm = parseOsu(text);
  const plan = planSliderSounds(bm, bm.hitObjects[0]!);
  assert(plan.head.length > 0 && plan.head.every(h => h.volume === 60), `滑条头 volume 60 (实际 ${plan.head.map(h => h.volume)})`);
  assert(plan.edges.every(e => e.volume === 60), `滑条边缘 volume 60 (实际 ${plan.edges.map(e => e.volume)})`);
  assert(plan.slide?.volume === 60, `sliderslide volume 60 (实际 ${plan.slide?.volume})`);
}

if (failures) { console.error(`\nV712_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV712_TESTS_PASSED');
