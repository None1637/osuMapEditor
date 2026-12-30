// v707: 备份浏览器 — 列出当前难度备份，选中后在编辑器内只读预览；确认后才写回当前 .osu，
//   写回前先把当前编辑态备份到备份目录。关闭/取消精确恢复预览前的内存状态。
import { useEffect, useState } from 'react';
import { store, useEditor } from '@/osu/store';
import { getElectronAPI } from '@/osu/electronBridge';
import { tNow, useT } from '@/i18n';
import { DraggableDialog } from './DraggableDialog';

type BackupInfo = { artist: string; title: string; origFile: string };
type BackupFile = { name: string; size: number; mtimeMs: number };

export function BackupBrowserDialog({ onClose }: { onClose: () => void }) {
  useEditor();
  const t = useT();
  const api = getElectronAPI();
  const [info] = useState<BackupInfo | null>(() => {
    const bm = store.beatmap;
    const src = store.mapSource;
    if (!bm || !src) return null;
    const m = bm.metadata;
    return { artist: m.artist || m.artistUnicode, title: m.title || m.titleUnicode, origFile: src.fileName };
  });
  const [files, setFiles] = useState<BackupFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!api?.listBackups || !info) { if (alive) { setLoading(false); setError(tNow('backup.list_error', 'Could not read the backup list: {msg}', { msg: 'Electron API unavailable' })); } return; }
      try {
        const r = await api.listBackups(info);
        if (!alive) return;
        if (!r.ok) { setError(tNow('backup.list_error', 'Could not read the backup list: {msg}', { msg: r.error ?? '?' })); setFiles([]); }
        else setFiles(r.files);
      } catch (e) {
        if (alive) setError(tNow('backup.list_error', 'Could not read the backup list: {msg}', { msg: e instanceof Error ? e.message : String(e) }));
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [api, info]);

  const close = () => {
    if (store.backupPreviewActive) store.cancelBackupPreview();
    onClose();
  };

  const choose = async (name: string) => {
    if (!api?.readBackup || !info || busy) return;
    setError(null); setBusy(true);
    try {
      const r = await api.readBackup({ ...info, file: name });
      if (!r.ok || r.content == null) { setError(t('backup.read_error', 'Could not read backup: {msg}', { msg: r.error ?? '?' })); return; }
      const p = store.previewBackup(r.content, name);
      if (!p.ok) { setError(t('backup.read_error', 'Could not read backup: {msg}', { msg: p.error ?? '?' })); return; }
      setSelected(name);
    } catch (e) {
      setError(t('backup.read_error', 'Could not read backup: {msg}', { msg: e instanceof Error ? e.message : String(e) }));
    } finally { setBusy(false); }
  };

  const cancelPreview = () => {
    if (!store.backupPreviewActive) return;
    store.cancelBackupPreview();
    setSelected(null);
    setError(null);
  };

  const restore = async () => {
    if (!store.backupPreviewActive || busy) return;
    if (!window.confirm(t('backup.confirm', 'Restore this backup to the current difficulty? The current edit state will be saved to the backup folder first, then the current .osu is overwritten.'))) return;
    setBusy(true); setError(null);
    try {
      const r = await store.confirmBackupPreview();
      if (!r.ok) { setError(t('backup.restore_failed', 'Restore failed: {msg}', { msg: r.error ?? '?' })); return; }
      setSelected(null); onClose();
    } finally { setBusy(false); }
  };

  const preview = store.backupPreviewActive ? store.beatmap : null;
  return (
    <>
      {/* v718: 预览生效后撤掉全屏遮罩 — 不再压暗/拦截时间轴, 可以正常点击、滚轮浏览与播放 */}
      {!store.backupPreviewActive && <div className="fixed inset-0 z-30 bg-black/35" data-backup-backdrop />}
      <DraggableDialog title={t('backup.title', 'Backup Browser')} width={560} testid="backups" onClose={close}>
        <div className="space-y-2" data-backup-browser>
          <div className="text-white/50">{t('backup.preview_hint', 'Choose a backup to preview it in the editor first; the current .osu is not overwritten.')}</div>
          {loading && <div className="text-white/45">{t('backup.loading', 'Reading backup list…')}</div>}
          {!loading && files.length === 0 && !error && <div className="text-white/45">{t('backup.empty', 'No backups for this difficulty yet.')}</div>}
          {files.length > 0 && (
            <div className="max-h-56 overflow-y-auto border border-white/10 rounded divide-y divide-white/10" data-backup-list>
              {files.map(f => {
                const on = selected === f.name;
                return (
                  <button key={f.name} type="button" data-backup-file={f.name} disabled={busy}
                    onClick={() => void choose(f.name)}
                    className={`w-full text-left px-2 py-1.5 flex items-center gap-2 hover:bg-white/10 disabled:opacity-50 ${on ? 'bg-pink-500/25 text-white' : 'text-white/75'}`}>
                    <span className="flex-1 truncate">{f.name}</span>
                    <span className="text-white/35 shrink-0">{new Date(f.mtimeMs).toLocaleString()}</span>
                    <span className="text-white/30 w-12 text-right shrink-0">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                  </button>
                );
              })}
            </div>
          )}
          {preview && (
            <div className="rounded border border-amber-400/30 bg-amber-400/5 px-2 py-1.5" data-backup-preview>
              <div className="text-amber-300/90">{t('backup.previewing', 'Previewing {file}; the current .osu has not changed.', { file: store.backupPreviewFileName ?? '' })}</div>
              <div className="text-white/60 mt-0.5">
                {t('backup.preview_meta', '{artist} - {title} [{version}] · {objects} objects', {
                  artist: preview.metadata.artist || preview.metadata.artistUnicode,
                  title: preview.metadata.title || preview.metadata.titleUnicode,
                  version: preview.metadata.version,
                  objects: preview.hitObjects.length,
                })}
              </div>
            </div>
          )}
          {error && <div className="text-red-300" data-backup-error>{error}</div>}
          <div className="flex flex-wrap gap-2 justify-end pt-1">
            {store.backupPreviewActive && (
              <button type="button" data-backup-action="cancel-preview" disabled={busy} onClick={cancelPreview}
                className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-40">{t('backup.cancel_preview', 'Cancel Preview')}</button>
            )}
            {api?.openBackupFolder && info && (
              <button type="button" data-backup-action="open-folder" disabled={busy}
                onClick={() => { void api.openBackupFolder(info).then(r => { if (!r.ok) setError(t('backup.open_folder_failed', 'Could not open the backup folder: {msg}', { msg: r.error ?? '?' })); }); }}
                className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-40">{t('backup.open_folder', 'Open Backup Folder')}</button>
            )}
            <button type="button" data-backup-action="close" disabled={busy} onClick={close}
              className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 disabled:opacity-40">{t('backup.close', 'Close')}</button>
            <button type="button" data-backup-action="restore" disabled={busy || !store.backupPreviewActive} onClick={() => void restore()}
              className="px-3 py-1 rounded bg-pink-500 hover:bg-pink-400 font-bold disabled:opacity-40">
              {busy ? t('backup.restoring', 'Restoring…') : t('backup.restore', 'Restore This Backup')}
            </button>
          </div>
        </div>
      </DraggableDialog>
    </>
  );
}
