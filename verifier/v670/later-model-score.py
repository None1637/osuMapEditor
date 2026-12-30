# v670: 用强峰精确率、召回率和一对一匹配审查候选；F1只用于诊断，不自动选红线。
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
source = json.loads((ROOT / "later-grid-search.json").read_text(encoding="utf-8"))
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
start, end = source["summary"]["rangeMs"]
thresholds = source["summary"]["bandThresholds"]
band_names = ("full", "low", "mid", "high")

# v670: 补齐短段162与“只重置相位的178”，避免搜索门限造成静默排除。
models = {name: {"bpm": row["bpm"], "offsetMs": row["offsetMs"]} for name, row in source["models"].items()}
models["fixed178_candidate2Phase"] = {"bpm": 178.0, "offsetMs": source["models"]["candidate2"]["offsetMs"]}
models["integer162_fixed21649"] = {"bpm": 162.0, "offsetMs": 21649.0}
models["continuous162_425_fixed21649"] = {"bpm": 162.425, "offsetMs": 21649.0}
models["continuous161_925_freePhase"] = {"bpm": 161.925, "offsetMs": 21634.858082445542}


def grid_for(model: dict, lo: float = start, hi: float = end) -> np.ndarray:
    period = 60000.0 / model["bpm"]
    first = math.ceil((lo - model["offsetMs"]) / period - 1e-10)
    last = math.ceil((hi - model["offsetMs"]) / period - 1e-10)
    return model["offsetMs"] + np.arange(first, last, dtype=np.float64) * period


def strong_peaks(name: str, lo: float = start, hi: float = end) -> np.ndarray:
    return np.array([row["timeMs"] for row in bands[name]
                     if lo <= row["timeMs"] < hi and row["strength"] >= thresholds[name]], dtype=np.float64)


def match(grid: np.ndarray, peaks: np.ndarray, radius: float) -> tuple[int, int, list[dict]]:
    # v670: 每格和每峰最多使用一次，杜绝一个强峰重复给两拍投票。
    pairs = []
    for gi, value in enumerate(grid):
        for pi in np.flatnonzero(np.abs(peaks - value) <= radius):
            pairs.append((abs(float(peaks[pi] - value)), gi, int(pi)))
    pairs.sort()
    used_grid, used_peak, matches = set(), set(), []
    for residual, gi, pi in pairs:
        if gi in used_grid or pi in used_peak:
            continue
        used_grid.add(gi)
        used_peak.add(pi)
        matches.append({"gridIndex": gi, "peakIndex": pi, "gridMs": float(grid[gi]),
                        "peakMs": float(peaks[pi]), "residualMs": float(peaks[pi] - grid[gi])})
    return len(used_grid), len(used_peak), matches


def score_subset(model: dict, lo: float, hi: float, parity: int | None = None) -> dict:
    grid = grid_for(model, lo, hi)
    if parity is not None:
        period = 60000.0 / model["bpm"]
        indices = np.rint((grid - model["offsetMs"]) / period).astype(int)
        grid = grid[indices % 2 == parity]
    result = {"gridCount": int(len(grid)), "bands": {}}
    for name in band_names:
        peaks = strong_peaks(name, lo, hi)
        band = {"strongPeakCount": int(len(peaks))}
        for radius in (3, 6):
            grid_hits, peak_hits, _ = match(grid, peaks, radius)
            precision = grid_hits / len(grid) if len(grid) else 0.0
            recall = peak_hits / len(peaks) if len(peaks) else 0.0
            band[f"within{radius}"] = {"gridHits": grid_hits, "peakHits": peak_hits,
                "precision": precision, "recall": recall,
                "f1": 2 * precision * recall / (precision + recall) if precision + recall else 0.0}
        result["bands"][name] = band
    return result


report = {}
for name, model in models.items():
    mid = (start + end) / 2
    report[name] = {**model, "periodMs": 60000.0 / model["bpm"],
        "all": score_subset(model, start, end),
        "firstHalf": score_subset(model, start, mid),
        "secondHalf": score_subset(model, mid, end),
        "even": score_subset(model, start, end, 0),
        "odd": score_subset(model, start, end, 1)}

summary = {"rangeMs": [start, end], "tolerancesMs": [3, 6], "bandThresholds": thresholds,
    "status": "diagnostic_only_no_automatic_timing_selection",
    "method": "强峰与网格一对一贪心匹配；分别计算网格精确率、强音召回率和F1，并分频段、半段、奇偶拍。",
    "limitation": "高F1不证明主拍正确；更密的网格天然有召回优势，缺失主拍也可能没有强峰。"}
(ROOT / "later-model-score.json").write_text(json.dumps({"version": "v670-later-model-score-v1",
    "summary": summary, "models": report}, ensure_ascii=False, indent=2), encoding="utf-8")

for name, row in report.items():
    values = {band: row["all"]["bands"][band]["within6"] for band in band_names}
    print("MODEL", name, "bpm", row["bpm"], "offset", row["offsetMs"], "grids", row["all"]["gridCount"])
    for band, metric in values.items():
        print(" ", band, "P/R/F1", *(round(metric[key], 4) for key in ("precision", "recall", "f1")),
              "hits", metric["gridHits"], "peaks", metric["peakHits"], "/", row["all"]["bands"][band]["strongPeakCount"])

# v670: 图中同时画实际强峰和候选网格，直观看候选是否只是追踪不同旋律音。
sys.path.insert(0, str(Path(sys.executable).parent.parent.parent))
from daimon_runtime import setup_plot
setup_plot()
selected = ["old178", "fixed178_candidate2Phase", "candidate3", "integer185", "integer162_fixed21649", "continuous161_925_freePhase"]
fig, axes = plt.subplots(len(selected), 1, figsize=(18, 13), sharex=True)
colors = {"full": "#222222", "low": "#d62728", "mid": "#1f77b4", "high": "#2ca02c"}
for ax, name in zip(axes, selected):
    model = models[name]
    for band_index, band in enumerate(band_names):
        peaks = strong_peaks(band)
        strengths = np.array([row["strength"] for row in bands[band]
                              if start <= row["timeMs"] < end and row["strength"] >= thresholds[band]])
        ax.scatter(peaks, np.full(len(peaks), 3 - band_index), s=12 + strengths * 55,
                   color=colors[band], alpha=0.65, linewidths=0)
    grid = grid_for(model)
    for gi, value in enumerate(grid):
        ax.axvline(value, color="#9467bd", alpha=0.28 if gi % 2 else 0.55, lw=0.8)
    ax.set_yticks([3, 2, 1, 0], band_names)
    ax.set_ylim(-0.6, 3.6)
    ax.set_title(f"{name}: {model['bpm']:.6f} BPM, offset {model['offsetMs']:.3f} ms", loc="left", fontsize=10)
    ax.grid(axis="x", alpha=0.12)
axes[-1].set_xlim(start, end)
axes[-1].set_xlabel("Audio time (ms)")
fig.suptitle("Strong onset peaks vs candidate beat grids (dot size = strength)", y=0.995)
fig.tight_layout()
fig.savefig(ROOT / "later-model-grid.png", bbox_inches="tight", dpi=150)
print("V670_MODEL_SCORE_WRITTEN models=", len(report))
