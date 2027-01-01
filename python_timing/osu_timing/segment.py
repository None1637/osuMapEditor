from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Iterable

import numpy as np

from .beats import BeatObservations


@dataclass
class RedLine:
    offset_ms: int
    bpm: int
    source: str = "auto"
    rms_ms: float | None = None
    p90_ms: float | None = None
    beats: int | None = None
    confidence: float | None = None
    warning: str | None = None

    @property
    def beat_length_ms(self) -> float:
        return 60000.0 / self.bpm

    def to_dict(self) -> dict:
        d = asdict(self)
        d["beat_length_ms"] = self.beat_length_ms
        return d


def _weighted_median(values: np.ndarray, weights: np.ndarray) -> float:
    order = np.argsort(values)
    v, w = values[order], weights[order]
    c = np.cumsum(w)
    return float(v[np.searchsorted(c, c[-1] * 0.5)])


def _weighted_quantile(values: np.ndarray, weights: np.ndarray, q: float) -> float:
    order = np.argsort(values)
    v, w = values[order], weights[order]
    c = np.cumsum(w)
    return float(v[min(len(v) - 1, np.searchsorted(c, c[-1] * q))])


def grid_residuals(times: np.ndarray, weights: np.ndarray, offset_ms: float, bpm: int,
                   end_ms: float | None = None) -> np.ndarray:
    """Signed residual (ms) of unit beats from the nearest predicted grid beat."""
    t_ms = np.asarray(times, dtype=float) * 1000.0
    sel = t_ms >= offset_ms
    if end_ms is not None:
        sel &= t_ms < end_ms
    P = 60000.0 / bpm
    x = t_ms[sel] - offset_ms
    return x - np.round(x / P) * P


def grid_metrics(times: np.ndarray, weights: np.ndarray, offset_ms: float, bpm: int,
                 end_ms: float | None = None) -> dict:
    """Robust fit metrics for one constant-BPM segment.

    The redline's offset is re-centred by the weighted median phase error. This
    is the part that repairs a seed line which is a few tens of milliseconds
    early or late.
    """
    t = np.asarray(times, dtype=float) * 1000.0
    w = np.asarray(weights, dtype=float)
    sel = t >= offset_ms
    if end_ms is not None:
        sel &= t < end_ms
    t, w = t[sel], w[sel]
    if len(t) == 0:
        return {"offset_ms": float(offset_ms), "rms_ms": None, "p90_ms": None, "median_ms": 0.0,
                "beats": 0, "confidence": 0.0}
    P = 60000.0 / bpm
    # A few iterations avoid changing which integer beat an edge observation
    # belongs to after moving the grid.
    off = float(offset_ms)
    for _ in range(3):
        x = t - off
        idx = np.round(x / P)
        r = t - (off + idx * P)
        delta = _weighted_median(r, w)
        off += delta
        if abs(delta) < 0.01:
            break
    r = t - (off + np.round((t - off) / P) * P)
    med = _weighted_median(np.abs(r), w)
    rms = float(np.sqrt(np.average(r * r, weights=w)))
    p90 = _weighted_quantile(np.abs(r), w, 0.9)
    mean_w = float(np.average(w))
    return {"offset_ms": off, "rms_ms": rms, "p90_ms": p90, "median_ms": float(med),
            "beats": int(len(t)), "confidence": mean_w,
            "p75_ms": _weighted_quantile(np.abs(r), w, 0.75),
            "max_ms": float(np.max(np.abs(r)))}


