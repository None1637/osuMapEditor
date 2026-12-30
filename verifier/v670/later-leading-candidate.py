# v670: 对主候选做整数BPM对照，输出明确标注待确认的草稿和本地听辨短片段。
from __future__ import annotations

import bisect
import json
import math
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
search = json.loads((ROOT / "later-grid-search.json").read_text(encoding="utf-8"))
refine = json.loads((ROOT / "later-residual-refine.json").read_text(encoding="utf-8"))
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
start, end = search["summary"]["rangeMs"]
thresholds = search["summary"]["bandThresholds"]
leading = refine["models"]["candidate3"]["refined"]


def strong(band: str) -> list[dict]:
    return [row for row in bands[band] if start <= row["timeMs"] < end and row["strength"] >= thresholds[band]]


def grid(model: dict, lo: float = start, hi: float = end) -> np.ndarray:
    period = 60000 / model["bpm"]
    first = math.ceil((lo - model["offsetMs"]) / period - 1e-10)
    last = math.ceil((hi - model["offsetMs"]) / period - 1e-10)
    return model["offsetMs"] + np.arange(first, last) * period


def metrics(model: dict, band: str) -> dict:
    rows = strong(band)
    times = [row["timeMs"] for row in rows]
    pairs = []
    values = grid(model)
    for gi, value in enumerate(values):
        pos = bisect.bisect_left(times, value - 10)
        while pos < len(rows) and times[pos] <= value + 10:
            pairs.append((abs(times[pos] - value), gi, pos))
            pos += 1
    pairs.sort()
    used_grid, used_peak, residuals = set(), set(), []
    for _, gi, pi in pairs:
        if gi in used_grid or pi in used_peak:
            continue
        used_grid.add(gi)
        used_peak.add(pi)
        residuals.append(times[pi] - values[gi])
    absolute = sorted(abs(value) for value in residuals)
    return {"gridCount": len(values), "matched": len(residuals),
            "within3": int(sum(value <= 3 for value in absolute)),
            "within6": int(sum(value <= 6 for value in absolute)),
            "medianAbsMs": float(np.median(absolute)) if absolute else None,
            "p90AbsMs": float(absolute[math.floor((len(absolute) - 1) * .9)]) if absolute else None,
            "meanGaussian3": float(np.mean([math.exp(-.5 * (value / 3) ** 2) for value in residuals])) if residuals else 0.0}


def optimize_integer(bpm: int) -> dict:
    best = None
    # v670: 只优化相位；不能用整数BPM重新自由漂移速度。
    for offset in np.arange(leading["offsetMs"] - 40, leading["offsetMs"] + 40.0001, .05):
        model = {"bpm": float(bpm), "offsetMs": float(offset)}
        low = metrics(model, "low")
        score = low["meanGaussian3"] + .2 * low["within6"] / low["gridCount"]
        if best is None or score > best[0]:
            best = (score, model, low)
    return {"model": best[1], "low": best[2], "full": metrics(best[1], "full")}


models = {
    "leadingRefined": leading,
    "original194_5": search["models"]["candidate3"] | {},
    "old178_12": search["models"]["candidate2"] | {},
    "alternative162_425": {"bpm": 162.425, "offsetMs": 21649.0},
}
report = {name: {"model": {"bpm": row["bpm"], "offsetMs": row["offsetMs"]},
                 "low": metrics(row, "low"), "full": metrics(row, "full")} for name, row in models.items()}
report["integer194"] = optimize_integer(194)
report["integer195"] = optimize_integer(195)

summary = {"rangeMs": [start, end], "status": "leading_candidate_requires_listening_confirmation",
    "leading": leading, "leadingRoundedOffsetMs": round(leading["offsetMs"]),
    "leadingBeatLengthMs": 60000 / leading["bpm"],
    "notFinalReason": "候选由低频匹配精修，仍需听辨主拍；13/17在±3 ms不等于红线本身已证明3 ms精度。",
    "roundingDecision": "194.46475不强行取整；整数194和195单独优化相位后的指标保存在models中。"}
(ROOT / "later-leading-candidate.json").write_text(json.dumps({"version": "v670-later-leading-candidate-v1",
    "summary": summary, "models": report}, ensure_ascii=False, indent=2), encoding="utf-8")

opening = (ROOT.parent / "v669" / "opening-178-auto.txt").read_text(encoding="utf-8").rstrip()
text = (opening + "\n\n# v670 PROVISIONAL / 待听辨确认，不是最终全曲timing。\n"
        "# 候选覆盖21649-27042 ms；实际第一拍从21763.003 ms开始。\n"
        f"{round(leading['offsetMs'])},{60000 / leading['bpm']:.12f},4,2,0,100,1,0\n")
(ROOT / "later-timing-PROVISIONAL.txt").write_text(text, encoding="utf-8")

# v670: 复用已解码PCM，只在工作区生成约5.4秒对照片段，不复制完整歌曲。
meta = json.loads((AUDIO / "decoded" / "meta.json").read_text(encoding="utf-8"))
rate = meta["sampleRate"]
pcm_start = max(0, int(start * rate / 1000))
pcm_end = min(meta["length"], int(end * rate / 1000))
left = np.fromfile(AUDIO / "decoded" / "ch0.f32", dtype=np.float32, count=pcm_end - pcm_start, offset=pcm_start * 4)
right = np.fromfile(AUDIO / "decoded" / "ch1.f32", dtype=np.float32, count=pcm_end - pcm_start, offset=pcm_start * 4)
original = (left.astype(np.float64) + right.astype(np.float64)) * .25
clips = ROOT / "review-clips"
clips.mkdir(exist_ok=True)
click_models = {"194.46475": leading, "194.5": models["original194_5"],
                "178.12": models["old178_12"], "162.425": models["alternative162_425"]}
for label, model in click_models.items():
    mixed = original.copy()
    for value in grid(model):
        click_start = int((value - start) * rate / 1000)
        length = min(int(.018 * rate), len(mixed) - click_start)
        if click_start < 0 or length <= 0:
            continue
        t = np.arange(length) / rate
        click = .32 * np.sin(2 * np.pi * 1760 * t) * np.exp(-t * 240)
        mixed[click_start:click_start + length] += click
    peak = np.max(np.abs(mixed))
    if peak > .98:
        mixed *= .98 / peak
    path = clips / f"candidate-{label}-21.649-27.042.wav"
    with wave.open(str(path), "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(rate)
        output.writeframes((np.clip(mixed, -1, 1) * 32767).astype("<i2").tobytes())
    print("CLIP", path.name, path.stat().st_size)

for name, row in report.items():
    print("MODEL", name, row["model"], "low", row["low"], "full", row["full"])
print("V670_LEADING_CANDIDATE_WRITTEN status=PROVISIONAL")
