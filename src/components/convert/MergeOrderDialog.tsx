// v719: 手动指定多个滑条锚点顺序后合并的图形界面。
//  - 每个选中滑条一排; 每排令牌 = 连续同坐标控制点合成一个 (B 红锚点重复对显示为一个圆点);
//  - 令牌按固定间距横向排开, 间距/点大小可调; 颜色区分来源滑条;
//  - 空处拖动框选多个令牌 (Shift/Ctrl 加选), 拖动令牌到另一排两个点之间插入, 插入位置后的点顺延;
//  - 令牌全在同一排后启用合并, 按该排当前顺序生成 B 滑条; 空排自动消失。
// v720: 全程实时预览 — 打开窗口即按当前排顺序 (从上到下) 压平出 B 滑条预览, 多排时也显示;
//   拖动令牌/框选组时预览按当前落点 (drop) 实时插入, 松手前就能看到合并后形状。
// v727 (soulten 反馈):
//  - 底部新增「合成排」: 把点拖进去即是最终顺序; 合成排上右键删除点, 中键切换白锚点/红锚点;
//  - 令牌显示序号 (像 hitcircle 数字), 红锚点红边+红色小方块角标 / 白锚点白边, 可肉眼识别;
//  - 窗口内 Ctrl+Z / Ctrl+Y (以及 Electron 菜单撤销/重做) 撤销重做合成排与排间移动, 不误撤销谱面;
//  - 选中的令牌映射到编辑器对应源滑条的节点选区 (画布高亮); 单选一个点时下方空白处显示该点的
//    编号/坐标/白红锚点/来源等详细信息。
// v728:
//  - 从源排拖到合成排改为复制: 源排仍保留全部原点与序号; 合成排可继续编辑/重排, 支持复制粘贴/删除/反转;
//  - 框选拖动时实时高亮将选中的点; 框选到滚动容器边缘自动横向/纵向滚动;
//  - 点排标题可点击: 单独在画布显示该来源滑条 (合成排单独显示合成结果), 再点取消;
//  - 详情编号按逻辑锚点计算 (红锚点重复对算一个, 从 1 开始);
//  - 合成排样式与源排统一; Ctrl+C/Ctrl+V 粘贴到合成排, 按住 Ctrl 显示黄色插入条。
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { store, useEditor } from '@/osu/store';
import type { HitObject } from '@/osu/parser';
import { DraggableDialog, DraftNum } from '../DraggableDialog';
import { ConversionActions, ConversionRow } from './ConversionControls';
import { useConversionPreview } from './useConversionPreview';
import { useT } from '@/i18n';
import {
  buildMergedSlider, buildMergedSliderFromResult, flattenRowTokens, initialMergeRows, insertTokensAt, moveTokens, rowsWithout, tokenizeSlider,
  toggleMergeTokenAnchor, type MergeRow, type MergeToken,
} from '@/osu/convert/mergeOrder';

const SOURCE_COLORS = ['#4fc3f7', '#ff8a65', '#81c784', '#ba68c8', '#ffd54f', '#e57373', '#64b5f6', '#a1887f', '#4dd0e1', '#f06292'];
const colorOf = (order: number) => SOURCE_COLORS[order % SOURCE_COLORS.length];

const LABEL_W = 120;
const PAD = 18;

type TokenDrag = {
  kind: 'tokens';
  pointerId: number;
  ids: string[];
  clickedId: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
  /** true = 从合成排内部拖动 (只能在合成排内重排); false = 从源排拖动 */
  fromResult: boolean;
};
type BoxDrag = { kind: 'box'; pointerId: number; startX: number; startY: number; x: number; y: number; additive: boolean };
type DragState = TokenDrag | BoxDrag;
type DropTarget = { result: true; index: number } | { result: false; rowIndex: number; key: string; index: number };
type Draft = { rows: MergeRow[]; resultTokens: MergeToken[] };

export type MergeOrderAction = 'copy' | 'paste' | 'delete' | 'reverse';
// v727: App 的 Ctrl+Z/Ctrl+Y 与 Electron 菜单 undo/redo 在合并窗口打开时优先走窗口内历史.
// v728: 复制/粘贴/删除/反转同样走窗口内动作.
let mergeOrderHistoryBridge: { undo: () => boolean; redo: () => boolean; action: (a: MergeOrderAction) => boolean } | null = null;
export function mergeOrderHistoryStep(redo: boolean): boolean {
  if (!mergeOrderHistoryBridge) return false;
  return redo ? mergeOrderHistoryBridge.redo() : mergeOrderHistoryBridge.undo();
}
export function mergeOrderActionStep(action: MergeOrderAction): boolean {
  return mergeOrderHistoryBridge?.action(action) ?? false;
}

