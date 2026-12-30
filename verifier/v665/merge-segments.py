# v665: 相邻段单网格合并反证；只在加权包络分数几乎不下降时删除红线。
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy.optimize import differential_evolution

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
rows = json.loads((ROOT / "rounded-segments.json").read_text(encoding="utf-8"))["segments"]
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
times = np.arange(len(env)) * hop_ms


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - bias_ms, times, env, left=0, right=0)


def measure(bpm: float, phase: float, intervals: list[list[float]]) -> dict:
    period = 60000 / bpm
    total = 0.0
    count = 0
    for start, end in intervals:
        grid = np.arange(phase, end, period)
        grid = grid[grid >= start]
        if len(grid):
            total += float(np.sum(at(grid)))
            count += len(grid)
    return {"bpm": bpm, "phaseMs": phase, "gridScore": total / count if count else 0.0, "beats": count}


def fit(intervals: list[list[float]], center_bpm: float) -> dict:
    def objective(values: np.ndarray) -> float:
        return -measure(float(values[0]), float(values[1]), intervals)["gridScore"]
    start = intervals[0][0]
    low, high = center_bpm * 0.996, center_bpm * 1.004
    coarse = []
    for bpm in np.linspace(low, high, 41):
        period = 60000 / bpm
        phases = np.arange(start, start + period, 1.0)
        scores = []
        for phase in phases:
            scores.append(measure(float(bpm), float(phase), intervals)["gridScore"])
        best = int(np.argmax(scores))
        coarse.append((scores[best], float(bpm), float(phases[best])))
    coarse.sort(reverse=True)
    seeds = []
    for row in coarse:
        if all(abs(row[1] - other[1]) > 0.02 or abs(row[2] - other[2]) > 4 for other in seeds):
            seeds.append(row)
        if len(seeds) == 2:
            break
    candidates = []
    for _, seed_bpm, seed_phase in seeds:
        result = differential_evolution(objective, [(max(low, seed_bpm - 0.03), min(high, seed_bpm + 0.03)),
                                                    (seed_phase - 2, seed_phase + 2)], seed=665,
                                        popsize=8, maxiter=35, tol=1e-8, polish=True)
        candidates.append(measure(float(result.x[0]), float(result.x[1]), intervals))
    return max(candidates, key=lambda row: row["gridScore"])


def combined(left: dict, right: dict) -> tuple[dict, dict] | None:
    ratio = max(left["bpm"], right["bpm"]) / min(left["bpm"], right["bpm"])
    short = min(left["endMs"] - left["initialStartMs"], right["endMs"] - right["initialStartMs"]) <= 3000
    if ratio > (1.08 if short else 1.03):
        return None
    left_duration = left["coreEndMs"] - left["coreStartMs"]
    right_duration = right["coreEndMs"] - right["coreStartMs"]
    center = (left["bpm"] * left_duration + right["bpm"] * right_duration) / (left_duration + right_duration)
    intervals = [[left["coreStartMs"], left["coreEndMs"]], [right["coreStartMs"], right["coreEndMs"]]]
    model = fit(intervals, center)
    left_beats = max(1, round(left_duration / (60000 / left["bpm"])))
    right_beats = max(1, round(right_duration / (60000 / right["bpm"])))
    separate = (left["gridScore"] * left_beats + right["gridScore"] * right_beats) / (left_beats + right_beats)
    tolerance = max(0.001, separate * 0.01)
    evidence = {"leftIndex": left["index"], "rightIndex": right["index"], "separateScore": separate,
                "mergedScore": model["gridScore"], "scoreDrop": separate - model["gridScore"], "tolerance": tolerance}
    if model["gridScore"] < separate - tolerance:
        return None
    period = 60000 / model["bpm"]
    offset = round(model["phaseMs"] + round((left["initialStartMs"] - model["phaseMs"]) / period) * period)
    merged = {**left, "endMs": right["endMs"], "coreEndMs": right["coreEndMs"],
              "sourceMemberIndices": left["sourceMemberIndices"] + right["sourceMemberIndices"],
              "bpm": model["bpm"], "phaseMs": model["phaseMs"], "offsetMs": offset, "gridScore": model["gridScore"],
              "mergeEvidence": evidence, "roundingStatus": "merged_audio_grid"}
    return merged, evidence


merge_log = []
changed = True
while changed:
    changed = False
    for index in range(len(rows) - 1):
        result = combined(rows[index], rows[index + 1])
        if result is not None:
            merged, evidence = result
            evidence["newIndex"] = rows[index]["index"]
            merge_log.append(evidence)
            rows[index:index + 2] = [merged]
            changed = True
            print("MERGE", json.dumps(evidence), "BPM", merged["bpm"])
            break

for index, row in enumerate(rows):
    row["index"] = index
summary = {"segmentsBefore": 108, "segmentsAfter": len(rows), "merges": len(merge_log)}
(ROOT / "merged-segments.json").write_text(json.dumps({
    "version": "v665-audio-only-merge-backproof-v1", "summary": summary,
    "mergeLog": merge_log, "segments": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False))
print("V665_MERGE_BACKPROOF_WRITTEN")
