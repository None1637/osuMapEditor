// v709 数值测试: 测试游玩判定/计分按本地 lazer 对齐
//   OsuModRelax.RELAX_LENIENCY=12 / SliderTickJudgement=LargeTickHit(30) / SliderTailHit(150, 漏判 IgnoreMiss)
//   ScoreProcessor.Accuracy + ComputeTotalScore (500000*acc*comboProgress + 500000*acc^5*accuracyProgress + bonus)
//   SliderInputManager 跟随区滞回 (跟踪 2.4r / 重新开始 1r) / HitReceptor 一次按键命中光标下全部可判物件
import {
  RELAX_LENIENCY, hitWindows, judgeDelta, TestScore, spinnerMaximumBonus,
} from '../../src/osu/gameplay/judgement';
import { TestPlaySession, TESTPLAY_LEAD_BACK } from '../../src/osu/gameplay/testPlaySession';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg);
};
const section = (name: string) => console.log('== ' + name);

const tp = (time: number, beatLength: number): TimingPoint => ({
  time, beatLength, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 100, uninherited: true, effects: 0,
});
const obj = (id: number, time: number, extra: Partial<HitObject> = {}): HitObject => ({
  id, type: 'circle', x: 256, y: 192, time, ...extra,
} as HitObject);
const mkBm = (hitObjects: HitObject[]): Beatmap => ({
  hitObjects, timingPoints: [tp(0, 500)],
  difficulty: { cs: 4, od: 5, sliderMultiplier: 1.4, sliderTickRate: 1 },
  editor: {}, general: {}, metadata: {},
} as unknown as Beatmap);
const sliderBm = () => mkBm([obj(1, 7000, {
  type: 'slider', x: 100, y: 100, curveType: 'L', curvePoints: [{ x: 300, y: 100 }], slides: 1, length: 200,
} as Partial<HitObject>)]);

section('Relax 自动击打时机 (lazer OsuModRelax.RELAX_LENIENCY)');
{
  assert(RELAX_LENIENCY === 12, 'RELAX_LENIENCY = 12');
  const win = hitWindows(5);
  assert(judgeDelta(-win.meh, win) === 'meh', 'OD5 在 meh 窗口边缘 (-149.5ms) 的判定是 50');
  assert(judgeDelta(-RELAX_LENIENCY, win) === 'great', '-12ms 落在 great 窗口');

  const bm = mkBm([obj(1, 1000, { x: 100, y: 100 }), obj(2, 3000, { x: 300, y: 100 })]);
  const s = new TestPlaySession(bm, 0);
  // 光标已就位, 比旧实现更早进入 meh 窗口: 当前不得自动击打
  s.update(1000 - win.meh, { x: 100, y: 100 }, false, true);
  s.update(1000 - 50, { x: 100, y: 100 }, false, true);
  assert(s.score.baseScore === 0 && s.score.counts.great === 0, '进入 meh 窗口后但未到 -12ms: 不自动击打 (旧实现此处会判 50)');
  s.update(1000 - RELAX_LENIENCY, { x: 100, y: 100 }, false, true);
  assert(s.score.counts.great === 1 && s.score.baseScore === 300, '到 StartTime-12ms 自动击打 → great');

  // 光标在 -12 之后才移到物件上: 按到位时的实际 delta 判定 (lazer: CanBeHit + IsHovered)
  s.update(3000 - RELAX_LENIENCY, { x: 0, y: 0 }, false, true);
  s.update(3000 + 70, { x: 300, y: 100 }, false, true);
  assert(s.score.counts.ok === 1 && s.score.baseScore === 400, '迟到位 (+70ms) → 按实际 delta 判 ok (100)');
}

section('slider tick / tail 判定 (lazer SliderTickJudgement=LargeTickHit, SliderTailHit)');
{
  const bm = sliderBm();
  const s = new TestPlaySession(bm, 0);
  assert(s.score.maximumAccuracyJudgements === 3 && s.score.maxBaseScore === 0, '整图准确率判定数 = 头+tick+尾 = 3');
  s.hit(7000, { x: 100, y: 100 });
  assert(s.score.baseScore === 300 && s.score.combo === 1, '头 great: 300 分 combo 1');
  s.update(7501, { x: 240, y: 100 }, true);
  assert(s.score.baseScore === 330 && s.score.combo === 2, 'tick 命中: +30 (LargeTickHit) 且 combo +1');
  s.update(7680, { x: 100, y: 300 }, true);
  assert(s.score.baseScore === 330 && s.score.counts.miss === 0, 'tail 漏判: 不加分且不计 Miss (IgnoreMiss)');
  assert(s.score.combo === 2, 'tail 漏判不打断 combo');
  {
    const sc = new TestScore();
    sc.hp = 0.5;
    sc.apply('sliderTailMiss');
    assert(sc.hp === 0.5, 'tail 漏判血量变化 0 (原实现 -0.05)');
    assert(sc.baseScore === 0 && sc.maxBaseScore === 150 && sc.accuracy === 0, 'tail 漏判仍占准确率满分 150 (acc 0)');
  }
  assert(Math.abs(s.score.accuracy - 330 / 480) < 1e-9,
    `准确率含 tick/tail: 330/480 = ${(330 / 480).toFixed(6)} (实际 ${s.score.accuracy.toFixed(6)})`);

  const s2 = new TestPlaySession(bm, 0);
  s2.hit(7000, { x: 100, y: 100 });
  s2.update(7501, { x: 0, y: 0 }, false);
  assert(s2.score.combo === 0 && s2.score.baseScore === 300, 'tick 漏判 (LargeTickMiss) 断 combo, 不加分');
  assert(Math.abs(s2.score.accuracy - 300 / 330) < 1e-9, 'tick 漏判进入准确率分母 (300/330)');

  const s3 = new TestPlaySession(bm, 0);
  s3.hit(7000, { x: 100, y: 100 });
  s3.update(7501, { x: 240, y: 100 }, true);
  s3.update(7670, { x: 240, y: 100 }, true); // 7670 < 7678.29, 尾还未判
  assert(s3.score.baseScore === 330, 'tail 判定前 (-36ms 宽限之前) 不提前结算');
}

