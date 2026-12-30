// src/osu/freehand/pathApproximator.ts
var BEZIER_TOLERANCE = 0.25;
var add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
var sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
var scale = (a, s) => ({ x: a.x * s, y: a.y * s });
var lenSq = (a) => a.x * a.x + a.y * a.y;
function bezierIsFlatEnough(controlPoints) {
  for (let i = 1; i < controlPoints.length - 1; i++) {
    const d = add(sub(controlPoints[i - 1], scale(controlPoints[i], 2)), controlPoints[i + 1]);
    if (lenSq(d) > BEZIER_TOLERANCE * BEZIER_TOLERANCE * 4) return false;
  }
  return true;
}
function bezierSubdivide(controlPoints) {
  const count = controlPoints.length;
  const midpoints = controlPoints.map((p) => ({ ...p }));
  const l = [];
  const r = new Array(count);
  for (let i = 0; i < count; i++) {
    l.push(midpoints[0]);
    r[count - i - 1] = midpoints[count - i - 1];
    for (let j = 0; j < count - i - 1; j++)
      midpoints[j] = scale(add(midpoints[j], midpoints[j + 1]), 0.5);
  }
  return [l, r];
}
function bezierApproximate(controlPoints, output) {
  const count = controlPoints.length;
  const [l0, r] = bezierSubdivide(controlPoints);
  const l = [...l0];
  for (let i = 0; i < count - 1; ++i) l.push(r[i + 1]);
  output.push(controlPoints[0]);
  for (let i = 1; i < count - 1; ++i) {
    const index = 2 * i;
    output.push(scale(add(add(l[index - 1], scale(l[index], 2)), l[index + 1]), 0.25));
  }
}
function bSplineToBezierInternal(controlPoints, degreeIn) {
  const degree = Math.min(degreeIn, controlPoints.length - 1);
  const pointCount = controlPoints.length - 1;
  const points = controlPoints.map((p) => ({ ...p }));
  const segments = [];
  if (degree === pointCount) {
    segments.push(points);
  } else {
    for (let i = 0; i < pointCount - degree; i++) {
      const subBezier = new Array(degree + 1);
      subBezier[0] = points[i];
      for (let j = 0; j < degree - 1; j++) {
        subBezier[j + 1] = points[i + 1];
        for (let k = 1; k < degree - j; k++) {
          const l = Math.min(k, pointCount - degree - i);
          points[i + k] = scale(add(scale(points[i + k], l), points[i + k + 1]), 1 / (l + 1));
        }
      }
      subBezier[degree] = points[i + 1];
      segments.push(subBezier);
    }
    segments.push(points.slice(pointCount - degree));
  }
  return { segments, degree };
}
function bSplineToPiecewiseLinear(controlPoints, degreeIn) {
  if (controlPoints.length < 2) return controlPoints.length === 0 ? [] : [{ ...controlPoints[0] }];
  const { segments } = bSplineToBezierInternal(controlPoints, degreeIn);
  const output = [];
  const stack = [...segments].reverse();
  while (stack.length > 0) {
    const parent = stack.pop();
    if (bezierIsFlatEnough(parent)) {
      bezierApproximate(parent, output);
      continue;
    }
    const [l, r] = bezierSubdivide(parent);
    stack.push(r);
    stack.push(l);
  }
  output.push(controlPoints[controlPoints.length - 1]);
  return output;
}
function bSplineToBezierSegments(controlPoints, degreeIn) {
  if (controlPoints.length < 2) return controlPoints.length === 0 ? [] : [[{ ...controlPoints[0] }]];
  return bSplineToBezierInternal(controlPoints, degreeIn).segments;
}

