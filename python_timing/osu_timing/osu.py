from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
import shutil

from .segment import RedLine


@dataclass
class TimingSection:
    red: list[RedLine]
    green_raw: list[str]
    total_lines: int


def _split_lines(raw: bytes) -> tuple[list[str], str, bool]:
    bom = raw.startswith(b"\xef\xbb\xbf")
    text = raw.decode("utf-8-sig" if bom else "utf-8")
    newline = "\r\n" if "\r\n" in text else "\n"
    return text.splitlines(), newline, bom


def _bounds(lines: list[str]) -> tuple[int, int]:
    try:
        s = lines.index("[TimingPoints]")
    except ValueError as e:
        raise ValueError("不是有效的 osu 谱面：缺少 [TimingPoints]") from e
    e = next((i for i in range(s + 1, len(lines)) if lines[i].startswith("[") and lines[i].endswith("]")), -1)
    if e < 0:
        raise ValueError("不是有效的 osu 谱面：[TimingPoints] 后没有其他段落")
    return s, e


def read_timing(path: str | Path) -> TimingSection:
    raw = Path(path).read_bytes()
    lines, _, _ = _split_lines(raw)
    s, e = _bounds(lines)
    red: list[RedLine] = []
    green: list[str] = []
    for line in lines[s + 1:e]:
        if not line.strip():
            continue
        cols = line.split(",")
        if len(cols) < 2:
            continue
        try:
            off = float(cols[0]); bl = float(cols[1])
        except ValueError:
            continue
        uninherited = len(cols) > 6 and cols[6].strip() == "1"
        if bl > 0 and (uninherited or len(cols) <= 6):
            red.append(RedLine(int(round(off)), int(round(60000.0 / bl)), "osu-seed"))
        elif bl < 0:
            # Keep the inherited line as the exact original text.
            green.append(line)
    red.sort(key=lambda r: r.offset_ms)
    total = sum(1 for x in lines[s + 1:e] if x.strip())
    return TimingSection(red, green, total)


def _fmt_ms(x: float) -> str:
    return f"{x:.12f}".rstrip("0").rstrip(".")


def format_red(line: RedLine) -> str:
    # Standard osu! v14 uninherited timing point. Green/inherited points are
    # never synthesised here; original ones are copied byte-for-byte.
    return f"{int(line.offset_ms)},{_fmt_ms(60000.0 / line.bpm)},4,2,0,100,1,0"


def make_backup(path: Path, backup_dir: str | Path) -> Path:
    d = Path(backup_dir)
    d.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    target = d / f"{path.stem}.{stamp}.osu.bak"
    n = 1
    while target.exists():
        target = d / f"{path.stem}.{stamp}_{n}.osu.bak"
        n += 1
    shutil.copy2(path, target)
    return target


def apply_timing(path: str | Path, redlines: list[RedLine], *, backup_dir: str | Path | None = None,
                 dry_run: bool = False) -> dict:
    """Replace uninherited lines, retain every existing inherited line verbatim."""
    path = Path(path)
    if not redlines:
        raise ValueError("redlines 不能为空")
    redlines = sorted(redlines, key=lambda r: r.offset_ms)
    if any(b.offset_ms <= a.offset_ms for a, b in zip(redlines, redlines[1:])):
        raise ValueError("红线时间必须严格递增")
    if any(r.bpm <= 0 or not float(r.bpm).is_integer() for r in redlines):
        raise ValueError("所有 BPM 必须为正整数")
    raw = path.read_bytes()
    lines, newline, bom = _split_lines(raw)
    s, e = _bounds(lines)
    green = [x for x in lines[s + 1:e] if x.strip() and float(x.split(",")[1]) < 0]
    red_text = [format_red(r) for r in redlines]
    # At equal timestamps red precedes green so the inherited point applies to
    # the new beat length.
    merged = sorted([(float(x.split(",")[0]), 0, x) for x in red_text]
                    + [(float(x.split(",")[0]), 1, x) for x in green],
                    key=lambda z: (z[0], z[1]))
    new_section = [x[2] for x in merged]
    new_lines = lines[:s + 1] + new_section + [""] + lines[e:]
    new_text = newline.join(new_lines) + newline
    out = (b"\xef\xbb\xbf" if bom else b"") + new_text.encode("utf-8")
    summary = {"path": str(path), "red": len(red_text), "green": len(green),
               "old_total": sum(1 for x in lines[s + 1:e] if x.strip()), "new_total": len(new_section),
               "dry_run": dry_run, "backup": None}
    if not dry_run:
        backup = make_backup(path, backup_dir) if backup_dir is not None else None
        path.write_bytes(out)
        summary["backup"] = str(backup) if backup is not None else None
    return summary
