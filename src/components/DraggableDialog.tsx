// 可拖动的参数窗口 (F1-F4 转换功能共用): 标题栏拖拽移动, 右上角关闭
// v85: 打开时显示在视口正中央 (挂载后按实测宽高居中一次, 之后拖拽不再复位)
// v249: 抗全局缩放 — 分辨率缩小 (v217 zoom<1) 时窗口保持自然大小, 仅视口比窗口自然尺寸
//   还小才等比缩小容纳 (dialogFit)。自身 zoom c = fit/z; 定位 pos 用视觉 px,
//   left = pos/fit (Chromium 中 left/top 与宽高一样被 祖先zoom×自身zoom 连乘)。
// v478: 顶栏避让 (标题栏/关闭钮不进入菜单栏+页签栏区域, 打开居中区与拖拽钳制都含下界)
//   + 内容过高时内容区滚动 (maxHeight/overflow-y), 不再只靠整窗缩小 (英文长文本字号可读性)
import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type PointerEvent } from 'react';
import { X } from 'lucide-react'; // v181: 关闭按钮 emoji ✕ → lucide
import { dialogFit, useUiZoom } from '../osu/uiZoom';
import { editorPrefs } from '../osu/editorPrefs'; // v381: 拖动调值总开关
import { beginUiLayoutGesture, endUiLayoutGesture, getUiOverride, setUiOverride, useUiLayout } from '../osu/uiLayout'; // v525/v538
import { useT } from '../i18n';
import { UiAutoControl, UiAutoIcon, UiAutoText, UiScope } from './uiLayout/UiControl'; // v532

/** 居中落点 (纯函数): 视口 (vw,vh) 内放 (w,h) 窗口的左上角, 负值钳 0 */
export function dialogCenterPos(vw: number, vh: number, w: number, h: number) {
  return { x: Math.max(0, Math.round((vw - w) / 2)), y: Math.max(0, Math.round((vh - h) / 2)) };
}

/** v478: 顶部 UI (菜单栏+页签栏, App.tsx data-app-chrome) 底沿 (视觉 px) — 对话框标题栏避让的下界 */
function chromeBottom(): number {
  const el = document.querySelector('[data-app-chrome]');
  return el ? Math.round(el.getBoundingClientRect().bottom) : 0;
}