// src/osu/sliderGeometry.ts
function parseBSplineType(curveType) {
  const m = /^B(\d+)$/.exec(curveType ?? "");
  return m ? parseInt(m[1]) || 4 : null;
}
var SliderPath = class _SliderPath {
  points = [];
  // 等距采样点
  cumulative = [];
  // 每个采样点的累计长度
  totalLength = 0;
  constructor(curveType, controlPoints, expectedLength) {
    const raw = _SliderPath.computeRawPath(curveType, controlPoints);
    this.buildEvenSpacing(raw, expectedLength);
  }
  static computeRawPath(curveType, pts) {
    if (pts.length < 2) return pts.slice();
    const bSplineDeg = parseBSplineType(curveType);
    if (bSplineDeg !== null) return bsplineRawPath(pts, bSplineDeg);
    switch (curveType) {
      case "L":
        return linearPath(pts);
      case "P":
        return perfectArcPath(pts);
      case "C":
        return catmullPath(pts);
      default:
        return bezierPath(pts);
    }
  }
  buildEvenSpacing(raw, expectedLength) {
    const fine = [];
    const SEG = 1;
    for (let i = 0; i < raw.length - 1; i++) {
      const a = raw[i], b = raw[i + 1];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(d / SEG));
      for (let j = 0; j < n; j++) {
        const t = j / n;
        fine.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    fine.push(raw[raw.length - 1]);
    this.points = [];
    this.cumulative = [0];
    if (fine.length === 0) return;
    this.points.push(fine[0]);
    let acc = 0, since = 0;
    for (let i = 1; i < fine.length; i++) {
      const d = Math.hypot(fine[i].x - fine[i - 1].x, fine[i].y - fine[i - 1].y);
      if (acc + d >= expectedLength) {
        const t = d > 1e-9 ? (expectedLength - acc) / d : 0;
        this.points.push({ x: fine[i - 1].x + (fine[i].x - fine[i - 1].x) * t, y: fine[i - 1].y + (fine[i].y - fine[i - 1].y) * t });
        this.cumulative.push(expectedLength);
        acc = expectedLength;
        break;
      }
      acc += d;
      since += d;
      if (since > 0.5) {
        this.points.push(fine[i]);
        this.cumulative.push(acc);
        since = 0;
      }
    }
    const rawEndDup = raw.length >= 2 && raw[raw.length - 1].x === raw[raw.length - 2].x && raw[raw.length - 1].y === raw[raw.length - 2].y;
    if (!rawEndDup && acc < expectedLength && this.points.length >= 2) {
      const p1 = this.points[this.points.length - 1], p0 = this.points[this.points.length - 2];
      const dx = p1.x - p0.x, dy = p1.y - p0.y;
      const dl = Math.hypot(dx, dy);
      if (dl > 1e-6) {
        this.points.push({ x: p1.x + dx / dl * (expectedLength - acc), y: p1.y + dy / dl * (expectedLength - acc) });
        this.cumulative.push(expectedLength);
        acc = expectedLength;
      }
    }
    this.totalLength = Math.min(acc, expectedLength);
  }
  positionAt(length) {
    if (this.points.length === 0) return { x: 0, y: 0 };
    if (length <= 0) return this.points[0];
    if (length >= this.totalLength) return this.points[this.points.length - 1];
    let lo = 0, hi = this.cumulative.length - 1;
    while (lo < hi - 1) {
      const mid = lo + hi >> 1;
      if (this.cumulative[mid] <= length) lo = mid;
      else hi = mid;
    }
    const l0 = this.cumulative[lo], l1 = this.cumulative[hi];
    const t = l1 > l0 ? (length - l0) / (l1 - l0) : 0;
    return {
      x: this.points[lo].x + (this.points[hi].x - this.points[lo].x) * t,
      y: this.points[lo].y + (this.points[hi].y - this.points[lo].y) * t
    };
  }
};
function subdivide(a, b, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}
function linearPath(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    out.push(...subdivide(pts[i], pts[i + 1], Math.max(1, Math.ceil(d / 4))));
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function perfectArcPath(pts) {
  if (pts.length !== 3) return bezierPath(pts);
  const [a, b, c] = pts;
  const arc = circumArc(a, b, c);
  if (!arc) return bezierPath(pts);
  const { cx, cy, r, thetaStart, thetaRange, dir } = arc;
  const bb = circularArcBBox(arc, a, c);
  if (bb.w >= 640 || bb.h >= 480) return bezierPath(pts);
  const subPoints = 2 * r <= 0.1 ? 2 : Math.max(2, Math.ceil(thetaRange / (2 * Math.acos(1 - 0.1 / r))));
  if (subPoints >= 1e3) return bezierPath(pts);
  const out = [];
  for (let i = 0; i < subPoints; i++) {
    const theta = thetaStart + dir * (i / (subPoints - 1)) * thetaRange;
    out.push({ x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta) });
  }
  return out;
}
function circumArc(a, b, c) {
  const cross = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y);
  if (Math.abs(cross) <= 1e-7) return null;
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);
  const thetaStart = Math.atan2(a.y - cy, a.x - cx);
  let thetaEnd = Math.atan2(c.y - cy, c.x - cx);
  while (thetaEnd < thetaStart) thetaEnd += 2 * Math.PI;
  let dir = 1, thetaRange = thetaEnd - thetaStart;
  const acx = c.x - a.x, acy = c.y - a.y;
  if (acy * (b.x - a.x) - acx * (b.y - a.y) < 0) {
    dir = -1;
    thetaRange = 2 * Math.PI - thetaRange;
  }
  return { cx, cy, r, thetaStart, thetaRange, dir };
}
function circularArcBBox(arc, a, c) {
  let minX = Math.min(a.x, c.x), maxX = Math.max(a.x, c.x);
  let minY = Math.min(a.y, c.y), maxY = Math.max(a.y, c.y);
  const lo = arc.dir > 0 ? arc.thetaStart : arc.thetaStart - arc.thetaRange;
  const hi = arc.dir > 0 ? arc.thetaStart + arc.thetaRange : arc.thetaStart;
  for (let i = 0; i < 4; i++) {
    const q = i * Math.PI / 2;
    const k = Math.ceil((lo - q) / (2 * Math.PI) - 1e-9);
    if (q + 2 * Math.PI * k <= hi + 1e-9) {
      const x = arc.cx + arc.r * Math.cos(q), y = arc.cy + arc.r * Math.sin(q);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { w: maxX - minX, h: maxY - minY };
}
function bezierPath(pts) {
  const out = [];
  let segment = [];
  const flush = () => {
    if (segment.length >= 2) flattenBezier(segment, out);
    segment = [];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i < pts.length - 1 && segment.length > 0 && p.x === segment[segment.length - 1].x && p.y === segment[segment.length - 1].y) {
      flush();
    }
    segment.push(p);
  }
  flush();
  if (out.length === 0) return linearPath(pts);
  return out;
}
var BEZIER_FLAT_TOL_SQ = 0.25 * 0.25 * 4;
function bezierFlatEnough(xs, ys, n) {
  for (let i = 1; i < n - 1; i++) {
    const dx = xs[i - 1] - 2 * xs[i] + xs[i + 1];
    const dy = ys[i - 1] - 2 * ys[i] + ys[i + 1];
    if (dx * dx + dy * dy > BEZIER_FLAT_TOL_SQ) return false;
  }
  return true;
}
function bezierSubdivideBuf(xs, ys, lxs, lys, rxs, rys, mxs, mys, n) {
  for (let i = 0; i < n; i++) {
    mxs[i] = xs[i];
    mys[i] = ys[i];
  }
  for (let i = 0; i < n; i++) {
    lxs[i] = mxs[0];
    lys[i] = mys[0];
    rxs[n - i - 1] = mxs[n - i - 1];
    rys[n - i - 1] = mys[n - i - 1];
    for (let j = 0; j < n - i - 1; j++) {
      mxs[j] = (mxs[j] + mxs[j + 1]) / 2;
      mys[j] = (mys[j] + mys[j + 1]) / 2;
    }
  }
}
function bezierApproximateBuf(xs, ys, n, out) {
  const lxs = new Array(2 * n - 1), lys = new Array(2 * n - 1);
  const rxs = new Array(n), rys = new Array(n), mxs = new Array(n), mys = new Array(n);
  bezierSubdivideBuf(xs, ys, lxs, lys, rxs, rys, mxs, mys, n);
  for (let i = 0; i < n - 1; i++) {
    lxs[n + i] = rxs[i + 1];
    lys[n + i] = rys[i + 1];
  }
  out.push({ x: xs[0], y: ys[0] });
  for (let i = 1; i < n - 1; i++) {
    const k = 2 * i;
    out.push({ x: 0.25 * (lxs[k - 1] + 2 * lxs[k] + lxs[k + 1]), y: 0.25 * (lys[k - 1] + 2 * lys[k] + lys[k + 1]) });
  }
}
function flattenBezier(pts, out) {
  if (pts.length < 2) {
    for (const p of pts) out.push({ x: p.x, y: p.y });
    return;
  }
  const stack = [{ xs: pts.map((p) => p.x), ys: pts.map((p) => p.y) }];
  while (stack.length > 0) {
    const seg = stack.pop();
    const n = seg.xs.length;
    if (bezierFlatEnough(seg.xs, seg.ys, n)) {
      bezierApproximateBuf(seg.xs, seg.ys, n, out);
      continue;
    }
    const lxs = new Array(n), lys = new Array(n), rxs = new Array(n), rys = new Array(n), mxs = new Array(n), mys = new Array(n);
    bezierSubdivideBuf(seg.xs, seg.ys, lxs, lys, rxs, rys, mxs, mys, n);
    stack.push({ xs: rxs, ys: rys }, { xs: lxs, ys: lys });
  }
  out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
}
function bsplineRawPath(pts, degree = 4) {
  const out = [];
  let segment = [];
  const flush = () => {
    if (segment.length >= 2) {
      const pl = bSplineToPiecewiseLinear(segment, degree);
      for (let i = 0; i < pl.length; i++) {
        if (out.length > 0 && i === 0) continue;
        out.push(pl[i]);
      }
    }
    segment = [];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (segment.length > 0 && p.x === segment[segment.length - 1].x && p.y === segment[segment.length - 1].y) flush();
    segment.push(p);
  }
  flush();
  if (out.length === 0) return linearPath(pts);
  return out;
}
function catmullPath(pts) {
  const out = [];
  const n0 = pts.length;
  const get = (i) => {
    if (i < 0) return pts[0];
    if (i >= n0) {
      const a = pts[n0 - 2], b = pts[n0 - 1];
      return { x: 2 * b.x - a.x, y: 2 * b.y - a.y };
    }
    return pts[i];
  };
  for (let i = 0; i < n0 - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const n = 50;
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function sliderGeometryLength(curveType, pts) {
  const raw = SliderPath.computeRawPath(curveType, pts);
  let len = 0;
  for (let i = 1; i < raw.length; i++) len += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
  return len;
}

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
function nextRedAfter(points, time) {
  for (const p of points) if (p.uninherited && p.time > time) return p;
  return null;
}
function snapAcrossRedLine(points, time, snapped) {
  const next = nextRedAfter(points, time);
  return next && Math.abs(time - snapped) >= Math.abs(time - next.time) ? next.time : snapped;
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

// src/osu/freehand/freehandFit.ts
var CIRCLE_PRESETS = [
  { arcLength: 0.4993379862754501, cps: [[1, 0], [1, 0.2549893626632736], [0.8778997558480327, 0.47884446188920726]] },
  { arcLength: 1.7579419829169447, cps: [[1, 0], [1, 0.6263026], [0.42931178, 1.0990661], [-0.18605515, 0.9825393]] },
  { arcLength: 3.1385246920140215, cps: [[1, 0], [1, 0.87084764], [2304826e-9, 1.5033062], [-0.9973236, 0.8739115], [-0.9999953, 0.0030679568]] },
  { arcLength: 5.69720464620727, cps: [[1, 0], [1, 1.4137783], [-1.4305235, 2.0779421], [-2.3410065, -0.94017583], [0.05132711, -1.7309346], [0.8331702, -0.5530167]] },
  { arcLength: 2 * Math.PI, cps: [[1, 0], [1, 1.2447058], [-0.8526471, 2.118367], [-2.6211002, 7854936e-12], [-0.8526448, -2.118357], [1, -1.2447058], [1, 0]] }
];

// src/osu/editorPrefs.ts
var LS_KEY = "osu-editor:editor-prefs";
function loadEditorPrefs() {
  const def = {
    dragAdjustNumbers: true,
    // v258/v269 起的行为
    moveDeadzone2px: true,
    // v233 起的行为 (2px 起始死区)
    sliderTailSnap: true,
    // v406: 吸附为现状默认
    sliderHalfSnap: false,
    // v443: ×2 精度默认关 (用户要求; 开 = 恢复 v218 行为)
    svRedlineBoost: false,
    // v455: 超界红线扩程默认关 (开 = Alt 拖尾 SV 超界插 BPM×2^n 红线)
    svTailRestore: true,
    // v457: 还原线默认开 (关 = 不在后续滑条头插还原绿/红线)
    clickSelectSliderNodes: true
    // v684: 左键点选锚点默认开
  };
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return def;
    const p = JSON.parse(raw);
    return {
      dragAdjustNumbers: p.dragAdjustNumbers !== false,
      moveDeadzone2px: p.moveDeadzone2px !== false,
      sliderTailSnap: p.sliderTailSnap !== false,
      sliderHalfSnap: p.sliderHalfSnap === true,
      // v443: 默认关 — 遗留持久化无此键时取 false
      svRedlineBoost: p.svRedlineBoost === true,
      // v455: 默认关 — 遗留持久化无此键时取 false
      svTailRestore: p.svTailRestore !== false,
      // v457: 默认开 — 遗留持久化无此键时取 true
      clickSelectSliderNodes: p.clickSelectSliderNodes !== false
      // v684: 默认开 — 遗留持久化无此键时取 true
    };
  } catch {
    return def;
  }
}
var editorPrefs = loadEditorPrefs();

// src/osu/convert/bezierPath.ts
function deCasteljau(pts, t) {
  const work = pts.map((p) => ({ x: p.x, y: p.y }));
  for (let k = work.length - 1; k > 0; k--) {
    for (let i = 0; i < k; i++) {
      work[i] = { x: work[i].x + (work[i + 1].x - work[i].x) * t, y: work[i].y + (work[i + 1].y - work[i].y) * t };
    }
  }
  return work[0];
}
function splitBezier(pts, t) {
  const left = [pts[0]];
  const right = [pts[pts.length - 1]];
  const work = pts.map((p) => ({ x: p.x, y: p.y }));
  for (let k = work.length - 1; k > 0; k--) {
    for (let i = 0; i < k; i++) {
      work[i] = { x: work[i].x + (work[i + 1].x - work[i].x) * t, y: work[i].y + (work[i + 1].y - work[i].y) * t };
    }
    left.push(work[0]);
    right.push(work[k - 1]);
  }
  right.reverse();
  return [left, right];
}
function catmullToBezier(pts) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const v1 = i > 0 ? pts[i - 1] : pts[i];
    const v2 = pts[i];
    const v3 = i < n - 1 ? pts[i + 1] : { x: 2 * v2.x - v1.x, y: 2 * v2.y - v1.y };
    const v4 = i < n - 2 ? pts[i + 2] : { x: 2 * v3.x - v2.x, y: 2 * v3.y - v2.y };
    out.push([
      { x: v2.x, y: v2.y },
      { x: (-v1.x + 6 * v2.x + v3.x) / 6, y: (-v1.y + 6 * v2.y + v3.y) / 6 },
      { x: (-v4.x + 6 * v3.x + v2.x) / 6, y: (-v4.y + 6 * v3.y + v2.y) / 6 },
      { x: v3.x, y: v3.y }
    ]);
  }
  return out;
}
var ARC_BEZIER_ERR = 0.2;
function unitArcBezierErr(theta) {
  const a = theta / 2, k = 4 / 3 * Math.tan(theta / 4);
  const ca = Math.cos(a), sa = Math.sin(a);
  const p0 = { x: ca, y: -sa }, p3 = { x: ca, y: sa };
  const c1 = { x: p0.x + k * sa, y: p0.y + k * ca };
  const c2 = { x: p3.x + k * sa, y: p3.y - k * ca };
  let maxErr = 0;
  for (let i = 1; i < 64; i++) {
    const pt = deCasteljau([p0, c1, c2, p3], i / 64);
    const e = Math.abs(Math.hypot(pt.x, pt.y) - 1);
    if (e > maxErr) maxErr = e;
  }
  return maxErr;
}
function maxArcAngleForErr(r) {
  let lo = 1e-3, hi = Math.PI;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (unitArcBezierErr(mid) * r <= ARC_BEZIER_ERR) lo = mid;
    else hi = mid;
  }
  return lo;
}
function circleToBezier(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-6) return [[{ ...a }, { ...c }]];
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);
  const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const dir = cross > 0 ? 1 : -1;
  const norm = (ang, from) => {
    let dd = (ang - from) * dir;
    while (dd < 0) dd += Math.PI * 2;
    return dd * dir;
  };
  const start = Math.atan2(a.y - cy, a.x - cx);
  const total = norm(Math.atan2(c.y - cy, c.x - cx), start);
  const thetaMax = Math.max(Math.PI / 2, Math.min(Math.PI, maxArcAngleForErr(r)));
  const chunks = Math.max(1, Math.ceil(Math.abs(total) / thetaMax));
  const step = total / chunks;
  const out = [];
  for (let i = 0; i < chunks; i++) {
    const a0 = start + step * i, a1 = a0 + step;
    const k = 4 / 3 * Math.tan(step / 4) * r;
    const p0 = { x: cx + r * Math.cos(a0), y: cy + r * Math.sin(a0) };
    const p3 = { x: cx + r * Math.cos(a1), y: cy + r * Math.sin(a1) };
    const t0 = { x: -Math.sin(a0), y: Math.cos(a0) };
    const t1 = { x: -Math.sin(a1), y: Math.cos(a1) };
    out.push([
      p0,
      { x: p0.x + k * t0.x, y: p0.y + k * t0.y },
      { x: p3.x - k * t1.x, y: p3.y - k * t1.y },
      p3
    ]);
  }
  return out;
}
var samePt = (p, q) => p.x === q.x && p.y === q.y;
function sliderToBezierSegments(o) {
  const pts = [{ x: o.x, y: o.y }, ...o.curvePoints ?? []];
  if (pts.length < 2) return [];
  const groups = [];
  let cur = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (samePt(pts[i], pts[i - 1])) {
      if (cur.length > 1) groups.push(cur);
      cur = [pts[i]];
    } else cur.push(pts[i]);
  }
  if (cur.length > 1) groups.push(cur);
  const type = o.curveType ?? "L";
  const bSplineDeg = parseBSplineType(type);
  const out = [];
  for (const g of groups) {
    if (bSplineDeg !== null) {
      out.push(...bSplineToBezierSegments(g, bSplineDeg).map((seg) => seg.map((p) => ({ ...p }))));
    } else if (type === "C") {
      out.push(...catmullToBezier(g));
    } else if (type === "P") {
      for (let i = 0; i + 1 < g.length; i += 2) {
        if (i + 2 < g.length) out.push(...circleToBezier(g[i], g[i + 1], g[i + 2]));
        else out.push([{ ...g[i] }, { ...g[i + 1] }]);
      }
    } else if (type === "L") {
      for (let i = 0; i + 1 < g.length; i++) out.push([{ ...g[i] }, { ...g[i + 1] }]);
    } else {
      out.push(g.map((p) => ({ ...p })));
    }
  }
  return out;
}
function segmentsToPoints(segs) {
  const out = [];
  for (let k = 0; k < segs.length; k++) {
    const seg = segs[k];
    if (k > 0) out.push({ x: seg[0].x, y: seg[0].y });
    for (let i = k > 0 ? 1 : 0; i < seg.length; i++) out.push({ x: seg[i].x, y: seg[i].y });
  }
  return out;
}

