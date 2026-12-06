// v639: 对齐 TrackBass Tempo 参数；真实歌曲按 lazer 的 20ms 波形显示约定验收
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sidecar = fs.readFileSync(path.join(root, 'native/BassAudioSidecar/Program.cs'), 'utf8');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
ok(sidecar.includes('ChannelAttribute.TempoUseQuickAlgorithm, 1'), 'TrackBass quick algorithm=1');
ok(sidecar.includes('ChannelAttribute.TempoOverlapMilliseconds, 4'), 'TrackBass overlap=4ms');
ok(sidecar.includes('ChannelAttribute.TempoSequenceMilliseconds, 10'), 'v640: sequence 缩短为 10ms 以降低处理前瞻');
ok(sidecar.includes('(ChannelAttribute)65559, 1'), 'TrackBass tempo option=1');
ok(!sidecar.includes('DataFlags.Available') && !sidecar.includes('PendingBufferMs'), '禁止 Available 和输出缓冲校准');
ok(sidecar.includes('Bass.ChannelGetPosition(stream, PositionFlags.Bytes)'), '与 TrackBass 一样直接读取原始流位置');

const actualSong = process.env.ACTUAL_SONG ?? 'F:\\Backup\\D\\osu!\\Songs\\beatmap-639217845366573336-audio\\audio.mp3';
if (!fs.existsSync(actualSong)) {
  console.log('  SKIP: 未找到 ACTUAL_SONG，真实歌曲回环需在原谱面环境运行');
} else {
  const dir = path.join(root, 'tmp/v639');
  fs.mkdirSync(dir, { recursive: true });
  const rawPath = path.join(dir, 'actual-base.s16le');
  const sourcePath = path.join(dir, 'actual-with-impulses.wav');
  const sampleRate = 48000, impulseTimes = [10.5, 11.5, 12.5, 14];
  execSync(`ffmpeg -y -loglevel error -i "${actualSong}" -t 15 -ac 1 -ar ${sampleRate} -af volume=0.01 -f s16le -acodec pcm_s16le "${rawPath}"`, { cwd: root, stdio: 'inherit' });
  const pcm = fs.readFileSync(rawPath);
  for (const t of impulseTimes) {
    for (let i = 0; i < 48; i++) pcm.writeInt16LE(Math.round(28000 * (1 - i / 48)), Math.round(t * sampleRate) * 2 + i * 2);
  }
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + pcm.length, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(pcm.length, 40); pcm.copy(wav, 44);
  fs.writeFileSync(sourcePath, wav);

  // 默认 Tempo 参数在此夹具上提前约 73–85ms；TrackBass 参数应降至约 30ms，
  // 再扣除项目已有的 lazer WAVEFORM_VISUAL_OFFSET=20ms，用户看到的波形差应在 ±25ms 内。
  execSync('node verifier/v628/check.mjs', {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      CUSTOM_SOURCE: sourcePath,
      AUDIO_FILENAME: 'actual-with-impulses.mp3',
      START_MS: '10000',
      SKIP_INITIAL: '1',
      IMPULSE_TIMES: impulseTimes.join(','),
      RECORD_SECONDS: '18',
      PEAK_THRESHOLD: '0.3',
      ROBUST_PEAKS: '1',
      TIMELINE_VISUAL_OFFSET_MS: process.env.TIMELINE_VISUAL_OFFSET_MS ?? '20',
    },
  });
}

console.log(failures ? `VERIFIER_V639_FAILED: ${failures}` : 'VERIFIER_V639_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
