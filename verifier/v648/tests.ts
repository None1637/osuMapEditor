// v648: EditorNotifier 行为 — 版本号、通知顺序、独立播放帧通道和退订保持原语义。
import { EditorNotifier } from '../../src/osu/editorNotifier';

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};

const n = new EditorNotifier();
ok(n.getVersion() === 0 && n.getDataVersion() === 0 && n.getPlaybackFrameVersion() === 0, '三个版本号初始为 0');
const events: string[] = [];
let dirty = 0;
const off = n.subscribe(() => events.push(`main@${n.getVersion()}/${n.getDataVersion()}/dirty${dirty}`));
n.subscribePlaybackFrame(() => events.push(`frame@${n.getPlaybackFrameVersion()}`));

n.emitData(() => { dirty++; events.push('dirty'); });
ok(n.getVersion() === 1 && n.getDataVersion() === 1 && n.getPlaybackFrameVersion() === 0, '完整数据通知同时递增 version/dataVersion');
ok(events.join(',') === 'dirty,main@1/1/dirty1', '完整通知顺序：版本递增 → 脏检查 → 主订阅者');

events.length = 0;
n.emitPlayback();
n.emitSelection();
n.commitDragFrame();
ok(n.getVersion() === 4 && n.getDataVersion() === 1, '播放/选区/拖拽只递增 version');
ok(dirty === 1 && n.getDataVersion() === 1 && n.getPlaybackFrameVersion() === 0, '轻量通知不递增数据版本、不重算脏标记');
ok(events.join(',') === 'main@2/1/dirty1,main@3/1/dirty1,main@4/1/dirty1', '三种轻量通知仍走同一主订阅通道');

events.length = 0;
n.emitPlaybackFrame();
ok(n.getVersion() === 4 && n.getDataVersion() === 1 && n.getPlaybackFrameVersion() === 1, '逐帧播放只递增 playbackFrameVersion');
ok(events.join(',') === 'frame@1', '逐帧播放只通知独立订阅者');

off();
n.emitSelection();
n.emitPlaybackFrame();
ok(events.join(',') === 'frame@1,frame@2', '主订阅退订立即生效，播放帧通道不受影响');

if (failures) throw new Error(`TESTS_V648_FAILED: ${failures}`);
console.log('TESTS_V648_ALL_PASSED');
