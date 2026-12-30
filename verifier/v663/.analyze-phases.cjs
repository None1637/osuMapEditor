// verifier/v663/analyze-phases.ts
var import_node_fs = require("node:fs");
var import_node_path = require("node:path");

// src/osu/fft.ts
function fft(re, im) {
  const n = re.length;
  if (n !== im.length || n < 2 || (n & n - 1) !== 0) throw new Error("fft: length must be power of 2");
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cwr = 1, cwi = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = i + k + half;
        const xr = re[b] * cwr - im[b] * cwi;
        const xi = re[b] * cwi + im[b] * cwr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const nwr = cwr * wr - cwi * wi;
        cwi = cwr * wi + cwi * wr;
        cwr = nwr;
      }
    }
  }
}
function hannWindow(n) {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (n - 1)));
  return w;
}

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
function parseKV(line) {
  const i = line.indexOf(":");
  return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
}
var nextId = 1;
function genId() {
  return nextId++;
}
var MODELED_SECTIONS = /* @__PURE__ */ new Set(["General", "Editor", "Metadata", "Difficulty", "TimingPoints", "HitObjects"]);
function parseOsu(text) {
  const lines = text.replace(/\r/g, "").split("\n");
  let section = "";
  const rawSections = {};
  const extraLines = {};
  const sectionOrder = [];
  const bm = {
    formatVersion: 14,
    general: { audioFilename: "audio.mp3", audioLeadIn: 0, previewTime: -1, countdown: 0, sampleSet: "Normal", stackLeniency: 0.7, mode: 0, letterboxInBreaks: 0, widescreenStoryboard: 1, background: "" },
    editor: { distanceSpacing: 1, beatDivisor: 4, gridSize: 8, timelineZoom: 2, bookmarks: [] },
    metadata: { title: "", titleUnicode: "", artist: "", artistUnicode: "", creator: "", version: "", source: "", tags: "", beatmapID: "0", beatmapSetID: "-1" },
    difficulty: { hp: 5, cs: 4, od: 8, ar: 9, sliderMultiplier: 1.4, sliderTickRate: 1 },
    timingPoints: [],
    hitObjects: [],
    colors: { combos: [], sliderBorder: "", sliderTrackOverride: "" },
    rawSections,
    extraLines,
    sectionOrder
  };
  const pushExtra = (sec, line) => {
    (extraLines[sec] = extraLines[sec] || []).push(line);
  };
  const pushRaw = (sec, line) => {
    (rawSections[sec] = rawSections[sec] || []).push(line);
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^osu file format v(\d+)/);
    if (m) {
      bm.formatVersion = parseInt(m[1]);
      continue;
    }
    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.slice(1, -1);
      sectionOrder.push(section);
      continue;
    }
    if (section && !MODELED_SECTIONS.has(section)) {
      pushRaw(section, line);
      if (section === "Events") {
        const m2 = line.match(/^0,0,"?([^",]+)"?/);
        if (m2 && /\.(jpe?g|png|bmp|webp)$/i.test(m2[1])) bm.general.background = m2[1].trim();
      } else if (section === "Colours") {
        const [k, v] = parseKV(line);
        if (k.startsWith("Combo")) {
          const rgb = v.split(",").map((s) => parseInt(s.trim()) || 0);
          bm.colors.combos.push(`rgb(${rgb[0]},${rgb[1]},${rgb[2]})`);
        } else if (k === "SliderBorder") {
          const rgb = v.split(",").map((s) => parseInt(s.trim()) || 0);
          bm.colors.sliderBorder = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        } else if (k === "SliderTrackOverride") {
          const rgb = v.split(",").map((s) => parseInt(s.trim()) || 0);
          bm.colors.sliderTrackOverride = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        }
      }
      continue;
    }
    if (line.startsWith("//")) {
      pushExtra(section, line);
      continue;
    }
    if (section === "General") {
      const [k, v] = parseKV(line);
      if (k === "AudioFilename") bm.general.audioFilename = v;
      else if (k === "AudioLeadIn") bm.general.audioLeadIn = parseFloat(v) || 0;
      else if (k === "PreviewTime") bm.general.previewTime = parseFloat(v) || -1;
      else if (k === "Countdown") bm.general.countdown = parseInt(v) || 0;
      else if (k === "SampleSet") bm.general.sampleSet = v;
      else if (k === "StackLeniency") bm.general.stackLeniency = parseFloat(v) || 0;
      else if (k === "LetterboxInBreaks") bm.general.letterboxInBreaks = parseInt(v) || 0;
      else if (k === "WidescreenStoryboard") bm.general.widescreenStoryboard = parseInt(v) || 0;
      else if (k === "Mode") bm.general.mode = parseInt(v) || 0;
      else pushExtra(section, line);
    } else if (section === "Editor") {
      const [k, v] = parseKV(line);
      const n = parseFloat(v);
      if (k === "DistanceSpacing") bm.editor.distanceSpacing = n;
      else if (k === "BeatDivisor") bm.editor.beatDivisor = parseInt(v) || 4;
      else if (k === "GridSize") bm.editor.gridSize = n;
      else if (k === "TimelineZoom") bm.editor.timelineZoom = n;
      else if (k === "Bookmarks") bm.editor.bookmarks = v.split(",").map((s) => parseInt(s.trim())).filter((x) => isFinite(x));
      else pushExtra(section, line);
    } else if (section === "Metadata") {
      const [k, v] = parseKV(line);
      if (k === "Title") bm.metadata.title = v;
      else if (k === "TitleUnicode") bm.metadata.titleUnicode = v;
      else if (k === "Artist") bm.metadata.artist = v;
      else if (k === "ArtistUnicode") bm.metadata.artistUnicode = v;
      else if (k === "Creator") bm.metadata.creator = v;
      else if (k === "Version") bm.metadata.version = v;
      else if (k === "BeatmapID") bm.metadata.beatmapID = v;
      else if (k === "BeatmapSetID") bm.metadata.beatmapSetID = v;
      else if (k === "Source") bm.metadata.source = v;
      else if (k === "Tags") bm.metadata.tags = v;
      else pushExtra(section, line);
    } else if (section === "Difficulty") {
      const [k, v] = parseKV(line);
      const n = parseFloat(v);
      if (k === "HPDrainRate") bm.difficulty.hp = n;
      else if (k === "CircleSize") bm.difficulty.cs = n;
      else if (k === "OverallDifficulty") bm.difficulty.od = n;
      else if (k === "ApproachRate") bm.difficulty.ar = n;
      else if (k === "SliderMultiplier") bm.difficulty.sliderMultiplier = n;
      else if (k === "SliderTickRate") bm.difficulty.sliderTickRate = n;
      else pushExtra(section, line);
    } else if (section === "TimingPoints") {
      const p = line.split(",");
      if (p.length < 2) {
        pushExtra(section, line);
        continue;
      }
      bm.timingPoints.push({
        time: parseFloat(p[0]),
        beatLength: parseFloat(p[1]),
        meter: parseInt(p[2] ?? "4") || 4,
        sampleSet: parseInt(p[3] ?? "1") || 1,
        sampleIndex: parseInt(p[4] ?? "0") || 0,
        volume: p[5] === void 0 || p[5] === "" ? 100 : parseInt(p[5]),
        uninherited: p[6] !== "0",
        effects: parseInt(p[7] ?? "0") || 0
      });
    } else if (section === "HitObjects") {
      const obj = parseHitObjectLine(line);
      if (obj) bm.hitObjects.push(obj);
      else pushExtra(section, line);
    } else {
      if (section) pushExtra(section, line);
    }
  }
  if (!bm.colors.combos.length) bm.colors.combos = ["#FF69B4", "#46B4FF", "#FFD746", "#6BFF6B"];
  bm.hitObjects.sort((a, b) => a.time - b.time);
  bm.timingPoints.sort((a, b) => a.time - b.time);
  return bm;
}
function parseHitObjectLine(line) {
  const p = line.split(",");
  if (p.length < 5) return null;
  const x = parseFloat(p[0]), y = parseFloat(p[1]), time = parseFloat(p[2]);
  if (Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(time)) return null;
  const typeFlags = parseInt(p[3]);
  const hitSound = parseInt(p[4]) || 0;
  const base = {
    id: genId(),
    type: "circle",
    x,
    y,
    time,
    hitSound,
    newCombo: !!(typeFlags & 4),
    comboSkip: typeFlags >> 4 & 7
  };
  if (typeFlags & 1) {
    base.type = "circle";
    base.hitSampleRaw = p[5];
    return base;
  }
  if (typeFlags & 2) {
    base.type = "slider";
    const curve = (p[5] ?? "L|0:0").split("|");
    base.curveType = curve[0];
    base.curvePoints = [];
    for (const s of curve.slice(1)) {
      if (!s.includes(":")) continue;
      const [cx, cy] = s.split(":");
      const px = parseFloat(cx), py = parseFloat(cy);
      if (Number.isNaN(px) || Number.isNaN(py)) continue;
      base.curvePoints.push({ x: px, y: py });
    }
    if (base.curveType === "P") {
      const all = [{ x: base.x, y: base.y }, ...base.curvePoints];
      if (all.length !== 3) base.curveType = "B";
      else {
        const [p0, p1, p2] = all;
        const cross = (p1.y - p0.y) * (p2.x - p0.x) - (p1.x - p0.x) * (p2.y - p0.y);
        if (Math.abs(cross) <= 1e-7) base.curveType = "L";
      }
    }
    base.slides = parseInt(p[6] ?? "1") || 1;
    const pl = p[7] === void 0 ? 0 : parseFloat(p[7]);
    base.length = pl > 0 ? pl : sliderGeometryLength(base.curveType, [{ x: base.x, y: base.y }, ...base.curvePoints]);
    base.edgeSoundsRaw = p[8];
    base.edgeSetsRaw = p[9];
    base.hitSampleRaw = p[10];
    return base;
  }
  if (typeFlags & 8) {
    base.type = "spinner";
    base.endTime = parseFloat(p[5] ?? String(time + 1e3)) || time + 1e3;
    base.hitSampleRaw = p[6];
    return base;
  }
  base.hitSampleRaw = p[5];
  return base;
}

