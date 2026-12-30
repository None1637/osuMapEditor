// verifier/v663/analyze-initial.ts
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

// src/osu/bpmDetect.ts
var ANALYSIS_SR = 11025;
var WIN = 512;
var HOP = 64;
function mixDownResample(buf2, targetSr = ANALYSIS_SR) {
  const sr = buf2.sampleRate;
  const n = buf2.length;
  const ch0 = buf2.getChannelData(0);
  const ch1 = buf2.numberOfChannels > 1 ? buf2.getChannelData(1) : ch0;
  if (sr === targetSr) {
    const out2 = new Float32Array(n);
    for (let i = 0; i < n; i++) out2[i] = (ch0[i] + ch1[i]) * 0.5;
    return out2;
  }
  const ratio = sr / targetSr;
  const m = Math.floor(n / ratio);
  const out = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const x = i * ratio;
    const j = Math.floor(x);
    const f = x - j;
    const a = j < n ? j : n - 1, b = j + 1 < n ? j + 1 : n - 1;
    out[i] = ((ch0[a] + ch1[a]) * (1 - f) + (ch0[b] + ch1[b]) * f) * 0.5;
  }
  return out;
}
function onsetEnvelope(samples, sr, win = WIN, hop = HOP) {
  const frames = Math.max(0, Math.floor((samples.length - win) / hop) + 1);
  const env = new Float32Array(frames);
  const hann = hannWindow(win);
  const re = new Float32Array(win), im = new Float32Array(win);
  const bins = win >> 1;
  let prev = null;
  for (let f = 0; f < frames; f++) {
    const off = f * hop;
    for (let i = 0; i < win; i++) {
      re[i] = samples[off + i] * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    const mag = new Float32Array(bins);
    for (let b = 0; b < bins; b++) mag[b] = Math.log1p(100 * Math.hypot(re[b], im[b]) / (1 + b / 24));
    if (prev === null) {
      prev = mag;
      continue;
    }
    let flux = 0;
    for (let b = 0; b < bins; b++) {
      const d = mag[b] - prev[b];
      if (d > 0) flux += d;
    }
    prev = mag;
    env[f] = flux;
  }
  const w = Math.max(1, Math.round(1e3 / (hop / sr * 1e3)));
  const norm = new Float32Array(frames);
  let run = 0;
  const q = [];
  let maxV = 0;
  for (let i = 0; i < frames; i++) {
    q.push(env[i]);
    run += env[i];
    if (q.length > w) run -= q.shift();
    const v = Math.max(0, env[i] - run / q.length * 0.7);
    norm[i] = v;
    if (v > maxV) maxV = v;
  }
  if (maxV > 0) for (let i = 0; i < frames; i++) norm[i] /= maxV;
  return { env: norm, hopMs: hop / sr * 1e3 };
}
function acfFrac(seg, lag) {
  const n = seg.length;
  const l0 = Math.floor(lag), f = lag - l0;
  let s = 0, cnt = 0;
  for (let i = 0; i + l0 + 1 < n; i++) {
    s += seg[i] * (seg[i + l0] * (1 - f) + seg[i + l0 + 1] * f);
    cnt++;
  }
  return cnt ? s / cnt : 0;
}
function trackScore(env, P) {
  if (P < 2 || env.length < P * 3) return 0;
  let t = 0;
  {
    let bv = -1;
    const end = Math.min(env.length - 1, Math.round(P * 2));
    for (let i = 0; i <= end; i++) if (env[i] > bv) {
      bv = env[i];
      t = i;
    }
  }
  const beats = [];
  while (t < env.length) {
    beats.push(t);
    const j0 = Math.round(t + P * 0.85), j1 = Math.min(env.length - 1, Math.round(t + P * 1.15));
    if (j0 > j1) break;
    let bj = j0, bv = -1;
    for (let j = j0; j <= j1; j++) if (env[j] > bv) {
      bv = env[j];
      bj = j;
    }
    t = bj;
  }
  if (beats.length < 3) return 0;
  const meanEnv = beats.reduce((s, b) => s + env[b], 0) / beats.length;
  let varSum = 0;
  for (const b of beats) {
    const d = env[b] - meanEnv;
    varSum += d * d;
  }
  const cv = Math.sqrt(varSum / beats.length) / (meanEnv || 1);
  let peakE = 0, unexplained = 0;
  const thresh = meanEnv * 0.75;
  for (let i = 1; i < env.length - 1; i++) {
    if (env[i] > env[i - 1] && env[i] >= env[i + 1] && env[i] >= thresh) {
      peakE += env[i];
      let onGrid = false;
      for (const b of beats) if (Math.abs(b - i) <= P * 0.12) {
        onGrid = true;
        break;
      }
      if (!onGrid) unexplained += env[i];
    }
  }
  const resid = peakE > 0 ? unexplained / peakE : 1;
  return meanEnv * (1 - resid) * (1 - Math.min(0.5, cv));
}
function acfCandidates(seg, minLag, maxLag) {
  maxLag = Math.min(maxLag, (seg.length >> 1) - 2);
  if (maxLag <= minLag + 1) return [];
  const acf = new Float64Array(maxLag * 2 + 2);
  for (let lag = minLag; lag <= maxLag * 2 && lag < seg.length - 2; lag++) acf[lag] = acfFrac(seg, lag);
  const peaks2 = [];
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    const s = acf[lag] + 0.5 * acf[lag * 2];
    if (s >= acf[lag - 1] + 0.5 * acf[(lag - 1) * 2] && s > acf[lag + 1] + 0.5 * acf[(lag + 1) * 2]) peaks2.push(lag);
  }
  peaks2.sort((a, b) => acf[b] + 0.5 * acf[b * 2] - (acf[a] + 0.5 * acf[a * 2]));
  const cand = peaks2.slice(0, 8);
  if (!cand.length) return [];
  let bestAcf = 0;
  const refd = [];
  for (const c of cand) {
    let bl = c, bs = -Infinity;
    for (let d = -1; d <= 1.0001; d += 0.1) {
      const l = c + d;
      if (l < minLag || l > maxLag) continue;
      const s = acfFrac(seg, l) + 0.5 * acfFrac(seg, l * 2);
      if (s > bs) {
        bs = s;
        bl = l;
      }
    }
    if (bs > bestAcf) bestAcf = bs;
    refd.push({ lag: bl, adj: trackScore(seg, bl) });
  }
  if (bestAcf <= 2e-3) return [];
  refd.sort((a, b) => b.adj - a.adj);
  return refd.slice(0, 6);
}
function acfBestPeriod(seg, minLag, maxLag) {
  const c = acfCandidates(seg, minLag, maxLag);
  return c.length ? { lag: c[0].lag, score: c[0].adj } : null;
}
function tempoPrior(env, hopMs, minBpm = 60, maxBpm = 440) {
  const minLag = Math.max(2, Math.round(6e4 / maxBpm / hopMs));
  const maxLag = Math.round(6e4 / minBpm / hopMs);
  return acfBestPeriod(env, minLag, maxLag)?.lag ?? Math.round(6e4 / 120 / hopMs);
}
function tempoCurve(env, hopMs, minBpm = 60, maxBpm = 440) {
  const minLag = Math.max(2, Math.round(6e4 / maxBpm / hopMs));
  const maxLag = Math.ceil(6e4 / minBpm / hopMs) + 1;
  const winFL = Math.round(4e3 / hopMs), winFS = Math.round(1600 / hopMs), hopF = Math.round(500 / hopMs);
  const LAMBDA = 1;
  const PRIOR_K = 0.1, PRIOR_SIG = 0.25;
  const fallback = tempoPrior(env, hopMs, minBpm, maxBpm);
  const wins = [];
  for (let w0 = 0; w0 + winFL <= env.length; w0 += hopF) {
    const cands = acfCandidates(env.subarray(w0, w0 + winFL), minLag, Math.min(maxLag, (winFL >> 1) - 1));
    if (w0 + winFS <= env.length) {
      const s0 = w0 + (winFL - winFS >> 1);
      for (const c of acfCandidates(env.subarray(s0, s0 + winFS), minLag, Math.min(maxLag, (winFS >> 1) - 1))) {
        const dup = cands.find((x) => Math.abs(Math.log(x.lag / c.lag)) < 0.03);
        if (dup) {
          if (c.adj > dup.adj) {
            dup.lag = c.lag;
            dup.adj = c.adj;
          }
        } else cands.push(c);
      }
      cands.sort((a, b) => b.adj - a.adj);
      cands.length = Math.min(cands.length, 6);
    }
    if (cands.length) wins.push({ at: w0 + winFL / 2, cands });
    const win = wins[wins.length - 1];
    if (win && win.at === w0 + winFL / 2 && !win.cands.some((x) => Math.abs(Math.log(x.lag / fallback)) < 0.03)) {
      const adj = trackScore(env.subarray(w0, w0 + winFL), fallback);
      win.cands.push({ lag: fallback, adj });
      win.cands.sort((a, b) => b.adj - a.adj);
      win.cands.length = Math.min(win.cands.length, 6);
    }
  }
  if (!wins.length) return () => fallback;
  const dp = [];
  const bp = [];
  for (let w = 0; w < wins.length; w++) {
    dp.push([]);
    bp.push([]);
    for (let c = 0; c < wins[w].cands.length; c++) {
      const cur = wins[w].cands[c];
      const lg2 = Math.log(cur.lag / fallback);
      const em = cur.adj * cur.adj + PRIOR_K * Math.exp(-(lg2 * lg2) / (2 * PRIOR_SIG * PRIOR_SIG));
      if (w === 0) {
        const lg = Math.log(cur.lag / fallback);
        dp[w].push(em - 2 * lg * lg);
        bp[w].push(-1);
        continue;
      }
      const gapFree = wins[w].at - wins[w - 1].at > hopF * 4;
      let best = -Infinity, bj = 0;
      for (let p = 0; p < wins[w - 1].cands.length; p++) {
        const prev = wins[w - 1].cands[p];
        const lg = Math.log(cur.lag / prev.lag);
        const s = dp[w - 1][p] + em - (gapFree ? 0 : LAMBDA * lg * lg);
        if (s > best) {
          best = s;
          bj = p;
        }
      }
      dp[w].push(best);
      bp[w].push(bj);
    }
  }
  let bi = 0;
  for (let c = 1; c < dp[wins.length - 1].length; c++) if (dp[wins.length - 1][c] > dp[wins.length - 1][bi]) bi = c;
  const pts = [];
  for (let w = wins.length - 1; w >= 0; w--) {
    pts.unshift({ at: wins[w].at, period: wins[w].cands[bi].lag });
    bi = bp[w][bi];
    if (bi < 0 && w > 0) bi = 0;
  }
  const sm = pts.map((p, i) => {
    const nb = [pts[i - 1]?.period, p.period, pts[i + 1]?.period].filter((x) => x !== void 0);
    nb.sort((a, b) => a - b);
    return { at: p.at, period: nb[nb.length >> 1] };
  });
  return (i) => {
    if (i <= sm[0].at) return sm[0].period;
    const last = sm[sm.length - 1];
    if (i >= last.at) return last.period;
    for (let k = 1; k < sm.length; k++) {
      if (i < sm[k].at) {
        const f = (i - sm[k - 1].at) / (sm[k].at - sm[k - 1].at);
        return sm[k - 1].period + (sm[k].period - sm[k - 1].period) * f;
      }
    }
    return last.period;
  };
}
function trackBeats(env, periodAt, tightness = 50) {
  const n = env.length;
  if (n < 4) return [];
  const cum = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const P = periodAt(i);
    if (P < 2) {
      cum[i] = env[i];
      continue;
    }
    const lo = Math.max(1, Math.round(P * 0.8));
    const hi = Math.max(lo + 1, Math.round(P * 1.25));
    let best = -Infinity, bj = -1;
    const j0 = Math.max(0, i - hi), j1 = i - lo;
    for (let j = j0; j <= j1; j++) {
      const ratio = (i - j) / P;
      const lg = Math.log(ratio);
      const s = cum[j] - tightness * lg * lg;
      if (s > best) {
        best = s;
        bj = j;
      }
    }
    cum[i] = env[i] + (bj >= 0 ? best : 0);
    back[i] = bj;
  }
  const Pn = periodAt(n - 1);
  let e = Math.max(0, n - 1 - Math.round(Pn * 1.5));
  for (let i = e + 1; i < n; i++) if (cum[i] > cum[e]) e = i;
  const beats = [];
  for (let i = e; i >= 0; i = back[i]) beats.push(i);
  beats.reverse();
  while (beats.length && back[beats[0]] === -1 && env[beats[0]] < 0.05) beats.shift();
  return beats;
}
function refineBeats(env, beats, hopMs) {
  const winThreeQuarterMs = 0.75 * WIN / ANALYSIS_SR * 1e3;
  return beats.map((b) => {
    let p = b;
    for (let i = Math.max(0, b - 2); i <= Math.min(env.length - 1, b + 2); i++) if (env[i] > env[p]) p = i;
    let frac = 0;
    if (p > 0 && p < env.length - 1) {
      const y0 = env[p - 1], y1 = env[p], y2 = env[p + 1];
      const denom = y0 - 2 * y1 + y2;
      if (Math.abs(denom) > 1e-9) frac = 0.5 * (y0 - y2) / denom;
    }
    return (p + Math.max(-0.5, Math.min(0.5, frac))) * hopMs + winThreeQuarterMs;
  });
}
function segmentBeats(beatsMs, opts = {}) {
  const meter = opts.meter ?? 4;
  const quantize = opts.quantize ?? 0.1;
  if (beatsMs.length < 2) return [];
  const tol = opts.segmentTol ?? 0.02;
  const runs = [];
  const ivs = [];
  for (let i = 1; i < beatsMs.length; i++) ivs.push(beatsMs[i] - beatsMs[i - 1]);
  const ivSm = ivs.map((_, i) => median(ivs.slice(Math.max(0, i - 1), i + 2)));
  let s = 0;
  let outlier = 0;
  for (let i = 1; i < beatsMs.length; i++) {
    const iv = ivSm[i - 1];
    const runIvs = [];
    for (let k = s + 1; k < i; k++) runIvs.push(beatsMs[k] - beatsMs[k - 1]);
    const med = runIvs.length ? median(runIvs) : iv;
    if (runIvs.length && Math.abs(iv - med) / med > tol) {
      if (++outlier >= 2) {
        runs.push([s, i - outlier]);
        s = i - outlier + 1;
        outlier = 0;
      }
    } else outlier = 0;
  }
  runs.push([s, beatsMs.length - 1]);
  const merged = [];
  for (const r of runs) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const p1 = fitLine(beatsMs.slice(prev[0], prev[1] + 1)).period;
      const p2 = fitLine(beatsMs.slice(r[0], r[1] + 1)).period;
      if (Math.abs(p1 - p2) / Math.min(p1, p2) < 0.015) {
        prev[1] = r[1];
        continue;
      }
    }
    merged.push([r[0], r[1]]);
  }
  const segs = [];
  for (const [a0, a1] of merged) {
    const nBeats = a1 - a0 + 1;
    if (nBeats < 2) continue;
    const ts = beatsMs.slice(a0, a1 + 1);
    let { period, phase } = fitLine(ts);
    let bpm = 6e4 / period;
    if (quantize > 0) {
      bpm = Math.round(bpm / quantize) * quantize;
      period = 6e4 / bpm;
      let sum = 0;
      for (let k = 0; k < ts.length; k++) sum += ts[k] - k * period;
      phase = sum / ts.length;
    }
    const ivs2 = [];
    for (let k = 1; k < ts.length; k++) ivs2.push(ts[k] - ts[k - 1]);
    const mean = ivs2.reduce((x, y) => x + y, 0) / ivs2.length;
    const sd = Math.sqrt(ivs2.reduce((x, y) => x + (y - mean) * (y - mean), 0) / ivs2.length);
    const cv = sd / mean;
    segs.push({
      time: Math.round(phase),
      bpm: Math.round(bpm * 1e3) / 1e3,
      meter,
      beats: nBeats,
      confidence: Math.max(0, Math.min(1, 1 - cv / 0.05))
    });
  }
  return segs;
}
function fitLine(ts) {
  const n = ts.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let k = 0; k < n; k++) {
    sx += k;
    sy += ts[k];
    sxx += k * k;
    sxy += k * ts[k];
  }
  const det = n * sxx - sx * sx;
  const period = det !== 0 ? (n * sxy - sx * sy) / det : (ts[n - 1] - ts[0]) / (n - 1);
  const phase = (sy - period * sx) / n;
  return { period, phase };
}
function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function detectBpm(buf2, opts = {}) {
  const numCh = Math.max(1, buf2.numberOfChannels);
  if (numCh === 1) return detectBpmMono(buf2, opts);
  let best = null;
  for (let ch = 0; ch < numCh; ch++) {
    const sub2 = {
      sampleRate: buf2.sampleRate,
      numberOfChannels: 1,
      length: buf2.length,
      getChannelData: () => buf2.getChannelData(ch)
    };
    const subOpts = { ...opts, onProgress: (p, stage) => opts.onProgress?.((ch + p) / numCh, stage) };
    const result = detectBpmMono(sub2, subOpts);
    const c = extractConstantTempo(result);
    const score = c ? c.coverage * result.beats.length : 0;
    if (!best || score > best.score) best = { result, score };
  }
  return best.result;
}
function detectBpmMono(buf2, opts = {}) {
  const prog = opts.onProgress ?? (() => {
  });
  prog(0.02, "mixdown");
  const mono = mixDownResample(buf2);
  prog(0.1, "onset");
  const { env, hopMs } = onsetEnvelope(mono, ANALYSIS_SR);
  prog(0.55, "tempo prior");
  let periodAt = tempoCurve(env, hopMs, opts.minBpm ?? 60, opts.maxBpm ?? 440);
  if (opts.minBpm === void 0) {
    const floorMs = 6e4 / 60;
    let pinned = 0, total = 0;
    for (let f = 0; f < env.length; f += Math.round(500 / hopMs)) {
      total++;
      if (Math.abs(periodAt(f) * hopMs - floorMs) / floorMs < 0.05) pinned++;
    }
    if (pinned / total > 0.03) periodAt = tempoCurve(env, hopMs, 45, opts.maxBpm ?? 440);
  }
  prog(0.65, "beat tracking");
  const rawBeats = trackBeats(env, periodAt, opts.tightness ?? 50);
  prog(0.85, "refine");
  const beats = refineBeats(env, rawBeats, hopMs);
  prog(0.92, "segment");
  const segments = segmentBeats(beats, opts);
  prog(1, "done");
  return { beats, segments, analysis: { env, hopMs } };
}
function extractConstantTempo(result, quantize = 0.1, tolMs = 15) {
  const segs = result.segments;
  if (!segs.length || !result.beats.length) return null;
  const dom = [...segs].sort((a, b) => b.beats - a.beats)[0];
  let P = 6e4 / dom.bpm;
  let phi = dom.time;
  const beats = result.beats;
  const domIdx = segs.indexOf(dom);
  const segBeats = segs.map((s, i) => {
    const end = i + 1 < segs.length ? segs[i + 1].time : Infinity;
    return beats.filter((b) => b >= s.time - 1 && b < end - 1);
  });
  let bestP = P, bestCost = Infinity;
  for (let d = -4e-3; d <= 40001e-7; d += 1e-4) {
    const cand = P * (1 + d);
    let cost = 0;
    for (const bs of segBeats) {
      if (bs.length < 2) continue;
      const res = bs.map((b) => b - Math.round((b - bs[0]) / cand) * cand);
      const ph = median(res);
      for (const r of res) cost += Math.abs(r - ph);
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestP = cand;
    }
  }
  P = bestP;
  {
    const bs = segBeats[domIdx];
    if (bs.length) phi = median(bs.map((b) => b - Math.round((b - bs[0]) / P) * P));
  }
  const bpmOut = quantize > 0 ? Math.round(6e4 / P / quantize) * quantize : 6e4 / P;
  P = 6e4 / bpmOut;
  {
    const bs = segBeats[domIdx];
    if (bs.length) phi = median(bs.map((b) => b - Math.round((b - bs[0]) / P) * P));
  }
  const tol = tolMs * Math.min(1, P / 360);
  const gridDist = (b, sub2) => {
    const g = P / sub2;
    const d = ((b - phi) % g + g) % g;
    return Math.min(d, g - d);
  };
  const explained = beats.map((b) => gridDist(b, 8) <= tol || gridDist(b, 6) <= tol);
  const variableSections = [];
  const bestFitRatio = (bs) => {
    let best = 0;
    for (const sub2 of [8, 6]) {
      const g = P / sub2;
      for (let step = 0; step < 24; step++) {
        const d0 = g * step / 24;
        let ok = 0;
        for (const b of bs) {
          const d = ((b - phi - d0) % g + g) % g;
          if (Math.min(d, g - d) <= tol) ok++;
        }
        if (ok / bs.length > best) best = ok / bs.length;
      }
    }
    return best;
  };
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.beats < Math.max(8, result.beats.length * 0.03)) continue;
    if (Math.abs(6e4 / s.bpm - P) / P <= 0.02) continue;
    const end = i + 1 < segs.length ? segs[i + 1].time : Infinity;
    const bs = beats.filter((b) => b >= s.time - 1 && b < end - 1);
    if (bs.length < 8) continue;
    const ivs = [];
    for (let k = 1; k < bs.length; k++) ivs.push(bs[k] - bs[k - 1]);
    const mean = ivs.reduce((a2, b) => a2 + b, 0) / ivs.length;
    const cv = Math.sqrt(ivs.reduce((a2, b) => a2 + (b - mean) * (b - mean), 0) / ivs.length) / mean;
    if (cv >= 0.1) continue;
    if (bestFitRatio(bs) >= 0.9) continue;
    const a = result.analysis;
    if (a) {
      const f0 = Math.max(0, Math.round(s.time / a.hopMs));
      const f1 = Math.min(a.env.length, Math.round((end === Infinity ? bs[bs.length - 1] : end) / a.hopMs));
      const win = a.env.subarray(f0, f1);
      const sDom = trackScore(win, P / a.hopMs);
      const sVar = trackScore(win, 6e4 / s.bpm / a.hopMs);
      if (sDom >= sVar * 0.7) continue;
      if (sVar < 0.06) continue;
    }
    variableSections.push({ time: s.time, bpm: s.bpm, beats: s.beats });
  }
  const a0 = result.analysis;
  if (a0) {
    const winMs = 8e3, stepMs = 4e3;
    const songEnd = beats[beats.length - 1];
    let marked = [];
    for (let t0 = Math.max(0, dom.time - winMs); t0 < songEnd; t0 += stepMs) {
      const idxs = [];
      for (let i = 0; i < beats.length; i++) if (beats[i] >= t0 && beats[i] < t0 + winMs) idxs.push(i);
      if (idxs.length < 6) continue;
      const un = idxs.filter((i) => !explained[i]);
      if (un.length / idxs.length < 0.5) continue;
      const bs = idxs.map((i) => beats[i]);
      const ivs = [];
      for (let k = 1; k < bs.length; k++) ivs.push(bs[k] - bs[k - 1]);
      const med = median(ivs);
      if (Math.abs(med - P) / P <= 0.02) continue;
      const f0 = Math.round(t0 / a0.hopMs), f1 = Math.min(a0.env.length, Math.round((t0 + winMs) / a0.hopMs));
      const win = a0.env.subarray(f0, f1);
      if (trackScore(win, P / a0.hopMs) >= trackScore(win, med / a0.hopMs) * 0.7) continue;
      marked.push({ t0, t1: t0 + winMs, med, n: idxs.length });
    }
    for (const m of marked) {
      if (variableSections.some((v) => Math.abs(v.time - m.t0) < winMs)) continue;
      variableSections.push({ time: Math.round(m.t0), bpm: Math.round(6e4 / m.med * 1e3) / 1e3, beats: m.n });
    }
    variableSections.sort((a, b) => a.time - b.time);
  }
  const explainedBeats = beats.filter((_, i) => explained[i]);
  const first = explainedBeats.length ? Math.min(...explainedBeats) : phi;
  const vsMerged = [];
  for (const v of variableSections) {
    const prev = vsMerged[vsMerged.length - 1];
    if (prev && Math.abs(6e4 / prev.bpm - 6e4 / v.bpm) / (6e4 / v.bpm) < 0.03) {
      prev.bpm = Math.round((prev.bpm * prev.beats + v.bpm * v.beats) / (prev.beats + v.beats) * 1e3) / 1e3;
      prev.beats += v.beats;
    } else vsMerged.push({ ...v });
  }
  const offset = Math.round(phi + Math.round((first - phi) / P) * P);
  return {
    bpm: Math.round(bpmOut * 1e3) / 1e3,
    offsetMs: offset,
    coverage: explainedBeats.length / beats.length,
    segmentCount: segs.length,
    rawBpm: dom.bpm,
    variableSections: vsMerged,
    lines: [
      { time: offset, bpm: Math.round(bpmOut * 1e3) / 1e3, meter: dom.meter },
      ...vsMerged.map((v) => ({ time: v.time, bpm: v.bpm, meter: dom.meter }))
    ].sort((a, b) => a.time - b.time)
  };
}

