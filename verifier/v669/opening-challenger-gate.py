# v669: 局部候选只有在主拍网格连续失效且自身足够持久时才可切段；回归拒绝v667短乐句假变化。
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
global_data = json.loads((ROOT / "opening-global-grid.json").read_text(encoding="utf-8"))
beats = global_data["beats"]
period = 60000 / global_data["summary"]["selectedBpm"]
minimum_candidate_beats = 16
minimum_failure_run = 8


def longest_failure_run(rows: list[dict]) -> int:
    longest = current = 0
    for row in rows:
        current = current + 1 if row["oldGridFailure"] else 0
        longest = max(longest, current)
    return longest


def challenge(name: str, start: float, end: float, bpm: float) -> dict:
    rows = [row for row in beats if start <= row["gridMs"] < end]
    failures = longest_failure_run(rows)
    duration_beats = (end - start) / (60000 / bpm)
    reasons = []
    if failures < minimum_failure_run:
        reasons.append(f"旧178网格没有连续{minimum_failure_run}拍失效，最长仅{failures}拍")
    if duration_beats < minimum_candidate_beats:
        reasons.append(f"候选仅持续{duration_beats:.2f}拍，少于{minimum_candidate_beats}拍")
    accepted = failures >= minimum_failure_run and duration_beats >= minimum_candidate_beats
    return {"name": name, "startMs": start, "endMs": end, "candidateBpm": bpm,
            "candidateDurationBeats": duration_beats, "oldGridBeats": len(rows),
            "oldGridFailureBeats": sum(row["oldGridFailure"] for row in rows),
            "longestOldGridFailureRun": failures,
            "oldGridConsensusCoverage": sum(row["consensusBandsWithin6"] >= 2 for row in rows) / len(rows) if rows else None,
            "accepted": accepted, "reasons": reasons}


old = [6959.0, 8537.0, 12884.0, 17268.0, 19030.0, 21123.0]
old_bpm = [178.0, 179.39682876314612, 178.0, 170.41639997410022, 178.0, 184.0]
challenges = []
for index, (start, bpm) in enumerate(zip(old, old_bpm)):
    end = old[index + 1] if index + 1 < len(old) else 21649.0
    challenges.append(challenge(f"v667_{int(start)}", start, end, bpm))
longest = longest_failure_run(beats)
summary = {"globalBeats": len(beats), "longestOldGridFailureRun": longest,
           "minimumFailureRun": minimum_failure_run, "minimumCandidateBeats": minimum_candidate_beats,
           "challengersAccepted": sum(row["accepted"] for row in challenges),
           "outputTimingLines": 1 if longest < minimum_failure_run else None,
           "note": "16拍与连续8拍失效是开头保守门限，不是后续真实变速段的永久规则。"}
(ROOT / "opening-challenger-gate.json").write_text(json.dumps({"version": "v669-opening-challenger-gate-v1",
    "summary": summary, "challenges": challenges}, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(summary, ensure_ascii=False, indent=2))
for row in challenges:
    print(json.dumps(row, ensure_ascii=False))
print("V669_OPENING_CHALLENGER_GATE_WRITTEN")