export function DraggableDialog({ title, onClose, children, width = 300, testid }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  testid?: string;
}) {
  const z = useUiZoom();
  const t = useT();
  useUiLayout();
  const dialogOverride = testid ? getUiOverride(`dialog.${testid}`) : {};
  const layout = dialogOverride.layout;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() =>
    layout?.x !== undefined && layout.y !== undefined ? { x: layout.x, y: layout.y } : null); // v249: 视觉 px
  const posRef = useRef(pos);
  useEffect(() => { posRef.current = pos; }, [pos]);
  const [fit, setFit] = useState(1); // v249: 视口容纳系数 (1 = 自然大小)
  // v478: 内容区滚动上限 (布局 px) — 英文等长文本使窗口自然高超过视口时, 内容滚动而非整窗缩小
  //   (soulten: 英文界面窗口字太小 + 标题栏被顶到窗口顶部与页签栏重叠); fit 仍管宽度容纳
  const [contentMaxH, setContentMaxH] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ dx: number; dy: number; moved: boolean } | null>(null);
  const resizeRef = useRef<{ x: number; y: number; width: number; height: number; px: number; py: number; left: boolean; top: boolean } | null>(null);
  const resolvedWidth = layout?.width ?? width;
  const resolvedHeight = layout?.height;
  const c = fit / z; // 自身反缩放系数; 视觉 = 布局 × z × c = 布局 × fit

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const chrome = chromeBottom();
    const r = el.getBoundingClientRect(); // 视觉 px = 布局 × fit
    const f = dialogFit(r.width / fit, r.height / fit, window.innerWidth, window.innerHeight);
    if (Math.abs(f - fit) > 0.001) { setFit(f); return; } // fit 变化后下轮再定位 (视觉尺寸随之变)
    // v478: 内容上限 = 视口 - 顶栏 - 边距 - 标题栏 (视觉 px) / fit → 布局 px; 封顶后下轮重测收敛
    const titleH = titleRef.current?.getBoundingClientRect().height ?? 0;
    const viewportMh = Math.max(80, Math.round((window.innerHeight - chrome - 8 - titleH) / fit));
    const mh = resolvedHeight === undefined ? viewportMh : Math.min(viewportMh, Math.max(40, Math.round(resolvedHeight - titleH / fit)));
    if (contentMaxH === null || Math.abs(contentMaxH - mh) > 1) { setContentMaxH(mh); return; }
    // v525: 导入配置/属性面板的外部位置变化也实时应用
    // v699: 先钳到视口再写 pos — 旧逻辑先 setPos(layout 原坐标)，下一轮又因 pos 超视口 setPos(clamped)，
    //   两个分支来回 setPos → React #185 Maximum update depth exceeded → 整页白屏。
    //   旧布局/恢复自定义布局里的弹窗位置若超出当前窗口 (分辨率变化/旧保存坐标) 打开该弹窗就触发；
    //   现在 layout 只是目标，写入的 pos 一定是钳制后的值，下一轮 pos 已等于 clamp(layout) 时不再 setPos。
    if (layout?.x !== undefined && layout.y !== undefined && !dragRef.current) {
      const lx = Math.max(0, Math.min(layout.x, window.innerWidth - r.width));
      const ly = Math.max(chrome, Math.min(layout.y, window.innerHeight - r.height));
      if (!pos || Math.abs(lx - pos.x) > 0.5 || Math.abs(ly - pos.y) > 0.5) { setPos({ x: lx, y: ly }); return; }
    } else if (pos === null) {
      // v478: 居中区域 = 顶栏之下 (原为全视口, 窗口过高时标题栏会顶进页签栏行)
      const p = dialogCenterPos(window.innerWidth, window.innerHeight - chrome, r.width, r.height);
      setPos({ x: p.x, y: chrome + p.y });
    } else {
      // 窗口 resize 后钳回视口内 (拖过的位置不再复位, 只保证不丢到屏外); v478: y 下界 = 顶栏底沿
      const cx = Math.max(0, Math.min(pos.x, window.innerWidth - r.width));
      const cy = Math.max(chrome, Math.min(pos.y, window.innerHeight - r.height));
      if (Math.abs(cx - pos.x) > 0.5 || Math.abs(cy - pos.y) > 0.5) setPos({ x: cx, y: cy });
    }
  }, [children, contentMaxH, fit, layout?.x, layout?.y, pos, resolvedHeight, resolvedWidth]);

  const onPointerDown = (e: PointerEvent) => {
    if (!pos) return;
    beginUiLayoutGesture();
    dragRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (d) {
      d.moved = true;
      setPos({ x: Math.max(0, e.clientX - d.dx), y: Math.max(chromeBottom(), e.clientY - d.dy) }); // v478: y 下界顶栏避让
    }
  };
  const onPointerUp = () => {
    const d = dragRef.current;
    if (d?.moved && testid && posRef.current) setUiOverride(`dialog.${testid}`, { layout: { x: posRef.current.x, y: posRef.current.y } });
    dragRef.current = null;
    endUiLayoutGesture();
  };

  // v525: 八向缩放手柄; 起始快照计算目标尺寸, 左/上拖移同步移动窗口保持对边固定
  const onResizeDown = (e: PointerEvent, left: boolean, top: boolean) => {
    if (!pos || !boxRef.current) return;
    e.preventDefault(); e.stopPropagation();
    beginUiLayoutGesture();
    const r = boxRef.current.getBoundingClientRect();
    resizeRef.current = { x: e.clientX, y: e.clientY, width: r.width / fit, height: r.height / fit, px: pos.x, py: pos.y, left, top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onResizeMove = (e: PointerEvent) => {
    const d = resizeRef.current;
    if (!d || !testid) return;
    const dx = (e.clientX - d.x) / fit, dy = (e.clientY - d.y) / fit;
    const w = Math.max(160, d.width + (d.left ? -dx : dx)), h = Math.max(80, d.height + (d.top ? -dy : dy));
    const x = d.px + (d.left ? d.width - w : 0) * fit, y = d.py + (d.top ? d.height - h : 0) * fit;
    if (d.left || d.top) setPos({ x, y });
    setUiOverride(`dialog.${testid}`, { layout: { width: w, height: h, ...(d.left ? { x } : {}), ...(d.top ? { y } : {}) } });
  };
  const onResizeUp = () => { resizeRef.current = null; endUiLayoutGesture(); };

  return (
    <UiScope id={`dialog.${testid ?? 'untitled'}`}><div ref={boxRef} className="fixed z-40 rounded-lg border border-white/20 bg-[#1b1b24] shadow-2xl text-xs text-white/85 flex flex-col overflow-hidden"
      style={{ left: pos ? pos.x / fit : -9999, top: pos ? pos.y / fit : -9999, width: resolvedWidth, height: resolvedHeight, zoom: c, '--fs-comp': 1, '--ui-zoom': 1 } as CSSProperties}
      data-dialog={testid} data-ui-id={testid ? `dialog.${testid}` : undefined} hidden={dialogOverride.visible === false}
      data-ui-editor={testid === 'ui-layout-editor' ? true : undefined}
      inert={dialogOverride.enabled === false ? true : undefined}>{/* v339/v525: 反缩放 + 布局/显示/启用覆盖 */}
      <div ref={titleRef} className="flex items-center justify-between px-3 py-2 rounded-t-lg bg-[#252532] cursor-move select-none font-bold text-white/90"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
        <UiAutoControl localId="title" kind="panel"><span><UiAutoText localId="title">{title}</UiAutoText></span></UiAutoControl>
        <UiAutoControl localId="close" kind="button" defaultIcon="lucide:X"><button onClick={onClose} className="px-1.5 rounded hover:bg-white/15 text-white/60 hover:text-white flex items-center" title={t('dialog.close_no_apply', 'Close (without applying)')}><UiAutoIcon localId="close"><X className="w-3.5 h-3.5" /></UiAutoIcon></button></UiAutoControl>
      </div>
      <div className="p-3 space-y-2 rounded-b-lg min-h-0" style={contentMaxH !== null ? { maxHeight: contentMaxH, overflowY: 'auto' } : undefined}>{children}</div>
      {/* v525: 八向边缘/角缩放 */}
      {([
        ['left', true, false, 'left-0 top-0 bottom-0 w-1.5 cursor-w-resize'],
        ['right', false, false, 'right-0 top-0 bottom-0 w-1.5 cursor-e-resize'],
        ['top', false, true, 'left-0 right-0 top-0 h-1.5 cursor-n-resize'],
        ['bottom', false, false, 'left-0 right-0 bottom-0 h-1.5 cursor-s-resize'],
        ['tl', true, true, 'left-0 top-0 w-2.5 h-2.5 cursor-nwse-resize'],
        ['tr', false, true, 'right-0 top-0 w-2.5 h-2.5 cursor-nesw-resize'],
        ['bl', true, false, 'left-0 bottom-0 w-2.5 h-2.5 cursor-nesw-resize'],
        ['br', false, false, 'right-0 bottom-0 w-2.5 h-2.5 cursor-nwse-resize'],
      ] as const).map(([name, left, top, cls]) => (
        <div key={name} data-dialog-resize={name} className={`absolute z-20 ${cls}`}
          onPointerDown={e => onResizeDown(e, left, top)} onPointerMove={onResizeMove} onPointerUp={onResizeUp} />
      ))}
    </div></UiScope>
  );
}

/** v533: 弹窗文本按钮的紧凑适配器; uiId 在所属窗口作用域内永久唯一 */
export function DialogButton({ uiId, textKey = '', children, ...props }: {
  uiId: string; textKey?: string; children: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <UiAutoControl localId={uiId} kind="button" defaultTextKey={textKey}><button {...props}>
    <UiAutoText localId={uiId} textKey={textKey}>{children}</UiAutoText>
  </button></UiAutoControl>;
}

/** 转换参数持久化 (localStorage, 记录上次设置) */
export function loadParams<T>(key: string, defaults: T): T {
  try {
    const raw = localStorage.getItem('osu-editor:conv:' + key);
    if (raw) return { ...defaults, ...JSON.parse(raw) };
  } catch { /* 损坏则回退默认 */ }
  return { ...defaults };
}
export function saveParams<T>(key: string, v: T) {
  try { localStorage.setItem('osu-editor:conv:' + key, JSON.stringify(v)); } catch { /* 配额满忽略 */ }
}

/** v242: 窗口关闭 (组件卸载) 时保存参数 — 应用/取消/右上角关窗统一覆盖, 不再只在点「应用」时保存;
 *  ref 跟随最新值, 卸载 cleanup 落盘 (应用按钮的即时 saveParams 保留, 双写无害) */
export function useSaveParamsOnClose<T>(key: string, v: T) {
  const ref = useRef(v);
  ref.current = v;
  useEffect(() => () => saveParams(key, ref.current), [key]);
}

/** v40: 数字输入 (草稿态) — 聚焦期间保留原始文本, 全选重打不被 clamp/格式化打断;
 *  每次击键仍实时 set (驱动预览), 失焦回显最终值 */
/** v258: Adobe 式拖动调值 — 按住输入框水平拖动改数值 (v269: 默认 5px = 1 step, 原 1px 太敏感;
 *  Shift ×10, Alt ×0.1); 超过 3px 阈值才进入拖动 (不影响点击聚焦/正常选字), 拖动期间阻止文本选择;
 *  v381: 可全局关闭 (editorPrefs.dragAdjustNumbers, 关 = 按下不进入拖动调值; v386: 开关挪到菜单栏「设置」菜单) */
/** v276: 已聚焦的输入框内按下拖动 = 原生文本框选, 不触发调值 (用户反馈「框选输入框中数字时
 *  不要触发左右拖动数值」); 调值只在未聚焦的输入框上按下拖动 (= 点击即聚焦的那次交互) */
export function DraftNum({ value, set, testid, min, max, step = 1, digits, w = 'w-20', allowNaN = false, uiId, autoFocusSelect = false }: {
  value: number; set: (v: number) => void; testid: string; min?: number; max?: number; step?: number;
  digits?: number; // v367: 非草稿态显示小数位 (缩放类框 3 位, 如 0.590; 缺省 = 原始值字符串)
  w?: string; // v489: 宽度类 (默认 w-20; 拍数分子等小框传 w-10)
  allowNaN?: boolean; // v517: 仅 BPM/SV 等显式允许的输入框接受字面量 NaN
  uiId?: string; // v533: 动态规则用 UID; 缺省沿用测试 ID
  autoFocusSelect?: boolean; // v683: 挂载后聚焦, 待 onFocus 草稿文本就绪后全选一次
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const dragRef = useRef<{ x0: number; v0: number; active: boolean } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const autoSelectPending = useRef(autoFocusSelect);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const numericValue = Number.isFinite(value) ? value : (min ?? 0); // v517: NaN 时滚轮/拖动可回到数值
  // 按 step 的小数位取整, 避免 0.1 步进累出 0.30000000004
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const round = (v: number) => { const p = 10 ** decimals; return Math.round(v * p) / p; };
  useEffect(() => {
    if (!autoFocusSelect) return;
    autoSelectPending.current = true;
    inputRef.current?.focus();
  }, [autoFocusSelect]);
  useEffect(() => {
    const el = inputRef.current;
    if (!autoFocusSelect || !autoSelectPending.current || draft === null || !el || document.activeElement !== el) return;
    autoSelectPending.current = false;
    el.select(); // v683: 必须等 onFocus 的 setDraft 重渲染完成, 否则第一次键入前选区会塌缩
  }, [autoFocusSelect, draft]);
  // v304: F06 — 悬停滚轮直接调值 (勿需聚焦; 上滚 +step 下滚 -step, Shift ×10 / Alt ×0.1 与拖动调值同款);
  // React onWheel 是 passive 无法 preventDefault (页面会跟着滚), 故挂原生非 passive 监听; 每帧重挂保持闭包新鲜
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      const base = draft !== null ? parseFloat(draft) : numericValue;
      const v = clamp(round((isNaN(base) ? numericValue : base) + (e.deltaY < 0 ? 1 : -1) * step * mult));
      setDraft(String(v)); // 聚焦态显示走 draft, 滚轮同步刷新
      set(v);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });
  return (
    <UiAutoControl localId={`input.${uiId ?? testid}`}><input ref={inputRef} type={allowNaN || autoFocusSelect ? 'text' : 'number'} inputMode={autoFocusSelect ? 'decimal' : undefined} value={draft ?? (digits !== undefined ? value.toFixed(digits) : value)} min={min} max={max} step={step} data-conv={testid}
      onFocus={() => setDraft(String(value))}
      onChange={e => {
        const raw = e.target.value;
        setDraft(raw);
        if (allowNaN && raw.trim().toLowerCase() === 'nan') { set(NaN); return; } // v517: 显式 token, 空串仍不提交
        const v = parseFloat(raw);
        if (!isNaN(v)) set(clamp(v));
      }}
      onBlur={() => setDraft(null)}
      onPointerDown={e => {
        if (e.button !== 0) return;
        if (!editorPrefs.dragAdjustNumbers) return; // v381: 设置里关掉拖动调值 — 拖动不改值 (滚轮/键入保留)
        if (document.activeElement === e.currentTarget) return; // v276: 已聚焦 → 拖动留给文本框选
        dragRef.current = { x0: e.clientX, v0: numericValue, active: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const d = dragRef.current;
        if (!d || !(e.buttons & 1)) return;
        const dx = e.clientX - d.x0;
        if (!d.active) {
          if (Math.abs(dx) < 3) return;
          d.active = true;
          e.currentTarget.style.cursor = 'ew-resize';
        }
        e.preventDefault(); // 拖动期间不做文本选择
        const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
        const v = clamp(round(d.v0 + (dx / 5) * step * mult)); // v269: 5px = 1 step (原 1px 太敏感)
        setDraft(String(v)); // 聚焦态显示走 draft, 拖动时同步刷新
        set(v);
      }}
      onPointerUp={e => {
        const d = dragRef.current;
        dragRef.current = null;
        if (d?.active) {
          e.currentTarget.style.cursor = '';
          setDraft(null);
          e.currentTarget.blur(); // 拖动结束退出草稿态, 回显最终值
        }
      }}
      className={`${w} bg-black/40 border border-white/15 rounded px-1 py-0.5 text-white`} /></UiAutoControl>
  );
}

/** v389: 滑条右侧百分比数值 — 平时显示「n%」, 点击变输入框直接打数字 (soulten: 音量窗口最右边 % 数应可输入);
 *  键入实时生效 (0..100 取整钳制), Enter/失焦关闭, Esc 恢复编辑前的值;
 *  滚轮调值由 v388 全局 numberWheel 覆盖 (input[type=number]) */
export function ClickPct({ value, set, testid }: { value: number; set: (v: number) => void; testid: string }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const origRef = useRef(value);
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  if (!editing)
    return <UiAutoControl localId={`percent.${testid}`} kind="button"><button type="button" data-pct-display={testid}
      onClick={() => { origRef.current = value; setEditing(true); }}
      title={t('panels.pct_click_edit', 'Click to type a value')}
      className="w-10 shrink-0 text-right text-xs text-white/70 tabular-nums rounded hover:bg-white/10 hover:text-white cursor-text">{value}%</button></UiAutoControl>;
  return <UiAutoControl localId={`percent.${testid}`}><input type="number" min={0} max={100} step={1} autoFocus data-pct-input={testid}
    defaultValue={value}
    onFocus={e => e.target.select()}
    onChange={e => { const v = parseInt(e.target.value); if (!isNaN(v)) set(clamp(v)); }}
    onBlur={() => setEditing(false)}
    onKeyDown={e => {
      if (e.key === 'Enter') e.currentTarget.blur();
      if (e.key === 'Escape') { set(origRef.current); setEditing(false); } // 恢复编辑前的值
    }}
    className="w-10 shrink-0 bg-black/40 border border-white/15 rounded px-0.5 text-right text-xs text-white" /></UiAutoControl>;
}