// src/osu/waveformData.ts
var SPECTRO_FRAME = 1024;
function mixdownMono(buf2) {
  const out = new Float32Array(buf2.length);
  const n = buf2.numberOfChannels;
  for (let ch = 0; ch < n; ch++) {
    const d = buf2.getChannelData(ch);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / n;
  }
  return out;
}
var HANN = hannWindow(SPECTRO_FRAME);
var scratchRe = new Float32Array(SPECTRO_FRAME);
var scratchIm = new Float32Array(SPECTRO_FRAME);
var scratchMags = new Float32Array(SPECTRO_FRAME / 2 + 1);

// src/osu/legacyResidual.ts
var WIN2 = 256;
var HOP2 = 11;
var SEARCH_RADIUS_MS = 10;
var PEAK_SUPPRESSION_MS = 5;
var PHASE_MIN = -30;
var PHASE_MAX = 30;
var PHASE_STEP = 0.5;
var TRANSITION_PENALTY = 5e-4;
function normalize(raw, hopMs) {
  const width = Math.max(1, Math.round(1e3 / hopMs));
  const output2 = new Float32Array(raw.length), queue = [];
  let running = 0, maximum = 0;
  for (let i = 0; i < raw.length; i++) {
    queue.push(raw[i]);
    running += raw[i];
    if (queue.length > width) running -= queue.shift();
    const value = Math.max(0, raw[i] - 0.7 * running / queue.length);
    output2[i] = value;
    maximum = Math.max(maximum, value);
  }
  if (maximum > 0) for (let i = 0; i < output2.length; i++) output2[i] /= maximum;
  return output2;
}
function multiBand(samples, sampleRate) {
  const frames = Math.max(0, Math.floor((samples.length - WIN2) / HOP2) + 1);
  const raw = Array.from({ length: 4 }, () => new Float32Array(frames));
  const hann = hannWindow(WIN2), re = new Float32Array(WIN2), im = new Float32Array(WIN2);
  let previous = null;
  for (let frame = 0; frame < frames; frame++) {
    const offset = frame * HOP2;
    for (let i = 0; i < WIN2; i++) {
      re[i] = samples[offset + i] * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    const magnitude = new Float32Array(WIN2 / 2);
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
  const hopMs = HOP2 / sampleRate * 1e3, biasMs = 3 * WIN2 / 4 / sampleRate * 1e3;
  return ["full", "low", "mid", "high"].map((name, index) => ({ name, env: normalize(raw[index], hopMs), hopMs, biasMs }));
}
function sample(envelope, timeMs) {
  const position = (timeMs - envelope.biasMs) / envelope.hopMs, left = Math.floor(position);
  if (left < 0 || left + 1 >= envelope.env.length) return 0;
  const fraction = position - left;
  return envelope.env[left] * (1 - fraction) + envelope.env[left + 1] * fraction;
}
function peaks(envelope) {
  const radius = Math.round(PEAK_SUPPRESSION_MS / envelope.hopMs), output2 = [];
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
    output2.push((i + delta) * envelope.hopMs + envelope.biasMs);
  }
  return output2;
}
function estimateGlobalDelay(envelope, calibration) {
  let best = { delayMs: 0, score: -Infinity };
  for (let delay = -60; delay <= 60.0001; delay += 0.25) {
    let score = 0;
    for (const hit of calibration) score += sample(envelope, hit + delay);
    score = calibration.length ? score / calibration.length : 0;
    if (score > best.score) best = { delayMs: delay, score };
  }
  return best.delayMs;
}
function prepareRedlines(input, durationMs) {
  const lines = input.filter((line) => Number.isFinite(line.timeMs) && Number.isFinite(line.bpm) && line.bpm > 0).map((line) => ({ ...line, beatLength: 6e4 / line.bpm })).sort((a, b) => a.timeMs - b.timeMs);
  return lines.map((line, index) => {
    const fallbackEnd = line.timeMs + line.beatLength * 4;
    const endMs = index + 1 < lines.length ? lines[index + 1].timeMs : durationMs || fallbackEnd;
    return {
      ...line,
      endMs,
      durationMs: Math.max(0, Math.min(endMs, durationMs || endMs) - Math.max(0, line.timeMs))
    };
  });
}
function prepareHits(times, redlines2) {
  const sorted = [...new Set(times.filter((time) => Number.isFinite(time) && time >= 0).map((time) => Math.round(time)))].sort((a, b) => a - b);
  return sorted.map((timeMs, index) => {
    let active = null;
    for (const line of redlines2) {
      if (line.timeMs > timeMs) break;
      active = line;
    }
    return { timeMs, region: (active?.durationMs ?? Infinity) <= 1200 ? "dense" : "stable", index };
  });
}
function segmentHits(redline, hits) {
  return hits.flatMap((hit) => hit.timeMs >= redline.timeMs && hit.timeMs < redline.endMs ? [hit.index] : []);
}
function emissions(redlines2, hits, envelopes, globalDelay, fold) {
  return redlines2.map((redline) => {
    const indices = segmentHits(redline, hits).filter((index) => fold === "all" || (fold === "even" ? index % 2 === 0 : index % 2 === 1));
    const scores = new Float64Array(Math.round((PHASE_MAX - PHASE_MIN) / PHASE_STEP) + 1);
    for (let shiftIndex = 0; shiftIndex < scores.length; shiftIndex++) {
      const shift = PHASE_MIN + shiftIndex * PHASE_STEP;
      const noteScores = indices.map((index) => {
        const time = hits[index].timeMs + globalDelay + shift;
        const bandScores = envelopes.map((envelope) => sample(envelope, time)).sort((a, b) => b - a);
        return (bandScores[0] + bandScores[1]) / 2;
      }).sort((a, b) => b - a);
      const keep = Math.max(1, Math.round(noteScores.length * 0.8));
      scores[shiftIndex] = indices.length ? noteScores.slice(0, keep).reduce((sum, value) => sum + value, 0) / keep : 0;
    }
    return { scores, support: indices.length, durationMs: redline.durationMs };
  });
}
function dynamicPhases(emission) {
  const count = emission[0]?.scores.length ?? 0;
  if (!count) return [];
  const costs = emission.map(() => new Float64Array(count)), back = emission.map(() => new Int32Array(count));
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
  const lastCosts = costs[costs.length - 1];
  for (let i = 1; i < count; i++) if (lastCosts[i] < lastCosts[state]) state = i;
  const phases = new Array(emission.length).fill(0);
  for (let segment = emission.length - 1; segment >= 0; segment--) {
    phases[segment] = PHASE_MIN + state * PHASE_STEP;
    state = back[segment][state];
  }
  return phases;
}
function nearestResidual(peakTimes, timeMs, globalDelay, phase) {
  const target = timeMs + globalDelay + phase;
  let low = 0, high = peakTimes.length;
  while (low < high) {
    const middle = low + high >> 1;
    if (peakTimes[middle] < target - SEARCH_RADIUS_MS) low = middle + 1;
    else high = middle;
  }
  let best = null;
  for (let index = low; index < peakTimes.length && peakTimes[index] <= target + SEARCH_RADIUS_MS; index++) {
    const peak = peakTimes[index];
    if (best === null || Math.abs(peak - target) < Math.abs(best - target)) best = peak;
  }
  return best === null ? null : best - globalDelay - phase - timeMs;
}
function computeLegacyResiduals(buf2, input) {
  if (buf2.length < WIN2 || buf2.numberOfChannels < 1 || input.hitTimesMs.length < 3 || !input.redlines.length) return [];
  const durationMs = buf2.length / buf2.sampleRate * 1e3;
  const redlines2 = prepareRedlines(input.redlines, durationMs);
  const hits = prepareHits(input.hitTimesMs, redlines2);
  if (hits.length < 3 || !redlines2.length) return [];
  const mono = mixdownMono(buf2);
  const envelopes = multiBand(mono, buf2.sampleRate), full = envelopes[0];
  const fullPeaks = peaks(full);
  const calibration = hits.filter((hit) => hit.region === "stable" && hit.timeMs >= 1e3 && hit.timeMs <= durationMs - 1e3).map((hit) => hit.timeMs);
  const globalDelay = estimateGlobalDelay(full, calibration);
  const phaseSets = {
    all: dynamicPhases(emissions(redlines2, hits, envelopes, globalDelay, "all")),
    even: dynamicPhases(emissions(redlines2, hits, envelopes, globalDelay, "even")),
    odd: dynamicPhases(emissions(redlines2, hits, envelopes, globalDelay, "odd"))
  };
  return hits.flatMap((hit) => {
    const segment = redlines2.findIndex((line) => hit.timeMs >= line.timeMs && hit.timeMs < line.endMs);
    const fold = hit.index % 2 === 0 ? "odd" : "even";
    const phase = phaseSets[fold][segment] ?? 0;
    const residualMs = nearestResidual(fullPeaks, hit.timeMs, globalDelay, phase);
    return residualMs === null || !Number.isFinite(residualMs) ? [] : [{ timeMs: hit.timeMs, residualMs }];
  });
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
function bezierApproximate(controlPoints, output2) {
  const count = controlPoints.length;
  const [l0, r] = bezierSubdivide(controlPoints);
  const l = [...l0];
  for (let i = 0; i < count - 1; ++i) l.push(r[i + 1]);
  output2.push(controlPoints[0]);
  for (let i = 1; i < count - 1; ++i) {
    const index = 2 * i;
    output2.push(scale(add(add(l[index - 1], scale(l[index], 2)), l[index + 1]), 0.25));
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
  const output2 = [];
  const stack = [...segments].reverse();
  while (stack.length > 0) {
    const parent = stack.pop();
    if (bezierIsFlatEnough(parent)) {
      bezierApproximate(parent, output2);
      continue;
    }
    const [l, r] = bezierSubdivide(parent);
    stack.push(r);
    stack.push(l);
  }
  output2.push(controlPoints[controlPoints.length - 1]);
  return output2;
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

// verifier/v663/analyze-initial.ts
var root = __dirname;
var meta = JSON.parse((0, import_node_fs.readFileSync)((0, import_node_path.join)(root, "decoded", "meta.json"), "utf8"));
var channels = [];
for (let channel = 0; channel < meta.numberOfChannels; channel++) {
  const raw = (0, import_node_fs.readFileSync)((0, import_node_path.join)(root, "decoded", `ch${channel}.f32`));
  channels.push(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
}
var buf = {
  sampleRate: meta.sampleRate,
  numberOfChannels: meta.numberOfChannels,
  length: meta.length,
  getChannelData: (channel) => channels[channel]
};
var beatmap = parseOsu((0, import_node_fs.readFileSync)((0, import_node_path.join)(root, "source", "suite-magic.osu"), "utf8"));
var redlines = beatmap.timingPoints.filter((point) => point.uninherited && point.beatLength > 0).map((point) => ({ timeMs: point.time, bpm: 6e4 / point.beatLength, meter: point.meter })).sort((a, b) => a.timeMs - b.timeMs);
console.log(`initial bpm detection: ${meta.durationMs.toFixed(3)} ms, ${redlines.length} candidate redlines, ${beatmap.hitObjects.length} objects`);
var detected = detectBpm(buf);
var constant = extractConstantTempo(detected);
console.log(`initial bpm done: ${detected.beats.length} beats, ${detected.segments.length} segments`);
var residuals = computeLegacyResiduals(buf, {
  hitTimesMs: beatmap.hitObjects.map((object) => object.time),
  redlines: redlines.map(({ timeMs, bpm }) => ({ timeMs, bpm }))
});
console.log(`legacy residual done: ${residuals.length}/${beatmap.hitObjects.length} candidates`);
function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), position = (sorted.length - 1) * q;
  const low = Math.floor(position), fraction = position - low;
  return sorted[low] * (1 - fraction) + sorted[Math.min(low + 1, sorted.length - 1)] * fraction;
}
function stats(values) {
  const absolute = values.map(Math.abs);
  return {
    count: values.length,
    medianMs: quantile(values, 0.5),
    meanMs: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
    medianAbsMs: quantile(absolute, 0.5),
    p90AbsMs: quantile(absolute, 0.9),
    minMs: values.length ? Math.min(...values) : null,
    maxMs: values.length ? Math.max(...values) : null
  };
}
var redlineIndex = 0;
var groups = redlines.map(() => []);
for (const residual of residuals) {
  while (redlineIndex + 1 < redlines.length && residual.timeMs >= redlines[redlineIndex + 1].timeMs) redlineIndex++;
  if (residual.timeMs >= redlines[redlineIndex].timeMs) groups[redlineIndex].push(residual.residualMs);
}
var perRedline = redlines.map((line, index) => {
  const endMs = index + 1 < redlines.length ? redlines[index + 1].timeMs : meta.durationMs;
  return { index, ...line, endMs, durationMs: endMs - line.timeMs, ...stats(groups[index]) };
});
var output = {
  version: "v663-initial-v1",
  audio: meta,
  map: { redlineCount: redlines.length, objectCount: beatmap.hitObjects.length },
  detected: { beats: detected.beats, segments: detected.segments, constant },
  residualOverall: stats(residuals.map((residual) => residual.residualMs)),
  residuals,
  perRedline
};
(0, import_node_fs.writeFileSync)((0, import_node_path.join)(root, "initial-result.json"), JSON.stringify(output, null, 2));
console.log(JSON.stringify({ residualOverall: output.residualOverall, constant }, null, 2));
console.log("V663_INITIAL_ANALYSIS_WRITTEN");
