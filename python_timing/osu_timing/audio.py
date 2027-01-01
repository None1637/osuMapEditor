from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import shutil
import subprocess

import numpy as np


@dataclass
class AudioFeatures:
    sample_rate: int
    hop_length: int
    duration: float
    onset_times: np.ndarray
    percussive_onset: np.ndarray


def _ffmpeg_exe(ffmpeg: str | None = None) -> str:
    exe = ffmpeg or shutil.which("ffmpeg")
    if not exe:
        raise RuntimeError("未找到 ffmpeg；请安装 ffmpeg 或用 --ffmpeg 指定路径。")
    return exe


def decode_mono(path: str | Path, sample_rate: int = 22050, ffmpeg: str | None = None) -> np.ndarray:
    """Decode the first audio stream to mono float32 PCM using ffmpeg."""
    cmd = [
        _ffmpeg_exe(ffmpeg), "-v", "error", "-nostdin", "-i", str(path),
        "-map", "0:a:0", "-vn", "-ac", "1", "-ar", str(sample_rate),
        "-f", "f32le", "pipe:1",
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace")[-1200:]
        raise RuntimeError(f"ffmpeg 解码失败（退出码 {proc.returncode}）：{err}")
    data = np.frombuffer(proc.stdout, dtype="<f4")
    if len(data) == 0:
        raise RuntimeError("ffmpeg 未返回音频采样。")
    return data.astype(np.float32, copy=False)


def extract_features(
    audio_path: str | Path,
    *,
    sample_rate: int = 22050,
    hop_length: int = 64,
    ffmpeg: str | None = None,
    cache_dir: str | Path | None = None,
) -> AudioFeatures:
    """Build a high-resolution percussive spectral-flux onset envelope.

    HPSS keeps drum transients and suppresses sustained melodic instruments.
    At 22050 Hz and hop 64 the envelope spacing is about 1.45 ms, which is fine
    enough for fitting beat phases without the 20 ms grid of the neural model.
    """
    cache = None
    if cache_dir is not None:
        cache_dir = Path(cache_dir)
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache = cache_dir / f"features_sr{sample_rate}_hop{hop_length}.npz"
        if cache.exists():
            z = np.load(cache)
            if int(z["sr"]) == sample_rate and int(z["hop"]) == hop_length:
                return AudioFeatures(sample_rate, hop_length, float(z["duration"]),
                                     z["times"].astype(np.float64), z["onset"].astype(np.float32))

    import librosa

    y = decode_mono(audio_path, sample_rate, ffmpeg)
    if not np.any(np.abs(y) > 1e-6):
        raise RuntimeError("音频是静音的，无法测量 timing。")
    y = y / max(float(np.max(np.abs(y))), 1e-6)
    # The harmonic/percussive split is the one used for the manual measurement.
    _, y_perc = librosa.effects.hpss(y, kernel_size=31, margin=(1.0, 2.0))
    onset = librosa.onset.onset_strength(
        y=y_perc, sr=sample_rate, hop_length=hop_length, aggregate=np.mean,
        fmax=sample_rate / 2, n_mels=128,
    ).astype(np.float32)
    times = librosa.frames_to_time(np.arange(len(onset)), sr=sample_rate, hop_length=hop_length)
    duration = len(y) / sample_rate
    if cache is not None:
        np.savez_compressed(cache, sr=sample_rate, hop=hop_length, duration=duration,
                            times=times, onset=onset)
    return AudioFeatures(sample_rate, hop_length, duration, times, onset)


def slice_audio_to_wav(
    audio_path: str | Path,
    start_ms: float,
    end_ms: float,
    out_path: str | Path,
    *,
    sample_rate: int = 22050,
    ffmpeg: str | None = None,
) -> Path:
    """Decode the source once and write only [start_ms, end_ms) as mono PCM16 WAV."""
    full = decode_mono(audio_path, sample_rate, ffmpeg)
    a = max(0, int(round(float(start_ms) * sample_rate / 1000.0)))
    b = min(len(full), int(round(float(end_ms) * sample_rate / 1000.0)))
    if b - a < int(sample_rate * 0.5):
        raise RuntimeError("选定区间太短，无法测量 timing（至少需要 0.5 秒）。")
    import wave
    seg = full[a:b]
    pcm = np.clip(np.round(seg * 32767.0), -32768, 32767).astype("<i2")
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm.tobytes())
    return out
