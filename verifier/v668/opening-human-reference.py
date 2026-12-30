# v668: 用户人工测量作为外部参照，撤销21649前所有局部包络产生的额外红线。
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
period = 60000 / 178
reference = """# v668 HUMAN-CHECKED OPENING REFERENCE; 178 BPM continuously through 21649 ms.
# This supersedes v667 lines at 6959/8537/12884/17268/19030/21123 for this opening.
# timeMs,beatLength,meter,sampleSet,sampleIndex,volume,uninherited,effects
2098,337.078651685393,4,2,0,100,1,0
"""
(ROOT / "opening-178-reference.txt").write_text(reference, encoding="utf-8")
result = {
    "version": "v668-opening-human-reference-v1",
    "referenceSource": "用户人工测量：21649 ms前全是178 BPM，21649–27042 ms有变速",
    "validRangeMs": [2098, 21649],
    "bpm": 178,
    "beatLengthMs": period,
    "removedV667LinesMs": [6959, 8537, 12884, 17268, 19030, 21123],
    "v667Status": "superseded_opening_conclusions",
    "failureMode": "把更响的切分/旋律音的局部周期误认为主拍相位或BPM变化；包络优势不是主拍反证。",
    "variableRangeMs": [21649, 27042],
    "warning": "该文件只冻结人工确认的开头参照，不是21649后的完整timing答案。",
}
(ROOT / "opening-reference.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(result, ensure_ascii=False, indent=2))
print("V668_OPENING_HUMAN_REFERENCE_WRITTEN")
