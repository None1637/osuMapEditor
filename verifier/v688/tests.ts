// v688 纯函数断言: 弹簧锚点 (Anchor Stamp) 防冻预算 — 记住的超密集设置不再同步展开海量节点
import {
  ANCHOR_STAMP_LIMITS, computeAnchorStamp, normalizeAnchorStampParams, defaultAnchorStampTemplate,
  newRule, type AnchorStampParams,
} from '../../src/osu/convert/anchorStamp';
import type { Beatmap, HitObject, TimingPoint } from '../../src/osu/parser';

let failures = 0;
function assert(cond: boolean, msg: string) { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); }
const tp: TimingPoint = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
const bm: Beatmap = { hitObjects: [], timingPoints: [tp], difficulty: { sliderMultiplier: 1.4 }, editor: {}, general: {}, metadata: {} } as unknown as Beatmap;
const main = (length: number): HitObject => ({ id: 1, type: 'slider', x: 100, y: 192, time: 0, curveType: 'L',
  curvePoints: [{ x: 100 + length, y: 192 }], slides: 1, length, newCombo: false, comboSkip: 0, hitSound: 0 });
const params = (den: number, count = 1, length = 500): AnchorStampParams => ({
  keepDuration: false,
  rules: Array.from({ length: count }, (_, i) => ({ ...newRule(i + 1), uid: 'r' + i, intervalNum: 1, intervalDen: den })),
});

// 1) 正常密度仍能出结果 (预算不误伤日常弹簧)
{
  const r = computeAnchorStamp(bm, main(500), params(64));
  assert(!!r.object && r.stamps > 200, `1/64 拍 on 500px 正常生成 (stamps=${r.stamps})`);
  assert(r.object!.curvePoints!.length > r.stamps, '结果确实有大量控制点');
  assert(!r.warnings.some(w => /too dense|弹簧太密/.test(w)), '正常密度无 too dense 警告');
}

// 2) 用户反馈: 记住的过密设置 — 先撞预算, 返回空预览 + 可操作警告, 不生成海量节点
{
  const dense = [...Array(1)].map(() => ({ ...newRule(1), intervalNum: 1, intervalDen: 64 }));
  const p: AnchorStampParams = { keepDuration: true, rules: dense };
  const t0 = performance.now();
  const r = computeAnchorStamp(bm, main(50000), p);
  const dt = performance.now() - t0;
  assert(r.object === null && r.applyTiming === null && r.svLines.length === 0, '足够密的设置: 预览对象/绿线都是空 (不应用、不渲染)');
  assert(r.warnings.some(w => /too dense|弹簧太密/i.test(w)), `给出 too dense 警告 (${r.warnings[0] || 'none'})`);
  assert(dt < 1000, `防冻提前退出迅速 (50000px 1/64: ${dt.toFixed(1)}ms < 1000ms)`);
}

// 3) 多规则累计也受同一预算约束 (不是只限单规则)
{
  const r = computeAnchorStamp(bm, main(5000), params(128, 10));
  assert(r.object === null && r.warnings.some(w => /too dense|弹簧太密/i.test(w)), '多规则累计超预算同样拒绝');
}

// 4) 超大模板直接跳过 (避免 measure/渲染时卡死)
{
  const pts = Array.from({ length: ANCHOR_STAMP_LIMITS.maxTemplatePoints + 1 }, (_, i) => ({ x: i, y: 0 }));
  const p: AnchorStampParams = { keepDuration: false, rules: [{ ...newRule(1), template: { curveType: 'L', points: pts }, intervalNum: 1, intervalDen: 4 }] };
  const r = computeAnchorStamp(bm, main(500), p);
  assert(r.object === null && r.warnings.some(w => /template too complex|模板过于复杂/i.test(w)), '超大模板被跳过并警告');
}

// 5) 持久化参数载入: 规则数封顶 24; 旧存档迁移字段保持
{
  const many = { rules: Array.from({ length: 30 }, (_, i) => ({ ...newRule(i + 1), uid: '', rotate: undefined as unknown as number })), keepDuration: true };
  const n = normalizeAnchorStampParams(many as unknown as AnchorStampParams);
  assert(n.rules.length === ANCHOR_STAMP_LIMITS.maxRules, `normalize 把 30 条裁到 ${ANCHOR_STAMP_LIMITS.maxRules} 条 (防 DOM 爆炸)`);
  assert(n.rules[0].uid === 'legacy-0' && n.rules[0].rotate === 90, '旧存档补 uid / 默认 90° 保持');
  assert(n.rules[0].template && n.rules[0].template.points.length === 2, '缺失模板补默认两点直线');
}

// 6) 极限参数边界: 间隔 < 1px 仍按旧规则跳过 (不因除零/死循环引入新回归)
{
  const r = computeAnchorStamp(bm, main(500), params(4096));
  assert(r.object === null && r.warnings.some(w => /interval too small|间隔过小/i.test(w)), '步长 <1px: 原跳过警告保持');
}

if (failures) { console.error(`v688 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v688 tests.ts: 全部断言通过');
