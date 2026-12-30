// v724 纯函数: 事件表重建 (播放中 emit / Ctrl·Alt+滚轮) 不重复排程 lookahead 内已排程的 hitsound;
//   seek/重启 (resync) 仍会清空记录并按新时间线重排.
// 反馈: 「超神祕bug 在播放圖譜的時候按ctrl or alt 滾輪會讓hitsound超大聲」
import { HitSoundScheduler, type HitSoundEvent } from '../../src/osu/clock/HitSoundScheduler';

let failures = 0;
const assert = (cond: boolean, msg: string) => { if (!cond) { failures++; console.error('  FAIL:', msg); } else console.log('  ok:', msg); };
const section = (s: string) => console.log('== ' + s);

class FakeClock {
  now = 1000;
  running = true;
  baseCtx = 50;
  rawNowMs() { return this.now; }
  ctxTimeForMapTime(ms: number) { return ms >= this.now ? this.baseCtx + (ms - this.now) / 1000 : null; }
}
function makeSched(clock: FakeClock, scheduled: { at: number; id: string; vol?: number }[]) {
  return new HitSoundScheduler(clock as never, { schedule: (at, id, _fb, vol) => scheduled.push({ at, id, vol }) });
}
const ev = (t: number, id: string, volume = 80): HitSoundEvent => ({ mapTimeMs: t, soundId: id, volume });

section('A: 事件表重建 (非 seek) 跳过已排程事件, 不重复叠响');
{
  const clock = new FakeClock(); clock.now = 1000;
  const scheduled: { at: number; id: string; vol?: number }[] = [];
  const s = makeSched(clock, scheduled);
  const events = [ev(1100, 'normal-hitnormal'), ev(1200, 'normal-hitclap'), ev(1500, 'normal-hitwhistle')];
  s.setEvents(events); s.tick();
  assert(scheduled.length === 2, `首帧只排程 lookahead 250ms 内的 2 条 (实际 ${scheduled.length})`);

  // 模拟播放中 Ctrl+wheel 改节拍细分 / Alt+wheel 缩放 → store.emit → dataVersion 变 → 每帧重建事件表
  clock.now = 1010;
  s.setEvents([...events]); s.resyncKeepScheduled(); s.tick();
  assert(scheduled.length === 2, `重建事件表后同一批事件不再排第二次 (仍为 ${scheduled.length})`);
  clock.now = 1020;
  s.setEvents([...events]); s.resyncKeepScheduled(); s.tick();
  assert(scheduled.length === 2, `连续重建 (滚轮连滚) 仍不叠响 (${scheduled.length})`);
  // 连续 emit 10 次 + tick
  for (let i = 0; i < 10; i++) { clock.now = 1030 + i * 5; s.setEvents([...events]); s.resyncKeepScheduled(); s.tick(); }
  assert(scheduled.length === 2, `10 次重建后总排程数不变 (${scheduled.length})`);
  assert(scheduled.filter(x => x.id === 'normal-hitnormal').length === 1 && scheduled.filter(x => x.id === 'normal-hitclap').length === 1,
    '每个事件在 lookahead 窗口内只送 sink 一次');

  // 时间正常推进: 后面的新事件仍会按点排程, 且只排一次
  clock.now = 1260; s.tick();
  assert(scheduled.length === 3 && scheduled[2]!.id === 'normal-hitwhistle' && Math.abs(scheduled[2]!.at - (clock.baseCtx + (1500 - 1260) / 1000)) < 1e-9,
    `后续事件 1500 仍在正确时间排程一次 (at=${scheduled[2]?.at})`);
  clock.now = 1270; s.tick();
  assert(scheduled.length === 3, '后续帧不会重复排已处理事件');
}

section('B: seek / 重启 (resync) 仍清空记录并重排');
{
  const clock = new FakeClock(); clock.now = 1000;
  const scheduled: { at: number; id: string; vol?: number }[] = [];
  const s = makeSched(clock, scheduled);
  const events = [ev(1100, 'normal-hitnormal'), ev(1200, 'normal-hitclap')];
  s.setEvents(events); s.tick();
  assert(scheduled.length === 2, '首帧排 2 条');
  clock.now = 1000;
  s.resync(); s.tick(); // 调用方已 stopAllHitVoices: 按新锚点重新排 lookahead
  assert(scheduled.length === 4, `resync 后已清空去重记录, 两条重新排程 (${scheduled.length})`);
  const again = scheduled.slice(2).map(x => x.id).join(',');
  assert(again === 'normal-hitnormal,normal-hitclap', `resync 重排顺序正确 (${again})`);
}

