# v667: 用完整包络而非人工选峰，复核第2/3/4段单网格连续性及半拍负对照。
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32)
times = np.arange(len(env)) * meta["hopMs"]


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - meta["biasMs"], times, env, left=0, right=0)


def score(offset: float, bpm: float, start: float, end: float, phase_units: float = 0.0) -> dict:
    period = 60000 / bpm
    phase = offset + phase_units * period
    grid = np.arange(phase, end, period)
    grid = grid[grid >= start]
    values = at(grid)
    return {"beats": len(grid), "score": float(values.mean()), "sum": float(values.sum())}


regions = [("line2", 6959.0, 8537.0, 6959.0, 178.0),
           ("line3", 8537.0, 13559.0, 8537.0, 179.39682876314612),
           ("line4", 13559.0, 17268.0, 13559.0, 178.0)]
results = []
for name, start, end, current_offset, current_bpm in regions:
    period = 60000 / 178
    single_offset = 2097.907702123173 + np.ceil((start - 2097.907702123173) / period) * period
    for model, offset, bpm in (("current", current_offset, current_bpm), ("single178", single_offset, 178.0)):
        row = {"region": name, "model": model, "firstGridMs": offset, "bpm": bpm,
               "grid": score(offset, bpm, start, end),
               "quarterBeatControl": score(offset, bpm, start, end, 0.25),
               "halfBeatControl": score(offset, bpm, start, end, 0.5)}
        row["gridAdvantageOverHalf"] = row["grid"]["score"] - row["halfBeatControl"]["score"]
        results.append(row)
        print(json.dumps(row, ensure_ascii=False))
(ROOT / "envelope-continuity.json").write_text(json.dumps({
    "version": "v667-full-envelope-continuity-v1", "results": results,
    "note": "包络分数只是辅助证据；密集音符下必须与强音整数拍/半拍覆盖和人工图核查共同使用。",
}, ensure_ascii=False, indent=2), encoding="utf-8")
print("V667_ENVELOPE_CONTINUITY_WRITTEN")
