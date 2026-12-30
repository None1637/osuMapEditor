// v663: 导出 legacyResidual 的全曲延迟与各红线相位，统一绝对 onset 与校正后残差的比较口径。
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fft, hannWindow } from '../../src/osu/fft';
import { parseOsu } from '../../src/osu/parser';

const root = __dirname;
const WIN = 256, HOP = 11, PHASE_MIN = -30, PHASE_STEP = 0.5;
const TRANSITION_PENALTY = 0.0005;
type Fold = 'all' | 'even' | 'odd';
interface RedLine { timeMs: number; endMs: number; durationMs: number; bpm: number; beatLength: number }
interface Hit { timeMs: number; region: 'dense' | 'stable'; index: number }
interface Envelope { env: Float32Array; hopMs: number; biasMs: number }
interface Emission { scores: Float64Array; support: number; durationMs: number }

const meta = JSON.parse(readFileSync(join(root, 'decoded', 'meta.json'), 'utf8'));
const mono = new Float32Array(meta.length);
for (let channel = 0; channel < meta.numberOfChannels; channel++) {
  const raw = readFileSync(join(root, 'decoded', `ch${channel}.f32`));
  const data = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  for (let i = 0; i < mono.length; i++) mono[i] += data[i] / meta.numberOfChannels;
}
function normalize(raw: Float32Array, hopMs: number): Float32Array {
  const width = Math.max(1, Math.round(1000 / hopMs)), output = new Float32Array(raw.length), queue: number[] = [];
  let running = 0, maximum = 0;
  for (let i = 0; i < raw.length; i++) {
    queue.push(raw[i]); running += raw[i];
    if (queue.length > width) running -= queue.shift()!;
    const value = Math.max(0, raw[i] - 0.7 * running / queue.length);
    output[i] = value; maximum = Math.max(maximum, value);
  }
  if (maximum > 0) for (let i = 0; i < output.length; i++) output[i] /= maximum;
  return output;
}
function multiBand(samples: Float32Array, sampleRate: number): Envelope[] {
  const frames = Math.max(0, Math.floor((samples.length - WIN) / HOP) + 1);
  const raw = Array.from({ length: 4 }, () => new Float32Array(frames));
  const hann = hannWindow(WIN), re = new Float32Array(WIN), im = new Float32Array(WIN);
  let previous: Float32Array | null = null;
  for (let frame = 0; frame < frames; frame++) {
    const offset = frame * HOP;
    for (let i = 0; i < WIN; i++) { re[i] = samples[offset + i] * hann[i]; im[i] = 0; }
    fft(re, im);
    const magnitude = new Float32Array(WIN / 2);
    for (let bin = 0; bin < magnitude.length; bin++) magnitude[bin] = Math.log1p(100 * Math.hypot(re[bin], im[bin]) / (1 + bin / 24));
    if (previous !== null) {
      const sums = [0, 0, 0, 0];
      for (let bin = 0; bin < magnitude.length; bin++) {
        const difference = Math.max(0, magnitude[bin] - previous[bin]);
        sums[0] += difference;
        if (bin >= 1 && bin <= 8) sums[1] += difference;
        if (bin >= 9 && bin <= 32) sums[2] += difference;
        if (bin >= 33) sums[3] += difference;
      }
      for (let band = 0; band < 4; band++) raw[band][frame] = sums[band];
    }
    previous = magnitude;
  }
  const hopMs = HOP / sampleRate * 1000, biasMs = 3 * WIN / 4 / sampleRate * 1000;
  return raw.map((_, index) => ({ env: normalize(raw[index], hopMs), hopMs, biasMs }));
}
function sample(envelope: Envelope, timeMs: number): number {
  const position = (timeMs - envelope.biasMs) / envelope.hopMs, left = Math.floor(position);
  if (left < 0 || left + 1 >= envelope.env.length) return 0;
  const fraction = position - left;
  return envelope.env[left] * (1 - fraction) + envelope.env[left + 1] * fraction;
}
const beatmap = parseOsu(readFileSync(join(root, 'source', 'suite-magic.osu'), 'utf8'));
const redlines: RedLine[] = beatmap.timingPoints.filter(point => point.uninherited && point.beatLength > 0)
  .sort((a, b) => a.time - b.time)
  .map((point, index, all) => {
    const endMs = index + 1 < all.length ? all[index + 1].time : meta.durationMs;
    return { timeMs: point.time, endMs, durationMs: Math.max(0, Math.min(endMs, meta.durationMs) - Math.max(0, point.time)), bpm: 60000 / point.beatLength, beatLength: point.beatLength };
  });
