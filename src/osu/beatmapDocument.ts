// v647: 谱面文档数据边界 — 快照、深拷贝、撤销历史存储和保存指纹。
// 不处理选区、渲染缓存或通知；store 仍按原顺序控制这些副作用。
import type { Beatmap, HitObject, TimingPoint } from './parser';

export interface BeatmapSnapshot {
  hitObjects: HitObject[];
  timingPoints: TimingPoint[];
  difficulty: Beatmap['difficulty'];
  editor: Beatmap['editor'];
  general: Beatmap['general'];
  metadata: Beatmap['metadata'];
  /** v209: rawSections 一并快照 (重置休息时段改 [Events] 原文, 撤销需恢复) */
  rawSections?: Record<string, string[]>;
}

export function deepCopy<T>(v: T): T { return v === undefined ? v : structuredClone(v); } // v344/v517: undefined 防御; 保留 NaN/Infinity (JSON 会变 null)

export const HISTORY_LIMIT = 50; // v447: 200→50，限制全谱 structuredClone 快照内存

export class BeatmapDocument {
  undoStack: BeatmapSnapshot[] = [];
  redoStack: BeatmapSnapshot[] = [];
  /** v140: 上次保存/载入时的内容指纹基准 */
  savedFingerprint: string | null = null;

  snapshot(bm: Beatmap): BeatmapSnapshot {
    return deepCopy({
      hitObjects: bm.hitObjects, timingPoints: bm.timingPoints, difficulty: bm.difficulty,
      editor: bm.editor, general: bm.general, metadata: bm.metadata, rawSections: bm.rawSections ?? {},
    });
  }

  restore(bm: Beatmap, s: BeatmapSnapshot): void {
    bm.hitObjects = deepCopy(s.hitObjects);
    bm.timingPoints = deepCopy(s.timingPoints);
    bm.difficulty = deepCopy(s.difficulty);
    bm.editor = deepCopy(s.editor);
    bm.general = deepCopy(s.general);
    bm.metadata = deepCopy(s.metadata);
    bm.rawSections = deepCopy(s.rawSections ?? {}); // v209
  }

  pushSnapshot(bm: Beatmap): void {
    this.undoStack.push(this.snapshot(bm));
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
    // v140: 入栈不置脏；脏标记仍由 store.emit() 按内容指纹对比。
  }
}
