import { useRef, useState } from 'react';
import { store, useEditor } from '@/osu/store';
import { planSvCompensation, applySvCompensation, type SvCompensationPlan } from '@/osu/timingSv'; // v480
import { SAMPLE_SET_OPTIONS, SLIDER_MULTIPLIER_RANGE, SLIDER_TICK_RATE_RANGE, clampFinite, clampSliderMultiplier, formatSetupNumber } from '@/osu/setupBounds'; // v705
import { BACKGROUND_IMAGE_EXTS, backgroundExtension, listDirFileNames, nextBackgroundFileName, writeBackgroundFile } from '@/osu/backgroundImport'; // v706
import { clampTimelineZoom } from '@/osu/timelineZoom'; // v712: 上限 40
import { invalidatePath } from '@/osu/renderer'; // v713: 保持时长选项缩放滑条长度后失效路径缓存
import { scaleSliderLengthsForMultiplier } from '@/osu/timingAdjust'; // v713
import { useT } from '@/i18n';
import { UiControl, UiText } from './uiLayout/UiControl'; // v531

// v708: 表单组件必须定义在模块顶层 — 若在 SetupPage 内声明, 每次输入触发状态更新都会生成新组件类型,
//   React 会卸载重建整段子树, 输入框每打一个字就失焦; SliderMultiplier 的 blur 提交也收不到.
const Text = ({ id, label, value, onChange, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string }) => (
  <label className="flex items-center gap-2 text-sm text-white/70"> {/* v321 (F23): 基础字号 xs→sm */}
    <span className="w-44 shrink-0"><UiText id={`setup.${id}`} textKey="">{label}</UiText></span>
    <UiControl id={`setup.${id}`}><input type="text" value={value} onChange={e => onChange(e.target.value)}
      className="flex-1 bg-black/40 border border-white/15 rounded px-2 py-1 text-white" /></UiControl>
    {hint && <span className="text-white/35 w-56">{hint}</span>}
  </label>
);
const Num = ({ id, label, value, onChange, step = 1, hint, min, max }: { id: string; label: string; value: number; onChange: (v: number) => void; step?: number; hint?: string; min?: number; max?: number }) => {
  // v708: 聚焦期间保留用户原文 ("0." / "-" / 空串), 避免每键被 formatSetupNumber 重写导致小数/负数难输入
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex items-center gap-2 text-sm text-white/70"> {/* v321 (F23): 基础字号 xs→sm */}
      <span className="w-44 shrink-0"><UiText id={`setup.${id}`} textKey="">{label}</UiText></span>
      <UiControl id={`setup.${id}`}><input type="number" step={step} min={min} max={max} value={draft ?? formatSetupNumber(value)}
        onFocus={e => setDraft(e.target.value)}
        onChange={e => {
          const raw = e.target.value;
          setDraft(raw);
          const parsed = parseFloat(raw);
          if (!Number.isFinite(parsed)) return;
          const v = min !== undefined && max !== undefined ? clampFinite(parsed, min, max) : parsed;
          if (v !== null) onChange(v);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        className="w-32 bg-black/40 border border-white/15 rounded px-2 py-1 text-white" /></UiControl>
      {hint && <span className="text-white/35">{hint}</span>}
    </label>
  );
};
const Check = ({ id, label, value, onChange, hint }: { id: string; label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) => (
  <label className="flex items-center gap-2 text-sm text-white/70"> {/* v321 (F23): 基础字号 xs→sm */}
    <span className="w-44 shrink-0"><UiText id={`setup.${id}`} textKey="">{label}</UiText></span>
    <UiControl id={`setup.${id}`}><input type="checkbox" checked={value} onChange={e => onChange(e.target.checked)} /></UiControl>
    {hint && <span className="text-white/35">{hint}</span>}
  </label>
);
const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <UiControl id={`setup.section.${id}`}><div className="bg-[#16161d] rounded border border-white/10 p-4 space-y-2">
    <div className="font-bold text-pink-300 text-base mb-1"><UiText id={`setup.section.${id}`} textKey="">{title}</UiText></div> {/* v321 (F23): sm→base */}
    {children}
  </div></UiControl>
);

// 基础数据页签: [General] / [Editor] / [Metadata] / [Difficulty]
export function SetupPage() {
  useEditor();
  const t = useT();
  const bm = store.beatmap;
  // v480: 滑条速度 SV 补偿弹窗 (用户: 在song setup中调整滑条速度后需要弹出一个提示框窗,
  //   显示是否同步调整所有绿线的sv, 无绿线覆盖的位置会加上绿线以保证滑条速度不变,
  //   超出 0.1~10 额外提醒, 不插红线) — 连改防抖 500ms 出窗, 基线 = 本轮首改前的倍率
  const [svComp, setSvComp] = useState<{ from: number; to: number; plan: SvCompensationPlan } | null>(null);
  const [svDraft, setSvDraft] = useState<string | null>(null); // 输入框草稿 (聚焦期间)
  const svCompTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const svBaseRef = useRef<number | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null); // v706
  const [bgBusy, setBgBusy] = useState(false);
  const [bgError, setBgError] = useState<string | null>(null);
  const [bgNotice, setBgNotice] = useState<string | null>(null);
  const [bgDragOver, setBgDragOver] = useState(false);
  if (!bm) return null;

  const upd = (fn: () => void) => { store.pushUndo(); fn(); store.emit(); };

  const commitSliderMultiplier = (v: number) => {
    const next = clampSliderMultiplier(v);
    if (next === null) return;
    v = next;
    const prev = bm.difficulty.sliderMultiplier;
    if (v === prev) return;
    if (!svComp && !svCompTimer.current) svBaseRef.current = prev; // 连改基线 = 首改前倍率
    upd(() => { bm.difficulty.sliderMultiplier = v; });
    if (svCompTimer.current) clearTimeout(svCompTimer.current);
    svCompTimer.current = setTimeout(() => {
      svCompTimer.current = null;
      const base = svBaseRef.current, cur = bm.difficulty.sliderMultiplier;
      svBaseRef.current = null;
      if (base !== null && base !== cur)
        setSvComp(p => p ?? {
          from: base, to: cur,
          plan: planSvCompensation(
            bm.timingPoints, base / cur,
            bm.hitObjects.reduce((m, o) => o.type === 'slider' ? Math.min(m, o.time) : m, Infinity),
          ),
        });
    }, 500);
  };
  const closeSvComp = () => { setSvComp(null); svBaseRef.current = null; };
  const applySvComp = () => {
    if (!svComp) return;
    upd(() => { bm.timingPoints = applySvCompensation(bm.timingPoints, svComp.plan); });
    closeSvComp();
  };
  /**
   * v713: 用户要的是「调整滑条速度、重新计算全部滑条速度，但时长不变」。
   *   SliderMultiplier 已由输入框改为 to；把每个滑条长度同乘 to/from，
   *   速度 = 100×SM×SV/beatLength 变为 k 倍，时长 = 长度/速度 保持不变。
   *   不依赖红/绿线覆盖，也不会触发 SV 0.1~10 钳制。
   */
  const applyKeepDuration = () => {
    if (!svComp) return;
    upd(() => {
      scaleSliderLengthsForMultiplier(bm, svComp.from, svComp.to);
      for (const o of bm.hitObjects) if (o.type === 'slider') invalidatePath(o.id);
    });
    closeSvComp();
  };

  // v706: 导入背景图 — 写入歌曲目录新文件 (不覆盖旧图) 后更新 [Events] 背景名并即时预览。
  //   确认保存仍走 Ctrl+S; 导入前图片未落盘时不改 beatmap, 失败不会留下半套状态。
  const importBackground = async (file: File) => {
    const source = store.mapSource;
    if (!source) { setBgError(t('setup.background_unsupported', 'This beatmap has no writable song folder')); return; }
    const ext = backgroundExtension(file.name);
    if (!ext) { setBgError(t('setup.background_invalid_type', 'Choose a jpg / jpeg / png / bmp / webp image')); return; }
    setBgBusy(true); setBgError(null); setBgNotice(null);
    try {
      const existing = await listDirFileNames(source.dir);
      const name = nextBackgroundFileName(existing, ext);
      await writeBackgroundFile(source.dir, name, file);
      const cur = store.beatmap;
      if (!cur) return;
      store.pushUndo();
      cur.general.background = name;
      store.setBackground(URL.createObjectURL(file));
      store.emit();
      setBgNotice(t('setup.background_imported', 'Imported background {name}. Press Ctrl+S to save the beatmap.', { name }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setBgError(t('setup.background_failed', 'Background import failed: {msg}', { msg }));
    } finally {
      setBgBusy(false);
    }
  };
  const bgDragHasFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes('Files');

  return (
    <div className="flex-1 overflow-auto bg-[#101016] p-4">
      <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section id="general" title={t('setup.section_general', '[General] General')}>
          <Text id="audio-filename" label={t('setup.audio_filename', 'AudioFilename Audio File')} value={bm.general.audioFilename} onChange={v => upd(() => bm.general.audioFilename = v)} />
          <Num id="audio-lead-in" label={t('setup.audio_lead_in', 'AudioLeadIn Audio Lead-In')} value={bm.general.audioLeadIn} onChange={v => upd(() => bm.general.audioLeadIn = v)} hint={t('setup.audio_lead_in_hint', 'Reserved ms before music starts')} />
          <Num id="preview-time" label={t('setup.preview_time', 'PreviewTime Preview Time')} value={bm.general.previewTime} onChange={v => upd(() => bm.general.previewTime = v)} hint={t('setup.preview_time_hint', '-1 = automatic')} />
          <Num id="countdown" label={t('setup.countdown', 'Countdown')} value={bm.general.countdown} onChange={v => upd(() => bm.general.countdown = Math.round(v))} hint={t('setup.countdown_hint', '0=None 1=Normal 2=Half 3=Double')} />
          <label className="flex items-center gap-2 text-sm text-white/70">
            <span className="w-44 shrink-0"><UiText id="setup.sample-set" textKey="">{t('setup.sample_set', 'SampleSet Sample Set')}</UiText></span>
            <UiControl id="setup.sample-set"><select value={bm.general.sampleSet || 'None'} data-setup="sample-set"
              onChange={e => upd(() => bm.general.sampleSet = e.target.value)}
              className="w-32 bg-black/40 border border-white/15 rounded px-2 py-1 text-white">
              {(!(SAMPLE_SET_OPTIONS as readonly string[]).includes(bm.general.sampleSet) && bm.general.sampleSet
                ? [bm.general.sampleSet, ...SAMPLE_SET_OPTIONS] : SAMPLE_SET_OPTIONS)
                .map(s => <option key={s} value={s}>{s}</option>)}
            </select></UiControl>
          </label>
          <Num id="stack-leniency" label={t('setup.stack_leniency', 'StackLeniency Stack Leniency')} value={bm.general.stackLeniency} step={0.1} onChange={v => upd(() => bm.general.stackLeniency = v)} />
          <Num id="mode" label={t('setup.mode', 'Mode')} value={bm.general.mode} onChange={v => upd(() => bm.general.mode = Math.round(v))} hint="0=std 1=taiko 2=catch 3=mania" />
          <Check id="letterbox-breaks" label="LetterboxInBreaks" value={!!bm.general.letterboxInBreaks} onChange={v => upd(() => bm.general.letterboxInBreaks = v ? 1 : 0)} hint={t('setup.letterbox_in_breaks_hint', 'Letterbox during breaks')} />
          <Check id="widescreen-storyboard" label="WidescreenStoryboard" value={!!bm.general.widescreenStoryboard} onChange={v => upd(() => bm.general.widescreenStoryboard = v ? 1 : 0)} hint={t('setup.widescreen_storyboard_hint', 'Widescreen storyboard')} />
        </Section>

        <Section id="editor" title={t('setup.section_editor', '[Editor] Editor Behavior')}>
          <Num id="distance-spacing" label={t('setup.distance_spacing', 'DistanceSpacing Distance Snap')} value={bm.editor.distanceSpacing} step={0.1} onChange={v => upd(() => bm.editor.distanceSpacing = v)}
            hint={t('setup.distance_spacing_hint', 'New note distance from previous = multiplier × 100 × beat interval')} />
          <Num id="beat-divisor" label={t('setup.beat_divisor', 'BeatDivisor Beat Snap Divisor')} value={bm.editor.beatDivisor} onChange={v => upd(() => bm.editor.beatDivisor = Math.max(1, Math.round(v)))}
            hint={t('setup.beat_divisor_hint', 'Timeline snapping and beat lines: 1/n')} />
          <Num id="grid-size" label={t('setup.grid_size', 'GridSize Grid Size')} value={bm.editor.gridSize} onChange={v => upd(() => bm.editor.gridSize = Math.max(0, Math.round(v)))}
            hint={t('setup.grid_size_hint', 'Playfield guide grid px, 0 = off')} />
          <Num id="timeline-zoom" label={t('setup.timeline_zoom', 'TimelineZoom Timeline Zoom')} value={bm.editor.timelineZoom} step={0.25} onChange={v => upd(() => bm.editor.timelineZoom = clampTimelineZoom(v))}
            hint={t('setup.timeline_zoom_hint', 'Zoom factor of the upper timeline')} />
        </Section>

        <Section id="metadata" title={t('setup.section_metadata', '[Metadata] Metadata')}>
          <Text id="title" label={t('setup.title', 'Title')} value={bm.metadata.title} onChange={v => upd(() => bm.metadata.title = v)} />
          <Text id="title-unicode" label="TitleUnicode" value={bm.metadata.titleUnicode} onChange={v => upd(() => bm.metadata.titleUnicode = v)} />
          <Text id="artist" label={t('setup.artist', 'Artist')} value={bm.metadata.artist} onChange={v => upd(() => bm.metadata.artist = v)} />
          <Text id="artist-unicode" label="ArtistUnicode" value={bm.metadata.artistUnicode} onChange={v => upd(() => bm.metadata.artistUnicode = v)} />
          <Text id="creator" label={t('setup.creator', 'Creator')} value={bm.metadata.creator} onChange={v => upd(() => bm.metadata.creator = v)} />
          <Text id="version" label={t('setup.version', 'Version')} value={bm.metadata.version} onChange={v => upd(() => bm.metadata.version = v)} />
          <Text id="source" label={t('setup.source', 'Source')} value={bm.metadata.source} onChange={v => upd(() => bm.metadata.source = v)} />
          <Text id="tags" label={t('setup.tags', 'Tags')} value={bm.metadata.tags} onChange={v => upd(() => bm.metadata.tags = v)} />
          <Text id="beatmap-id" label="BeatmapID" value={bm.metadata.beatmapID} onChange={v => upd(() => bm.metadata.beatmapID = v)} />
          <Text id="beatmap-set-id" label="BeatmapSetID" value={bm.metadata.beatmapSetID} onChange={v => upd(() => bm.metadata.beatmapSetID = v)} />
        </Section>

        <Section id="difficulty" title={t('setup.section_difficulty', '[Difficulty] Difficulty')}>
          <Num id="hp" label="HPDrainRate HP" value={bm.difficulty.hp} step={0.1} onChange={v => upd(() => bm.difficulty.hp = v)} />
          <Num id="cs" label="CircleSize CS" value={bm.difficulty.cs} step={0.1} onChange={v => upd(() => bm.difficulty.cs = v)} hint={t('setup.circle_size_hint', 'Hit circle size, takes effect immediately')} />
          <Num id="od" label="OverallDifficulty OD" value={bm.difficulty.od} step={0.1} onChange={v => upd(() => bm.difficulty.od = v)} />
          <Num id="ar" label="ApproachRate AR" value={bm.difficulty.ar} step={0.1} onChange={v => upd(() => bm.difficulty.ar = v)} hint={t('setup.approach_rate_hint', 'Approach circle speed, takes effect immediately')} />
          {/* v480: 滑条速度改草稿提交 (聚焦输入 blur/Enter 才落值; 滚轮等未聚焦改动即时落值),
              落值后防抖 500ms 弹绿线 SV 补偿窗 — 避免逐击键弹窗; v705: 值钳到 0.4–3.6 */}
          <label className="flex items-center gap-2 text-sm text-white/70">
            <span className="w-44 shrink-0"><UiText id="setup.slider-multiplier" textKey="setup.slider_multiplier">SliderMultiplier Slider Velocity</UiText></span>
            <UiControl id="setup.slider-multiplier"><input type="number" step={0.1} min={SLIDER_MULTIPLIER_RANGE.min} max={SLIDER_MULTIPLIER_RANGE.max} value={svDraft ?? formatSetupNumber(bm.difficulty.sliderMultiplier)} data-setup="slider-multiplier"
              onChange={e => {
                setSvDraft(e.target.value);
                if (document.activeElement !== e.target) { commitSliderMultiplier(parseFloat(e.target.value)); setSvDraft(null); }
              }}
              onBlur={() => { if (svDraft !== null) { commitSliderMultiplier(parseFloat(svDraft)); setSvDraft(null); } }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              className="w-32 bg-black/40 border border-white/15 rounded px-2 py-1 text-white" /></UiControl>
            <span className="text-white/35">{t('setup.slider_multiplier_hint', 'Range 0.4–3.6')}</span>
          </label>
          <Num id="slider-tick-rate" label={t('setup.slider_tick_rate', 'SliderTickRate Slider Tick Rate')} value={bm.difficulty.sliderTickRate} step={0.5}
            min={SLIDER_TICK_RATE_RANGE.min} max={SLIDER_TICK_RATE_RANGE.max}
            onChange={v => upd(() => bm.difficulty.sliderTickRate = v)}
            hint={t('setup.slider_tick_rate_hint', 'Range 0.5–8')} />
        </Section>

        {/* v706: 参考 lazer Setup > Resources: 背景预览 + 选择/拖入图片 */}
        <Section id="resources" title={t('setup.section_resources', '[Resources] Resources')}>
          <div className="text-sm text-white/70">{t('setup.background', 'Background')}</div>
          <div data-setup="background-drop"
            onDragOver={e => { if (!bgDragHasFiles(e)) return; e.preventDefault(); e.stopPropagation(); setBgDragOver(true); }}
            onDragLeave={e => { e.stopPropagation(); setBgDragOver(false); }}
            onDrop={e => {
              if (!bgDragHasFiles(e)) return;
              e.preventDefault(); e.stopPropagation(); setBgDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void importBackground(file);
            }}
            className={`relative h-40 rounded border overflow-hidden flex items-center justify-center bg-cover bg-center ${bgDragOver ? 'border-pink-400 ring-2 ring-pink-400/50' : 'border-white/15'}`}
            style={store.backgroundUrl ? { backgroundImage: `url(${store.backgroundUrl})` } : undefined}>
            {!store.backgroundUrl && <span className="text-sm text-white/35">{t('setup.background_empty', 'No background selected')}</span>}
            <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-2">
              <button type="button" data-setup="background-select" disabled={bgBusy || !store.mapSource}
                onClick={() => bgInputRef.current?.click()}
                className="px-3 py-1.5 rounded bg-pink-500 hover:bg-pink-400 disabled:opacity-40 text-sm text-white font-medium">
                {bgBusy
                  ? t('setup.background_importing', 'Importing background…')
                  : t(store.backgroundUrl ? 'setup.background_replace' : 'setup.background_select', store.backgroundUrl ? 'Change Background…' : 'Choose Background…')}
              </button>
              <span className="text-xs text-white/65 text-center px-2">{t('setup.background_drag_hint', 'Choose a background image, or drag an image here')}</span>
            </div>
            <input ref={bgInputRef} type="file" hidden data-setup="background-input"
              accept={BACKGROUND_IMAGE_EXTS.map(e => `.${e}`).join(',')}
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importBackground(f); }} />
          </div>
          <div className="text-xs text-white/50 truncate" data-setup="background-current">
            {store.beatmap?.general.background
              ? t('setup.background_current', 'Current background: {name}', { name: store.beatmap.general.background })
              : t('setup.background_empty', 'No background selected')}
          </div>
          <div className="text-xs text-white/35">{t('setup.background_hint', 'The image is written to the song folder; existing names are kept and bg2 / bg3 is used instead.')}</div>
          {!store.mapSource && <div className="text-xs text-amber-300/90">{t('setup.background_unsupported', 'This beatmap has no writable song folder')}</div>}
          {bgNotice && <div className="text-xs text-emerald-300/90" data-setup="background-notice">{bgNotice}</div>}
          {bgError && <div className="text-xs text-red-300" data-setup="background-error">{bgError}</div>}
        </Section>
      </div>
      {/* v480: 绿线 SV 补偿弹窗 */}
      {svComp && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center" data-dialog="sv-comp">
          <div className="bg-[#1b1b24] border border-white/15 rounded-lg p-4 w-[28rem] space-y-3 text-sm text-white/85">
            <div className="font-bold text-white/90 text-base">{t('setup.sv_comp_title', 'Keep slider speed or duration?')}</div>
            <div>{t('setup.sv_comp_body', 'Base slider velocity {from} → {to}. Choose what to keep: keep speed (sync green line SVs) or keep duration (scale all slider lengths).', { from: svComp.from, to: svComp.to, f: Math.round(svComp.plan.f * 10000) / 10000 })}</div>
            <div className="text-white/60">{t('setup.sv_comp_keep_duration_hint', 'Keep duration: scale every slider length by {k}; slider speed changes but the duration stays the same. Works with red lines or green lines.', { k: Math.round((svComp.to / svComp.from) * 10000) / 10000 })}</div>
            {svComp.plan.inserts.length > 0 && (
              <div className="text-white/60">{t('setup.sv_comp_insert', '{n} green line(s) will be inserted where no green line covers (SV = {f}).', { n: svComp.plan.inserts.length, f: Math.round(svComp.plan.f * 10000) / 10000 })}</div>
            )}
            {svComp.plan.outOfRange > 0 && (
              <div className="text-yellow-300">{t('setup.sv_comp_clamp_warn', 'Note: {n} compensated SV(s) exceed 0.1~10 and will be clamped (slider speed will still change there); no red lines will be inserted.', { n: svComp.plan.outOfRange })}</div>
            )}
            <div className="flex gap-2 justify-end pt-1">
              <UiControl id="setup.sv-comp-apply"><button data-sv-comp="apply" onClick={applySvComp}
                className="px-3 py-1 rounded bg-pink-500 hover:bg-pink-400 text-white font-bold">
                <UiText id="setup.sv-comp-apply" textKey="setup.sv_comp_apply">Keep speed</UiText>
              </button></UiControl>
              <UiControl id="setup.sv-comp-keep-duration"><button data-sv-comp="keep-duration" onClick={applyKeepDuration}
                className="px-3 py-1 rounded bg-sky-500/70 hover:bg-sky-400/80 text-white font-bold">
                <UiText id="setup.sv-comp-keep-duration" textKey="setup.sv_comp_keep_duration">Keep duration</UiText>
              </button></UiControl>
              <UiControl id="setup.sv-comp-skip"><button data-sv-comp="skip" onClick={closeSvComp}
                className="px-3 py-1 rounded bg-white/10 hover:bg-white/20">
                <UiText id="setup.sv-comp-skip" textKey="setup.sv_comp_skip">Leave as is</UiText>
              </button></UiControl>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
