# v667: 在独立强音候选中扫描返回178 BPM的边界，避免只验证预设的12884/13559。
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
peaks = meta["peaks"]
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32)
times = np.arange(len(env)) * meta["hopMs"]
first = 2097.907702123173
period178 = 60000 / 178
third_offset = 8537.0
period_third = 60000 / 179.39682876314612
start, end = 8537.0, 17268.0


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - meta["biasMs"], times, env, left=0, right=0)


def measure(boundary: float) -> dict:
    return_offset = first + round((boundary - first) / period178) * period178
    third_last = math.ceil((boundary - third_offset) / period_third - 1e-9)
    third_grid = np.array([third_offset + index * period_third for index in range(third_last)])
    third_grid = third_grid[(third_grid >= start) & (third_grid < boundary)]
    return_first = math.ceil((boundary - return_offset) / period178 - 1e-9)
    return_last = math.ceil((end - return_offset) / period178 - 1e-9)
    return_grid = np.array([return_offset + index * period178 for index in range(return_first, return_last)])
    return_grid = return_grid[(return_grid >= boundary) & (return_grid < end)]
    grid = np.concatenate([third_grid, return_grid])
    values = at(grid)
    high_residuals = []
    for peak in peaks:
        if not start <= peak["timeMs"] < end or peak["strength"] < 0.18:
            continue
        if peak["timeMs"] < boundary:
            predicted = third_offset + round((peak["timeMs"] - third_offset) / period_third) * period_third
        else:
            predicted = return_offset + round((peak["timeMs"] - return_offset) / period178) * period178
        residual = peak["timeMs"] - predicted
        high_residuals.append((peak["strength"], residual))
    weights = np.array([row[0] for row in high_residuals])
    residuals = np.array([abs(row[1]) for row in high_residuals])
    return {"boundaryMs": boundary, "returnOffsetMs": return_offset, "gridCount": len(grid),
            "envelopeScore": float(values.mean()), "envelopeSum": float(values.sum()),
            "fullWithin3Weighted": float(weights[residuals <= 3].sum() / weights.sum()),
            "fullConcentration6": float(np.sum(weights * np.exp(-0.5 * (residuals / 6) ** 2)) / weights.sum())}


candidates = {12884.423945757944, 13559.0}
for peak in peaks:
    if 11800 <= peak["timeMs"] <= 14500 and peak["strength"] >= 0.12:
        candidates.add(peak["timeMs"])
rows = [measure(value) for value in sorted(candidates)]
rows.sort(key=lambda row: row["envelopeScore"], reverse=True)
best = rows[0]
current = next(row for row in rows if row["boundaryMs"] == 13559.0)
intersection = next(row for row in rows if abs(row["boundaryMs"] - 12884.423945757944) < 1e-6)
summary = {"candidateCount": len(rows), "best": best, "current13559": current, "intersection12884": intersection,
           "improvementOverCurrent": intersection["envelopeScore"] - current["envelopeScore"]}
(ROOT / "return-boundary-scan.json").write_text(json.dumps({"version": "v667-return-boundary-scan-v1",
    "summary": summary, "top10": rows[:10], "candidates": sorted(rows, key=lambda row: row["boundaryMs"])}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("TOP10")
for row in rows[:10]:
    print(json.dumps(row, ensure_ascii=False))
print("V667_RETURN_BOUNDARY_SCAN_WRITTEN")
