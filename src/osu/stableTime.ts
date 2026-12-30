// v718: stable / legacy .osu 的毫秒时间粒度 — 整数毫秒 (向下取整).
//   lazer LegacyBeatmapExporter 在转旧格式时把每条 timing point 所在区间的
//   control points 与 hit objects 按 floor(timingPoint.Time) - timingPoint.Time 一起平移,
//   最后全部 floor。v722 更正: 这是 lazer「导出到旧格式」的规则, 不能当作加载规则;
//   stable 读取 .osu 时不会按 timing 点的小数偏移改写物件时间, 只会在编辑时按整数毫秒
//   显示 / 吸附。v718 把该导出规则套到加载, 导致 248597 的物件变成 248596.
import type { Beatmap } from './parser';

/** 单个时间的 stable 毫秒值: 向下取整; 1e-6 容差只吸收浮点噪声 */
export function stableMs(ms: number): number {
  return Math.floor(ms + 1e-6);
}

/**
 * v722: 只把 timing 点归一化到旧格式整数毫秒 (向下取整); 不修改 hitObjects / endTime.
 * 物件在显示、拖动、吸附和对齐检测时仍统一通过 stableMs 向下取整, 但加载不改写作者写入的
 * 物件时间 (248597 保持 248597, 不会再被 timing 点的小数偏移变成 248596)。
 * 返回是否发生修改。原地修改 Beatmap.timingPoints。
 */
export function normalizeStableTimes(bm: Beatmap): boolean {
  let changed = false;
  const tps = [...bm.timingPoints].sort((a, b) => a.time - b.time);
  if (!tps.length) return false;
  // 先记录每条 timing point 的下一条原始时间, 后续平移不改变区间归属
  const nextTimes = tps.map((_, i) => tps[i + 1]?.time ?? Infinity);
  for (let i = 0; i < tps.length; i++) {
    const tp = tps[i]!;
    const next = nextTimes[i]!;
    const target = stableMs(tp.time);
    const delta = target - tp.time;
    if (Math.abs(delta) <= 1e-9) continue;
    for (const p of bm.timingPoints) {
      if (p.time >= tp.time - 1e-9 && p.time < next - 1e-9) { p.time += delta; changed = true; }
    }
  }
  for (const p of bm.timingPoints) {
    const t = stableMs(p.time);
    if (t !== p.time) { p.time = t; changed = true; }
  }
  if (changed) {
    bm.timingPoints.sort((a, b) => a.time - b.time);
  }
  return changed;
}

/** 同一时刻的 timing 点排序: 红线先于绿线 (绿线 SV 必须能覆盖红线重置) */
export function compareTimingPoints(a: { time: number; uninherited: boolean }, b: { time: number; uninherited: boolean }): number {
  if (a.time !== b.time) return a.time - b.time;
  if (a.uninherited !== b.uninherited) return a.uninherited ? -1 : 1;
  return 0;
}
