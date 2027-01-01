// 方向性节拍吸附 seek: 移植 lazer EditorClock.seek (osu.Game/Screens/Edit/EditorClock.cs, 暂停时 snapped=true)
// 与 Editor.cs 的 seek 入口配合: 左右键 = 1 拍 (Shift = 4 拍), 步长 = 当前红线 beatLength / beatDivisor
import type { TimingPoint } from './parser';

/**
 * 按节拍网格向前/向后移动一个吸附步 (对齐 lazer EditorClock.seek):
 *  - 步长 = 红线 beatLength / divisor * amount; 落点吸附到该红线节拍网格 (向前 floor / 向后 ceil);
 *  - 向后且恰在红线边界时, 用目标侧红线的 beatLength 计算步长;
 *  - 向前默认不越过下一条红线; 向后不越过本红线起点 (首条红线除外, 可退到 0);
 *  - v728: clampNextRed=false (暂停滚轮) 时向前按当前红线步长继续, 不再被下一条红线截停;
 *  - 吸附后落回原地 (已在网格点上) 时, 沿方向多走一拍。
 */
export function seekByBeats(points: TimingPoint[], divisor: number, current: number, direction: 1 | -1, amount = 1, clampNextRed = true): number {
  const reds = points.filter(p => p.uninherited);
  if (divisor <= 0 || amount <= 0) return current;
  // v727: 无红线谱面暂停滚轮预览 — 播放分支用 500ms 兜底, 暂停分支同样按 500ms/divisor 步进
  // (此前直接返回 current, 导致无红线图暂停时滚轮完全不动; 用户反馈「播放可以、暂停不能预览」).
  if (!reds.length) return Math.max(0, current + (500 / divisor) * amount * direction);
  const redAt = (t: number) => {
    let r = reds[0];
    for (const p of reds) { if (p.time > t + 1e-6) break; r = p; }
    return r;
  };
  let tp = redAt(current);
  if (direction < 0 && Math.abs(tp.time - current) < 1e-6) tp = redAt(current - 1);
  const seekAmount = (tp.beatLength / divisor) * amount;
  if (!(seekAmount > 0)) return current;
  const rel = current + seekAmount * direction - tp.time;
  let beat = direction > 0
    ? Math.floor(rel / seekAmount + 1e-6)
    : Math.ceil(rel / seekAmount - 1e-6);
  let seekTime = tp.time + beat * seekAmount;
  const next = reds.find(p => p.time > tp.time + 1e-6);
  if (clampNextRed && next && seekTime > next.time) seekTime = next.time;
  if (Math.abs(seekTime - current) < 0.5) {
    beat += direction > 0 ? 1 : -1;
    seekTime = tp.time + beat * seekAmount;
  }
  if (seekTime < tp.time && tp !== reds[0]) seekTime = tp.time;
  return Math.max(0, seekTime);
}

// ---- v193: 滚轮 seek (对齐 lazer Editor.OnScroll + EditorClock.seek) ----

/**
 * 播放中滚轮步长 (v725 起对齐 stable 实测):
 *   BeatLength × (1 + 250/(int)BeatLength) — 120bpm 一格 1 白线, 240bpm 一格 2 白线,
 *   不再乘 lazer 的 BPM/120; 播放中不吸附网格。
 */
export function playingWheelStepMs(points: TimingPoint[], current: number): number {
  const reds = points.filter(p => p.uninherited);
  if (!reds.length) return 500;
  let red = reds[0];
  for (const p of reds) { if (p.time > current + 1e-6) break; red = p; }
  const bl = red.beatLength;
  if (!(bl > 0)) return 500;
  // v725: 对齐 stable 的播放中步长 — 去掉 BPM/120 放大 (该项让 240BPM 图一格 4 白线,
  // stable 实测 2 白线). stable: BeatLength × (1 + 250/(int)BeatLength).
  const ibl = Math.floor(bl);
  if (ibl <= 0) return 500;
  return bl * (1 + Math.floor(250 / ibl));
}

/** 滚轮累积器状态 (lazer Editor.scrollAccumulation; 一处全局共享, 触摸板精密滚动也按刻度触发) */
export interface WheelAccum { acc: number }

/** 一个滚轮刻度对应的像素量 (Chromium 滚轮一格 deltaY=120; lazer precision=1 对应框架归一化刻度) */
export const WHEEL_PRECISION = 120;

/**
 * 累积滚轮增量并返回本次应触发的有符号步数 (lazer Editor.OnScroll):
 *  - deltaMode 归一 (0=px, 1=行 ×33, 2=页 ×800);
 *  - 反向滚动时把累积量折返, 保持响应性;
 *  - 每凑满一个刻度触发一步, 余量保留。
 */
export function wheelSteps(st: WheelAccum, deltaY: number, deltaMode: number): number {
  const norm = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 800 : deltaY;
  if (!norm) return 0;
  const dir = Math.sign(norm);
  if (st.acc !== 0 && Math.sign(st.acc) !== dir) st.acc = dir * (WHEEL_PRECISION - Math.abs(st.acc));
  st.acc += norm;
  let steps = 0;
  while (Math.abs(st.acc) >= WHEEL_PRECISION) {
    steps += Math.sign(st.acc);
    st.acc = st.acc < 0 ? Math.min(0, st.acc + WHEEL_PRECISION) : Math.max(0, st.acc - WHEEL_PRECISION);
  }
  return steps;
}
