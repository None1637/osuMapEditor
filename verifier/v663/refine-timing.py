# v663: 保守精修 offset：双路径一致才自动修；网格单独修正需充足且奇偶折一致。BPM 全部保留。
from __future__ import annotations

import csv
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent
absolute = json.loads((ROOT / "absolute-fit.json").read_text(encoding="utf-8"))["segments"]
source_lines = (ROOT / "source" / "suite-magic.osu").read_text(encoding="utf-8").splitlines()


def round_ms(value: float) -> int:
    return math.floor(value + 0.5) if value >= 0 else math.ceil(value - 0.5)


refinements = {}
for row in absolute:
    obj_n = row["nonSpinner"]["count"]
    obj = row["nonSpinner"]["medianMs"]
    obj_fold = row["objectFoldDisagreementMs"]
    grid_n = row["gridCount"]
    grid = row["gridMedianMs"]
    grid_fold = row["gridFoldDisagreementMs"]
    difference = row["objectGridDifferenceMs"]
    method = None
    correction = None
    if obj_n >= 3 and grid_n >= 3 and obj is not None and grid is not None and difference is not None and difference <= 3 and (obj_fold or math.inf) <= 3:
        # 物件是 mapper 选出的实际音，权重 2；整拍网格提供无物件位置，权重 1。
        # 网格奇偶折略不稳定时，只有两条路径高度一致且物件充足才接受。
        if (grid_fold or math.inf) <= 3 or (difference <= 1.5 and obj_n >= 6):
            correction = (2 * obj + grid) / 3
            method = "dual_object_grid"
    if method is None and grid_n >= 8 and grid is not None and (grid_fold or math.inf) <= 1.5:
        if obj_n == 0 or (obj is None or abs(obj - grid) <= 3):
            correction = grid
            method = "grid_crossfit"
    if method is None and obj_n >= 6 and obj is not None and grid_n < 3 and (obj_fold or math.inf) <= 1.5:
        correction = obj
        method = "object_crossfit"
    if method is not None and correction is not None:
        delta = round_ms(correction)
        refinements[row["index"]] = {
            "index": row["index"], "oldTimeMs": row["timeMs"], "newTimeMs": row["timeMs"] + delta,
            "correctionMs": delta, "rawCorrectionMs": correction, "method": method,
            "objectCount": obj_n, "objectMedianMs": obj, "objectFoldDisagreementMs": obj_fold,
            "gridCount": grid_n, "gridMedianMs": grid, "gridFoldDisagreementMs": grid_fold,
            "objectGridDifferenceMs": difference, "bpm": row["bpm"], "bpmChanged": False,
        }

# 波形复核后追加：两路径同向且取整后均可落入 3 ms，或无物件但连续网格峰同向。
# #121 的非 spinner 物件与整拍网格分别为 -6.32 / -6.27 ms；方向冲突段不设置覆盖。
for index, reviewed_delta in {0: 3, 1: -3, 16: 5, 77: -3, 83: 3, 91: -2, 105: 3, 121: -6, 147: 1, 178: 4}.items():
    row = absolute[index]
    obj = row["nonSpinner"]["medianMs"]
    grid = row["gridMedianMs"]
    refinements[index] = {
        "index": index, "oldTimeMs": row["timeMs"], "newTimeMs": row["timeMs"] + reviewed_delta,
        "correctionMs": reviewed_delta, "rawCorrectionMs": (2 * obj + grid) / 3 if obj is not None else grid,
        "method": "reviewed_dual_agreement" if obj is not None else "reviewed_grid_consistency",
        "objectCount": row["nonSpinner"]["count"], "objectMedianMs": obj,
        "objectFoldDisagreementMs": row["objectFoldDisagreementMs"],
        "gridCount": row["gridCount"], "gridMedianMs": grid, "gridFoldDisagreementMs": row["gridFoldDisagreementMs"],
        "objectGridDifferenceMs": row["objectGridDifferenceMs"], "bpm": row["bpm"], "bpmChanged": False,
    }

