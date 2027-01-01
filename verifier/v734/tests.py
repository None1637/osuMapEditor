"""v734: Timing Lab constant-tempo estimator + audio range slicer (pure Python checks)."""
from __future__ import annotations

import sys
import tempfile
import wave
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "python_timing"))

from osu_timing.audio import slice_audio_to_wav  # noqa: E402
from osu_timing.beats import BeatObservations  # noqa: E402
from osu_timing.segment import estimate_constant_tempo  # noqa: E402

failures = 0


def ok(cond: bool, msg: str) -> None:
    global failures
    if cond:
        print("  ok:", msg)
    else:
        failures += 1
        print("  FAIL:", msg)


def obs_for(bpm: float, start_s: float = 0.5, count: int = 120) -> BeatObservations:
    period = 60.0 / bpm
    times = start_s + np.arange(count) * period
    w = np.ones(count)
    return BeatObservations(50, times, w, times, w, np.ones(count, dtype=int))


print("== estimate_constant_tempo (v734)")
line = estimate_constant_tempo(obs_for(120.0), min_bpm=60, max_bpm=200)
ok(line is not None and line.bpm == 120 and line.warning is None, f"120 BPM click pulse -> {line.bpm if line else None} BPM")
ok(line is not None and abs(line.offset_ms - 500) <= 2, f"offset near 500 ms (got {line.offset_ms if line else None})")
ok(line is not None and line.rms_ms is not None and line.rms_ms < 1.0, "constant fit residual < 1 ms")
line2 = estimate_constant_tempo(obs_for(174.0, 0.3), min_bpm=80, max_bpm=240)
ok(line2 is not None and line2.bpm == 174 and abs(line2.offset_ms - 300) <= 2, f"174 BPM -> {line2.bpm if line2 else None} BPM / {line2.offset_ms if line2 else None} ms")
few = obs_for(120.0, 1.0, 3)
ok(estimate_constant_tempo(few, min_bpm=60, max_bpm=200) is None, "fewer than 4 pulses -> None")
noisy = obs_for(120.0, 0.5, 12)
rng = np.random.default_rng(7)
noisy.unit_times = noisy.unit_times + rng.uniform(-0.12, 0.12, 12)
line3 = estimate_constant_tempo(noisy, min_bpm=60, max_bpm=200)
ok(line3 is not None and (line3.warning or "") == "low confidence; constant-tempo fit only",
   f"strict check fails but fallback still returns a single BPM with review warning ({line3.bpm if line3 else None}, {line3.warning if line3 else None})")

print("== slice_audio_to_wav (v734)")
with tempfile.TemporaryDirectory(prefix="v734-audio-") as td:
    src = Path(td) / "src.wav"
    sr = 22050
    t = np.arange(sr * 2) / sr
    pcm = np.clip(np.round(np.sin(2 * np.pi * 440.0 * t) * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(src), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes())
    out = slice_audio_to_wav(src, 500.0, 1500.0, Path(td) / "slice.wav")
    with wave.open(str(out), "rb") as r:
        frames = r.getnframes(); out_sr = r.getframerate(); data = np.frombuffer(r.readframes(frames), dtype="<i2")
    ok(out_sr == sr and frames == sr, f"1.0 s slice at 22050 Hz writes 22050 frames (got {frames} @ {out_sr})")
    # Compare the first slice sample with the 0.5 s source sample (allow ±1 LSB quantization).
    ok(abs(int(data[0]) - int(pcm[sr // 2])) <= 1, "slice starts at source sample 0.5 s")
    try:
        slice_audio_to_wav(src, 0.0, 100.0, Path(td) / "too-short.wav")
        ok(False, "too-short range must raise")
    except RuntimeError:
        ok(True, "too-short range (<0.5 s) raises RuntimeError")

if failures:
    print(f"V734_PY_TESTS_FAILED: {failures}")
    raise SystemExit(1)
print("V734_PY_TESTS_PASSED")
