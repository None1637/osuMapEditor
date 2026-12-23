// v132: 显示设置 (顶栏「显示设置」面板) — 纯数据层, 无 React, 供 renderer/lifecycle/Timelines 直接读取
// 默认值保持旧行为: 谱面自带颜色 / 无轨迹线 / 缩圈开 / 滑条渐出开 / 点击特效开
import { diagnostics } from './diagnostics'; // v658
export interface DisplaySettings {
  /** 使用皮肤 skin.ini [Colours] 的物件/滑条颜色替代谱面自带颜色 (皮肤未定义时回退谱面颜色) */
  skinColors: boolean;
  /** 滑条身正中画一条细实线, 方便确认轨迹 */
  sliderPathLine: boolean;
  /** 物件出现时的缩圈动画 */
  approachCircle: boolean;
  /** 滑条结束后淡出 (关 = 结束立即消失) */
  sliderFadeOut: boolean;
  /** 单点命中后暂留放大淡出 (关 = 命中立即消失) */
  hitExplosion: boolean;
  /** v147: 单点命中后的放大动画 (开 = 240ms 放大 1.4x 淡出, lazer 同款;
      关 = 不放大, 命中后原大小残留 800ms 渐隐, osu!stable 编辑器同款; 需「点击特效」开启才有残留) */
  hitAnimation: boolean;
  /** v168: 背景图亮度 0-100 (渲染时的 globalAlpha 百分比; 默认 35 = 旧固定 alpha 0.35, 与之前表现一致) */
  bgBrightness: number;
  /** v231: 滑条控制点手柄样式 ('stable' = 红/白实心小方格, osu!stable 编辑器同款; 'lazer' = 圆点, 旧行为) */
  sliderPointStyle: 'stable' | 'lazer';
  /** v232: 物件选中效果; v469: 修正 — 'stable' = 皮肤 hitcircleselect.png (圆圈中心/滑条头尾各一张 + 滑条蓝色边框高亮);
      'lazer' = 橙黄圆环 (drawSelectionRing, 滑条头尾各一环) + 滑条青色高亮描边环 */
  selectionStyle: 'stable' | 'lazer';
  /** v253: 右下角帧数显示 (关 = 不挂载 FpsCounter) */
  showFps: boolean;
  /** v254: 选中物件的黄色包围框 + 缩放/旋转手柄 (关 = 只显示选中效果, 不画黄框) */
  selectionBounds: boolean;
  /** v353: 滑条渐变轨道 (开 = 中心亮/边缘暗的径向渐变轨道, lazer LegacySliderBody 同款;
      关 = 纯黑轨道, v19 起的 stable 观感实验样式) */
  sliderGradientTrack: boolean;
  /** v381: 上方时间轴 hitsound 粉药丸 (采样集+音量) 与绿线 SV 药丸显示 (关 = 都不画, 命中测试同步关闭) */
  timelineSvSample: boolean;
  /** v693: 滑条点互动反馈 — 悬停滑条控制点时显示的橙/红圆环; 关 = 不画环 (右上角悬停详细信息仍保留) */
  sliderPointHoverFeedback: boolean;
  // v284: timelineTransparent 开关移除 — 时间轴半透明成为唯一行为 (用户要求: 默认就是半透明, 不要开关)
}

/** 布尔开关键 (DisplayPanel 开关行用; bgBrightness 是数值, 走 setDisplayNumber) */
export type BoolDisplayKey = { [K in keyof DisplaySettings]: DisplaySettings[K] extends boolean ? K : never }[keyof DisplaySettings];
/** v231/v232: 字符串枚举键 (DisplayPanel 下拉行用, 走 setDisplayString) */
export type StrDisplayKey = { [K in keyof DisplaySettings]: DisplaySettings[K] extends string ? K : never }[keyof DisplaySettings];

const LS_KEY = 'osu-editor:display-settings';

