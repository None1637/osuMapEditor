// v648: EditorNotifier 数据/播放通知语义与 store 外观保护。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'verifier/v648/_bundle.mjs');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
let failures = 0;
const ok = (condition, message) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const notifier = read('src/osu/editorNotifier.ts');
const store = read('src/osu/store.ts');
ok(notifier.includes('export class EditorNotifier') && notifier.includes('private listeners') && notifier.includes('private playbackFrameListeners'), '通知模块拥有两套既有订阅者集合');
ok(notifier.indexOf('this.version++') < notifier.indexOf('refreshDirty()') && notifier.indexOf('refreshDirty()') < notifier.indexOf('this.listeners.forEach'), '完整通知保持版本→脏检查→订阅者顺序');
ok(store.includes('subscribe = this.notifier.subscribe') && store.includes('getVersion = this.notifier.getVersion') && store.includes('getDataVersion = this.notifier.getDataVersion'), 'useSyncExternalStore 三个主通道入口原样保留');
ok(store.includes('subscribePlaybackFrame = this.notifier.subscribePlaybackFrame') && store.includes('getPlaybackFrameVersion = this.notifier.getPlaybackFrameVersion'), '播放逐帧订阅入口原样保留');
ok(store.includes('private get dataVersion()') && store.includes('private set dataVersion('), 'hitsound 事件表所用 dataVersion 内部入口保留');
ok(store.includes('this.notifier.emitData(() => this.refreshDirty())') && store.includes('this.notifier.emitPlaybackFrame()') && store.includes('this.notifier.commitDragFrame()'), 'store 各通知类型仅做原语义委派');
ok(store.includes('useSyncExternalStore(store.subscribe, store.getVersion)') && store.includes('useSyncExternalStore(store.subscribePlaybackFrame, store.getPlaybackFrameVersion)'), 'React 订阅调用点不变');

try {
  await build({ entryPoints: [path.join(root, 'verifier/v648/tests.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out });
  console.log(execSync(`node "${out}"`, { cwd: root, encoding: 'utf8' }).trim());
} finally { if (fs.existsSync(out)) fs.unlinkSync(out); }
console.log(failures ? 'VERIFIER_V648_FAILED' : 'VERIFIER_V648_ALL_TESTS_PASSED');
process.exit(failures ? 1 : 0);
