# v664: 独立音频草案冻结后的事后对照；本脚本结果不回写独立草案。
from __future__ import annotations

import bisect
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
source = (ROOT.parent / "v663" / "source" / "suite-magic.osu").read_text(encoding="utf-8")
draft = json.loads((ROOT / "independent-draft.json").read_text(encoding="utf-8"))["segments"]
original = []
for line in source.split("[TimingPoints]", 1)[1].split("[", 1)[0].splitlines():
    fields = line.split(",")
    if len(fields) >= 7 and fields[6] == "1" and float(fields[1]) > 0:
        original.append({"timeMs": int(float(fields[0])), "bpm": 60000 / float(fields[1])})
draft_times = [row["offsetMs"] for row in draft]
rows = []
for index, old in enumerate(original):
    position = bisect.bisect_left(draft_times, old["timeMs"])
    choices = [draft[i] for i in [position - 1, position] if 0 <= i < len(draft)]
    nearest = min(choices, key=lambda row: abs(row["offsetMs"] - old["timeMs"]))
    delta = nearest["offsetMs"] - old["timeMs"]
    bpm_ratio = old["bpm"] / nearest["bpm"]
    rows.append({"originalIndex": index, "originalTimeMs": old["timeMs"], "originalBpm": old["bpm"],
                 "nearestIndependentIndex": nearest["index"], "independentTimeMs": nearest["offsetMs"],
                 "independentBpm": nearest["bpm"], "timeDeltaMs": delta, "bpmRatio": bpm_ratio,
                 "within250Ms": abs(delta) <= 250, "bpmWithin1Pct": abs(bpm_ratio - 1) <= 0.01})
with (ROOT / "original-comparison.csv").open("w", encoding="utf-8-sig", newline="") as handle:
    writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
summary = {
    "originalRedlines": len(original), "independentDraftRedlines": len(draft),
    "within250Ms": sum(row["within250Ms"] for row in rows),
    "within250MsAndBpm1Pct": sum(row["within250Ms"] and row["bpmWithin1Pct"] for row in rows),
    "screenshotRegionOriginalRedlines": sum(20000 <= row["timeMs"] <= 36000 for row in original),
    "screenshotRegionIndependentRedlines": sum(20000 <= row["offsetMs"] <= 36000 for row in draft),
    "note": "事后对照，不参与独立草案推断；draft 仍有弱段与谐波歧义，不能据此计算最终准确率。",
}
(ROOT / "original-comparison.json").write_text(json.dumps({
    "version": "v664-posthoc-original-comparison-v1", "summary": summary, "rows": rows,
}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False, indent=2))
print("SCREENSHOT REGION")
for row in rows:
    if 20000 <= row["originalTimeMs"] <= 36000:
        print(row)
print("V664_POSTHOC_ORIGINAL_COMPARISON_WRITTEN")
