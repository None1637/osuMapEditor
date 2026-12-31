// v719: 手动指定多个滑条锚点顺序后合并 (纯函数)
//  - 每个选中滑条先归一成 B 曲线控制点 (L/C/P/B4 通过 sliderToBezierSegments 保形转换; B 原样),
//    再把连续同坐标的重复点 (红锚点重复对/头尾重复) 合成一个「令牌」(count = 重复次数)。
//  - 对话框按排展示令牌; 令牌可在排间任意移动/插入; 只剩一排时按该排令牌顺序合并。
//  - 合并结果: 每令牌展开回 count 个同坐标控制点, 写回 B 滑条; 长度由最终几何计算。
//  - time / 头部采样等属性取选中滑条中 time 最小者 (与 computeMerge 的「第一个物件」口径一致)。
import type { Beatmap, HitObject, Vec2 } from '../parser';
import { genId } from '../parser';
import { sliderGeometryLength } from '../sliderPath';
import { segmentsToPoints, sliderToBezierSegments } from './bezierPath';

export interface MergeToken {
  id: string;
  x: number;
  y: number;
  /** 该令牌代表的连续重复点数 (B 红锚点重复对通常为 2) */
  count: number;
  sourceId: number;
  /** 源滑条在选区中的顺序 (0 起, 用于颜色/标签) */
  sourceOrder: number;
  /** 令牌内第一个控制点在源滑条 B 控制点列中的下标 */
  sourcePointIndex: number;
  /** v727: 源滑条中该令牌原本的重复点数 (中间键切换白/红锚点后不变, 用于编辑器内对应滑条点的选中高亮) */
  sourceCount?: number;
}
export interface MergeRow {
  key: string;
  tokens: MergeToken[];
}

/** v720: 多排压平成一条令牌序列 (按当前排从上到下、排内从左到右) — 合并预览与最终合并共用 */
export function flattenRowTokens(rows: MergeRow[]): MergeToken[] {
  return rows.flatMap(r => r.tokens);
}

const samePt = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;

/** 滑条 -> 控制点列 (B 统一表示); 转换失败/点数不足返回空 */
export function sliderBPoints(o: HitObject): Vec2[] {
  if (o.type !== 'slider') return [];
  const segs = sliderToBezierSegments(o);
  if (!segs.length) return [];
  return segmentsToPoints(segs);
}

/** 滑条 -> 按顺序的令牌列: 连续同坐标点合并为一个令牌, count 保存重复次数 */
export function tokenizeSlider(o: HitObject, sourceOrder: number): MergeToken[] {
  const pts = sliderBPoints(o);
  const out: MergeToken[] = [];
  let i = 0;
  while (i < pts.length) {
    let j = i;
    while (j + 1 < pts.length && samePt(pts[j + 1], pts[i])) j++;
    out.push({
      id: `${o.id}:${out.length}`,
      x: pts[i].x, y: pts[i].y,
      count: j - i + 1,
      sourceCount: j - i + 1,
      sourceId: o.id, sourceOrder, sourcePointIndex: i,
    });
    i = j + 1;
  }
  return out;
}

/** 选中滑条 -> 初始多排 (每条滑条一排, 顺序 = 选区在时间轴上的顺序) */
export function initialMergeRows(sliders: HitObject[]): MergeRow[] {
  return sliders
    .filter(o => o.type === 'slider')
    .sort((a, b) => a.time - b.time)
    .map((o, i) => ({ key: `s${i}`, tokens: tokenizeSlider(o, i) }))
    .filter(r => r.tokens.length > 0);
}

