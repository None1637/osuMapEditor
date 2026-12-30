// v287: 测试游玩判定/计分/血量 — 移植 lazer
//   osu.Game.Rulesets.Osu/Scoring/OsuHitWindows.cs (判定窗)
//   osu.Game/Rulesets/Judgements/Judgement.cs (NumericResultFor / HealthIncreaseFor, DEFAULT_MAX_HEALTH_INCREASE=0.05)
//   osu.Game/Rulesets/Scoring/HitResult.cs (AffectsCombo / AffectsAccuracy)
//   osu.Game.Rulesets.Osu/Objects/Spinner.cs (SpinsRequired/MaximumBonusSpins) + DrawableSpinner.cs (结束判定)
// v709: 按本地 lazer 源码逐项校准:
//   - SliderTick / SliderRepeat 的 Judgement.MaxResult = HitResult.LargeTickHit (30 分, 影响 combo 与准确率), 不是 SmallTickHit (10)
//   - SliderTail 的 MaxResult = HitResult.SliderTailHit (150 分); 漏判时 MinResult = HitResult.IgnoreMiss (不扣血、不断 combo、不计分)
//   - 准确率 = baseScore / maxBaseScore, 仅统计 MaxResult.AffectsAccuracy() 的判定 (slider tick/tail 都计入)
//   - 总分 = 500000 × acc × comboProgress + 500000 × acc^5 × accuracyProgress + bonusPortion
//     (ScoreProcessor.ComputeTotalScore, comboProgress / accuracyProgress 的满分在会话构造时预统计)
import { difficultyRange } from '../starrating/preprocessing';

/** lazer OsuModRelax.RELAX_LENIENCY: 自动击打在物件开始时间前 12ms 触发 (落入 great 窗口) */
export const RELAX_LENIENCY = 12;

/** lazer OsuHitWindows: great/ok/meh 窗口 (ms, 单边); miss 固定 400 (不用于 osu! 判定, 仅记录) */
export interface HitWindows { great: number; ok: number; meh: number; miss: number }

/** v287: 对应 lazer OsuHitWindows.SetDifficulty — floor(DifficultyRange(od, range)) - 0.5 */
export function hitWindows(od: number): HitWindows {
  return {
    great: Math.floor(difficultyRange(od, 80, 50, 20)) - 0.5,
    ok: Math.floor(difficultyRange(od, 140, 100, 60)) - 0.5,
    meh: Math.floor(difficultyRange(od, 200, 150, 100)) - 0.5,
    miss: 400,
  };
}

/** 主判定结果 (circle/slider头/spinner 结束) */
export type MainResult = 'great' | 'ok' | 'meh' | 'miss';
/** 滑条 nested 判定结果 (tick=小, repeat=大, tail=尾) */
export type NestedResult = 'smallTickHit' | 'smallTickMiss' | 'largeTickHit' | 'largeTickMiss' | 'sliderTailHit' | 'sliderTailMiss';
export type JudgeResult = MainResult | NestedResult;

/** v287: 按 |delta| 判定 (delta = 点击时间 - 物件时间); 超出 meh 窗口返回 null (过早点击忽略, lazer DrawableHitCircle 语义) */
export function judgeDelta(deltaMs: number, win: HitWindows): MainResult | null {
  const a = Math.abs(deltaMs);
  if (a <= win.great) return 'great';
  if (a <= win.ok) return 'ok';
  if (a <= win.meh) return 'meh';
  return null;
}

// v287: lazer Judgement.NumericResultFor (= ScoreProcessor.GetBaseScoreForResult)
export const NUMERIC_SCORE: Record<JudgeResult, number> = {
  great: 300, ok: 100, meh: 50, miss: 0,
  smallTickHit: 10, smallTickMiss: 0,
  largeTickHit: 30, largeTickMiss: 0,
  sliderTailHit: 150, sliderTailMiss: 0,
};