const hits: Hit[] = [...new Set(beatmap.hitObjects.map(object => Math.round(object.time)))].sort((a, b) => a - b).map((timeMs, index) => {
  let active: RedLine | null = null;
  for (const line of redlines) { if (line.timeMs > timeMs) break; active = line; }
  return { timeMs, region: (active?.durationMs ?? Infinity) <= 1200 ? 'dense' : 'stable', index };
});
const envelopes = multiBand(mono, meta.sampleRate), full = envelopes[0];
const calibration = hits.filter(hit => hit.region === 'stable' && hit.timeMs >= 1000 && hit.timeMs <= meta.durationMs - 1000).map(hit => hit.timeMs);
let bestDelay = { delayMs: 0, score: -Infinity };
for (let delay = -60; delay <= 60.0001; delay += 0.25) {
  let score = 0;
  for (const hit of calibration) score += sample(full, hit + delay);
  score = calibration.length ? score / calibration.length : 0;
  if (score > bestDelay.score) bestDelay = { delayMs: delay, score };
}
const globalDelay = bestDelay.delayMs;
function emissions(fold: Fold): Emission[] {
  return redlines.map(redline => {
    const indices = hits.flatMap(hit => hit.timeMs >= redline.timeMs && hit.timeMs < redline.endMs && (fold === 'all' || (fold === 'even' ? hit.index % 2 === 0 : hit.index % 2 === 1)) ? [hit.index] : []);
    const scores = new Float64Array(121);
    for (let shiftIndex = 0; shiftIndex < scores.length; shiftIndex++) {
      const shift = PHASE_MIN + shiftIndex * PHASE_STEP;
      const noteScores = indices.map(index => {
        const bandScores = envelopes.map(envelope => sample(envelope, hits[index].timeMs + globalDelay + shift)).sort((a, b) => b - a);
        return (bandScores[0] + bandScores[1]) / 2;
      }).sort((a, b) => b - a);
      const keep = Math.max(1, Math.round(noteScores.length * 0.8));
      scores[shiftIndex] = indices.length ? noteScores.slice(0, keep).reduce((sum, value) => sum + value, 0) / keep : 0;
    }
    return { scores, support: indices.length, durationMs: redline.durationMs };
  });
}
function dynamicPhases(emission: Emission[]): number[] {
  const count = 121, costs = emission.map(() => new Float64Array(count)), back = emission.map(() => new Int32Array(count));
  for (let i = 0; i < count; i++) costs[0][i] = emission[0].support ? -emission[0].scores[i] : 0;
  for (let segment = 1; segment < emission.length; segment++) {
    const penalty = emission[segment - 1].durationMs <= 1200 && emission[segment].durationMs <= 1200 ? TRANSITION_PENALTY : 0;
    for (let current = 0; current < count; current++) {
      const phase = PHASE_MIN + current * PHASE_STEP;
      let best = Infinity, bestPrevious = 0;
      for (let previous = 0; previous < count; previous++) {
        const previousPhase = PHASE_MIN + previous * PHASE_STEP, cost = costs[segment - 1][previous] + penalty * (phase - previousPhase) ** 2;
        if (cost < best) { best = cost; bestPrevious = previous; }
      }
      costs[segment][current] = best - (emission[segment].support ? emission[segment].scores[current] : 0);
      back[segment][current] = bestPrevious;
    }
  }
  let state = 0;
  for (let i = 1; i < count; i++) if (costs[costs.length - 1][i] < costs[costs.length - 1][state]) state = i;
  const phases = new Array(emission.length).fill(0);
  for (let segment = emission.length - 1; segment >= 0; segment--) { phases[segment] = PHASE_MIN + state * PHASE_STEP; state = back[segment][state]; }
  return phases;
}
const phases = { all: dynamicPhases(emissions('all')), even: dynamicPhases(emissions('even')), odd: dynamicPhases(emissions('odd')) };
writeFileSync(join(root, 'phase-diagnostics.json'), JSON.stringify({ version: 'v663-phase-diagnostics-v1', globalDelayMs: globalDelay, globalDelayScore: bestDelay.score, calibrationHitCount: calibration.length, phases }, null, 2));
const bandOnsets = envelopes.map((envelope, bandIndex) => {
  const radius = Math.round(5 / envelope.hopMs), peaks: { timeMs: number; strength: number }[] = [];
  for (let i = 1; i + 1 < envelope.env.length; i++) {
    const center = envelope.env[i];
    if (center < 0.02) continue;
    let maximum = true;
    for (let j = Math.max(0, i - radius); j <= Math.min(envelope.env.length - 1, i + radius); j++) {
      if (envelope.env[j] > center || (envelope.env[j] === center && j < i)) { maximum = false; break; }
    }
    if (!maximum) continue;
    const left = envelope.env[i - 1], right = envelope.env[i + 1], denominator = left - 2 * center + right;
    const delta = Math.abs(denominator) > 1e-12 ? Math.max(-1, Math.min(1, 0.5 * (left - right) / denominator)) : 0;
    peaks.push({ timeMs: (i + delta) * envelope.hopMs + envelope.biasMs, strength: center });
  }
  return { name: ['full', 'low', 'mid', 'high'][bandIndex], hopMs: envelope.hopMs, biasMs: envelope.biasMs, peaks };
});
writeFileSync(join(root, 'band-onsets.json'), JSON.stringify({ version: 'v663-multiband-onsets-v1', bands: bandOnsets }, null, 2));
console.log(JSON.stringify({ globalDelayMs: globalDelay, calibrationHitCount: calibration.length, bandPeaks: bandOnsets.map(band => [band.name, band.peaks.length]) }));
console.log('V663_PHASE_DIAGNOSTICS_WRITTEN');
