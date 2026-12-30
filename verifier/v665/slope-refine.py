# v665: 对最终段内漂移超 3ms 的段做锚定 offset 的 BPM 斜率修正反证。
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
document = json.loads((ROOT / "refined-segments.json").read_text(encoding="utf-8"))
rows = document["segments"]
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
times = np.arange(len(env)) * hop_ms
peak_times = [row["timeMs"] for row in meta["peaks"]]


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - bias_ms, times, env, left=0, right=0)


def nearest(value: float, radius: float) -> float | None:
    position = bisect.bisect_left(peak_times, value - radius)
    choices = []
    while position < len(peak_times) and peak_times[position] <= value + radius:
        choices.append(peak_times[position])
        position += 1
    return min(choices, key=lambda peak: abs(peak - value)) if choices else None


def evidence(bpm: float, offset: float, end: float) -> dict:
    period = 60000 / bpm
    matched = []
    beat = 0
    while offset + beat * period < end:
        value = offset + beat * period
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
        slope, _, _, _ = theilslopes(np.array(residuals), np.array([row["timeMs"] - offset for row in matched]))
        drift = float(slope * (end - offset))
    grid = np.array([row["timeMs"] for row in matched]) if matched else np.arange(offset, end, period)
    full_grid = np.arange(offset, end, period)
    return {"gridCount": len(residuals), "gridMedianMs": statistics.median(residuals) if residuals else None,
            "medianAbsMs": statistics.median(absolute) if absolute else None,
            "p90AbsMs": absolute[math.floor((len(absolute) - 1) * 0.9)] if absolute else None,
            "foldDisagreementMs": abs(statistics.median(even) - statistics.median(odd)) if even and odd else None,
            "driftMs": drift, "gridScore": float(np.mean(at(full_grid))) if len(full_grid) else 0.0,
            "weak": len(residuals) < 2}


def best_offset(bpm: float, offset: float, end: float) -> tuple[float, float]:
    period = 60000 / bpm
    def score(value: float) -> float:
        grid = np.arange(value, end, period)
        return float(np.mean(at(grid))) if len(grid) else 0.0
    candidates = np.arange(offset - 3, offset + 3.0001, 0.25)
    scores = [score(value) for value in candidates]
    center = float(candidates[int(np.argmax(scores))])
    result = minimize_scalar(lambda value: -score(value), bounds=(center - 0.5, center + 0.5), method="bounded")
    return float(result.x), -float(result.fun)


changes = []
for index, row in enumerate(rows):
    old = row["finalEvidence"]
    drift = old["driftMs"]
    if drift is None or abs(drift) <= 3:
        continue
    duration = row["endMs"] - row["offsetMs"]
    corrected = row["bpm"] / (1 + drift / duration)
    candidates = [corrected]
    if abs(corrected - round(corrected)) <= 0.15:
        candidates.append(float(round(corrected)))
    alternatives = []
    for bpm in candidates:
        offset, _ = best_offset(bpm, row["offsetMs"], row["endMs"])
        result = evidence(bpm, offset, row["endMs"])
        if result["driftMs"] is None:
            continue
        drift_gain = abs(drift) - abs(result["driftMs"])
        median_ok = result["medianAbsMs"] <= old["medianAbsMs"] + 0.5
        p90_ok = result["p90AbsMs"] <= old["p90AbsMs"] + 1.0
        fold_ok = result["foldDisagreementMs"] is None or old["foldDisagreementMs"] is None or result["foldDisagreementMs"] <= old["foldDisagreementMs"] + 1.0
        if drift_gain >= 1 and median_ok and p90_ok and fold_ok:
            quality = result["medianAbsMs"] + 0.25 * result["p90AbsMs"] + 0.2 * abs(result["driftMs"])
            alternatives.append({"bpm": bpm, "offsetMs": round(offset), "evidence": result, "driftGain": drift_gain, "quality": quality})
    if alternatives:
        best = min(alternatives, key=lambda item: item["quality"])
        changes.append({"index": index, "oldBpm": row["bpm"], "newBpm": best["bpm"], "oldOffsetMs": row["offsetMs"],
                        "newOffsetMs": best["offsetMs"], "oldEvidence": old, "newEvidence": best["evidence"]})
        row["bpm"] = best["bpm"]
        row["offsetMs"] = best["offsetMs"]
        row["initialStartMs"] = best["offsetMs"]
        row["phaseMs"] = best["offsetMs"]
        row["finalEvidence"] = best["evidence"]
        row["slopeCorrection"] = changes[-1]
        print("SLOPE_ACCEPT", json.dumps(changes[-1]))
    else:
        row["slopeCorrection"] = {"status": "rejected_no_robust_improvement", "candidateBpm": corrected}
        print("SLOPE_REJECT", index, row["bpm"], "candidate", corrected, "oldDrift", drift)

summary = {"segments": len(rows), "slopeCandidates": sum("slopeCorrection" in row for row in rows),
           "accepted": len(changes), "remainingDriftOver3": sum(abs(row["finalEvidence"]["driftMs"] or 0) > 3 for row in rows),
           "gridMedianWithin3": sum(row["finalEvidence"]["gridMedianMs"] is not None and abs(row["finalEvidence"]["gridMedianMs"]) <= 3 for row in rows)}
(ROOT / "slope-refined-segments.json").write_text(json.dumps({
    "version": "v665-audio-only-slope-refinement-v1", "summary": summary, "changes": changes, "segments": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "independent-timing-refined.txt").open("w", encoding="utf-8") as handle:
    handle.write("# v665 AUDIO-ONLY RESEARCH DRAFT; weak segments and residual outliers remain; not final.\n")
    handle.write("# timeMs,beatLength,meter,sampleSet,sampleIndex,volume,uninherited,effects\n")
    for row in rows:
        handle.write(f'{row["offsetMs"]},{60000 / row["bpm"]:.15g},4,2,0,100,1,0\n')
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("V665_SLOPE_REFINEMENT_WRITTEN")
