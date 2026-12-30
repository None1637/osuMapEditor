// v705: Song Setup 数值约束与显示 — 仅 SliderMultiplier / SliderTickRate 有范围;
// HP / CS / OD / AR 保持任意数值 (用户明确不限制上下限)。
export const SLIDER_MULTIPLIER_RANGE = { min: 0.4, max: 3.6 } as const;
export const SLIDER_TICK_RATE_RANGE = { min: 0.5, max: 8 } as const;
export const SAMPLE_SET_OPTIONS = ['Normal', 'Soft', 'Drum', 'None'] as const;

export type SampleSetOption = typeof SAMPLE_SET_OPTIONS[number];

function roundTo(value: number, digits: number): number {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
}

/** 有限数值钳到范围; 非有限值返回 null (调用方保留原值/忽略本次输入) */
export function clampFinite(value: number, min: number, max: number, digits = 4): number | null {
  if (!Number.isFinite(value)) return null;
  return roundTo(Math.min(max, Math.max(min, value)), digits);
}

export function clampSliderMultiplier(value: number): number | null {
  return clampFinite(value, SLIDER_MULTIPLIER_RANGE.min, SLIDER_MULTIPLIER_RANGE.max);
}

export function clampSliderTickRate(value: number): number | null {
  return clampFinite(value, SLIDER_TICK_RATE_RANGE.min, SLIDER_TICK_RATE_RANGE.max);
}

/** 输入框回显: 固定最多 digits 位小数并去掉浮点尾差 (3.5999999 → 3.6) */
export function formatSetupNumber(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return '';
  return String(roundTo(value, digits));
}
