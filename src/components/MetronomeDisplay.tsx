// v734: 参考 lazer osu.Game/Screens/Edit/Timing/MetronomeDisplay.cs 的节拍器显示.
//  - 每拍摆向 +27.5°/-27.5° (InOutQuad, 时长 = 当前红线 beatLength); 暂停时延迟 350ms 后在 1000ms 内回中 (OutQuint).
//  - 摆锤重物位置按 BPM 映射 (lazer: (bpm-30)/480 映射 0.1..0.83).
//  - 首拍重音由现有 hitsound 总线节拍器负责; 此组件与 Timing 菜单共用 store.metronome 开关.
import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { store, useEditor } from '@/osu/store';
import { effectivePointAt } from '@/osu/timingEdit';
import { useT } from '@/i18n';

const DEFAULT_BEAT_LENGTH = 500; // lazer TimingControlPoint.DEFAULT_BEAT_LENGTH
const SWING_ANGLE = 27.5; // lazer MetronomeDisplay
const EASE_IN_OUT_QUAD = 'cubic-bezier(0.455, 0.03, 0.515, 0.955)';
const EASE_OUT_QUINT = 'cubic-bezier(0.23, 1, 0.32, 1)';

interface SwingState { angle: number; duration: number; delay: number; easing: string }

export function MetronomeDisplay() {
  const t = useT();
  useEditor();
  const bm = store.beatmap;
  const playing = store.playing;
  const [, setFrame] = useState(0);
  // Timing 页签不挂载 EditorCanvas, 没有全局逐帧通知; 本地 rAF 驱动摆锤 (仅播放中)
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      setFrame(v => (v + 1) % 1000000);
      if (store.playing) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  const red = bm ? effectivePointAt(bm.timingPoints, store.currentTime, true) : null;
  const beatLength = red && Number.isFinite(red.beatLength) && red.beatLength > 0 ? red.beatLength : DEFAULT_BEAT_LENGTH;
  const meter = red ? Math.max(1, red.meter) : 4;
  const redTime = red?.time ?? 0;
  const bpm = 60000 / beatLength;
  const beatIndex = Math.floor((store.currentTime - redTime) / beatLength + 1e-9);
  const beatKey = `${redTime}|${beatIndex}|${beatLength}`;
  const wasPlayingRef = useRef(false);
  const lastBeatRef = useRef<string | null>(null);
  const [swing, setSwing] = useState<SwingState>({ angle: 0, duration: 0, delay: 0, easing: EASE_IN_OUT_QUAD });

  useEffect(() => {
    if (!playing) {
      if (wasPlayingRef.current) {
        // lazer: 延迟 350ms 后用 1000ms OutQuint 回中; 没有音频播放时不显示摆动
        setSwing({ angle: 0, duration: 1000, delay: 350, easing: EASE_OUT_QUINT });
      }
      wasPlayingRef.current = false;
      lastBeatRef.current = null;
      return;
    }
    if (lastBeatRef.current === beatKey) return;
    const first = !wasPlayingRef.current || lastBeatRef.current === null;
    wasPlayingRef.current = true;
    lastBeatRef.current = beatKey;
    const elapsed = ((store.currentTime - redTime) % beatLength + beatLength) % beatLength;
    const remaining = Math.max(40, beatLength - elapsed);
    setSwing({
      angle: beatIndex % 2 === 0 ? SWING_ANGLE : -SWING_ANGLE,
      duration: first ? remaining : beatLength,
      delay: 0,
      easing: EASE_IN_OUT_QUAD,
    });
  }, [beatKey, beatIndex, beatLength, redTime, playing]);

  const bpmRatio = Math.min(1, Math.max(0, (bpm - 30) / 480));
  const weightTop = 0.1 + (0.83 - 0.1) * bpmRatio; // 0..1 of stick height, from top
  const transition = swing.duration > 0
    ? `transform ${swing.duration}ms ${swing.easing}${swing.delay ? ` ${swing.delay}ms` : ''}`
    : 'none';

  return (
    <section data-testid="timing-metronome" data-metronome-beat={beatIndex} data-metronome-meter={meter}
      className="flex flex-col items-center rounded-lg border border-white/10 bg-black/25 px-3 pb-3 pt-2">
      <div className="flex w-full items-center justify-between text-[10px] font-bold uppercase tracking-[0.12em] text-white/40">
        <span>{t('timing.metronome_title', 'Metronome')}</span>
        <button type="button" data-testid="timing-metronome-toggle" data-metronome={store.metronome ? 'on' : 'off'}
          onClick={() => store.toggleMetronome()}
          title={t('timing.metronome_toggle_title', 'Toggle metronome clicks (same setting as the Timing menu)')}
          className={`inline-flex h-6 items-center gap-1 rounded px-2 text-[10px] font-semibold tracking-normal transition ${store.metronome ? 'bg-amber-300/15 text-amber-200' : 'bg-white/5 text-white/45 hover:bg-white/10 hover:text-white/70'}`}>
          {store.metronome ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          <span>{store.metronome ? t('timing.metronome_on', 'Click on') : t('timing.metronome_off', 'Click off')}</span>
        </button>
      </div>
      <div className="relative mt-1 h-[124px] w-[120px] overflow-hidden" data-testid="timing-metronome-stage">
        {/* 三角底座 (lazer Triangle main body) */}
        <div className="absolute bottom-0 left-1/2 h-[112px] w-[90px] -translate-x-1/2" style={{ background: '#252532', clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' }} />
        {/* 中心标尺 (lazer Centre marker) */}
        <div className="absolute bottom-[27px] left-1/2 h-[68px] w-[2px] -translate-x-1/2 bg-white/10" />
        {/* 摆锤: 底部中心为轴, 每拍在拍间隔内摆向另一侧 */}
        <div data-testid="timing-metronome-pendulum"
          className="absolute bottom-[14px] left-1/2 h-[92px] w-0 origin-bottom will-change-transform"
          style={{ transform: `rotate(${swing.angle}deg)`, transition }}>
          <div className="absolute bottom-0 left-1/2 h-full w-[3px] -translate-x-1/2 rounded bg-[#f472b6]" />
          <div className="absolute left-1/2 h-[10px] w-[12px] -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#f9a8d4]" style={{ top: `${weightTop * 100}%` }} />
        </div>
        {/* 底部轴心 */}
        <div className="absolute bottom-[7px] left-1/2 h-[4px] w-[4px] -translate-x-1/2 rounded-full bg-white/35" />
      </div>
      <div className="mt-1 flex items-baseline gap-1 font-mono text-[18px] font-bold text-white/90" data-testid="timing-metronome-bpm">
        {bpm.toFixed(2)}<span className="text-[9px] font-normal text-white/40">BPM</span>
      </div>
      <div className="text-center text-[9px] leading-snug text-white/35">
        {t('timing.metronome_hint', 'Beat clicks follow the red lines; the first beat of each bar is accented.')}
      </div>
    </section>
  );
}
