# v667: 比较当前四段与最小相位模型；8537切分强音不能单独证明179.3968 BPM。
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32)
times = np.arange(len(env)) * meta["hopMs"]
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
period178 = 60000 / 178
first = 2097.907702123173
return_phase = first + 19 * period178
models = {
    "current": [(2098.0, 178.0), (6959.0, 178.0), (8537.0, 179.39682876314612), (13559.0, 178.0)],
    "minimalPhase": [(first, 178.0), (6959.0, 178.0), (return_phase, 178.0)],
    "single178": [(first, 178.0)],
    "moveReturnTo12883": [(2098.0, 178.0), (6959.0, 178.0), (8537.0, 179.39682876314612),
                           (first + 32 * period178, 178.0)],
}


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - meta["biasMs"], times, env, left=0, right=0)


def model_grids(model: list[tuple[float, float]], start: float, end: float, subdivision: int = 1) -> list[float]:
    values = []
    for index, (offset, bpm) in enumerate(model):
        segment_end = min(end, model[index + 1][0] if index + 1 < len(model) else end)
        segment_start = max(start, offset)
        if segment_end <= segment_start:
            continue
        unit = 60000 / bpm / subdivision
        first_index = math.ceil((segment_start - offset) / unit - 1e-9)
        last_index = math.ceil((segment_end - offset) / unit - 1e-9)
        for beat in range(first_index, last_index):
            value = offset + beat * unit
            if start <= value < end:
                values.append(value)
    return sorted(set(values))


def active_point(model: list[tuple[float, float]], time_ms: float) -> tuple[float, float]:
    return [point for point in model if point[0] <= time_ms + 1e-6][-1]


regions = [("line2", 6959.0, 8537.0), ("line3", 8537.0, 13559.0), ("line4", 13559.0, 17268.0),
           ("pre12884", 8537.0, first + 32 * period178), ("post12884", first + 32 * period178, 17268.0),
           ("combined", 6959.0, 17268.0), ("returnCombined", return_phase, 17268.0)]
results = []
for region, start, end in regions:
    for name, model in models.items():
        grid = np.array(model_grids(model, start, end))
        values = at(grid)
        high = [row for row in bands["high"] if start <= row["timeMs"] < end and row["strength"] >= 0.12]
        residual_rows = []
        for peak in high:
            offset, bpm = active_point(model, peak["timeMs"])
            period = 60000 / bpm
            subdivision = 2 if region == "line2" else 1
            unit = period / subdivision
            predicted = offset + round((peak["timeMs"] - offset) / unit) * unit
            residual_rows.append({**peak, "residualMs": peak["timeMs"] - predicted})
        weights = np.array([row["strength"] for row in residual_rows])
        residuals = np.array([abs(row["residualMs"]) for row in residual_rows])
        row = {"region": region, "model": name, "gridCount": len(grid),
               "envelopeScore": float(values.mean()), "envelopeSum": float(values.sum()),
               "highCount": len(high),
               "highWithin3Weighted": float(weights[residuals <= 3].sum() / weights.sum()) if len(weights) else None,
               "highConcentration6": float(np.sum(weights * np.exp(-0.5 * (residuals / 6) ** 2)) / weights.sum()) if len(weights) else None}
        results.append(row)

# 回到首条178相位的边界证据：低/中频主拍约在8502，8537是35 ms后的另一强音。
boundary_peaks = {}
for name, peaks in bands.items():
    boundary_peaks[name] = [row for row in peaks if 8460 <= row["timeMs"] <= 8560 and row["strength"] >= 0.12]
summary = {"candidateStatus": "rejected", "candidateReturnPhaseMs": return_phase,
           "candidateDescription": "8537改为8502/178并删除第4根",
           "rejectionReason": "12884之前包络0.04248低于当前179.3968的0.06275；合并区间也劣于提前返回178的模型。",
           "keptLine2Reason": "同为178 BPM但有独立相位重置证据；不能仅按BPM相同合并。",
           "preferredModel": "moveReturnTo12883"}
(ROOT / "minimal-opening.json").write_text(json.dumps({"version": "v667-minimal-opening-phase-v1",
    "summary": summary, "models": models, "results": results, "boundaryPeaks": boundary_peaks}, ensure_ascii=False, indent=2), encoding="utf-8")
for region, _, _ in regions:
    print("\n", region)
    for row in results:
        if row["region"] == region:
            print(json.dumps(row, ensure_ascii=False))
print("\nSUMMARY", json.dumps(summary, ensure_ascii=False, indent=2))
print("V667_MINIMAL_OPENING_WRITTEN")
