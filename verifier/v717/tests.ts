// v717 纯函数断言: 星数计算安全边界 — 极端 slider repeats / length / BPM 不进入星数算法
import { computeStarRating } from '../../src/osu/starRating';
import { isStarRatingSafe, computeStarRatingSafe, computeStarRatingFromText } from '../../src/osu/starRatingSafe';
import { serializeOsu } from '../../src/osu/parser';
import { parseIndexEntry } from '../../src/osu/libraryIndex';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/model';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (s: string) => console.log('== ' + s);
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

const tp = (time: number, beatLength: number, uninherited = true): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited, effects: 0,
});
const mkSlider = (id: number, time: number, length: number, slides = 1) => ({
  id, type: 'slider', x: 100, y: 100, time, curveType: 'L', curvePoints: [{ x: 300, y: 100 }], length, slides,
  newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkCircle = (id: number, time: number) => ({
  id, type: 'circle', x: 100, y: 100, time, newCombo: false, comboSkip: 0, hitSound: 0,
} as HitObject);
const mkBm = (timingPoints: TimingPoint[], hitObjects: HitObject[]): Beatmap => ({
  formatVersion: 14,
  timingPoints, hitObjects,
  difficulty: { hp: 5, cs: 4, od: 5, ar: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: { distanceSpacing: 0.8, beatDivisor: 4, gridSize: 32, timelineZoom: 3.8, bookmarks: [] },
  general: {
    audioFilename: 'audio.mp3', audioLeadIn: 0, previewTime: 0, countdown: 0, sampleSet: 'Soft', stackLeniency: 0.7,
    mode: 0, letterboxInBreaks: 0, widescreenStoryboard: 0, background: '',
  },
  metadata: {
    title: 'Star Guard', titleUnicode: 'Star Guard', artist: 'a', artistUnicode: 'a', creator: 'c', version: 'v717',
    source: '', tags: '', beatmapID: '1', beatmapSetID: '1',
  },
  colors: { combos: [], sliderBorder: '', sliderTrackOverride: '' },
});

section('v717: 正常谱面仍按原算法计算星数');
{
  const bm = mkBm([tp(0, 480)], [mkCircle(717001, 0), mkSlider(717002, 480, 280)]);
  assert(isStarRatingSafe(bm), '正常谱面判定为安全');
  const star = computeStarRating(bm);
  const safe = computeStarRatingSafe(bm);
  assert(Number.isFinite(star) && safe !== null && near(safe, star, 1e-12), `安全计算与直接计算一致: ${star} / ${safe}`);
  const fromText = computeStarRatingFromText(serializeOsu(bm));
  assert(fromText !== null && Number.isFinite(fromText), `曲线库文本入口正常: ${fromText}`);
}

section('v717: 极端 slider repeats / length 被拦截 (Culprate - Yin test4/test5/testrandom)');
{
  assert(!isStarRatingSafe(mkBm([tp(0, 480)], [mkSlider(717011, 0, 280, 8191)])), 'slides=8191 → 不安全');
  assert(!isStarRatingSafe(mkBm([tp(0, 480)], [mkSlider(717012, 0, 280, 9000)])), 'slides=9000 → 不安全');
  assert(!isStarRatingSafe(mkBm([tp(0, 480)], [mkSlider(717013, 0, 9e18, 1)])), 'length=9e18 → 不安全');
  assert(!isStarRatingSafe(mkBm([tp(0, 480)], [mkSlider(717014, 0, 1.38e190, 1)])), 'length=1.38e190 → 不安全');
  const bm = mkBm([tp(0, 480)], [mkSlider(717015, 0, 280, 8191)]);
  assert(computeStarRatingSafe(bm) === null, 'computeStarRatingSafe(极端) → null');
  assert(computeStarRatingFromText(serializeOsu(bm)) === null, '文本入口(极端) → null');
}

section('v717: 极端红线拍长/绿线 beatLength 被拦截');
{
  assert(!isStarRatingSafe(mkBm([tp(0, 256000)], [mkSlider(717021, 0, 280)])), '红线 beatLength=256000ms → 不安全');
  assert(!isStarRatingSafe(mkBm([tp(0, 6.50521e-15)], [mkSlider(717022, 0, 280)])), '红线 beatLength=6.5e-15ms → 不安全');
  assert(!isStarRatingSafe(mkBm([tp(0, 500), tp(500, 100, false)], [mkSlider(717023, 0, 280)])), '正数绿线 beatLength → 不安全');
  assert(isStarRatingSafe(mkBm([tp(0, 500), tp(500, -50, false)], [mkSlider(717024, 0, 280)])), '正常负绿线 (SV=2) 安全');
}

section('v717: 嵌套 tick/repeat 数量上限与对象数量上限');
{
  const manyNested = mkBm([tp(0, 500)], [mkSlider(717031, 0, 100000, 200)]);
  assert(!isStarRatingSafe(manyNested), '长滑条 200 段且 ticks 极多 → 不安全');
  const manyObjects = mkBm([tp(0, 480)], Array.from({ length: 50001 }, (_, i) => mkCircle(717100 + i, i * 1000)));
  assert(!isStarRatingSafe(manyObjects), '50001 个物件 → 不安全');
}

section('v717: 坏文本/空谱面安全返回');
{
  assert(computeStarRatingFromText('not an osu file') === null, '非法文本 → null');
  const empty = mkBm([], []);
  assert(isStarRatingSafe(empty) && computeStarRatingSafe(empty) === 0, '空谱面安全且星数 0');
}

section('v717: 索引元数据字段依然正确 (字符串脱离处理不破坏 Unicode)');
{
  const text = [
    'osu file format v14', '', '[General]', 'Mode:0', '',
    '[Metadata]', 'Title:コープスの心🎵', 'TitleUnicode:コープスの心🎵', 'Artist:-45', 'ArtistUnicode:-45',
    'Creator:None1637', 'Version:Extra', 'Tags:tag one tag two 日本語', 'Source:source x', 'BeatmapID:123', 'BeatmapSetID:-45', '',
    '[Difficulty]', 'HPDrainRate:4', 'CircleSize:4', 'OverallDifficulty:10', 'ApproachRate:10', 'SliderMultiplier:1.8', 'SliderTickRate:1',
  ].join('\n');
  const e = parseIndexEntry(text, 'dir', 'x.osu', 123, 456);
  assert(e.title === 'コープスの心🎵' && e.titleUnicode === 'コープスの心🎵', 'Title/TitleUnicode 保留 Unicode');
  assert(e.artist === '-45' && e.creator === 'None1637' && e.version === 'Extra', 'Artist/Creator/Version 正确');
  assert(e.tags === 'tag one tag two 日本語' && e.source === 'source x' && e.beatmapID === '123' && e.beatmapSetID === '-45', 'Tags/Source/ID 正确');
  assert(e.mode === 0 && e.ar === 10 && e.od === 10, 'Mode/AR/OD 数值正确');
  assert(e.size === 123 && e.lastModified === 456, 'size/lastModified 保留');
}

if (failures) { console.error(`\nV717_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV717_TESTS_PASSED');
