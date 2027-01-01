// v728: 滑条逻辑锚点编号 — 连续同坐标控制点 (红锚点重复对) 算同一个锚点, 编号从 1 开始.
// 用于合并窗口的滑条点详情与编辑器底部节点信息面板, 避免显示原始控制点下标 (红锚点被算两次).
import type { Vec2 } from './parser';

/** 控制点列 -> 逻辑锚点组 (每组为同坐标的连续下标; 头下标 0 单独成组) */
export function logicalAnchorGroups(pts: Vec2[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < pts.length; i++) {
    if (i > 0 && pts[i].x === pts[i - 1].x && pts[i].y === pts[i - 1].y) out[out.length - 1].push(i);
    else out.push([i]);
  }
  return out;
}

/** 原始控制点下标 -> 逻辑锚点 { index: 1 起, total: 逻辑锚点总数 }; 无效下标返回 null */
export function logicalAnchorAt(pts: Vec2[], rawIndex: number): { index: number; total: number } | null {
  if (rawIndex < 0 || rawIndex >= pts.length) return null;
  const groups = logicalAnchorGroups(pts);
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].includes(rawIndex)) return { index: i + 1, total: groups.length };
  }
  return null;
}

/** 逻辑编号 (1 起) -> 该锚点的全部原始控制点下标; 越界返回 null */
export function anchorGroupAt(pts: Vec2[], logicalIndex: number): number[] | null {
  return logicalAnchorGroups(pts)[logicalIndex - 1] ?? null;
}
