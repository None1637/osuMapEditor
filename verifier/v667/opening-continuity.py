# v667: 用纯音频检验开头第 2/3/4 根红线；局部拟合优势不能单独作为新增红线证据。
from __future__ import annotations

import csv
import json
import math
import statistics
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT.parent / "v663"
DRAFT = ROOT.parent / "v666" / "independent-timing-opening-fix.txt"


def read_points(path: Path) -> list[dict]:
    points = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        fields = line.split(",")
        points.append({"offsetMs": float(fields[0]), "periodMs": float(fields[1])})
    return points


points = read_points(DRAFT)[:5]
# v666 的连续拟合相位只用于避免整数毫秒取整误差；不读取原谱。
first_continuous_offset = 2097.907702123173
single = [{"offsetMs": first_continuous_offset, "periodMs": 60000 / 178}]
current = points[:4]
models = {
    "current": current,
    "single178": single,
    "drop2": [current[0], current[2], current[3]],
    "drop3": [current[0], current[1], current[3]],
    "drop4": current[:3],
    "drop234": single,
}
regions = [
    {"key": "before2", "label": "首线至第2根", "startMs": 2098.0, "endMs": 6959.0},
    {"key": "line2", "label": "第2至第3根", "startMs": 6959.0, "endMs": 8537.0},
    {"key": "line3", "label": "第3至第4根", "startMs": 8537.0, "endMs": 13559.0},
    {"key": "line4", "label": "第4至第5根", "startMs": 13559.0, "endMs": 17268.0},
    {"key": "opening", "label": "前四根合计", "startMs": 2098.0, "endMs": 17268.0},
]
bands = {row["name"]: row["peaks"] for row in json.loads((AUDIO / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}


def active_point(model: list[dict], time_ms: float) -> dict:
    selected = model[0]
    for point in model:
        if point["offsetMs"] <= time_ms + 1e-6:
            selected = point
        else:
            break
    return selected


def residuals(model: list[dict], peaks: list[dict], subdivision: int) -> list[dict]:
    rows = []
    for peak in peaks:
        point = active_point(model, peak["timeMs"])
        unit = point["periodMs"] / subdivision
        beat = (peak["timeMs"] - point["offsetMs"]) / unit
        residual = peak["timeMs"] - (point["offsetMs"] + round(beat) * unit)
        rows.append({**peak, "residualMs": residual, "strength": peak["strength"]})
    return rows


def summarize(rows: list[dict]) -> dict:
    if not rows:
        return {"count": 0}
    absolute = np.array([abs(row["residualMs"]) for row in rows])
    strength = np.array([row["strength"] for row in rows])
    total = float(strength.sum())
    result = {
        "count": len(rows),
        "medianAbsMs": float(np.median(absolute)),
        "p90AbsMs": float(np.percentile(absolute, 90)),
        "within3Weighted": float(strength[absolute <= 3].sum() / total),
    }
    for sigma in (3.0, 6.0, 12.0):
        # 固定网格的加权浓度；不像“每个网格找最近峰”那样只奖励模型，不惩罚偏离强音。
        result[f"concentrationSigma{int(sigma)}"] = float(np.sum(strength * np.exp(-0.5 * (absolute / sigma) ** 2)) / total)
    return result


def grid_evidence(model: list[dict], peaks: list[dict], start_ms: float, end_ms: float, subdivision: int) -> dict:
    grid = []
    for index, point in enumerate(model):
        segment_end = min(end_ms, model[index + 1]["offsetMs"] if index + 1 < len(model) else end_ms)
        segment_start = max(start_ms, point["offsetMs"])
        if segment_end <= segment_start:
            continue
        unit = point["periodMs"] / subdivision
        first_index = math.ceil((segment_start - point["offsetMs"]) / unit - 1e-9)
        last_index = math.ceil((segment_end - point["offsetMs"]) / unit - 1e-9)
        for beat_index in range(first_index, last_index):
            value = point["offsetMs"] + beat_index * unit
            if start_ms <= value < end_ms:
                grid.append(value)
    grid = sorted(set(round(value, 6) for value in grid))
    times = np.array([row["timeMs"] for row in peaks])
    rows = []
    for value in grid:
        if not len(times):
            break
        nearest = int(np.argmin(np.abs(times - value)))
        peak = peaks[nearest]
        residual = peak["timeMs"] - value
        if abs(residual) <= 40:
            rows.append({"gridMs": value, "peakMs": peak["timeMs"], "strength": peak["strength"], "residualMs": residual})
    denominator = max(1, len(grid))
    return {"gridCount": len(grid), "hit3Count": sum(abs(row["residualMs"]) <= 3 for row in rows),
            "hit12Count": sum(abs(row["residualMs"]) <= 12 for row in rows),
            "hit3PerGrid": sum(abs(row["residualMs"]) <= 3 for row in rows) / denominator,
            "hit12PerGrid": sum(abs(row["residualMs"]) <= 12 for row in rows) / denominator,
            "strengthConcentration6PerGrid": sum(row["strength"] * math.exp(-0.5 * (row["residualMs"] / 6) ** 2)
                                                  for row in rows) / denominator,
            "matches": rows}


grid_results = []
for region in regions[1:4]:
    peaks = [row for row in bands["high"] if region["startMs"] <= row["timeMs"] < region["endMs"] and row["strength"] >= 0.12]
    for subdivision in (1, 2):
        for model_name, model in models.items():
            evidence = grid_evidence(model, peaks, region["startMs"], region["endMs"], subdivision)
            grid_results.append({"region": region["key"], "band": "high", "subdivision": subdivision,
                                 "model": model_name, **evidence})

results = []
for region in regions:
    for band_name, all_peaks in bands.items():
        threshold = 0.12 if band_name == "high" else 0.18
        peaks = [row for row in all_peaks if region["startMs"] <= row["timeMs"] < region["endMs"] and row["strength"] >= threshold]
        for subdivision in (1, 2):
            for model_name, model in models.items():
                summary = summarize(residuals(model, peaks, subdivision))
                results.append({"region": region["key"], "band": band_name, "subdivision": subdivision,
                                "model": model_name, **summary})

# 独立列出高频强音相对两种网格的残差，便于人工核对，而不是只看汇总分数。
manual = {}
for key, start, end in (("line2", 6959.0, 8537.0), ("line3", 8537.0, 13559.0), ("line4", 13559.0, 17268.0)):
    peaks = [row for row in bands["high"] if start <= row["timeMs"] < end and row["strength"] >= 0.12]
    manual[key] = []
    for peak in peaks:
        row = {"timeMs": peak["timeMs"], "strength": peak["strength"]}
        for model_name in ("current", "single178"):
            point = active_point(models[model_name], peak["timeMs"])
            # 第2段允许切分，其余段重点检查整数拍。
            subdivision = 2 if key == "line2" else 1
            unit = point["periodMs"] / subdivision
            index = round((peak["timeMs"] - point["offsetMs"]) / unit)
            predicted = point["offsetMs"] + index * unit
            row[model_name] = {"gridIndex": index, "predictedMs": predicted,
                               "residualMs": peak["timeMs"] - predicted}
        manual[key].append(row)

# 相位差：同 BPM 不等于可以删除，必须检查新旧网格是否在边界连续。
boundaries = []
for index in (1, 2, 3):
    previous = current[index - 1]
    new = current[index]
    phase = (new["offsetMs"] - previous["offsetMs"]) % previous["periodMs"]
    phase = min(phase, previous["periodMs"] - phase)
    boundaries.append({"line": index + 1, "offsetMs": new["offsetMs"],
                       "previousBpm": 60000 / previous["periodMs"], "newBpm": 60000 / new["periodMs"],
                       "phaseDiscontinuityMs": phase})

payload = {"version": "v667-opening-continuity-v1", "source": "audio-only cached PCM/onsets; no original beatmap timing",
           "thresholds": {"high": 0.12, "otherBands": 0.18},
           "models": {name: [{**point, "bpm": 60000 / point["periodMs"]} for point in model] for name, model in models.items()},
           "boundaries": boundaries, "metrics": results, "gridMetrics": grid_results, "highOnsetResiduals": manual}
(ROOT / "opening-continuity.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "opening-continuity.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    fieldnames = ["region", "band", "subdivision", "model", "count", "medianAbsMs", "p90AbsMs", "within3Weighted",
                  "concentrationSigma3", "concentrationSigma6", "concentrationSigma12"]
    writer = csv.DictWriter(handle, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(results)

for region in regions[1:4]:
    print("\nREGION", region["key"])
    for subdivision in (1, 2):
        print(" subdivision", subdivision)
        for model_name in ("current", "single178", f'drop{regions.index(region)+1}'):
            row = next((row for row in results if row["region"] == region["key"] and row["band"] == "high"
                        and row["subdivision"] == subdivision and row["model"] == model_name), None)
            grid_row = next((row for row in grid_results if row["region"] == region["key"]
                             and row["subdivision"] == subdivision and row["model"] == model_name), None)
            if row:
                compact_grid = {key: value for key, value in grid_row.items() if key != "matches"} if grid_row else None
                print(model_name, json.dumps(row, ensure_ascii=False), "GRID", json.dumps(compact_grid, ensure_ascii=False))
print("\nBOUNDARIES", json.dumps(boundaries, ensure_ascii=False, indent=2))
print("V667_OPENING_CONTINUITY_WRITTEN")
