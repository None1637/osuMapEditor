// v718: stable / legacy .osu 的毫秒时间粒度 — 整数毫秒 (向下取整).
//   lazer LegacyBeatmapExporter 在转旧格式时把每条 timing point 所在区间的
//   control points 与 hit objects 按 floor(timingPoint.Time) - timingPoint.Time 一起平移,
//   最后全部 floor。这样 timing 点、绿线与物件在 stable 中落在同一整数毫秒,
//   不会出现编辑器 Math.round 显示 4817 / stable 显示 4816 的 1ms 偏差。
import type { Beatmap } from './parser';

/** 单个时间的 stable 毫秒值: 向下取整; 1e-6 容差只吸收浮点噪声 */
export function stableMs(ms: number): number {
  return Math.floor(ms + 1e-6);
}

/**
 * 把整张谱面的时间归一化到旧格式整数毫秒。
 * 返回是否发生修改。原地修改 Beatmap 的 timingPoints 与 hitObjects。
 */
export function normalizeStableTimes(bm: Beatmap): boolean {
  let changed = false;
  const tps = [...bm.timingPoints].sort((a, b) => a.time - b.time);
  if (!tps.length && !bm.hitObjects.length) return false;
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
    for (const o of bm.hitObjects) {
      if (o.time >= tp.time - 1e-9 && o.time < next - 1e-9) {
        o.time += delta;
        if (o.endTime !== undefined) o.endTime += delta;
        changed = true;
      }
    }
  }
  for (const p of bm.timingPoints) {
    const t = stableMs(p.time);
    if (t !== p.time) { p.time = t; changed = true; }
  }
  for (const o of bm.hitObjects) {
    const t = stableMs(o.time);
    if (t !== o.time) { o.time = t; changed = true; }
    if (o.endTime !== undefined) {
      const e = stableMs(o.endTime);
      if (e !== o.endTime) { o.endTime = e; changed = true; }
    }
  }
  if (changed) {
    bm.timingPoints.sort((a, b) => a.time - b.time);
    bm.hitObjects.sort((a, b) => a.time - b.time);
  }
  return changed;
}

/** 同一时刻的 timing 点排序: 红线先于绿线 (绿线 SV 必须能覆盖红线重置) */
export function compareTimingPoints(a: { time: number; uninherited: boolean }, b: { time: number; uninherited: boolean }): number {
  if (a.time !== b.time) return a.time - b.time;
  if (a.uninherited !== b.uninherited) return a.uninherited ? -1 : 1;
  return 0;
}
