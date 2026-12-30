// v716: AiMod — 谱面问题检查 (独立浮动窗口的数据来源)
//   Compose: 物件起点 (1/48) / 滑条尾 / 转盘终点是否对齐当前节拍网格
//   Design:  是否有背景图
//   Timing:  音频是否比谱面长很多 / 是否设置预览点
//   Mapset:  是否有任何打击音效
import type { Beatmap, HitObject } from './model';
import { OBJECT_ALIGN_DIVISOR, alignedObjectTime, sliderTailTime } from './alignAll';
import { parseEdgeSounds } from './edgeSounds';
import { stableMs } from './stableTime'; // v718: 与 stable 同一整数毫秒口径

export type AiModCategory = 'compose' | 'design' | 'timing' | 'meta' | 'mapset';
export type AiModSeverity = 'error' | 'warning' | 'info';

export interface AiModIssue {
  id: string;
  category: AiModCategory;
  severity: AiModSeverity;
  textKey: string;
  fallback: string;
  params?: Record<string, string | number>;
  time?: number;
  objectId?: number;
}

export interface AiModReport {
  issues: AiModIssue[];
  counts: Record<'all' | AiModCategory, number>;
  warnings: number;
  errors: number;
}

const CATEGORY_ORDER: AiModCategory[] = ['compose', 'design', 'timing', 'meta', 'mapset'];
const SEVERITY_ORDER: Record<AiModSeverity, number> = { error: 0, warning: 1, info: 2 };

/** osu! 风格时间链接文本: mm:ss:mmm */
export function formatAiModTime(ms: number): string {
  const total = Math.max(0, stableMs(ms)); // v718: stable 时间链接按毫秒向下取整
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const t = total % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(t).padStart(3, '0')}`;
}

function endTime(bm: Beatmap, o: HitObject): number {
  if (o.type === 'slider') return sliderTailTime(bm, o);
  if (o.type === 'spinner') return o.endTime ?? o.time;
  return o.time;
}

/** 物件是否有 whistle/finish/clap 位 (bit 0 = normal, 0 或仅有 normal 不算设置了打击音效) */
function soundHasAddition(sound: number): boolean {
  return (sound & 14) !== 0;
}

function hasAnyHitsound(bm: Beatmap): boolean {
  for (const o of bm.hitObjects) {
    if (o.type === 'slider') {
      if (parseEdgeSounds(o).some(soundHasAddition)) return true;
    } else if (soundHasAddition(o.hitSound ?? 0)) return true;
  }
  return false;
}

/**
 * 生成 AiMod 问题列表。
 * audioDurationMs 由调用方传入 (store.songLength(), 音频未加载时为估计值); 不传/<=0 时跳过音频过长检查。
 */
export function buildAiModReport(bm: Beatmap, beatSnap: number, audioDurationMs?: number | null): AiModReport {
  const issues: AiModIssue[] = [];
  let seq = 0;
  const add = (
    category: AiModCategory, severity: AiModSeverity,
    textKey: string, fallback: string,
    time?: number, objectId?: number,
  ) => {
    issues.push({ id: `aimod-${++seq}`, category, severity, textKey, fallback, time, objectId });
  };

  // Compose: 起点 (1/48) / 滑条尾 / 转盘终点 (当前 beatSnap)
  if (bm.hitObjects.length === 0) {
    add('compose', 'error', 'aiMod.issue_no_objects', 'The beatmap has no objects!');
  }
  for (const o of bm.hitObjects) {
    if (Number.isFinite(o.time) && stableMs(o.time) !== stableMs(alignedObjectTime(bm.timingPoints, o.time, OBJECT_ALIGN_DIVISOR))) {
      add('compose', 'warning', 'aiMod.issue_object_unsnapped', 'Object is not snapped to the timeline!', o.time, o.id);
    }
    if (o.type === 'spinner' && o.endTime !== undefined && Number.isFinite(o.endTime)) {
      const target = alignedObjectTime(bm.timingPoints, o.endTime, beatSnap);
      if (stableMs(o.endTime) !== stableMs(target)) {
        add('compose', 'warning', 'aiMod.issue_spinner_end', "Spinner's end is not snapped to the timeline!", o.endTime, o.id);
      }
    }
    if (o.type === 'slider' && (o.length ?? 0) > 0) {
      const tail = sliderTailTime(bm, o);
      if (Number.isFinite(tail) && stableMs(tail) !== stableMs(alignedObjectTime(bm.timingPoints, tail, beatSnap))) {
        add('compose', 'warning', 'aiMod.issue_slider_tail', "Slider's tail is not snapped to the timeline!", tail, o.id);
      }
    }
  }

  // Design: background
  if (!bm.general.background?.trim()) {
    add('design', 'error', 'aiMod.issue_no_background', 'Your beatmap has no background image.');
  }

  // Timing: audio much longer than mapped part / preview point
  // v718: 同刻重复 timing 点 — 同类 (红/红 或 绿/绿) 在同整数毫秒出现多次时报错;
  //   红+绿同刻是常规 SV 覆盖写法, 不报。step 修复后 stable 的 AiMod 也会抓出同类重复。
  const timingGroups = new Map<string, { time: number; count: number }>();
  for (const p of bm.timingPoints) {
    const key = `${stableMs(p.time)}:${p.uninherited ? 'r' : 'g'}`;
    const g = timingGroups.get(key);
    if (g) g.count++;
    else timingGroups.set(key, { time: p.time, count: 1 });
  }
  for (const g of timingGroups.values()) {
    if (g.count > 1) {
      add('timing', 'warning', 'aiMod.issue_duplicate_timing', 'There are two timing points at the same time!', g.time);
    }
  }
  if (bm.hitObjects.length > 0) {
    let mapEnd = 0;
    for (const o of bm.hitObjects) {
      const end = endTime(bm, o);
      if (Number.isFinite(end)) mapEnd = Math.max(mapEnd, end);
    }
    if (audioDurationMs !== undefined && audioDurationMs !== null && Number.isFinite(audioDurationMs)
      && audioDurationMs > 0 && mapEnd > 0 && audioDurationMs - mapEnd > 60000) {
      add('timing', 'warning', 'aiMod.issue_audio_long', 'The audio file is much longer than the mapped part. Consider cropping it to reduce filesize.', mapEnd);
    }
  }
  if (!(bm.general.previewTime >= 0)) {
    add('timing', 'warning', 'aiMod.issue_no_preview', 'A preview point for this map is not set. Consider setting one from the Timing menu.');
  }

  // Mapset: no hitsounds on any objects
  if (bm.hitObjects.length > 0 && !hasAnyHitsound(bm)) {
    add('mapset', 'error', 'aiMod.issue_no_hitsounds', 'There are no hitsounds on any objects. Hitsounds are required for rankable beatmaps.');
  }

  // 显示顺序: 错误优先, 再按分类与时间
  issues.sort((a, b) => {
    const bySev = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (bySev) return bySev;
    const byCat = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
    if (byCat) return byCat;
    const ta = a.time ?? Infinity, tb = b.time ?? Infinity;
    if (ta !== tb) return ta - tb;
    return a.id.localeCompare(b.id);
  });

  const counts: Record<'all' | AiModCategory, number> = { all: issues.length, compose: 0, design: 0, timing: 0, meta: 0, mapset: 0 };
  let warnings = 0, errors = 0;
  for (const issue of issues) {
    counts[issue.category]++;
    if (issue.severity === 'warning') warnings++;
    else if (issue.severity === 'error') errors++;
  }
  return { issues, counts, warnings, errors };
}
