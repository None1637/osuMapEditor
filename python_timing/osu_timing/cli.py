from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
from datetime import datetime, timezone

import numpy as np

from .audio import extract_features
from .beats import (BeatObservations, expand_unit_beats, peaks_from_logits,
                    predict_beat_activations)
from .osu import apply_timing, read_timing
from .segment import RedLine, auto_segments, grid_metrics, refine_seed


def _find_model(arg: str | None) -> Path:
    candidates: list[Path] = []
    if arg:
        candidates.append(Path(arg))
    env = os.environ.get("OSU_TIMING_MODEL")
    if env:
        candidates.append(Path(env))
    candidates += [
        Path.cwd() / "timing_work" / "beat_this_final0_hf.ckpt",
        Path.cwd() / "models" / "final0.ckpt",
        Path(__file__).resolve().parent.parent / "models" / "final0.ckpt",
    ]
    for c in candidates:
        if c.exists():
            return c
    raise FileNotFoundError(
        "找不到 Beat This 权重 final0.ckpt。用 --model 指定，或设置环境变量 OSU_TIMING_MODEL。"
        f" 已尝试：{', '.join(map(str, candidates))}"
    )


def _load_observations(args) -> tuple[BeatObservations, dict]:
    model = _find_model(args.model)
    cache = Path(args.cache_dir) if args.cache_dir else None
    # decode/features happen first: fail fast on bad audio before loading the model.
    feats = extract_features(args.audio, cache_dir=cache, ffmpeg=args.ffmpeg)
    logits = predict_beat_activations(args.audio, model, device=args.device,
                                      float16=args.float16, cache_dir=cache)
    bt, conf = peaks_from_logits(logits, fps=50, height=args.peak_height,
                                 distance_s=args.peak_distance, prominence=args.peak_prominence)
    if len(bt) < 3:
        raise RuntimeError("Beat This 检出拍点过少，无法建立拍点序列。")
    obs = expand_unit_beats(bt, conf, sparse_ratio=args.sparse_ratio)
    info = {"model": str(model), "duration": feats.duration, "raw_peaks": len(bt),
            "unit_beats": len(obs.unit_times), "synthetic_beats": int((obs.unit_observed == 0).sum()),
            "sample_rate": feats.sample_rate, "hop_length": feats.hop_length}
    return obs, info


def _annotate(obs: BeatObservations, lines: list[RedLine], duration: float) -> list[RedLine]:
    lines = sorted(lines, key=lambda r: r.offset_ms)
    for k, line in enumerate(lines):
        end = lines[k + 1].offset_ms if k + 1 < len(lines) else max(duration * 1000.0 + 1000.0, line.offset_ms + 1)
        m = grid_metrics(obs.unit_times, obs.unit_weights, line.offset_ms, line.bpm, end)
        line.rms_ms = m["rms_ms"]; line.p90_ms = m["p90_ms"]; line.beats = m["beats"]; line.confidence = m["confidence"]
        if line.warning is None and m["beats"] >= 4 and m["rms_ms"] is not None:
            if m["rms_ms"] > 55 or (m["p90_ms"] or 0) > 80:
                line.warning = "low confidence; inspect/refine"
        elif line.warning is None and 0 < m["beats"] < 4:
            line.warning = "very short segment"
    return lines


