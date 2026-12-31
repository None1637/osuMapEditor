// v649: 原生 BASS Tempo 驱动 — IPC、代际、暂停恢复、位置轮询和播完计时器。
// AudioClock、hitsound 重排程与编辑器播放状态通过 hooks 留给 store，顺序与原实现一致。
import { getElectronAPI } from '../electronBridge';

type ElectronApi = NonNullable<ReturnType<typeof getElectronAPI>>;
export interface BassPositionSample { seconds: number; atMs: number }

export interface BassDriverHooks {
  /** store 的 AudioContext 与 AudioClock 仍可用时才接受位置回执 */
  canAnchor(): boolean;
  /** 写 AudioClock；resync=true 时同时重建 hitsound/滑条循环 */
  anchor(seconds: number, resync: boolean): void;
  /** 当前代失败：store 按原逻辑 pause/play 回退 Web Audio */
  onFail(): void;
  /** 当前代自然播完：store 更新 playing/currentTime 并通知 */
  onEnded(): void;
}

export interface BassStartOptions {
  api: ElectronApi;
  offset: number;
  rate: number;
  volume: number;
  duration: number;
  audioUrl: string;
  audioFilename: string;
  folderRel?: string;
  serverRoot?: 'songs' | 'skin' | 'external';
}

export class BassPlaybackDriver {
  bassGen = 0;
  bassActive = false;
  bassUnavailable = false;
  bassPaused = false;
  bassSync: BassPositionSample | null = null;
  nativeBassPosition: BassPositionSample | null = null;
  debugBassCalls = { play: 0, resume: 0, pause: 0, stop: 0 };

  private bassEndTimer: ReturnType<typeof setTimeout> | null = null;
  private bassPositionTimer: ReturnType<typeof setInterval> | null = null;
  private bassPositionPending = false;

  private hooks: BassDriverHooks;
  constructor(hooks: BassDriverHooks) { this.hooks = hooks; }

  private setPosition(seconds: number) {
    this.nativeBassPosition = { seconds, atMs: performance.now() };
    this.bassSync = { ...this.nativeBassPosition };
  }

  positionMs(rate: number): number | null {
    if (!this.bassActive || !this.nativeBassPosition) return null;
    const p = this.nativeBassPosition;
    // v637: 始终以最新原生样本重锚定；无高水位、EMA 或固定补偿。
    return p.seconds * 1000 + (performance.now() - p.atMs) * rate;
  }

  private startPositionPolling(gen: number, api: ElectronApi) {
    if (this.bassPositionTimer) clearInterval(this.bassPositionTimer);
    const tick = async () => {
      if (this.bassPositionPending || gen !== this.bassGen || !this.bassActive || !this.hooks.canAnchor()) return;
      this.bassPositionPending = true;
      try {
        const r = await api.bassPosition();
        if (gen !== this.bassGen || !this.bassActive || !this.hooks.canAnchor() || typeof r.seconds !== 'number') return;
        this.setPosition(r.seconds);
        this.hooks.anchor(r.seconds, false);
      } finally { this.bassPositionPending = false; }
    };
    void tick();
    this.bassPositionTimer = setInterval(() => { void tick(); }, 50);
  }

  start(o: BassStartOptions): boolean {
    const gen = ++this.bassGen;
    if (this.bassEndTimer) clearTimeout(this.bassEndTimer);
    if (this.bassPositionTimer) { clearInterval(this.bassPositionTimer); this.bassPositionTimer = null; }
    this.bassActive = true;
    const fail = () => {
      if (gen !== this.bassGen) return;
      this.bassActive = false;
      this.bassUnavailable = true; // 防止侧车缺失时在 pause/play 间无限重试
      this.hooks.onFail();
    };
    if (this.bassPaused) {
      // v623: 原生暂停恢复 — 不重建文件/Tempo 流，保留原位置与流状态
      this.debugBassCalls.resume++;
      this.bassPaused = false;
      this.nativeBassPosition = null;
      void (async () => {
        const r = await o.api.bassResume();
        if (!r.ok) { fail(); return; }
        if (gen !== this.bassGen || !this.hooks.canAnchor() || typeof r.seconds !== 'number') return;
        this.setPosition(r.seconds);
        this.hooks.anchor(r.seconds, true);
        this.startPositionPolling(gen, o.api);
      })().catch(fail);
    } else {
      this.debugBassCalls.play++;
      this.nativeBassPosition = null;
      void (async () => {
        let audioData: ArrayBuffer | undefined;
        if (o.folderRel == null || o.serverRoot === 'external') {
          // v611: Songs 外谱面也按原始字节交给 BASS，避免误拼到 Songs 根目录。
          const res = await fetch(o.audioUrl);
          if (!res.ok) throw new Error(`audio read failed: ${res.status}`);
          audioData = await res.arrayBuffer();
        }
        if (gen !== this.bassGen) return;
        const r = await o.api.bassPlay({
          folderRel: o.folderRel ?? null, audioFilename: o.audioFilename, audioData,
          offset: o.offset, rate: o.rate, volume: o.volume,
        });
        // v725: 播放中连续滚轮会产生多个异步 play 请求; 旧世代的回执不得再锚定时钟/启动轮询,
        // 否则时钟在旧目标位置之间来回跳 (滚轮抽动).
        if (gen !== this.bassGen) return;
        if (!r.ok) fail();
        else if (this.hooks.canAnchor() && typeof r.seconds === 'number') {
          this.setPosition(r.seconds);
          this.hooks.anchor(r.seconds, true);
          this.startPositionPolling(gen, o.api);
        }
      })().catch(fail);
    }
    this.bassEndTimer = setTimeout(() => {
      if (gen !== this.bassGen) return;
      this.bassEndTimer = null;
      this.bassActive = false;
      this.hooks.onEnded();
    }, Math.max(0, (o.duration - o.offset) / o.rate * 1000 + 100));
    return true;
  }

  stop(pauseOnly = false) {
    this.bassGen++;
    if (this.bassEndTimer) { clearTimeout(this.bassEndTimer); this.bassEndTimer = null; }
    if (pauseOnly && (this.bassActive || this.bassPaused)) {
      this.bassPaused = true; // v623: 仅用户暂停时保留原生流
      this.debugBassCalls.pause++;
      void getElectronAPI()?.bassPause();
    } else {
      this.debugBassCalls.stop++;
      // v631: 原生暂停后 bassActive=false，但旧流仍存在；销毁时也必须覆盖暂停流。
      if (this.bassActive || this.bassPaused) void getElectronAPI()?.bassStop();
      this.bassPaused = false;
    }
    this.bassActive = false;
    if (this.bassPositionTimer) { clearInterval(this.bassPositionTimer); this.bassPositionTimer = null; }
    this.bassPositionPending = false;
    this.bassSync = null;
    this.nativeBassPosition = null;
  }
}
