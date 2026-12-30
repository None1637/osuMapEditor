// v663: 目标歌曲初测：原 BPM 管线 + 配套物件 legacyResidual；只读工作区副本。
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { detectBpm, extractConstantTempo } from '../../src/osu/bpmDetect';
import { computeLegacyResiduals } from '../../src/osu/legacyResidual';
import { parseOsu } from '../../src/osu/parser';

const root = __dirname;
const meta = JSON.parse(readFileSync(join(root, 'decoded', 'meta.json'), 'utf8'));
const channels: Float32Array[] = [];
for (let channel = 0; channel < meta.numberOfChannels; channel++) {
  const raw = readFileSync(join(root, 'decoded', `ch${channel}.f32`));
  channels.push(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
}
const buf = {
  sampleRate: meta.sampleRate as number,
  numberOfChannels: meta.numberOfChannels as number,
  length: meta.length as number,
  getChannelData: (channel: number) => channels[channel],
};
const beatmap = parseOsu(readFileSync(join(root, 'source', 'suite-magic.osu'), 'utf8'));
const redlines = beatmap.timingPoints.filter(point => point.uninherited && point.beatLength > 0)
  .map(point => ({ timeMs: point.time, bpm: 60000 / point.beatLength, meter: point.meter }))
  .sort((a, b) => a.timeMs - b.timeMs);
console.log(`initial bpm detection: ${meta.durationMs.toFixed(3)} ms, ${redlines.length} candidate redlines, ${beatmap.hitObjects.length} objects`);
const detected = detectBpm(buf);
const constant = extractConstantTempo(detected);
console.log(`initial bpm done: ${detected.beats.length} beats, ${detected.segments.length} segments`);
const residuals = computeLegacyResiduals(buf, {
  hitTimesMs: beatmap.hitObjects.map(object => object.time),
  redlines: redlines.map(({ timeMs, bpm }) => ({ timeMs, bpm })),
});
console.log(`legacy residual done: ${residuals.length}/${beatmap.hitObjects.length} candidates`);

function quantile(values: number[], q: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), position = (sorted.length - 1) * q;
  const low = Math.floor(position), fraction = position - low;
  return sorted[low] * (1 - fraction) + sorted[Math.min(low + 1, sorted.length - 1)] * fraction;
}
function stats(values: number[]) {
  const absolute = values.map(Math.abs);
  return {
    count: values.length,
    medianMs: quantile(values, 0.5),
    meanMs: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
    medianAbsMs: quantile(absolute, 0.5),
    p90AbsMs: quantile(absolute, 0.9),
    minMs: values.length ? Math.min(...values) : null,
    maxMs: values.length ? Math.max(...values) : null,
  };
}
let redlineIndex = 0;
const groups = redlines.map(() => [] as number[]);
for (const residual of residuals) {
  while (redlineIndex + 1 < redlines.length && residual.timeMs >= redlines[redlineIndex + 1].timeMs) redlineIndex++;
  if (residual.timeMs >= redlines[redlineIndex].timeMs) groups[redlineIndex].push(residual.residualMs);
}
const perRedline = redlines.map((line, index) => {
  const endMs = index + 1 < redlines.length ? redlines[index + 1].timeMs : meta.durationMs;
  return { index, ...line, endMs, durationMs: endMs - line.timeMs, ...stats(groups[index]) };
});
const output = {
  version: 'v663-initial-v1',
  audio: meta,
  map: { redlineCount: redlines.length, objectCount: beatmap.hitObjects.length },
  detected: { beats: detected.beats, segments: detected.segments, constant },
  residualOverall: stats(residuals.map(residual => residual.residualMs)),
  residuals,
  perRedline,
};
writeFileSync(join(root, 'initial-result.json'), JSON.stringify(output, null, 2));
console.log(JSON.stringify({ residualOverall: output.residualOverall, constant }, null, 2));
console.log('V663_INITIAL_ANALYSIS_WRITTEN');
