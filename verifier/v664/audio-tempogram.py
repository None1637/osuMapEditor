# v664: 纯音频 tempogram 探针；不读取候选谱面、红线或物件。
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy.signal import find_peaks

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
raw = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32)
source_hop_ms = float(meta["hopMs"])
factor = 20
hop_ms = source_hop_ms * factor
usable = len(raw) // factor * factor
env = raw[:usable].reshape(-1, factor).mean(axis=1).astype(np.float64)


def candidates(start_ms: float, end_ms: float) -> list[dict]:
    start = max(0, round((start_ms - float(meta["biasMs"])) / hop_ms))
    end = min(len(env), round((end_ms - float(meta["biasMs"])) / hop_ms))
    x = env[start:end].copy()
    # 抑制窗口均值和极慢能量趋势，保留脉冲的周期结构。
    x -= np.mean(x)
    n = len(x)
    nfft = 1 << (2 * n - 1).bit_length()
    spectrum = np.fft.rfft(x, nfft)
    acf = np.fft.irfft(spectrum * np.conj(spectrum), nfft)[: n // 2]
    acf /= np.maximum(1, n - np.arange(len(acf)))
    acf /= acf[0]
    bpms = np.linspace(50, 400, 3501)
    lags = 60000 / bpms / hop_ms
    score = np.interp(lags, np.arange(len(acf)), acf)
    # 二倍周期支持可抑制细分谐波，但不直接强行选择半/倍 BPM。
    score += 0.35 * np.interp(2 * lags, np.arange(len(acf)), acf, left=0, right=0)
    score += 0.15 * np.interp(lags / 2, np.arange(len(acf)), acf, left=0, right=0)
    peaks, _ = find_peaks(score, distance=15)
    ordered = peaks[np.argsort(score[peaks])[::-1]]
    result = []
    for index in ordered[:10]:
        result.append({"bpm": float(bpms[index]), "score": float(score[index]), "acf": float(np.interp(lags[index], np.arange(len(acf)), acf))})
    return result


windows = [[20000, 28000], [22000, 30000], [22285, 26337], [23000, 31000], [24000, 32000], [20000, 36000]]
results = []
for start, end in windows:
    rows = candidates(start, end)
    results.append({"startMs": start, "endMs": end, "candidates": rows})
    print(f"WINDOW {start}..{end} ms", " | ".join(f'{row["bpm"]:.2f} BPM score={row["score"]:.4f}' for row in rows[:6]))
(ROOT / "tempogram-probe.json").write_text(json.dumps({
    "version": "v664-audio-only-tempogram-probe-v1", "sourceHopMs": source_hop_ms,
    "analysisHopMs": hop_ms, "windows": results,
}, ensure_ascii=False, indent=2), encoding="utf-8")
print("V664_AUDIO_ONLY_TEMPOGRAM_PROBE_WRITTEN")
