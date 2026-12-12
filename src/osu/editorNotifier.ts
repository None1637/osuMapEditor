// v648: 编辑器通知与版本号管理 — 独立于谱面、音频和 React 组件。
// 本批只迁移既有机制，不按状态类型拆分订阅；所有调用方观察到的重渲染语义保持不变。
export class EditorNotifier {
  version = 0;
  /** 数据版本: 仅谱面数据变更时递增 (hitsound 事件表与派生缓存以此为依据) */
  dataVersion = 0;
  playbackFrameVersion = 0;

  private listeners = new Set<() => void>();
  private playbackFrameListeners = new Set<() => void>();

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  getDataVersion = () => this.dataVersion;

  /** 完整谱面数据通知: 版本递增 → 脏检查 → 主订阅者，顺序与原 store.emit 一致。 */
  emitData(refreshDirty: () => void) {
    this.version++;
    this.dataVersion++;
    refreshDirty();
    this.listeners.forEach(f => f());
  }
  emitPlayback() { this.version++; this.listeners.forEach(f => f()); }
  emitSelection() { this.version++; this.listeners.forEach(f => f()); }
  commitDragFrame() { this.version++; this.listeners.forEach(f => f()); }

  subscribePlaybackFrame = (fn: () => void) => { this.playbackFrameListeners.add(fn); return () => { this.playbackFrameListeners.delete(fn); }; };
  getPlaybackFrameVersion = () => this.playbackFrameVersion;
  emitPlaybackFrame() { this.playbackFrameVersion++; this.playbackFrameListeners.forEach(f => f()); }
}
