// HitSoundScheduler: hitsound 采样级排程
// 维护未来 lookahead 窗口内的音效事件, 用 AudioBufferSourceNode.start(when) 精确排程,
// 避免 setTimeout/rAF 触发带来的 5~50ms 抖动; seek 过程中静音(lazer 同款行为).
import type { AudioClock } from './AudioClock';

export interface HitSoundEvent {
  /** 谱面时间 (ms) */
  mapTimeMs: number;
  /** 音效 stem (如 'soft-hitnormal'); 带自定义序号时为主候选 */
  soundId: string;
  /** 主候选无对应采样时的后备 stem 列表 */
  fallbacks?: string[];
  /** 0-100 (lazer: hitSample.volume 覆盖 timing point volume, 下限 5); 缺省 100 */
  volume?: number;
}

export interface HitSoundSink {
  /** 在指定 AudioContext 时间 (秒) 播放音效 */
  schedule(atCtxTimeSec: number, soundId: string, fallbacks?: string[], volume?: number): void;
}

// v724: 同一事件的身份 = 时间 + 采样 + 回退链 + 音量 (完全相同的多条事件仍各自排程)
function eventKey(ev: HitSoundEvent): string {
  return `${ev.mapTimeMs}|${ev.soundId}|${(ev.fallbacks ?? []).join(',')}|${ev.volume ?? 100}`;
}

export class HitSoundScheduler {
  private events: HitSoundEvent[] = [];
  /** 已排程的事件指针 (events 按时间排序, 指针左侧全部已处理) */
  private cursor = 0;
  /** v724: 已送入 sink 的 voice (map 时间 + 事件身份), 事件表重建时据此跳过重复排程 */
  private scheduled: { key: string; mapTimeMs: number }[] = [];
  private muted = false;
  lookaheadMs = 250;
  private readonly clock: AudioClock;
  private readonly sink: HitSoundSink;

  constructor(clock: AudioClock, sink: HitSoundSink) {
    this.clock = clock;
    this.sink = sink;
  }

  /** 设置事件表 (按 mapTimeMs 排序); seek/换谱时调用 */
  setEvents(events: HitSoundEvent[]) {
    this.events = events;
    this.cursor = 0;
  }

  /** seek 后调用: 跳过已过去的事件, 重新对准 */
  resync() {
    const now = this.clock.rawNowMs();
    this.cursor = 0;
    while (this.cursor < this.events.length && this.events[this.cursor].mapTimeMs < now - 5) {
      this.cursor++;
    }
    this.scheduled = []; // seek/重启: 调用方已停止全部 voice, 可按新时间线重排
  }

  /**
   * v724: 事件表内容重建 (非 seek, 例如播放中改节拍细分/缩放触发的 store.emit) —
   * 游标对准当前时间, 但保留已排程 voice 的记录; 随后的 tick 遇到同一事件会跳过,
   * 避免 lookahead 内已排程的 hitsound 再排一次而叠响 (Ctrl/Alt+滚轮音效变大).
   */
  resyncKeepScheduled() {
    const now = this.clock.rawNowMs();
    this.cursor = 0;
    while (this.cursor < this.events.length && this.events[this.cursor].mapTimeMs < now - 5) {
      this.cursor++;
    }
    this.scheduled = this.scheduled.filter(s => s.mapTimeMs >= now - 5);
  }

  /** seek 中静音 (lazer: seeking 时不播放采样) */
  setMuted(m: boolean) { this.muted = m; }

  /** 每帧调用 */
  tick() {
    if (!this.clock.running || this.muted) return;
    const horizon = this.clock.rawNowMs() + this.lookaheadMs;
    // v724: already = 旧表/上一帧已送入 sink 的 voice; 本次 tick 新排的放进 fresh,
    // 这样同一时刻多条完全相同的合法事件 (如双押同采样) 仍能各自排程, 下一帧重建时又不会重复.
    const already = this.scheduled;
    const fresh: { key: string; mapTimeMs: number }[] = [];
    while (this.cursor < this.events.length && this.events[this.cursor].mapTimeMs <= horizon) {
      const ev = this.events[this.cursor++];
      const key = eventKey(ev);
      // v724: 已排程的同一条事件 (旧表或上一帧) 不再送入 sink → 不重复叠响.
      // 记录保留到该 event 的 map 时间过去 (不能在跳过时移除, 否则下一次 emit 重建又会把它当成未排程而重排).
      if (already.some(s => s.key === key)) continue;
      const at = this.clock.ctxTimeForMapTime(ev.mapTimeMs);
      if (at !== null) {
        this.sink.schedule(at, ev.soundId, ev.fallbacks, ev.volume);
        fresh.push({ key, mapTimeMs: ev.mapTimeMs });
      }
    }
    // 过去的已排程记录不再参与后续重建的去重 (它们的 voice 已经开始发声, 新表也不会再排过去的事件)
    const now = this.clock.rawNowMs();
    this.scheduled = [...already, ...fresh].filter(s => s.mapTimeMs >= now - 5);
  }
}
