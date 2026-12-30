# v665: 用左右 BPM 的局部网格对照精修边界；首线对齐首个强 onset，弱段保留不确定标记。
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
document = json.loads((ROOT / "merged-segments.json").read_text(encoding="utf-8"))
rows = document["segments"]
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
times = np.arange(len(env)) * hop_ms
peaks = meta["peaks"]
peak_times = [row["timeMs"] for row in peaks]


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - bias_ms, times, env, left=0, right=0)


def nearest(value: float, radius: float) -> dict | None:
    position = bisect.bisect_left(peak_times, value - radius)
    choices = []
    while position < len(peak_times) and peak_times[position] <= value + radius:
        choices.append(peaks[position])
        position += 1
    return min(choices, key=lambda peak: abs(peak["timeMs"] - value)) if choices else None


def local_score(left: dict, right: dict, boundary: float) -> float:
    values = []
    period = 60000 / left["bpm"]
    grid = np.arange(left["phaseMs"], boundary, period)
    grid = grid[grid >= boundary - 1200]
    if len(grid):
        values.extend(at(grid).tolist())
    period = 60000 / right["bpm"]
    grid = np.arange(boundary, boundary + 1200, period)
    if len(grid):
        values.extend(at(grid).tolist())
    return float(np.mean(values)) if values else 0.0


# 首个强 onset 独立于任何谱面；将首线移到同一网格的最近拍。
first_strong = next(row for row in peaks if row["strength"] >= 0.2)
first_period = 60000 / rows[0]["bpm"]
rows[0]["offsetMs"] = round(rows[0]["phaseMs"] + round((first_strong["timeMs"] - rows[0]["phaseMs"]) / first_period) * first_period)
rows[0]["initialStartMs"] = rows[0]["offsetMs"]
rows[0]["boundaryStatus"] = "first_strong_onset"
rows[0]["boundaryEvidence"] = first_strong

for index in range(1, len(rows)):
    left, right = rows[index - 1], rows[index]
    current = right["offsetMs"]
    period = 60000 / right["bpm"]
    if right["gridScore"] < 0.005:
        right["boundaryStatus"] = "preserved_weak_segment"
        right["boundaryEvidence"] = None
        continue
    center_k = round((current - right["phaseMs"]) / period)
    candidates = []
    for k in range(center_k - 8, center_k + 9):
        candidate = right["phaseMs"] + k * period
        if abs(candidate - current) > 1000:
            continue
        onset = nearest(candidate, 3)
        if onset is None:
            continue
        score = local_score(left, right, candidate)
        candidates.append({"offsetMs": round(candidate), "rawOffsetMs": candidate, "score": score, "onset": onset})
    baseline = local_score(left, right, current)
    if not candidates:
        right["boundaryStatus"] = "preserved_no_onset_candidate"
        right["boundaryEvidence"] = {"baselineScore": baseline}
        continue
    best = max(candidates, key=lambda row: row["score"])
    threshold = max(0.0015, baseline * 0.01)
    if best["offsetMs"] != current and best["score"] >= baseline + threshold:
        right["offsetMs"] = best["offsetMs"]
        right["initialStartMs"] = best["offsetMs"]
        left["endMs"] = best["offsetMs"]
        right["boundaryStatus"] = "refined_local_grid"
        right["boundaryEvidence"] = {"baselineScore": baseline, "newScore": best["score"],
                                     "improvement": best["score"] - baseline, "threshold": threshold, "onset": best["onset"]}
    else:
        right["boundaryStatus"] = "preserved_no_sufficient_gain"
        right["boundaryEvidence"] = {"baselineScore": baseline, "bestScore": best["score"],
                                     "bestOffsetMs": best["offsetMs"], "threshold": threshold, "onset": best["onset"]}

# 从最终 offset/BPM 重建每段网格，记录残差和漂移，缺峰不计 0ms。
for index, row in enumerate(rows):
    start = row["offsetMs"]
    end = rows[index + 1]["offsetMs"] if index + 1 < len(rows) else 497006.7800453515
    row["endMs"] = end
    period = 60000 / row["bpm"]
    matched = []
    beat = 0
    while start + beat * period < end:
        value = start + beat * period
        onset = nearest(value, min(10, period / 6))
        if onset is not None:
            matched.append({"beat": beat, "timeMs": value, "residualMs": onset["timeMs"] - value})
        beat += 1
    residuals = [item["residualMs"] for item in matched]
    absolute = sorted(abs(value) for value in residuals)
    even = [item["residualMs"] for item in matched if item["beat"] % 2 == 0]
    odd = [item["residualMs"] for item in matched if item["beat"] % 2 == 1]
    drift = None
    if len(matched) >= 6 and matched[-1]["timeMs"] - matched[0]["timeMs"] >= 1000:
        slope, _, _, _ = theilslopes(np.array(residuals), np.array([item["timeMs"] - start for item in matched]))
        drift = float(slope * (end - start))
    row["finalEvidence"] = {
        "gridCount": len(residuals), "gridMedianMs": statistics.median(residuals) if residuals else None,
        "medianAbsMs": statistics.median(absolute) if absolute else None,
        "p90AbsMs": absolute[math.floor((len(absolute) - 1) * 0.9)] if absolute else None,
        "foldDisagreementMs": abs(statistics.median(even) - statistics.median(odd)) if even and odd else None,
        "driftMs": drift,
        "weak": row["gridScore"] < 0.005 or len(residuals) < 2,
    }

summary = {
    "segments": len(rows), "roundedIntegerBpm": sum(row["bpm"].is_integer() for row in rows),
    "refinedBoundaries": sum(row["boundaryStatus"] == "refined_local_grid" for row in rows),
    "weakSegments": sum(row["finalEvidence"]["weak"] for row in rows),
    "gridMedianWithin3": sum(row["finalEvidence"]["gridMedianMs"] is not None and abs(row["finalEvidence"]["gridMedianMs"]) <= 3 for row in rows),
    "firstOffsetMs": rows[0]["offsetMs"],
}
(ROOT / "refined-segments.json").write_text(json.dumps({
    "version": "v665-audio-only-refined-boundaries-v1", "summary": summary, "segments": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "independent-timing-refined.txt").open("w", encoding="utf-8") as handle:
    handle.write("# v665 AUDIO-ONLY RESEARCH DRAFT; weak segments and boundary ambiguity remain; not final.\n")
    handle.write("# timeMs,beatLength,meter,sampleSet,sampleIndex,volume,uninherited,effects\n")
    for row in rows:
        handle.write(f'{row["offsetMs"]},{60000 / row["bpm"]:.15g},4,2,0,100,1,0\n')
for row in rows:
    if row["boundaryStatus"] == "refined_local_grid":
        print("REFINED", row["index"], row["offsetMs"], row["bpm"], row["boundaryEvidence"])
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("V665_REFINED_BOUNDARIES_WRITTEN")
