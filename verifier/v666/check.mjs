// v666: 首段强音整数拍反证、首线修正及审计边界断言。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(root, name), "utf8");
const json = (name) => JSON.parse(read(name));
const opening = json("opening-rhythm.json");
const audit = json("accent-audit.json");
assert.equal(opening.summary.selectedBpm, 178);
assert.equal(opening.summary.selectedOffsetMs, 2098);
assert.equal(opening.summary.selectedStrongCount, 10);
assert.equal(opening.summary.selectedBeatSpan, 14);
assert.equal(opening.summary.old194StrongCount, 2);
assert.ok(opening.summary.selectedWeightedCount > opening.summary.old194WeightedCount * 3);
assert.equal(opening.selected.integerApplied, true);
assert.ok(opening.selected.matched.every((row) => Math.abs(row.residualMs) <= 1.68));
assert.equal(audit.summary.firstExactCoverage, 1);
assert.equal(audit.summary.firstHalfCoverage, 1);
assert.equal(audit.summary.reviewRequired, 91);
assert.match(audit.summary.note, /不能自动判错/);
const timing = read("independent-timing-opening-fix.txt").split(/\r?\n/).filter((line) => /^-?\d/.test(line));
assert.equal(timing.length, 105);
assert.match(timing[0], /^2098,337\.078651685393,/);
assert.match(read("independent-timing-opening-fix.txt"), /other segments remain under review/);
assert.match(read("RESEARCH.md"), /剩余段需要重新审查/);
for (const script of ["opening-rhythm.py", "accent-audit.py"]) {
  assert.equal(read(script).includes("suite-magic.osu"), false);
}
console.log("V666_CHECK_PASSED first=2098ms bpm=178 strongCoverage=10/10 oldCoverage=2/10 remaining=research_draft");
