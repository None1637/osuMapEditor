# v668: 真实变速段的162/178网格与中高频强音对照，辅助发现段内相位或速度变化。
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
ch0 = np.memmap(AUDIO / "decoded" / "ch0.f32", dtype=np.float32, mode="r")
ch1 = np.memmap(AUDIO / "decoded" / "ch1.f32", dtype=np.float32, mode="r")
start, end = 21450, 27250
i0, i1 = int(start * meta["sampleRate"] / 1000), int(end * meta["sampleRate"] / 1000)
mono = (np.asarray(ch0[i0:i1]) + np.asarray(ch1[i0:i1])) * 0.5
block = 20
usable = len(mono) // block * block
mono = mono[:usable].reshape(-1, block)
times = (i0 + np.arange(len(mono)) * block) / meta["sampleRate"]
envelope = np.max(np.abs(mono), axis=1)
fig, axes = plt.subplots(3, 1, figsize=(18, 11), sharex=False, constrained_layout=True)
for ax, (left, right) in zip(axes, [(21450, 23500), (23500, 25350), (25350, 27250)]):
    mask = (times >= left / 1000) & (times <= right / 1000)
    ax.plot(times[mask], envelope[mask], color="#94a3b8", linewidth=0.7, alpha=0.75, label="波形包络")
    for name, color, height in (("mid", "#0891b2", 0.68), ("high", "#f59e0b", 0.87)):
        peaks = [row for row in bands[name] if left <= row["timeMs"] <= right and row["strength"] >= 0.14]
        ax.scatter([row["timeMs"] / 1000 for row in peaks], [height + 0.08 * row["strength"] for row in peaks],
                   s=32, color=color, label=f"{name} onset", zorder=4)
    for bpm, offset, color, label in ((162, 21649, "#16a34a", "162 BPM / 21649 ms"),
                                      (178, 2097.907702123173, "#ef4444", "连续178 BPM")):
        period = 60000 / bpm
        first = offset + np.ceil((left - offset) / period) * period
        for value in np.arange(first, right, period):
            ax.axvline(value / 1000, color=color, alpha=0.55, linewidth=1.1,
                       linestyle="-" if bpm == 162 else "--", label=label if value == first and ax is axes[0] else None)
    for boundary in (21649, 27042):
        if left <= boundary <= right:
            ax.axvline(boundary / 1000, color="#2563eb", linewidth=1.5)
            ax.text(boundary / 1000, 1.02, f"{boundary} ms", color="#2563eb", ha="center", va="bottom",
                    transform=ax.get_xaxis_transform())
    ax.set_xlim(left / 1000, right / 1000)
    ax.set_ylim(0, 1.05)
    ax.grid(alpha=0.12)
    ax.set_ylabel("振幅 / onset")
axes[0].legend(loc="upper left", ncol=5)
axes[-1].set_xlabel("时间（秒）")
fig.suptitle("21649–27042 ms：整数162候选（绿实线）对比连续178（红虚线）", fontsize=15)
output = ROOT / "variable-section-grid.png"
fig.savefig(output, dpi=150, bbox_inches="tight")
plt.close(fig)
print(output)
print("V668_VARIABLE_SECTION_GRID_WRITTEN")
