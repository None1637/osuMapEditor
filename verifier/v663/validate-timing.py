# v663: 从最终 .osu 重新读取红线并复算绝对 onset；同时断言拍长、绿线、物件未改。
from __future__ import annotations

import bisect
import csv
import hashlib
import json
import math
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent
source_text = (ROOT / "source" / "suite-magic.osu").read_text(encoding="utf-8")
measured_text = (ROOT / "suite-magic-measured.osu").read_text(encoding="utf-8")
onsets = json.loads((ROOT / "onset-peaks.json").read_text(encoding="utf-8"))["peaks"]
peak_times = [peak["timeMs"] for peak in onsets]
refinement = json.loads((ROOT / "refinement-summary.json").read_text(encoding="utf-8"))["refinements"]
refined_by_index = {row["index"]: row for row in refinement}
absolute = json.loads((ROOT / "absolute-fit.json").read_text(encoding="utf-8"))["segments"]


def section(text: str, name: str) -> list[str]:
    return text.split(f"[{name}]", 1)[1].split("[", 1)[0].splitlines()


def timing_rows(text: str) -> list[list[str]]:
    return [line.split(",") for line in section(text, "TimingPoints") if line.strip()]


def redlines(text: str) -> list[dict]:
    rows = [row for row in timing_rows(text) if len(row) >= 7 and row[6] == "1" and float(row[1]) > 0]
    lines = [{"timeMs": int(float(row[0])), "beatLength": float(row[1]), "bpm": 60000 / float(row[1]), "meter": int(row[2]), "raw": row} for row in rows]
    return [{**line, "endMs": lines[index + 1]["timeMs"] if index + 1 < len(lines) else 497006.7800453515} for index, line in enumerate(lines)]


source_timing, measured_timing = timing_rows(source_text), timing_rows(measured_text)
assert len(source_timing) == len(measured_timing)
for source, measured in zip(source_timing, measured_timing):
    assert source[1:] == measured[1:], "除红线 time 外任何 timing 字段都不应变化"
    if source[6] != "1" or float(source[1]) <= 0:
        assert source == measured, "绿线必须逐字段保持"
assert section(source_text, "HitObjects") == section(measured_text, "HitObjects"), "物件不应变化"
source_red, measured_red = redlines(source_text), redlines(measured_text)
assert len(source_red) == len(measured_red) == 184
for old, new in zip(source_red, measured_red):
    assert old["beatLength"] == new["beatLength"] and old["bpm"] == new["bpm"], "BPM/拍长必须保持"


def nearest(time_ms: float, radius_ms: float) -> float | None:
    pos = bisect.bisect_left(peak_times, time_ms - radius_ms)
    choices = []
    while pos < len(peak_times) and peak_times[pos] <= time_ms + radius_ms:
        choices.append(peak_times[pos])
        pos += 1
    return min(choices, key=lambda value: (abs(value - time_ms), value)) if choices else None


def median(values: list[float]) -> float | None:
    return statistics.median(values) if values else None


reviews = []
for index, line in enumerate(measured_red):
    old = source_red[index]
    delta = line["timeMs"] - old["timeMs"]
    period = line["beatLength"]
    radius = min(10.0, period / 6)
    grid_times = []
    beat = 0
    while line["timeMs"] + beat * period < line["endMs"]:
        grid_times.append(line["timeMs"] + beat * period)
        beat += 1
    matched = []
    for beat, time_ms in enumerate(grid_times):
        peak = nearest(time_ms, radius)
        if peak is not None:
            matched.append({"beat": beat, "timeMs": time_ms, "residualMs": peak - time_ms})
    residuals = [row["residualMs"] for row in matched]
    even = [row["residualMs"] for row in matched if row["beat"] % 2 == 0]
    odd = [row["residualMs"] for row in matched if row["beat"] % 2 == 1]
    even_median, odd_median = median(even), median(odd)
    old_object = absolute[index]["nonSpinner"]
    adjusted_object = old_object["medianMs"] - delta if old_object["medianMs"] is not None else None
    grid_median = median(residuals)
    reviews.append({
        "index": index, "sourceTimeMs": old["timeMs"], "timeMs": line["timeMs"], "correctionMs": delta,
        "bpm": line["bpm"], "durationMs": line["endMs"] - line["timeMs"], "gridCount": len(matched),
        "gridMedianMs": grid_median, "gridEvenMedianMs": even_median, "gridOddMedianMs": odd_median,
        "gridFoldDisagreementMs": abs(even_median - odd_median) if even_median is not None and odd_median is not None else None,
        "objectCount": old_object["count"], "adjustedObjectMedianMs": adjusted_object,
        "method": refined_by_index.get(index, {}).get("method", "preserved"),
    })

rule_rows = [row for row in reviews if row["method"] != "preserved"]
long_rows = [row for row in reviews if row["gridCount"] >= 8]
summary = {
    "sourceSha256": hashlib.sha256((ROOT / "source" / "suite-magic.osu").read_bytes()).hexdigest(),
    "measuredSha256": hashlib.sha256((ROOT / "suite-magic-measured.osu").read_bytes()).hexdigest(),
    "redlines": len(reviews), "changedOffsets": sum(row["correctionMs"] != 0 for row in reviews), "bpmChanges": 0,
    "greenLinesAndObjectsPreserved": True,
    "ruleEvaluatedSegments": len(rule_rows),
    "ruleEvaluatedGridMedianWithin3": sum(row["gridCount"] >= 3 and abs(row["gridMedianMs"]) <= 3 for row in rule_rows),
    "longGridSegments": len(long_rows),
    "longGridMedianWithin3": sum(abs(row["gridMedianMs"]) <= 3 for row in long_rows),
    "longGridFoldWithin3": sum((row["gridFoldDisagreementMs"] or math.inf) <= 3 for row in long_rows),
    "allSegmentsWith3GridPeaks": sum(row["gridCount"] >= 3 for row in reviews),
    "allGridMedianWithin3With3Peaks": sum(row["gridCount"] >= 3 and abs(row["gridMedianMs"]) <= 3 for row in reviews),
}
(ROOT / "validation.json").write_text(json.dumps({"version": "v663-final-reread-validation-v1", "summary": summary, "segments": reviews}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "final-segment-review.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    fields = ["index", "sourceTimeMs", "timeMs", "correctionMs", "bpm", "durationMs", "gridCount", "gridMedianMs",
              "gridEvenMedianMs", "gridOddMedianMs", "gridFoldDisagreementMs", "objectCount", "adjustedObjectMedianMs", "method"]
    writer = csv.DictWriter(handle, fieldnames=fields)
    writer.writeheader()
    writer.writerows(reviews)
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("V663_FINAL_VALIDATION_PASSED")
