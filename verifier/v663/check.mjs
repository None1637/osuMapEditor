// v663: 最终 timing 交付的独立静态断言；验证数据之外再次检查 .osu 不变字段和文件哈希。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(root, name), "utf8");
const json = (name) => JSON.parse(read(name));
const source = read("source/suite-magic.osu");
const measured = read("suite-magic-measured.osu");
const refinement = json("refinement-summary.json");
const validation = json("validation.json");
const band = json("band-resolution-validation.json");
const evidence = json("final-evidence.json");
const research = read("RESEARCH.md");

const section = (text, name) => text.split(`[${name}]`)[1].split("[")[0];
const timing = (text) => section(text, "TimingPoints").split(/\r?\n/).filter(Boolean).map((line) => line.split(","));
const redlines = (text) => timing(text).filter((row) => row.length >= 7 && row[6] === "1" && Number(row[1]) > 0);
const sourceTiming = timing(source);
const measuredTiming = timing(measured);
const sourceRed = redlines(source);
const measuredRed = redlines(measured);

assert.equal(sourceRed.length, 184);
assert.equal(measuredRed.length, 184);
assert.equal(sourceTiming.length, measuredTiming.length);
for (let index = 0; index < sourceTiming.length; index += 1) {
  assert.deepEqual(sourceTiming[index].slice(1), measuredTiming[index].slice(1), `timing 非 time 字段变化：${index}`);
  if (sourceTiming[index][6] !== "1" || Number(sourceTiming[index][1]) <= 0) {
    assert.deepEqual(sourceTiming[index], measuredTiming[index], `绿线变化：${index}`);
  }
}
assert.equal(section(source, "HitObjects"), section(measured, "HitObjects"), "物件必须逐字段保持");
const actualChanges = sourceRed.filter((row, index) => row[0] !== measuredRed[index][0]).length;
assert.equal(actualChanges, 38);
assert.equal(refinement.summary.changed, 38);
assert.equal(refinement.summary.bpmChanges, 0);
assert.equal(validation.summary.redlines, 184);
assert.equal(validation.summary.changedOffsets, 38);
assert.equal(validation.summary.bpmChanges, 0);
assert.equal(validation.summary.greenLinesAndObjectsPreserved, true);
assert.equal(validation.summary.longGridSegments, 35);
assert.equal(validation.summary.longGridMedianWithin3, 35);
assert.equal(band.passed, true);

assert.equal(evidence.segments.length, 184);
assert.equal(new Set(evidence.segments.map((row) => row.index)).size, 184);
assert.equal(evidence.summary.within3EvidenceSegments, 183);
assert.equal(evidence.summary.within3FullSegments, 145);
assert.equal(evidence.summary.within3BandResolvedSegments, 5);
assert.equal(evidence.summary.within3SparseBandSegments, 32);
assert.equal(evidence.summary.within3GridOnlyBandResolvedSegments, 1);
assert.deepEqual(evidence.summary.unresolvedIndices, [173]);
assert.equal(evidence.segments[173].status, "unresolved_listening_required");
assert.equal(evidence.segments[173].correctionMs, 0);

const sha256 = createHash("sha256").update(readFileSync(join(root, "suite-magic-measured.osu"))).digest("hex");
assert.equal(validation.summary.measuredSha256, sha256);
assert.equal(evidence.summary.measuredSha256, sha256);
assert.match(research, /183 \/ 184/);
assert.match(research, /#173/);
assert.match(research, /不是未经听音即可宣称的绝对乐理真值/);
console.log(`V663_CHECK_PASSED redlines=184 changedOffsets=38 evidenceWithin3=183 unresolved=173 sha256=${sha256}`);
