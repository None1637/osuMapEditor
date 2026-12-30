// v346: backend 分片 — store / saveMap / library / serverFs / libraryIndex 的状态与错误文案
// (menu.* 菜单标签在 electron/main.cjs 内嵌三语表, 主进程 CJS 不能 import 本词典)
export const zhCN: Record<string, string> = {
  // ---- store.* (保存状态栏反馈) ----
  // v461: save_exported/save_saved 已删 — 保存成功反馈改为 v460 中央横条, 不再写 saveMessage
  'store.save_failed': '保存失败: {error}',
  // v707: 备份预览/恢复
  'store.backup_preview_save_guard': '备份预览中 — 请先确认恢复或取消预览，再保存谱面',
  'store.backup_preview_no_map': '请先打开一个已保存的难度，再浏览备份',
  'store.backup_preview_busy': '请先关闭当前工具窗口，再预览备份',
  'store.backup_preview_invalid': '该备份文件无法解析',
  'store.backup_preview_inactive': '当前没有备份预览',
  'store.backup_preview_unavailable': '当前环境不支持备份恢复',
  'store.backup_preview_safety_failed': '无法先备份当前版本，已取消恢复',
  // ---- backup.* (备份浏览器) ----
  'backup.title': '备份浏览器',
  'backup.loading': '正在读取备份列表…',
  'backup.empty': '这个难度还没有备份。保存谱面或自动定时备份后会出现在这里。',
  'backup.list_error': '读取备份列表失败: {msg}',
  'backup.read_error': '读取备份失败: {msg}',
  'backup.preview_hint': '选择一个备份，先在编辑器里预览；当前 .osu 不会被覆盖。',
  'backup.previewing': '正在预览 {file}；当前 .osu 尚未修改。',
  'backup.preview_meta': '{artist} - {title} [{version}] · {objects} 个物件',
  'backup.restore': '恢复此备份',
  'backup.cancel_preview': '取消预览',
  'backup.open_folder': '打开备份文件夹',
  'backup.close': '关闭',
  'backup.confirm': '确认把此备份写回当前难度？\n当前编辑状态会先保存到备份目录，然后覆盖当前 .osu。',
  'backup.restoring': '正在写回…',
  'backup.restore_failed': '恢复失败: {msg}',
  'backup.open_folder_failed': '打开备份文件夹失败: {msg}',
  // ---- fs.* (文件读写 / IndexedDB 持久化诊断) ----
  'fs.write_permission_denied': '未获得歌曲目录写入授权',
  'fs.read_failed': '读取失败 ({status}): {path}',
  'fs.dir_read_failed': '目录读取失败 ({status}): {path}',
  'fs.save_request_failed': '保存失败 ({status}): {file}',
  'fs.idb_verify_failed': '写入后读回校验失败 (句柄未真正落库)',
  'fs.idb_selftest_mismatch': 'fail: 读回值不符',
  'fs.idb_selftest_timeout': 'fail: 超时(当前环境 IndexedDB 挂起)',
  'fs.idb_selftest_error': 'fail: {error}',
  'fs.idb_write_timeout': 'IndexedDB 写入超时',
  'fs.persist_session_note': '{reason} (本次会话内仍会记住, 但下次启动需重选)',
  'fs.idb_read_timeout': 'IndexedDB 读取超时 (当前环境可能不支持跨会话记忆)',
  'fs.restore_write_failed': '写入时失败: {error}',
  'fs.idb_no_record': 'IndexedDB 中无记录',
  'fs.idb_read_failed': 'IndexedDB 读取失败: {error}',
  'fs.index_worker_error': '索引 worker 错误',
  'fs.index_worker_failed': '索引 worker 失败',
};
