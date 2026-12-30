# v668: 在人工确认的真实变速区间内做整段/折间tempo探针；不再把局部包络直接当红线。
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
env = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32).astype(np.float64)
times = np.arange(len(env)) * meta["hopMs"]


def at(values: np.ndarray) -> np.ndarray:
    return np.interp(values - meta["biasMs"], times, env, left=0, right=0)


def measure(bpm: float, phase: float, start: float, end: float) -> dict:
    period = 60000 / bpm
    grid = np.arange(phase, end, period)
    grid = grid[grid >= start]
    score = float(at(grid).mean()) if len(grid) else 0.0
    half = float(at(grid + period / 2).mean()) if len(grid) else 0.0
    return {"bpm": bpm, "phaseMs": phase, "score": score, "halfBeatScore": half,
            "advantage": score - half, "beats": len(grid)}


def fit(start: float, end: float, center: float | None = None) -> dict:
    bpms = np.arange(160, 200.0001, 0.1) if center is None else np.array([center], dtype=float)
    best = None
    for bpm in bpms:
        period = 60000 / bpm
        phases = np.arange(start, start + period, 1.0)
        count = int((end - start) / period) + 1
        grid = phases[:, None] + np.arange(count)[None, :] * period
        valid = grid < end
        scores = np.sum(at(grid) * valid, axis=1) / np.maximum(1, np.sum(valid, axis=1))
        index = int(np.argmax(scores))
        candidate = measure(float(bpm), float(phases[index]), start, end)
        if best is None or candidate["score"] > best["score"]:
            best = candidate
    # 只在小范围内精修相位和BPM，保留粗扫作为防止局部峰误读的对照。
    fine = fit_local(start, end, best["bpm"], best["phaseMs"]) if center is None else best
    return {"coarse": best, "selected": fine}


def fit_local(start: float, end: float, center_bpm: float, center_phase: float) -> dict:
    best = None
    for bpm in np.arange(center_bpm - 0.1, center_bpm + 0.1001, 0.005):
        period = 60000 / bpm
        for phase in np.arange(center_phase - 2, center_phase + 2.0001, 0.1):
            candidate = measure(float(bpm), float(phase), start, end)
            if best is None or candidate["score"] > best["score"]:
                best = candidate
    return best


regions = [
    ("full", 21649.0, 27042.0),
    ("firstHalf", 21649.0, 24345.5),
    ("secondHalf", 24345.5, 27042.0),
    ("firstThird", 21649.0, 23446.67),
    ("middleThird", 23446.67, 25244.33),
    ("lastThird", 25244.33, 27042.0),
]
results = []
for name, start, end in regions:
    free = fit(start, end)
    fixed178 = fit(start, end, 178)
    fixed185 = fit(start, end, 185)
    fixed162 = fit(start, end, 162)
    row = {"region": name, "startMs": start, "endMs": end,
           "free": free, "fixed178": fixed178, "fixed185": fixed185, "fixed162": fixed162}
    results.append(row)
    print(name, "free", free["selected"], "fixed178", fixed178["selected"], "fixed185", fixed185["selected"], "fixed162", fixed162["selected"])
summary = {"regionMs": [21649, 27042],
           "note": "这里仅生成tempo候选；必须检查折间一致性、主拍乐器和连续性，不能按最高包络分自动插红线。"}
(ROOT / "variable-section-probe.json").write_text(json.dumps({
    "version": "v668-variable-section-probe-v1", "summary": summary, "regions": results,
}, ensure_ascii=False, indent=2), encoding="utf-8")
print("V668_VARIABLE_SECTION_PROBE_WRITTEN")
