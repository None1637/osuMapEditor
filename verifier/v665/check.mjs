// v665: 整数取整、合并、边界、斜率与最终文本的独立断言。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(root, name), "utf8");
const json = (name) => JSON.parse(read(name));
for (const script of ["round-bpm.py", "merge-segments.py", "refine-boundaries.py", "slope-refine.py", "validate.py"]) {
  const text = read(script);
  assert.equal(text.includes("suite-magic.osu"), false, `${script} 不得读取原谱`);
  assert.equal(text.includes("[TimingPoints]"), false, `${script} 不得读取原红线`);
  assert.equal(text.includes("[HitObjects]"), false, `${script} 不得读取原物件`);
}
const rounded = json("rounded-segments.json");
const merged = json("merged-segments.json");
const refined = json("refined-segments.json");
const slope = json("slope-refined-segments.json");
const validation = json("validation.json");
assert.equal(rounded.summary.acceptedInteger, 33);
assert.equal(rounded.summary.acceptedByTiming, 33);
assert.equal(rounded.summary.rejectedScore, 8);
assert.equal(rounded.summary.rejectedWeak, 1);
assert.equal(merged.summary.segmentsBefore, 108);
assert.equal(merged.summary.segmentsAfter, 105);
assert.equal(merged.mergeLog.length, 3);
assert.equal(refined.summary.firstOffsetMs, 2097);
assert.equal(refined.summary.refinedBoundaries, 64);
assert.equal(slope.summary.accepted, 9);
assert.equal(slope.summary.remainingDriftOver3, 8);
assert.equal(validation.structurePassed, true);
assert.equal(validation.summary.segments, 105);
assert.equal(validation.summary.firstOffsetMs, 2097);
assert.equal(validation.summary.integerBpmSegments, 27);
assert.equal(validation.summary.gridMedianWithin3, 104);
assert.equal(validation.summary.p90Within3, 61);
assert.equal(validation.summary.foldWithin3, 97);
assert.equal(validation.summary.driftWithin3, 61);
assert.equal(validation.summary.allAvailableMetricsWithin3, 54);
assert.deepEqual(validation.summary.driftOver3Indices, [10, 12, 14, 52, 53, 55, 66, 82]);
assert.deepEqual(validation.summary.weakIndices, [7, 42, 73, 86, 104]);
const timing = read("independent-timing-refined.txt").split(/\r?\n/).filter((line) => /^-?\d/.test(line));
assert.equal(timing.length, 105);
assert.match(timing[0], /^2097,/);
assert.match(read("independent-timing-refined.txt"), /RESEARCH DRAFT/);
assert.match(read("RESEARCH.md"), /尚未达到全曲 3 ms 目标/);
console.log("V665_CHECK_PASSED rounded=33 merges=3 segments=105 boundariesRefined=64 slopeAccepted=9 allMetricsWithin3=54");
