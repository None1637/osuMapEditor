// v670: 验证后续段诊断、主候选草稿和听辨材料；禁止把PROVISIONAL当成最终结果。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const app = resolve(root, '../..');
const scripts = ['later-model-score.py', 'later-residual-refine.py', 'later-leading-candidate.py'];
for (const script of scripts) {
  const result = spawnSync('python', [resolve(root, script)], { cwd: app, encoding: 'utf8' });
  assert.equal(result.status, 0, `${script} failed:\n${result.stdout}\n${result.stderr}`);
  const source = readFileSync(resolve(root, script), 'utf8');
  assert.match(source, /# v670:/);
  assert.ok(!source.includes('.osu') && !source.includes('Songs'));
}
const json = (name) => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
const scores = json('later-model-score.json');
assert.equal(scores.summary.status, 'diagnostic_only_no_automatic_timing_selection');
assert.equal(Object.keys(scores.models).length, 11);
assert.ok(scores.models.integer162_fixed21649);
assert.ok(scores.models.fixed178_candidate2Phase);
const refined = json('later-residual-refine.json');
const leadingRow = refined.models.candidate3;
assert.equal(leadingRow.finalMatchCount, 17);
assert.equal(leadingRow.finalResiduals.within3, 13);
assert.equal(leadingRow.finalResiduals.within6, 17);
assert.ok(leadingRow.finalResiduals.p90AbsMs < 4);
assert.ok(Math.abs(leadingRow.refined.bpm - 194.4647498255197) < 1e-9);
assert.ok(Math.abs(leadingRow.refined.offsetMs - 21763.00296928225) < 1e-6);
const leading = json('later-leading-candidate.json');
assert.equal(leading.summary.status, 'leading_candidate_requires_listening_confirmation');
assert.equal(leading.summary.leadingRoundedOffsetMs, 21763);
assert.ok(Math.abs(leading.summary.leadingBeatLengthMs - 308.5392085395117) < 1e-9);
assert.equal(leading.models.leadingRefined.low.within6, 17);
assert.equal(leading.models.integer194.low.within6, 16);
assert.equal(leading.models.integer195.low.within6, 15);
const timing = readFileSync(resolve(root, 'later-timing-PROVISIONAL.txt'), 'utf8');
assert.match(timing, /PROVISIONAL/);
const points = timing.split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
assert.equal(points.length, 2);
assert.equal(Number(points[0].split(',')[0]), 2098);
assert.equal(Number(points[1].split(',')[0]), 21763);
assert.ok(Math.abs(60000 / Number(points[1].split(',')[1]) - leading.summary.leading.bpm) < 1e-8);
for (const bpm of ['194.46475', '194.5', '178.12', '162.425']) {
  const path = resolve(root, `review-clips/candidate-${bpm}-21.649-27.042.wav`);
  assert.ok(existsSync(path));
  assert.ok(statSync(path).size > 400000);
  const data = readFileSync(path);
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.toString('ascii', 8, 12), 'WAVE');
}
for (const image of ['later-model-grid.png', 'later-residual-refine.png']) {
  assert.ok(statSync(resolve(root, image)).size > 100000);
}
console.log('V670_CHECK_PASSED leading=194.464749826 offset=21763ms low=13/17@3ms,17/17@6ms status=PROVISIONAL clips=4');
