// v663: 导出原采样率 full onset 包络与亚帧峰，供独立网格拟合和绘图复核。
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { onsetEnvelope } from '../../src/osu/bpmDetect';

const root = __dirname;
const meta = JSON.parse(readFileSync(join(root, 'decoded', 'meta.json'), 'utf8'));
const mono = new Float32Array(meta.length);
for (let channel = 0; channel < meta.numberOfChannels; channel++) {
  const raw = readFileSync(join(root, 'decoded', `ch${channel}.f32`));
  const data = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  for (let i = 0; i < mono.length; i++) mono[i] += data[i] / meta.numberOfChannels;
}
const win = 256, hop = 11;
const { env, hopMs } = onsetEnvelope(mono, meta.sampleRate, win, hop);
const biasMs = 3 * win / 4 / meta.sampleRate * 1000;
const radius = Math.round(5 / hopMs);
const peaks: { timeMs: number; strength: number }[] = [];
for (let i = 1; i + 1 < env.length; i++) {
  const center = env[i];
  if (center < 0.02) continue;
  let maximum = true;
  for (let j = Math.max(0, i - radius); j <= Math.min(env.length - 1, i + radius); j++) {
    if (env[j] > center || (env[j] === center && j < i)) { maximum = false; break; }
  }
  if (!maximum) continue;
  const left = env[i - 1], right = env[i + 1], denominator = left - 2 * center + right;
  const delta = Math.abs(denominator) > 1e-12 ? Math.max(-1, Math.min(1, 0.5 * (left - right) / denominator)) : 0;
  peaks.push({ timeMs: (i + delta) * hopMs + biasMs, strength: center });
}
writeFileSync(join(root, 'decoded', 'full-env.f32'), Buffer.from(env.buffer, env.byteOffset, env.byteLength));
writeFileSync(join(root, 'onset-peaks.json'), JSON.stringify({ version: 'v663-full-onset-v1', sampleRate: meta.sampleRate, win, hop, hopMs, biasMs, peaks }, null, 2));
console.log(JSON.stringify({ frames: env.length, hopMs, biasMs, peaks: peaks.length }));
console.log('V663_ONSETS_WRITTEN');
