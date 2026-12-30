// v669: 验证音频自动估计的offset与178 BPM，并确保21649前没有额外红线。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const app = resolve(root, '../..');
for (const script of ['opening-global-grid.py', 'opening-challenger-gate.py']) {
  const result = spawnSync('python', [resolve(root, script)], { cwd: app, encoding: 'utf8' });
  assert.equal(result.status, 0, `${script} failed:\n${result.stdout}\n${result.stderr}`);
  const source = readFileSync(resolve(root, script), 'utf8');
  assert.match(source, /# v669:/);
  assert.ok(!source.includes('.osu') && !source.includes('Songs'));
}
const json = (name) => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
const global = json('opening-global-grid.json');
assert.equal(global.summary.selectedBpm, 178);
assert.ok(Math.abs(global.summary.continuousCandidateBpm - 177.96015111125692) < 1e-9);
assert.ok(Math.abs(global.summary.globalOffsetMs - 2098.2477021231653) < 1e-6);
assert.equal(global.summary.globalOffsetRoundedMs, 2098);
assert.equal(global.summary.offsetIsAudioEstimated, true);
assert.equal(global.summary.beatCount, 59);
assert.ok(global.summary.support.atLeast2BandsWithin6 >= 58);
assert.equal(global.summary.support.oldGridFailureBeats, 1);
const failed = global.beats.filter((row) => row.oldGridFailure);
assert.equal(failed.length, 1);
assert.equal(failed[0].beat, 52);
assert.ok(Math.abs(failed[0].gridMs - 19626.337900786455) < 0.001);
const gate = json('opening-challenger-gate.json');
assert.equal(gate.summary.challengersAccepted, 0);
assert.equal(gate.summary.outputTimingLines, 1);
assert.equal(gate.summary.longestOldGridFailureRun, 1);
assert.equal(gate.challenges.length, 6);
for (const row of gate.challenges) {
  assert.equal(row.accepted, false);
  assert.ok(row.longestOldGridFailureRun < gate.summary.minimumFailureRun);
}
const points = readFileSync(resolve(root, 'opening-178-auto.txt'), 'utf8')
  .split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
assert.equal(points.length, 1);
const fields = points[0].split(',');
assert.equal(Number(fields[0]), 2098);
assert.ok(Math.abs(60000 / Number(fields[1]) - 178) < 1e-9);
console.log('V669_CHECK_PASSED opening=one_audio_estimated_line offset=2098ms bpm=178 challengers=0/6');
