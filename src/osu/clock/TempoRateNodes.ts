// v650: signalsmith tempo 与 sinc rate 节点的创建、PCM 装载、加载代际和销毁。
// 播放调度、seek 和 AudioClock 仍由 store 负责；本模块只拥有节点及其增益/定时器状态。
import { createTempoNode, type TempoNode } from './tempoWorklet';
import { createRateNode, type RateNode } from './rateWorklet';

export class TempoRateNodes {
  tempoNode: TempoNode | null = null;
  tempoLoading: Promise<void> | null = null;
  tempoActive = false;
  tempoAnalyser: AnalyserNode | null = null;
  tempoGain: GainNode | null = null;
  tempoEndTimer: ReturnType<typeof setTimeout> | null = null;
  tempoGen = 0;

  rateNode: RateNode | null = null;
  rateLoading: Promise<void> | null = null;
  rateActive = false;
  rateGain: GainNode | null = null;
  rateEndTimer: ReturnType<typeof setTimeout> | null = null;
  rateGen = 0;

  private ensureMusicBus: () => GainNode;
  private isCurrent: (buf: AudioBuffer) => boolean;
  constructor(ensureMusicBus: () => GainNode, isCurrent: (buf: AudioBuffer) => boolean) {
    this.ensureMusicBus = ensureMusicBus;
    this.isCurrent = isCurrent;
  }

  /** signalsmith-stretch 变速不变调引擎: 创建节点并送入解码后的 PCM (幂等, 异步) */
  ensureTempoNode(actx: AudioContext, buf: AudioBuffer) {
    if (this.tempoNode || this.tempoLoading) return;
    const gen = ++this.tempoGen; // v447: 销毁令牌 (destroyTempoNode 后本次加载作废)
    this.tempoLoading = (async () => {
      try {
        const node = await createTempoNode(actx);
        if (!this.isCurrent(buf) || gen !== this.tempoGen) { node.disconnect(); return; }
        const chL = buf.getChannelData(0);
        const chR = buf.numberOfChannels > 1 ? buf.getChannelData(1) : chL;
        const lc = chL.slice();
        const rc = chR === chL ? lc : chR.slice();
        await node.addBuffers(rc === lc ? [lc] : [lc, rc], rc === lc ? [lc.buffer] : [lc.buffer, rc.buffer]);
        if (!this.isCurrent(buf) || gen !== this.tempoGen) { node.disconnect(); return; }
        const an = actx.createAnalyser();
        an.fftSize = 4096;
        node.connect(an);
        const g = actx.createGain(); // v216: 变速支路独立增益
        an.connect(g);
        g.connect(this.ensureMusicBus());
        this.tempoNode = node;
        this.tempoAnalyser = an;
        this.tempoGain = g;
      } catch (err) {
        console.warn('signalsmith-stretch tempo 节点不可用, 慢放退化为 <audio preservesPitch>', err);
      }
    })();
  }

  /** v382: 变速变调重采样引擎 (窗 sinc 插值): 创建节点并送入解码后的 PCM (幂等, 异步) */
  ensureRateNode(actx: AudioContext, buf: AudioBuffer) {
    if (this.rateNode || this.rateLoading) return;
    const gen = ++this.rateGen;
    this.rateLoading = (async () => {
      try {
        const node = await createRateNode(actx);
        if (!this.isCurrent(buf) || gen !== this.rateGen) { node.disconnect(); return; }
        const chL = buf.getChannelData(0);
        const chR = buf.numberOfChannels > 1 ? buf.getChannelData(1) : chL;
        const lc = chL.slice();
        const rc = chR === chL ? lc : chR.slice();
        node.addBuffers(rc === lc ? [lc] : [lc, rc], buf.sampleRate, rc === lc ? [lc.buffer] : [lc.buffer, rc.buffer]);
        if (!this.isCurrent(buf) || gen !== this.rateGen) { node.disconnect(); return; }
        const g = actx.createGain(); // v216/v226 seek dip, 同 tempo 支路
        node.connect(g);
        g.connect(this.ensureMusicBus());
        this.rateNode = node;
        this.rateGain = g;
      } catch (err) {
        console.warn('sinc 重采样节点不可用, 变速将退化为原生 playbackRate (低质量)', err);
      }
    })();
  }

  destroyTempoNode() {
    this.tempoGen++;
    if (this.tempoEndTimer) { clearTimeout(this.tempoEndTimer); this.tempoEndTimer = null; }
    if (this.tempoNode) { try { this.tempoNode.stop(); } catch { /* noop */ } try { this.tempoNode.disconnect(); } catch { /* noop */ } }
    this.tempoNode = null; this.tempoAnalyser = null; this.tempoGain = null; this.tempoLoading = null; this.tempoActive = false;
  }

  destroyRateNode() {
    this.rateGen++;
    if (this.rateEndTimer) { clearTimeout(this.rateEndTimer); this.rateEndTimer = null; }
    if (this.rateNode) { try { this.rateNode.stop(); } catch { /* noop */ } try { this.rateNode.disconnect(); } catch { /* noop */ } }
    this.rateNode = null; this.rateGain = null; this.rateLoading = null; this.rateActive = false;
  }
}
