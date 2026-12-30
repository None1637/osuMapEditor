// verifier/v663/export-onsets.ts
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
var WIN = 512;
var HOP = 64;
function onsetEnvelope(samples, sr, win2 = WIN, hop2 = HOP) {
  const frames = Math.max(0, Math.floor((samples.length - win2) / hop2) + 1);
  const env2 = new Float32Array(frames);
  const hann = hannWindow(win2);
  const re = new Float32Array(win2), im = new Float32Array(win2);
  const bins = win2 >> 1;
  let prev = null;
  for (let f = 0; f < frames; f++) {
    const off = f * hop2;
    for (let i = 0; i < win2; i++) {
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
    env2[f] = flux;
  }
  const w = Math.max(1, Math.round(1e3 / (hop2 / sr * 1e3)));
  const norm = new Float32Array(frames);
  let run = 0;
  const q = [];
  let maxV = 0;
  for (let i = 0; i < frames; i++) {
    q.push(env2[i]);
    run += env2[i];
    if (q.length > w) run -= q.shift();
    const v = Math.max(0, env2[i] - run / q.length * 0.7);
    norm[i] = v;
    if (v > maxV) maxV = v;
  }
  if (maxV > 0) for (let i = 0; i < frames; i++) norm[i] /= maxV;
  return { env: norm, hopMs: hop2 / sr * 1e3 };
}

// verifier/v663/export-onsets.ts
var root = __dirname;
var meta = JSON.parse((0, import_node_fs.readFileSync)((0, import_node_path.join)(root, "decoded", "meta.json"), "utf8"));
var mono = new Float32Array(meta.length);
for (let channel = 0; channel < meta.numberOfChannels; channel++) {
  const raw = (0, import_node_fs.readFileSync)((0, import_node_path.join)(root, "decoded", `ch${channel}.f32`));
  const data = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  for (let i = 0; i < mono.length; i++) mono[i] += data[i] / meta.numberOfChannels;
}
var win = 256;
var hop = 11;
var { env, hopMs } = onsetEnvelope(mono, meta.sampleRate, win, hop);
var biasMs = 3 * win / 4 / meta.sampleRate * 1e3;
var radius = Math.round(5 / hopMs);
var peaks = [];
for (let i = 1; i + 1 < env.length; i++) {
  const center = env[i];
  if (center < 0.02) continue;
  let maximum = true;
  for (let j = Math.max(0, i - radius); j <= Math.min(env.length - 1, i + radius); j++) {
    if (env[j] > center || env[j] === center && j < i) {
      maximum = false;
      break;
    }
  }
  if (!maximum) continue;
  const left = env[i - 1], right = env[i + 1], denominator = left - 2 * center + right;
  const delta = Math.abs(denominator) > 1e-12 ? Math.max(-1, Math.min(1, 0.5 * (left - right) / denominator)) : 0;
  peaks.push({ timeMs: (i + delta) * hopMs + biasMs, strength: center });
}
(0, import_node_fs.writeFileSync)((0, import_node_path.join)(root, "decoded", "full-env.f32"), Buffer.from(env.buffer, env.byteOffset, env.byteLength));
(0, import_node_fs.writeFileSync)((0, import_node_path.join)(root, "onset-peaks.json"), JSON.stringify({ version: "v663-full-onset-v1", sampleRate: meta.sampleRate, win, hop, hopMs, biasMs, peaks }, null, 2));
console.log(JSON.stringify({ frames: env.length, hopMs, biasMs, peaks: peaks.length }));
console.log("V663_ONSETS_WRITTEN");
