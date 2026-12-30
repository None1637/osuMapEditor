# v671: 将非整数主候选拆成两段整数BPM红线，比较增益并防止仅因参数更多而过拟合。
from __future__ import annotations

import json
import math
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
search = json.loads((ROOT.parent / "v670" / "later-grid-search.json").read_text(encoding="utf-8"))
leading_doc = json.loads((ROOT.parent / "v670" / "later-leading-candidate.json").read_text(encoding="utf-8"))
leading = leading_doc["summary"]["leading"]
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
start, end = search["summary"]["rangeMs"]
thresholds = search["summary"]["bandThresholds"]
integer_bpms = (193, 194, 195, 196)
minimum_grids_per_segment = 5


def strong(band: str, lo: float = start, hi: float = end) -> list[dict]:
    return [row for row in bands[band] if lo <= row["timeMs"] < hi and row["strength"] >= thresholds[band]]


@lru_cache(maxsize=None)
def strong_times(band: str, lo: float, hi: float) -> np.ndarray:
    # v671: 缓存相同区间的强峰，避免数十万次重复解析JSON列表。
    return np.array([row["timeMs"] for row in strong(band, lo, hi)])


def grid(model: dict, lo: float, hi: float) -> np.ndarray:
    period = 60000 / model["bpm"]
    first = math.ceil((lo - model["offsetMs"]) / period - 1e-10)
    last = math.ceil((hi - model["offsetMs"]) / period - 1e-10)
    return model["offsetMs"] + np.arange(first, last) * period


def fast_metrics(model: dict, lo: float, hi: float, band: str = "low") -> dict:
    values = grid(model, lo, hi)
    times = strong_times(band, lo, hi)
    if not len(values) or not len(times):
        return {"gridCount": len(values), "matched": 0, "within3": 0, "within6": 0,
                "meanGaussian3": 0.0, "score": -1.0}
    positions = np.abs(times[None, :] - values[:, None])
    nearest = np.min(positions, axis=1)
    matched = nearest[nearest <= 10]
    gaussian = float(np.mean(np.exp(-.5 * (matched / 3) ** 2))) if len(matched) else 0.0
    within6 = int(np.sum(matched <= 6))
    # v671: 搜索分只用于排序；最终报告改用一对一匹配。
    score = gaussian + .15 * within6 / len(values)
    return {"gridCount": len(values), "matched": len(matched), "within3": int(np.sum(matched <= 3)),
            "within6": within6, "meanGaussian3": gaussian, "score": score}


def exact_metrics(model: dict, lo: float, hi: float, band: str) -> dict:
    values = grid(model, lo, hi)
    rows = strong(band, lo, hi)
    times = np.array([row["timeMs"] for row in rows])
    pairs = []
    for gi, value in enumerate(values):
        for pi in np.flatnonzero(np.abs(times - value) <= 10):
            pairs.append((abs(times[pi] - value), gi, int(pi)))
    pairs.sort()
    used_grid, used_peak, residuals = set(), set(), []
    for _, gi, pi in pairs:
        if gi in used_grid or pi in used_peak:
            continue
        used_grid.add(gi)
        used_peak.add(pi)
        residuals.append(float(times[pi] - values[gi]))
    absolute = sorted(abs(value) for value in residuals)
    return {"gridCount": len(values), "matched": len(residuals),
            "within3": int(sum(value <= 3 for value in absolute)),
            "within6": int(sum(value <= 6 for value in absolute)),
            "medianAbsMs": float(np.median(absolute)) if absolute else None,
            "p90AbsMs": float(absolute[math.floor((len(absolute) - 1) * .9)]) if absolute else None,
            "meanGaussian3": float(np.mean([math.exp(-.5 * (value / 3) ** 2) for value in residuals])) if residuals else 0.0,
            "residualsMs": residuals}


@lru_cache(maxsize=None)
def optimize_segment(lo: float, hi: float, bpm: int, center: float | None = None, radius: float = 40, step: float = .25) -> dict | None:
    period = 60000 / bpm
    if center is None:
        center = leading["offsetMs"] + round((lo - leading["offsetMs"]) / period) * period
    best = None
    for offset in np.arange(center - radius, center + radius + .0001, step):
        model = {"bpm": float(bpm), "offsetMs": float(offset)}
        low = fast_metrics(model, lo, hi)
        full = fast_metrics(model, lo, hi, "full")
        combined_score = low["score"] + .5 * full["score"]
        if low["gridCount"] < minimum_grids_per_segment:
            continue
        if best is None or combined_score > best["combinedScore"]:
            best = {"bpm": bpm, "offsetMs": model["offsetMs"], "low": low, "full": full,
                    "combinedScore": combined_score}
    return best


