# v669: 绘制音频自动估计的全局178网格，检查21649前无额外红线。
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
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "decoded" / "meta.json").read_text(encoding="utf-8"))
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
fit = json.loads((ROOT / "opening-global-grid.json").read_text(encoding="utf-8"))["summary"]
ch0 = np.memmap(AUDIO / "decoded" / "ch0.f32", dtype=np.float32, mode="r")
ch1 = np.memmap(AUDIO / "decoded" / "ch1.f32", dtype=np.float32, mode="r")
regions = [(1950, 7000), (6900, 12000), (11900, 17000), (16900, 21750)]
fig, axes = plt.subplots(4, 1, figsize=(18, 13), constrained_layout=True)
for ax, (start, end) in zip(axes, regions):
    i0, i1 = int(start * meta["sampleRate"] / 1000), int(end * meta["sampleRate"] / 1000)
    mono = (np.asarray(ch0[i0:i1]) + np.asarray(ch1[i0:i1])) * 0.5
    block = 20
    usable = len(mono) // block * block
    mono = mono[:usable].reshape(-1, block)
    times = (i0 + np.arange(len(mono)) * block) / meta["sampleRate"]
    envelope = np.max(np.abs(mono), axis=1)
    ax.plot(times, envelope, color="#94a3b8", linewidth=0.6, alpha=0.65, label="波形包络")
    for name, color, height, threshold in (("mid", "#0891b2", 0.65, 0.14), ("high", "#f59e0b", 0.84, 0.12)):
        peaks = [row for row in bands[name] if start <= row["timeMs"] <= end and row["strength"] >= threshold]
        ax.scatter([row["timeMs"] / 1000 for row in peaks], [height + 0.08 * row["strength"] for row in peaks],
                   s=24, color=color, label=f"{name} onset", zorder=4)
    offset, period = fit["globalOffsetMs"], 60000 / fit["selectedBpm"]
    first = offset + np.ceil((start - offset) / period) * period
    for value in np.arange(first, end, period):
        ax.axvline(value / 1000, color="#16a34a", alpha=0.55, linewidth=1.0,
                   label="全局178网格" if ax is axes[0] and value == first else None)
    ax.axvline(21649 / 1000, color="#2563eb", linewidth=1.3) if start <= 21649 <= end else None
    ax.set_xlim(start / 1000, end / 1000)
    ax.set_ylim(0, 1.02)
    ax.grid(alpha=0.12)
    ax.set_ylabel("振幅 / onset")
    ax.set_title(f"{start}–{end} ms", loc="left", fontsize=10)
axes[0].legend(loc="upper left", ncol=4)
axes[-1].set_xlabel("时间（秒）")
fig.suptitle(f"音频自动估计：offset={fit['globalOffsetMs']:.3f} ms，BPM={fit['selectedBpm']:.0f}；21649 ms前不插入额外线", fontsize=15)
output = ROOT / "opening-global-grid.png"
fig.savefig(output, dpi=150, bbox_inches="tight")
plt.close(fig)
print(output)
print("V669_OPENING_GLOBAL_GRID_PLOT_WRITTEN")
