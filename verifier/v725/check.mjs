// v725: 播放中滚轮步长对齐 stable (去掉 BPM/120 放大) + BASS 异步 play 回执世代校验.
// 注: v725 曾在 sidecar 加过 19.5ms 固定补偿; v726 起已改为 lazer 时钟偏移层结构,
//     sidecar 只回报原始流位置; 音频对齐与偏移层由 verifier/v726 覆盖.
// 运行: node verifier/v725/check.mjs
import { buildSync } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const assert = (cond, msg) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };

console.log('== A) 源码契约');
{
  const pkg = JSON.parse(read('package.json'));
  assert(pkg.version === '0.1.4' && pkg.osuMapEditorBuild >= 725, `package: 0.1.4 + osuMapEditorBuild ≥ 725 (实际 ${pkg.osuMapEditorBuild})`);
  const driver = read('src/osu/clock/BassPlaybackDriver.ts');
  const at = driver.indexOf('const r = await o.api.bassPlay(');
  const seg = at >= 0 ? driver.slice(at, at + 700) : '';
  assert(at >= 0 && /v725: 播放中连续滚轮会产生多个异步 play 请求/.test(seg) && /if \(gen !== this\.bassGen\) return;/.test(seg),
    'BassPlaybackDriver: bassPlay await 之后校验世代, 丢弃旧请求回执');
  assert(/if \(gen !== this\.bassGen \|\| !this\.hooks\.canAnchor\(\) \|\| typeof r\.seconds !== 'number'\) return;/.test(driver),
    'BassPlaybackDriver: resume 分支同样校验世代');

  const seek = read('src/osu/seekSnapping.ts');
  const fnAt = seek.indexOf('export function playingWheelStepMs');
  const fn = fnAt >= 0 ? seek.slice(fnAt, fnAt + 700) : '';
  assert(!/bpm\s*\/\s*120|60000\s*\/\s*bl/.test(fn), 'playingWheelStepMs: 去掉 BPM/120 放大');
  assert(/const ibl = Math\.floor\(bl\);\s*if \(ibl <= 0\) return 500;\s*return bl \* \(1 \+ Math\.floor\(250 \/ ibl\)\);/.test(fn),
    'playingWheelStepMs: stable 口径 BeatLength × (1+250/(int)BeatLength)');
  const store = read('src/osu/store.ts');
  assert(/const step = playingWheelStepMs\(bm\.timingPoints, this\.currentTime\);\s*this\.seekWhilePlaying\(this\.positionMs\(\) \+ steps \* step\);/.test(store),
    'store: 播放中滚轮仍把 playingWheelStepMs 作为唯一寻址步长');
}

console.log('== B) 纯函数: 播放中滚轮步长');
{
  const res = buildSync({
    entryPoints: [path.join(root, 'verifier/v725/tests.ts')], bundle: true, format: 'esm',
    platform: 'node', write: false, alias: { '@': path.join(root, 'src') },
  });
  await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
}

console.log(failures ? `\nVERIFIER_V725_FAILED: ${failures} 处失败` : '\nVERIFIER_V725_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
