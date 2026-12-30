# v663: 长段周期复核：网格与物件分别做奇偶折 Theil-Sen 斜率，防止用同一拟合自证。
from __future__ import annotations

import csv
import json
import math
import statistics
from pathlib import Path

import numpy as np
from scipy.stats import theilslopes

ROOT = Path(__file__).resolve().parent
grid = json.loads((ROOT / "grid-fit.json").read_text(encoding="utf-8"))["segments"]
objects = list(csv.DictReader((ROOT / "absolute-object-residuals.csv").open(encoding="utf-8-sig")))


def fit(rows: list[tuple[float, float]], origin: float) -> dict | None:
    if len(rows) < 6:
        return None
    x = np.array([row[0] - origin for row in rows], dtype=float)
    y = np.array([row[1] for row in rows], dtype=float)
    if x[-1] - x[0] < 1000:
        return None
    slope, _, _, _ = theilslopes(y, x)
    return {"count": len(rows), "slopeMsPerMs": float(slope), "interceptMs": float(statistics.median(y - slope * x))}


results = []
for line in grid:
    if line["durationMs"] < 4000 or line["actual"]["count"] < 8:
        continue
    grid_rows = [(row["gridMs"], row["residualMs"]) for row in line["actual"]["rows"]]
    object_rows = [(float(row["timeMs"]), float(row["residualMs"])) for row in objects
                   if int(row["segment"]) == line["index"] and row["kind"] != "spinner" and row["residualMs"]]
    fits = {
        "gridAll": fit(grid_rows, line["timeMs"]),
        "gridEven": fit(grid_rows[::2], line["timeMs"]),
        "gridOdd": fit(grid_rows[1::2], line["timeMs"]),
        "objectAll": fit(object_rows, line["timeMs"]),
        "objectEven": fit(object_rows[::2], line["timeMs"]),
        "objectOdd": fit(object_rows[1::2], line["timeMs"]),
    }
    for name, value in fits.items():
        if value:
            value["driftMs"] = value["slopeMsPerMs"] * line["durationMs"]
            value["correctedBpm"] = line["bpm"] / (1 + value["slopeMsPerMs"])
    grid_fold_delta = None
    object_fold_delta = None
    grid_object_delta = None
    if fits["gridEven"] and fits["gridOdd"]:
        grid_fold_delta = abs(fits["gridEven"]["driftMs"] - fits["gridOdd"]["driftMs"])
    if fits["objectEven"] and fits["objectOdd"]:
        object_fold_delta = abs(fits["objectEven"]["driftMs"] - fits["objectOdd"]["driftMs"])
    if fits["gridAll"] and fits["objectAll"]:
        grid_object_delta = abs(fits["gridAll"]["driftMs"] - fits["objectAll"]["driftMs"])
    results.append({
        "index": line["index"], "timeMs": line["timeMs"], "durationMs": line["durationMs"], "bpm": line["bpm"],
        "fits": fits, "gridFoldDriftDeltaMs": grid_fold_delta, "objectFoldDriftDeltaMs": object_fold_delta,
        "gridObjectDriftDeltaMs": grid_object_delta,
    })

(ROOT / "slope-check.json").write_text(json.dumps({"version": "v663-slope-crossfit-v1", "segments": results}, ensure_ascii=False, indent=2), encoding="utf-8")
print("idx dur bpm gridDrift gridFoldDelta gridBPM objectDrift objectFoldDelta objectBPM pathDelta")
for row in results:
    g, o = row["fits"]["gridAll"], row["fits"]["objectAll"]
    print(row["index"], round(row["durationMs"]), row["bpm"],
          None if not g else round(g["driftMs"], 3), None if row["gridFoldDriftDeltaMs"] is None else round(row["gridFoldDriftDeltaMs"], 3),
          None if not g else round(g["correctedBpm"], 6),
          None if not o else round(o["driftMs"], 3), None if row["objectFoldDriftDeltaMs"] is None else round(row["objectFoldDriftDeltaMs"], 3),
          None if not o else round(o["correctedBpm"], 6), None if row["gridObjectDriftDeltaMs"] is None else round(row["gridObjectDriftDeltaMs"], 3))
print("V663_SLOPE_CHECK_WRITTEN")
