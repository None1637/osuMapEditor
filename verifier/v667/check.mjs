// v667: 重跑纯音频开头连续性验证，检查第2/3根保留和第4根提前的证据。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const app = resolve(root, '../..');
const scripts = [
  'opening-continuity.py',
  'envelope-continuity.py',
  'minimal-opening.py',
  'return-boundary-scan.py',
  'apply-opening-return-fix.py',
];
for (const script of scripts) {
  const result = spawnSync('python', [resolve(root, script)], { cwd: app, encoding: 'utf8' });
  assert.equal(result.status, 0, `${script} failed:\n${result.stdout}\n${result.stderr}`);
  const source = readFileSync(resolve(root, script), 'utf8');
  assert.match(source, /# v667:/);
  assert.ok(!source.includes('.osu') && !source.includes('Songs'), `${script} must remain audio-only`);
}
const json = (name) => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
const points = readFileSync(resolve(root, 'independent-timing-opening-continuity.txt'), 'utf8')
  .split(/\r?\n/).filter((line) => line && !line.startsWith('#')).map((line) => line.split(','));
assert.equal(points.length, 105);
assert.deepEqual(points.slice(0, 5).map((row) => Number(row[0])), [2098, 6959, 8537, 12884, 17268]);
assert.ok(Math.abs(60000 / Number(points[0][1]) - 178) < 1e-9);
assert.ok(Math.abs(60000 / Number(points[1][1]) - 178) < 1e-9);
assert.ok(Math.abs(60000 / Number(points[2][1]) - 179.39682876314612) < 1e-9);
assert.ok(Math.abs(60000 / Number(points[3][1]) - 178) < 1e-9);

const continuity = json('opening-continuity.json');
const metric = (region, model, subdivision = 1) => continuity.metrics.find((row) =>
  row.region === region && row.band === 'high' && row.model === model && row.subdivision === subdivision);
assert.ok(metric('line2', 'current', 2).within3Weighted > 0.45);
assert.equal(metric('line2', 'single178', 2).within3Weighted, 0);
assert.equal(metric('line4', 'current').within3Weighted, 1);
assert.equal(metric('line4', 'drop4').within3Weighted, 0);

const envelope = json('envelope-continuity.json').results;
const line2Current = envelope.find((row) => row.region === 'line2' && row.model === 'current');
const line2Single = envelope.find((row) => row.region === 'line2' && row.model === 'single178');
assert.ok(line2Current.grid.score > line2Single.grid.score * 2);

const minimal = json('minimal-opening.json');
assert.equal(minimal.summary.candidateStatus, 'rejected');
const preCurrent = minimal.results.find((row) => row.region === 'pre12884' && row.model === 'current');
const preSingle = minimal.results.find((row) => row.region === 'pre12884' && row.model === 'single178');
assert.ok(preCurrent.envelopeScore > preSingle.envelopeScore);
assert.ok(preCurrent.highConcentration6 > preSingle.highConcentration6);
const postSingle = minimal.results.find((row) => row.region === 'post12884' && row.model === 'single178');
assert.equal(postSingle.highWithin3Weighted, 1);

const scan = json('return-boundary-scan.json').summary;
assert.ok(scan.improvementOverCurrent > 0.01);
assert.ok(scan.scanNearOptimalDifference === undefined);
assert.ok(scan.best.envelopeScore - scan.intersection12884.envelopeScore < 0.0001);
const decision = json('opening-decision.json');
assert.deepEqual(decision.line4, {
  decision: 'move', fromMs: 13559, toMs: 12884,
  reason: '两条网格在共同强音处相交；返回边界扫描近最优，且优于13559。',
  scanImprovement: scan.improvementOverCurrent,
  scanBestMs: scan.best.boundaryMs,
  scanNearOptimalDifference: scan.best.envelopeScore - scan.intersection12884.envelopeScore,
});
console.log('V667_CHECK_PASSED line2=keep_phase line3=keep_provisional line4=13559->12884 remaining=research_draft');
