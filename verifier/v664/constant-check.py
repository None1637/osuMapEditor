# v664: 固定音频估计 BPM，独立优化各小窗相位，检查恒速是否发生相位漂移。
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy.optimize import minimize_scalar

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
frame_times = np.arange(len(env)) * hop_ms
BPM = 184.0
PERIOD = 60000 / BPM


def at(times: np.ndarray) -> np.ndarray:
    return np.interp(times - bias_ms, frame_times, env, left=0, right=0)


def score(phase: float, start: float, end: float, bpm: float = BPM) -> float:
    period = 60000 / bpm
    grid = np.arange(phase, end, period)
    grid = grid[grid >= start]
    return float(np.mean(at(grid))) if len(grid) else 0.0


def best_phase(start: float, end: float) -> dict:
    phases = np.arange(start, start + PERIOD, 0.25)
    scores = np.array([score(phase, start, end) for phase in phases])
    index = int(np.argmax(scores))
    center = float(phases[index])
    optimized = minimize_scalar(lambda value: -score(value, start, end), bounds=(center - 0.5, center + 0.5), method="bounded")
    phase = float(optimized.x)
    return {"phaseMs": phase, "score": -float(optimized.fun), "halfBeatScore": score(phase + PERIOD / 2, start, end)}


reference = best_phase(22000, 36000)
reference_phase = reference["phaseMs"]
rows = []
for start in range(20000, 38000, 2000):
    end = start + 4000
    row = best_phase(start, end)
    delta = (row["phaseMs"] - reference_phase + PERIOD / 2) % PERIOD - PERIOD / 2
    rows.append({"startMs": start, "endMs": end, **row, "deltaFromReferenceMs": delta})
    print(f'{start}..{end}: phase={row["phaseMs"]:.3f} delta={delta:+.3f} ms score={row["score"]:.5f} half={row["halfBeatScore"]:.5f}')
(ROOT / "constant-184-check.json").write_text(json.dumps({
    "version": "v664-audio-only-constant-184-check-v1", "bpm": BPM, "reference": reference, "windows": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
print("REFERENCE", json.dumps(reference))
print("V664_CONSTANT_184_CHECK_WRITTEN")
