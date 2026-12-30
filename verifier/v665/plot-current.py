# v665: 当前独立草案与原谱事后对照，仅用于可视化。
from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(Path(sys.executable).parent.parent.parent))
from daimon_runtime import setup_plot
setup_plot()
rows = json.loads((ROOT / "slope-refined-segments.json").read_text(encoding="utf-8"))["segments"]
source = (ROOT.parent / "v663" / "source" / "suite-magic.osu").read_text(encoding="utf-8")
original = []
for line in source.split("[TimingPoints]", 1)[1].split("[", 1)[0].splitlines():
    fields = line.split(",")
    if len(fields) >= 7 and fields[6] == "1" and float(fields[1]) > 0:
        original.append({"time": int(float(fields[0])) / 1000, "bpm": 60000 / float(fields[1])})
fig, axes = plt.subplots(2, 1, figsize=(15, 9), constrained_layout=True)
for ax, left, right in [(axes[0], 0, 497), (axes[1], 18, 40)]:
    ax.step([row["offsetMs"] / 1000 for row in rows] + [right], [row["bpm"] for row in rows] + [rows[-1]["bpm"]],
            where="post", color="#22c55e", linewidth=2.0, label="v665 纯音频独立草案")
    ax.step([row["time"] for row in original] + [right], [row["bpm"] for row in original] + [original[-1]["bpm"]],
            where="post", color="#ef4444", alpha=0.75, linewidth=1.2, linestyle="--", label="原谱（仅事后对照）")
    if left == 18:
        for row in original:
            if left <= row["time"] <= right:
                ax.axvline(row["time"], color="#ef4444", alpha=0.15, linewidth=0.8)
        ax.axvspan(22, 26, color="#facc15", alpha=0.12, label="截图附近")
    ax.set_xlim(left, right)
    ax.set_ylim(60, 210)
    ax.set_xlabel("时间（秒）")
    ax.set_ylabel("BPM")
    ax.grid(alpha=0.18)
    ax.legend(loc="upper right", ncol=2)
axes[0].set_title("全曲：取整、合并与边界精修后的独立草案", loc="left")
axes[1].set_title("18–40 秒：截图附近维持 184 BPM 恒速", loc="left")
output = ROOT / "tempo-comparison-v665.png"
fig.savefig(output, dpi=160, bbox_inches="tight")
plt.close(fig)
print(output)
print("V665_COMPARISON_PLOT_WRITTEN")