function loadDisplaySettings(): DisplaySettings {
  const def: DisplaySettings = {
    skinColors: false,
    sliderPathLine: false,
    approachCircle: true,
    sliderFadeOut: true,
    hitExplosion: true,
    hitAnimation: true,
    bgBrightness: 35, // v168: 旧固定 alpha 0.35
    sliderPointStyle: 'stable', // v231: 默认 stable 红/白小方格
    selectionStyle: 'stable',   // v232: 默认 stable hitcircleselect 选框
    showFps: true,              // v253: 默认显示帧数 (v220 起的行为)
    selectionBounds: true,      // v254: 默认画黄框 (v49 起的行为)
    sliderGradientTrack: false, // v353: 默认纯黑轨道 (保持 v19 起观感, 渐变轨道为可选)
    timelineSvSample: true,     // v381: 默认显示 SV/音量药丸 (v53/v61 起的行为)
    sliderPointHoverFeedback: true, // v693: 默认显示悬停环 (保持旧行为, 可关)
    // v284: timelineTransparent 移除 (半透明为唯一行为)
  };
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return def;
    const p = JSON.parse(raw) as Partial<DisplaySettings>;
    return {
      skinColors: !!p.skinColors,
      sliderPathLine: !!p.sliderPathLine,
      approachCircle: p.approachCircle !== false,
      sliderFadeOut: p.sliderFadeOut !== false,
      hitExplosion: p.hitExplosion !== false,
      hitAnimation: p.hitAnimation !== false,
      bgBrightness: typeof p.bgBrightness === 'number' && isFinite(p.bgBrightness)
        ? Math.max(0, Math.min(100, Math.round(p.bgBrightness))) : def.bgBrightness, // v168: 钳制 0-100
      // v231/v232: 字符串枚举白名单校验, 非法值回退默认
      sliderPointStyle: p.sliderPointStyle === 'stable' || p.sliderPointStyle === 'lazer' ? p.sliderPointStyle : def.sliderPointStyle,
      selectionStyle: p.selectionStyle === 'stable' || p.selectionStyle === 'lazer' ? p.selectionStyle : def.selectionStyle,
      showFps: p.showFps !== false,
      selectionBounds: p.selectionBounds !== false,
      sliderGradientTrack: !!p.sliderGradientTrack, // v353
      timelineSvSample: p.timelineSvSample !== false, // v381: 默认显示
      sliderPointHoverFeedback: p.sliderPointHoverFeedback !== false, // v693: 旧配置缺键默认开
      // v284: timelineTransparent 移除 (localStorage 残留键忽略)
    };
  } catch { return def; }
}

/** 可变单例: 渲染循环每帧直接读, 翻转开关即时生效 (rAF 驱动无需额外触发) */
export const displaySettings: DisplaySettings = loadDisplaySettings();

/** 翻转开关并持久化 (UI 经 store.setDisplayFlag 调用以 emitSelection 触发重绘) */
export function setDisplayFlag(k: BoolDisplayKey, v: boolean) {
  displaySettings[k] = v;
  try { localStorage.setItem(LS_KEY, JSON.stringify(displaySettings)); } catch { /* 隐私模式等忽略 */ }
}

/** v168: 数值项 (bgBrightness 0-100) 调整并持久化 */
export function setDisplayNumber(k: 'bgBrightness', v: number) {
  displaySettings[k] = Math.max(0, Math.min(100, Math.round(v)));
  try { localStorage.setItem(LS_KEY, JSON.stringify(displaySettings)); } catch { /* 隐私模式等忽略 */ }
}

/** v231/v232: 字符串枚举项 (sliderPointStyle / selectionStyle) 设置并持久化 */
export function setDisplayString<K extends StrDisplayKey>(k: K, v: DisplaySettings[K]) {
  displaySettings[k] = v;
  try { localStorage.setItem(LS_KEY, JSON.stringify(displaySettings)); } catch { /* 隐私模式等忽略 */ }
}

// v467: 暴露给 CDP 验证器 (测试游玩强制开打击动画的断言用; 与 __osuStore/__osuSkin 同惯例)
if (typeof window !== 'undefined') { // node 单测环境 (v402 等 bundle 在 node 跑) 无 window
  diagnostics().__osuDisplaySettings = displaySettings;
}
