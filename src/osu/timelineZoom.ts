// v712: 物件 (上方) 时间轴缩放
//   - 上限 8 → 40 (win = 6000/zoom, 40x 时可见 150ms, 可当显微镜)
//   - 滚轮曲线改为等比步进: 每刻度乘同一比例, 视觉倍率变化均匀 (缩放感是线性的)
//     每 50 个滚轮刻度从最小到最大: ratio = (MAX/MIN)^(units × 0.02)
//   - 旧实现是加性步进 (z + units × (max-min) × 0.02), 高倍放大下可见时间变化越来越小
export const TL_ZOOM_MIN = 0.25;
export const TL_ZOOM_MAX = 40;
/** 每个滚轮刻度的灵敏度 (单位: 对数空间; 与旧 lazer 加性曲线的 0.02 保持总行程相同) */
export const TL_ZOOM_SENSITIVITY = 0.02;

export function clampTimelineZoom(v: number): number {
  if (!Number.isFinite(v)) return 1;
  return Math.max(TL_ZOOM_MIN, Math.min(TL_ZOOM_MAX, v));
}

/** units 正 = 放大; 返回下一个 TimelineZoom 值 (等比曲线, 首尾钳制) */
export function nextTimelineZoom(current: number, units: number): number {
  const z = Number.isFinite(current) && current > 0 ? current : 1;
  if (!Number.isFinite(units) || units === 0) return clampTimelineZoom(z);
  const ratio = Math.pow(TL_ZOOM_MAX / TL_ZOOM_MIN, units * TL_ZOOM_SENSITIVITY);
  return clampTimelineZoom(z * ratio);
}
