# v669: 开头先估计全局178候选，再用58拍跨频段一致性自由精修offset；不锁定2098。
from __future__ import annotations

import bisect
import json
import math
import statistics
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
peaks = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))["peaks"]
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
analysis_end = 21649.0  # 仅作为本轮人工基准的评测截点，不作为offset或分段输入。
seed = max((row for row in peaks if 1000 <= row["timeMs"] <= 5000), key=lambda row: row["strength"])
strong = [row for row in peaks if seed["timeMs"] <= row["timeMs"] <= seed["timeMs"] + 5000 and row["strength"] >= 0.18]


def match(period: float, offset: float, radius: float = 3.0) -> dict:
    matched = []
    for peak in strong:
        beat = round((peak["timeMs"] - offset) / period)
        predicted = offset + beat * period
        residual = peak["timeMs"] - predicted
        if abs(residual) <= radius:
            matched.append({"timeMs": peak["timeMs"], "strength": peak["strength"], "beat": beat, "residualMs": residual})
    return {"periodMs": period, "offsetMs": offset, "count": len(matched),
            "weightedCount": sum(row["strength"] for row in matched),
            "beatSpan": max((row["beat"] for row in matched), default=0) - min((row["beat"] for row in matched), default=0),
            "medianAbsMs": statistics.median([abs(row["residualMs"]) for row in matched]) if matched else None,
            "matched": matched}


def refine(model: dict) -> dict:
    current = model
    for _ in range(3):
        beat = np.array([row["beat"] for row in current["matched"]], dtype=float)
        time = np.array([row["timeMs"] for row in current["matched"]], dtype=float)
        matrix = np.column_stack([np.ones(len(beat)), beat])
        offset, period = np.linalg.lstsq(matrix, time, rcond=None)[0]
        current = match(float(period), float(offset))
    return current


candidates = []
for left in range(len(strong)):
    for right in range(left + 1, len(strong)):
        delta = strong[right]["timeMs"] - strong[left]["timeMs"]
        for beats in range(1, 18):
            period = delta / beats
            bpm = 60000 / period
            if not 120 <= bpm <= 220:
                continue
            model = match(period, strong[left]["timeMs"])
            if model["count"] >= 4:
                candidates.append(model)
refined = []
for model in sorted(candidates, key=lambda row: (row["weightedCount"], row["count"], row["beatSpan"]), reverse=True)[:100]:
    row = refine(model)
    if not any(abs(row["periodMs"] - other["periodMs"]) < 0.2 and abs(row["offsetMs"] - other["offsetMs"]) < 2 for other in refined):
        refined.append(row)
refined.sort(key=lambda row: (row["weightedCount"], row["count"], row["beatSpan"]), reverse=True)
best = refined[0]
integer_bpm = round(60000 / best["periodMs"])
integer_period = 60000 / integer_bpm
integer_offset = statistics.median(row["timeMs"] - row["beat"] * integer_period for row in best["matched"])
integer = match(integer_period, integer_offset)
continuous_error = statistics.median(abs(row["residualMs"]) for row in best["matched"])
integer_error = statistics.median(abs(row["residualMs"]) for row in integer["matched"])
selected = integer if integer["count"] == best["count"] and integer_error <= continuous_error + 0.5 else best
bpm = 60000 / selected["periodMs"]
initial_offset = selected["offsetMs"]
period = selected["periodMs"]
beat_count = math.floor((analysis_end - initial_offset) / period) + 1
band_times = {name: [row["timeMs"] for row in rows] for name, rows in bands.items()}


def nearest(name: str, value: float, radius: float) -> dict | None:
    rows = bands[name]
    times = band_times[name]
    position = bisect.bisect_left(times, value - radius)
    choices = []
    while position < len(rows) and times[position] <= value + radius:
        choices.append(rows[position])
        position += 1
    if not choices:
        return None
    peak = min(choices, key=lambda row: abs(row["timeMs"] - value))
    return {"timeMs": peak["timeMs"], "strength": peak["strength"], "residualMs": peak["timeMs"] - value}