# v671: 变化点只从较强低频 onset 中选，避免在任意静音位置制造无意义红线。
period = 60000 / leading["bpm"]
split_candidates = sorted({round(row["timeMs"], 3) for row in strong("low")
                           if row["strength"] >= .25 and start + minimum_grids_per_segment * period <= row["timeMs"] <= end - minimum_grids_per_segment * period})
coarse = []
for split in split_candidates:
    for bpm1 in integer_bpms:
        first = optimize_segment(start, split, bpm1)
        if first is None:
            continue
        for bpm2 in integer_bpms:
            second = optimize_segment(split, end, bpm2)
            if second is None:
                continue
            total_grids = first["low"]["gridCount"] + second["low"]["gridCount"]
            raw_score = (first["combinedScore"] * first["low"]["gridCount"] + second["combinedScore"] * second["low"]["gridCount"]) / total_grids
            coarse.append({"splitMs": split, "first": first, "second": second,
                           "rawScore": raw_score, "penalizedScore": raw_score - .01})
coarse.sort(key=lambda row: row["penalizedScore"], reverse=True)

# v671: 只对前12组做0.05 ms相位精修，避免穷举所有局部组合。
refined = []
for row in coarse[:12]:
    first = optimize_segment(start, row["splitMs"], row["first"]["bpm"], row["first"]["offsetMs"], .3, .05)
    second = optimize_segment(row["splitMs"], end, row["second"]["bpm"], row["second"]["offsetMs"], .3, .05)
    total_grids = first["low"]["gridCount"] + second["low"]["gridCount"]
    raw_score = (first["combinedScore"] * first["low"]["gridCount"] + second["combinedScore"] * second["low"]["gridCount"]) / total_grids
    refined.append({"splitMs": row["splitMs"], "first": first, "second": second,
                    "rawScore": raw_score, "penalizedScore": raw_score - .01})
refined.sort(key=lambda row: row["penalizedScore"], reverse=True)
best = refined[0]


def segment_report(row: dict, lo: float, hi: float) -> dict:
    model = {"bpm": float(row["bpm"]), "offsetMs": float(row["offsetMs"])}
    return {"model": model, "rangeMs": [lo, hi], "low": exact_metrics(model, lo, hi, "low"),
            "full": exact_metrics(model, lo, hi, "full")}


first_report = segment_report(best["first"], start, best["splitMs"])
second_report = segment_report(best["second"], best["splitMs"], end)
single_report = segment_report({"bpm": leading["bpm"], "offsetMs": leading["offsetMs"]}, start, end)
integer_single_reports = {}
for bpm in integer_bpms:
    optimized = optimize_segment(start, end, bpm)
    row = segment_report(optimized, start, end)
    integer_single_reports[str(bpm)] = {"model": row["model"],
        "low": {key: value for key, value in row["low"].items() if key != "residualsMs"},
        "full": {key: value for key, value in row["full"].items() if key != "residualsMs"}}


def combine_metrics(reports: list[dict], band: str) -> dict:
    rows = [row[band] for row in reports]
    residuals = [value for row in rows for value in row["residualsMs"]]
    absolute = sorted(abs(value) for value in residuals)
    return {"gridCount": sum(row["gridCount"] for row in rows), "matched": len(residuals),
            "within3": int(sum(value <= 3 for value in absolute)), "within6": int(sum(value <= 6 for value in absolute)),
            "medianAbsMs": float(np.median(absolute)) if absolute else None,
            "p90AbsMs": float(absolute[math.floor((len(absolute) - 1) * .9)]) if absolute else None,
            "meanGaussian3": float(np.mean([math.exp(-.5 * (value / 3) ** 2) for value in residuals])) if residuals else 0.0}


