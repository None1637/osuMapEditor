# v663: 绝对 onset 口径：原始物件最近峰与原始整拍网格互相复核，不套 legacy 延迟/相位。
from __future__ import annotations

import bisect
import csv
import json
import math
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent
initial = json.loads((ROOT / "initial-result.json").read_text(encoding="utf-8"))
grid = json.loads((ROOT / "grid-fit.json").read_text(encoding="utf-8"))
onsets = json.loads((ROOT / "onset-peaks.json").read_text(encoding="utf-8"))["peaks"]
peak_times = [peak["timeMs"] for peak in onsets]
text = (ROOT / "source" / "suite-magic.osu").read_text(encoding="utf-8")
objects = []
for row in text.split("[HitObjects]", 1)[1].splitlines():
    fields = row.strip().split(",")
    if len(fields) < 4 or not fields[2].isdigit():
        continue
    kind = "spinner" if int(fields[3]) & 8 else "slider" if int(fields[3]) & 2 else "circle" if int(fields[3]) & 1 else "other"
    objects.append({"timeMs": int(fields[2]), "kind": kind})


def nearest(time_ms: float, radius_ms: float = 10.0) -> float | None:
    pos = bisect.bisect_left(peak_times, time_ms - radius_ms)
    choices = []
    while pos < len(peak_times) and peak_times[pos] <= time_ms + radius_ms:
        choices.append(peak_times[pos])
        pos += 1
    return min(choices, key=lambda value: (abs(value - time_ms), value)) if choices else None


def stats(values: list[float]) -> dict:
    absolute = sorted(abs(value) for value in values)
    return {
        "count": len(values), "medianMs": statistics.median(values) if values else None,
        "medianAbsMs": statistics.median(absolute) if absolute else None,
        "p90AbsMs": absolute[math.floor((len(absolute) - 1) * 0.9)] if absolute else None,
        "within3Ms": sum(abs(value) <= 3 for value in values) / len(values) if values else None,
    }


rows = []
object_rows = []
for line, grid_line in zip(initial["perRedline"], grid["segments"]):
    selected = []
    for obj in objects:
        if not line["timeMs"] <= obj["timeMs"] < line["endMs"]:
            continue
        peak = nearest(obj["timeMs"])
        row = {**obj, "segment": line["index"], "peakMs": peak, "residualMs": peak - obj["timeMs"] if peak is not None else None}
        object_rows.append(row)
        if peak is not None:
            selected.append(row)
    residual = [row["residualMs"] for row in selected]
    non_spinner = [row["residualMs"] for row in selected if row["kind"] != "spinner"]
    even = [row["residualMs"] for row in selected if objects.index(next(obj for obj in objects if obj["timeMs"] == row["timeMs"] and obj["kind"] == row["kind"])) % 2 == 0]
    # 物件顺序的奇偶折只用索引位置，不用 next 的重复查找结果做统计。
    segment_objects = [obj for obj in objects if line["timeMs"] <= obj["timeMs"] < line["endMs"]]
    even = [row["residualMs"] for index, obj in enumerate(segment_objects) if index % 2 == 0 and (row := next((item for item in selected if item["timeMs"] == obj["timeMs"] and item["kind"] == obj["kind"]), None)) is not None]
    odd = [row["residualMs"] for index, obj in enumerate(segment_objects) if index % 2 == 1 and (row := next((item for item in selected if item["timeMs"] == obj["timeMs"] and item["kind"] == obj["kind"]), None)) is not None]
    even_median = statistics.median(even) if even else None
    odd_median = statistics.median(odd) if odd else None
    grid_median = grid_line["actual"]["medianMs"]
    object_median = statistics.median(non_spinner) if non_spinner else None
    rows.append({
        "index": line["index"], "timeMs": line["timeMs"], "endMs": line["endMs"], "durationMs": line["durationMs"], "bpm": line["bpm"],
        "object": stats(residual), "nonSpinner": stats(non_spinner),
        "objectEvenMedianMs": even_median, "objectOddMedianMs": odd_median,
        "objectFoldDisagreementMs": abs(even_median - odd_median) if even_median is not None and odd_median is not None else None,
        "gridCount": grid_line["actual"]["count"], "gridMedianMs": grid_median,
        "gridFoldDisagreementMs": grid_line["foldDisagreementMs"], "gridEvidenceAdvantageMs": grid_line["evidenceAdvantageMs"],
        "objectGridDifferenceMs": abs(object_median - grid_median) if object_median is not None and grid_median is not None else None,
        "gridSlopeCorrectedBpm": grid_line["slopeCorrectedBpm"], "gridFitInterceptMs": grid_line["fitInterceptMs"],
    })

summary = {
    "segments": len(rows),
    "objectGridComparable": sum(row["nonSpinner"]["count"] >= 3 and row["gridCount"] >= 3 for row in rows),
    "objectGridWithin3": sum(row["nonSpinner"]["count"] >= 3 and row["gridCount"] >= 3 and row["objectGridDifferenceMs"] <= 3 for row in rows),
    "longStableCandidates": sum(row["gridCount"] >= 8 and (row["gridFoldDisagreementMs"] or math.inf) <= 1.5 for row in rows),
}
(ROOT / "absolute-fit.json").write_text(json.dumps({"version": "v663-absolute-onset-fit-v1", "summary": summary, "segments": rows}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "absolute-object-residuals.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    writer = csv.DictWriter(handle, fieldnames=["segment", "timeMs", "kind", "peakMs", "residualMs"])
    writer.writeheader()
    writer.writerows(object_rows)
with (ROOT / "absolute-fit.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    fields = ["index", "timeMs", "endMs", "durationMs", "bpm", "objectCount", "objectMedianMs", "objectFoldDisagreementMs",
              "gridCount", "gridMedianMs", "gridFoldDisagreementMs", "objectGridDifferenceMs", "gridSlopeCorrectedBpm"]
    writer = csv.DictWriter(handle, fieldnames=fields)
    writer.writeheader()
    for row in rows:
        writer.writerow({
            "index": row["index"], "timeMs": row["timeMs"], "endMs": row["endMs"], "durationMs": row["durationMs"], "bpm": row["bpm"],
            "objectCount": row["nonSpinner"]["count"], "objectMedianMs": row["nonSpinner"]["medianMs"],
            "objectFoldDisagreementMs": row["objectFoldDisagreementMs"], "gridCount": row["gridCount"], "gridMedianMs": row["gridMedianMs"],
            "gridFoldDisagreementMs": row["gridFoldDisagreementMs"], "objectGridDifferenceMs": row["objectGridDifferenceMs"],
            "gridSlopeCorrectedBpm": row["gridSlopeCorrectedBpm"],
        })
print(json.dumps(summary, ensure_ascii=False))
print("V663_ABSOLUTE_FIT_WRITTEN")
