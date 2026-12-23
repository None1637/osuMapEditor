// v688 temporary benchmark (kept as measurement evidence; not a product file)
import { computeAnchorStamp, DEFAULT_ANCHOR_STAMP_PARAMS, defaultAnchorStampTemplate, type AnchorStampParams } from '../../src/osu/convert/anchorStamp';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

const tp: TimingPoint = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
const bm: Beatmap = { hitObjects: [], timingPoints: [tp], difficulty: { sliderMultiplier: 1.0 }, editor: {}, general: {}, metadata: {} } as unknown as Beatmap;

function makeMain(length: number): HitObject {
  return { id: 1, type: 'slider', x: 100, y: 192, time: 0, curveType: 'L', curvePoints: [{ x: 100 + length, y: 192 }], slides: 1, length, newCombo: false, comboSkip: 0, hitSound: 0 };
}
function mkParams(den: number, nums = 1): AnchorStampParams {
  return { ...DEFAULT_ANCHOR_STAMP_PARAMS, rules: [{ uid: 'r', priority: 1, template: defaultAnchorStampTemplate(), intervalNum: nums, intervalDen: den, offsetNum: 0, offsetDen: 4, eraseNum: 0, eraseDen: 32, rotate: 90 }] };
}

for (const [len, den] of [[300, 16], [500, 32], [500, 64], [1000, 128], [5000, 128], [2000, 64], [5000, 64]] as [number, number][]) {
  const p = mkParams(den);
  const t0 = performance.now();
  let r;
  try { r = computeAnchorStamp(bm, makeMain(len), p); } catch (e) { console.log(len, den, 'ERR', String(e)); continue; }
  const dt = performance.now() - t0;
  console.log(`len=${len} 1/${den}: ${dt.toFixed(1)}ms stamps=${r.stamps} cps=${r.object?.curvePoints?.length ?? -1} len=${Math.round(r.object?.length ?? 0)}`);
}
