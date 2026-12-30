# v664: 纯音频节拍相位网格探针；用半拍负对照检查二倍细分谐波。
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy.optimize import differential_evolution

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
frame_times = np.arange(len(env)) * hop_ms


def envelope_at(times: np.ndarray) -> np.ndarray:
    return np.interp(times - bias_ms, frame_times, env, left=0, right=0)


def measure(bpm: float, phase: float, start: float, end: float) -> dict:
    period = 60000 / bpm
    grid = np.arange(phase, end, period)
    grid = grid[grid >= start]
    half = grid + period / 2
    score = float(np.mean(envelope_at(grid))) if len(grid) else 0.0
    half_score = float(np.mean(envelope_at(half))) if len(half) else 0.0
    return {"bpm": bpm, "phaseMs": phase, "beats": len(grid), "score": score,
            "halfBeatScore": half_score, "scoreAdvantage": score - half_score}


def fit(start: float, end: float) -> dict:
    def objective(values: np.ndarray) -> float:
        bpm, phase = values
        return -measure(float(bpm), float(phase), start, end)["score"]
    bounds = [(170, 200), (start, start + 60000 / 170)]
    result = differential_evolution(objective, bounds, seed=664, popsize=15, maxiter=90, tol=1e-9, polish=True)
    bpm, phase = map(float, result.x)
    # 相位按周期折回，避免不同窗口输出相差整数拍却看似不一致。
    period = 60000 / bpm
    phase = start + ((phase - start) % period)
    return measure(bpm, phase, start, end)


windows = [[22000, 28000], [22000, 30000], [22000, 32000], [22000, 36000], [24000, 32000], [24000, 36000], [28000, 36000]]
rows = []
for start, end in windows:
    row = fit(start, end)
    rows.append({"startMs": start, "endMs": end, **row})
    print(f'WINDOW {start}..{end}: {row["bpm"]:.5f} BPM phase={row["phaseMs"]:.3f} ms beats={row["beats"]} '
          f'score={row["score"]:.5f} half={row["halfBeatScore"]:.5f} advantage={row["scoreAdvantage"]:.5f}')
(ROOT / "grid-probe.json").write_text(json.dumps({
    "version": "v664-audio-only-grid-probe-v1", "searchBpm": [170, 200], "windows": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
print("V664_AUDIO_ONLY_GRID_PROBE_WRITTEN")
