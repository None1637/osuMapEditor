# v663: 异常段局部波形/onset 复核图，不修改音频。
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
env = np.fromfile(ROOT / "decoded" / "full-env.f32", dtype=np.float32)
validation = json.loads((ROOT / "validation.json").read_text(encoding="utf-8"))["segments"]
grid_fit = json.loads((ROOT / "grid-fit.json").read_text(encoding="utf-8"))["segments"]
object_rows = list(csv.DictReader((ROOT / "absolute-object-residuals.csv").open(encoding="utf-8-sig")))
indices = [0, 1, 9, 16, 17, 19, 28, 56, 77, 83, 91, 105, 121, 147]
ch0 = np.memmap(ROOT / "decoded" / "ch0.f32", dtype=np.float32, mode="r")
ch1 = np.memmap(ROOT / "decoded" / "ch1.f32", dtype=np.float32, mode="r")

for page in range(2):
    selected = indices[page * 7:(page + 1) * 7]
    fig, axes = plt.subplots(len(selected), 1, figsize=(15, 3.1 * len(selected)), constrained_layout=True)
    for ax, index in zip(axes, selected):
        row = validation[index]
        source_time = row["sourceTimeMs"]
        period = 60000 / row["bpm"]
        left, right = -80.0, min(500.0, max(300.0, period * 1.5))
        start = max(0, int((source_time + left) * meta["sampleRate"] / 1000))
        end = min(meta["length"], int((source_time + right) * meta["sampleRate"] / 1000))
        times = np.arange(start, end) / meta["sampleRate"] * 1000 - source_time
        mono = (np.asarray(ch0[start:end]) + np.asarray(ch1[start:end])) * 0.5
        stride = max(1, len(times) // 2500)
        ax.plot(times[::stride], mono[::stride], color="#7b8ba8", linewidth=0.55, alpha=0.65, label="waveform")
        env_start = max(0, int((source_time + left - onset["biasMs"]) / onset["hopMs"]))
        env_end = min(len(env), int((source_time + right - onset["biasMs"]) / onset["hopMs"]) + 1)
        env_times = np.arange(env_start, env_end) * onset["hopMs"] + onset["biasMs"] - source_time
        ax.plot(env_times, env[env_start:env_end], color="#e84a7f", linewidth=1.0, label="full onset")
        peaks = [peak for peak in onset["peaks"] if left <= peak["timeMs"] - source_time <= right]
        ax.scatter([peak["timeMs"] - source_time for peak in peaks], [peak["strength"] for peak in peaks], s=18, color="#ffbf47", zorder=4, label="peak")
        ax.axvline(0, color="#48d597", linewidth=1.5, label="source redline")
        if row["correctionMs"]:
            ax.axvline(row["correctionMs"], color="#47b5ff", linewidth=1.5, linestyle="--", label="measured redline")
        next_line = validation[index + 1]["sourceTimeMs"] - source_time if index + 1 < len(validation) else right
        if next_line <= right:
            ax.axvline(next_line, color="#b28cff", linewidth=1.0, linestyle=":", label="next redline")
        for obj in object_rows:
            if int(obj["segment"]) == index:
                relative = float(obj["timeMs"]) - source_time
                if left <= relative <= right:
                    ax.axvline(relative, color="#ffffff", linewidth=0.7, alpha=0.35)
        title = f"#{index}  {source_time} ms  {row['bpm']:.3f} BPM  grid={row['gridMedianMs']:.2f} ms"
        if row["adjustedObjectMedianMs"] is not None:
            title += f"  object={row['adjustedObjectMedianMs']:.2f} ms"
        ax.set_title(title, loc="left", fontsize=11)
        ax.set_xlim(left, right)
        ax.set_ylim(-1.05, 1.05)
        ax.set_xlabel("相对原红线 (ms)")
        ax.grid(alpha=0.15)
        if index == selected[0]:
            ax.legend(ncol=5, fontsize=8, loc="upper right")
    output = ROOT / f"review-waveforms-{page + 1}.png"
    fig.savefig(output, dpi=150, bbox_inches="tight")
    plt.close(fig)
    print(output)
print("V663_REVIEW_PLOTS_WRITTEN")