section('一次按键判所有光标下可判物件 (lazer HitReceptor)');
{
  const bm = mkBm([obj(1, 1000, { x: 200, y: 200 }), obj(2, 1020, { x: 200, y: 200 })]);
  const s = new TestPlaySession(bm, 0);
  s.hit(1010, { x: 200, y: 200 });
  assert(s.score.counts.great === 2 && s.score.combo === 2, '叠放在一起的两个圈同时进入窗口: 一次按键两个都判 great');
}

section('跟随区滞回 (lazer SliderInputManager: 跟踪 2.4r, 重新开始 1r)');
{
  const s = new TestPlaySession(sliderBm(), 0);
  const r = s.radius;
  s.hit(7000, { x: 100, y: 100 });
  const at = (t: number, off: number) => {
    const ball = s.autoCursorPos(t)!;
    return { x: ball.x + r * off, y: ball.y };
  };
  s.update(7010, at(7010, 1.5), true);
  assert(s.renderInfo().get(1)!.tracking === true, '头命中后 1.5r (大圈内) 可进入跟踪');
  s.update(7020, at(7020, 3), true);
  assert(s.renderInfo().get(1)!.tracking === false, '超出 2.4r → 丢失跟踪');
  s.update(7030, at(7030, 1.5), true);
  assert(s.renderInfo().get(1)!.tracking === false, '丢失后在 1.5r (大圈内但小圈外) 不能重新开始');
  s.update(7040, at(7040, 0.5), true);
  assert(s.renderInfo().get(1)!.tracking === true, '回到 1r 内 → 重新开始跟踪');
}

section('标准分 (lazer ScoreProcessor.ComputeTotalScore)');
{
  const bm = mkBm([obj(1, 1000), obj(2, 2000)]);
  const s = new TestPlaySession(bm, 0);
  const maxPortion = 300 * Math.sqrt(1) + 300 * Math.sqrt(2);
  assert(Math.abs(s.score.maximumComboPortion - maxPortion) < 1e-9, 'maximumComboPortion = 300×1 + 300×√2');
  assert(s.score.maximumAccuracyJudgements === 2, 'maximumAccuracyJudgements = 2');
  s.hit(1000, { x: 256, y: 192 });
  const exp1 = Math.round(500_000 * 1 * (300 / maxPortion) + 500_000 * 1 * (1 / 2));
  assert(s.score.score === exp1, `第一圈 great 中途分 = 500000×acc×comboProgress + 500000×acc^5×accuracyProgress = ${exp1} (实际 ${s.score.score})`);
  s.hit(2000, { x: 256, y: 192 });
  assert(s.score.score === 1_000_000 && s.score.accuracy === 1, '全部 great 完成 → 1,000,000 分 / 100%');

  const m = new TestPlaySession(bm, 0);
  m.update(1000 + hitWindows(5).meh + 1, { x: 0, y: 0 }, false); // 第一圈 miss
  m.hit(2000, { x: 256, y: 192 });
  const accM = 300 / 600;
  const expM = Math.round(500_000 * accM * (300 / maxPortion) + 500_000 * Math.pow(accM, 5) * 1);
  assert(m.score.score === expM, `miss + great: acc=0.5, comboProgress=300/max → ${expM} (实际 ${m.score.score})`);

  // prefill 也按 lazer markPreviousObjectsHit 计入 accuracyProgress 与 comboProgress
  const p = new TestPlaySession(bm, 1500);
  assert(p.startTime === Math.max(0, 1500 - TESTPLAY_LEAD_BACK) && p.score.accuracy === 1 && p.score.counts.great === 1,
    'editorTime 前物件满分预填 (lead-back 钳到 0)');
  const expP = Math.round(500_000 * 1 * (300 / maxPortion) + 500_000 * 1 * (1 / 2));
  assert(p.score.score === expP, `预填后的中途分与 lazer 一致 = ${expP} (实际 ${p.score.score})`);
}

section('转盘 bonus 分不进入准确率');
{
  const sc = new TestScore();
  sc.applySpinTick(false);
  sc.applySpinTick(true);
  assert(sc.bonusPortion === 60 && sc.baseScore === 0 && sc.maxBaseScore === 0 && sc.accuracy === 1,
    'SpinnerTick/SmallBonus 只进 bonusPortion, 不改变 accuracy');
  assert(spinnerMaximumBonus({ spinsRequired: 2, maxBonusSpins: 2 }) === 140, '转盘最大 bonus = 10×(2+2) + 50×2 = 140');

  const bm = mkBm([obj(1, 9000, { type: 'spinner', x: 256, y: 192, endTime: 10000 } as Partial<HitObject>)]);
  const s = new TestPlaySession(bm, 0);
  for (let t = 9000; t <= 10000; t += 25) {
    const th = ((t - 9000) / 1000) * 3 * 2 * Math.PI;
    s.update(t, { x: 256 + 100 * Math.cos(th), y: 192 + 100 * Math.sin(th) }, false);
  }
  s.update(10001, { x: 256, y: 192 }, false);
  assert(s.score.accuracy === 1 && s.score.bonusPortion === 30, '转盘不摇 3 圈: 判定 great, acc 100%, 圈 bonus 30');
}

if (failures) { console.error(`\nV709_TESTS_FAILED: ${failures}`); process.exit(1); }
console.log('\nV709_TESTS_PASSED');
