# v670: 后续段只做持续网格挑战；跨频段逐拍支持、半段和奇偶折共同验证，不用包络直接插线。
from __future__ import annotations

import bisect
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
opening = json.loads((ROOT.parent / "v669" / "opening-global-grid.json").read_text(encoding="utf-8"))["summary"]
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
band_times = {name: [row["timeMs"] for row in rows] for name, rows in bands.items()}
# 密集段不能使用全部0.02弱峰，否则任何网格都能在±6 ms找到“支持”。
band_thresholds = {"full": 0.12, "low": 0.18, "mid": 0.14, "high": 0.12}
start, end = 21649.0, 27042.0


def nearest(name: str, value: float, radius: float = 12) -> dict | None:
    rows, times = bands[name], band_times[name]
    position = bisect.bisect_left(times, value - radius)
    choices = []
    while position < len(rows) and times[position] <= value + radius:
        if rows[position]["strength"] >= band_thresholds[name]:
            choices.append(rows[position])
        position += 1
    if not choices:
        return None
    peak = min(choices, key=lambda row: abs(row["timeMs"] - value))
    return {"timeMs": peak["timeMs"], "strength": peak["strength"], "residualMs": peak["timeMs"] - value}


def evaluate(bpm: float, offset: float, include_rows: bool = False) -> dict:
    period = 60000 / bpm
    first_index = math.ceil((start - offset) / period - 1e-9)
    last_index = math.ceil((end - offset) / period - 1e-9)
    grid = [offset + index * period for index in range(first_index, last_index)]
    rows = []
    full_concentration = max_band_concentration = consensus_score = 0.0
    for index, value in zip(range(first_index, last_index), grid):
        hits = {name: nearest(name, value) for name in ("full", "low", "mid", "high")}
        hits = {name: hit for name, hit in hits.items() if hit is not None}
        full = hits.get("full")
        if full:
            full_concentration += full["strength"] * math.exp(-0.5 * (full["residualMs"] / 3) ** 2)
        other = [hit for name, hit in hits.items() if name != "full"]
        if other:
            max_band_concentration += max(hit["strength"] * math.exp(-0.5 * (hit["residualMs"] / 3) ** 2) for hit in other)
        consensus = sum(abs(hit["residualMs"]) <= 6 for hit in hits.values())
        consensus_score += consensus
        rows.append({"beat": index, "gridMs": value, "hits": hits, "consensusBandsWithin6": consensus,
                     "oldGridFailure": consensus < 2})
    count = max(1, len(rows))
    score = (full_concentration + 0.5 * max_band_concentration + 0.05 * consensus_score) / count
    result = {"bpm": bpm, "offsetMs": offset, "periodMs": period, "gridCount": len(rows),
              "spanBeats": (end - start) / period, "scorePerBeat": score,
              "fullWithin6": sum("full" in row["hits"] and abs(row["hits"]["full"]["residualMs"]) <= 6 for row in rows),
              "fullWithin3": sum("full" in row["hits"] and abs(row["hits"]["full"]["residualMs"]) <= 3 for row in rows),
              "atLeast2BandsWithin6": sum(row["consensusBandsWithin6"] >= 2 for row in rows),
              "atLeast3BandsWithin6": sum(row["consensusBandsWithin6"] >= 3 for row in rows),
              "meanConsensusBands": consensus_score / count}
    if include_rows:
        result["beats"] = rows
    return result


old = evaluate(178, opening["globalOffsetMs"], include_rows=True)
# 粗搜持续BPM与相位。相位仅在首个区间内枚举，不读取人工offset。
coarse = []
for bpm in np.arange(150, 200.0001, 0.1):
    period = 60000 / bpm
    for phase in np.arange(start, start + period, 0.75):
        row = evaluate(float(bpm), float(phase))
        if row["spanBeats"] >= 16:
            coarse.append(row)
coarse.sort(key=lambda row: row["scorePerBeat"], reverse=True)
seeds = []
for row in coarse:
    phase_folded = (row["offsetMs"] - start) % row["periodMs"]
    if all(abs(row["bpm"] - other["bpm"]) > 0.3 or abs(phase_folded - (other["offsetMs"] - start) % other["periodMs"]) > 8
           for other in seeds):
        seeds.append(row)
    if len(seeds) >= 12:
        break
fine = []
for seed in seeds:
    best = None
    for bpm in np.arange(seed["bpm"] - 0.15, seed["bpm"] + 0.1501, 0.005):
        for phase in np.arange(seed["offsetMs"] - 1.5, seed["offsetMs"] + 1.5001, 0.05):
            row = evaluate(float(bpm), float(phase))
            if best is None or row["scorePerBeat"] > best["scorePerBeat"]:
                best = row
    fine.append(best)
fine.sort(key=lambda row: row["scorePerBeat"], reverse=True)


def fold_support(model: dict) -> dict:
    detailed = evaluate(model["bpm"], model["offsetMs"], include_rows=True)
    rows = detailed["beats"]
    folds = {}
    for name, selected in (("firstHalf", [row for row in rows if row["gridMs"] < (start + end) / 2]),
                           ("secondHalf", [row for row in rows if row["gridMs"] >= (start + end) / 2]),
                           ("odd", [row for row in rows if row["beat"] % 2]),
                           ("even", [row for row in rows if row["beat"] % 2 == 0])):
        folds[name] = {"beats": len(selected),
                       "atLeast2BandsWithin6": sum(row["consensusBandsWithin6"] >= 2 for row in selected),
                       "coverage": sum(row["consensusBandsWithin6"] >= 2 for row in selected) / max(1, len(selected)),
                       "meanConsensusBands": sum(row["consensusBandsWithin6"] for row in selected) / max(1, len(selected))}
    return folds


models = {"old178": old}
for index, row in enumerate(fine[:5]):
    models[f"candidate{index + 1}"] = evaluate(row["bpm"], row["offsetMs"], include_rows=True)
# 显式保留整数候选，避免只报告连续拟合。
for bpm in (162, 185):
    phase_candidates = [row for row in coarse if abs(row["bpm"] - bpm) < 0.051]
    if phase_candidates:
        best = max(phase_candidates, key=lambda row: row["scorePerBeat"])
        models[f"integer{bpm}"] = evaluate(bpm, best["offsetMs"], include_rows=True)
for model in models.values():
    model["folds"] = fold_support(model)

summary = {"rangeMs": [start, end], "bandThresholds": band_thresholds,
           "old178": {key: value for key, value in old.items() if key not in ("beats", "folds")},
           "topCandidates": [{"bpm": row["bpm"], "offsetMs": row["offsetMs"], "scorePerBeat": row["scorePerBeat"],
                              "spanBeats": row["spanBeats"], "atLeast2BandsWithin6": row["atLeast2BandsWithin6"],
                              "gridCount": row["gridCount"]} for row in fine[:5]],
           "note": "候选仍需持续性和折间一致性审查；scorePerBeat不是直接插线依据。"}
(ROOT / "later-grid-search.json").write_text(json.dumps({"version": "v670-later-grid-search-v1",
    "summary": summary, "coarseTop": coarse[:20], "models": models}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False, indent=2))
for name, model in models.items():
    print("MODEL", name, model["bpm"], model["offsetMs"], "score", model["scorePerBeat"],
          "consensus", model["atLeast2BandsWithin6"], "/", model["gridCount"], "folds", model["folds"])
print("V670_LATER_GRID_SEARCH_WRITTEN")
