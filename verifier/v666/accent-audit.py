# v666: 审计各段强 onset 的整拍/半拍覆盖；低覆盖只标记复核，不自动改 BPM。
from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
peaks = json.loads((ROOT.parent / "v663" / "onset-peaks.json").read_text(encoding="utf-8"))["peaks"]
lines = []
for line in (ROOT / "independent-timing-opening-fix.txt").read_text(encoding="utf-8").splitlines():
    if not line or line.startswith("#"):
        continue
    fields = line.split(",")
    lines.append({"offsetMs": int(fields[0]), "periodMs": float(fields[1]), "bpm": 60000 / float(fields[1])})
rows = []
for index, line in enumerate(lines):
    end = lines[index + 1]["offsetMs"] if index + 1 < len(lines) else 497006.7800453515
    strong = [row for row in peaks if line["offsetMs"] <= row["timeMs"] < end and row["strength"] >= 0.18]
    exact, half = [], []
    for peak in strong:
        beat = (peak["timeMs"] - line["offsetMs"]) / line["periodMs"]
        exact_residual = abs(beat - round(beat)) * line["periodMs"]
        half_residual = abs(beat * 2 - round(beat * 2)) * line["periodMs"] / 2
        if exact_residual <= 3:
            exact.append(peak)
        if half_residual <= 3:
            half.append(peak)
    weight = sum(row["strength"] for row in strong)
    exact_weight = sum(row["strength"] for row in exact)
    half_weight = sum(row["strength"] for row in half)
    exact_coverage = exact_weight / weight if weight else None
    half_coverage = half_weight / weight if weight else None
    review = len(strong) >= 4 and (exact_coverage or 0) < 0.4 and (half_coverage or 0) < 0.6
    rows.append({"index": index, "offsetMs": line["offsetMs"], "bpm": line["bpm"], "strongCount": len(strong),
                 "exactCount": len(exact), "halfCount": len(half), "exactWeightedCoverage": exact_coverage,
                 "halfWeightedCoverage": half_coverage, "reviewRequired": review})
summary = {"segments": len(rows), "reviewRequired": sum(row["reviewRequired"] for row in rows),
           "reviewIndices": [row["index"] for row in rows if row["reviewRequired"]],
           "firstExactCoverage": rows[0]["exactWeightedCoverage"], "firstHalfCoverage": rows[0]["halfWeightedCoverage"],
           "note": "强音可合法位于切分/offbeat；低覆盖只用于发现疑似拍级错误，不能自动判错或改速。"}
(ROOT / "accent-audit.json").write_text(json.dumps({
    "version": "v666-accent-coverage-audit-v1", "summary": summary, "segments": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
with (ROOT / "accent-audit.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("V666_ACCENT_AUDIT_WRITTEN")
