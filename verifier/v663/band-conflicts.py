# v663: 对剩余冲突段比较 full/low/mid/high 的绝对 onset 中位数，寻找同乐器一致证据。
from __future__ import annotations

import bisect
import json
import math
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent
bands = json.loads((ROOT / "band-onsets.json").read_text(encoding="utf-8"))["bands"]
full_reference = json.loads((ROOT / "onset-peaks.json").read_text(encoding="utf-8"))["peaks"]
assert bands[0]["peaks"] == full_reference, "full 带必须与独立导出的绝对 onset 完全一致"
absolute = json.loads((ROOT / "absolute-fit.json").read_text(encoding="utf-8"))["segments"]
source = (ROOT / "source" / "suite-magic.osu").read_text(encoding="utf-8")
objects = []
for row in source.split("[HitObjects]", 1)[1].splitlines():
    fields = row.split(",")
    if len(fields) >= 4 and fields[2].isdigit() and not int(fields[3]) & 8:
        objects.append(int(fields[2]))
indices = [9, 17, 19, 56, 147]
output = []
for band in bands:
    times = [peak["timeMs"] for peak in band["peaks"]]
    def nearest(time_ms: float, radius: float) -> float | None:
        pos = bisect.bisect_left(times, time_ms - radius)
        choices = []
        while pos < len(times) and times[pos] <= time_ms + radius:
            choices.append(times[pos])
            pos += 1
        return min(choices, key=lambda value: (abs(value - time_ms), value)) if choices else None
    for index in indices:
        line = absolute[index]
        period = 60000 / line["bpm"]
        radius = min(10, period / 6)
        grid = []
        beat = 0
        while line["timeMs"] + beat * period < line["endMs"]:
            time_ms = line["timeMs"] + beat * period
            peak = nearest(time_ms, radius)
            if peak is not None:
                grid.append(peak - time_ms)
            beat += 1
        obj = []
        for time_ms in objects:
            if line["timeMs"] <= time_ms < line["endMs"]:
                peak = nearest(time_ms, 10)
                if peak is not None:
                    obj.append(peak - time_ms)
        output.append({"band": band["name"], "index": index, "gridCount": len(grid),
                       "gridMedianMs": statistics.median(grid) if grid else None,
                       "objectCount": len(obj), "objectMedianMs": statistics.median(obj) if obj else None})
for index in indices:
    print("SEGMENT", index)
    for row in [row for row in output if row["index"] == index]:
        print(row["band"], "grid", row["gridCount"], None if row["gridMedianMs"] is None else round(row["gridMedianMs"], 3),
              "object", row["objectCount"], None if row["objectMedianMs"] is None else round(row["objectMedianMs"], 3))
(ROOT / "band-conflicts.json").write_text(json.dumps({"version": "v663-band-conflict-review-v1", "rows": output}, ensure_ascii=False, indent=2), encoding="utf-8")
print("V663_BAND_CONFLICTS_WRITTEN")