section('C: 完全相同的多条事件仍各自排程 (按条数匹配)');
{
  const clock = new FakeClock(); clock.now = 1000;
  const scheduled: { at: number; id: string; vol?: number }[] = [];
  const s = makeSched(clock, scheduled);
  const events = [ev(1100, 'normal-hitnormal'), ev(1100, 'normal-hitnormal'), ev(1100, 'normal-hitclap'), ev(1300, 'normal-hitwhistle')];
  s.setEvents(events); s.tick();
  assert(scheduled.length === 3 && scheduled.filter(x => x.id === 'normal-hitnormal').length === 2,
    `同一时刻两条 hitnormal + 一条 clap 都排程 (${scheduled.length})`);
  clock.now = 1010;
  s.setEvents([...events]); s.resyncKeepScheduled(); s.tick();
  assert(scheduled.length === 3 && scheduled.filter(x => x.id === 'normal-hitnormal').length === 2,
    '重建后相同的两条 hitnormal 也不会补排; 总条数不变');
  clock.now = 1100; s.tick();
  assert(scheduled.length === 4 && scheduled[3]!.id === 'normal-hitwhistle', '后续 1300 事件仍排程一次');
}

section('D: 重建时新增/变化的事件按新表生效, 未变的跳过');
{
  const clock = new FakeClock(); clock.now = 1000;
  const scheduled: { at: number; id: string; vol?: number }[] = [];
  const s = makeSched(clock, scheduled);
  s.setEvents([ev(1100, 'normal-hitnormal', 80), ev(1200, 'normal-hitclap', 80)]);
  s.tick();
  assert(scheduled.length === 2, '初始排 2 条');
  clock.now = 1010;
  // 新插入 1150 whistle; 其余不变
  s.setEvents([ev(1100, 'normal-hitnormal', 80), ev(1150, 'normal-hitwhistle', 80), ev(1200, 'normal-hitclap', 80)]);
  s.resyncKeepScheduled(); s.tick();
  assert(scheduled.length === 3 && scheduled[2]!.id === 'normal-hitwhistle', `重建时新增的 1150 whistle 单独补排 (${scheduled.length})`);
  // 改音量: 1100 的音量 80 → 90, 1200 不变
  clock.now = 1020;
  s.setEvents([ev(1100, 'normal-hitnormal', 90), ev(1150, 'normal-hitwhistle', 80), ev(1200, 'normal-hitclap', 80)]);
  s.resyncKeepScheduled(); s.tick();
  assert(scheduled.length === 4 && scheduled[3]!.id === 'normal-hitnormal' && scheduled[3]!.vol === 90,
    `重建时音量变化的一条按新事件补排 (${scheduled.length}, vol=${scheduled[3]?.vol})`);
  // 时间移动: 1200 → 1210
  clock.now = 1030;
  s.setEvents([ev(1100, 'normal-hitnormal', 90), ev(1150, 'normal-hitwhistle', 80), ev(1210, 'normal-hitclap', 80)]);
  s.resyncKeepScheduled(); s.tick();
  assert(scheduled.length === 5 && scheduled[4]!.id === 'normal-hitclap' && Math.abs(scheduled[4]!.at - (clock.baseCtx + (1210 - 1030) / 1000)) < 1e-9,
    '重建时时间变化的一条按新时间补排');
}

section('E: lookahead 之外的事件不会提前排程');
{
  const clock = new FakeClock(); clock.now = 1000;
  const scheduled: { at: number; id: string; vol?: number }[] = [];
  const s = makeSched(clock, scheduled);
  s.setEvents([ev(1500, 'normal-hitwhistle')]);
  s.tick();
  assert(scheduled.length === 0, '1500ms 的事件在 now=1000 / horizon=1250 时不排程');
  clock.now = 1250; s.tick();
  assert(scheduled.length === 1, '推进到 horizon 覆盖后只排一次');
  s.resyncKeepScheduled(); s.tick();
  assert(scheduled.length === 1, '再重建不重复');
}

if (failures) { console.error(`v724 tests.ts: ${failures} 处失败`); process.exit(1); }
console.log('v724 tests.ts: 全部断言通过');
