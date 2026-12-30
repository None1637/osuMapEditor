# v664: 全曲纯音频局部 tempogram + 网格发射分数 + 轻约束 DP；不读取谱面。
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from scipy.signal import find_peaks

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
meta = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))
raw = np.fromfile(AUDIO / "decoded" / "full-env.f32", dtype=np.float32)
source_hop_ms = float(meta["hopMs"])
bias_ms = float(meta["biasMs"])
duration_ms = 497006.7800453515
factor = 20
acf_hop_ms = source_hop_ms * factor
usable = len(raw) // factor * factor
acf_env = raw[:usable].reshape(-1, factor).mean(axis=1).astype(np.float64)
grid_env = raw.astype(np.float64)
grid_times = np.arange(len(grid_env)) * source_hop_ms


def envelope_at(times: np.ndarray) -> np.ndarray:
    return np.interp(times - bias_ms, grid_times, grid_env, left=0, right=0)


def acf_candidates(start_ms: float, end_ms: float) -> list[dict]:
    start = max(0, round((start_ms - bias_ms) / acf_hop_ms))
    end = min(len(acf_env), round((end_ms - bias_ms) / acf_hop_ms))
    x = acf_env[start:end].copy()
    x -= np.mean(x)
    n = len(x)
    nfft = 1 << (2 * n - 1).bit_length()
    spectrum = np.fft.rfft(x, nfft)
    acf = np.fft.irfft(spectrum * np.conj(spectrum), nfft)[: n // 2]
    acf /= np.maximum(1, n - np.arange(len(acf)))
    acf /= acf[0]
    bpms = np.linspace(50, 440, 1951)
    lags = 60000 / bpms / acf_hop_ms
    values = np.interp(lags, np.arange(len(acf)), acf)
    scores = values + 0.35 * np.interp(2 * lags, np.arange(len(acf)), acf, left=0, right=0)
    scores += 0.15 * np.interp(lags / 2, np.arange(len(acf)), acf, left=0, right=0)
    peaks, _ = find_peaks(scores, distance=12)
    ordered = peaks[np.argsort(scores[peaks])[::-1]]
    folded = []
    for index in ordered:
        original = float(bpms[index])
        bpm = original
        while bpm > 220:
            bpm /= 2
        while bpm < 70:
            bpm *= 2
        duplicate = next((row for row in folded if abs(math.log(row["bpm"] / bpm)) < 0.012), None)
        if duplicate is None:
            folded.append({"bpm": bpm, "originalBpm": original, "acfScore": float(scores[index]), "acf": float(values[index])})
        elif scores[index] > duplicate["acfScore"]:
            duplicate.update({"bpm": bpm, "originalBpm": original, "acfScore": float(scores[index]), "acf": float(values[index])})
        if len(folded) >= 8:
            break
    return folded


def grid_measure(start_ms: float, end_ms: float, bpm: float) -> dict:
    period = 60000 / bpm
    phases = np.arange(start_ms, start_ms + period, 1.0)
    count = int((end_ms - start_ms) / period) + 1
    offsets = np.arange(count) * period
    times = phases[:, None] + offsets[None, :]
    valid = times < end_ms
    values = envelope_at(times)
    scores = np.sum(values * valid, axis=1) / np.maximum(1, np.sum(valid, axis=1))
    best = int(np.argmax(scores))
    phase = float(phases[best])
    grid = np.arange(phase, end_ms, period)
    grid = grid[grid >= start_ms]
    half_score = float(np.mean(envelope_at(grid + period / 2))) if len(grid) else 0.0
    return {"phaseMs": phase, "gridScore": float(scores[best]), "halfBeatScore": half_score,
            "gridAdvantage": float(scores[best]) - half_score}


windows = []
for start_ms in np.arange(0, duration_ms - 4000, 2000.0):
    start = float(start_ms)
    end = min(duration_ms, start + 8000.0)
    candidates = []
    for row in acf_candidates(start, end):
        candidates.append({**row, **grid_measure(start, end, row["bpm"])})
    # 网格分数为主，ACF 小权重用于密集段中区分偶然相位。
    for row in candidates:
        row["emission"] = row["gridScore"] + 0.015 * row["acfScore"]
    candidates.sort(key=lambda row: row["emission"], reverse=True)
    candidates = candidates[:6]
    windows.append({"startMs": start, "endMs": end, "candidates": candidates})
    if len(windows) % 25 == 0:
        print("PROCESSED", len(windows), "windows", flush=True)

# 轻约束 Viterbi：允许真实变速，但避免每个窗口在谐波候选间无代价跳转。
dp = []
back = []
for index, window in enumerate(windows):
    scores = []
    pointers = []
    for candidate in window["candidates"]:
        if index == 0:
            scores.append(candidate["emission"])
            pointers.append(-1)
            continue
        best_score = -math.inf
        best_previous = -1
        for previous_index, previous in enumerate(windows[index - 1]["candidates"]):
            ratio = abs(math.log(candidate["bpm"] / previous["bpm"]))
            penalty = (0.002 if ratio > 0.015 else 0.0) + 0.025 * ratio
            value = dp[index - 1][previous_index] + candidate["emission"] - penalty
            if value > best_score:
                best_score = value
                best_previous = previous_index
        scores.append(best_score)
        pointers.append(best_previous)
    dp.append(scores)
    back.append(pointers)

selected_indices = [int(np.argmax(dp[-1]))]
for index in range(len(windows) - 1, 0, -1):
    selected_indices.append(back[index][selected_indices[-1]])
selected_indices.reverse()
selected = []
for index, selected_index in enumerate(selected_indices):
    row = windows[index]["candidates"][selected_index]
    selected.append({"startMs": windows[index]["startMs"], "endMs": windows[index]["endMs"], **row})

(ROOT / "tempo-curve.json").write_text(json.dumps({
    "version": "v664-audio-only-tempo-curve-v1", "windowMs": 8000, "hopMs": 2000,
    "windows": windows, "selected": selected,
}, ensure_ascii=False, indent=2), encoding="utf-8")
for row in selected:
    print(f'{row["startMs"] / 1000:7.1f}s {row["bpm"]:9.3f} BPM grid={row["gridScore"]:.4f} acf={row["acfScore"]:.4f} phase={row["phaseMs"]:.2f}')
print("V664_AUDIO_ONLY_TEMPO_CURVE_WRITTEN")
