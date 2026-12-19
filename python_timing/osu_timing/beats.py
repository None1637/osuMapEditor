from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy.signal import find_peaks


@dataclass
class BeatObservations:
    """Beat probabilities and an expanded pulse train.

    Beat This! sometimes reports every beat and sometimes every second beat
    (half-time). ``unit_times`` expands those reports into the quarter-pulse
    grid used by osu! red lines. Synthetic midpoints receive a low weight so
    that they stabilise phase without dominating the fit.
    """
    frame_rate: int
    raw_times: np.ndarray
    raw_confidence: np.ndarray
    unit_times: np.ndarray
    unit_weights: np.ndarray
    unit_observed: np.ndarray


def resolve_device(requested: str = "auto") -> str:
    if requested != "auto":
        return requested
    try:
        import torch
        return "cuda:0" if torch.cuda.is_available() else "cpu"
    except Exception:
        return "cpu"


def predict_beat_activations(
    audio_path: str | Path,
    checkpoint: str | Path,
    *,
    device: str = "auto",
    float16: bool = False,
    cache_dir: str | Path | None = None,
) -> np.ndarray:
    """Return Beat This! beat/downbeat logits (2 x frames at 50 fps)."""
    cache = None
    if cache_dir is not None:
        cache_dir = Path(cache_dir)
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache = cache_dir / "beat_this_final0.npy"
        if cache.exists():
            a = np.load(cache)
            if a.ndim == 2 and a.shape[0] >= 1:
                return a[0].astype(np.float32).reshape(-1)
            if a.ndim == 1:
                return a.astype(np.float32)
    import torch
    from beat_this.inference import Audio2Frames, load_audio

    ckpt = Path(checkpoint)
    if not ckpt.exists():
        raise FileNotFoundError(
            f"找不到 Beat This 权重：{ckpt}。请用 --model 指定 final0.ckpt，"
            "或先用 --seed .osu 并准备模型权重。"
        )
    dev = resolve_device(device)
    model = Audio2Frames(checkpoint_path=str(ckpt), device=dev, float16=float16)
    signal, sr = load_audio(str(audio_path), dtype="float32")
    with torch.inference_mode():
        logits = model(signal, int(sr))[0].detach().cpu().numpy().astype(np.float32).reshape(-1)
    if cache is not None:
        np.save(cache, logits)
    return logits


def peaks_from_logits(
    beat_logits: np.ndarray,
    *,
    fps: int = 50,
    height: float = 0.25,
    distance_s: float = 0.24,
    prominence: float = 0.08,
) -> tuple[np.ndarray, np.ndarray]:
    """Peak-pick beat activations and refine peak positions to sub-frames."""
    logits = np.asarray(beat_logits, dtype=np.float64)
    p = 1.0 / (1.0 + np.exp(-np.clip(logits, -40, 40)))
    peaks, _ = find_peaks(p, height=height, distance=int(distance_s * fps), prominence=prominence)
    times = []
    for k in peaks:
        d = 0.0
        if 1 <= k < len(logits) - 1:
            y1, y2, y3 = logits[k - 1], logits[k], logits[k + 1]
            den = y1 - 2.0 * y2 + y3
            if abs(den) > 1e-12:
                d = float(np.clip(0.5 * (y1 - y3) / den, -0.5, 0.5))
        times.append((k + d) / fps)
    return np.asarray(times, dtype=np.float64), p[peaks].astype(np.float64)


def expand_unit_beats(
    raw_times: np.ndarray,
    raw_confidence: np.ndarray,
    *,
    sparse_ratio: float = 0.575,
    dense_interval_ratio: float = 0.6,
    synthetic_weight: float = 0.25,
    min_weight: float = 0.05,
) -> BeatObservations:
    raw_times = np.asarray(raw_times, dtype=np.float64)
    conf = np.asarray(raw_confidence, dtype=np.float64)
    if len(raw_times) < 2:
        raise ValueError("Beat This 检出的拍点不足，无法测量。")
    d = np.diff(raw_times)
    # v680: Fast songs often make Beat This! switch between half-time and
    # every-beat. A fixed 0.575 s threshold then misses a 0.516 s half-time
    # stream entirely (e.g. a constant 232 BPM song). Detect the safe case:
    # most raw gaps sit tightly around M and a meaningful cluster sits around
    # M/2. In that case use M*0.6 as the sparse threshold. Variable-tempo
    # tracks have broad gap distributions and keep the configured threshold.
    configured_sparse = float(sparse_ratio)
    if len(d) >= 12:
        m = float(np.median(d))
        if m > 0:
            mad_ratio = float(np.median(np.abs(d - m)) / m)
            main_share = float(np.mean(np.abs(d - m) <= 0.12 * m))
            half_share = float(np.mean(np.abs(d - m / 2.0) <= 0.12 * m / 2.0))
            if mad_ratio <= 0.08 and main_share >= 0.65 and half_share >= max(0.05, 8.0 / len(d)):
                configured_sparse = min(configured_sparse, m * 0.6)
    ms = np.ones(len(d), dtype=int)
    for i in range(len(d)):
        local = np.median(d[max(0, i - 3):min(len(d), i + 4)])
        # v678: At a half-time → every-beat transition, the 7-gap median is
        # still sparse while the current raw gap is already a full beat.
        # Inserting a midpoint there manufactures an impossible sub-beat
        # pulse (e.g. 180 BPM becomes ~160 ms), and the automatic DP can turn
        # that cluster into a fake 220 BPM red line. Only fill gaps that are
        # themselves sparse, not merely short relative to a half-time median.
        sparse_gap = d[i] >= dense_interval_ratio * local
        ms[i] = 2 if local >= configured_sparse and sparse_gap else 1

    def w_of(p: float) -> float:
        return float(np.clip((p - 0.15) / 0.85, min_weight, 1.0))

    ut, uw, uo = [], [], []
    for i in range(len(raw_times)):
        if i == 0:
            ut.append(raw_times[0]); uw.append(w_of(conf[0])); uo.append(1)
        elif ms[i - 1] == 2:
            ut.append((raw_times[i - 1] + raw_times[i]) / 2.0)
            uw.append(synthetic_weight); uo.append(0)
            ut.append(raw_times[i]); uw.append(w_of(conf[i])); uo.append(1)
        else:
            ut.append(raw_times[i]); uw.append(w_of(conf[i])); uo.append(1)
    return BeatObservations(50, raw_times, conf, np.asarray(ut), np.asarray(uw), np.asarray(uo))
