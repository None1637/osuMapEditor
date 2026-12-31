// v726: lazer 结构的播放偏移层 — 对齐 osu.Game/Beatmaps/FramedBeatmapClock.cs 与 Screens/Play/OffsetCorrectionClock.cs
//   Track 原始位置之外依次叠加:
//     - 平台偏移 (Windows: 15ms; 实验性 WASAPI: 再加 -25ms) — 真实时间偏移, 应用时 × rate (OffsetCorrectionClock)
//     - 用户全局音频偏移 (AudioOffset) — 真实时间偏移, 应用时 × rate (OffsetCorrectionClock)
//     - 每图偏移 — 直接加到谱面时间 (FramedOffsetClock, 不乘 rate)
//   BASS 流位置本身保持原始值, 不再加任何 Tempo 前瞻常量.
import type { Beatmap } from './parser';
import type { MapSource } from './saveMap';

export const WINDOWS_BASE_AUDIO_OFFSET = 15;
export const WINDOWS_EXPERIMENTAL_AUDIO_OFFSET = -25;
export const PLAYBACK_OFFSET_LIMIT_MS = 5000;
const LS_KEY = 'osu-editor:playback-offsets-v1';

interface StoredOffsets { user: number; beatmaps: Record<string, number>; }

const clampOffset = (v: number) => {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-PLAYBACK_OFFSET_LIMIT_MS, Math.min(PLAYBACK_OFFSET_LIMIT_MS, Math.round(v)));
};

function loadStored(): StoredOffsets {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { user: 0, beatmaps: {} };
    const p = JSON.parse(raw) as Partial<StoredOffsets>;
    const beatmaps: Record<string, number> = {};
    if (p.beatmaps && typeof p.beatmaps === 'object') {
      for (const [k, v] of Object.entries(p.beatmaps)) {
        const n = Number(v);
        if (Number.isFinite(n) && n !== 0) beatmaps[k] = clampOffset(n);
      }
    }
    return { user: Number.isFinite(p.user) ? clampOffset(Number(p.user)) : 0, beatmaps };
  } catch { return { user: 0, beatmaps: {} }; }
}
let stored: StoredOffsets = loadStored();
function persist() { try { localStorage.setItem(LS_KEY, JSON.stringify(stored)); } catch { /* 隐私模式等忽略 */ } }

/** lazer FramedBeatmapClock 的平台偏移: 仅 Windows 有, 实验性 WASAPI 时再叠加 -25ms */
export function platformAudioOffsetMs(windows: boolean, experimentalWasapi = false): number {
  if (!windows) return 0;
  return WINDOWS_BASE_AUDIO_OFFSET + (experimentalWasapi ? WINDOWS_EXPERIMENTAL_AUDIO_OFFSET : 0);
}

/** 当前运行平台是否使用 lazer 的 Windows 平台偏移; 本项目没有实验性 WASAPI 通道, 第二参数恒为 false */
export function platformAudioOffsetForRuntime(experimentalWasapi = false): number {
  const windows = typeof navigator !== 'undefined' && /win/i.test(navigator.platform || '');
  return platformAudioOffsetMs(windows, experimentalWasapi === true);
}

/**
 * lazer 的 TotalAppliedOffset 语义:
 *   platform/user 是真实时间偏移 (OffsetCorrectionClock.updateOffset → base.Offset = Offset * Rate),
 *   beatmap 是直接的谱面时间偏移 (FramedOffsetClock).
 */
export function totalAppliedOffsetMs(platformOffsetMs: number, userAudioOffsetMs: number, beatmapOffsetMs: number, rate: number): number {
  return platformOffsetMs * rate + userAudioOffsetMs * rate + beatmapOffsetMs;
}

export function getUserAudioOffsetMs(): number { return stored.user; }
export function setUserAudioOffsetMs(v: number): number {
  stored.user = clampOffset(v);
  persist();
  return stored.user;
}
export function getBeatmapOffsetMs(key: string): number { return stored.beatmaps[key] ?? 0; }
export function setBeatmapOffsetMs(key: string, v: number): number {
  const n = clampOffset(v);
  if (n === 0) delete stored.beatmaps[key]; else stored.beatmaps[key] = n;
  persist();
  return n;
}

/** 每图偏移的持久化键: 已保存谱面用来源目录+文件名; 未保存谱面退回元数据组合 */
export function beatmapOffsetKey(bm: Beatmap, source: MapSource | null): string {
  if (source) {
    const d = source.dir;
    return `file:${d.serverRoot ?? ''}:${d.serverRel ?? d.name}:${source.fileName}`;
  }
  const m = bm.metadata;
  return `meta:${m.artist ?? ''}|${m.title ?? ''}|${m.creator ?? ''}|${m.version ?? ''}`;
}
