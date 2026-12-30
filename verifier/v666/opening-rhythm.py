# v666: 用强 onset 的整数拍 RANSAC 重估首段；普通包络均分不再能单独决定拍级。
from __future__ import annotations

import json
import math
import statistics
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
peaks = json.loads((AUDIO / "onset-peaks.json").read_text(encoding="utf-8"))["peaks"]
strong = [row for row in peaks if 2000 <= row["timeMs"] <= 7000 and row["strength"] >= 0.18]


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
        for beats in range(1, 17):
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
# 使用相同整数拍序号测试整数 BPM，避免重新选择另一组峰。
integer_bpm = round(60000 / best["periodMs"])
integer_period = 60000 / integer_bpm
integer_offset = statistics.median(row["timeMs"] - row["beat"] * integer_period for row in best["matched"])
integer = match(integer_period, integer_offset)
continuous_error = statistics.median(abs(row["residualMs"]) for row in best["matched"])
integer_error = statistics.median(abs(row["residualMs"]) for row in integer["matched"])
selected = integer if integer["count"] == best["count"] and integer_error <= continuous_error + 0.5 else best
selected = {**selected, "bpm": 60000 / selected["periodMs"], "integerApplied": selected is integer,
            "continuousMedianAbsMs": continuous_error, "integerMedianAbsMs": integer_error}
old = match(60000 / 194.1021126432179, 2097)
summary = {"strongOnsets": len(strong), "selectedBpm": selected["bpm"], "selectedOffsetMs": round(selected["offsetMs"]),
           "selectedStrongCount": selected["count"], "selectedWeightedCount": selected["weightedCount"],
           "selectedBeatSpan": selected["beatSpan"], "old194StrongCount": old["count"], "old194WeightedCount": old["weightedCount"]}
(ROOT / "opening-rhythm.json").write_text(json.dumps({
    "version": "v666-accent-integer-beat-ransac-v1", "summary": summary,
    "selected": selected, "old194": old,
    "alternatives": [{**row, "bpm": 60000 / row["periodMs"]} for row in refined[:10]],
}, ensure_ascii=False, indent=2), encoding="utf-8")
source_lines = (ROOT.parent / "v665" / "independent-timing-refined.txt").read_text(encoding="utf-8").splitlines()
output = []
replaced = False
for line in source_lines:
    if line and not line.startswith("#") and not replaced:
        fields = line.split(",")
        fields[0] = str(round(selected["offsetMs"]))
        fields[1] = f'{selected["periodMs"]:.15g}'
        line = ",".join(fields)
        replaced = True
    if line.startswith("# v665"):
        line = "# v666 AUDIO-ONLY RESEARCH DRAFT; opening accent rhythm corrected; other segments remain under review."
    output.append(line)
(ROOT / "independent-timing-opening-fix.txt").write_text("\n".join(output) + "\n", encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("SELECTED MATCHES")
for row in selected["matched"]:
    print(row)
print("ALTERNATIVES")
for row in refined[:5]:
    print("BPM", 60000 / row["periodMs"], "offset", row["offsetMs"], "count", row["count"], "weighted", row["weightedCount"], "span", row["beatSpan"])
print("V666_OPENING_RHYTHM_WRITTEN")