export function MergeOrderDialog() {
  useEditor();
  const t = useT();
  const bm = store.beatmap;
  // 打开时的源滑条固定下来 (对话框打开期间列表/顺序不随画布选区变化)
  const [sliders] = useState<HitObject[]>(() => {
    const b = store.beatmap;
    if (!b) return [];
    return b.hitObjects.filter(o => store.selected.has(o.id) && o.type === 'slider').sort((a, b2) => a.time - b2.time);
  });
  const [rows, setRows] = useState<MergeRow[]>(() => initialMergeRows(sliders));
  const [resultTokens, setResultTokens] = useState<MergeToken[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [spacing, setSpacing] = useState(44);
  const [pointSize, setPointSize] = useState(20);
  const [drag, setDrag] = useState<DragState | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [clipboard, setClipboard] = useState<MergeToken[]>([]);
  const clipboardRef = useRef<MergeToken[]>([]);
  clipboardRef.current = clipboard;
  const [ctrlDown, setCtrlDown] = useState(false);
  const [hoverLocal, setHoverLocal] = useState<{ x: number; y: number } | null>(null);
  const pointerClientRef = useRef<{ x: number; y: number } | null>(null);
  const [soloKey, setSoloKey] = useState<string | null>(null);
  const cloneSeqRef = useRef(0);
  const actionStepRef = useRef<(a: MergeOrderAction) => boolean>(() => false);

  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const resultRef = useRef(resultTokens);
  resultRef.current = resultTokens;
  const historyRef = useRef<{ past: Draft[]; future: Draft[] }>({ past: [], future: [] });

  const rowH = pointSize + 26;
  const allTokens = [...rows.flatMap(r => r.tokens), ...resultTokens];

  // ---- v727: 本地历史 (合成排/排间移动/删点/切换白红) ----
  const snapshot = (): Draft => ({ rows: rowsRef.current, resultTokens: resultRef.current });
  const applyDraft = (next: Draft) => {
    const cur = snapshot();
    if (next.rows === cur.rows && next.resultTokens === cur.resultTokens) return;
    historyRef.current.past.push(cur);
    historyRef.current.future = [];
    rowsRef.current = next.rows;
    resultRef.current = next.resultTokens;
    setRows(next.rows);
    setResultTokens(next.resultTokens);
  };
  const undoStepRef = useRef<() => boolean>(() => false);
  const redoStepRef = useRef<() => boolean>(() => false);
  const cloneTokensForResult = (tokens: MergeToken[]): MergeToken[] =>
    tokens.map(tok => ({ ...tok, id: `r${++cloneSeqRef.current}:${tok.id}` }));
  undoStepRef.current = () => {
    const h = historyRef.current;
    const prev = h.past.pop();
    if (!prev) return false;
    h.future.push(snapshot());
    rowsRef.current = prev.rows;
    resultRef.current = prev.resultTokens;
    setRows(prev.rows);
    setResultTokens(prev.resultTokens);
    setSelected(new Set());
    setDrag(null);
    return true;
  };
  redoStepRef.current = () => {
    const h = historyRef.current;
    const next = h.future.pop();
    if (!next) return false;
    h.past.push(snapshot());
    rowsRef.current = next.rows;
    resultRef.current = next.resultTokens;
    setRows(next.rows);
    setResultTokens(next.resultTokens);
    setSelected(new Set());
    setDrag(null);
    return true;
  };
  useEffect(() => {
    mergeOrderHistoryBridge = {
      undo: () => undoStepRef.current(), redo: () => redoStepRef.current(),
      action: a => actionStepRef.current(a),
    };
    return () => { mergeOrderHistoryBridge = null; };
  }, []);
  // v728: Ctrl 按住时在合成排上显示黄色粘贴插入条 (修饰键状态跟踪, 不注册为全局快捷键)
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.key === 'Control') setCtrlDown(true); };
    const up = (e: KeyboardEvent) => { if (e.key === 'Control') setCtrlDown(false); };
    const blur = () => setCtrlDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // v727: 窗口内选中的令牌 → 编辑器对应源滑条节点的选中效果 (每个令牌映射回它来自的控制点下标)
  useEffect(() => {
    const entries: [number, number][] = [];
    for (const tok of [...rowsRef.current.flatMap(r => r.tokens), ...resultRef.current]) {
      if (!selected.has(tok.id)) continue;
      const n = Math.max(1, tok.sourceCount ?? tok.count);
      for (let k = 0; k < n; k++) entries.push([tok.sourceId, tok.sourcePointIndex + k]);
    }
    store.setSelectedNodes(entries);
  }, [selected, rows, resultTokens]);
  useEffect(() => () => { store.clearNodeSelection(); }, []);

  const singleSelected = selected.size === 1 ? allTokens.find(tk => selected.has(tk.id)) ?? null : null;
  let detail: { index: number; total: number; x: number; y: number; red: boolean; count: number; sourceOrder: number } | null = null;
  if (singleSelected) {
    const src = sliders.find(o => o.id === singleSelected.sourceId);
    // v728: 详情编号按源滑条的逻辑锚点 (红锚点重复对算一个, 从 1 开始)
    const srcTokens = src ? tokenizeSlider(src, singleSelected.sourceOrder) : [];
    const logicalIdx = srcTokens.findIndex(tk => tk.sourcePointIndex === singleSelected.sourcePointIndex);
    detail = {
      index: logicalIdx >= 0 ? logicalIdx + 1 : singleSelected.sourcePointIndex + 1,
      total: Math.max(1, srcTokens.length),
      x: singleSelected.x, y: singleSelected.y, red: singleSelected.count >= 2,
      count: singleSelected.count, sourceOrder: singleSelected.sourceOrder,
    };
  }

  // ---- v727: 合成排 (始终位于源排下方, 不参与 data-merge-row 源排计数) ----
  const dragFromResult = drag?.kind === 'tokens' && drag.fromResult;
  const draggedIds = drag?.kind === 'tokens' && drag.moved ? drag.ids : [];
  const draggedSet = new Set(draggedIds);
  // v728: 从合成排拖动只影响合成排; 从源排拖动时源排去掉被拖令牌 (拖入合成排改为复制, 见 finishDrag)
  const baseRows = draggedIds.length && !dragFromResult ? rowsWithout(rows, draggedIds) : rows;
  const baseResult = draggedIds.length ? resultTokens.filter(tk => !draggedSet.has(tk.id)) : resultTokens;
  const computeDrop = (x: number, y: number, sourceRows: MergeRow[], rowTokens: MergeToken[], forceResult = false): DropTarget | null => {
    if (!sourceRows.length && !rowTokens.length) return { result: true, index: 0 };
    const localX = x - (LABEL_W + PAD);
    const tokenIndex = (tokens: MergeToken[]) => {
      for (let i = 0; i < tokens.length; i++) {
        const cx = i * spacing + pointSize / 2;
        if (localX <= cx) return i;
      }
      return tokens.length;
    };
    if (forceResult) return { result: true, index: tokenIndex(rowTokens) };
    const ri = Math.max(0, Math.floor(y / rowH));
    if (ri >= sourceRows.length) return { result: true, index: tokenIndex(rowTokens) };
    const target = sourceRows[ri];
    return { result: false, rowIndex: ri, key: target.key, index: tokenIndex(target.tokens) };
  };
  const drop = drag?.kind === 'tokens' && drag.moved ? computeDrop(drag.x, drag.y, baseRows, baseResult, drag.fromResult) : null;
  const dropIndex = drop?.index ?? -1;
  // v728: 框选拖动中实时高亮将选中的令牌 (松手前预览选区块)
  const boxHitsFor = (box: { startX: number; startY: number; x: number; y: number }) => {
    const minX = Math.min(box.startX, box.x), maxX = Math.max(box.startX, box.x);
    const minY = Math.min(box.startY, box.y), maxY = Math.max(box.startY, box.y);
    const hits = new Set<string>();
    const hitRow = (tokens: MergeToken[], rowIndex: number) => {
      tokens.forEach((tok, ti) => {
        const cx = LABEL_W + PAD + ti * spacing + pointSize / 2;
        const cy = rowIndex * rowH + rowH / 2;
        if (cx >= minX && cx <= maxX && cy >= minY && cy <= maxY) hits.add(tok.id);
      });
    };
    baseRows.forEach((row, ri) => hitRow(row.tokens, ri));
    hitRow(baseResult, baseRows.length);
    return hits;
  };
  const boxPreviewIds = drag?.kind === 'box' ? boxHitsFor(drag) : null;
  // v728: Ctrl+C / Ctrl+V 粘贴位置 (按住 Ctrl 时显示黄色插入条)
  const pasteIndex = (() => {
    if (!hoverLocal) return resultTokens.length;
    const lx = hoverLocal.x - (LABEL_W + PAD);
    for (let i = 0; i < resultTokens.length; i++) if (lx <= i * spacing + pointSize / 2) return i;
    return resultTokens.length;
  })();
  const pasteIndexRef = useRef(pasteIndex);
  pasteIndexRef.current = pasteIndex;
  const showPasteDrop = !!clipboard.length && ctrlDown && !!hoverLocal && !drag;

  // v727: 拖动中也按当前落点构建预览排/合成排 (松手前即可看到合并结果)
  const previewDraft: Draft = (() => {
    if (drag?.kind !== 'tokens' || !drag.moved || !drop) return { rows, resultTokens };
    const ids = new Set(drag.ids);
    if (drag.fromResult) {
      const moved = resultTokens.filter(tk => ids.has(tk.id));
      const remaining = resultTokens.filter(tk => !ids.has(tk.id));
      return { rows, resultTokens: insertTokensAt(remaining, moved, drop.index) };
    }
    const moved = rows.flatMap(r => r.tokens.filter(tk => ids.has(tk.id)));
    const remainingResult = resultTokens.filter(tk => !ids.has(tk.id));
    if (drop.result) {
      // v728: 拖到合成排是复制 — 源排保持原样 (预览用原令牌, 不改 id)
      return { rows, resultTokens: insertTokensAt(remainingResult, moved, drop.index) };
    }
    return { rows: moveTokens(rows, drag.ids, drop.key, drop.index), resultTokens: remainingResult };
  })();
  const previewOrder = previewDraft.resultTokens.length ? previewDraft.resultTokens : flattenRowTokens(previewDraft.rows);
  // v727: 用令牌顺序签名稳定 previewMerged 的对象身份 — 拖动中落点不变时预览对象不变,
  //   避免 useConversionPreview 每次渲染都回写 store 触发重渲染循环 (v720 同款稳定性要求).
  const previewMode = previewDraft.resultTokens.length ? 'R' : 'F';
  const previewKey = previewMode + '#' + previewOrder.map(tk => `${tk.id}@${tk.x},${tk.y}x${tk.count}`).join('|');
  const previewMerged = useMemo(
    () => {
      if (sliders.length < 2) return null;
      return previewDraft.resultTokens.length
        ? buildMergedSliderFromResult(sliders, previewOrder)
        : buildMergedSlider(bm, sliders, previewOrder);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, sliders, previewKey],
  );
  const merged = useMemo(
    () => {
      if (resultTokens.length) return buildMergedSliderFromResult(sliders, resultTokens);
      if (rows.length === 1) return buildMergedSlider(bm, sliders, rows[0].tokens);
      return null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, sliders, rows, resultTokens],
  );
  const finalReady = resultTokens.length > 0 || rows.length === 1;
  // v728: 点击排标题单独显示某条源滑条 (合成排显示合成预览); 再点取消
  const soloSlider = soloKey && soloKey !== 'result' ? sliders[Number(soloKey.slice(1))] ?? null : null;
  const previewConfig = soloSlider
    ? { hideIds: sliders.filter(o => o.id !== soloSlider.id).map(o => o.id), objects: [] }
    : previewMerged && sliders.length ? { hideIds: sliders.map(o => o.id), objects: [previewMerged] } : null;
  // 全程预览: 合成排有内容时预览合成排顺序; 否则多排压平当前排顺序; 一排时与最终合并对象一致
  useConversionPreview(
    previewConfig,
    [previewMerged, soloKey],
  );

  const maxTokens = Math.max(1, ...baseRows.map(r => r.tokens.length), baseResult.length);
  const contentW = Math.max(760, LABEL_W + PAD * 2 + maxTokens * spacing + pointSize);
  const contentH = Math.max(72, (Math.max(rows.length, baseRows.length, 1) + 1) * rowH + 6);

  const localPoint = (clientX: number, clientY: number) => {
    const r = contentRef.current?.getBoundingClientRect();
    return r ? { x: clientX - r.left, y: clientY - r.top } : { x: 0, y: 0 };
  };

  const onTokenDown = (e: ReactPointerEvent, tok: MergeToken, inResult: boolean) => {
    if (e.button === 1) {
      // v727: 中键切换白/红锚点 (只对合成排上的点生效)
      e.preventDefault();
      e.stopPropagation();
      if (!inResult) return;
      applyDraft({ rows, resultTokens: resultTokens.map(tk => (tk.id === tok.id ? toggleMergeTokenAnchor(tk) : tk)) });
      return;
    }
    if (e.button !== 0) return;
    e.stopPropagation();
    const p = localPoint(e.clientX, e.clientY);
    const toggle = e.shiftKey || e.ctrlKey || e.metaKey;
    if (toggle) {
      setSelected(prev => {
        const next = new Set(prev);
        if (next.has(tok.id)) next.delete(tok.id); else next.add(tok.id);
        return next;
      });
      return;
    }
    // v728: 混选时按被点令牌所在区域分组拖动 (合成排令牌只能在合成排内重排)
    const inOrigin = (id: string) => inResult
      ? resultTokens.some(tk => tk.id === id)
      : rows.some(r => r.tokens.some(tk => tk.id === id));
    let ids: string[];
    if (selected.has(tok.id)) ids = [...selected].filter(inOrigin);
    else { ids = [tok.id]; setSelected(new Set(ids)); }
    contentRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'tokens', pointerId: e.pointerId, ids, clickedId: tok.id, startX: p.x, startY: p.y, x: p.x, y: p.y, moved: false, fromResult: inResult });
  };

  const onTokenContextMenu = (e: ReactMouseEvent, tok: MergeToken, inResult: boolean) => {
    if (!inResult) return;
    // v727: 合成排上右键删除该点 (可撤销); v728: 多选时一起删除选中的合成排点
    e.preventDefault();
    e.stopPropagation();
    const resultIds = new Set(resultTokens.map(tk => tk.id));
    const ids = selected.has(tok.id)
      ? new Set([...selected].filter(id => resultIds.has(id)))
      : new Set([tok.id]);
    if (!ids.size) ids.add(tok.id);
    applyDraft({ rows, resultTokens: resultTokens.filter(tk => !ids.has(tk.id)) });
    setSelected(prev => { const next = new Set(prev); for (const id of ids) next.delete(id); return next; });
  };

  // ---- v728: 窗口内选择/复制/粘贴/删除/反转 ----
  const deleteSelectedResult = () => {
    const resultIds = new Set(resultTokens.map(tk => tk.id));
    const ids = [...selected].filter(id => resultIds.has(id));
    if (!ids.length) return false;
    applyDraft({ rows, resultTokens: resultTokens.filter(tk => !resultIds.has(tk.id) || !ids.includes(tk.id)) });
    setSelected(new Set());
    return true;
  };
  const copySelectedTokens = () => {
    const toks = allTokens.filter(tk => selected.has(tk.id));
    if (!toks.length) return false;
    clipboardRef.current = toks.map(tk => ({ ...tk }));
    setClipboard(clipboardRef.current);
    return true;
  };
  const pasteTokens = () => {
    if (!clipboardRef.current.length) return false;
    const copies = cloneTokensForResult(clipboardRef.current);
    applyDraft({ rows, resultTokens: insertTokensAt(resultTokens, copies, pasteIndexRef.current) });
    setSelected(new Set(copies.map(tk => tk.id)));
    return true;
  };
  const reverseSelectedTokens = () => {
    if (!selected.size) return false;
    let changed = false;
    const nextRows = rows.map(row => {
      const idxs = row.tokens.map((tk, i) => selected.has(tk.id) ? i : -1).filter(i => i >= 0);
      if (idxs.length < 2) return row;
      changed = true;
      const tokens = row.tokens.slice();
      const vals = idxs.map(i => row.tokens[i]);
      idxs.forEach((pos, k) => { tokens[pos] = vals[vals.length - 1 - k]; });
      return { ...row, tokens };
    });
    let nextResult = resultTokens;
    const ridx = resultTokens.map((tk, i) => selected.has(tk.id) ? i : -1).filter(i => i >= 0);
    if (ridx.length >= 2) {
      changed = true;
      nextResult = resultTokens.slice();
      const vals = ridx.map(i => resultTokens[i]);
      ridx.forEach((pos, k) => { nextResult[pos] = vals[vals.length - 1 - k]; });
    }
    if (!changed) return false;
    applyDraft({ rows: nextRows, resultTokens: nextResult });
    return true;
  };
  actionStepRef.current = (action) => {
    switch (action) {
      case 'copy': return copySelectedTokens();
      case 'paste': return pasteTokens();
      case 'delete': return deleteSelectedResult();
      case 'reverse': return reverseSelectedTokens();
    }
  };

  const onContentDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const p = localPoint(e.clientX, e.clientY);
    pointerClientRef.current = { x: e.clientX, y: e.clientY };
    setHoverLocal(p);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!additive) setSelected(new Set());
    contentRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'box', pointerId: e.pointerId, startX: p.x, startY: p.y, x: p.x, y: p.y, additive });
  };

  const onContentMove = (e: ReactPointerEvent) => {
    const p = localPoint(e.clientX, e.clientY);
    pointerClientRef.current = { x: e.clientX, y: e.clientY };
    setHoverLocal(p);
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.kind === 'tokens') {
      const moved = drag.moved || Math.abs(p.x - drag.startX) + Math.abs(p.y - drag.startY) > 3;
      setDrag({ ...drag, x: p.x, y: p.y, moved });
    } else {
      setDrag({ ...drag, x: p.x, y: p.y });
    }
  };
  // v728: 框选到滚动容器边缘时自动滚动 (按住不动也持续滚动), 并同步更新框选终点
  const boxPointerId = drag?.kind === 'box' ? drag.pointerId : null;
  useEffect(() => {
    if (boxPointerId === null) return;
    const timer = setInterval(() => {
      const sc = scrollRef.current;
      const p = pointerClientRef.current;
      if (!sc || !p) return;
      const r = sc.getBoundingClientRect();
      const margin = 32, step = 18;
      const dx = p.x < r.left + margin ? -step : p.x > r.right - margin ? step : 0;
      const dy = p.y < r.top + margin ? -step : p.y > r.bottom - margin ? step : 0;
      if (!dx && !dy) return;
      const beforeL = sc.scrollLeft, beforeT = sc.scrollTop;
      sc.scrollLeft += dx;
      sc.scrollTop += dy;
      if (sc.scrollLeft !== beforeL || sc.scrollTop !== beforeT) {
        const lp = localPoint(p.x, p.y);
        setDrag(d => d && d.kind === 'box' && d.pointerId === boxPointerId ? { ...d, x: lp.x, y: lp.y } : d);
      }
    }, 16);
    return () => clearInterval(timer);
  }, [boxPointerId]);

  const finishDrag = (e: ReactPointerEvent) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.kind === 'box') {
      const hits = [...boxHitsFor(drag)];
      // 普通框选在按下时已清空旧选区; Shift/Ctrl 按住时保留旧选区并加选
      setSelected(prev => (drag.additive ? new Set([...prev, ...hits]) : new Set(hits)));
      setDrag(null);
      return;
    }
    if (!drag.moved) {
      // 未移动的点击: 多选状态下收窄到被点的令牌
      setSelected(new Set([drag.clickedId]));
      setDrag(null);
      return;
    }
    // 用松开瞬间的指针位置重算目标排/插入下标, 避免最后一次移动状态尚未提交时落点偏差
    const p = localPoint(e.clientX, e.clientY);
    const ids = new Set(drag.ids);
    const movedResult = resultTokens.filter(tk => ids.has(tk.id));
    if (drag.fromResult) {
      const remaining = resultTokens.filter(tk => !ids.has(tk.id));
      const finalDrop = computeDrop(p.x, p.y, rows, remaining, true);
      if (finalDrop?.result) applyDraft({ rows, resultTokens: insertTokensAt(remaining, movedResult, finalDrop.index) });
      setDrag(null);
      return;
    }
    const movedSource = rows.flatMap(r => r.tokens.filter(tk => ids.has(tk.id)));
    const remainingRows = rowsWithout(rows, drag.ids);
    const remainingResult = resultTokens.filter(tk => !ids.has(tk.id));
    const finalDrop = computeDrop(p.x, p.y, remainingRows, remainingResult);
    if (finalDrop) {
      if (finalDrop.result) {
        // v728: 拖入合成排复制令牌 (新 id); 源排保持原样, 序号不变
        const copies = cloneTokensForResult(movedSource);
        applyDraft({ rows, resultTokens: insertTokensAt(remainingResult, copies, finalDrop.index) });
      } else {
        applyDraft({ rows: moveTokens(rows, drag.ids, finalDrop.key, finalDrop.index), resultTokens: remainingResult });
      }
      setSelected(new Set());
    }
    setDrag(null);
  };

  const cancelDrag = (e: ReactPointerEvent) => {
    if (drag && drag.pointerId === e.pointerId) setDrag(null);
  };

  const boxRect = drag?.kind === 'box'
    ? {
      left: Math.min(drag.startX, drag.x), top: Math.min(drag.startY, drag.y),
      width: Math.abs(drag.x - drag.startX), height: Math.abs(drag.y - drag.startY),
    }
    : null;
  const liveSelected = allTokens.filter(tk => selected.has(tk.id)).length;
  const ghostTok = drag?.kind === 'tokens' && drag.moved ? drag.ids[0] : null;

  if (!bm) return null;

  const renderToken = (tok: MergeToken, ti: number, inResult: boolean) => {
    const isSelectedReal = selected.has(tok.id);
    const isBoxPreview = !!boxPreviewIds?.has(tok.id);
    const isSel = isSelectedReal || isBoxPreview;
    const isRed = tok.count >= 2;
    return (
      <div
        key={tok.id}
        data-merge-token={tok.id}
        data-merge-source={tok.sourceOrder}
        data-merge-selected={isSelectedReal ? '1' : '0'}
        data-merge-box-preview={isBoxPreview ? '1' : '0'}
        data-merge-anchor={isRed ? 'red' : 'white'}
        data-merge-in-result={inResult ? '1' : '0'}
        title={`${t('convert.merge_order_source', 'Slider {n}', { n: tok.sourceOrder + 1 })} · (${tok.x.toFixed(1)}, ${tok.y.toFixed(1)}) · ${isRed ? t('convert.merge_anchor_red', 'Red anchor') : t('convert.merge_anchor_white', 'White anchor')}${tok.count > 1 ? ` · ×${tok.count}` : ''}`}
        className={`absolute flex items-center justify-center rounded-full cursor-grab active:cursor-grabbing border-2 text-[10px] font-bold leading-none text-black/85 ${isRed ? 'border-red-500' : 'border-white'} ${isSel ? 'shadow-[0_0_0_3px_rgba(245,166,35,0.55)] z-10' : ''}`}
        style={{
          left: LABEL_W + PAD + ti * spacing, top: (rowH - pointSize) / 2,
          width: pointSize, height: pointSize, backgroundColor: colorOf(tok.sourceOrder),
        }}
        onPointerDown={e => onTokenDown(e, tok, inResult)}
        onMouseDown={e => { if (e.button === 1) e.preventDefault(); }}
        onContextMenu={e => onTokenContextMenu(e, tok, inResult)}
      >
        <span className="pointer-events-none select-none" data-merge-number>{ti + 1}</span>
        {isRed && <span className="pointer-events-none absolute -top-1 -right-1 w-2 h-2 rounded-sm bg-red-500 border border-white/80" data-merge-red-badge />}
      </div>
    );
  };

  const dropTop = drop ? (drop.result ? baseRows.length * rowH : drop.rowIndex * rowH) : 0;
  const dropLeft = Math.max(2, LABEL_W + PAD + dropIndex * spacing - (spacing - pointSize) / 2 - 1);

  return (
    <DraggableDialog
      title={t('convert.merge_order_title', 'Merge Sliders in Custom Anchor Order')}
      testid="mergeOrder" width={900} onClose={() => store.closeConversion()}>
      <div className="text-white/55 leading-relaxed">
        {t('convert.merge_order_hint', 'Each selected slider is one row. Drag points, or box-select several and drag them between two points of another row to insert. Every point that comes after the insertion position shifts back. When all points are in one row, merge in that order. Colors show which slider each point came from. The canvas always previews the current row order, and the drop position while dragging. A Result row sits at the bottom: dropping points there copies them, so the source rows keep all original points and numbers; right-click deletes a point there and middle-click toggles a white/red anchor. Numbers on points show their position in the row.')}
      </div>
      <div className="flex items-center gap-5 flex-wrap">
        <ConversionRow label={t('convert.merge_order_spacing', 'Spacing')} labelClass="w-20">
          <DraftNum value={spacing} testid="merge-spacing" min={20} max={140} step={2} set={v => setSpacing(Math.round(v))} />
          <span className="text-white/35">20–140 px</span>
        </ConversionRow>
        <ConversionRow label={t('convert.merge_order_point_size', 'Point size')} labelClass="w-24">
          <DraftNum value={pointSize} testid="merge-point-size" min={10} max={44} step={2} set={v => setPointSize(Math.round(v))} />
          <span className="text-white/35">10–44 px</span>
        </ConversionRow>
      </div>
      <div className="flex items-center justify-between text-white/60">
        <span data-conv="merge-selected-count">{t('convert.merge_order_selected', '{n} points selected', { n: liveSelected })}</span>
        <span data-conv="merge-row-count">{t('convert.merge_order_rows_left', '{n} rows left', { n: rows.length })}</span>
      </div>
      <div ref={scrollRef} className="overflow-x-auto overflow-y-visible rounded border border-white/10 bg-black/25" data-conv="merge-order-canvas">
        <div
          ref={contentRef}
          className="relative select-none touch-none"
          style={{ width: contentW, height: contentH }}
          onPointerDown={onContentDown}
          onPointerMove={onContentMove}
          onPointerUp={finishDrag}
          onPointerCancel={cancelDrag}
          onPointerLeave={() => { if (!drag) { setHoverLocal(null); pointerClientRef.current = null; } }}
          data-merge-content data-merge-token-count={allTokens.length}>
          {baseRows.map((row, ri) => {
            const srcs = [...new Set(row.tokens.map(tk => tk.sourceOrder))].sort((a, b) => a - b);
            const lineLeft = LABEL_W + PAD + pointSize / 2;
            const lineRight = LABEL_W + PAD + Math.max(0, row.tokens.length - 1) * spacing + pointSize / 2;
            return (
              <div key={row.key} data-merge-row={row.key} className="absolute left-0 right-0"
                style={{ top: ri * rowH, height: rowH }}>
                <div className={`absolute top-1/2 -translate-y-1/2 cursor-pointer rounded px-1 -mx-1 hover:bg-white/5 ${soloKey === row.key ? 'ring-1 ring-sky-300/70' : ''}`}
                  style={{ left: 10, width: LABEL_W - 16 }}
                  data-merge-solo-row={row.key} data-merge-solo={soloKey === row.key ? '1' : '0'}
                  title={t('convert.merge_solo_tip', 'Click to show only this slider (click again to cancel)')}
                  onPointerDown={e => e.stopPropagation()}
                  onClick={() => setSoloKey(k => k === row.key ? null : row.key)}>
                  <div className="text-white/60" data-merge-row-label>{t('convert.merge_order_row', 'Row {n}', { n: ri + 1 })}</div>
                  <div className="flex items-center gap-1 mt-0.5">
                    {srcs.map(s => (
                      <span key={s} className="inline-block w-2.5 h-2.5 rounded-full"
                        style={{ background: colorOf(s) }}
                        title={t('convert.merge_order_source', 'Slider {n}', { n: s + 1 })} />
                    ))}
                  </div>
                </div>
                {row.tokens.length > 1 && (
                  <div className="absolute h-px bg-white/15" style={{ left: lineLeft, top: rowH / 2, width: Math.max(0, lineRight - lineLeft) }} />
                )}
                {row.tokens.map((tok, ti) => renderToken(tok, ti, false))}
              </div>
            );
          })}
          {/* v727: 合成排 — 最终锚点顺序的编辑区 */}
          <div data-merge-result-row="1" className="absolute left-0 right-0 border-t border-white/10 bg-white/[0.025]"
            style={{ top: baseRows.length * rowH, height: rowH }}>
            <div className={`absolute top-1/2 -translate-y-1/2 cursor-pointer rounded px-1 -mx-1 hover:bg-white/5 ${soloKey === 'result' ? 'ring-1 ring-sky-300/70' : ''}`}
              style={{ left: 10, width: LABEL_W - 16 }}
              data-merge-solo-row="result" data-merge-solo={soloKey === 'result' ? '1' : '0'}
              title={t('convert.merge_solo_tip', 'Click to show only this slider (click again to cancel)')}
              onPointerDown={e => e.stopPropagation()}
              onClick={() => setSoloKey(k => k === 'result' ? null : 'result')}>
              <div className="text-white/70 font-medium" data-merge-result-label>{t('convert.merge_result_row', 'Result row')}</div>
              <div className="text-white/35 text-[10px]">{baseResult.length ? t('convert.merge_result_count', '{n} points', { n: baseResult.length }) : t('convert.merge_result_empty_short', 'Drop points here')}</div>
            </div>
            {baseResult.length > 1 && (
              <div className="absolute h-px bg-white/15" style={{
                left: LABEL_W + PAD + pointSize / 2, top: rowH / 2,
                width: Math.max(0, LABEL_W + PAD + (baseResult.length - 1) * spacing + pointSize / 2 - (LABEL_W + PAD + pointSize / 2)),
              }} />
            )}
            {!baseResult.length && (
              <div className="absolute top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" data-merge-result-hint
                style={{ left: LABEL_W + PAD }}>
                {t('convert.merge_result_empty', 'Drag points here to build the result order (drops copy; source rows keep the originals). Right-click deletes a point; middle-click toggles white/red anchor.')}
              </div>
            )}
            {baseResult.map((tok, ti) => renderToken(tok, ti, true))}
          </div>
          {!baseRows.length && !baseResult.length && (
            <div className="absolute inset-0 flex items-center justify-center text-white/40">
              {rows.length === 0 ? t('convert.merge_order_empty', 'No sliders to order') : ''}
            </div>
          )}
          {drop && (
            <div data-merge-drop="1" className="pointer-events-none absolute z-20 rounded bg-amber-300"
              style={{ left: dropLeft, top: dropTop + 4, width: 3, height: rowH - 8 }} />
          )}
          {showPasteDrop && (
            <div data-merge-paste-drop="1" className="pointer-events-none absolute z-20 rounded bg-yellow-300"
              style={{ left: Math.max(2, LABEL_W + PAD + pasteIndex * spacing - (spacing - pointSize) / 2 - 1), top: rows.length * rowH + 4, width: 3, height: rowH - 8 }} />
          )}
          {boxRect && (
            <div className="pointer-events-none absolute z-20 border border-sky-300 bg-sky-300/10"
              style={{ left: boxRect.left, top: boxRect.top, width: boxRect.width, height: boxRect.height }} data-merge-box="1" />
          )}
          {drag?.kind === 'tokens' && drag.moved && ghostTok && (
            <div className="pointer-events-none absolute z-30 flex items-center justify-center rounded-full border-2 border-white text-[10px] font-bold text-black"
              data-merge-ghost="1"
              style={{
                left: drag.x - pointSize / 2, top: drag.y - pointSize / 2, width: pointSize, height: pointSize,
                backgroundColor: colorOf(allTokens.find(tk => tk.id === ghostTok)?.sourceOrder ?? 0),
              }}>
              {drag.ids.length > 1 ? drag.ids.length : ''}
            </div>
          )}
        </div>
      </div>
      {detail ? (
        <div className="font-mono text-white/70 leading-5" data-conv="merge-token-detail">
          <div data-conv="merge-token-detail-title">{t('timeline.hover_node', 'Slider Point #{i}/{n}', { i: detail.index, n: detail.total })}</div>
          <div data-conv="merge-token-detail-xy">x:{Math.round(detail.x)} y:{Math.round(detail.y)}</div>
          <div data-conv="merge-token-detail-anchor">
            {t('convert.merge_token_detail', 'Slider {s} · {anchor} · {count} point(s)', {
              s: detail.sourceOrder + 1,
              anchor: detail.red ? t('convert.merge_anchor_red', 'Red anchor') : t('convert.merge_anchor_white', 'White anchor'),
              count: detail.count,
            })}
          </div>
        </div>
      ) : (
        <div className="text-white/30" data-conv="merge-token-detail-empty">
          {t('convert.merge_order_select_hint', 'Click a point to see its slider point details here.')}
        </div>
      )}
      <div className="text-white/45" data-conv="merge-order-status">
        {resultTokens.length
          ? t('convert.merge_result_status', 'Result row: {n} points. Drag more points in, right-click to delete a point, or middle-click to toggle white/red anchor.', { n: resultTokens.length })
          : rows.length === 1
            ? t('convert.merge_order_only_one_row', 'One row remains — ready to merge. The current order is the final anchor order.')
            : t('convert.merge_order_need_one_row', 'Drag points from the other rows into one row to enable merging. The canvas previews the current row order live.')}
        {' '}
        {t('convert.merge_order_box_hint', 'Drag on empty space to box-select several points; Shift/Ctrl+click a point to add it.')}
        {' '}
        {t('convert.merge_order_undo_hint', 'Ctrl+Z / Ctrl+Y undo and redo; Ctrl+C / Ctrl+V copy and paste into the result row; Delete or right-click removes selected points; Ctrl+G reverses the selected group.')}
      </div>
      {previewMerged && (
        <div className="text-white/45" data-conv="merge-order-summary" data-merge-live={finalReady ? 'final' : 'tentative'}>
          {finalReady
            ? t('convert.merge_order_summary', 'The new slider will have {n} control points and length {len} px.', {
              n: 1 + (previewMerged.curvePoints?.length ?? 0), len: (previewMerged.length ?? 0).toFixed(2),
            })
            : t('convert.merge_order_preview_summary', 'Live preview of the current row order: {n} control points, length {len} px. Only a one-row order can be applied.', {
              n: 1 + (previewMerged.curvePoints?.length ?? 0), len: (previewMerged.length ?? 0).toFixed(2),
            })}
        </div>
      )}
      {finalReady && !merged && (
        <div className="text-red-300" data-conv="merge-order-invalid">{t('convert.merge_order_invalid', 'The merged path is invalid (too few control points or zero length)')}</div>
      )}
      <ConversionActions
        applyKey="convert.merge_order_apply"
        applyText={t('convert.merge_order_apply', 'Merge in This Order')}
        onApply={() => { if (merged) store.applyConversion(sliders.map(o => o.id), [merged]); }}
        disabled={!merged} />
    </DraggableDialog>
  );
}