/** 从所有排中移除 ids 令牌, 再按插入位置插进 targetKey 排; 空排被移除 */
export function moveTokens(rows: MergeRow[], ids: Iterable<string>, targetKey: string, insertIndex: number): MergeRow[] {
  const selected = new Set(ids);
  if (!selected.size) return rows.map(r => ({ key: r.key, tokens: r.tokens.slice() }));
  const moved: MergeToken[] = [];
  for (const r of rows) for (const t of r.tokens) if (selected.has(t.id)) moved.push(t);
  if (!moved.length) return rows.map(r => ({ key: r.key, tokens: r.tokens.slice() }));
  const next: MergeRow[] = rows.map(r => ({ key: r.key, tokens: r.tokens.filter(t => !selected.has(t.id)) }));
  let dest = next.find(r => r.key === targetKey);
  if (!dest) {
    dest = { key: targetKey, tokens: [] };
    next.push(dest);
  }
  const at = Math.max(0, Math.min(dest.tokens.length, Math.round(insertIndex)));
  dest.tokens.splice(at, 0, ...moved);
  return next.filter(r => r.tokens.length > 0);
}

/** 拖动中的预览排: 去掉被拖令牌后剩下的排 (不插入) */
export function rowsWithout(rows: MergeRow[], ids: Iterable<string>): MergeRow[] {
  const selected = new Set(ids);
  return rows.map(r => ({ key: r.key, tokens: r.tokens.filter(t => !selected.has(t.id)) })).filter(r => r.tokens.length > 0);
}

/** v727: 在指定下标插入令牌 (返回新数组) */
export function insertTokensAt(tokens: MergeToken[], add: MergeToken[], index: number): MergeToken[] {
  const next = tokens.slice();
  const at = Math.max(0, Math.min(next.length, Math.round(index)));
  next.splice(at, 0, ...add);
  return next;
}

/** v727: 白锚点 (count=1) 与红锚点 (count=2 重复对) 互相转换; 返回新令牌, 不改入参 */
export function toggleMergeTokenAnchor(tok: MergeToken): MergeToken {
  return { ...tok, count: tok.count >= 2 ? 1 : 2 };
}

/** 按指定令牌顺序合并成新滑条 (未入谱面); 点数不足/长度≈0/含非滑条 → null */
function buildMerged(sliders: HitObject[], tokenOrder: MergeToken[], requireAllSources: boolean): HitObject | null {
  if (sliders.length < 2 || sliders.some(o => o.type !== 'slider')) return null;
  if (tokenOrder.length < 2) return null;
  const ids = new Set(sliders.map(o => o.id));
  if (!tokenOrder.every(t => ids.has(t.sourceId))) return null;
  // 每个选中滑条都必须有令牌参与, 防止空令牌行导致某个源滑条被静默丢弃
  if (requireAllSources && !sliders.every(o => tokenOrder.some(t => t.sourceId === o.id))) return null;
  const pts: Vec2[] = [];
  for (const t of tokenOrder) {
    const n = Math.max(1, Math.round(t.count));
    for (let k = 0; k < n; k++) pts.push({ x: Math.round(t.x), y: Math.round(t.y) });
  }
  if (pts.length < 2) return null;
  const length = sliderGeometryLength('B', pts);
  if (!Number.isFinite(length) || length < 1) return null;
  const first = sliders.slice().sort((a, b) => a.time - b.time)[0];
  const slider: HitObject = {
    id: genId(), type: 'slider',
    x: pts[0].x, y: pts[0].y,
    time: first.time,
    curveType: 'B', curvePoints: pts.slice(1),
    slides: 1, length: Math.round(length * 100) / 100,
    hitSound: first.hitSound ?? 0,
    newCombo: !!first.newCombo,
    comboSkip: first.comboSkip ?? 0,
  };
  if (first.hitSampleRaw !== undefined) slider.hitSampleRaw = first.hitSampleRaw;
  return slider;
}

export function buildMergedSlider(_bm: Beatmap | null, sliders: HitObject[], tokenOrder: MergeToken[]): HitObject | null {
  return buildMerged(sliders, tokenOrder, true);
}

/**
 * v727: 合成排专用 — 按合成排最终令牌顺序生成滑条. 允许右键删点后某些源滑条不再贡献令牌
 * (未贡献的源滑条会一起被替换掉); 其余校验 (来源合法/点数/长度) 与 buildMergedSlider 相同.
 */
export function buildMergedSliderFromResult(sliders: HitObject[], tokenOrder: MergeToken[]): HitObject | null {
  return buildMerged(sliders, tokenOrder, false);
}
