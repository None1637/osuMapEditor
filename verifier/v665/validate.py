# v665: 从最终文本重新读取红线并复算所有残差；结构通过与精度达标分开报告。
from __future__ import annotations

import bisect
import csv
import json
import math
import statistics
from pathlib import Path

import numpy as np
from scipy.stats import theilslopes

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
expected = json.loads((ROOT / "slope-refined-segments.json").read_text(encoding="utf-8"))["segments"]
peaks = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))["peaks"]
peak_times = [row["timeMs"] for row in peaks]
lines = []
for line in (ROOT / "independent-timing-refined.txt").read_text(encoding="utf-8").splitlines():
    if not line or line.startswith("#"):
        continue
    fields = line.split(",")
    lines.append({"offsetMs": int(fields[0]), "beatLength": float(fields[1]), "bpm": 60000 / float(fields[1])})
assert len(lines) == len(expected) == 105
for index, (line, row) in enumerate(zip(lines, expected)):
    assert line["offsetMs"] == row["offsetMs"]
    assert math.isclose(line["bpm"], row["bpm"], rel_tol=1e-10)


def nearest(value: float, radius: float) -> float | None:
    position = bisect.bisect_left(peak_times, value - radius)
    choices = []
    while position < len(peak_times) and peak_times[position] <= value + radius:
        choices.append(peak_times[position])
        position += 1
    return min(choices, key=lambda peak: abs(peak - value)) if choices else None


rows = []
for index, line in enumerate(lines):
    start = line["offsetMs"]
    end = lines[index + 1]["offsetMs"] if index + 1 < len(lines) else 497006.7800453515
    period = line["beatLength"]
    matched = []
    beat = 0
    while start + beat * period < end:
        value = start + beat * period
        peak = nearest(value, min(10, period / 6))
        if peak is not None:
            matched.append({"beat": beat, "timeMs": value, "residualMs": peak - value})
        beat += 1
    residuals = [row["residualMs"] for row in matched]
    absolute = sorted(abs(value) for value in residuals)
    even = [row["residualMs"] for row in matched if row["beat"] % 2 == 0]
    odd = [row["residualMs"] for row in matched if row["beat"] % 2 == 1]
    drift = None
    if len(matched) >= 6 and matched[-1]["timeMs"] - matched[0]["timeMs"] >= 1000:
        slope, _, _, _ = theilslopes(np.array(residuals), np.array([row["timeMs"] - start for row in matched]))
        drift = float(slope * (end - start))
    row = {"index": index, "offsetMs": start, "endMs": end, "bpm": line["bpm"], "gridCount": len(residuals),
           "gridMedianMs": statistics.median(residuals) if residuals else None,
           "medianAbsMs": statistics.median(absolute) if absolute else None,
           "p90AbsMs": absolute[math.floor((len(absolute) - 1) * 0.9)] if absolute else None,
           "foldDisagreementMs": abs(statistics.median(even) - statistics.median(odd)) if even and odd else None,
           "driftMs": drift}
    row["allAvailableMetricsWithin3"] = (len(residuals) >= 2 and abs(row["gridMedianMs"]) <= 3
        and row["p90AbsMs"] <= 3 and (row["foldDisagreementMs"] is None or row["foldDisagreementMs"] <= 3)
        and (drift is None or abs(drift) <= 3))
    rows.append(row)

summary = {"segments": len(rows), "firstOffsetMs": rows[0]["offsetMs"],
           "integerBpmSegments": sum(abs(row["bpm"] - round(row["bpm"])) < 1e-6 for row in rows),
           "gridMedianWithin3": sum(row["gridMedianMs"] is not None and abs(row["gridMedianMs"]) <= 3 for row in rows),
           "p90Within3": sum(row["p90AbsMs"] is not None and row["p90AbsMs"] <= 3 for row in rows),
           "foldWithin3": sum(row["foldDisagreementMs"] is not None and row["foldDisagreementMs"] <= 3 for row in rows),
           "driftWithin3": sum(row["driftMs"] is not None and abs(row["driftMs"]) <= 3 for row in rows),
           "allAvailableMetricsWithin3": sum(row["allAvailableMetricsWithin3"] for row in rows),
           "driftOver3Indices": [row["index"] for row in rows if abs(row["driftMs"] or 0) > 3],
           "weakIndices": [row["index"] for row in rows if row["gridCount"] <= 2],
           "note": "结构验证通过；allAvailableMetricsWithin3 只是自动 onset 指标，不是人工听音真值。"}
(ROOT / "validation.json").write_text(json.dumps({
    "version": "v665-final-reread-validation-v1", "structurePassed": True, "summary": summary, "segments": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "segment-review.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    fields = list(rows[0])
    writer = csv.DictWriter(handle, fieldnames=fields)
    writer.writeheader()
    writer.writerows(rows)
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("V665_FINAL_REREAD_STRUCTURE_PASSED")
