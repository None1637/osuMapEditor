// v717: 曲库/编辑器星数计算的安全边界
// 背景: 曲库中存在极端测试谱面 (如 Culprate - Yin [test4]/[test5]/[testrandom]):
//   slider slides 8191/9000、length 9e18~1e190、红线 beatLength 6e-15~256000ms.
//   lazer 移植的 NestedHitObject 生成会按 slides/ticks 建立大量对象, 星数 worker 最终
//   把 Electron renderer 推到 OOM, 整个窗口黑屏 (crash.log: render-process-gone reason=oom).
// 这里在昂贵的星数计算之前做保守检查: 异常谱面跳过星数 (显示 "—"), 不让后台任务拖垮编辑器。
import type { Beatmap } from './parser';
import { parseOsu, sliderVelocityAt, timingAt } from './parser';
import { computeStarRating } from './starRating';
import { invalidateSliderPath } from './sliderPath';

const MAX_OBJECTS = 50000;
const MAX_SLIDER_SLIDES = 1024;
const MAX_SLIDER_LENGTH = 1_000_000; // osu px
const MAX_SLIDER_NESTED = 100_000;   // 估计的 head/tick/repeat/tail 总数
const MIN_RED_BEAT_LENGTH = 10;      // ms (> 6000 BPM 视为异常)
const MAX_RED_BEAT_LENGTH = 10000;   // ms (< 6 BPM 视为异常)
const MIN_GREEN_BEAT_LENGTH = -10_000_000;

/** v717: 是否适合执行完整星数计算 (仅拦截明显的病态数据, 正常谱面保持原结果) */
export function isStarRatingSafe(bm: Beatmap): boolean {
  if (bm.hitObjects.length > MAX_OBJECTS) return false;
  const sm = bm.difficulty.sliderMultiplier;
  const tickRate = bm.difficulty.sliderTickRate;
  if (!Number.isFinite(sm) || sm <= 0) return false;
  if (!Number.isFinite(tickRate) || tickRate <= 0) return false;

  for (const tp of bm.timingPoints) {
    if (!Number.isFinite(tp.time) || !Number.isFinite(tp.beatLength)) return false;
    if (tp.uninherited) {
      if (tp.beatLength < MIN_RED_BEAT_LENGTH || tp.beatLength > MAX_RED_BEAT_LENGTH) return false;
    } else if (tp.beatLength > -1e-6 || tp.beatLength < MIN_GREEN_BEAT_LENGTH) {
      return false;
    }
  }

  let nested = 0;
  for (const o of bm.hitObjects) {
    if (!Number.isFinite(o.time)) return false;
    if (o.type === 'spinner' && o.endTime !== undefined && !Number.isFinite(o.endTime)) return false;
    if (o.type !== 'slider') continue;

    const slides = o.slides ?? 1;
    const length = o.length ?? 0;
    if (!Number.isFinite(length) || length < 0 || length > MAX_SLIDER_LENGTH) return false;
    if (!Number.isFinite(slides) || slides < 1 || !Number.isInteger(slides) || slides > MAX_SLIDER_SLIDES) return false;

    const { red } = timingAt(bm.timingPoints, o.time);
    if (!red || !(red.beatLength > 0)) return false;
    const velocity = sliderVelocityAt(bm.timingPoints, o.time, sm);
    if (!Number.isFinite(velocity) || velocity <= 0) return false;

    const len = Math.min(100000, length);
    const tickDistance = (velocity * red.beatLength) / tickRate;
    const minDistance = velocity * 10;
    let ticksPerSpan = 0;
    if (Number.isFinite(tickDistance) && tickDistance > 0) {
      const upper = len - minDistance;
      if (upper > tickDistance) ticksPerSpan = Math.floor((upper - tickDistance) / tickDistance) + 1;
    }
    // head + 每 span 的 tick + 每 span 的 repeat (最后一个 span 没有 repeat) + tail
    nested += 1 + slides * (1 + ticksPerSpan) + Math.max(0, slides - 1);
    if (nested > MAX_SLIDER_NESTED) return false;
  }
  return true;
}

/** v717: 安全计算星数; 病态谱面/计算异常/非有限结果返回 null (曲库显示 "—") */
export function computeStarRatingSafe(bm: Beatmap): number | null {
  if (!isStarRatingSafe(bm)) return null;
  try {
    const star = computeStarRating(bm);
    return Number.isFinite(star) ? star : null;
  } catch {
    return null;
  }
}

/** v717: 从 .osu 文本安全计算星数 (曲库 worker/旧队列统一入口) */
export function computeStarRatingFromText(text: string): number | null {
  if (!/osu file format v\d+/i.test(text)) return null;
  try {
    return computeStarRatingSafe(parseOsu(text));
  } catch {
    return null;
  } finally {
    // v717: 星数 worker 是长驻的; getSliderPath 会把每个解析物件的 id 记入 objectCache.cacheIds,
    //   53k 张谱面的长期累积足以耗尽 renderer 内存。每张算完清一次临时几何/物件索引。
    invalidateSliderPath();
  }
}