multi_low = combine_metrics([first_report, second_report], "low")
multi_full = combine_metrics([first_report, second_report], "full")
single_low = {key: value for key, value in single_report["low"].items() if key != "residualsMs"}
single_full = {key: value for key, value in single_report["full"].items() if key != "residualsMs"}
low_gain = multi_low["meanGaussian3"] - single_low["meanGaussian3"]
full_gain = multi_full["meanGaussian3"] - single_full["meanGaussian3"]
combined_gain = low_gain + full_gain
within3_gain = multi_low["within3"] - single_low["within3"]
full_within3_gain = multi_full["within3"] - single_full["within3"]
# v671: 额外红线必须改善低频与全频段的联合残差，不能只靠单一频段获益。
meaningful = combined_gain >= .01 and (within3_gain > 0 or full_within3_gain > 0)
summary = {"rangeMs": [start, end], "splitCandidateCount": len(split_candidates),
    "status": "provisional_two_integer_lines" if meaningful else "two_lines_not_meaningful_keep_single_candidate",
    "meaningfulImprovement": meaningful, "lowMeanGaussianGain": low_gain, "fullMeanGaussianGain": full_gain,
    "combinedMeanGaussianGain": combined_gain, "lowWithin3Gain": within3_gain, "fullWithin3Gain": full_within3_gain,
    "single": {"model": leading, "low": single_low, "full": single_full},
    "integerSingles": integer_single_reports,
    "twoLines": {"splitMs": best["splitMs"], "low": multi_low, "full": multi_full},
    "warning": "两段模型参数更多；即使指标改善也仍需听辨，不自动视为最终timing。"}
for row in (first_report, second_report):
    for band in ("low", "full"):
        row[band].pop("residualsMs")
(ROOT / "multi-integer-lines.json").write_text(json.dumps({"version": "v671-multi-integer-lines-v1",
    "summary": summary, "segments": [first_report, second_report], "topCoarse": coarse[:12]}, ensure_ascii=False, indent=2), encoding="utf-8")

opening = (ROOT.parent / "v669" / "opening-178-auto.txt").read_text(encoding="utf-8").rstrip()
lines = [opening, "", "# v671 PROVISIONAL / 两段整数BPM候选，需听辨确认，不是最终全曲timing。"]
for index, row in enumerate((first_report, second_report)):
    model = row["model"]
    values = grid(model, *row["rangeMs"])
    output_offset = round(float(values[0]))
    lines.append(f"# segment {index + 1}: {row['rangeMs'][0]:.3f}-{row['rangeMs'][1]:.3f} ms")
    lines.append(f"{output_offset},{60000 / model['bpm']:.12f},4,2,0,100,1,0")
(ROOT / "multi-integer-timing-PROVISIONAL.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")

# v671: 为最佳两段整数方案生成同一区间的本地听辨片段。
meta = json.loads((AUDIO / "decoded" / "meta.json").read_text(encoding="utf-8"))
rate = meta["sampleRate"]
pcm_start, pcm_end = int(start * rate / 1000), int(end * rate / 1000)
left = np.fromfile(AUDIO / "decoded" / "ch0.f32", dtype=np.float32, count=pcm_end - pcm_start, offset=pcm_start * 4)
right = np.fromfile(AUDIO / "decoded" / "ch1.f32", dtype=np.float32, count=pcm_end - pcm_start, offset=pcm_start * 4)
mixed = (left.astype(np.float64) + right.astype(np.float64)) * .25
for row in (first_report, second_report):
    for value in grid(row["model"], *row["rangeMs"]):
        click_start = int((value - start) * rate / 1000)
        length = min(int(.018 * rate), len(mixed) - click_start)
        if click_start < 0 or length <= 0:
            continue
        t = np.arange(length) / rate
        mixed[click_start:click_start + length] += .32 * np.sin(2 * np.pi * 1760 * t) * np.exp(-t * 240)
peak = np.max(np.abs(mixed))
if peak > .98:
    mixed *= .98 / peak
clips = ROOT / "review-clips"
clips.mkdir(exist_ok=True)
clip_name = f"two-integer-{first_report['model']['bpm']:.0f}-{second_report['model']['bpm']:.0f}-21.649-27.042.wav"
with wave.open(str(clips / clip_name), "wb") as output:
    output.setnchannels(1)
    output.setsampwidth(2)
    output.setframerate(rate)
    output.writeframes((np.clip(mixed, -1, 1) * 32767).astype("<i2").tobytes())
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("SEGMENTS", [(row["model"], row["rangeMs"]) for row in (first_report, second_report)])
print("CLIP", clip_name)
print("V671_MULTI_INTEGER_WRITTEN")
