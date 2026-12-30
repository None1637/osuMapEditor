# v670: 对候选做奇偶拍交叉拟合和低频残差精修，防止整段拟合掩盖段内换速。
from __future__ import annotations

import bisect
import json
import math
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from scipy.stats import theilslopes

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
search = json.loads((ROOT / "later-grid-search.json").read_text(encoding="utf-8"))
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
start, end = search["summary"]["rangeMs"]
thresholds = search["summary"]["bandThresholds"]
models = {name: {"bpm": row["bpm"], "offsetMs": row["offsetMs"]}
          for name, row in search["models"].items() if name in ("candidate2", "candidate3", "candidate4", "candidate5", "integer185")}
models["continuous162_425_fixed21649"] = {"bpm": 162.425, "offsetMs": 21649.0}
models["continuous161_925_freePhase"] = {"bpm": 161.925, "offsetMs": 21634.858082445542}


def peaks(name: str) -> list[dict]:
    return [row for row in bands[name] if start <= row["timeMs"] < end and row["strength"] >= thresholds[name]]


def grid(model: dict) -> tuple[np.ndarray, np.ndarray]:
    period = 60000 / model["bpm"]
    first = math.ceil((start - model["offsetMs"]) / period - 1e-10)
    last = math.ceil((end - model["offsetMs"]) / period - 1e-10)
    indices = np.arange(first, last, dtype=np.float64)
    return indices, model["offsetMs"] + indices * period


def nearest_matches(model: dict, band: str = "low", radius: float = 10) -> list[dict]:
    rows = peaks(band)
    times = [row["timeMs"] for row in rows]
    indices, values = grid(model)
    candidates = []
    for beat, value in zip(indices, values):
        pos = bisect.bisect_left(times, value - radius)
        while pos < len(rows) and times[pos] <= value + radius:
            candidates.append((abs(times[pos] - value), beat, pos))
            pos += 1
    candidates.sort()
    used_beats, used_peaks, matches = set(), set(), []
    for _, beat, pos in candidates:
        if beat in used_beats or pos in used_peaks:
            continue
        used_beats.add(beat)
        used_peaks.add(pos)
        predicted = model["offsetMs"] + beat * 60000 / model["bpm"]
        matches.append({"beat": float(beat), "peakMs": times[pos], "strength": rows[pos]["strength"],
                        "residualMs": times[pos] - predicted})
    return sorted(matches, key=lambda row: row["beat"])


def fit(model: dict, matches: list[dict], parity: int | None = None) -> dict:
    selected = [row for row in matches if parity is None or int(row["beat"]) % 2 == parity]
    if len(selected) < 4:
        return model
    x = np.array([row["beat"] for row in selected])
    y = np.array([row["peakMs"] for row in selected])
    slope, intercept, _, _ = theilslopes(y, x)
    return {"bpm": float(60000 / slope), "offsetMs": float(intercept)}


def residuals(model: dict, matches: list[dict], parity: int | None = None) -> list[float]:
    period = 60000 / model["bpm"]
    return [row["peakMs"] - (model["offsetMs"] + row["beat"] * period)
            for row in matches if parity is None or int(row["beat"]) % 2 == parity]


def stats(values: list[float]) -> dict:
    if not values:
        return {"count": 0}
    absolute = sorted(abs(value) for value in values)
    return {"count": len(values), "medianAbsMs": float(np.median(absolute)),
            "p90AbsMs": float(absolute[math.floor((len(absolute) - 1) * 0.9)]),
            "within3": int(sum(value <= 3 for value in absolute)), "within6": int(sum(value <= 6 for value in absolute)),
            "meanSignedMs": float(np.mean(values))}


report = {}
for name, original in models.items():
    matches = nearest_matches(original)
    even_model = fit(original, matches, 0)
    odd_model = fit(original, matches, 1)
    refined = fit(original, matches)
    refined_matches = nearest_matches(refined)
    refined_twice = fit(refined, refined_matches)
    final_matches = nearest_matches(refined_twice)
    row = {"original": original, "initialMatchCount": len(matches),
           "fitEvenTestOdd": {"model": even_model, "testResiduals": stats(residuals(even_model, matches, 1))},
           "fitOddTestEven": {"model": odd_model, "testResiduals": stats(residuals(odd_model, matches, 0))},
           "refined": refined_twice, "finalMatchCount": len(final_matches),
           "finalResiduals": stats(residuals(refined_twice, final_matches)),
           "matches": [{**match, "finalResidualMs": match["peakMs"] -
                        (refined_twice["offsetMs"] + match["beat"] * 60000 / refined_twice["bpm"])}
                       for match in final_matches]}
    report[name] = row
    print("\nMODEL", name, "initial", original, "matches", len(matches))
    print(" even->odd", even_model, row["fitEvenTestOdd"]["testResiduals"])
    print(" odd->even", odd_model, row["fitOddTestEven"]["testResiduals"])
    print(" refined", refined_twice, row["finalResiduals"])

summary = {"rangeMs": [start, end], "band": "low", "status": "cross_validation_diagnostic_not_timing_output",
           "warning": "匹配峰本身由候选网格选取，交叉验证只能暴露不稳定，不能独立证明BPM。"}
(ROOT / "later-residual-refine.json").write_text(json.dumps({"version": "v670-later-residual-refine-v1",
    "summary": summary, "models": report}, ensure_ascii=False, indent=2), encoding="utf-8")

sys.path.insert(0, str(Path(sys.executable).parent.parent.parent))
from daimon_runtime import setup_plot
setup_plot()
fig, axes = plt.subplots(len(report), 1, figsize=(15, 16), sharex=True)
for ax, (name, row) in zip(axes, report.items()):
    matches = row["matches"]
    x = [match["peakMs"] for match in matches]
    y = [match["finalResidualMs"] for match in matches]
    sizes = [25 + match["strength"] * 100 for match in matches]
    ax.scatter(x, y, s=sizes, c=y, cmap="coolwarm", vmin=-8, vmax=8)
    ax.axhline(0, color="black", lw=0.8)
    ax.axhline(3, color="gray", lw=0.5, ls="--")
    ax.axhline(-3, color="gray", lw=0.5, ls="--")
    ax.set_ylim(-10, 10)
    ax.set_title(f"{name} -> {row['refined']['bpm']:.5f} BPM; matched {len(matches)}", loc="left", fontsize=10)
    ax.grid(alpha=0.2)
axes[-1].set_xlim(start, end)
axes[-1].set_xlabel("Matched low-band onset (ms)")
fig.suptitle("Low-band residuals after robust refinement; dashed lines = +/-3 ms")
fig.tight_layout()
fig.savefig(ROOT / "later-residual-refine.png", bbox_inches="tight", dpi=150)
print("V670_RESIDUAL_REFINE_WRITTEN")
