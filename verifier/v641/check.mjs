// v641: 长音频必须先定位原始解码流，Tempo 流 seek 的非线性映射会造成可变延迟/提前结束
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const seek = sidecar.indexOf('Bass.ChannelSetPosition(decode');
const tempo = sidecar.indexOf('BassFx.TempoCreate');
ok(seek >= 0 && tempo > seek && sidecar.includes('PositionFlags.Bytes | PositionFlags.DecodeTo'), '原始解码流使用 DecodeTo 精确定位后再创建 Tempo');
ok(!sidecar.includes('Bass.ChannelSetPosition(stream') && !sidecar.includes('DataFlags.Available'), '不在 Tempo 流上 seek，也不使用 Available');
ok(sidecar.includes('ChannelAttribute.TempoSequenceMilliseconds, 10'), '保留实测的 10ms Tempo 前瞻');

const actualSong = process.env.ACTUAL_SONG ?? 'F:\\Backup\\D\\osu!\\Songs\\beatmap-639217845366573336-audio\\audio.mp3';
if (!fs.existsSync(actualSong)) {
  console.log('  SKIP: 未找到 ACTUAL_SONG，长音频回环需在原谱面环境运行');
} else {
  const dir = path.join(root, 'tmp/v641');
  fs.mkdirSync(dir, { recursive: true });
  const rawPath = path.join(dir, 'long-base.s16le');
  const sourcePath = path.join(dir, 'long-with-impulses.wav');
  const sampleRate = 48000, impulseTimes = [89, 91, 138, 140];
  execSync(`ffmpeg -y -loglevel error -i "${actualSong}" -t 150 -ac 1 -ar ${sampleRate} -af "volume=0.01,apad=whole_dur=150" -f s16le -acodec pcm_s16le "${rawPath}"`, { cwd: root, stdio: 'inherit' });
  const pcm = fs.readFileSync(rawPath);
  for (const t of impulseTimes) {
    for (let i = 0; i < 4800; i++) {
      const envelope = Math.min(1, i / 240, (4800 - 1 - i) / 240);
      const sample = Math.round(28000 * envelope * Math.sin(2 * Math.PI * 12000 * i / sampleRate));
      pcm.writeInt16LE(sample, Math.round(t * sampleRate) * 2 + i * 2);
    }
  }
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + pcm.length, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(pcm.length, 40); pcm.copy(wav, 44);
  fs.writeFileSync(sourcePath, wav);

  for (const test of [
    { start: 85000, impulses: [89, 91], seconds: 26 },
    { start: 130000, impulses: [138, 140], seconds: 42 },
  ]) {
    execSync('node verifier/v628/check.mjs', {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        CUSTOM_SOURCE: sourcePath,
        AUDIO_FILENAME: 'alignment-source.wav',
        START_MS: String(test.start),
        SKIP_INITIAL: '1',
        IMPULSE_TIMES: test.impulses.join(','),
        RECORD_SECONDS: String(test.seconds),
        PEAK_THRESHOLD: '0.15',
        MARKER_HZ: '12000',
        ROBUST_PEAKS: '1',
        TIMELINE_VISUAL_OFFSET_MS: '0',
        OFFSET_THRESHOLD_MS: '40', // 长音频瞬态经 Tempo 涂抹后允许 ±40ms；可变数百 ms 的 seek 错误仍会失败
      },
    });
  }
}
console.log(failures ? `VERIFIER_V641_FAILED: ${failures}` : 'VERIFIER_V641_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
