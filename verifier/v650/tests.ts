// v650: TempoRateNodes 创建、PCM 装载、互斥销毁与在途加载代际。
import { TempoRateNodes } from '../../src/osu/clock/TempoRateNodes';

interface MockNode {
  connect(target: unknown): void;
  disconnect(): void;
  stop(): void;
  addBuffers(...args: unknown[]): Promise<number> | void;
}
const created: { kind: string; node: MockNode; args: unknown[] }[] = [];
const bus = { name: 'music-bus' };
const makeNode = (): MockNode => {
  const calls: unknown[][] = [];
  return {
    connect(target) { calls.push(['connect', target]); },
    disconnect() { calls.push(['disconnect']); },
    stop() { calls.push(['stop']); },
    addBuffers(...args) { calls.push(['addBuffers', ...args]); return Promise.resolve(0); },
  };
};
const globals = globalThis as typeof globalThis & {
  __v650TempoCreate: (actx: unknown) => Promise<MockNode>;
  __v650RateCreate: (actx: unknown) => Promise<MockNode>;
};
globals.__v650TempoCreate = async () => makeNode('tempo');
globals.__v650RateCreate = async () => makeNode('rate');

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const gain = () => ({ name: 'gain', connect(target: unknown) { created.push({ kind: 'gain-connect', node: this as unknown as MockNode, args: [target] }); } });
const analyser = () => ({ fftSize: 0, connect(target: unknown) { created.push({ kind: 'analyser-connect', node: this as unknown as MockNode, args: [target] }); } });
const actx = { createGain: gain, createAnalyser: analyser } as unknown as AudioContext;
const pcm = (channels = 1) => ({
  numberOfChannels: channels, sampleRate: 48000,
  getChannelData: (i: number) => new Float32Array([i + 1, i + 2]),
} as AudioBuffer);

{
  const n = new TempoRateNodes(() => bus as unknown as GainNode, () => true);
  n.ensureTempoNode(actx, pcm());
  const loading = n.tempoLoading;
  n.ensureTempoNode(actx, pcm());
  ok(n.tempoLoading === loading, 'tempo 在途加载幂等');
  await loading;
  ok(!!n.tempoNode && !!n.tempoAnalyser && !!n.tempoGain && n.tempoAnalyser.fftSize === 4096, 'tempo 节点/analyser/gain 完整登记');
  n.tempoActive = true;
  n.destroyTempoNode();
  ok(!n.tempoNode && !n.tempoAnalyser && !n.tempoGain && !n.tempoLoading && !n.tempoActive, 'tempo 销毁清空全部公开状态');
}

{
  const n = new TempoRateNodes(() => bus as unknown as GainNode, () => true);
  n.ensureRateNode(actx, pcm(2));
  await n.rateLoading;
  ok(!!n.rateNode && !!n.rateGain && n.rateGen === 1, 'rate 节点与独立增益登记');
  n.rateActive = true;
  n.destroyRateNode();
  ok(!n.rateNode && !n.rateGain && !n.rateLoading && !n.rateActive && n.rateGen === 2, 'rate 销毁清空并递增代际');
}

{
  let resolve!: (n: MockNode) => void;
  globals.__v650TempoCreate = () => new Promise(r => { resolve = r; });
  let current = true;
  const n = new TempoRateNodes(() => bus as unknown as GainNode, () => current);
  n.ensureTempoNode(actx, pcm());
  n.destroyTempoNode();
  resolve(makeNode());
  await n.tempoLoading;
  ok(!n.tempoNode, '销毁后在途 tempo 不复活');
  current = false;
  n.ensureTempoNode(actx, pcm());
  resolve(makeNode());
  await n.tempoLoading;
  ok(!n.tempoNode, '换歌后在途 tempo 不接管输出');
}

if (failures) throw new Error(`TESTS_V650_FAILED: ${failures}`);
console.log('TESTS_V650_ALL_PASSED');
