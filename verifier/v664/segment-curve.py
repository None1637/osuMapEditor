# v664: 合并纯音频 tempo 曲线平台，并在去除过渡窗后的核心区间精修 BPM/相位。
from __future__ import annotations

import json
import statistics
from pathlib import Path

import numpy as np
from scipy.optimize import differential_evolution

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
curve = json.loads((ROOT / "tempo-curve.json").read_text(encoding="utf-8"))["selected"]
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
times = np.arange(len(env)) * hop_ms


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
        bpm, phase = values
        return -measure(float(bpm), float(phase), start, end)["gridScore"]
    low = center_bpm * 0.994
    high = center_bpm * 1.006
    # 先粗扫 BPM×相位，避免二维随机优化在密集 onset 中落入错误局部峰。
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
        bpm, phase = map(float, result.x)
        candidates.append(measure(bpm, phase, start, end))
    best = max(candidates, key=lambda row: row["gridScore"])
    best["phaseMs"] = start + ((best["phaseMs"] - start) % (60000 / best["bpm"]))
    return best


runs = []
for row in curve:
    if not runs or abs(np.log(row["bpm"] / runs[-1]["rows"][-1]["bpm"])) > 0.0075:
        runs.append({"rows": [row]})
    else:
        runs[-1]["rows"].append(row)

segments = []
for index, run in enumerate(runs):
    rows = run["rows"]
    rough_start = rows[0]["startMs"]
    rough_end = rows[-1]["endMs"]
    fit_start = rough_start + (2000 if len(rows) > 1 else 0)
    fit_end = rough_end - (2000 if len(rows) > 1 else 0)
    center = statistics.median(row["bpm"] for row in rows)
    refined = fit(fit_start, fit_end, center)
    segments.append({"index": index, "roughStartMs": rough_start, "roughEndMs": rough_end,
                     "fitStartMs": fit_start, "fitEndMs": fit_end, "windowCount": len(rows),
                     "curveMedianBpm": center, **refined})
    print(f'#{index:03d} rough={rough_start:.0f}..{rough_end:.0f} fit={fit_start:.0f}..{fit_end:.0f} '
          f'windows={len(rows)} curve={center:.3f} refined={refined["bpm"]:.5f} phase={refined["phaseMs"]:.3f} '
          f'grid={refined["gridScore"]:.4f} advantage={refined["gridAdvantage"]:.4f}')
(ROOT / "independent-segments.json").write_text(json.dumps({
    "version": "v664-audio-only-independent-segments-v1", "segments": segments,
}, ensure_ascii=False, indent=2), encoding="utf-8")
print("V664_INDEPENDENT_SEGMENTS_WRITTEN", len(segments))
