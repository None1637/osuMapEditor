// src/osu/sliderGeometry.ts
var BEZIER_FLAT_TOL_SQ = 0.25 * 0.25 * 4;

// src/osu/parser.ts
var nextId = 1;
function genId() {
  return nextId++;
}
function timingAt(points, time) {
  let red = points.find((p) => p.uninherited) ?? { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
  let green = null;
  for (const p of points) {
    if (p.time > time + 1e-6) break;
    if (p.uninherited) {
      red = p;
      green = null;
    } else green = p;
  }
  return { red, green };
}
function svPointAt(points, time) {
  let green = null;
  for (const p of points) {
    if (p.time > time + 1e-6) break;
    if (p.uninherited) green = null;
    else green = p;
  }
  return green;
}
function sliderVelocityAt(points, time, sliderMultiplier) {
  const { red } = timingAt(points, time);
  const green = svPointAt(points, time);
  let sv = 1;
  if (green && green.beatLength < 0) sv = -100 / green.beatLength;
  return 100 * sliderMultiplier * sv / red.beatLength;
}

// src/osu/transform.ts
function objectPoints(o) {
  if (o.type === "slider") return [{ x: o.x, y: o.y }, ...o.curvePoints ?? []];
  if (o.type === "circle") return [{ x: o.x, y: o.y }];
  return [];
}
function selectionCenter(objs) {
  let sumX = 0, sumY = 0, n = 0;
  for (const o of objs) for (const p of objectPoints(o)) {
    sumX += p.x;
    sumY += p.y;
    n++;
  }
  return n ? { x: sumX / n, y: sumY / n } : null;
}

// src/osu/timingEdit.ts
function effectivePointAt(points, time, uninherited) {
  let best = null;
  for (const p of points) {
    if (p.uninherited !== uninherited || p.time > time) continue;
    if (!best || p.time > best.time) best = p;
  }
  return best;
}
function defaultNewPoint(points, time, uninherited) {
  const eff = effectivePointAt(points, time, uninherited);
  if (eff) return { ...eff, time };
  return {
    time,
    beatLength: uninherited ? 500 : -100,
    meter: 4,
    sampleSet: 1,
    sampleIndex: 0,
    volume: 80,
    uninherited,
    effects: 0
  };
}

// src/osu/duplicate.ts
var DEFAULT_DUPLICATE_PARAMS = {
  count: 2,
  intervalBeats: 1,
  rotateDeg: 0,
  dx: 0,
  dy: 0,
  copyGreenLines: false,
  scalePerCopy: 0,
  scaleSlidersGreenLines: false,
  mirrorRepeat: false,
  mirrorAxis: "vertical",
  // v437
  mirrorAxisP1: { x: 176, y: 192 },
  mirrorAxisP2: { x: 336, y: 192 }
  // v582
};
var deepCopy = (v) => JSON.parse(JSON.stringify(v));
function duplicateCopyScale(scalePerCopy, i) {
  const base = Math.max(0, 1 + scalePerCopy);
  return Math.max(0.1, Math.pow(base, i));
}
function advanceByBeats(points, from, beats) {
  const reds = points.filter((p) => p.uninherited);
  if (!reds.length || beats <= 0) return from;
  let ri = 0;
  while (ri < reds.length - 1 && reds[ri + 1].time <= from + 1e-6) ri++;
  let t = from, rem = beats;
  for (; ; ) {
    const red = reds[ri];
    const next = reds[ri + 1];
    if (!next) return t + rem * red.beatLength;
    const avail = (next.time - t) / red.beatLength;
    if (rem <= avail + 1e-9) return t + rem * red.beatLength;
    rem -= avail;
    t = next.time;
    ri++;
  }
}
function computeDuplicate(bm, objs, origin, p) {
  if (!objs.length || p.count < 1) return [];
  const c = origin === "playfield" ? { x: 256, y: 192 } : origin === "selection" ? selectionCenter(objs) : origin;
  if (!c) return [];
  const sorted = [...objs].sort((a, b) => a.time - b.time);
  const ax = p.mirrorAxisP2.x - p.mirrorAxisP1.x, ay = p.mirrorAxisP2.y - p.mirrorAxisP1.y;
  const axisLen2 = ax * ax + ay * ay;
  if (p.mirrorRepeat && p.mirrorAxis === "custom" && axisLen2 < 1e-9) return [];
  const out = [];
  for (let i = 1; i <= p.count; i++) {
    const r = p.rotateDeg * i * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
    const tx = p.dx * i, ty = p.dy * i;
    const s = duplicateCopyScale(p.scalePerCopy, i);
    const mirrorOn = p.mirrorRepeat && i % 2 === 1;
    const rotS = (p0, k) => ({
      x: c.x + (p0.x - c.x) * k * cos - (p0.y - c.y) * k * sin,
      y: c.y + (p0.x - c.x) * k * sin + (p0.y - c.y) * k * cos
    });
    const rot = (p0, k) => {
      let q = rotS(p0, k);
      if (mirrorOn && p.mirrorAxis === "custom") {
        const t = ((q.x - p.mirrorAxisP1.x) * ax + (q.y - p.mirrorAxisP1.y) * ay) / axisLen2;
        const fx = p.mirrorAxisP1.x + t * ax, fy = p.mirrorAxisP1.y + t * ay;
        q = { x: 2 * fx - q.x, y: 2 * fy - q.y };
      } else if (mirrorOn) q = p.mirrorAxis === "horizontal" ? { x: q.x, y: 2 * c.y - q.y } : { x: 2 * c.x - q.x, y: q.y };
      return { x: q.x + tx, y: q.y + ty };
    };
    for (const o of sorted) {
      const cl = deepCopy(o);
      cl.id = genId();
      cl.time = Math.round(advanceByBeats(bm.timingPoints, o.time, p.intervalBeats * i));
      if (cl.endTime !== void 0) cl.endTime = Math.round(advanceByBeats(bm.timingPoints, o.endTime ?? o.time, p.intervalBeats * i));
      if (o.type !== "spinner") {
        const k = o.type === "slider" && !p.scaleSlidersGreenLines ? 1 : s;
        const h = rot(o, k);
        cl.x = Math.round(h.x);
        cl.y = Math.round(h.y);
        if (o.type === "slider") {
          cl.curvePoints = (o.curvePoints ?? []).map((pt) => {
            const q = rot(pt, k);
            return { ...pt, x: Math.round(q.x), y: Math.round(q.y) };
          });
          if (k !== 1) cl.length = Math.round((o.length ?? 0) * k * 100) / 100;
        }
      }
      out.push(cl);
    }
  }
  return out;
}
function computeDuplicateScaleTiming(bm, objs, p, base) {
  if (!p.scaleSlidersGreenLines || !objs.length || p.count < 1) return [];
  const sliders = objs.filter((o) => o.type === "slider").sort((a, b) => a.time - b.time);
  if (!sliders.length) return [];
  const sm = bm.difficulty.sliderMultiplier;
  const basePts = [...bm.timingPoints, ...base].sort((a, b) => a.time - b.time);
  const svAt = (t) => {
    let sv = 1;
    for (const q of basePts) {
      if (q.time > t + 1e-6) break;
      if (q.uninherited) sv = 1;
      else if (q.beatLength < 0) sv = -100 / q.beatLength;
    }
    return sv;
  };
  const green = (time, sv) => {
    const g = defaultNewPoint(basePts, time, false);
    g.time = Math.round(time);
    g.beatLength = -100 / sv;
    return g;
  };
  const restores = /* @__PURE__ */ new Map(), heads = /* @__PURE__ */ new Map();
  for (let i = 1; i <= p.count; i++) {
    const s = duplicateCopyScale(p.scalePerCopy, i);
    if (Math.abs(s - 1) < 1e-9) continue;
    for (const o of sliders) {
      const head = Math.round(advanceByBeats(bm.timingPoints, o.time, p.intervalBeats * i));
      const hg = green(head, svAt(head) * s);
      heads.set(hg.time, hg);
      const merged = [...basePts, ...heads.values()].sort((a, b) => a.time - b.time);
      const vel = sliderVelocityAt(merged, head, sm);
      const tail = head + (o.slides ?? 1) * (o.length ?? 0) * s / vel;
      restores.set(Math.round(tail), green(tail, svAt(tail)));
    }
  }
  return [...new Map([...restores, ...heads]).values()];
}

// verifier/v116/tests.ts
var failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error("  FAIL:", msg);
  } else console.log("  ok:", msg);
}
function section(name) {
  console.log("== " + name);
}
var near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
var tp = (time, beatLength, uninherited) => ({
  time,
  beatLength,
  meter: 4,
  sampleSet: 1,
  sampleIndex: 0,
  volume: 80,
  uninherited,
  effects: 0
});
var circle = (id, x, time) => ({ id, type: "circle", x, y: 192, time });
var slider = (id, time) => ({
  id,
  type: "slider",
  x: 256,
  y: 192,
  time,
  curveType: "L",
  curvePoints: [{ x: 356, y: 192 }],
  slides: 1,
  length: 100
});
var bmOf = (points) => ({
  hitObjects: [],
  timingPoints: points,
  difficulty: { sliderMultiplier: 1 },
  editor: {},
  general: {},
  metadata: {}
});
var P = (patch) => ({ ...DEFAULT_DUPLICATE_PARAMS, ...patch });
section("\u7F29\u653E/\u4EFD: 0.1 => \u7B2C 1 \u4EFD 1.1x, \u7B2C 2 \u4EFD 1.21x (\u9010\u4EFD\u8FDE\u4E58, \u7ED5\u9009\u533A\u4E2D\u5FC3)");
{
  const bm = bmOf([tp(0, 500, true)]);
  const objs = [circle(1, 200, 1e3), circle(2, 312, 1500)];
  const out = computeDuplicate(bm, objs, "selection", P({ count: 2, intervalBeats: 1, scalePerCopy: 0.1 }));
  assert(out[0].x === 194 && out[1].x === 318, `\u7B2C 1 \u4EFD 1.1x (\u5B9E\u9645 ${out[0].x}/${out[1].x})`);
  assert(out[2].x === 188 && out[3].x === 324, `\u7B2C 2 \u4EFD 1.21x (\u5B9E\u9645 ${out[2].x}/${out[3].x})`);
  assert(out[0].time === 1500 && out[2].time === 2e3, "\u65F6\u95F4\u504F\u79FB\u4E0D\u53D7\u7F29\u653E\u5F71\u54CD (\u5404 +i\xD71 \u62CD = 500ms)");
}
section("\u7F29\u653E/\u4EFD: -0.1 => \u7B2C 1 \u4EFD 0.9x, \u7B2C 2 \u4EFD 0.81x (\u9010\u4EFD\u8FDE\u4E58)");
{
  const bm = bmOf([tp(0, 500, true)]);
  const objs = [circle(1, 200, 1e3), circle(2, 312, 1500)];
  const out = computeDuplicate(bm, objs, "selection", P({ count: 2, intervalBeats: 1, scalePerCopy: -0.1 }));
  assert(out[0].x === 206 && out[1].x === 306, `\u7B2C 1 \u4EFD 0.9x (\u5B9E\u9645 ${out[0].x}/${out[1].x})`);
  assert(out[2].x === 211 && out[3].x === 301, `\u7B2C 2 \u4EFD 0.81x (\u5B9E\u9645 ${out[2].x}/${out[3].x})`);
}
section("v116/v691: \u6ED1\u6761\u7F29\u653E\u7531\u300C\u540C\u65F6\u7F29\u653E\u6ED1\u6761\u300D\u52FE\u9009\u6846\u663E\u5F0F\u95E8\u63A7; \u52FE\u9009\u540C\u65F6\u8865\u8865\u507F\u7EFF\u7EBF");
{
  const bm = bmOf([tp(0, 500, true)]);
  const objs = [slider(1, 1e3)];
  const off = computeDuplicate(bm, objs, "playfield", P({ count: 1, intervalBeats: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: false }));
  assert(off[0].x === 256 && off[0].curvePoints[0].x === 356 && off[0].length === 100, "\u672A\u52FE\u9009: \u6ED1\u6761\u51E0\u4F55/\u957F\u5EA6\u4FDD\u6301\u539F\u6837 (\u4E0D\u7F29\u653E)");
  assert(computeDuplicateScaleTiming(bm, objs, P({ count: 1, intervalBeats: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: false }), []).length === 0, "\u672A\u52FE\u9009: \u4E0D\u751F\u6210\u8865\u507F\u7EFF\u7EBF");
  const on = computeDuplicate(bm, objs, "playfield", P({ count: 1, intervalBeats: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: true }));
  assert(on[0].x === 256 && on[0].curvePoints[0].x === 366, `\u52FE\u9009: \u63A7\u5236\u70B9 1.1x (\u5B9E\u9645 ${on[0].curvePoints[0].x})`);
  assert(near(on[0].length ?? 0, 110), `\u52FE\u9009: \u50CF\u7D20\u957F\u5EA6 110 (\u5B9E\u9645 ${on[0].length})`);
}
section("\u8865\u507F\u7EFF\u7EBF: \u5934 SV\xD7s / \u5C3E\u8FD8\u539F, \u62F7\u8D1D\u65F6\u957F\u4E0E\u539F\u4EF6\u4E00\u81F4");
{
  const bm = bmOf([tp(0, 500, true)]);
  const objs = [slider(1, 1e3)];
  const p = P({ count: 1, intervalBeats: 2, scalePerCopy: 0.1, scaleSlidersGreenLines: true });
  const gs = computeDuplicateScaleTiming(bm, objs, p, []);
  assert(gs.length === 2, `\u751F\u6210 2 \u6761\u7EFF\u7EBF (\u5B9E\u9645 ${gs.length})`);
  const head = gs.find((g) => g.time === 2e3), tail = gs.find((g) => g.time !== 2e3);
  assert(near(head.beatLength, -100 / 1.1), `\u5934\u7EFF\u7EBF SV=1.1x (beatLength ${head.beatLength.toFixed(3)})`);
  assert(tail.time === 2500 && near(tail.beatLength, -100), `\u5C3E 2500 \u8FD8\u539F SV=1.0 (\u5B9E\u9645 ${tail.time}/${tail.beatLength})`);
}
section("\u8865\u507F\u7EFF\u7EBF: \u751F\u6548 SV \u4E3A\u4E58\u7B97\u57FA\u51C6 (\u5DF2\u6709 2.0x \u7EFF\u7EBF => \u5934 2.2x, \u5C3E\u8FD8\u539F 2.0x)");
{
  const bm = bmOf([tp(0, 500, true), tp(0, -50, false)]);
  const objs = [slider(1, 1e3)];
  const p = P({ count: 1, intervalBeats: 2, scalePerCopy: 0.1, scaleSlidersGreenLines: true });
  const gs = computeDuplicateScaleTiming(bm, objs, p, []);
  const head = gs.find((g) => g.time === 2e3), tail = gs.find((g) => g.time !== 2e3);
  assert(near(head.beatLength, -100 / 2.2), `\u5934 SV=2.2x (\u5B9E\u9645 ${head.beatLength.toFixed(3)})`);
  assert(tail.time === 2250 && near(tail.beatLength, -50), `\u5C3E 2250 \u8FD8\u539F SV=2.0x (\u5B9E\u9645 ${tail.time}/${tail.beatLength})`);
}
section("\u8865\u507F\u7EFF\u7EBF: \u4E0D\u52FE\u9009/\u7F29\u653E\u4E3A 0/\u65E0\u6ED1\u6761 => \u4E0D\u751F\u6210");
{
  const bm = bmOf([tp(0, 500, true)]);
  const objs = [slider(1, 1e3)];
  assert(computeDuplicateScaleTiming(bm, objs, P({ count: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: false }), []).length === 0, "\u672A\u52FE\u9009 => \u7A7A");
  assert(computeDuplicateScaleTiming(bm, objs, P({ count: 1, scalePerCopy: 0, scaleSlidersGreenLines: true }), []).length === 0, "\u7F29\u653E 0 => \u7A7A");
  assert(computeDuplicateScaleTiming(bm, [circle(1, 256, 1e3)], P({ count: 1, scalePerCopy: 0.1, scaleSlidersGreenLines: true }), []).length === 0, "\u65E0\u6ED1\u6761 => \u7A7A");
}
section("\u591A\u4EFD: \u7B2C 2 \u4EFD s=1.21 \u72EC\u7ACB\u751F\u6210, \u5404\u4EFD\u65F6\u957F\u5747\u4E0D\u53D8");
{
  const bm = bmOf([tp(0, 500, true)]);
  const objs = [slider(1, 1e3)];
  const p = P({ count: 2, intervalBeats: 4, scalePerCopy: 0.1, scaleSlidersGreenLines: true });
  const gs = computeDuplicateScaleTiming(bm, objs, p, []);
  const heads = gs.filter((g) => g.beatLength !== -100).map((g) => g.time).sort((a, b) => a - b);
  assert(JSON.stringify(heads) === JSON.stringify([3e3, 5e3]), `\u4E24\u4EFD\u5934\u90E8\u7EFF\u7EBF [${heads}]`);
  assert(gs.some((g) => g.time === 5e3 && near(g.beatLength, -100 / 1.21)), "\u4EFD2 \u5934 SV=1.21x");
  assert(gs.filter((g) => near(g.beatLength, -100)).length === 2, "\u4E24\u6761\u8FD8\u539F\u7EFF\u7EBF");
}
section("\u56DE\u5F52: scalePerCopy \u9ED8\u8BA4 0 \u65F6 computeDuplicate \u884C\u4E3A\u4E0E v65 \u5B8C\u5168\u4E00\u81F4");
{
  const bm = bmOf([tp(0, 500, true)]);
  const objs = [circle(1, 200, 1e3)];
  const out = computeDuplicate(bm, objs, "selection", P({ count: 1, intervalBeats: 1, rotateDeg: 90 }));
  assert(out[0].x === 200 && out[0].y === 192 && out[0].time === 1500, "\u9ED8\u8BA4\u53C2\u6570\u884C\u4E3A\u4E0D\u53D8");
}
console.log(failures ? `
V116_TESTS_FAILED: ${failures}` : "\nV116_TESTS_PASSED");
process.exit(failures ? 1 : 0);