def _report(audio: str, seed: str | None, lines: list[RedLine], info: dict, settings: dict) -> str:
    out = ["# osu! timing measurement report", "",
           f"- Audio: `{audio}`", f"- Seed map: `{seed}`" if seed else "- Seed map: none (automatic first pass)",
           f"- Duration: {info['duration']:.3f} s",
           f"- Beat This peaks: {info['raw_peaks']}; expanded pulse observations: {info['unit_beats']} "
           f"({info['synthetic_beats']} synthetic midpoints)", ""]
    out += ["## Proposed red lines", "",
            "| # | offset ms | BPM | beatLength ms | obs | RMS ms | p90 ms | confidence | warning |",
            "|---:|---:|---:|---:|---:|---:|---:|---:|---|"]
    for k, r in enumerate(lines, 1):
        def fmt(x, nd=1):
            return "—" if x is None else f"{x:.{nd}f}"
        out.append(f"| {k} | {r.offset_ms} | {r.bpm} | {r.beat_length_ms:.9f} | {r.beats or 0} | "
                   f"{fmt(r.rms_ms)} | {fmt(r.p90_ms)} | {fmt(r.confidence, 2)} | {r.warning or ''} |")
    out += ["", "## How to read this", "",
            "- `RMS/p90` compare the proposed grid with audio-derived neural beat peaks (with sub-frame interpolation).",
            "- Low RMS means a stable pulse. High RMS or warnings in a tempo ramp/free-rhythm passage means more red lines may be needed.",
            "- The tool never copies another beatmap's timing. Green/inherited points in the target .osu are kept verbatim by `apply`.",
            "- `--osu` seed mode keeps the seed integer BPM unless a neighbouring integer clearly fits better; offsets are phase-corrected locally.",
            "", "## Settings", "", "```json", json.dumps(settings, ensure_ascii=False, indent=2), "```", ""]
    return "\n".join(out)


