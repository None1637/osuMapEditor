// v719: 手动指定多个滑条锚点顺序后合并的图形界面。
//  - 每个选中滑条一排; 每排令牌 = 连续同坐标控制点合成一个 (B 红锚点重复对显示为一个圆点);
//  - 令牌按固定间距横向排开, 间距/点大小可调; 颜色区分来源滑条;
//  - 空处拖动框选多个令牌 (Shift/Ctrl 加选), 拖动令牌到另一排两个点之间插入, 插入位置后的点顺延;
//  - 令牌全在同一排后启用合并, 按该排当前顺序生成 B 滑条; 空排自动消失。
// v720: 全程实时预览 — 打开窗口即按当前排顺序 (从上到下) 压平出 B 滑条预览, 多排时也显示;
//   拖动令牌/框选组时预览按当前落点 (drop) 实时插入, 松手前就能看到合并后形状。
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { store, useEditor } from '@/osu/store';
import type { HitObject } from '@/osu/parser';
import { DraggableDialog, DraftNum } from '../DraggableDialog';
import { ConversionActions, ConversionRow } from './ConversionControls';
import { useConversionPreview } from './useConversionPreview';
import { useT } from '@/i18n';
import {
  buildMergedSlider, flattenRowTokens, initialMergeRows, moveTokens, rowsWithout,
  type MergeRow, type MergeToken,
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
};
type BoxDrag = { kind: 'box'; pointerId: number; startX: number; startY: number; x: number; y: number; additive: boolean };
type DragState = TokenDrag | BoxDrag;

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
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [spacing, setSpacing] = useState(44);
  const [pointSize, setPointSize] = useState(20);
  const [drag, setDrag] = useState<DragState | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const rowH = pointSize + 26;
  const allTokens = rows.flatMap(r => r.tokens);

  const draggedIds = drag?.kind === 'tokens' && drag.moved ? drag.ids : [];
  const baseRows = draggedIds.length ? rowsWithout(rows, draggedIds) : rows;
  const computeDrop = (x: number, y: number, sourceRows: MergeRow[]) => {
    if (!sourceRows.length) return null;
    const ri = Math.max(0, Math.min(sourceRows.length - 1, Math.floor(y / rowH)));
    const target = sourceRows[ri];
    const localX = x - (LABEL_W + PAD);
    let idx = target.tokens.length;
    for (let i = 0; i < target.tokens.length; i++) {
      const cx = i * spacing + pointSize / 2;
      if (localX <= cx) { idx = i; break; }
    }
    return { rowIndex: ri, key: target.key, index: idx };
  };
  const drop = drag?.kind === 'tokens' && drag.moved ? computeDrop(drag.x, drag.y, baseRows) : null;
  const dropKey = drop?.key ?? null;
  const dropIndex = drop?.index ?? -1;
  // v720: 拖动中的预览排 = 把被拖令牌插到当前落点后的排; 其他情况就是当前排。
  // 依赖用 drag 状态对象与 drop 的原始值, 避免每次 store 预览回写都重算造成循环。
  const previewRows = useMemo(() => {
    if (drag?.kind !== 'tokens' || !drag.moved || dropKey === null || dropIndex < 0) return rows;
    return moveTokens(rows, drag.ids, dropKey, dropIndex);
  }, [rows, drag, dropKey, dropIndex]);
  const previewMerged = useMemo(
    () => (sliders.length >= 2 ? buildMergedSlider(bm, sliders, flattenRowTokens(previewRows)) : null),
    [bm, sliders, previewRows],
  );
  const merged = useMemo(
    () => (rows.length === 1 ? buildMergedSlider(bm, sliders, rows[0].tokens) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bm, sliders, rows],
  );
  // 全程预览: 多排时 previewMerged = 当前排顺序压平; 一排时与最终合并对象一致
  useConversionPreview(
    previewMerged && sliders.length ? { hideIds: sliders.map(o => o.id), objects: [previewMerged] } : null,
    [previewMerged],
  );

  const maxTokens = Math.max(1, ...baseRows.map(r => r.tokens.length));
  const contentW = Math.max(760, LABEL_W + PAD * 2 + maxTokens * spacing + pointSize);
  const contentH = Math.max(72, Math.max(rows.length, baseRows.length, 1) * rowH + 6);

  const localPoint = (clientX: number, clientY: number) => {
    const r = contentRef.current?.getBoundingClientRect();
    return r ? { x: clientX - r.left, y: clientY - r.top } : { x: 0, y: 0 };
  };

  const onTokenDown = (e: ReactPointerEvent, tok: MergeToken) => {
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
    let ids: string[];
    if (selected.has(tok.id)) ids = [...selected];
    else { ids = [tok.id]; setSelected(new Set(ids)); }
    contentRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'tokens', pointerId: e.pointerId, ids, clickedId: tok.id, startX: p.x, startY: p.y, x: p.x, y: p.y, moved: false });
  };

  const onContentDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const p = localPoint(e.clientX, e.clientY);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!additive) setSelected(new Set());
    contentRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'box', pointerId: e.pointerId, startX: p.x, startY: p.y, x: p.x, y: p.y, additive });
  };

  const onContentMove = (e: ReactPointerEvent) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    const p = localPoint(e.clientX, e.clientY);
    if (drag.kind === 'tokens') {
      const moved = drag.moved || Math.abs(p.x - drag.startX) + Math.abs(p.y - drag.startY) > 3;
      setDrag({ ...drag, x: p.x, y: p.y, moved });
    } else {
      setDrag({ ...drag, x: p.x, y: p.y });
    }
  };

  const finishDrag = (e: ReactPointerEvent) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.kind === 'box') {
      const minX = Math.min(drag.startX, drag.x), maxX = Math.max(drag.startX, drag.x);
      const minY = Math.min(drag.startY, drag.y), maxY = Math.max(drag.startY, drag.y);
      const hits: string[] = [];
      baseRows.forEach((row, ri) => {
        row.tokens.forEach((tok, ti) => {
          const cx = LABEL_W + PAD + ti * spacing + pointSize / 2;
          const cy = ri * rowH + rowH / 2;
          if (cx >= minX && cx <= maxX && cy >= minY && cy <= maxY) hits.push(tok.id);
        });
      });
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
    const remaining = rowsWithout(rows, drag.ids);
    const finalDrop = computeDrop(p.x, p.y, remaining);
    if (finalDrop) {
      setRows(prev => moveTokens(prev, drag.ids, finalDrop.key, finalDrop.index));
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

  return (
    <DraggableDialog
      title={t('convert.merge_order_title', 'Merge Sliders in Custom Anchor Order')}
      testid="mergeOrder" width={900} onClose={() => store.closeConversion()}>
      <div className="text-white/55 leading-relaxed">
        {t('convert.merge_order_hint', 'Each selected slider is one row. Drag points, or box-select several and drag them between two points of another row to insert. Every point that comes after the insertion position shifts back. When all points are in one row, merge in that order. Colors show which slider each point came from. The canvas always previews the current row order, and the drop position while dragging.')}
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
      <div className="overflow-x-auto overflow-y-visible rounded border border-white/10 bg-black/25" data-conv="merge-order-canvas">
        <div
          ref={contentRef}
          className="relative select-none touch-none"
          style={{ width: contentW, height: contentH }}
          onPointerDown={onContentDown}
          onPointerMove={onContentMove}
          onPointerUp={finishDrag}
          onPointerCancel={cancelDrag}
          data-merge-content data-merge-token-count={allTokens.length}>
          {baseRows.map((row, ri) => {
            const srcs = [...new Set(row.tokens.map(tk => tk.sourceOrder))].sort((a, b) => a - b);
            const lineLeft = LABEL_W + PAD + pointSize / 2;
            const lineRight = LABEL_W + PAD + Math.max(0, row.tokens.length - 1) * spacing + pointSize / 2;
            return (
              <div key={row.key} data-merge-row={row.key} className="absolute left-0 right-0"
                style={{ top: ri * rowH, height: rowH }}>
                <div className="absolute top-1/2 -translate-y-1/2" style={{ left: 10, width: LABEL_W - 16 }}>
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
                {row.tokens.map((tok, ti) => {
                  const isSel = selected.has(tok.id);
                  return (
                    <div
                      key={tok.id}
                      data-merge-token={tok.id}
                      data-merge-source={tok.sourceOrder}
                      data-merge-selected={isSel ? '1' : '0'}
                      title={`${t('convert.merge_order_source', 'Slider {n}', { n: tok.sourceOrder + 1 })} · (${tok.x.toFixed(1)}, ${tok.y.toFixed(1)})${tok.count > 1 ? ` · ×${tok.count}` : ''}`}
                      className={`absolute rounded-full cursor-grab active:cursor-grabbing border-2 transition-shadow ${isSel ? 'border-amber-200 shadow-[0_0_0_3px_rgba(245,166,35,0.55)] z-10' : 'border-white/70'}`}
                      style={{
                        left: LABEL_W + PAD + ti * spacing, top: (rowH - pointSize) / 2,
                        width: pointSize, height: pointSize, backgroundColor: colorOf(tok.sourceOrder),
                      }}
                      onPointerDown={e => onTokenDown(e, tok)}
                    />
                  );
                })}
              </div>
            );
          })}
          {!baseRows.length && (
            <div className="absolute inset-0 flex items-center justify-center text-white/40">
              {rows.length === 0 ? t('convert.merge_order_empty', 'No sliders to order') : ''}
            </div>
          )}
          {drop && (
            <div data-merge-drop="1" className="pointer-events-none absolute z-20 rounded bg-amber-300"
              style={{
                left: Math.max(2, LABEL_W + PAD + drop.index * spacing - (spacing - pointSize) / 2 - 1),
                top: drop.rowIndex * rowH + 4, width: 3, height: rowH - 8,
              }} />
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
      <div className="text-white/45" data-conv="merge-order-status">
        {rows.length === 1
          ? t('convert.merge_order_only_one_row', 'One row remains — ready to merge. The current order is the final anchor order.')
          : t('convert.merge_order_need_one_row', 'Drag points from the other rows into one row to enable merging. The canvas previews the current row order live.')}
        {' '}
        {t('convert.merge_order_box_hint', 'Drag on empty space to box-select several points; Shift/Ctrl+click a point to add it.')}
      </div>
      {previewMerged && (
        <div className="text-white/45" data-conv="merge-order-summary" data-merge-live={rows.length === 1 ? 'final' : 'tentative'}>
          {rows.length === 1
            ? t('convert.merge_order_summary', 'The new slider will have {n} control points and length {len} px.', {
              n: 1 + (previewMerged.curvePoints?.length ?? 0), len: (previewMerged.length ?? 0).toFixed(2),
            })
            : t('convert.merge_order_preview_summary', 'Live preview of the current row order: {n} control points, length {len} px. Only a one-row order can be applied.', {
              n: 1 + (previewMerged.curvePoints?.length ?? 0), len: (previewMerged.length ?? 0).toFixed(2),
            })}
        </div>
      )}
      {rows.length === 1 && !merged && (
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
