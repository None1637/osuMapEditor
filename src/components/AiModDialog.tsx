// v716: AiMod 独立浮动窗口 (stable AiMod 风格): 分类标签 + 问题列表 + 时间跳转
// 从 File > Open AiMod 打开; 可拖动/缩放, 不遮挡编辑器操作; 点击时间跳转并选中对应物件。
import { useEffect, useState } from 'react';
import { CircleX, Info, RefreshCw, TriangleAlert } from 'lucide-react';
import { store, useEditor } from '@/osu/store';
import { buildAiModReport, formatAiModTime, type AiModCategory, type AiModReport } from '@/osu/aiMod';
import { DraggableDialog } from './DraggableDialog';
import { UiAutoControl } from './uiLayout/UiControl';
import { useT } from '@/i18n';

type Tab = 'all' | AiModCategory;

const TABS: { id: Tab; labelKey: string; label: string }[] = [
  { id: 'all', labelKey: 'aiMod.tab_all', label: 'All' },
  { id: 'compose', labelKey: 'aiMod.tab_compose', label: 'Compose' },
  { id: 'design', labelKey: 'aiMod.tab_design', label: 'Design' },
  { id: 'timing', labelKey: 'aiMod.tab_timing', label: 'Timing' },
  { id: 'meta', labelKey: 'aiMod.tab_meta', label: 'Meta' },
  { id: 'mapset', labelKey: 'aiMod.tab_mapset', label: 'Mapset' },
];

export function AiModDialog() {
  const t = useT();
  useEditor();
  const bm = store.beatmap;
  const beatSnap = store.beatSnap;
  const audioMs = store.songLength();
  const [tab, setTab] = useState<Tab>('all');
  const [report, setReport] = useState<AiModReport | null>(() =>
    bm ? buildAiModReport(bm, beatSnap, audioMs) : null);

  // 换谱或切换节拍细分时自动重算; 普通编辑后由「刷新」按钮重算
  useEffect(() => {
    setReport(bm ? buildAiModReport(bm, store.beatSnap, store.songLength()) : null);
  }, [bm, beatSnap, audioMs]);

  const refresh = () => {
    setReport(bm ? buildAiModReport(bm, store.beatSnap, store.songLength()) : null);
  };
  const allIssues = report?.issues ?? [];
  const show = tab === 'all' ? allIssues : allIssues.filter(i => i.category === tab);
  const countOf = (id: Tab) => report ? (id === 'all' ? report.counts.all : report.counts[id]) : 0;

  return (
    <DraggableDialog title={t('aiMod.title', 'AiMod')} testid="aimod" width={620} onClose={() => store.setAiModOpen(false)}>
      <div className="space-y-2" data-aimod="1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white/90 truncate" data-aimod-difficulty>
              {t('aiMod.difficulty', 'Difficulty: {name}', { name: bm?.metadata?.version || '—' })}
            </div>
            <div className="mt-1 flex items-center gap-3 text-[11px]">
              <span className="text-amber-300" data-aimod-warnings>{t('aiMod.warnings', 'Warnings: {n}', { n: report?.warnings ?? 0 })}</span>
              <span className="text-rose-300" data-aimod-errors>{t('aiMod.errors', 'Errors: {n}', { n: report?.errors ?? 0 })}</span>
              {bm && <span className="text-white/40">{t('app.object_count', '{n} objects', { n: bm.hitObjects.length })}</span>}
            </div>
          </div>
          <UiAutoControl localId="refresh" kind="button">
            <button data-aimod-refresh onClick={refresh}
              className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs">
              <RefreshCw className="w-3.5 h-3.5" />
              {t('aiMod.refresh', 'Refresh')}
            </button>
          </UiAutoControl>
        </div>
        <div className="flex flex-wrap gap-1" role="tablist">
          {TABS.map(tb => {
            const active = tab === tb.id;
            return (
              <UiAutoControl key={tb.id} localId={`tab.${tb.id}`} kind="button">
                <button role="tab" aria-selected={active} data-aimod-tab={tb.id} data-aimod-active={active ? '1' : '0'}
                  onClick={() => setTab(tb.id)}
                  className={`px-2.5 py-1 rounded-t border-b-2 text-xs ${active ? 'border-sky-400 bg-white/10 text-white' : 'border-transparent text-white/60 hover:bg-white/5 hover:text-white/85'}`}>
                  {t(tb.labelKey, tb.label)} <span className="opacity-60" data-aimod-tab-count={tb.id}>{countOf(tb.id)}</span>
                </button>
              </UiAutoControl>
            );
          })}
        </div>
        <div data-aimod-list className="h-[300px] overflow-y-auto rounded border border-white/10 bg-black/25">
          {show.length === 0 ? (
            <div className="p-4 text-center text-white/50" data-aimod-empty>
              {tab === 'all'
                ? t('aiMod.empty', 'No problems were found in this map!')
                : t('aiMod.empty_category', 'No problems in this category.')}
            </div>
          ) : show.map(issue => (
            <div key={issue.id} data-aimod-issue data-aimod-severity={issue.severity} data-aimod-category={issue.category}
              data-aimod-text-key={issue.textKey}
              className="flex items-start gap-2 px-2.5 py-1 border-b border-white/5 last:border-0">
              {issue.severity === 'error' ? <CircleX className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                : issue.severity === 'warning' ? <TriangleAlert className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
                  : <Info className="w-4 h-4 shrink-0 text-sky-300 mt-0.5" />}
              <div className="min-w-0 flex-1 text-[11px] leading-5 text-white/85">{t(issue.textKey, issue.fallback, issue.params)}</div>
              {issue.time !== undefined && (
                <button type="button" data-aimod-time={issue.time} title={t('aiMod.issue_click_time', 'Click to seek and select the object')}
                  onClick={() => {
                    if (issue.objectId !== undefined) store.select([issue.objectId]);
                    store.seek(issue.time!);
                  }}
                  className="shrink-0 px-1 py-0.5 text-[11px] leading-5 text-sky-300 underline decoration-sky-400/60 hover:text-sky-200 tabular-nums">
                  {formatAiModTime(issue.time)}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </DraggableDialog>
  );
}
