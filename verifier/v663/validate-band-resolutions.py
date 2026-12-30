# v663: 对 full 带冲突段使用预先选定的分带重新读取最终输出并复验，不修改修正量。
from __future__ import annotations

import bisect
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent
bands = {band["name"]: band for band in json.loads((ROOT / "band-onsets.json").read_text(encoding="utf-8"))["bands"]}
source_text = (ROOT / "source" / "suite-magic.osu").read_text(encoding="utf-8")
measured_text = (ROOT / "suite-magic-measured.osu").read_text(encoding="utf-8")


def redlines(text: str) -> list[dict]:
    rows = [line.split(",") for line in text.split("[TimingPoints]", 1)[1].split("[", 1)[0].splitlines() if line.strip()]
    rows = [row for row in rows if len(row) >= 7 and row[6] == "1" and float(row[1]) > 0]
    lines = [{"timeMs": int(float(row[0])), "periodMs": float(row[1])} for row in rows]
    return [{**line, "endMs": lines[index + 1]["timeMs"] if index + 1 < len(lines) else 497006.7800453515} for index, line in enumerate(lines)]


source_red, measured_red = redlines(source_text), redlines(measured_text)
objects = []
for row in source_text.split("[HitObjects]", 1)[1].splitlines():
    fields = row.split(",")
    if len(fields) >= 4 and fields[2].isdigit() and not int(fields[3]) & 8:
        objects.append(int(fields[2]))
selected = {9: ["low", "high"], 17: ["mid"], 19: ["mid"], 56: ["mid"], 147: ["mid"]}
results = []
for index, band_names in selected.items():
    old = source_red[index]
    line = measured_red[index]
    delta = line["timeMs"] - old["timeMs"]
    for band_name in band_names:
        peak_times = [peak["timeMs"] for peak in bands[band_name]["peaks"]]
        def nearest(time_ms: float, radius: float) -> float | None:
            pos = bisect.bisect_left(peak_times, time_ms - radius)
            choices = []
            while pos < len(peak_times) and peak_times[pos] <= time_ms + radius:
                choices.append(peak_times[pos])
                pos += 1
            return min(choices, key=lambda value: (abs(value - time_ms), value)) if choices else None
        grid = []
        beat = 0
        while line["timeMs"] + beat * line["periodMs"] < line["endMs"]:
            time_ms = line["timeMs"] + beat * line["periodMs"]
            peak = nearest(time_ms, min(10, line["periodMs"] / 6))
            if peak is not None:
                grid.append(peak - time_ms)
            beat += 1
        obj = []
        for time_ms in objects:
            if old["timeMs"] <= time_ms < old["endMs"]:
                peak = nearest(time_ms, 10)
                if peak is not None:
                    obj.append(peak - time_ms - delta)
        result = {
            "index": index, "band": band_name, "correctionMs": delta,
            "gridCount": len(grid), "gridMedianMs": statistics.median(grid) if grid else None,
            "objectCount": len(obj), "objectMedianMs": statistics.median(obj) if obj else None,
        }
        assert result["gridMedianMs"] is not None and abs(result["gridMedianMs"]) <= 3, result
        if result["objectMedianMs"] is not None:
            assert abs(result["objectMedianMs"]) <= 3, result
        results.append(result)
(ROOT / "band-resolution-validation.json").write_text(json.dumps({"version": "v663-band-resolution-validation-v1", "passed": True, "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(results, ensure_ascii=False, indent=2))
print("V663_BAND_RESOLUTION_VALIDATION_PASSED")
