// v144: 音量设置面板 (显示设置左侧「音量」按钮) — 主/歌曲/音效三级滑条, 样式仿 DisplayPanel
import { store, useEditor } from '@/osu/store';
import { volumeSettings, type VolumeSettings } from '@/osu/volumeSettings';
import { useT } from '@/i18n';
import { DraggableDialog, ClickPct, DraftNum } from './DraggableDialog'; // v389: ClickPct; v726: DraftNum 偏移输入
import { UiAutoControl, UiAutoText } from './uiLayout/UiControl'; // v534

const ROWS: { key: keyof VolumeSettings; i18n: string; name: string; desc: string }[] = [
  { key: 'master', i18n: 'master', name: 'Master', desc: 'Affects both music and effects' },
  { key: 'music', i18n: 'music', name: 'Music', desc: 'Affects music playback only' },
  { key: 'effects', i18n: 'effects', name: 'Effects', desc: 'Affects hitsounds and slider loops only' },
];

export function VolumePanel() {
  useEditor();
  const t = useT();
  return (
    <DraggableDialog title={t('volume.title', 'Volume Settings')} testid="volume-panel" width={360} onClose={() => store.setVolumePanelOpen(false)}>
      <div className="space-y-3">
        {ROWS.map(r => (
          <div key={r.key} className="flex items-center gap-2.5" data-volume-row={r.key}>
            <UiAutoControl localId={`label.${r.key}`} kind="panel"><div className="w-24 shrink-0">
              <div className="text-xs text-white/90"><UiAutoText localId={`label.${r.key}`} textKey={`volume.${r.i18n}`}>{r.name}</UiAutoText></div>
              <div className="text-[10px] text-white/40 leading-4">{t(`volume.${r.i18n}_desc`, r.desc)}</div>
            </div></UiAutoControl>
            <UiAutoControl localId={`slider.${r.key}`}><input type="range" min={0} max={100} step={1} value={volumeSettings[r.key]}
              data-volume-slider={r.key}
              onChange={e => store.setVolume(r.key, parseInt(e.target.value))}
              className="flex-1 accent-sky-500" /></UiAutoControl>
            <ClickPct value={volumeSettings[r.key]} set={v => store.setVolume(r.key, v)} testid={r.key} />{/* v389: 点击 % 数变输入框直接打数字 */}
          </div>
        ))}
        {/* v726: lazer FramedBeatmapClock 偏移层 — 用户全局音频偏移 (真实时间×rate) 与每图偏移 (direct) */}
        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="flex items-center gap-2.5" data-audio-offset-row="user">
            <div className="w-24 shrink-0">
              <div className="text-xs text-white/90"><UiAutoText localId="label.userOffset" textKey="volume.audio_offset">{t('volume.audio_offset', 'Audio offset (ms)')}</UiAutoText></div>
              <div className="text-[10px] text-white/40 leading-4">{t('volume.audio_offset_desc', 'Real-time offset × playback rate (lazer user offset)')}</div>
            </div>
            <DraftNum value={store.userAudioOffsetMs} set={v => store.setUserAudioOffset(v)} testid="audio-offset-user"
              min={-5000} max={5000} step={1} w="w-24" uiId="volume.offset.user" />
            <span className="text-[10px] text-white/35">ms</span>
          </div>
          <div className="flex items-center gap-2.5" data-audio-offset-row="beatmap">
            <div className="w-24 shrink-0">
              <div className="text-xs text-white/90"><UiAutoText localId="label.beatmapOffset" textKey="volume.beatmap_offset">{t('volume.beatmap_offset', 'Beatmap offset (ms)')}</UiAutoText></div>
              <div className="text-[10px] text-white/40 leading-4">{t('volume.beatmap_offset_desc', 'Only this beatmap; added as map time (lazer beatmap offset)')}</div>
            </div>
            <DraftNum value={store.beatmapOffsetMs} set={v => store.setBeatmapOffset(v)} testid="audio-offset-beatmap"
              min={-5000} max={5000} step={1} w="w-24" uiId="volume.offset.beatmap" />
            <span className="text-[10px] text-white/35">ms</span>
          </div>
          <div className="text-[10px] text-white/35">
            {t('volume.offsets_note', 'Platform offset is built in (Windows +15ms); offsets shift the beatmap clock, hitsounds and objects together.')}
          </div>
        </div>
        <div className="text-[10px] text-white/35 pt-1 border-t border-white/10">
          {t('volume.note', 'Changes apply instantly and are remembered; final volume = Master × Music/Effects volume.')}
        </div>
      </div>
    </DraggableDialog>
  );
}
