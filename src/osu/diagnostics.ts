// v658: 所有 window.__osu*/__perf* CDP 与性能探针统一在此声明和访问；全局键名保持不变。
export interface EditorDiagnostics {
  __osuDisplaySettings?: unknown;
  __osuMenuCmd?: unknown;
  __osuSetLang?: unknown;
  __osuSkin?: unknown;
  __osuStore?: unknown;
  __osuSnap?: unknown;
  __osuUpdateTest?: unknown;
  __osuToClient?: (x: number, y: number) => { x: number; y: number } | null;
  __osuToCanvas?: (x: number, y: number) => { x: number; y: number } | null;
  __osuComboAt?: (id: number) => { combo: number; index: number } | null;
  __invalidatePath?: (id?: number) => void;
  __perfScene?: number[];
  __perfSel?: number[];
  __perfRender?: number[];
  __perfMove?: number[];
  __perfTlA?: number[];
  __perfTlB?: number[];
  __sceneDbg?: { rebuilds: number; prevKey: string; diff: string };
  __dragPath?: string;
  __placeGhost?: unknown;
  __dragState?: unknown;
// v658: 诊断字段集中声明。
  __tpPerf?: Record<string, number[]>;
  __tpSkip?: Record<string, boolean>;
  // v709: 测试游玩计分器探针 (验证器读取 acc / 各判定计数; 与 __tpPerf 同生命周期)
  __tpScore?: {
    accuracy: number; score: number; combo: number; maxCombo: number; hp: number;
    baseScore: number; maxBaseScore: number; counts: Record<string, number>;
    bonusPortion: number; accuracyJudgements: number; maximumAccuracyJudgements: number;
    comboPortion: number; maximumComboPortion: number;
  };
// v658: 诊断字段集中声明。
}

export function diagnostics(): EditorDiagnostics {
  return window as unknown as EditorDiagnostics;
}

export type DiagnosticSampleKey = '__perfScene' | '__perfSel' | '__perfRender' | '__perfMove' | '__perfTlA' | '__perfTlB';

/** 保留原有按需建数组与 900 样本上限。 */
export function recordDiagnosticSample(key: DiagnosticSampleKey, value: number) {
  const d = diagnostics();
  const samples = (d[key] ??= []);
  samples.push(value);
  if (samples.length > 900) samples.splice(0, samples.length - 900);
}