// v287: lazer Judgement.HealthIncreaseFor (DEFAULT_MAX_HEALTH_INCREASE=0.05)
// v709: 漏掉 slider tail 的结果是 IgnoreMiss → 血量变化 0 (原实现按 -0.05)
export const HEALTH_DELTA: Record<JudgeResult, number> = {
  great: 0.05, ok: 0.025, meh: 0.0025, miss: -0.10,
  smallTickHit: 0.025, smallTickMiss: -0.025,
  largeTickHit: 0.05, largeTickMiss: -0.05,
  sliderTailHit: 0.05, sliderTailMiss: 0,
};

// v287: lazer HitResult.AffectsCombo (SmallTick 不影响 combo; LargeTick 影响)
// v709: SliderTick/SliderRepeat 在 lazer 都是 LargeTickHit/LargeTickMiss → tick 漏判也会断 combo;
//   tail 漏判是 IgnoreMiss → 不影响 combo (原实现 smallTickMiss 不断 combo 的语义改由 LargeTickMiss 承担)
export const AFFECTS_COMBO: Record<JudgeResult, boolean> = {
  great: true, ok: true, meh: true, miss: true,
  smallTickHit: false, smallTickMiss: false,
  largeTickHit: true, largeTickMiss: true,
  sliderTailHit: true, sliderTailMiss: false,
};

const IS_HIT: Record<JudgeResult, boolean> = {
  great: true, ok: true, meh: true, miss: false,
  smallTickHit: true, smallTickMiss: false,
  largeTickHit: true, largeTickMiss: false,
  sliderTailHit: true, sliderTailMiss: false,
};

/** 各判定对应的满分 (maxResult) — prefill 与 maxBaseScore 用 */
export const MAX_OF: Record<JudgeResult, JudgeResult> = {
  great: 'great', ok: 'great', meh: 'great', miss: 'great',
  smallTickHit: 'smallTickHit', smallTickMiss: 'smallTickHit',
  largeTickHit: 'largeTickHit', largeTickMiss: 'largeTickHit',
  sliderTailHit: 'sliderTailHit', sliderTailMiss: 'sliderTailHit',
};

/** v287: 对应 lazer Spinner.ApplyDefaultsToSelf — CLEAR_RPM(90,150,225) / COMPLETE_RPM(250,380,430), gap=2 */
export function spinnerRequired(od: number, durationMs: number): { spinsRequired: number; maxBonusSpins: number } {
  const minRps = difficultyRange(od, 90, 150, 225) / 60;
  const maxRps = difficultyRange(od, 250, 380, 430) / 60;
  const sec = durationMs / 1000;
  const spinsRequired = Math.floor(minRps * sec + 0.0001); // lazer (int) 截断
  const maxBonusSpins = Math.max(0, Math.floor(maxRps * sec + 0.0001) - spinsRequired - 2);
  return { spinsRequired, maxBonusSpins };
}

/** v287: 对应 lazer DrawableSpinner 结束判定 (Progress = 完成圈数 / SpinsRequired) */
export function spinnerResult(progress: number): MainResult {
  if (progress >= 1) return 'great';
  if (progress > 0.9) return 'ok';
  if (progress > 0.75) return 'meh';
  return 'miss';
}

/** 转盘圈 tick 得分 (lazer: 要求内圈 SpinnerTick=SmallBonus 10 分; 超出圈 SpinnerBonusTick=LargeBonus 50 分) */
export const SPIN_TICK_SCORE = 10;
export const SPIN_BONUS_SCORE = 50;

/** 转盘最大 bonus 分 (lazer DrawableSpinner.MaximumBonusScore) — 仅影响总分的 bonus 部分 */
export function spinnerMaximumBonus(req: { spinsRequired: number; maxBonusSpins: number }): number {
  return SPIN_TICK_SCORE * (req.spinsRequired + 2) + SPIN_BONUS_SCORE * req.maxBonusSpins;
}

/** 整张谱面的计分满分 (session 构造时预统计, 对应 lazer SimulateAutoplay 后的 maximum*) */
export interface ScoreMaximums {
  maximumComboPortion: number;
  maximumAccuracyJudgements: number;
  maximumBonusPortion: number;
}

