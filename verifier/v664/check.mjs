// v664: 纯音频独立草案及事后对照断言；禁止推断脚本读取原谱。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(root, name), "utf8");
const json = (name) => JSON.parse(read(name));
for (const script of ["audio-tempogram.py", "grid-probe.py", "constant-check.py", "tempo-curve.py", "segment-curve.py", "build-independent-draft.py"]) {
  const text = read(script);
  assert.equal(text.includes("suite-magic.osu"), false, `${script} 不得读取原谱`);
  assert.equal(text.includes("[TimingPoints]"), false, `${script} 不得读取原红线`);
  assert.equal(text.includes("[HitObjects]"), false, `${script} 不得读取原物件`);
}
const curve = json("tempo-curve.json");
const segments = json("independent-segments.json");
const draft = json("independent-draft.json");
const comparison = json("original-comparison.json");
assert.equal(curve.windows.length, 247);
assert.equal(segments.segments.length, 110);
assert.equal(draft.segments.length, 108);
assert.equal(comparison.summary.originalRedlines, 184);
assert.equal(comparison.summary.independentDraftRedlines, 108);
assert.equal(comparison.summary.screenshotRegionOriginalRedlines, 8);
assert.equal(comparison.summary.screenshotRegionIndependentRedlines, 2);
assert.equal(comparison.summary.within250Ms, 25);
assert.equal(comparison.summary.within250MsAndBpm1Pct, 0);
const constant = draft.segments[6];
assert.equal(constant.offsetMs, 21124);
assert.equal(constant.endMs, 35000);
assert.ok(Math.abs(constant.bpm - 184.0263590230539) < 1e-9);
assert.ok(Math.abs(constant.gridMedianMs) < 0.02);
assert.equal(draft.segments[7].offsetMs, 34981);
const timingLines = read("independent-timing-draft.txt").split(/\r?\n/).filter((line) => /^-?\d/.test(line));
assert.equal(timingLines.length, 108);
assert.match(read("independent-timing-draft.txt"), /DRAFT/);
assert.match(read("RESEARCH.md"), /当前交付级别：研究草案/);
console.log("V664_CHECK_PASSED audioOnlyWindows=247 initialPlatforms=110 mergedDraft=108 screenshotOriginal=8 screenshotIndependent=2");
