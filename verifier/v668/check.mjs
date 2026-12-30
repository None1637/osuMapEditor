// v668: 检查21649前仅一条178参照，并阻止未解决的162/185候选被写成确定timing。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const app = resolve(root, '../..');
for (const script of ['opening-human-reference.py', 'variable-section-probe.py', 'variable-162-check.py', 'variable-tempogram.py']) {
  const result = spawnSync('python', [resolve(root, script)], { cwd: app, encoding: 'utf8' });
  assert.equal(result.status, 0, `${script} failed:\n${result.stdout}\n${result.stderr}`);
  const source = readFileSync(resolve(root, script), 'utf8');
  assert.match(source, /# v668:/);
  assert.ok(!source.includes('.osu') && !source.includes('Songs'));
}
const json = (name) => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
const reference = readFileSync(resolve(root, 'opening-178-reference.txt'), 'utf8')
  .split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
assert.equal(reference.length, 1);
const fields = reference[0].split(',');
assert.equal(Number(fields[0]), 2098);
assert.ok(Math.abs(60000 / Number(fields[1]) - 178) < 1e-9);
const opening = json('opening-reference.json');
assert.deepEqual(opening.validRangeMs, [2098, 21649]);
assert.deepEqual(opening.removedV667LinesMs, [6959, 8537, 12884, 17268, 19030, 21123]);
assert.equal(opening.v667Status, 'superseded_opening_conclusions');
const status = json('variable-candidate-status.json');
assert.equal(status.status, 'unresolved_candidates_not_timing_output');
assert.deepEqual(status.rangeMs, [21649, 27042]);
const check162 = json('variable-162-check.json');
assert.ok(check162.summary.integerScoreDrop > 0.02);
assert.equal(check162.summary.integer162.offsetMs, 21649);
const tempogram = json('variable-tempogram.json');
assert.ok(Math.abs(tempogram.windows[0].candidates[0].bpm - 185.05) < 0.001);
console.log('V668_CHECK_PASSED opening=2098/178_until_21649 variable=unresolved_no_false_timing');