/**
 * v287/v709: 测试游玩计分器 — lazer ScoreProcessor 的移植
 * - accuracy 同 lazer: baseScore / maxBaseScore, 只统计影响准确率的判定 (含 slider tick/tail)
 * - score 同 lazer ComputeTotalScore: 500000×acc×comboProgress + 500000×acc^5×accuracyProgress + bonus
 * - combo: AffectsCombo 的 hit +1 / miss 清零; hp 钳 [0,1] 永不失败 (lazer EditorPlayer CheckModsAllowFailure=false)
 */
export class TestScore {
  baseScore = 0;
  maxBaseScore = 0;
  combo = 0;
  maxCombo = 0;
  hp = 1;
  counts: Record<MainResult, number> = { great: 0, ok: 0, meh: 0, miss: 0 };
  // v709: lazer ScoreProcessor 的累计量 (原实现只有 baseScore/maxBaseScore)
  comboPortion = 0;
  accuracyJudgements = 0;
  bonusPortion = 0;
  maximumComboPortion = 0;
  maximumAccuracyJudgements = 0;
  maximumBonusPortion = 0;

  /** v709: 整张谱面的满分统计 (由 TestPlaySession 构造时按全图判定序列计算) */
  setMaximums(m: ScoreMaximums) {
    this.maximumComboPortion = m.maximumComboPortion;
    this.maximumAccuracyJudgements = m.maximumAccuracyJudgements;
    this.maximumBonusPortion = m.maximumBonusPortion;
  }

  /** 判定前必须先登记该判定的满分 (判定发生顺序 = max 登记顺序) */
  apply(r: JudgeResult) {
    const maxScore = NUMERIC_SCORE[MAX_OF[r]];
    this.maxBaseScore += maxScore;
    this.accuracyJudgements++; // v709: 所有判定的 MaxResult 都影响准确率 (Great/LargeTickHit/SliderTailHit)
    this.baseScore += NUMERIC_SCORE[r];
    this.hp = Math.min(1, Math.max(0, this.hp + HEALTH_DELTA[r]));
    if (AFFECTS_COMBO[r]) {
      if (IS_HIT[r]) { this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); }
      else this.combo = 0;
    }
    // v709: lazer ScoreProcessor: 非 bonus 且可计分的判定把 maxResult 分 × combo^0.5 计入 combo portion;
    //   IgnoreMiss (slider tail 漏判) 不计分 → 不进入 combo portion; miss/largeTickMiss 的 combo 已清零 → 0
    if (r !== 'sliderTailMiss') this.comboPortion += maxScore * Math.sqrt(this.combo);
    if (r === 'great' || r === 'ok' || r === 'meh' || r === 'miss') this.counts[r]++;
  }

  /** 转盘圈 tick (lazer SpinnerTick=SmallBonus / SpinnerBonusTick=LargeBonus: 仅 bonus, 不进准确率分子分母) */
  applySpinTick(bonus: boolean) {
    this.bonusPortion += bonus ? SPIN_BONUS_SCORE : SPIN_TICK_SCORE;
  }

  /** lazer EditorPlayer.markPreviousObjectsHit — 以 MaxResult 记入判定 (准确率/连击/总分均按满分) */
  prefill(r: JudgeResult) {
    this.apply(MAX_OF[r]);
  }

  /** v422: 被动掉血 (lazer DrainingHealthProcessor 语义) — 血量钳 [0,1]; 永不失败规则不变 (掉空不判负) */
  drain(amount: number) {
    if (amount <= 0) return;
    this.hp = Math.min(1, Math.max(0, this.hp - amount));
  }

  get accuracy(): number { return this.maxBaseScore > 0 ? this.baseScore / this.maxBaseScore : 1; }

  /** v709: lazer ScoreProcessor.updateScore / ComputeTotalScore */
  get score(): number {
    const acc = this.accuracy;
    const comboProgress = this.maximumComboPortion > 0 ? this.comboPortion / this.maximumComboPortion : 1;
    const accuracyProgress = this.maximumAccuracyJudgements > 0
      ? this.accuracyJudgements / this.maximumAccuracyJudgements : 1;
    return Math.round(
      500_000 * acc * comboProgress
      + 500_000 * Math.pow(acc, 5) * accuracyProgress
      + this.bonusPortion,
    );
  }
}
