// v649: BassPlaybackDriver 独立性与 store 时钟/兼容门面接线。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v649/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const driver = read('src/osu/clock/BassPlaybackDriver.ts');
const store = read('src/osu/store.ts');
ok(driver.includes('export class BassPlaybackDriver') && driver.includes('bassGen = 0') && driver.includes('startPositionPolling'), '驱动拥有 IPC 代际与位置轮询');
ok(driver.includes('o.api.bassResume()') && driver.includes('o.api.bassPlay(') && driver.includes('getElectronAPI()?.bassPause()'), '原生 play/resume/pause IPC 保持');
ok(driver.includes('p.seconds * 1000 + (performance.now() - p.atMs) * rate'), '原始位置直接外推，无固定补偿或高水位');
ok(store.includes('private bassDriver = new BassPlaybackDriver') && store.includes('this.clock!.onStartedAtCtxTime(this.actx!.currentTime, seconds * 1000 + this.appliedPlaybackOffsetMs())'),
  'store 仍用 BASS 样本 + lazer 偏移层锚定 AudioClock (v726)');
ok(store.includes('if (resync) { this.rebuildEventsIfDirty(); this.scheduler?.resync(); this.resyncLoops(); }'), '起播/恢复仍按原顺序重排 hitsound 与滑条循环');
ok(store.includes('return this.bassDriver.start({') && store.includes('this.bassDriver.stop(pauseOnly)') && store.includes('this.bassDriver.positionMs(this.playbackRate)'), 'start/stop/position 三个 store 入口纯委派');
ok(store.includes('get bassActive()') && store.includes('get bassSync()') && store.includes('get nativeBassPosition()') && store.includes('get debugBassCalls()'), 'CDP 所需公开状态兼容保留');

try {
  await build({ entryPoints: [path.join(root, 'verifier/v649/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V649_FAILED' : 'VERIFIER_V649_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