// src/osu/convert/shapeGen.ts
var DEFAULT_SHAPE_GEN_PARAMS = {
  kind: "arc",
  radius: 60,
  sides: 6,
  star: false,
  starStep: 1,
  direction: 1,
  rotate: 0
};
var SHAPE_GEN_LIMITS = {
  radius: [5, 2e3],
  sides: [3, 32],
  starStep: [1, 31],
  rotate: [-180, 180]
};
var samePt2 = (a, b) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;
function boundaryRuns(pts) {
  const out = [];
  let i = 0;
  while (i < pts.length) {
    let j = i;
    while (j + 1 < pts.length && samePt2(pts[j + 1], pts[i])) j++;
    out.push({ start: i, end: j, p: pts[i] });
    i = j + 1;
  }
  return out;
}
var origPoints = (o) => [{ x: o.x, y: o.y }, ...(o.curvePoints ?? []).map((p) => ({ x: p.x, y: p.y }))];
function closestOnSegs(segs, q) {
  let best = { seg: 0, t: 0, dist: Infinity };
  for (let si = 0; si < segs.length; si++) {
    const seg = segs[si];
    let bt = 0, bd = Infinity;
    const N = 48;
    for (let i = 0; i <= N; i++) {
      const t2 = i / N;
      const p2 = deCasteljau(seg, t2);
      const d2 = Math.hypot(p2.x - q.x, p2.y - q.y);
      if (d2 < bd) {
        bd = d2;
        bt = t2;
      }
    }
    let lo = Math.max(0, bt - 1 / N), hi = Math.min(1, bt + 1 / N);
    for (let k = 0; k < 24; k++) {
      const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
      const d1 = Math.hypot(deCasteljau(seg, m1).x - q.x, deCasteljau(seg, m1).y - q.y);
      const d2 = Math.hypot(deCasteljau(seg, m2).x - q.x, deCasteljau(seg, m2).y - q.y);
      if (d1 < d2) hi = m2;
      else lo = m1;
    }
    const t = (lo + hi) / 2, p = deCasteljau(seg, t);
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < best.dist) best = { seg: si, t, dist: d };
  }
  return best;
}
function prepareInsertion(o, k) {
  const type = o.curveType ?? "L";
  const orig = origPoints(o);
  if (!Number.isInteger(k) || k < 0 || k >= orig.length) return { error: "invalid_node" };
  if (parseBSplineType(type) !== null) return { error: "bspline" };
  if (type === "B") {
    const runs2 = boundaryRuns(orig);
    const ri = runs2.findIndex((r) => k >= r.start && k <= r.end);
    if (ri < 0) return { error: "invalid_node" };
    return { points: orig, insertAfter: runs2[ri].end };
  }
  const segs = sliderToBezierSegments(o);
  if (!segs.length) return { error: "no_path" };
  let pts = segmentsToPoints(segs);
  let runs = boundaryRuns(pts);
  if (type === "P") {
    if (k === 0) return { points: pts, insertAfter: runs[0].end };
    if (k === orig.length - 1) return { points: pts, insertAfter: runs[runs.length - 1].end };
    const q = orig[k];
    const exact = runs.findIndex((r) => samePt2(r.p, q));
    if (exact >= 0) return { points: pts, insertAfter: runs[exact].end };
    const hit = closestOnSegs(segs, q);
    if (!(hit.dist < 3)) return { error: "invalid_node" };
    const [left, right] = splitBezier(segs[hit.seg], hit.t);
    const nextSegs = [...segs.slice(0, hit.seg), left, right, ...segs.slice(hit.seg + 1)];
    pts = segmentsToPoints(nextSegs);
    runs = boundaryRuns(pts);
    const b = hit.seg + 1;
    if (b < 0 || b >= runs.length) return { error: "invalid_node" };
    return { points: pts, insertAfter: runs[b].end };
  }
  if (type === "L" || type === "C") {
    const origRuns = boundaryRuns(orig);
    const ri = origRuns.findIndex((r) => k >= r.start && k <= r.end);
    if (ri < 0) return { error: "invalid_node" };
    if (runs.length === origRuns.length) return { points: pts, insertAfter: runs[ri].end };
    const q = orig[k];
    const exact = runs.findIndex((r) => samePt2(r.p, q));
    if (exact >= 0) return { points: pts, insertAfter: runs[exact].end };
    const hit = closestOnSegs(segs, q);
    if (!(hit.dist < 1.5)) return { error: "invalid_node" };
    const [left, right] = splitBezier(segs[hit.seg], hit.t);
    const nextSegs = [...segs.slice(0, hit.seg), left, right, ...segs.slice(hit.seg + 1)];
    pts = segmentsToPoints(nextSegs);
    runs = boundaryRuns(pts);
    const b = hit.seg + 1;
    if (b < 0 || b >= runs.length) return { error: "invalid_node" };
    return { points: pts, insertAfter: runs[b].end };
  }
  return { error: "no_path" };
}
function headingAtNode(orig, k) {
  const p = orig[k];
  let j = k - 1;
  while (j >= 0 && samePt2(orig[j], p)) j--;
  if (j >= 0) return Math.atan2(p.y - orig[j].y, p.x - orig[j].x);
  j = k + 1;
  while (j < orig.length && samePt2(orig[j], p)) j++;
  if (j < orig.length) return Math.atan2(orig[j].y - p.y, orig[j].x - p.x);
  return null;
}
function circleLoopPoints(start, heading, radius, dir) {
  const a0 = heading - dir * Math.PI / 2;
  const cx = start.x - radius * Math.cos(a0), cy = start.y - radius * Math.sin(a0);
  const co = Math.cos(a0), si = Math.sin(a0);
  const locals = [[1, 0], [1, 1.7], [-29 / 15, 1.4], [-1, 0], [-29 / 15, -1.4], [1, -1.7], [1, 0]];
  return locals.map(([x, y0], i) => {
    const y = dir === -1 ? -y0 : y0;
    if (i === 0 || i === locals.length - 1) return { x: start.x, y: start.y };
    return { x: cx + radius * (x * co - y * si), y: cy + radius * (x * si + y * co) };
  });
}
function polygonLoopPoints(start, heading, p) {
  const n = Math.max(3, Math.round(p.sides));
  const R = p.radius, turn = p.direction;
  const theta = heading + (p.rotate ?? 0) * Math.PI / 180 + turn * (Math.PI / 2 - Math.PI / n);
  const cx = start.x + R * Math.cos(theta), cy = start.y + R * Math.sin(theta);
  const step = p.star ? Math.max(1, Math.round(p.starStep)) + 1 : 1;
  const seq = [{ x: start.x, y: start.y }];
  for (let k = 1; k < n; k++) {
    const ang = theta + Math.PI + turn * (k * step % n) * (2 * Math.PI / n);
    seq.push({ x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) });
  }
  seq.push({ x: start.x, y: start.y });
  const segs = [];
  for (let i = 0; i < seq.length - 1; i++) segs.push([{ ...seq[i] }, { ...seq[i + 1] }]);
  return segmentsToPoints(segs);
}
function generateShapeAfterNode(o, nodeIndex, params) {
  const none = (error) => ({ object: null, error, handleIndex: null, insertedPoints: 0 });
  if (o.type !== "slider") return none("invalid_node");
  const R = Number(params.radius);
  if (!Number.isFinite(R) || R < SHAPE_GEN_LIMITS.radius[0] || R > SHAPE_GEN_LIMITS.radius[1]) return none("invalid_params");
  if (!Number.isFinite(params.rotate) || params.rotate < SHAPE_GEN_LIMITS.rotate[0] || params.rotate > SHAPE_GEN_LIMITS.rotate[1]) return none("invalid_params");
  if (params.kind === "polygon") {
    if (!Number.isFinite(params.sides) || params.sides < SHAPE_GEN_LIMITS.sides[0] || params.sides > SHAPE_GEN_LIMITS.sides[1]) return none("invalid_params");
    if (!Number.isFinite(params.starStep) || params.starStep < SHAPE_GEN_LIMITS.starStep[0] || params.starStep > SHAPE_GEN_LIMITS.starStep[1]) return none("invalid_params");
  } else if (params.kind !== "arc") return none("invalid_shape");
  const prep = prepareInsertion(o, nodeIndex);
  if ("error" in prep) return none(prep.error);
  const orig = origPoints(o);
  const heading = headingAtNode(orig, nodeIndex);
  if (heading === null) return none("degenerate");
  const { points, insertAfter } = prep;
  const start = points[insertAfter];
  const h = heading + params.rotate * Math.PI / 180;
  const loop = params.kind === "arc" ? circleLoopPoints(start, h, R, params.direction) : polygonLoopPoints(start, heading, params);
  if (loop.length < 3 || loop.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return none("invalid_shape");
  const suffix = points.slice(insertAfter + 1);
  const finalPts = [
    ...points.slice(0, insertAfter + 1),
    ...loop,
    // loop[0] 与选中点同坐标 → 形成红锚点边界; loop 末尾回到同一坐标
    ...suffix.length ? [{ x: start.x, y: start.y }] : [],
    // 重复的回归点作为原后缀分段起点
    ...suffix
  ];
  const length = sliderGeometryLength("B", finalPts);
  if (!Number.isFinite(length) || length <= 0) return none("invalid_shape");
  const object = {
    ...o,
    id: genId(),
    curveType: "B",
    x: finalPts[0].x,
    y: finalPts[0].y,
    curvePoints: finalPts.slice(1),
    length
  };
  return {
    object,
    error: null,
    handleIndex: params.kind === "arc" ? insertAfter + 4 : null,
    insertedPoints: loop.length + (suffix.length ? 1 : 0)
  };
}

// src/osu/diagnostics.ts
function diagnostics() {
  return window;
}

// src/osu/displaySettings.ts
var LS_KEY2 = "osu-editor:display-settings";
function loadDisplaySettings() {
  const def = {
    skinColors: false,
    sliderPathLine: false,
    approachCircle: true,
    sliderFadeOut: true,
    hitExplosion: true,
    hitAnimation: true,
    bgBrightness: 35,
    // v168: 旧固定 alpha 0.35
    sliderPointStyle: "stable",
    // v231: 默认 stable 红/白小方格
    selectionStyle: "stable",
    // v232: 默认 stable hitcircleselect 选框
    showFps: true,
    // v253: 默认显示帧数 (v220 起的行为)
    selectionBounds: true,
    // v254: 默认画黄框 (v49 起的行为)
    sliderGradientTrack: false,
    // v353: 默认纯黑轨道 (保持 v19 起观感, 渐变轨道为可选)
    timelineSvSample: true
    // v381: 默认显示 SV/音量药丸 (v53/v61 起的行为)
    // v284: timelineTransparent 移除 (半透明为唯一行为)
  };
  try {
    const raw = localStorage.getItem(LS_KEY2);
    if (!raw) return def;
    const p = JSON.parse(raw);
    return {
      skinColors: !!p.skinColors,
      sliderPathLine: !!p.sliderPathLine,
      approachCircle: p.approachCircle !== false,
      sliderFadeOut: p.sliderFadeOut !== false,
      hitExplosion: p.hitExplosion !== false,
      hitAnimation: p.hitAnimation !== false,
      bgBrightness: typeof p.bgBrightness === "number" && isFinite(p.bgBrightness) ? Math.max(0, Math.min(100, Math.round(p.bgBrightness))) : def.bgBrightness,
      // v168: 钳制 0-100
      // v231/v232: 字符串枚举白名单校验, 非法值回退默认
      sliderPointStyle: p.sliderPointStyle === "stable" || p.sliderPointStyle === "lazer" ? p.sliderPointStyle : def.sliderPointStyle,
      selectionStyle: p.selectionStyle === "stable" || p.selectionStyle === "lazer" ? p.selectionStyle : def.selectionStyle,
      showFps: p.showFps !== false,
      selectionBounds: p.selectionBounds !== false,
      sliderGradientTrack: !!p.sliderGradientTrack,
      // v353
      timelineSvSample: p.timelineSvSample !== false
      // v381: 默认显示
      // v284: timelineTransparent 移除 (localStorage 残留键忽略)
    };
  } catch {
    return def;
  }
}
var displaySettings = loadDisplaySettings();
if (typeof window !== "undefined") {
  diagnostics().__osuDisplaySettings = displaySettings;
}

// src/osu/lifecycle.ts
var lifecycleFrame = 0;
var timingMemos = /* @__PURE__ */ new WeakMap();
function timingFingerprint(points, mult) {
  let h = points.length * 31 + (mult * 4096 | 0) | 0;
  for (const p of points) h = h * 31 + (p.time | 0) + ((p.beatLength * 64 | 0) << 3) | 0;
  return h;
}
function sliderDurationMemo(points, sliderMultiplier, o) {
  let m = timingMemos.get(points);
  if (!m || m.frame !== lifecycleFrame) {
    const fp = timingFingerprint(points, sliderMultiplier);
    if (!m || m.fp !== fp) m = { frame: lifecycleFrame, fp, durs: /* @__PURE__ */ new WeakMap() };
    else m.frame = lifecycleFrame;
    timingMemos.set(points, m);
  }
  const len = o.length ?? 0, slides = o.slides ?? 1;
  const c = m.durs.get(o);
  if (c && c.time === o.time && c.len === len && c.slides === slides) return c.dur;
  const vel = sliderVelocityAt(points, o.time, sliderMultiplier);
  const dur = vel > 0 ? len / vel * slides : 0;
  m.durs.set(o, { time: o.time, len, slides, dur });
  return dur;
}
function hitObjectDuration(bm2, o) {
  if (o.type === "slider") return sliderDurationMemo(bm2.timingPoints, bm2.difficulty.sliderMultiplier, o);
  if (o.type === "spinner") return Math.max(0, (o.endTime ?? o.time) - o.time);
  return 0;
}
function hitObjectEndTime(bm2, o) {
  return o.time + hitObjectDuration(bm2, o);
}

// src/osu/convert/polygon.ts
var DEFAULT_POLYGON_PARAMS = { vertices: 3, repeats: 1, offsetAngle: 0, distanceSnap: 1, newCombo: false, star: false, starStep: 1 };
var DEFAULT_POLYGON_DIALOG_PARAMS = { ...DEFAULT_POLYGON_PARAMS, slider: true };
function snapBeatTime(points, divisor, time) {
  const { red } = timingAt(points, time);
  const step = red.beatLength / divisor;
  if (!(step > 0)) return Math.max(0, time);
  const snapped = Math.max(0, red.time + Math.round((time - red.time) / step) * step);
  return snapAcrossRedLine(points, time, snapped);
}
function lastSliderSv(bm2, time) {
  let last = null;
  for (const o of bm2.hitObjects) {
    if (o.type !== "slider") continue;
    const end = hitObjectEndTime(bm2, o);
    if (end > time + 1e-6) continue;
    if (!last || hitObjectEndTime(bm2, last) < end) last = o;
  }
  if (!last) return 1;
  const { green } = timingAt(bm2.timingPoints, last.time);
  const sv = green && green.beatLength < 0 ? -100 / green.beatLength : 1;
  return Math.min(10, Math.max(0.01, sv));
}
function computePolygon(bm2, currentTime, divisor, p) {
  let t = snapBeatTime(bm2.timingPoints, divisor, currentTime);
  const { red } = timingAt(bm2.timingPoints, t);
  const timeSpacing = red.beatLength / divisor;
  const sm = bm2.difficulty?.sliderMultiplier ?? 1.4;
  const velocity = 100 * sm * lastSliderSv(bm2, t) / red.beatLength;
  const chord = p.distanceSnap * velocity * timeSpacing;
  const radius = chord / (2 * Math.sin(Math.PI / p.vertices));
  const total = Math.round(p.vertices) * Math.round(p.repeats);
  const objects = [];
  const pts = [];
  const times = [];
  for (let i = 0; i < total; i++) {
    const angle = p.offsetAngle * Math.PI / 180 + (i + 1) * (p.star ? Math.max(1, Math.round(p.starStep)) + 1 : 1) * (2 * Math.PI / p.vertices);
    const r = radius;
    const x = 256 + r * Math.cos(angle);
    const y = 192 + r * Math.sin(angle);
    pts.push({ x: Math.round(x), y: Math.round(y) });
    times.push(Math.round(t));
    if (!p.slider) objects.push({
      id: genId(),
      type: "circle",
      x: pts[pts.length - 1].x,
      y: pts[pts.length - 1].y,
      time: times[times.length - 1],
      newCombo: i === 0 && p.newCombo,
      comboSkip: 0,
      hitSound: 0
    });
    t = snapBeatTime(bm2.timingPoints, divisor, t + timeSpacing);
  }
  if (p.slider) {
    const seq = [...pts, { x: pts[0].x, y: pts[0].y }];
    const segs = seq.slice(0, -1).map((q, i) => [{ x: q.x, y: q.y }, { x: seq[i + 1].x, y: seq[i + 1].y }]);
    const ctrl = segmentsToPoints(segs);
    objects.push({
      id: genId(),
      type: "slider",
      x: ctrl[0].x,
      y: ctrl[0].y,
      time: times[0],
      newCombo: p.newCombo,
      comboSkip: 0,
      hitSound: 0,
      curveType: "B",
      curvePoints: ctrl.slice(1),
      slides: 1,
      length: sliderGeometryLength("B", ctrl)
    });
  }
  return { objects, outOfBounds: false, startTime: Math.round(snapBeatTime(bm2.timingPoints, divisor, currentTime)) };
}

// verifier/v690/tests.ts
var failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error("  FAIL:", msg);
  } else console.log("  ok:", msg);
}
var near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
var same = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
var ptsOf = (o) => [{ x: o.x, y: o.y }, ...o.curvePoints ?? []];
var P = (patch = {}) => ({ ...DEFAULT_SHAPE_GEN_PARAMS, ...patch });
function hasSubsequence(all, sub2) {
  let j = 0;
  for (const p of all) if (j < sub2.length && same(p, sub2[j])) j++;
  return j === sub2.length;
}
function isWhite(pts, i) {
  return (i === 0 || !same(pts[i], pts[i - 1])) && (i === pts.length - 1 || !same(pts[i], pts[i + 1]));
}
{
  const origPts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 100 }];
  const o = { id: 690001, type: "slider", x: 0, y: 0, time: 1e3, curveType: "B", curvePoints: origPts.slice(1), slides: 1, length: 0, newCombo: false, comboSkip: 0, hitSound: 0 };
  o.length = sliderGeometryLength("B", origPts);
  const originalSnapshot = JSON.stringify(o);
  const r = generateShapeAfterNode(o, 1, P({ kind: "arc", radius: 30, direction: 1 }));
  assert(!!r.object && !r.error, `B \u6ED1\u6761\u7EA2\u951A\u70B9\u540E\u53EF\u751F\u6210\u5706\u5F27 (${r.error})`);
  assert(JSON.stringify(o) === originalSnapshot, "\u4E0D\u4FEE\u6539\u539F\u6ED1\u6761\u5165\u53C2");
  assert(r.object.curveType === "B" && r.object.id !== o.id, "\u7ED3\u679C\u662F B \u66F2\u7EBF\u65B0\u7269\u4EF6 (applyConversion \u66FF\u6362\u7528)");
  const fin = ptsOf(r.object);
  assert(hasSubsequence(fin, origPts), "\u539F\u6ED1\u6761\u5168\u90E8\u63A7\u5236\u70B9 (\u5934/\u7EA2\u951A\u70B9/H \u540E\u7F00) \u6309\u987A\u5E8F\u4FDD\u7559");
  assert(isWhite(fin, r.handleIndex) && r.handleIndex !== null, "\u5927\u5C0F\u624B\u67C4\u662F\u767D\u8272\u63A7\u5236\u70B9 (\u975E\u7EA2\u951A\u70B9\u91CD\u590D\u5BF9)");
  const start = fin[2];
  assert(near(Math.hypot(fin[r.handleIndex].x - start.x, fin[r.handleIndex].y - start.y), 60, 0.5), `\u624B\u67C4\u4F4D\u4E8E\u5706\u7684\u5BF9\u9762 (\u8DDD\u9009\u70B9 2R=60, \u5B9E\u9645 ${Math.hypot(fin[r.handleIndex].x - start.x, fin[r.handleIndex].y - start.y).toFixed(2)})`);
  assert(near(fin[r.handleIndex].x, 100, 0.5) && near(fin[r.handleIndex].y, 60, 0.5), `\u987A\u65F6\u9488 (\u5411\u53F3\u884C\u8FDB): \u5706\u5FC3\u5728\u4E0B, \u624B\u67C4\u5728 (100,60) (\u5B9E\u9645 ${fin[r.handleIndex].x.toFixed(1)},${fin[r.handleIndex].y.toFixed(1)})`);
  const oldGeo = sliderGeometryLength("B", origPts);
  assert(near(r.object.length ?? 0, sliderGeometryLength("B", fin), 0.01), "length = \u65B0\u51E0\u4F55\u5168\u957F");
  const added = (r.object.length ?? 0) - oldGeo;
  assert(Math.abs(added - 2 * Math.PI * 30) < 2, `\u65B0\u589E\u957F\u5EA6\u7EA6\u4E3A\u6574\u5706\u5468\u957F 2\u03C0R (\u5B9E\u9645 +${added.toFixed(2)}, \u671F\u671B ~188.50)`);
  assert(r.insertedPoints === 8, `\u63D2\u5165 7 \u4E2A\u73AF\u63A7\u5236\u70B9 + 1 \u4E2A\u540E\u7F00\u5206\u6BB5\u91CD\u590D\u70B9 (inserted=${r.insertedPoints})`);
  const left = generateShapeAfterNode(o, 2, P({ kind: "arc", radius: 30, direction: -1 }));
  assert(!!left.object, "\u9009\u7EA2\u951A\u70B9\u5BF9\u7B2C\u4E8C\u4E2A\u540C\u6837\u53EF\u751F\u6210");
  const lfin = ptsOf(left.object);
  assert(near(lfin[left.handleIndex].y, -60, 0.5) && near(lfin[left.handleIndex].x, 100, 0.5), "\u9006\u65F6\u9488: \u624B\u67C4\u5728\u53E6\u4E00\u4FA7 (100,-60)");
  const loop = circleLoopPoints({ x: 100, y: 0 }, 0, 30, 1);
  const cx = 100, cy = 30;
  let maxRel = 0;
  for (const pt of SliderPath.computeRawPath("B", loop)) maxRel = Math.max(maxRel, Math.abs(Math.hypot(pt.x - cx, pt.y - cy) - 30) / 30);
  assert(maxRel < 0.015, `\u5706\u73AF\u8FD1\u4F3C\u534A\u5F84\u8BEF\u5DEE < 1.5% (\u5B9E\u9645 ${(maxRel * 100).toFixed(2)}%)`);
}
{
  const origPts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 100 }];
  const o = { id: 690002, type: "slider", x: 0, y: 0, time: 1e3, curveType: "B", curvePoints: origPts.slice(1), slides: 1, length: sliderGeometryLength("B", origPts), newCombo: false, comboSkip: 0, hitSound: 0 };
  const r = generateShapeAfterNode(o, 1, P({ kind: "polygon", sides: 4, radius: 40, direction: 1 }));
  assert(!!r.object && !r.error, `\u6B63\u591A\u8FB9\u5F62\u53EF\u751F\u6210 (${r.error})`);
  assert(r.handleIndex === null, "\u6B63\u591A\u8FB9\u5F62\u4E0D\u989D\u5916\u4EA7\u751F\u767D\u70B9\u624B\u67C4 (\u9876\u70B9\u4E3A\u7EA2\u951A\u70B9)");
  const fin = ptsOf(r.object);
  assert(hasSubsequence(fin, origPts), "\u591A\u8FB9\u5F62\u63D2\u5165\u540E\u539F\u63A7\u5236\u70B9\u6309\u987A\u5E8F\u4FDD\u7559");
  const ins = 2;
  const loopLen = 8;
  const loop = fin.slice(ins + 1, ins + 1 + loopLen);
  assert(loop.length === loopLen, "4 \u8FB9\u5F62\u73AF\u63A7\u5236\u70B9\u6570\u91CF = 8 (\u542B\u7EA2\u951A\u70B9\u91CD\u590D\u5BF9)");
  const verts = [loop[0], loop[2], loop[4], loop[6]];
  const exp = [{ x: 100, y: 0 }, { x: 156.5685, y: 0 }, { x: 156.5685, y: 56.5685 }, { x: 100, y: 56.5685 }];
  assert(verts.every((v, i) => Math.hypot(v.x - exp[i].x, v.y - exp[i].y) < 0.01), "\u6B63\u56DB\u8FB9\u5F62\u9876\u70B9\u4F4D\u7F6E\u6B63\u786E (\u8FB9\u957F 40\u221A2, \u4ECE\u9009\u70B9\u5411\u884C\u8FDB\u65B9\u5411\u5C55\u5F00)");
  assert(same(loop[0], loop[loop.length - 1]), "\u591A\u8FB9\u5F62\u73AF\u95ED\u5408\u56DE\u5230\u9009\u4E2D\u70B9");
  assert(same(loop[7], loop[0]), "\u95ED\u5408\u70B9\u4E0E\u8D77\u70B9\u540C\u5750\u6807");
  assert(!isWhite(loop, 2) && !isWhite(loop, 4) && !isWhite(loop, 6), "\u5404\u8F6C\u89D2\u4E3A\u7EA2\u951A\u70B9 (\u91CD\u590D\u5BF9)");
  const star = generateShapeAfterNode(o, 1, P({ kind: "polygon", sides: 5, radius: 40, direction: 1, star: true, starStep: 1 }));
  assert(!!star.object, "n \u89D2\u661F\u53EF\u751F\u6210");
  const st = ptsOf(star.object).slice(ins + 1, ins + 1 + 10);
  assert(same(st[0], st[st.length - 1]), "\u661F\u5F62\u73AF\u540C\u6837\u95ED\u5408\u56DE\u9009\u4E2D\u70B9");
  assert(Math.hypot(st[2].x - 100, st[2].y - 0) > 1, "\u661F\u5F62\u7B2C\u4E00\u8DF3\u5230\u975E\u76F8\u90BB\u9876\u70B9 (\u9694\u70B9\u6709\u6548)");
  const added = (star.object.length ?? 0) - sliderGeometryLength("B", origPts);
  assert(added > 50, `\u661F\u5F62\u589E\u52A0\u4E86\u51E0\u4F55\u957F\u5EA6 (${added.toFixed(1)}px)`);
}
{
  const origPts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }];
  const o = { id: 690003, type: "slider", x: 0, y: 0, time: 1e3, curveType: "L", curvePoints: [{ x: 100, y: 0 }, { x: 200, y: 0 }], slides: 1, length: 200, newCombo: false, comboSkip: 0, hitSound: 0 };
  const r = generateShapeAfterNode(o, 1, P({ kind: "arc", radius: 20 }));
  assert(!!r.object && r.object.curveType === "B", "L \u6ED1\u6761\u4E2D\u95F4\u70B9\u63D2\u5165\u5706\u5F27\u540E\u8F6C B \u4FDD\u7559\u5168\u90E8\u70B9");
  const fin = ptsOf(r.object);
  assert(hasSubsequence(fin, origPts), "L \u7684 H/P1/P2 \u4ECD\u6309\u987A\u5E8F\u4FDD\u7559");
  assert(near(r.object.length ?? 0, 200 + 2 * Math.PI * 20, 2), "L \u7684\u539F\u957F + \u5706\u5468\u957F");
  const lstart = generateShapeAfterNode(o, 0, P({ kind: "polygon", sides: 3, radius: 30 }));
  assert(!!lstart.object && hasSubsequence(ptsOf(lstart.object), origPts), "\u9009\u5934\u70B9\u63D2\u5165\u4E5F\u53EF\u884C (\u540E\u7F00 H\u2192P1\u2192P2 \u4FDD\u7559)");
}
{
  const origPts = [{ x: 100, y: 100 }, { x: 150, y: 50 }, { x: 200, y: 100 }];
  const o = { id: 690004, type: "slider", x: 100, y: 100, time: 1e3, curveType: "P", curvePoints: [{ x: 150, y: 50 }, { x: 200, y: 100 }], slides: 1, length: 0, newCombo: false, comboSkip: 0, hitSound: 0 };
  o.length = sliderGeometryLength("P", origPts);
  const r = generateShapeAfterNode(o, 1, P({ kind: "arc", radius: 15 }));
  assert(!!r.object && !r.error, `P \u5706\u5F27\u4E2D\u95F4\u767D\u70B9\u53EF\u63D2\u5165 (${r.error})`);
  const fin = ptsOf(r.object);
  assert(near(fin[0].x, 100, 0.01) && near(fin[0].y, 100, 0.01) && near(fin[fin.length - 1].x, 200, 0.01) && near(fin[fin.length - 1].y, 100, 0.01), "P \u7684\u9996\u5C3E\u7AEF\u70B9\u4FDD\u7559");
  assert(fin.some((p) => Math.hypot(p.x - 150, p.y - 50) < 0.01), "\u5206\u5272\u8FB9\u754C\u843D\u5728\u9009\u4E2D\u7684\u4E2D\u95F4\u767D\u70B9\u5904 (150,50)");
  assert(r.object.curveType === "B", "P \u5F27\u6BB5\u8F6C B \u4EE5\u4FBF\u6DF7\u5165\u5706\u73AF");
  assert((r.object.length ?? 0) > o.length, "\u63D2\u5165\u5706\u73AF\u540E\u603B\u8DEF\u5F84\u53D8\u957F");
}
{
  const o = { id: 690005, type: "slider", x: 0, y: 0, time: 1e3, curveType: "L", curvePoints: [{ x: 100, y: 0 }], slides: 1, length: 100, newCombo: false, comboSkip: 0, hitSound: 0 };
  assert(generateShapeAfterNode(o, 9, P()).error === "invalid_node", "\u8D8A\u754C\u8282\u70B9 => invalid_node");
  assert(generateShapeAfterNode(o, 0, P({ radius: 1 })).error === "invalid_params", "\u534A\u5F84\u4F4E\u4E8E\u4E0B\u9650 => invalid_params");
  assert(generateShapeAfterNode(o, 0, P({ kind: "polygon", sides: 40 })).error === "invalid_params", "\u8FB9\u6570\u8D8A\u754C => invalid_params");
  const b4 = { ...o, id: 6, curveType: "B4", curvePoints: [{ x: 30, y: 30 }, { x: 100, y: 0 }] };
  assert(parseBSplineType(b4.curveType) !== null && generateShapeAfterNode(b4, 1, P()).error === "bspline", "B4 \u660E\u786E\u62A5\u9519 (\u4E0D\u9759\u9ED8\u635F\u574F)");
  assert(SHAPE_GEN_LIMITS.radius[0] === 5 && SHAPE_GEN_LIMITS.sides[1] === 32, "\u53C2\u6570\u8303\u56F4\u5E38\u91CF");
  const last = generateShapeAfterNode(o, 1, P({ kind: "polygon", sides: 3, radius: 20 }));
  assert(!!last.object && last.insertedPoints === 6, `\u9009\u4E2D\u5C3E\u70B9: \u53EA\u63D2\u73AF (3 \u8FB9 \u2192 6 \u63A7\u5236\u70B9, \u5B9E\u9645 ${last.insertedPoints})`);
  assert(same(ptsOf(last.object)[ptsOf(last.object).length - 1], { x: 100, y: 0 }) && last.object.curvePoints.length === ptsOf(last.object).length - 1, "\u5C3E\u70B9\u95ED\u5408\u73AF\u540E\u7ED3\u675F");
}
var tp = { time: 0, beatLength: 500, meter: 4, sampleSet: 1, sampleIndex: 0, volume: 80, uninherited: true, effects: 0 };
var bm = { hitObjects: [], timingPoints: [tp], difficulty: { sliderMultiplier: 1.4 }, editor: {}, general: {}, metadata: {} };
{
  assert(!DEFAULT_POLYGON_PARAMS.slider, "\u7EAF\u9ED8\u8BA4\u4ECD\u8F93\u51FA\u5355\u70B9 (\u65E7\u8C03\u7528/\u65E7\u6D4B\u8BD5/ l azer \u8BED\u4E49\u4E0D\u53D8)");
  assert(DEFAULT_POLYGON_DIALOG_PARAMS.slider === true, "\u5F39\u7A97\u9ED8\u8BA4\u8F93\u51FA\u591A\u8FB9\u5F62\u6ED1\u6761 (\u7528\u6237\u53CD\u9988: \u751F\u6210\u591A\u8FB9\u5F62\u6ED1\u6761)");
  const circles = computePolygon(bm, 2500, 4, { ...DEFAULT_POLYGON_PARAMS, vertices: 4 });
  assert(circles.objects.length === 4 && circles.objects.every((o) => o.type === "circle"), "\u672A\u5F00\u542F slider: \u539F 4 \u4E2A\u5355\u70B9\u4FDD\u6301");
  const r = computePolygon(bm, 2500, 4, { ...DEFAULT_POLYGON_DIALOG_PARAMS, vertices: 4, repeats: 1, distanceSnap: 1 });
  assert(r.objects.length === 1 && r.objects[0].type === "slider", "slider \u8F93\u51FA: \u53EA\u751F\u6210 1 \u6761\u6ED1\u6761");
  const s = r.objects[0];
  assert(s.curveType === "B" && s.slides === 1 && s.time === 2500, "B \u7C7B\u578B, \u5355\u6B21\u6298\u8FD4, \u65F6\u95F4=\u9996\u4E2A\u9876\u70B9\u65F6\u95F4");
  assert(near(s.length ?? 0, 4 * Math.hypot(25, 25), 0.1), `4 \u8FB9\u5F62\u6ED1\u6761\u957F\u5EA6 = \u53D6\u6574\u540E\u5468\u957F 141.42 (\u5B9E\u9645 ${(s.length ?? 0).toFixed(2)})`);
  const cps = ptsOf(s);
  assert(cps.length === 8, `4 \u8FB9\u5F62 B \u63A7\u5236\u70B9 8 \u4E2A (\u9996/3 \u4E2A\u5185\u90E8\u7EA2\u70B9\u91CD\u590D\u5BF9/\u5C3E, \u5B9E\u9645 ${cps.length})`);
  assert(near(cps[0].x, 256, 1) && near(cps[0].y, 217, 1), `\u9996\u9876\u70B9\u4ECD\u5728 (256,217) (\u5B9E\u9645 ${cps[0].x},${cps[0].y})`);
  assert(same(cps[0], cps[cps.length - 1]), "\u591A\u8FB9\u5F62\u6ED1\u6761\u95ED\u5408\u56DE\u9996\u9876\u70B9");
  assert(
    cps[1].x === cps[2].x && cps[1].y === cps[2].y && cps[3].x === cps[4].x && cps[3].y === cps[4].y && cps[5].x === cps[6].x && cps[5].y === cps[6].y,
    "\u4E09\u4E2A\u5185\u90E8\u9876\u70B9\u90FD\u662F\u7EA2\u951A\u70B9\u91CD\u590D\u5BF9 (\u76F4\u7EBF\u8FB9)"
  );
  const star = computePolygon(bm, 2500, 4, { ...DEFAULT_POLYGON_DIALOG_PARAMS, vertices: 5, repeats: 1, star: true, starStep: 1 });
  assert(star.objects.length === 1 && star.objects[0].type === "slider" && (star.objects[0].curvePoints?.length ?? 0) > 0, "n \u89D2\u661F\u8F93\u51FA\u540C\u6837\u662F\u6ED1\u6761");
  const twice = computePolygon(bm, 2500, 4, { ...DEFAULT_POLYGON_DIALOG_PARAMS, vertices: 4, repeats: 2 });
  assert(near(twice.objects[0].length ?? 0, 282.84, 0.6), `\u5708\u6570 2: \u957F\u5EA6 282.84 (\u5B9E\u9645 ${(twice.objects[0].length ?? 0).toFixed(2)})`);
}
if (failures) {
  console.error(`v690 tests.ts: ${failures} \u5904\u5931\u8D25`);
  process.exit(1);
}
console.log("v690 tests.ts: \u5168\u90E8\u65AD\u8A00\u901A\u8FC7");
