// v651: 游玩区视图变换与坐标换算 — 渲染、鼠标命中和 CDP 共用同一数学管线。
import { store } from './store';
import { getUiOverride } from './uiLayout';
import { uiZoom, zoomClientX, zoomClientY, type LayoutRect } from './uiZoom';
import { pfRotFwd, pfRotInv } from './pfRotate';
import type { Pt } from './objectSnap';

export const PW = 512, PH = 384;
const PAD_Y = 40;
const GAP_TOP = 18, GAP_BOTTOM = 10;
const reservedTop = () => (getUiOverride('timeline.top.canvas').layout?.height ?? 92) + 1 + GAP_TOP;
const reservedBottom = () => (getUiOverride('timeline.bottom.panel').layout?.height ?? 80) + 2 + GAP_BOTTOM;

export function viewTransform(r: { width: number; height: number }, reserved?: { top: number; bottom: number }) {
  const rt = reserved?.top ?? reservedTop(), rb = reserved?.bottom ?? reservedBottom();
  const availH = Math.max(80, r.height - rt - rb);
  const scale = Math.min(r.width / PW, (availH / (PH + PAD_Y * 2)) * 1.2);
  return { scale, ox: (r.width - PW * scale) / 2, oy: rt + (availH - PH * scale) / 2 };
}

export interface PlayfieldViewState {
  playfieldPanEnabled: boolean;
  playfieldPanX: number;
  playfieldPanY: number;
  playfieldScale: number;
  playfieldRotation: number;
}

export function playfieldTransform(r: { width: number; height: number }, state: PlayfieldViewState = store) {
  const base = viewTransform(r);
  const s = state.playfieldScale;
  if (!state.playfieldPanEnabled || !(s > 0)) return { ...base, rot: 0 };
  return {
    scale: base.scale * s,
    ox: base.ox + base.scale * state.playfieldPanX,
    oy: base.oy + base.scale * state.playfieldPanY,
    rot: state.playfieldRotation,
  };
}

/** 真实 client 事件坐标 → 未旋转 osu 坐标；cursorOsu 的副作用仍由 EditorCanvas 负责。 */
export function clientToOsu(e: { clientX: number; clientY: number }, r: LayoutRect, state: PlayfieldViewState = store): Pt {
  const { scale, ox, oy, rot } = playfieldTransform(r, state);
  const q = { x: (zoomClientX(e.clientX) - r.left - ox) / scale, y: (zoomClientY(e.clientY) - r.top - oy) / scale };
  return rot ? pfRotInv(q, rot) : q;
}

/** osu 坐标 → 视觉 client 坐标（CDP __osuToClient 同管线）。 */
export function osuToClientPoint(p: Pt, r: LayoutRect, state: PlayfieldViewState = store, zoom = uiZoom()): Pt {
  const { scale, ox, oy, rot } = playfieldTransform(r, state);
  const q = pfRotFwd(p, rot);
  return { x: (r.left + ox + q.x * scale) * zoom, y: (r.top + oy + q.y * scale) * zoom };
}

/** osu 坐标 → canvas backing 像素（CDP __osuToCanvas 同管线）。 */
export function osuToCanvasPoint(p: Pt, c: HTMLCanvasElement, r: LayoutRect, state: PlayfieldViewState = store): Pt {
  const { scale, ox, oy, rot } = playfieldTransform(r, state);
  const q = pfRotFwd(p, rot);
  return { x: (ox + q.x * scale) * (c.width / r.width), y: (oy + q.y * scale) * (c.height / r.height) };
}

export function devicePxPerOsu(c: HTMLCanvasElement, r: LayoutRect, state: PlayfieldViewState = store): number {
  return (c.width / r.width) * playfieldTransform(r, state).scale;
}