def evaluate(offset: float, include_rows: bool = False) -> dict:
    rows = []
    full_concentration = 0.0
    max_band_concentration = 0.0
    consensus_score = 0.0
    for beat in range(beat_count):
        value = offset + beat * period
        hits = {name: nearest(name, value, 12) for name in ("full", "low", "mid", "high")}
        hits = {name: hit for name, hit in hits.items() if hit is not None}
        full = hits.get("full")
        if full:
            full_concentration += full["strength"] * math.exp(-0.5 * (full["residualMs"] / 3) ** 2)
        other = [hit for name, hit in hits.items() if name != "full"]
        if other:
            max_band_concentration += max(hit["strength"] * math.exp(-0.5 * (hit["residualMs"] / 3) ** 2) for hit in other)
        consensus = sum(abs(hit["residualMs"]) <= 6 for hit in hits.values())
        consensus_score += consensus
        if include_rows:
            rows.append({"beat": beat, "gridMs": value, "hits": hits,
                         "consensusBandsWithin6": consensus,
                         "oldGridFailure": consensus < 2})
    score = full_concentration + 0.5 * max_band_concentration + 0.05 * consensus_score
    return {"offsetMs": offset, "score": score, "fullConcentration": full_concentration,
            "maxBandConcentration": max_band_concentration, "consensusScore": consensus_score, "beats": rows}


scan = [evaluate(float(offset)) for offset in np.arange(initial_offset - 8, initial_offset + 8.0001, 0.02)]
scan.sort(key=lambda row: row["score"], reverse=True)
global_fit = evaluate(scan[0]["offsetMs"], include_rows=True)
beat_rows = global_fit.pop("beats")
full_hits = [row["hits"]["full"] for row in beat_rows if "full" in row["hits"] and abs(row["hits"]["full"]["residualMs"]) <= 6]
support = {
    "beats": len(beat_rows),
    "fullWithin6": sum("full" in row["hits"] and abs(row["hits"]["full"]["residualMs"]) <= 6 for row in beat_rows),
    "fullWithin3": sum("full" in row["hits"] and abs(row["hits"]["full"]["residualMs"]) <= 3 for row in beat_rows),
    "atLeast2BandsWithin6": sum(row["consensusBandsWithin6"] >= 2 for row in beat_rows),
    "atLeast3BandsWithin6": sum(row["consensusBandsWithin6"] >= 3 for row in beat_rows),
    "oldGridFailureBeats": sum(row["oldGridFailure"] for row in beat_rows),
    "fullMedianAbsMs": statistics.median(abs(row["residualMs"]) for row in full_hits),
    "fullP90AbsMs": float(np.percentile([abs(row["residualMs"]) for row in full_hits], 90)),
}
summary = {"seedOnsetMs": seed["timeMs"], "selectedBpm": bpm, "initialOffsetMs": initial_offset,
           "globalOffsetMs": global_fit["offsetMs"], "globalOffsetRoundedMs": round(global_fit["offsetMs"]),
           "continuousCandidateBpm": 60000 / best["periodMs"], "integerApplied": selected is integer,
           "integerCandidateBpm": integer_bpm, "beatCount": beat_count, "support": support,
           "offsetIsAudioEstimated": True, "humanReferenceOnly": "21649仅作评测截点；BPM与offset均由音频估计，2098未被固定"}
(ROOT / "opening-global-grid.json").write_text(json.dumps({"version": "v669-opening-global-grid-v1",
    "summary": summary, "initialStrongFit": selected, "globalFit": global_fit, "topPhaseCandidates": scan[:10],
    "beats": beat_rows}, ensure_ascii=False, indent=2), encoding="utf-8")
output = f"""# v669 AUDIO-ONLY GLOBAL OPENING GRID; BPM and offset estimated from audio; evaluated through 21649 ms.
# timeMs,beatLength,meter,sampleSet,sampleIndex,volume,uninherited,effects
{round(global_fit['offsetMs'])},{period:.15g},4,2,0,100,1,0
"""
(ROOT / "opening-178-auto.txt").write_text(output, encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("V669_OPENING_GLOBAL_GRID_WRITTEN")
