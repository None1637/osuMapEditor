"""NDJSON stdin/stdout worker used by the Electron/Vite timing lab.

This is a thin transport around the same measurement pipeline as the CLI.
stdout is reserved for machine-readable events; diagnostics go to stderr or
an {"type":"error"} event.
"""
from __future__ import annotations

import json
import sys
import traceback
from types import SimpleNamespace

from .cli import _annotate, _load_observations
from .segment import RedLine, auto_segments, refine_seed


def emit(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def stage(stage_id: str, progress: int, title: str, detail: str = "") -> None:
    emit({"type": "stage", "stage": stage_id, "progress": progress, "title": title, "detail": detail})


def main() -> int:
    try:
        job = json.load(sys.stdin.buffer)
        if not isinstance(job, dict):
            raise ValueError("job must be a JSON object")
        audio = job.get("audio")
        model = job.get("model")
        opts = job.get("options") or {}
        if not audio or not model:
            raise ValueError("job.audio and job.model are required")
        cache_dir = job.get("cache_dir")
        stage("starting", 3, "准备分析引擎", "载入 final0 权重并检查音频")
        args = SimpleNamespace(
            audio=str(audio), model=str(model), cache_dir=cache_dir, ffmpeg=job.get("ffmpeg"),
            device=opts.get("device", "auto"), float16=bool(opts.get("float16", False)),
            peak_height=float(opts.get("peak_height", 0.25)),
            peak_distance=float(opts.get("peak_distance", 0.24)),
            peak_prominence=float(opts.get("peak_prominence", 0.08)),
            sparse_ratio=float(opts.get("sparse_ratio", 0.575)),
        )
        stage("features", 8, "提取打击乐 onset", "HPSS 分离 + 1.45 ms 高分辨率包络")
        obs, info = _load_observations(args)
        stage("beats", 46, "神经网络拍点锁定", f"final0 检出 {info['raw_peaks']} 个峰值 · 扩展为 {info['unit_beats']} 个脉冲观测")

        seed_raw = job.get("seed_redlines") or []
        mode = job.get("mode") or ("refine" if seed_raw else "auto")
        min_bpm = int(opts.get("minBpm", opts.get("min_bpm", 80)))
        max_bpm = int(opts.get("maxBpm", opts.get("max_bpm", 220)))
        min_len = int(opts.get("minSegmentBeats", opts.get("min_segment_beats", 4)))
        max_len = int(opts.get("maxSegmentBeats", opts.get("max_segment_beats", 96)))
        if mode == "refine" and seed_raw:
            seed = [RedLine(int(round(float(x["time"] if "time" in x else x.get("offset_ms", 0)))),
                            int(round(float(x["bpm"]))), "osu-seed") for x in seed_raw]
            tune_bpm = bool(opts.get("tuneBpm", False))
            split = bool(opts.get("split", True))
            split_penalty = float(opts.get("splitPenalty", 30000.0))
            split_p90 = float(opts.get("splitP90", 45.0))
            bpm_search = int(opts.get("bpmSearch", 3))
            stage("segment", 66, "细化整数 BPM 红线", f"种子 {len(seed)} 条 · 相位重居中" + (" · 局部 DP 补线" if split else ""))
            lines = refine_seed(obs, seed, min_bpm=min_bpm, max_bpm=max_bpm, tune_bpm=tune_bpm,
                                split_bad=split, split_penalty=split_penalty, split_p90_ms=split_p90,
                                min_len=min_len, max_len=max_len, bpm_search=bpm_search)
            used_mode = "seed-refine"
        else:
            lam = float(opts.get("lambda", 12800.0))
            stage("segment", 66, "自动追踪整数 BPM", "惩罚式动态规划 · 尽量沿用同一条红线 BPM")
            lines = auto_segments(obs, min_bpm=min_bpm, max_bpm=max_bpm, penalty=lam,
                                  min_len=min_len, max_len=max_len)
            used_mode = "auto"
        stage("verify", 90, "计算残差与置信度", "对齐拍点 · 评估 RMS / p90")
        lines = _annotate(obs, lines, info["duration"])
        settings = {
            "mode": used_mode, "minBpm": min_bpm, "maxBpm": max_bpm,
            "minSegmentBeats": min_len, "maxSegmentBeats": max_len,
        }
        settings.update({k: v for k, v in opts.items() if k not in ("device", "float16")})
        result = {
            "format": "osu-timing-measurement/v1",
            "analysis": info,
            "settings": settings,
            "redlines": [r.to_dict() for r in lines],
        }
        stage("done", 100, "分析完成", f"{len(lines)} 条整数 BPM 红线")
        emit({"type": "result", "result": result})
        return 0
    except Exception as e:
        emit({"type": "error", "message": f"{type(e).__name__}: {e}", "traceback": traceback.format_exc()[-4000:]})
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
