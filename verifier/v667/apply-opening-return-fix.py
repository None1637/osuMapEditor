# v667: 保留有反证支持的第2/3根，将返回178 BPM的第4根从13559移至共同强音12884。
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
source = ROOT.parent / "v666" / "independent-timing-opening-fix.txt"
output = ROOT / "independent-timing-opening-continuity.txt"
lines = source.read_text(encoding="utf-8").splitlines()
result = []
data_index = 0
changed = False
for line in lines:
    if line.startswith("# v666"):
        line = "# v667 AUDIO-ONLY RESEARCH DRAFT; line 2 phase reset and line 3 tempo retained; line 4 return moved 13559->12884; other segments remain under review."
    if line and not line.startswith("#"):
        data_index += 1
        if data_index == 4:
            fields = line.split(",")
            assert fields[0] == "13559"
            assert abs(60000 / float(fields[1]) - 178) < 1e-9
            fields[0] = "12884"
            line = ",".join(fields)
            changed = True
    result.append(line)
assert changed and data_index == 105
output.write_text("\n".join(result) + "\n", encoding="utf-8")
scan = json.loads((ROOT / "return-boundary-scan.json").read_text(encoding="utf-8"))["summary"]
decision = {
    "version": "v667-opening-return-fix-v1",
    "source": str(source),
    "output": str(output),
    "line2": {"decision": "keep", "reason": "178 BPM相同但相位不连续；完整包络与高频半拍强音均优于首线连续网格。"},
    "line3": {"decision": "keep_provisional", "reason": "12884之前179.3968网格包络0.062748，高于连续178的0.042480。"},
    "line4": {"decision": "move", "fromMs": 13559, "toMs": 12884,
              "reason": "两条网格在共同强音处相交；返回边界扫描近最优，且优于13559。",
              "scanImprovement": scan["improvementOverCurrent"],
              "scanBestMs": scan["best"]["boundaryMs"],
              "scanNearOptimalDifference": scan["best"]["envelopeScore"] - scan["intersection12884"]["envelopeScore"]},
    "remainingWarning": "105段中的其余部分尚未按最小红线反证规则重审；全曲3 ms目标未宣称达成。",
}
(ROOT / "opening-decision.json").write_text(json.dumps(decision, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(decision, ensure_ascii=False, indent=2))
print("V667_OPENING_RETURN_FIX_WRITTEN")
