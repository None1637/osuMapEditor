// v716 纯函数断言: AiMod 报告 (对齐/背景/音频/预览点/打击音效) + 时间格式
import { buildAiModReport, formatAiModTime } from '../../src/osu/aiMod';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/model';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (s: string) => console.log('== ' + s);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const tp = (time: number, beatLength: number, uninherited = true): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited, effects: 0,
});
const mkSlider = (id: number, time: number, length: number, slides = 1, edgeSoundsRaw?: string) => ({
  id, type: 'slider', x: 100, y: 100, time, curveType: 'L', curvePoints: [{ x: 400, y: 100 }], length, slides,
  newCombo: false, comboSkip: 0, hitSound: 0, edgeSoundsRaw,
} as HitObject);
const mkCircle = (id: number, time: number, hitSound = 0) => ({
  id, type: 'circle', x: 100, y: 100, time, newCombo: false, comboSkip: 0, hitSound,
} as HitObject);
const mkSpinner = (id: number, time: number, endTime: number) => ({
  id, type: 'spinner', x: 100, y: 100, time, endTime, newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkBm = (timingPoints: TimingPoint[], hitObjects: HitObject[], opt: { background?: string; previewTime?: number } = {}): Beatmap => ({
  formatVersion: 14,
  timingPoints, hitObjects,
  difficulty: { hp: 5, cs: 4, od: 5, ar: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 0.8, beatDivisor: 16, gridSize: 32, timelineZoom: 3.8, bookmarks: [] },
  general: {
    audioFilename: 'audio.mp3', audioLeadIn: 0, previewTime: opt.previewTime ?? -1, countdown: 0, sampleSet: 'Soft',
    stackLeniency: 0.7, mode: 0, letterboxInBreaks: 0, widescreenStoryboard: 0, background: opt.background ?? '',
  },
  metadata: {
    title: 'AiMod', titleUnicode: 'AiMod', artist: 'a', artistUnicode: 'a', creator: 'c', version: 'v716', source: '', tags: '',
    beatmapID: '1', beatmapSetID: '1',
  },
  colors: { combos: [], sliderBorder: '', sliderTrackOverride: '' },
});
const keys = (r: ReturnType<typeof buildAiModReport>) => r.issues.map(i => i.textKey);
const countKey = (r: ReturnType<typeof buildAiModReport>, k: string) => r.issues.filter(i => i.textKey === k).length;

section('v716: 对齐/背景/音频/预览点/打击音效 问题与分类计数');
{
  const bm = mkBm([tp(0, 480), tp(100, -50, false)], [
    mkCircle(716001, 1003), mkSlider(716002, 1016, 300), mkSpinner(716003, 1998, 3001),
  ]);
  const r = buildAiModReport(bm, 16, 3001 + 60001);
  // v718: 滑条尾 1530.2857 按 stable 整数毫秒 (floor=1530) 视为对齐, 对齐警告由 5 降到 4
  assert(r.issues.length === 8 && r.counts.all === 8, `共 8 条问题 (实际 ${r.issues.length})`);
  assert(r.counts.compose === 4 && r.counts.design === 1 && r.counts.timing === 2 && r.counts.meta === 0 && r.counts.mapset === 1,
    `分类计数: ${JSON.stringify(r.counts)}`);
  assert(r.errors === 2 && r.warnings === 6, `错误 2 / 警告 6 (实际 ${r.errors}/${r.warnings})`);
  assert(countKey(r, 'aiMod.issue_object_unsnapped') === 3 && countKey(r, 'aiMod.issue_slider_tail') === 0
    && countKey(r, 'aiMod.issue_spinner_end') === 1, '对齐问题: 3 个起点 + 1 个滑条尾 + 1 个转盘终点');
  assert(countKey(r, 'aiMod.issue_no_background') === 1 && countKey(r, 'aiMod.issue_audio_long') === 1
    && countKey(r, 'aiMod.issue_no_preview') === 1 && countKey(r, 'aiMod.issue_no_hitsounds') === 1,
    '背景/音频/预览点/打击音效各 1 条');
  assert(r.issues[0]!.severity === 'error' && r.issues[1]!.severity === 'error' && r.issues[0]!.category === 'design'
    && r.issues[1]!.category === 'mapset', '排序: 错误先于警告 (Design, Mapset)');
  const starts = r.issues.filter(i => i.textKey === 'aiMod.issue_object_unsnapped');
  assert(near(starts[0]!.time!, 1003) && near(starts[1]!.time!, 1016) && near(starts[2]!.time!, 1998),
    `起点问题时间: ${starts.map(i => i.time).join(', ')}`);
  assert(!r.issues.some(i => i.textKey === 'aiMod.issue_slider_tail'), '滑条尾 1530.2857 在 stable 整数毫秒口径下视为对齐');
  const spindle = r.issues.find(i => i.textKey === 'aiMod.issue_spinner_end')!;
  assert(near(spindle.time!, 3001) && spindle.objectId === 716003, `转盘终点问题: time=${spindle.time}`);
  assert(r.issues.every(i => i.id && i.fallback), '每条问题有 id 与英文回退文本');
}

section('v716: 修正背景/预览点/打击音效后错误清零; 对齐警告保留');
{
  const bm = mkBm([tp(0, 480), tp(100, -50, false)], [
    mkCircle(716011, 1003, 2), mkSlider(716012, 1016, 300), mkSpinner(716013, 1998, 3001),
  ], { background: 'bg.jpg', previewTime: 1234 });
  const r = buildAiModReport(bm, 16, 3001 + 60000);
  assert(r.issues.length === 4 && r.counts.compose === 4 && r.errors === 0 && r.warnings === 4,
    `只余 4 条对齐警告: ${JSON.stringify({ n: r.issues.length, counts: r.counts, warnings: r.warnings, errors: r.errors })}`);
  assert(r.counts.design === 0 && r.counts.timing === 0 && r.counts.mapset === 0, '背景/预览点/打击音效问题消失 (音频差 = 60000 不触发)');
  const r2 = buildAiModReport(bm, 16, 3001 + 60001);
  assert(countKey(r2, 'aiMod.issue_audio_long') === 1 && r2.counts.timing === 1, '音频比谱面长 60001ms 触发过长警告');
}

section('v716: 滑条端点打击音效也算有 hitsound');
{
  const bm = mkBm([tp(0, 480)], [mkSlider(716021, 0, 280, 1, '0|4')], { background: 'bg.jpg', previewTime: 0 });
  const r = buildAiModReport(bm, 16, 0);
  assert(countKey(r, 'aiMod.issue_no_hitsounds') === 0 && r.counts.mapset === 0, '滑条尾 edgeSound finish (bit 4) 抑制无 hitsound 错误');
  const bm2 = mkBm([tp(0, 480)], [mkSlider(716022, 0, 280, 1, '0|0')], { background: 'bg.jpg', previewTime: 0 });
  const r2 = buildAiModReport(bm2, 16, 0);
  assert(countKey(r2, 'aiMod.issue_no_hitsounds') === 1 && r2.errors === 1, '只有 normal 位时仍报告无 hitsound 错误');
}

section('v716: 空谱面报告无物件; hitsound/音频检查跳过');
{
  const bm = mkBm([], [], { background: 'bg.jpg', previewTime: 0 });
  const r = buildAiModReport(bm, 16, 100000);
  assert(r.issues.length === 1 && r.issues[0]!.textKey === 'aiMod.issue_no_objects' && r.issues[0]!.severity === 'error'
    && r.counts.compose === 1 && r.errors === 1 && r.warnings === 0,
    `空谱面仅一条 no objects 错误: ${JSON.stringify(keys(r))}`);
}

section('v716: 时间链接格式 mm:ss:mmm');
{
  assert(formatAiModTime(0) === '00:00:000', '0 → 00:00:000');
  assert(formatAiModTime(35319) === '00:35:319', '35319 → 00:35:319');
  assert(formatAiModTime(83123) === '01:23:123', '83123 → 01:23:123');
  assert(formatAiModTime(-50) === '00:00:000', '负时间钳到 00:00:000');
  assert(formatAiModTime(3600123) === '60:00:123', '3600123 → 60:00:123');
}

if (failures) { console.error(`\nV716_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV716_TESTS_PASSED');
