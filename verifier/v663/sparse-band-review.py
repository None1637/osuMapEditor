# v663: 极短段分带复核；每个段保留 grid/object 计数，避免把缺证据当作 0ms。
from __future__ import annotations

import bisect
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent
validation = json.loads((ROOT / "validation.json").read_text(encoding="utf-8"))["segments"]
bands = json.loads((ROOT / "band-onsets.json").read_text(encoding="utf-8"))["bands"]
source_text = (ROOT / "source" / "suite-magic.osu").read_text(encoding="utf-8")
measured_text = (ROOT / "suite-magic-measured.osu").read_text(encoding="utf-8")
# v663: 任何 full 带不一致都进入分带复核，不能因有 3 个物件峰就跳过冲突。
indices = [row["index"] for row in validation if
           not ([x for x in [row["gridMedianMs"], row["adjustedObjectMedianMs"]] if x is not None] and
                all(abs(x) <= 3 for x in [row["gridMedianMs"], row["adjustedObjectMedianMs"]] if x is not None) and
                (row["gridMedianMs"] is None or row["adjustedObjectMedianMs"] is None or abs(row["gridMedianMs"] - row["adjustedObjectMedianMs"]) <= 3))
           or row["index"] == 178]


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
results = []
for band in bands:
    peak_times = [peak["timeMs"] for peak in band["peaks"]]
    def nearest(time_ms: float, radius: float) -> float | None:
        pos = bisect.bisect_left(peak_times, time_ms - radius)
        choices = []
        while pos < len(peak_times) and peak_times[pos] <= time_ms + radius:
            choices.append(peak_times[pos])
            pos += 1
        return min(choices, key=lambda value: (abs(value - time_ms), value)) if choices else None
    for index in indices:
        old = source_red[index]
        line = measured_red[index]
        delta = line["timeMs"] - old["timeMs"]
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
        gm = statistics.median(grid) if grid else None
        om = statistics.median(obj) if obj else None
        values = [value for value in [gm, om] if value is not None]
        results.append({"index": index, "band": band["name"], "correctionMs": delta,
                        "gridCount": len(grid), "gridMedianMs": gm, "objectCount": len(obj), "objectMedianMs": om,
                        "within3Consistent": bool(values) and all(abs(value) <= 3 for value in values) and (len(values) < 2 or abs(gm - om) <= 3)})
for index in indices:
    print("SEGMENT", index)
    for row in [row for row in results if row["index"] == index]:
        print(row["band"], "PASS" if row["within3Consistent"] else "----",
              "G", row["gridCount"], None if row["gridMedianMs"] is None else round(row["gridMedianMs"], 2),
              "O", row["objectCount"], None if row["objectMedianMs"] is None else round(row["objectMedianMs"], 2))
(ROOT / "sparse-band-review.json").write_text(json.dumps({"version": "v663-sparse-band-review-v1", "rows": results}, ensure_ascii=False, indent=2), encoding="utf-8")
print("V663_SPARSE_BAND_REVIEW_WRITTEN")