// verifier/v663/analyze-phases.ts
var root = __dirname;
var WIN = 256;
var HOP = 11;
var PHASE_MIN = -30;
var PHASE_STEP = 0.5;
var TRANSITION_PENALTY = 5e-4;
var meta = JSON.parse((0, import_node_fs.readFileSync)((0, import_node_path.join)(root, "decoded", "meta.json"), "utf8"));
var mono = new Float32Array(meta.length);
for (let channel = 0; channel < meta.numberOfChannels; channel++) {
  const raw = (0, import_node_fs.readFileSync)((0, import_node_path.join)(root, "decoded", `ch${channel}.f32`));
  const data = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  for (let i = 0; i < mono.length; i++) mono[i] += data[i] / meta.numberOfChannels;
}
function normalize(raw, hopMs) {
  const width = Math.max(1, Math.round(1e3 / hopMs)), output = new Float32Array(raw.length), queue = [];
  let running = 0, maximum = 0;
  for (let i = 0; i < raw.length; i++) {
    queue.push(raw[i]);
    running += raw[i];
    if (queue.length > width) running -= queue.shift();
    const value = Math.max(0, raw[i] - 0.7 * running / queue.length);
    output[i] = value;
    maximum = Math.max(maximum, value);
  }
  if (maximum > 0) for (let i = 0; i < output.length; i++) output[i] /= maximum;
  return output;
}
function multiBand(samples, sampleRate) {
  const frames = Math.max(0, Math.floor((samples.length - WIN) / HOP) + 1);
  const raw = Array.from({ length: 4 }, () => new Float32Array(frames));
  const hann = hannWindow(WIN), re = new Float32Array(WIN), im = new Float32Array(WIN);
  let previous = null;
  for (let frame = 0; frame < frames; frame++) {
    const offset = frame * HOP;
    for (let i = 0; i < WIN; i++) {
      re[i] = samples[offset + i] * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    const magnitude = new Float32Array(WIN / 2);
    for (let bin = 0; bin < magnitude.length; bin++) magnitude[bin] = Math.log1p(100 * Math.hypot(re[bin], im[bin]) / (1 + bin / 24));
    if (previous !== null) {
      const sums = [0, 0, 0, 0];
      for (let bin = 0; bin < magnitude.length; bin++) {
        const difference = Math.max(0, magnitude[bin] - previous[bin]);
        sums[0] += difference;
        if (bin >= 1 && bin <= 8) sums[1] += difference;
        if (bin >= 9 && bin <= 32) sums[2] += difference;
        if (bin >= 33) sums[3] += difference;
      }
      for (let band = 0; band < 4; band++) raw[band][frame] = sums[band];
    }
    previous = magnitude;
  }
  const hopMs = HOP / sampleRate * 1e3, biasMs = 3 * WIN / 4 / sampleRate * 1e3;
  return raw.map((_, index) => ({ env: normalize(raw[index], hopMs), hopMs, biasMs }));
}
function sample(envelope, timeMs) {
  const position = (timeMs - envelope.biasMs) / envelope.hopMs, left = Math.floor(position);
  if (left < 0 || left + 1 >= envelope.env.length) return 0;
  const fraction = position - left;
  return envelope.env[left] * (1 - fraction) + envelope.env[left + 1] * fraction;
}
var beatmap = parseOsu((0, import_node_fs.readFileSync)((0, import_node_path.join)(root, "source", "suite-magic.osu"), "utf8"));
var redlines = beatmap.timingPoints.filter((point) => point.uninherited && point.beatLength > 0).sort((a, b) => a.time - b.time).map((point, index, all) => {
  const endMs = index + 1 < all.length ? all[index + 1].time : meta.durationMs;
  return { timeMs: point.time, endMs, durationMs: Math.max(0, Math.min(endMs, meta.durationMs) - Math.max(0, point.time)), bpm: 6e4 / point.beatLength, beatLength: point.beatLength };
});
var hits = [...new Set(beatmap.hitObjects.map((object) => Math.round(object.time)))].sort((a, b) => a - b).map((timeMs, index) => {
  let active = null;
  for (const line of redlines) {
    if (line.timeMs > timeMs) break;
    active = line;
  }
  return { timeMs, region: (active?.durationMs ?? Infinity) <= 1200 ? "dense" : "stable", index };
});
var envelopes = multiBand(mono, meta.sampleRate);
var full = envelopes[0];
var calibration = hits.filter((hit) => hit.region === "stable" && hit.timeMs >= 1e3 && hit.timeMs <= meta.durationMs - 1e3).map((hit) => hit.timeMs);
var bestDelay = { delayMs: 0, score: -Infinity };
for (let delay = -60; delay <= 60.0001; delay += 0.25) {
  let score = 0;
  for (const hit of calibration) score += sample(full, hit + delay);
  score = calibration.length ? score / calibration.length : 0;
  if (score > bestDelay.score) bestDelay = { delayMs: delay, score };
}
var globalDelay = bestDelay.delayMs;
function emissions(fold) {
  return redlines.map((redline) => {
    const indices = hits.flatMap((hit) => hit.timeMs >= redline.timeMs && hit.timeMs < redline.endMs && (fold === "all" || (fold === "even" ? hit.index % 2 === 0 : hit.index % 2 === 1)) ? [hit.index] : []);
    const scores = new Float64Array(121);
    for (let shiftIndex = 0; shiftIndex < scores.length; shiftIndex++) {
      const shift = PHASE_MIN + shiftIndex * PHASE_STEP;
      const noteScores = indices.map((index) => {
        const bandScores = envelopes.map((envelope) => sample(envelope, hits[index].timeMs + globalDelay + shift)).sort((a, b) => b - a);
        return (bandScores[0] + bandScores[1]) / 2;
      }).sort((a, b) => b - a);
      const keep = Math.max(1, Math.round(noteScores.length * 0.8));
      scores[shiftIndex] = indices.length ? noteScores.slice(0, keep).reduce((sum, value) => sum + value, 0) / keep : 0;
    }
    return { scores, support: indices.length, durationMs: redline.durationMs };
  });
}
function dynamicPhases(emission) {
  const count = 121, costs = emission.map(() => new Float64Array(count)), back = emission.map(() => new Int32Array(count));
  for (let i = 0; i < count; i++) costs[0][i] = emission[0].support ? -emission[0].scores[i] : 0;
  for (let segment = 1; segment < emission.length; segment++) {
    const penalty = emission[segment - 1].durationMs <= 1200 && emission[segment].durationMs <= 1200 ? TRANSITION_PENALTY : 0;
    for (let current = 0; current < count; current++) {
      const phase = PHASE_MIN + current * PHASE_STEP;
      let best = Infinity, bestPrevious = 0;
      for (let previous = 0; previous < count; previous++) {
        const previousPhase = PHASE_MIN + previous * PHASE_STEP, cost = costs[segment - 1][previous] + penalty * (phase - previousPhase) ** 2;
        if (cost < best) {
          best = cost;
          bestPrevious = previous;
        }
      }
      costs[segment][current] = best - (emission[segment].support ? emission[segment].scores[current] : 0);
      back[segment][current] = bestPrevious;
    }
  }
  let state = 0;
  for (let i = 1; i < count; i++) if (costs[costs.length - 1][i] < costs[costs.length - 1][state]) state = i;
  const phases2 = new Array(emission.length).fill(0);
  for (let segment = emission.length - 1; segment >= 0; segment--) {
    phases2[segment] = PHASE_MIN + state * PHASE_STEP;
    state = back[segment][state];
  }
  return phases2;
}
var phases = { all: dynamicPhases(emissions("all")), even: dynamicPhases(emissions("even")), odd: dynamicPhases(emissions("odd")) };
(0, import_node_fs.writeFileSync)((0, import_node_path.join)(root, "phase-diagnostics.json"), JSON.stringify({ version: "v663-phase-diagnostics-v1", globalDelayMs: globalDelay, globalDelayScore: bestDelay.score, calibrationHitCount: calibration.length, phases }, null, 2));
var bandOnsets = envelopes.map((envelope, bandIndex) => {
  const radius = Math.round(5 / envelope.hopMs), peaks = [];
  for (let i = 1; i + 1 < envelope.env.length; i++) {
    const center = envelope.env[i];
    if (center < 0.02) continue;
    let maximum = true;
    for (let j = Math.max(0, i - radius); j <= Math.min(envelope.env.length - 1, i + radius); j++) {
      if (envelope.env[j] > center || envelope.env[j] === center && j < i) {
        maximum = false;
        break;
      }
    }
    if (!maximum) continue;
    const left = envelope.env[i - 1], right = envelope.env[i + 1], denominator = left - 2 * center + right;
    const delta = Math.abs(denominator) > 1e-12 ? Math.max(-1, Math.min(1, 0.5 * (left - right) / denominator)) : 0;
    peaks.push({ timeMs: (i + delta) * envelope.hopMs + envelope.biasMs, strength: center });
  }
  return { name: ["full", "low", "mid", "high"][bandIndex], hopMs: envelope.hopMs, biasMs: envelope.biasMs, peaks };
});
(0, import_node_fs.writeFileSync)((0, import_node_path.join)(root, "band-onsets.json"), JSON.stringify({ version: "v663-multiband-onsets-v1", bands: bandOnsets }, null, 2));
console.log(JSON.stringify({ globalDelayMs: globalDelay, calibrationHitCount: calibration.length, bandPeaks: bandOnsets.map((band) => [band.name, band.peaks.length]) }));
console.log("V663_PHASE_DIAGNOSTICS_WRITTEN");
