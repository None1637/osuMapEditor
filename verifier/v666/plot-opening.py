# v666: 开头旧/新网格与强 onset 对照图。
from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(Path(sys.executable).parent.parent.parent))
from daimon_runtime import setup_plot
setup_plot()
meta = json.loads((ROOT.parent / "v663" / "decoded" / "meta.json").read_text(encoding="utf-8"))
peaks = json.loads((ROOT.parent / "v663" / "onset-peaks.json").read_text(encoding="utf-8"))["peaks"]
ch0 = np.memmap(ROOT.parent / "v663" / "decoded" / "ch0.f32", dtype=np.float32, mode="r")
ch1 = np.memmap(ROOT.parent / "v663" / "decoded" / "ch1.f32", dtype=np.float32, mode="r")
start, end = 1900, 7100
i0, i1 = int(start * meta["sampleRate"] / 1000), int(end * meta["sampleRate"] / 1000)
times = np.arange(i0, i1) / meta["sampleRate"]
mono = (np.asarray(ch0[i0:i1]) + np.asarray(ch1[i0:i1])) * 0.5
fig, axes = plt.subplots(2, 1, figsize=(15, 7), sharex=True, constrained_layout=True)
models = [(194.1021126432179, 2097, "旧：194.102 BPM，仅覆盖 2/10 强音", "#ef4444"),
          (178.0, 2097.90771949159, "新：178 BPM，覆盖 10/10 强音", "#22c55e")]
for ax, (bpm, offset, title, color) in zip(axes, models):
    ax.plot(times, mono, color="#94a3b8", linewidth=0.55, alpha=0.75)
    period = 60000 / bpm
    grid = np.arange(offset, end, period)
    grid = grid[grid >= start]
    for value in grid:
        ax.axvline(value / 1000, color=color, alpha=0.5, linewidth=1.0)
    strong = [row for row in peaks if start <= row["timeMs"] <= end and row["strength"] >= 0.18]
    ax.scatter([row["timeMs"] / 1000 for row in strong], [0.85] * len(strong),
               s=35, color="#f59e0b", label="强 onset", zorder=3)
    ax.set_title(title, loc="left")
    ax.set_ylim(-1.05, 1.05)
    ax.set_ylabel("振幅")
    ax.grid(alpha=0.15)
    ax.legend(loc="upper right")
axes[1].set_xlabel("时间（秒）")
axes[1].set_xlim(start / 1000, end / 1000)
output = ROOT / "opening-grid-comparison.png"
fig.savefig(output, dpi=160, bbox_inches="tight")
plt.close(fig)
print(output)
print("V666_OPENING_GRID_COMPARISON_WRITTEN")