def detect_constant_tempo(obs: BeatObservations, *, min_bpm: int = 80, max_bpm: int = 260) -> RedLine | None:
    """Return one red line when a single whole-number BPM explains the whole pulse train.

    v680: The unconstrained DP can overfit local Beat This! timing jitter by
    splitting a genuinely constant song into slightly different integer BPMs.
    A real constant tempo fits every normalized pulse with a small residual
    relative to its beat period. Octave harmonics fit equally well, so prefer
    the lowest BPM among near-equal best fits (e.g. 116 over 232 if every raw
    beat is already present; 232 still wins after half-time expansion because
    116 no longer fits the interpolated pulses).
    """
    if len(obs.unit_times) < 8:
        return None
    origin_ms = float(obs.unit_times[0]) * 1000.0
    passing: list[dict] = []
    for bpm in range(int(min_bpm), int(max_bpm) + 1):
        m = grid_metrics(obs.unit_times, obs.unit_weights, origin_ms, bpm)
        if m["rms_ms"] is None or m["beats"] < 8 or m["p90_ms"] is None:
            continue
        period = 60000.0 / bpm
        if not (m["rms_ms"] <= min(45.0, 0.12 * period) and m["p90_ms"] <= min(80.0, 0.25 * period)):
            continue
        # v681: A dominant tempo must also fit every local stretch. Aggregate
        # RMS/P90 can hide a real tempo change in the last 15–25% of the song.
        # Check short consecutive blocks so a 178 BPM majority cannot swallow
        # genuine 194/210 BPM endings.
        t_ms = obs.unit_times * 1000.0
        w = obs.unit_weights
        off = m["offset_ms"]
        residual = t_ms - (off + np.round((t_ms - off) / period) * period)
        window = min(32, max(8, len(t_ms) // 4))
        worst_block = 0.0
        for start in range(0, len(t_ms), window):
            wr = residual[start:start + window]
            ww = w[start:start + window]
            if len(wr) >= 4:
                worst_block = max(worst_block, float(np.sqrt(np.average(wr * wr, weights=ww))))
        if worst_block > min(70.0, 0.25 * period):
            continue
        m["bpm"] = bpm
        passing.append(m)
    if not passing:
        return None
    best = min(passing, key=lambda x: x["rms_ms"])
    # Octave-equivalent hypotheses have identical residuals; prefer the slower
    # written BPM rather than gratuitously doubling a genuinely slow song.
    near = [x for x in passing if x["rms_ms"] <= best["rms_ms"] * 1.02 + 0.05]
    chosen = min(near, key=lambda x: x["bpm"])
    return RedLine(int(round(chosen["offset_ms"])), int(chosen["bpm"]), "auto",
                   chosen["rms_ms"], chosen["p90_ms"], chosen["beats"], chosen["confidence"])


def estimate_constant_tempo(obs: BeatObservations, *, min_bpm: int = 40, max_bpm: int = 300) -> RedLine | None:
    """Return the best single constant-BPM fit even when the strict check cannot pass.

    Used by Timing Lab's "constant tempo only" mode: no tempo-change DP is run at all.
    Prefer the slower octave when two candidates fit the pulse train equally well.
    """
    strict = detect_constant_tempo(obs, min_bpm=min_bpm, max_bpm=max_bpm)
    if strict is not None:
        return strict
    if len(obs.unit_times) < 4:
        return None
    origin_ms = float(obs.unit_times[0]) * 1000.0
    best: dict | None = None
    best_score = float("inf")
    for bpm in range(int(min_bpm), int(max_bpm) + 1):
        m = grid_metrics(obs.unit_times, obs.unit_weights, origin_ms, bpm)
        if m["rms_ms"] is None or m["beats"] < 4:
            continue
        score = m["rms_ms"] + 0.25 * (m["p90_ms"] or 0.0)
        if best is None or score < best_score - 1e-9:
            best, best_score = m, score
            best["bpm"] = bpm
        elif abs(score - best_score) <= max(0.05, best_score * 0.01) and bpm < int(best["bpm"]):
            best, best_score = m, score
            best["bpm"] = bpm
    if best is None:
        return None
    period = 60000.0 / int(best["bpm"])
    warning = None
    if (best["rms_ms"] > min(45.0, 0.12 * period)
            or (best["p90_ms"] or 0.0) > min(80.0, 0.25 * period)
            or best["beats"] < 8):
        warning = "low confidence; constant-tempo fit only"
    return RedLine(int(round(best["offset_ms"])), int(best["bpm"]), "constant",
                   best["rms_ms"], best["p90_ms"], best["beats"], best["confidence"], warning)


def _solve_dp(times: np.ndarray, weights: np.ndarray, *, min_bpm: int, max_bpm: int,
              penalty: float, min_len: int, max_len: int,
              candidate_bpms: Iterable[int] | None = None) -> list[tuple[int, int, int, float]]:
    """Weighted fixed-slope segmentation.

    Each observation is a consecutive quarter-pulse.  A segment has model
    ``t[i] = intercept + i * 60000 / bpm``; the BPM is an integer. The DP
    minimises weighted squared residuals (ms^2) plus ``penalty`` per red line.
    """
    t_ms = np.asarray(times, dtype=float) * 1000.0
    w = np.asarray(weights, dtype=float)
    n = len(t_ms)
    if n == 0:
        return []
    all_bpms = list(range(min_bpm, max_bpm + 1)) if candidate_bpms is None else sorted(set(candidate_bpms))
    idx = np.arange(n, dtype=float)
    pref: dict[int, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for b in all_bpms:
        P = 60000.0 / b
        y = t_ms - idx * P
        sw = np.r_[0.0, np.cumsum(w)]
        swy = np.r_[0.0, np.cumsum(w * y)]
        swy2 = np.r_[0.0, np.cumsum(w * y * y)]
        pref[b] = (sw, swy, swy2)
    dp = np.full(n + 1, np.inf)
    prev = np.full(n + 1, -1, dtype=int)
    best_b = np.zeros(n + 1, dtype=int)
    best_a = np.zeros(n + 1)
    dp[0] = 0.0
    bset = np.asarray(all_bpms, dtype=int)
    for j in range(1, n + 1):
        for L in range(min_len, min(max_len, j) + 1):
            i = j - L
            if not np.isfinite(dp[i]):
                continue
            if candidate_bpms is None:
                # The true number of intervals in the span is L-1.
                rough = 60000.0 * (L - 1) / max(t_ms[j - 1] - t_ms[i], 1e-9)
                mask = (bset >= max(min_bpm, int(round(rough)) - 35)) & (bset <= min(max_bpm, int(round(rough)) + 35))
                bs = bset[mask]
            else:
                bs = bset
            for b in bs:
                sw, swy, swy2 = pref[int(b)]
                W = sw[j] - sw[i]
                if W <= 0:
                    continue
                Sy = swy[j] - swy[i]
                Sy2 = swy2[j] - swy2[i]
                cost = Sy2 - Sy * Sy / W
                if cost < 0 and cost > -1e-6:
                    cost = 0.0
                cand = dp[i] + cost + penalty
                if cand < dp[j]:
                    dp[j] = cand; prev[j] = i; best_b[j] = int(b); best_a[j] = Sy / W
    if not np.isfinite(dp[n]):
        raise RuntimeError("分段动态规划没有找到可行路径（尝试减小 --min-segment-beats）。")
    segs = []
    j = n
    while j > 0:
        i = int(prev[j])
        if i < 0:
            raise RuntimeError("分段动态规划回溯失败。")
        segs.append((i, j, int(best_b[j]), float(best_a[j] / 1000.0)))
        j = i
    return segs[::-1]


def auto_segments(obs: BeatObservations, *, min_bpm: int = 80, max_bpm: int = 220,
                  penalty: float = 12800.0, min_len: int = 4, max_len: int = 96) -> list[RedLine]:
    """Automatic first-pass red lines (no seed map required).

    This is intentionally a *first pass*.  Dense/free-rhythm passages can
    produce tentative lines; use ``refine_seed`` or inspect ``--report``.
    v682: consolidate the raw local-DP pieces before returning them.  Short
    high-error fragments are transient beat-tracker outliers, not tempo
    changes; low-error short excursions surrounded by the same tempo are
    phase drift.  Nearby integer BPMs from adjacent pieces describe one tempo.
    """
    constant = detect_constant_tempo(obs, min_bpm=min_bpm, max_bpm=max_bpm)
    if constant is not None:
        return [constant]
    raw = _solve_dp(obs.unit_times, obs.unit_weights, min_bpm=min_bpm, max_bpm=max_bpm,
                    penalty=penalty, min_len=min_len, max_len=max_len)
    # Join adjacent pieces with the same integer BPM and a compatible lattice.
    merged: list[list[int]] = []
    for i, j, b, a in raw:
        if merged and merged[-1][2] == b:
            merged[-1][1] = j
        else:
            merged.append([i, j, b])

    def fitted(i: int, j: int, b: int) -> RedLine:
        t_ms = obs.unit_times * 1000.0
        P = 60000.0 / b
        w = obs.unit_weights[i:j]
        a = float(np.average(t_ms[i:j] - np.arange(i, j) * P, weights=w))
        off = a + i * P
        off += round((t_ms[i] - off) / P) * P
        m = grid_metrics(obs.unit_times[i:j], obs.unit_weights[i:j], off, b)
        return RedLine(int(round(off)), int(b), "auto", m["rms_ms"], m["p90_ms"], m["beats"], m["confidence"])

    # Keep the raw piece geometry until the end.  Dropping an interior weak
    # piece extends its neighbours across those observations on the refit.
    pieces: list[list[int | float]] = []
    all_pieces: list[list[int | float]] = []
    for position, (i, j, b) in enumerate(merged):
        m = fitted(i, j, b)
        item = [i, j, b, float(m.rms_ms or 0.0)]
        all_pieces.append(item)
        # An interior piece shorter than 24 pulses and worse than 60 ms is an
        # outlier collector forced by DP coverage, not a usable redline.
        if (j - i) < 24 and item[3] > 60.0 and 0 < position < len(merged) - 1:
            continue
        pieces.append(item)
    if not pieces:
        pieces = [list(x) for x in all_pieces]

    # A low-error short excursion bracketed by the same tempo on both sides
    # is Beat This! octave/phase jitter.  A short change to a *different*
    # surrounding tempo (or a genuine longer excursion) stays visible.
    changed = True
    while changed and len(pieces) >= 3:
        changed = False
        for k in range(1, len(pieces) - 1):
            g, left, right = pieces[k], pieces[k - 1], pieces[k + 1]
            bridge = abs(int(left[2]) - int(right[2])) / max(int(left[2]), int(right[2]))
            if (int(g[1]) - int(g[0])) < 16 and bridge <= 0.02:
                pieces.pop(k)
                changed = True
                break

    # Merge adjacent near-identical integer BPMs transitively.  Weighting by
    # pulse count makes the long stable part choose the representative BPM;
    # the local ±3 refit avoids rounding a 199/194/190 family the wrong way.
    clusters: list[dict] = []
    for i, j, b, rms in pieces:
        b = int(b)
        if clusters and abs(b - clusters[-1]["bpm"]) / clusters[-1]["bpm"] <= 0.03:
            c = clusters[-1]
            c["members"].append((i, j, b))
            c["end"] = int(j)
            total = sum(int(q) - int(p) for p, q, _ in c["members"])
            c["bpm"] = int(round(sum(tempo * (int(q) - int(p)) for p, q, tempo in c["members"]) / total))
        else:
            clusters.append({"start": int(i), "end": int(j), "bpm": b, "members": [(i, j, b)]})

    out: list[RedLine] = []
    for index, cluster in enumerate(clusters):
        i = cluster["start"]
        j = clusters[index + 1]["start"] if index + 1 < len(clusters) else len(obs.unit_times)
        center = cluster["bpm"]
        options = range(max(int(min_bpm), center - 3), min(int(max_bpm), center + 3) + 1)
        b = min(options, key=lambda candidate: float(fitted(i, j, candidate).rms_ms or 1e9))
        out.append(fitted(i, j, b))
    return out


def refine_seed(obs: BeatObservations, seed: list[RedLine], *, min_bpm: int = 80, max_bpm: int = 220,
                tune_bpm: bool = True, split_bad: bool = False, split_penalty: float = 30000.0,
                split_p90_ms: float = 45.0, min_len: int = 4, max_len: int = 64,
                bpm_search: int = 3) -> list[RedLine]:
    """Refine existing integer red lines against audio-derived beat observations.

    Always: re-centres every offset (weighted median phase error) and measures
    residuals. Optional: tries neighbouring integer BPMs. With ``split_bad``
    it also runs a penalised local DP inside segments whose phase error is too
    large, which is how omitted red lines in tempo ramps are proposed.
    """
    if not seed:
        raise ValueError("seed timing is empty")
    seed = sorted(seed, key=lambda r: r.offset_ms)
    t = obs.unit_times * 1000.0
    w = obs.unit_weights
    initial = []
    for k, line in enumerate(seed):
        end = seed[k + 1].offset_ms if k + 1 < len(seed) else 1e12
        candidates = [line.bpm]
        if tune_bpm:
            candidates += [b for b in range(max(min_bpm, line.bpm - bpm_search), min(max_bpm, line.bpm + bpm_search) + 1) if b != line.bpm]
        best = None
        for b in candidates:
            m = grid_metrics(obs.unit_times, obs.unit_weights, line.offset_ms, b, end)
            # Require a meaningful improvement before changing an integer BPM.
            penalty = 0.0 if b == line.bpm else 1.5
            score = (m["rms_ms"] or 1e9) + penalty
            if best is None or score < best[0]:
                best = (score, b, m)
        _, b, m = best
        if b != line.bpm and m["rms_ms"] is not None:
            # only accept a BPM change when it reduces RMS by at least 8% and 1.5 ms
            old = grid_metrics(obs.unit_times, obs.unit_weights, line.offset_ms, line.bpm, end)
            if not (old["rms_ms"] - m["rms_ms"] >= 1.5 and m["rms_ms"] < old["rms_ms"] * 0.92):
                b = line.bpm
                m = grid_metrics(obs.unit_times, obs.unit_weights, line.offset_ms, b, end)
        m["offset_ms"] = int(round(m["offset_ms"]))
        initial.append(RedLine(m["offset_ms"], int(b), "refined", m["rms_ms"], m["p90_ms"], m["beats"], m["confidence"]))
    # Keep lines strictly ordered after phase shifts.
    for k in range(1, len(initial)):
        if initial[k].offset_ms <= initial[k - 1].offset_ms:
            initial[k].offset_ms = initial[k - 1].offset_ms + 1
            initial[k].warning = "offset collision after refinement"
    if not split_bad:
        return initial

    # v680: do not let local DP overfit jitter when one whole-number tempo
    # already explains the complete pulse train and all seeds use that BPM.
    constant = detect_constant_tempo(obs, min_bpm=min_bpm, max_bpm=max_bpm)
    if constant is not None and all(r.bpm == constant.bpm for r in initial):
        return initial

    out: list[RedLine] = []
    for k, line in enumerate(initial):
        end = initial[k + 1].offset_ms if k + 1 < len(initial) else 1e12
        m = grid_metrics(obs.unit_times, obs.unit_weights, line.offset_ms, line.bpm, end)
        if m["beats"] < max(min_len * 2, 8) or (m["p90_ms"] or 0.0) <= split_p90_ms:
            line.rms_ms, line.p90_ms, line.beats, line.confidence = m["rms_ms"], m["p90_ms"], m["beats"], m["confidence"]
            out.append(line)
            continue
        sel = (t >= line.offset_ms) & (t < end)
        tt, ww = obs.unit_times[sel], w[sel]
        if len(tt) < min_len * 2:
            out.append(line); continue
        # Candidate set is broad enough for tempo ramps inside a long seed span.
        cand = list(range(min_bpm, max_bpm + 1))
        try:
            pieces = _solve_dp(tt, ww, min_bpm=min_bpm, max_bpm=max_bpm,
                               penalty=split_penalty, min_len=min_len, max_len=min(max_len, len(tt)),
                               candidate_bpms=cand)
        except Exception:
            line.warning = "local split failed"
            out.append(line); continue
        new_cost = 0.0
        local: list[RedLine] = []
        for i, j, b, a in pieces:
            P = 60000.0 / b
            off_s = a * 1000.0 + i * P
            # Offset is only defined modulo the beat period. Pick the lattice
            # point nearest to the first observation of this piece so the
            # written redline sits at the beginning of the new section.
            near = float(line.offset_ms) if i == 0 else float(tt[i]) * 1000.0
            off_s = off_s + round((near - off_s) / P) * P
            mm = grid_metrics(tt[i:j], ww[i:j], off_s, b)
            new_cost += (mm["rms_ms"] ** 2) * float(np.sum(ww[i:j])) + split_penalty
            local.append(RedLine(int(round(mm["offset_ms"])), b, "refined+split", mm["rms_ms"], mm["p90_ms"], mm["beats"], mm["confidence"]))
        # The DP already compared the single-grid hypothesis with all splits
        # under the same per-line penalty. More than one piece therefore means
        # that dropping the seed BPM/phase and restarting the grid reduces the
        # penalised error.
        if len(local) > 1:
            # v681: If the seed BPM itself still explains most beats and every
            # proposed piece is only a few BPM away, the DP is just chasing
            # boundary/jitter phase drift (e.g. 210 → 200/210/206/210).
            # Keep the mapped tempo. Real missing changes move to a different
            # BPM or leave the seed BPM in the minority.
            bpm_tolerance = max(2, int(round(line.bpm * 0.05)))
            seed_beats = sum(r.beats or 0 for r in local if r.bpm == line.bpm)
            total_beats = sum(r.beats or 0 for r in local)
            near_only = all(abs(r.bpm - line.bpm) <= bpm_tolerance for r in local)
            if near_only and total_beats > 0 and seed_beats / total_beats >= 0.6:
                line.rms_ms, line.p90_ms, line.beats, line.confidence = m["rms_ms"], m["p90_ms"], m["beats"], m["confidence"]
                out.append(line)
                continue
            # Keep all pieces; flag pieces with very weak evidence.
            for r in local:
                r.warning = "DP split candidate; review against audio"
                if (r.beats is not None and r.beats < min_len) or (r.rms_ms or 0) > 70:
                    r.warning = "low confidence; review"
            out.extend(local)
        else:
            line.rms_ms, line.p90_ms, line.beats, line.confidence = m["rms_ms"], m["p90_ms"], m["beats"], m["confidence"]
            out.append(line)
    out.sort(key=lambda r: r.offset_ms)
    # Deduplicate ultra-short lines from DP.
    dedup: list[RedLine] = []
    for r in out:
        if dedup and r.offset_ms <= dedup[-1].offset_ms:
            continue
        dedup.append(r)
    return dedup
