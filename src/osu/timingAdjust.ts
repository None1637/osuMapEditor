// v713: 修改红线 BPM 时调整已有物件 — 对齐 lazer LegacyEditor 默认行为
//   (OsuConfigManager.EditorAdjustExistingObjectsOnTimingChanges 默认 true)
//   - 受影响范围: 该红线所在 timing 区间 (到下一红线; 首条红线之前没有更早红线时包含前面全部物件)
//   - 物件起点按拍位保持: beat = (start - red.time) / oldBeatLength; newStart = red.time + beat * newBeatLength
//   - 转盘时长按 BPM 比例缩放; 滑条时长由 长度 / (100×SM×SV) × 红线拍长 自动重算
//   - 不移动绿线时间 (lazer 同样只调物件; 绿线保持在原时刻)
//   - Apply 于显式编辑 Bpm 的路径; BPM 自动检测替换红线不走这里
import type { Beatmap, TimingPoint } from './model';

const EPS = 1e-4;

/** 某条红线负责的物件范围 [start, end): 到下一红线; 首条红线(无更早红线)从 -Infinity 开始 */
export function redTimingRange(bm: Beatmap, red: TimingPoint): { start: number; end: number } {
  const hasEarlierRed = bm.timingPoints.some(p => p.uninherited && p.time < red.time - EPS);
  const start = hasEarlierRed ? red.time : -Infinity;
  let end = Infinity;
  for (const p of bm.timingPoints) {
    if (!p.uninherited || p.time <= red.time + EPS) continue;
    if (p.time < end) end = p.time;
  }
  return { start, end };
}

/** 修改红线 BPM 后重算该区间内物件起点 (及转盘时长); 返回受影响物件数 */
export function adjustObjectsForBpmChange(bm: Beatmap, red: TimingPoint, oldBeatLength: number): number {
  if (!red || !red.uninherited) return 0;
  if (!(oldBeatLength > 0) || !Number.isFinite(oldBeatLength)) return 0;
  if (!(red.beatLength > 0) || !Number.isFinite(red.beatLength)) return 0;
  if (Math.abs(red.beatLength - oldBeatLength) <= 1e-12) return 0;
  const ratio = red.beatLength / oldBeatLength;
  const { start, end } = redTimingRange(bm, red);
  let count = 0;
  for (const o of bm.hitObjects) {
    if (!(o.time >= start - 1e-6 && o.time < end - 1e-6)) continue;
    const oldStart = o.time;
    const newStart = red.time + (oldStart - red.time) * ratio;
    // lazer: 对非 IHasRepeats 的 IHasDuration (osu!standard 即转盘) 先把 Duration × ratio
    if (o.type === 'spinner' && o.endTime !== undefined) {
      o.endTime = newStart + (o.endTime - oldStart) * ratio;
    }
    o.time = newStart;
    count++;
  }
  if (count) bm.hitObjects.sort((a, b) => a.time - b.time);
  return count;
}

/**
 * v713: 调整 SliderMultiplier (from → to) 时保持所有滑条持续时长不变 —
 *   速度 ∝ SM，长度同乘 to/from 后 时长 = 长度/速度 不变。
 *   不修改 timing 点/SV; 只适用于显式选择「保持时长」的分支 (与保持速度的 SV 补偿互斥)。
 *   返回被缩放的滑条数量。
 */
export function scaleSliderLengthsForMultiplier(bm: Beatmap, from: number, to: number): number {
  if (!(from > 0) || !(to > 0) || !Number.isFinite(from) || !Number.isFinite(to)) return 0;
  const k = to / from;
  if (!(k > 0) || !Number.isFinite(k) || Math.abs(k - 1) <= 1e-12) return 0;
  let count = 0;
  for (const o of bm.hitObjects) {
    if (o.type !== 'slider') continue;
    const len = o.length ?? 0;
    if (!(len > 0)) continue;
    o.length = len * k;
    count++;
  }
  return count;
}
