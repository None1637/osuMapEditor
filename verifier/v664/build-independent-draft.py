# v664: 谐波孤岛合并、边界内核心重拟合、独立红线草案；推断不读取谱面。
from __future__ import annotations

import bisect
import json
import statistics
from pathlib import Path

import numpy as np
from scipy.optimize import differential_evolution

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
segments = json.loads((ROOT / "independent-segments.json").read_text(encoding="utf-8"))["segments"]
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
times = np.arange(len(env)) * hop_ms
peak_times = [row["timeMs"] for row in meta["peaks"]]


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - bias_ms, times, env, left=0, right=0)


def measure(bpm: float, phase: float, start: float, end: float) -> dict:
    period = 60000 / bpm
    grid = np.arange(phase, end, period)
    grid = grid[grid >= start]
    value = float(np.mean(at(grid))) if len(grid) else 0.0
    half = float(np.mean(at(grid + period / 2))) if len(grid) else 0.0
    return {"bpm": bpm, "phaseMs": phase, "gridScore": value, "halfBeatScore": half,
            "gridAdvantage": value - half, "beats": len(grid)}


def fit(start: float, end: float, center_bpm: float) -> dict:
    def objective(values: np.ndarray) -> float:
        return -measure(float(values[0]), float(values[1]), start, end)["gridScore"]
    low, high = center_bpm * 0.994, center_bpm * 1.006
    coarse = []
    for bpm in np.linspace(low, high, 61):
        period = 60000 / bpm
        phases = np.arange(start, start + period, 1.0)
        count = int((end - start) / period) + 1
        grid = phases[:, None] + np.arange(count)[None, :] * period
        valid = grid < end
        values = at(grid)
        scores = np.sum(values * valid, axis=1) / np.maximum(1, np.sum(valid, axis=1))
        best = int(np.argmax(scores))
        coarse.append((float(scores[best]), float(bpm), float(phases[best])))
    coarse.sort(reverse=True)
    seeds = []
    for row in coarse:
        if all(abs(row[1] - other[1]) > 0.025 or abs(row[2] - other[2]) > 4 for other in seeds):
            seeds.append(row)
        if len(seeds) == 3:
            break
    candidates = []
    for _, seed_bpm, seed_phase in seeds:
        result = differential_evolution(objective, [(max(low, seed_bpm - 0.04), min(high, seed_bpm + 0.04)),
                                                    (seed_phase - 2, seed_phase + 2)], seed=664,
                                        popsize=10, maxiter=45, tol=1e-8, polish=True)
        candidates.append(measure(float(result.x[0]), float(result.x[1]), start, end))
    best = max(candidates, key=lambda row: row["gridScore"])
    best["phaseMs"] = start + ((best["phaseMs"] - start) % (60000 / best["bpm"]))
    return best


def nearest_peak(value: float, radius: float) -> float | None:
    position = bisect.bisect_left(peak_times, value - radius)
    choices = []
    while position < len(peak_times) and peak_times[position] <= value + radius:
        choices.append(peak_times[position])
        position += 1
    return min(choices, key=lambda peak: abs(peak - value)) if choices else None


groups = [{"members": [row], "roughStartMs": row["roughStartMs"], "roughEndMs": row["roughEndMs"],
           "curveMedianBpm": row["curveMedianBpm"]} for row in segments]
changed = True
while changed:
    changed = False
    merged = []
    index = 0
    while index < len(groups):
        current = groups[index]
        if index + 1 < len(groups):
            following = groups[index + 1]
            if abs(np.log(current["curveMedianBpm"] / following["curveMedianBpm"])) < 0.0015:
                current["members"] += following["members"]
                current["roughEndMs"] = following["roughEndMs"]
                current["curveMedianBpm"] = statistics.median(row["curveMedianBpm"] for row in current["members"])
                groups[index + 1] = current
                changed = True
                index += 1
                continue
        merged.append(current)
        index += 1
    groups = merged
    if len(groups) >= 3:
        for index in range(1, len(groups) - 1):
            previous, current, following = groups[index - 1:index + 2]
            same_neighbors = abs(np.log(previous["curveMedianBpm"] / following["curveMedianBpm"])) < 0.005
            ratio = current["curveMedianBpm"] / previous["curveMedianBpm"]
            harmonic = min(abs(np.log(ratio / 0.5)), abs(np.log(ratio / 2))) < 0.015
            singleton = len(current["members"]) == 1 and current["members"][0]["windowCount"] == 1
            if same_neighbors and harmonic and singleton:
                previous["members"] += current["members"] + following["members"]
                previous["roughEndMs"] = following["roughEndMs"]
                previous["curveMedianBpm"] = statistics.median(row["curveMedianBpm"] for row in previous["members"])
                groups[index - 1:index + 2] = [previous]
                changed = True
                break

boundaries = [0.0]
for index in range(1, len(groups)):
    boundaries.append((groups[index - 1]["roughEndMs"] + groups[index]["roughStartMs"]) / 2)
boundaries.append(497006.7800453515)

rows = []
for index, group in enumerate(groups):
    start, end = boundaries[index:index + 2]
    core_start = start + (1000 if index > 0 else 0)
    core_end = end - (1000 if index + 1 < len(groups) else 0)
    if core_end - core_start < 3000:
        core_start, core_end = start, end
    refined = fit(core_start, core_end, group["curveMedianBpm"])
    period = 60000 / refined["bpm"]
    offset = refined["phaseMs"] + round((start - refined["phaseMs"]) / period) * period
    offset = round(offset)
    grid = []
    beat = 0
    while offset + beat * period < end:
        value = offset + beat * period
        if value >= start:
            peak = nearest_peak(value, min(10, period / 6))
            if peak is not None:
                grid.append({"beat": beat, "residualMs": peak - value})
        beat += 1
    residuals = [row["residualMs"] for row in grid]
    even = [row["residualMs"] for row in grid if row["beat"] % 2 == 0]
    odd = [row["residualMs"] for row in grid if row["beat"] % 2 == 1]
    row = {"index": index, "sourceMemberIndices": [member["index"] for member in group["members"]],
           "initialStartMs": start, "endMs": end, "coreStartMs": core_start, "coreEndMs": core_end,
           "offsetMs": offset, **refined, "gridCount": len(residuals),
           "gridMedianMs": statistics.median(residuals) if residuals else None,
           "gridFoldDisagreementMs": abs(statistics.median(even) - statistics.median(odd)) if even and odd else None}
    rows.append(row)
    print(f'#{index:03d} {offset:.0f}..{end:.0f} bpm={refined["bpm"]:.5f} core={core_start:.0f}..{core_end:.0f} '
          f'gridN={len(residuals)} median={row["gridMedianMs"]} score={refined["gridScore"]:.4f}')

(ROOT / "independent-draft.json").write_text(json.dumps({
    "version": "v664-audio-only-independent-draft-v1", "segments": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "independent-timing-draft.txt").open("w", encoding="utf-8") as handle:
    handle.write("# v664 AUDIO-ONLY DRAFT; boundaries and harmonic ambiguity still under review; not final.\n")
    handle.write("# timeMs,beatLength,meter,sampleSet,sampleIndex,volume,uninherited,effects\n")
    for row in rows:
        handle.write(f'{row["offsetMs"]},{60000 / row["bpm"]:.15g},4,2,0,100,1,0\n')
print("V664_INDEPENDENT_DRAFT_WRITTEN", len(rows))
