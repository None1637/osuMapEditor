// v649: BASS 驱动代际、原生暂停恢复、位置锚定与失败回退行为。
import { BassPlaybackDriver, type BassStartOptions } from '../../src/osu/clock/BassPlaybackDriver';

const sleep = (ms = 0) => new Promise(r => setTimeout(r, ms));
let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};

const anchors: [number, boolean][] = [];
let fail = 0, ended = 0;
const hooks = {
  canAnchor: () => true,
  anchor: (seconds: number, resync: boolean) => { anchors.push([seconds, resync]); },
  onFail: () => { fail++; }, onEnded: () => { ended++; },
};
const calls = { pause: 0, stop: 0, resume: 0, play: 0 };
const api = {
  bassPlay: async () => { calls.play++; return { ok: true, seconds: 0.5 }; },
  bassResume: async () => { calls.resume++; return { ok: true, seconds: 0.75 }; },
  bassPosition: async () => ({ ok: true, seconds: 0.6 }),
  bassPause: async () => { calls.pause++; return true; },
  bassStop: async () => { calls.stop++; return true; },
  bassVolume: async () => true,
};
(globalThis as unknown as { window: unknown }).window = { osuEditor: api };
const options = (overrides: Partial<BassStartOptions> = {}): BassStartOptions => ({
  api: api as unknown as BassStartOptions['api'], offset: 0, rate: 0.25, volume: 0,
  duration: 10, audioUrl: 'blob:test', audioFilename: 'a.mp3', folderRel: 'set/folder', ...overrides,
});

const d = new BassPlaybackDriver(hooks);
ok(d.start(options()), '有效曲库输入同步接受 BASS 起播');
await sleep(10);
ok(calls.play === 1 && d.bassActive && d.bassSync?.seconds === 0.6, '起播后立即轮询原生位置');
ok(anchors[0]?.[0] === 0.5 && anchors[0]?.[1] === true && anchors.some(a => a[0] === 0.6 && !a[1]), '起播重排程与后续轻量时钟锚定顺序不变');
const p0 = d.positionMs(0.25);
ok(p0 !== null && p0 >= 600 && p0 < 650, `位置仅按原生样本和倍率外推 (${p0})`);

d.stop(true);
ok(calls.pause === 1 && d.bassPaused && !d.bassActive && d.bassSync === null, '用户暂停保留原生流并清显示锚点');
d.start(options());
await sleep(10);
ok(calls.resume === 1 && d.bassActive && !d.bassPaused, '恢复使用 bassResume，不重建文件');
ok(anchors.some(a => a[0] === 0.75 && a[1] === true), '恢复位置同时重锚 hitsound');
d.stop(true);
d.stop(false);
ok(calls.stop === 1 && !d.bassPaused && d.nativeBassPosition === null, '暂停流销毁仍调用 bassStop (v631)');

// 失败只作用于当前代，并通知 store 回退。
const d2 = new BassPlaybackDriver(hooks);
const failApi = { ...api, bassPlay: async () => ({ ok: false }) };
d2.start(options({ api: failApi as unknown as BassStartOptions['api'] }));
await sleep();
ok(d2.bassUnavailable && !d2.bassActive && fail === 1, '当前代起播失败设置 unavailable 并触发原回退回调');
d2.stop(false);

// 旧流在音频字节读取阶段被取消时，不得继续调用 bassPlay（原有 fetch 后代际守卫）。
let resolveFetch!: (v: { ok: boolean; arrayBuffer: () => Promise<ArrayBuffer> }) => void;
const originalFetch = globalThis.fetch;
globalThis.fetch = () => new Promise(r => { resolveFetch = r; }) as Promise<Response>;
const playBeforeStale = calls.play;
const d3 = new BassPlaybackDriver(hooks);
d3.start(options({ folderRel: undefined }));
d3.stop(false);
resolveFetch({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) });
await sleep();
globalThis.fetch = originalFetch;
ok(calls.play === playBeforeStale && d3.bassSync === null, 'stop 后旧音频读取完成不会继续 bassPlay');

const d4 = new BassPlaybackDriver(hooks);
d4.start(options({ duration: 0, rate: 1 }));
await sleep(130);
ok(ended === 1 && !d4.bassActive, '自然播完只触发当前代 onEnded');
d4.stop(false);

if (failures) throw new Error(`TESTS_V649_FAILED: ${failures}`);
console.log('TESTS_V649_ALL_PASSED');
