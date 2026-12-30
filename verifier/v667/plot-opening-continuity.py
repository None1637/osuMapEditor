# v667: 修正版网格与首条178 BPM连续网格对照；标出旧13559返回边界。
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
current = [
    (2098.0, 178.0),
    (6959.0, 178.0),
    (8537.0, 179.39682876314612),
    (12884.0, 178.0),
    (17268.0, 170.41639997410022),
]
regions = [(6900, 8600, "第2根：同为178 BPM，但检查相位"),
           (8450, 13650, "第3根：179.3968 对比连续178"),
           (12750, 17350, "第4根修正：12884 ms返回178；灰线为旧13559 ms")]
fig, axes = plt.subplots(3, 1, figsize=(17, 12), constrained_layout=True)
for ax, (start, end, title) in zip(axes, regions):
    i0, i1 = int(start * meta["sampleRate"] / 1000), int(end * meta["sampleRate"] / 1000)
    # 绘图只降采样显示包络，测量仍使用原始峰值时间。
    mono = (np.asarray(ch0[i0:i1]) + np.asarray(ch1[i0:i1])) * 0.5
    block = 20
    usable = len(mono) // block * block
    mono = mono[:usable].reshape(-1, block)
    times = (i0 + np.arange(len(mono)) * block * meta["sampleRate"] / 1000) / 1000
    envelope = np.max(np.abs(mono), axis=1)
    ax.plot(times, envelope, color="#94a3b8", linewidth=0.65, alpha=0.65, label="波形包络")
    peaks = [row for row in bands["high"] if start <= row["timeMs"] <= end and row["strength"] >= 0.12]
    ax.scatter([row["timeMs"] / 1000 for row in peaks], [0.82 + 0.12 * row["strength"] for row in peaks],
               s=42, color="#f59e0b", label="高频强 onset", zorder=4)
    for index in range(len(current) - 1):
        offset, bpm = current[index]
        next_offset = current[index + 1][0]
        period = 60000 / bpm
        subdivision = 2 if index == 1 else 1
        unit = period / subdivision
        lo = offset + np.ceil((start - offset) / unit) * unit
        grid = np.arange(lo, min(end, next_offset), unit)
        grid = grid[grid >= offset - 1e-6]
        for value in grid:
            ax.axvline(value / 1000, color="#16a34a", alpha=0.58, linewidth=1.25,
                       label="当前网格" if value == grid[0] and ax is axes[0] else None)
    offset, bpm = 2097.907702123173, 178.0
    period = 60000 / bpm
    lo = offset + np.ceil((start - offset) / period) * period
    for value in np.arange(lo, end, period):
        ax.axvline(value / 1000, color="#ef4444", alpha=0.58, linewidth=1.0, linestyle="--",
                   label="首条178连续网格" if ax is axes[0] and value == lo else None)
    for boundary, _ in current[1:4]:
        if start <= boundary <= end:
            ax.axvline(boundary / 1000, color="#2563eb", linewidth=1.5, alpha=0.8)
            ax.text(boundary / 1000, 1.04, f"{boundary:.0f} ms", color="#2563eb", fontsize=9,
                    ha="center", va="bottom", transform=ax.get_xaxis_transform())
    if start <= 12883.672 <= end:
        ax.axvline(12883.672 / 1000, color="#9333ea", linewidth=1.4, linestyle=":")
        ax.text(12883.672 / 1000, 0.93, "12884 ms：共同强音/新边界", color="#9333ea", fontsize=9,
                ha="center", va="top", transform=ax.get_xaxis_transform())
    if start <= 13559 <= end:
        ax.axvline(13559 / 1000, color="#64748b", linewidth=1.2, linestyle="--")
        ax.text(13559 / 1000, 0.76, "旧13559 ms", color="#64748b", fontsize=9,
                ha="center", va="top", transform=ax.get_xaxis_transform())
    ax.set_title(title + "（绿=当前，红虚线=从头连续178）", loc="left")
    ax.set_ylim(0, 1.08)
    ax.set_xlim(start / 1000, end / 1000)
    ax.set_ylabel("振幅 / onset")
    ax.grid(alpha=0.12)
axes[0].legend(loc="upper left", ncol=3)
axes[-1].set_xlabel("时间（秒）")
output = ROOT / "opening-continuity.png"
fig.savefig(output, dpi=150, bbox_inches="tight")
plt.close(fig)
print(output)
print("V667_OPENING_CONTINUITY_PLOT_WRITTEN")
