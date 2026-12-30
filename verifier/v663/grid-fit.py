# v663: 直接节拍网格-onset 拟合；半拍错位作对照，不用物件残差作为输入。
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
initial = json.loads((ROOT / "initial-result.json").read_text(encoding="utf-8"))
onsets = json.loads((ROOT / "onset-peaks.json").read_text(encoding="utf-8"))
peak_times = [p["timeMs"] for p in onsets["peaks"]]
peak_strengths = [p["strength"] for p in onsets["peaks"]]


def quantile(values: list[float], q: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    position = (len(ordered) - 1) * q
    low = math.floor(position)
    high = math.ceil(position)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def nearest(time_ms: float, radius_ms: float) -> tuple[float, float] | None:
    pos = bisect.bisect_left(peak_times, time_ms - radius_ms)
    best: tuple[float, float] | None = None
    best_distance = math.inf
    while pos < len(peak_times) and peak_times[pos] <= time_ms + radius_ms:
        distance = abs(peak_times[pos] - time_ms)
        if distance < best_distance:
            best_distance = distance
            best = (peak_times[pos], peak_strengths[pos])
        pos += 1
    return best


def fit_grid(times: list[float], radius_ms: float) -> dict:
    rows = []
    for index, time_ms in enumerate(times):
        peak = nearest(time_ms, radius_ms)
        if peak is not None:
            rows.append({"gridIndex": index, "gridMs": time_ms, "peakMs": peak[0], "strength": peak[1], "residualMs": peak[0] - time_ms})
    residuals = [row["residualMs"] for row in rows]
    return {
        "count": len(rows),
        "coverage": len(rows) / len(times) if times else None,
        "medianMs": statistics.median(residuals) if residuals else None,
        "medianAbsMs": quantile([abs(v) for v in residuals], 0.5),
        "p90AbsMs": quantile([abs(v) for v in residuals], 0.9),
        "medianStrength": statistics.median([row["strength"] for row in rows]) if rows else None,
        "rows": rows,
    }


results = []
for line in initial["perRedline"]:
    period = 60000.0 / line["bpm"]
    duration = line["durationMs"]
    count = max(1, math.ceil(duration / period))
    grid = [line["timeMs"] + i * period for i in range(count) if line["timeMs"] + i * period < line["endMs"]]
    radius = min(10.0, period / 6.0)
    actual = fit_grid(grid, radius)
    null = fit_grid([t + period / 2.0 for t in grid], radius)
    slope = None
    intercept = None
    corrected_bpm = None
    if actual["count"] >= 8 and duration >= 4000:
        x = np.array([row["gridMs"] - line["timeMs"] for row in actual["rows"]], dtype=float)
        y = np.array([row["residualMs"] for row in actual["rows"]], dtype=float)
        slope, intercept, _, _ = theilslopes(y, x)
        slope = float(slope)
        intercept = float(statistics.median(y - slope * x))
        corrected_bpm = line["bpm"] / (1.0 + slope)
    even = [row["residualMs"] for row in actual["rows"] if row["gridIndex"] % 2 == 0]
    odd = [row["residualMs"] for row in actual["rows"] if row["gridIndex"] % 2 == 1]
    even_median = statistics.median(even) if even else None
    odd_median = statistics.median(odd) if odd else None
    fold_disagreement = abs(even_median - odd_median) if even_median is not None and odd_median is not None else None
    evidence_advantage = None
    if actual["medianAbsMs"] is not None and null["medianAbsMs"] is not None:
        evidence_advantage = null["medianAbsMs"] - actual["medianAbsMs"]
    results.append({
        "index": line["index"], "timeMs": line["timeMs"], "endMs": line["endMs"], "durationMs": duration,
        "bpm": line["bpm"], "periodMs": period, "gridCount": len(grid), "matchRadiusMs": radius,
        "objectCount": line["count"], "objectMedianMs": line["medianMs"], "objectP90AbsMs": line["p90AbsMs"],
        "actual": actual, "nullHalfBeat": null, "evidenceAdvantageMs": evidence_advantage,
        "evenMedianMs": even_median, "oddMedianMs": odd_median, "foldDisagreementMs": fold_disagreement,
        "slopeMsPerMs": slope, "fitInterceptMs": intercept, "slopeCorrectedBpm": corrected_bpm,
    })

summary = {
    "segments": len(results),
    "actualAtLeast4": sum(row["actual"]["count"] >= 4 for row in results),
    "actualAtLeast8": sum(row["actual"]["count"] >= 8 for row in results),
    "actualBetterThanNull": sum((row["evidenceAdvantageMs"] or -math.inf) > 0 for row in results),
    "foldPairsAtLeast4": sum(row["actual"]["count"] >= 4 and row["foldDisagreementMs"] is not None for row in results),
    "foldDisagreementLe3Ms": sum(row["actual"]["count"] >= 4 and (row["foldDisagreementMs"] or math.inf) <= 3 for row in results),
    "objectGridComparable": sum(row["objectCount"] >= 3 and row["actual"]["count"] >= 3 for row in results),
    "objectGridAgreementLe3Ms": sum(row["objectCount"] >= 3 and row["actual"]["count"] >= 3 and abs(row["objectMedianMs"] - row["actual"]["medianMs"]) <= 3 for row in results),
}
(ROOT / "grid-fit.json").write_text(json.dumps({"version": "v663-direct-grid-v1", "summary": summary, "segments": results}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "grid-fit.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    fields = ["index", "timeMs", "endMs", "durationMs", "bpm", "gridCount", "objectCount", "objectMedianMs",
              "actualCount", "actualMedianMs", "actualMedianAbsMs", "actualP90AbsMs", "nullMedianAbsMs", "evidenceAdvantageMs",
              "evenMedianMs", "oddMedianMs", "foldDisagreementMs", "slopeMsPerMs", "slopeCorrectedBpm"]
    writer = csv.DictWriter(handle, fieldnames=fields)
    writer.writeheader()
    for row in results:
        writer.writerow({
            "index": row["index"], "timeMs": row["timeMs"], "endMs": row["endMs"], "durationMs": row["durationMs"], "bpm": row["bpm"],
            "gridCount": row["gridCount"], "objectCount": row["objectCount"], "objectMedianMs": row["objectMedianMs"],
            "actualCount": row["actual"]["count"], "actualMedianMs": row["actual"]["medianMs"],
            "actualMedianAbsMs": row["actual"]["medianAbsMs"], "actualP90AbsMs": row["actual"]["p90AbsMs"],
            "nullMedianAbsMs": row["nullHalfBeat"]["medianAbsMs"], "evidenceAdvantageMs": row["evidenceAdvantageMs"],
            "evenMedianMs": row["evenMedianMs"], "oddMedianMs": row["oddMedianMs"], "foldDisagreementMs": row["foldDisagreementMs"],
            "slopeMsPerMs": row["slopeMsPerMs"], "slopeCorrectedBpm": row["slopeCorrectedBpm"],
        })
print(json.dumps(summary, ensure_ascii=False))
print("V663_GRID_FIT_WRITTEN")
