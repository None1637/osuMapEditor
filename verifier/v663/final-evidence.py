# v663: 合并 full、指定分带和极短段复核结果；缺峰不算 0ms，也不把冲突段算作通过。
from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
validation_document = json.loads((ROOT / "validation.json").read_text(encoding="utf-8"))
validation = validation_document["segments"]
band_document = json.loads((ROOT / "band-resolution-validation.json").read_text(encoding="utf-8"))
sparse_document = json.loads((ROOT / "sparse-band-review.json").read_text(encoding="utf-8"))
assert band_document["passed"] is True


def consistent(row: dict, grid_key: str = "gridMedianMs", object_key: str = "adjustedObjectMedianMs") -> bool:
    values = [value for value in [row[grid_key], row[object_key]] if value is not None]
    return bool(values) and all(abs(value) <= 3 for value in values) and (
        len(values) < 2 or abs(values[0] - values[1]) <= 3
    )


resolved_bands: dict[int, list[dict]] = {}
for row in band_document["results"]:
    assert abs(row["gridMedianMs"]) <= 3
    assert row["objectMedianMs"] is None or abs(row["objectMedianMs"]) <= 3
    resolved_bands.setdefault(row["index"], []).append(row)

sparse_bands: dict[int, list[dict]] = {}
for row in sparse_document["rows"]:
    if row["band"] != "full" and row["within3Consistent"]:
        sparse_bands.setdefault(row["index"], []).append(row)

# v663: #123 只有 1 个物件峰且跨带不稳定；full/low/mid 的 3 个网格峰一致，采用网格证据而不强合物件。
grid_only_band_resolved = {123: ["low", "mid"]}
for index, band_names in grid_only_band_resolved.items():
    selected = [row for row in sparse_document["rows"] if row["index"] == index and row["band"] in band_names]
    assert len(selected) == len(band_names)
    assert all(row["gridCount"] >= 3 and abs(row["gridMedianMs"]) <= 3 for row in selected)
    assert max(row["gridMedianMs"] for row in selected) - min(row["gridMedianMs"] for row in selected) <= 3
    assert validation[index]["objectCount"] == 1

rows = []
for segment in validation:
    index = segment["index"]
    if consistent(segment):
        status = "within3_full"
        evidence = {"bands": ["full"], "gridCount": segment["gridCount"], "objectCount": segment["objectCount"]}
    elif index in resolved_bands:
        status = "within3_band_resolved"
        evidence = {"bands": [row["band"] for row in resolved_bands[index]], "measurements": resolved_bands[index]}
    elif index in sparse_bands:
        status = "within3_sparse_band"
        evidence = {"bands": [row["band"] for row in sparse_bands[index]], "measurements": sparse_bands[index]}
    elif index in grid_only_band_resolved:
        status = "within3_grid_only_band_resolved"
        selected = [row for row in sparse_document["rows"] if row["index"] == index and row["band"] in grid_only_band_resolved[index]]
        evidence = {"bands": grid_only_band_resolved[index], "measurements": selected,
                    "reason": "full/low/mid 网格峰一致；唯一物件峰跨带不稳定，不作为反证。"}
    else:
        status = "unresolved_listening_required"
        evidence = {
            "bands": [],
            "reason": "full/high 与 mid 的残差方向冲突；物件峰和网格峰也不一致。波形主峰靠近原红线，故保留原 offset，需听音确认。",
        }
    rows.append({
        "index": index,
        "sourceTimeMs": segment["sourceTimeMs"],
        "timeMs": segment["timeMs"],
        "correctionMs": segment["correctionMs"],
        "bpm": segment["bpm"],
        "gridCount": segment["gridCount"],
        "gridMedianMs": segment["gridMedianMs"],
        "objectCount": segment["objectCount"],
        "objectMedianMs": segment["adjustedObjectMedianMs"],
        "status": status,
        "evidence": evidence,
    })

covered = [row for row in rows if row["status"].startswith("within3_")]
unresolved = [row for row in rows if not row["status"].startswith("within3_")]
assert len(rows) == 184
assert len(covered) == 183, {"covered": len(covered), "unresolved": [(row["index"], row["status"]) for row in unresolved]}
assert [row["index"] for row in unresolved] == [173]
assert set(resolved_bands) == {9, 17, 19, 56, 147}
summary = {
    "redlines": len(rows),
    "changedOffsets": validation_document["summary"]["changedOffsets"],
    "bpmChanges": validation_document["summary"]["bpmChanges"],
    "within3EvidenceSegments": len(covered),
    "within3FullSegments": sum(row["status"] == "within3_full" for row in rows),
    "within3BandResolvedSegments": sum(row["status"] == "within3_band_resolved" for row in rows),
    "within3SparseBandSegments": sum(row["status"] == "within3_sparse_band" for row in rows),
    "within3GridOnlyBandResolvedSegments": sum(row["status"] == "within3_grid_only_band_resolved" for row in rows),
    "unresolvedSegments": len(unresolved),
    "unresolvedIndices": [row["index"] for row in unresolved],
    "measuredSha256": validation_document["summary"]["measuredSha256"],
    "note": "3ms 是候选红线与绝对 onset 的自动化一致性判据，不等同于人工听音真值；无峰不会被计作 0ms。",
}
(ROOT / "final-evidence.json").write_text(json.dumps({
    "version": "v663-final-evidence-coverage-v1", "summary": summary, "segments": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "final-evidence.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    fields = ["index", "sourceTimeMs", "timeMs", "correctionMs", "bpm", "gridCount", "gridMedianMs", "objectCount", "objectMedianMs", "status"]
    writer = csv.DictWriter(handle, fieldnames=fields)
    writer.writeheader()
    writer.writerows([{key: row[key] for key in fields} for row in rows])
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("V663_FINAL_EVIDENCE_COVERAGE_PASSED")
