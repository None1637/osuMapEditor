# v663: 最后四个短段的波形与分带峰复核。
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(Path(sys.executable).parent.parent.parent))
from daimon_runtime import setup_plot
setup_plot()
meta = json.loads((ROOT / "decoded" / "meta.json").read_text(encoding="utf-8"))
onset = json.loads((ROOT / "onset-peaks.json").read_text(encoding="utf-8"))
bands = json.loads((ROOT / "band-onsets.json").read_text(encoding="utf-8"))["bands"]
env = np.fromfile(ROOT / "decoded" / "full-env.f32", dtype=np.float32)
validation = json.loads((ROOT / "validation.json").read_text(encoding="utf-8"))["segments"]
objects = list(csv.DictReader((ROOT / "absolute-object-residuals.csv").open(encoding="utf-8-sig")))
ch0 = np.memmap(ROOT / "decoded" / "ch0.f32", dtype=np.float32, mode="r")
ch1 = np.memmap(ROOT / "decoded" / "ch1.f32", dtype=np.float32, mode="r")
indices = [104, 123, 145, 166, 173]
colors = {"full": "#ffbf47", "low": "#47b5ff", "mid": "#e84a7f", "high": "#b28cff"}
fig, axes = plt.subplots(len(indices), 1, figsize=(15, 3.25 * len(indices)), constrained_layout=True)
for ax, index in zip(axes, indices):
    row = validation[index]
    source_time = row["sourceTimeMs"]
    left, right = -60.0, 220.0
    start = max(0, int((source_time + left) * meta["sampleRate"] / 1000))
    end = min(meta["length"], int((source_time + right) * meta["sampleRate"] / 1000))
    times = np.arange(start, end) / meta["sampleRate"] * 1000 - source_time
    mono = (np.asarray(ch0[start:end]) + np.asarray(ch1[start:end])) * 0.5
    ax.plot(times, mono, color="#7b8ba8", linewidth=0.7, alpha=0.7, label="waveform")
    env_start = max(0, int((source_time + left - onset["biasMs"]) / onset["hopMs"]))
    env_end = min(len(env), int((source_time + right - onset["biasMs"]) / onset["hopMs"]) + 1)
    env_times = np.arange(env_start, env_end) * onset["hopMs"] + onset["biasMs"] - source_time
    ax.plot(env_times, env[env_start:env_end], color="#e84a7f", linewidth=1.0, alpha=0.65, label="full onset")
    for band in bands:
        peaks = [peak for peak in band["peaks"] if left <= peak["timeMs"] - source_time <= right]
        ax.scatter([peak["timeMs"] - source_time for peak in peaks], [0.82 + 0.04 * bands.index(band) for _ in peaks],
                   s=26, color=colors[band["name"]], label=f'{band["name"]} peaks', alpha=0.85)
    ax.axvline(0, color="#48d597", linewidth=1.6, label="source redline")
    for obj in objects:
        if int(obj["segment"]) == index:
            ax.axvline(float(obj["timeMs"]) - source_time, color="#ffffff", linewidth=1.0, alpha=0.55, label="object")
    ax.set_title(f'#{index}  {source_time} ms  {row["bpm"]:.3f} BPM', loc="left")
    ax.set_xlim(left, right)
    ax.set_ylim(-1.05, 1.1)
    ax.set_xlabel("相对原红线 (ms)")
    ax.grid(alpha=0.15)
    handles, labels = ax.get_legend_handles_labels()
    unique = dict(zip(labels, handles))
    ax.legend(unique.values(), unique.keys(), ncol=7, fontsize=8, loc="upper right")
output = ROOT / "review-sparse-final.png"
fig.savefig(output, dpi=160, bbox_inches="tight")
plt.close(fig)
print(output)
print("V663_SPARSE_REVIEW_PLOT_WRITTEN")