def cmd_analyze(args) -> int:
    if not Path(args.audio).exists():
        raise FileNotFoundError(args.audio)
    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)
    obs, info = _load_observations(args)
    seed_lines = None
    if args.osu:
        seed_lines = read_timing(args.osu).red
        if not seed_lines:
            raise ValueError("作为种子的 .osu 里没有红线。")
        initial = [RedLine(r.offset_ms, r.bpm, "osu-seed") for r in seed_lines]
        lines = refine_seed(obs, initial, min_bpm=args.min_bpm, max_bpm=args.max_bpm,
                            tune_bpm=args.tune_bpm, split_bad=args.split,
                            split_penalty=args.split_penalty, split_p90_ms=args.split_p90,
                            min_len=args.min_segment_beats, max_len=args.max_segment_beats,
                            bpm_search=args.bpm_search)
    else:
        lines = auto_segments(obs, min_bpm=args.min_bpm, max_bpm=args.max_bpm,
                              penalty=args.lambda_, min_len=args.min_segment_beats,
                              max_len=args.max_segment_beats)
    lines = _annotate(obs, lines, info["duration"])
    settings = {
        "mode": "seed-refine" if seed_lines is not None else "auto",
        "min_bpm": args.min_bpm, "max_bpm": args.max_bpm,
        "lambda": args.lambda_ if seed_lines is None else None,
        "tune_bpm": bool(args.tune_bpm) if seed_lines is not None else None,
        "split": bool(args.split) if seed_lines is not None else True,
        "split_penalty": args.split_penalty if seed_lines is not None else None,
        "split_p90_ms": args.split_p90 if seed_lines is not None else None,
        "min_segment_beats": args.min_segment_beats, "max_segment_beats": args.max_segment_beats,
        "peak_height": args.peak_height, "peak_distance_s": args.peak_distance,
        "peak_prominence": args.peak_prominence, "sparse_ratio": args.sparse_ratio,
    }
    payload = {
        "format": "osu-timing-measurement/v1",
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "audio": str(Path(args.audio).resolve()),
        "seed_osu": str(Path(args.osu).resolve()) if args.osu else None,
        "analysis": info,
        "settings": settings,
        "redlines": [r.to_dict() for r in lines],
    }
    (outdir / "timing.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (outdir / "report.md").write_text(_report(args.audio, args.osu, lines, info, settings), encoding="utf-8")
    print(f"红线 {len(lines)} 条；结果：{outdir / 'timing.json'}；报告：{outdir / 'report.md'}")
    for r in lines:
        msg = ""
        if r.rms_ms is not None:
            msg = f"  obs={r.beats} rms={r.rms_ms:.1f}ms p90={r.p90_ms:.1f}ms"
        print(f"{r.offset_ms:6d} ms  {r.bpm:3d} BPM{msg}" + (f"  [{r.warning}]" if r.warning else ""))
    return 0


def _lines_from_json(path: str | Path) -> list[RedLine]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    rows = data["redlines"] if isinstance(data, dict) else data
    return [RedLine(int(r["offset_ms"]), int(r["bpm"])) for r in rows]


def cmd_apply(args) -> int:
    lines = _lines_from_json(args.timing)
    summary = apply_timing(args.osu, lines, backup_dir=args.backup_dir, dry_run=args.dry_run)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


def cmd_run(args) -> int:
    if not args.osu:
        raise ValueError("run 需要 --osu 指定要更新的目标谱面（该谱面也会作为细化种子）。")
    rc = cmd_analyze(args)
    if rc:
        return rc
    lines = _lines_from_json(Path(args.out) / "timing.json")
    summary = apply_timing(args.osu, lines, backup_dir=args.backup_dir, dry_run=False)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="osu-timing", description="从音频测量变速 osu! timing（整数 BPM 红线）")
    sub = p.add_subparsers(dest="command", required=True)

    def add_analysis_opts(q):
        q.add_argument("audio", help="音频文件（MP3/WAV/FLAC…）")
        q.add_argument("--osu", help="用现有 .osu 的红线作为起点进行细化（推荐；不修改该文件）")
        q.add_argument("--out", default="osu_timing_out", help="输出目录（默认 osu_timing_out）")
        q.add_argument("--model", help="Beat This final0.ckpt 路径；默认读环境变量 OSU_TIMING_MODEL 或 timing_work/")
        q.add_argument("--cache-dir", help="可选缓存目录，保存音频特征和模型激活")
        q.add_argument("--device", default="auto", help="auto / cuda:0 / cpu")
        q.add_argument("--float16", action="store_true")
        q.add_argument("--ffmpeg", help="ffmpeg 可执行文件路径")
        q.add_argument("--min-bpm", type=int, default=80)
        q.add_argument("--max-bpm", type=int, default=220)
        q.add_argument("--min-segment-beats", type=int, default=4)
        q.add_argument("--max-segment-beats", type=int, default=96)
        q.add_argument("--peak-height", type=float, default=0.25)
        q.add_argument("--peak-distance", type=float, default=0.24)
        q.add_argument("--peak-prominence", type=float, default=0.08)
        q.add_argument("--sparse-ratio", type=float, default=0.575)
        q.add_argument("--lambda", dest="lambda_", type=float, default=12800.0,
                       help="自动模式每条红线的惩罚（ms^2）；越大红线越少")
        q.add_argument("--split", action=argparse.BooleanOptionalAction, default=True,
                       help="种子模式：对残差大的区间运行局部 DP 补线（默认开）")
        q.add_argument("--split-penalty", type=float, default=30000.0)
        q.add_argument("--split-p90", type=float, default=45.0)
        q.add_argument("--bpm-search", type=int, default=3)
        q.add_argument("--tune-bpm", action="store_true",
                       help="种子模式尝试相邻整数 BPM（默认关闭：优先沿用种子 BPM，只修相位并补线）")

    a = sub.add_parser("analyze", help="分析音频并写出 timing.json / report.md（不写谱面）")
    add_analysis_opts(a); a.set_defaults(func=cmd_analyze)

    ap = sub.add_parser("apply", help="把 timing.json 写入 .osu：替换红线、原样保留绿线")
    ap.add_argument("osu", help="目标 .osu")
    ap.add_argument("--timing", required=True, help="analyze 生成的 timing.json")
    ap.add_argument("--backup-dir", default="osu_timing_backups", help="写回前备份目录（默认 osu_timing_backups）")
    ap.add_argument("--dry-run", action="store_true")
    ap.set_defaults(func=cmd_apply)

    r = sub.add_parser("run", help="analyze 后立即 apply 到指定 .osu（会先备份）")
    add_analysis_opts(r)
    # `run` uses positional audio inherited from add_analysis_opts, plus the target
    # map is --osu. Keep CLI simple: run always refines/uses the given map.
    r.add_argument("--backup-dir", default="osu_timing_backups")
    r.set_defaults(func=cmd_run)
    return p


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.func(args))
    except Exception as e:
        print(f"错误：{e}", file=sys.stderr)
        return 2
