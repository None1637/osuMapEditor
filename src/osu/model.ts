// v645: osu!standard 谱面数据模型 — 独立于解析、几何和编辑，供下层模块共同依赖。
export interface Vec2 { x: number; y: number }

export interface TimingPoint {
  time: number;
  beatLength: number; // 负值 = 非继承点(绿线), 为百分比
  meter: number;
  sampleSet: number;
  sampleIndex: number;
  volume: number;
  uninherited: boolean;
  effects: number; // bit0: kiai, bit3: omit first bar line
}

export type ObjectType = 'circle' | 'slider' | 'spinner';

export type SliderPoint = Vec2;

export interface HitObject {
  id: number;
  type: ObjectType;
  x: number;
  y: number;
  time: number; // ms
  // slider
  curveType?: string; // L | P | B | C
  curvePoints?: SliderPoint[];
  slides?: number;
  length?: number; // pixel length
  // spinner
  endTime?: number;
  // sound
  hitSound?: number;
  newCombo?: boolean;
  comboSkip?: number;
  // ---- 无损保留的原始字段 (直接回填序列化) ----
  hitSampleRaw?: string;    // circle/slider/spinner 末尾 "bank:addition:custom:volume:file" 段
  edgeSoundsRaw?: string;   // slider: 各端点 hitSound, 形如 "0|2|0"
  edgeSetsRaw?: string;     // slider: 各端点 sampleSet 组, 形如 "0:0|1:0|0:0"
}

export interface Beatmap {
  formatVersion: number;
  general: {
    audioFilename: string;
    audioLeadIn: number;
    previewTime: number;
    countdown: number;
    sampleSet: string;
    stackLeniency: number;
    mode: number;
    letterboxInBreaks: number;
    widescreenStoryboard: number;
    background: string; // [Events] 中的背景图文件名
  };
  editor: {
    distanceSpacing: number; // 锁定间距倍率
    beatDivisor: number;     // 节拍细分
    gridSize: number;        // 网格大小
    timelineZoom: number;    // 上方时间轴缩放
    bookmarks: number[];     // v155: 书签 (蓝线, [Editor] Bookmarks, 逗号分隔 ms)
  };
  metadata: {
    title: string; titleUnicode: string;
    artist: string; artistUnicode: string;
    creator: string; version: string;
    source: string; tags: string;
    beatmapID: string; beatmapSetID: string;
  };
  difficulty: {
    hp: number; cs: number; od: number; ar: number;
    sliderMultiplier: number; sliderTickRate: number;
  };
  timingPoints: TimingPoint[];
  hitObjects: HitObject[];
  colors: { combos: string[]; sliderBorder: string; sliderTrackOverride: string };
  // ---- 无损保留 ----
  /** 未建模 section ([Events] / [Colours] / 未知 section) 的原始行, 序列化原样输出 */
  rawSections?: Record<string, string[]>;
  /** 已建模 section 中未识别的行 (未知键/注释), 序列化时追加在已知字段之后 */
  extraLines?: Record<string, string[]>;
  /** section 在源文件中的出现顺序 */
  sectionOrder?: string[];
}