# v663: 极短段的 full/分带与波形联合复核；#173 分带方向冲突且主峰贴近原线，保留原 offset。
for index, reviewed_delta in {104: 1, 145: 4, 166: 6}.items():
    row = absolute[index]
    obj = row["nonSpinner"]["medianMs"]
    grid = row["gridMedianMs"]
    refinements[index] = {
        "index": index, "oldTimeMs": row["timeMs"], "newTimeMs": row["timeMs"] + reviewed_delta,
        "correctionMs": reviewed_delta,
        "rawCorrectionMs": (2 * obj + grid) / 3 if obj is not None and grid is not None else (obj if obj is not None else grid),
        "method": "reviewed_sparse_waveform",
        "objectCount": row["nonSpinner"]["count"], "objectMedianMs": obj,
        "objectFoldDisagreementMs": row["objectFoldDisagreementMs"],
        "gridCount": row["gridCount"], "gridMedianMs": grid, "gridFoldDisagreementMs": row["gridFoldDisagreementMs"],
        "objectGridDifferenceMs": row["objectGridDifferenceMs"], "bpm": row["bpm"], "bpmChanged": False,
    }

output_lines = []
in_timing = False
redline_index = -1
for line in source_lines:
    if line.strip() == "[TimingPoints]":
        in_timing = True
        output_lines.append(line)
        continue
    if in_timing and line.strip().startswith("["):
        in_timing = False
    if in_timing and line.strip():
        fields = line.split(",")
        if len(fields) >= 7 and fields[6] == "1" and float(fields[1]) > 0:
            redline_index += 1
            refinement = refinements.get(redline_index)
            if refinement:
                fields[0] = str(refinement["newTimeMs"])
                line = ",".join(fields)
    output_lines.append(line)

(ROOT / "suite-magic-measured.osu").write_text("\n".join(output_lines) + "\n", encoding="utf-8")
with (ROOT / "timing-points.txt").open("w", encoding="utf-8") as handle:
    handle.write("# v663 measured timing; beatLength and meter preserved from candidate map; only supported redline offsets refined.\n")
    handle.write("# timeMs,beatLength,meter,sampleSet,sampleIndex,volume,uninherited,effects\n")
    for line in output_lines:
        fields = line.split(",")
        if len(fields) >= 8:
            try:
                float(fields[0]); float(fields[1])
            except ValueError:
                continue
            handle.write(line + "\n")

records = list(refinements.values())
with (ROOT / "offset-refinements.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    fields = ["index", "oldTimeMs", "newTimeMs", "correctionMs", "rawCorrectionMs", "method", "objectCount", "objectMedianMs",
              "objectFoldDisagreementMs", "gridCount", "gridMedianMs", "gridFoldDisagreementMs", "objectGridDifferenceMs", "bpm", "bpmChanged"]
    writer = csv.DictWriter(handle, fieldnames=fields)
    writer.writeheader()
    writer.writerows(records)
summary = {
    "redlineCount": len(absolute), "evaluatedByRule": len(records),
    "changed": sum(row["correctionMs"] != 0 for row in records), "unchangedAfterRounding": sum(row["correctionMs"] == 0 for row in records),
    "dual": sum(row["method"] == "dual_object_grid" for row in records),
    "gridOnly": sum(row["method"] == "grid_crossfit" for row in records),
    "objectOnly": sum(row["method"] == "object_crossfit" for row in records),
    "bpmChanges": 0,
    "largestCorrectionMs": max((abs(row["correctionMs"]) for row in records), default=0),
}
(ROOT / "refinement-summary.json").write_text(json.dumps({"version": "v663-conservative-offset-refinement-v1", "summary": summary, "refinements": records}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False))
for row in records:
    if row["correctionMs"]:
        print(row["index"], row["oldTimeMs"], row["correctionMs"], row["method"], "obj", row["objectMedianMs"], "grid", row["gridMedianMs"])
print("V663_MEASURED_TIMING_WRITTEN")
