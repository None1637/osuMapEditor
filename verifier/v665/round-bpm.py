# v665: 近整数 BPM 的同口径相位重优化、网格分数与残差反证；不读取谱面。
from __future__ import annotations

import bisect
import json
import math
import statistics
from pathlib import Path

import numpy as np
from scipy.optimize import minimize_scalar
from scipy.stats import theilslopes

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
draft = json.loads((ROOT.parent / "v664" / "independent-draft.json").read_text(encoding="utf-8"))["segments"]
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
times = np.arange(len(env)) * hop_ms
peak_times = [row["timeMs"] for row in meta["peaks"]]


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - bias_ms, times, env, left=0, right=0)


def score(phase: float, start: float, end: float, bpm: float) -> float:
    period = 60000 / bpm
    grid = np.arange(phase, end, period)
    grid = grid[grid >= start]
    return float(np.mean(at(grid))) if len(grid) else 0.0


def best_phase(start: float, end: float, bpm: float) -> dict:
    period = 60000 / bpm
    phases = np.arange(start, start + period, 0.25)
    count = int((end - start) / period) + 1
    grid = phases[:, None] + np.arange(count)[None, :] * period
    valid = grid < end
    values = at(grid)
    scores = np.sum(values * valid, axis=1) / np.maximum(1, np.sum(valid, axis=1))
    index = int(np.argmax(scores))
    center = float(phases[index])
    result = minimize_scalar(lambda phase: -score(phase, start, end, bpm), bounds=(center - 0.5, center + 0.5), method="bounded")
    phase = float(result.x)
    return {"bpm": bpm, "phaseMs": phase, "gridScore": -float(result.fun)}


def nearest(value: float, radius: float) -> float | None:
    position = bisect.bisect_left(peak_times, value - radius)
    choices = []
    while position < len(peak_times) and peak_times[position] <= value + radius:
        choices.append(peak_times[position])
        position += 1
    return min(choices, key=lambda peak: abs(peak - value)) if choices else None


def residual_stats(model: dict, start: float, end: float) -> dict:
    period = 60000 / model["bpm"]
    rows = []
    beat = 0
    while model["phaseMs"] + beat * period < end:
        value = model["phaseMs"] + beat * period
        if value >= start:
            peak = nearest(value, min(10, period / 6))
            if peak is not None:
                rows.append((value, peak - value))
        beat += 1
    residuals = [row[1] for row in rows]
    absolute = sorted(abs(value) for value in residuals)
    drift = None
    if len(rows) >= 6 and rows[-1][0] - rows[0][0] >= 1000:
        slope, _, _, _ = theilslopes(np.array([row[1] for row in rows]), np.array([row[0] - start for row in rows]))
        drift = float(slope * (end - start))
    return {"count": len(rows), "medianMs": statistics.median(residuals) if residuals else None,
            "medianAbsMs": statistics.median(absolute) if absolute else None,
            "p90AbsMs": absolute[math.floor((len(absolute) - 1) * 0.9)] if absolute else None,
            "driftMs": drift}


rows = []
for row in draft:
    start, end = row["coreStartMs"], row["coreEndMs"]
    raw = best_phase(start, end, row["bpm"])
    raw_stats = residual_stats(raw, start, end)
    integer = round(raw["bpm"])
    distance = abs(raw["bpm"] - integer)
    status = "not_near_integer"
    selected = raw
    selected_stats = raw_stats
    rounded = None
    rounded_stats = None
    score_drop = None
    if distance <= 0.15:
        rounded = best_phase(start, end, float(integer))
        rounded_stats = residual_stats(rounded, start, end)
        score_drop = raw["gridScore"] - rounded["gridScore"]
        score_ok = score_drop <= max(0.0005, raw["gridScore"] * 0.005)
        residual_ok = rounded_stats["medianAbsMs"] is None or rounded_stats["medianAbsMs"] <= max(3.0, (raw_stats["medianAbsMs"] or 0) + 0.5)
        drift_ok = rounded_stats["driftMs"] is None or abs(rounded_stats["driftMs"]) <= max(3.0, abs(raw_stats["driftMs"] or 0) + 1.0)
        # 时间是主判据：中位/p90 绝对残差和漂移几乎不变或改善，就应采用更简单的整数模型。
        timing_ok = (
            rounded_stats["medianAbsMs"] is not None and raw_stats["medianAbsMs"] is not None
            and rounded_stats["medianAbsMs"] <= raw_stats["medianAbsMs"] + 0.5
            and (rounded_stats["p90AbsMs"] is None or raw_stats["p90AbsMs"] is None
                 or rounded_stats["p90AbsMs"] <= raw_stats["p90AbsMs"] + 1.0)
            and (rounded_stats["driftMs"] is None or raw_stats["driftMs"] is None
                 or abs(rounded_stats["driftMs"]) <= abs(raw_stats["driftMs"]) + 1.0)
        )
        weak = raw["gridScore"] < 0.005
        if (timing_ok or (score_ok and residual_ok and drift_ok)) and not weak:
            selected, selected_stats = rounded, rounded_stats
            status = "accepted_integer_timing" if timing_ok else "accepted_integer_score"
        elif weak:
            status = "rejected_weak_evidence"
        elif not score_ok:
            status = "rejected_score"
        else:
            status = "rejected_residual_or_drift"
    period = 60000 / selected["bpm"]
    offset = round(selected["phaseMs"] + round((row["initialStartMs"] - selected["phaseMs"]) / period) * period)
    output = {**row, "rawBpm": row["bpm"], "bpm": selected["bpm"], "phaseMs": selected["phaseMs"],
              "offsetMs": offset, "gridScore": selected["gridScore"], "roundingStatus": status,
              "integerCandidateBpm": float(integer), "distanceToIntegerBpm": distance,
              "rawCoreGridScore": raw["gridScore"], "roundedCoreGridScore": None if rounded is None else rounded["gridScore"],
              "roundingScoreDrop": score_drop, "coreResidual": selected_stats, "rawCoreResidual": raw_stats,
              "roundedCoreResidual": rounded_stats}
    rows.append(output)
    if distance <= 0.15:
        print(f'#{row["index"]:03d} raw={raw["bpm"]:.6f} integer={integer} {status} '
              f'score={raw["gridScore"]:.6f}->{rounded["gridScore"]:.6f} drop={score_drop:.6g} '
              f'drift={raw_stats["driftMs"]}->{rounded_stats["driftMs"]}')
summary = {"segments": len(rows), "acceptedInteger": sum(row["roundingStatus"].startswith("accepted_integer") for row in rows),
           "acceptedByTiming": sum(row["roundingStatus"] == "accepted_integer_timing" for row in rows),
           "acceptedByScore": sum(row["roundingStatus"] == "accepted_integer_score" for row in rows),
           "rejectedScore": sum(row["roundingStatus"] == "rejected_score" for row in rows),
           "rejectedResidualOrDrift": sum(row["roundingStatus"] == "rejected_residual_or_drift" for row in rows),
           "rejectedWeak": sum(row["roundingStatus"] == "rejected_weak_evidence" for row in rows)}
(ROOT / "rounded-segments.json").write_text(json.dumps({
    "version": "v665-audio-only-rounded-bpm-v1", "summary": summary, "segments": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False))
print("V665_ROUNDED_BPM_WRITTEN")
