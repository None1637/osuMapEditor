# v668: 分离固定21649起点与自由相位拟合，检查162取整、残差漂移和分频段稳定性。
from __future__ import annotations

import bisect
import json
import math
import statistics
from pathlib import Path

import numpy as np
from scipy.stats import theilslopes

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
times = np.arange(len(env)) * meta["hopMs"]
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
start, end = 21649.0, 27042.0


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - meta["biasMs"], times, env, left=0, right=0)


def measure(bpm: float, offset: float) -> dict:
    period = 60000 / bpm
    grid = np.arange(offset, end, period)
    grid = grid[grid >= start]
    return {"bpm": bpm, "offsetMs": offset, "score": float(at(grid).mean()),
            "halfBeatScore": float(at(grid + period / 2).mean()), "beats": len(grid)}


fixed_offset = []
for bpm in np.arange(158, 166.0001, 0.005):
    fixed_offset.append(measure(float(bpm), start))
fixed_offset.sort(key=lambda row: row["score"], reverse=True)
best_fixed = fixed_offset[0]
integer162 = measure(162, start)
free = json.loads((ROOT / "variable-section-probe.json").read_text(encoding="utf-8"))["regions"][0]["free"]["selected"]
models = {"fixed21649Best": best_fixed, "fixed21649Integer162": integer162,
          "freeEnvelope": {"bpm": free["bpm"], "offsetMs": free["phaseMs"] - 60000 / free["bpm"],
                           "score": free["score"], "beats": free["beats"]},
          "continuous178": measure(178, 2097.907702123173 + round((start - 2097.907702123173) / (60000 / 178)) * (60000 / 178))}

residual_report = {}
for model_name, model in models.items():
    period = 60000 / model["bpm"]
    grid = np.arange(model["offsetMs"], end, period)
    grid = grid[grid >= start]
    model_rows = {}
    for band_name in ("full", "mid", "high"):
        peaks = bands[band_name]
        peak_times = [row["timeMs"] for row in peaks]
        matches = []
        for beat, value in enumerate(grid):
            position = bisect.bisect_left(peak_times, value - 20)
            choices = []
            while position < len(peak_times) and peak_times[position] <= value + 20:
                choices.append(peaks[position])
                position += 1
            if choices:
                peak = min(choices, key=lambda row: abs(row["timeMs"] - value))
                matches.append({"beat": beat, "gridMs": value, "timeMs": peak["timeMs"],
                                "strength": peak["strength"], "residualMs": peak["timeMs"] - value})
        residuals = [row["residualMs"] for row in matches]
        absolute = sorted(abs(value) for value in residuals)
        even = [row["residualMs"] for row in matches if row["beat"] % 2 == 0]
        odd = [row["residualMs"] for row in matches if row["beat"] % 2 == 1]
        drift = None
        if len(matches) >= 6:
            slope, _, _, _ = theilslopes(np.array(residuals), np.array([row["beat"] for row in matches]))
            drift = float(slope * (len(grid) - 1))
        model_rows[band_name] = {"count": len(matches), "medianAbsMs": statistics.median(absolute) if absolute else None,
            "p90AbsMs": absolute[math.floor((len(absolute) - 1) * 0.9)] if absolute else None,
            "within3": int(sum(abs(value) <= 3 for value in residuals)),
            "within6": int(sum(abs(value) <= 6 for value in residuals)),
            "foldDisagreementMs": abs(statistics.median(even) - statistics.median(odd)) if even and odd else None,
            "driftMs": drift, "matches": matches}
    residual_report[model_name] = model_rows

summary = {"bestFixed21649": best_fixed, "integer162": integer162,
           "integerScoreDrop": best_fixed["score"] - integer162["score"],
           "warning": "固定21649最佳值和整数162只是候选；网格最近峰仍可能选到切分音，需结合人工参照和跨段持续性。"}
(ROOT / "variable-162-check.json").write_text(json.dumps({"version": "v668-variable-162-check-v1",
    "summary": summary, "models": models, "residuals": residual_report,
    "topFixedOffset": fixed_offset[:10]}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False, indent=2))
for model_name, rows in residual_report.items():
    print("\nMODEL", model_name, models[model_name])
    for band, row in rows.items():
        print(band, {key: value for key, value in row.items() if key != "matches"})
print("V668_VARIABLE_162_CHECK_WRITTEN")
