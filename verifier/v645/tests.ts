// v645: parser/sliderPath 解环行为基线 — 只使用既有公开入口，确保模块迁移对调用方透明。
import { parseHitObjectLine, parseOsu, serializeOsu } from '../../src/osu/parser';
import {
  SliderPath, bsplineRawPath, flattenBezier, getSliderPath, invalidateSliderPath,
  parseBSplineType, sliderGeometryLength,
} from '../../src/osu/sliderPath';

let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const near = (a: number, b: number, eps: number, message: string) => ok(Number.isFinite(a) && Math.abs(a - b) <= eps, `${message} (${a})`);
const samePoints = (a: readonly { x: number; y: number }[], b: readonly { x: number; y: number }[], message: string) => {
  ok(a.length === b.length && a.every((p, i) => p.x === b[i]?.x && p.y === b[i]?.y), message);
};

// 缺失/非法 pixelLength 的解析行为必须仍由同一几何实现兜底。
const missing = parseHitObjectLine('64,96,1000,2,0,L|164:96,1');
const zero = parseHitObjectLine('64,96,1000,2,0,L|164:96,1,0');
const explicit = parseHitObjectLine('64,96,1000,2,0,L|164:96,1,250');
near(missing?.length ?? NaN, 100, 1e-9, '缺失 length = 几何全长');
near(zero?.length ?? NaN, 100, 1e-9, '零 length = 几何全长');
near(explicit?.length ?? NaN, 250, 1e-9, '显式 length 保留');

const line = new SliderPath('L', [{ x: 0, y: 0 }, { x: 100, y: 0 }], 60);
near(line.totalLength, 60, 1e-9, 'SliderPath 截短长度不变');
samePoints([line.positionAt(60)], [{ x: 60, y: 0 }], 'SliderPath 截短尾点不变');
const extended = new SliderPath('L', [{ x: 0, y: 0 }, { x: 100, y: 0 }], 150);
near(extended.totalLength, 150, 1e-9, 'SliderPath 末端延长不变');
samePoints([extended.positionAt(150)], [{ x: 150, y: 0 }], '延长尾点不变');

const arcPts = [{ x: 100, y: 0 }, { x: 70.71067811865476, y: 70.71067811865476 }, { x: 0, y: 100 }];
const arcRaw = SliderPath.computeRawPath('P', arcPts);
ok(arcRaw.length === 18, `圆弧采样数保持 18 (${arcRaw.length})`);
near(arcRaw[0].x, 100, 1e-9, '圆弧起点 x 不变');
near(arcRaw[0].y, 0, 1e-9, '圆弧起点 y 不变');
near(arcRaw[arcRaw.length - 1].x, 0, 1e-9, '圆弧终点 x 不变');
near(arcRaw[arcRaw.length - 1].y, 100, 1e-9, '圆弧终点 y 不变');

const b4Pts = [{ x: 0, y: 0 }, { x: 50, y: 80 }, { x: 100, y: 0 }, { x: 150, y: 80 }, { x: 200, y: 0 }, { x: 250, y: 80 }];
ok(parseBSplineType('B4') === 4 && parseBSplineType('B7') === 7 && parseBSplineType('B') === null, 'B<n> 类型解析不变');
samePoints(SliderPath.computeRawPath('B4', b4Pts), bsplineRawPath(b4Pts, 4), 'B4 与 B 样条求值入口保持一致');
ok(sliderGeometryLength('B4', b4Pts) > 0, 'B4 几何长度仍可计算');

const bezier: { x: number; y: number }[] = [];
flattenBezier([{ x: 0, y: 0 }, { x: 50, y: 100 }, { x: 100, y: 0 }], bezier);
samePoints([bezier[0], bezier[bezier.length - 1]], [{ x: 0, y: 0 }, { x: 100, y: 0 }], '贝塞尔展平端点不变');

const cachedObject = { id: 918273, type: 'slider' as const, x: 0, y: 0, time: 0, curveType: 'L', curvePoints: [{ x: 100, y: 0 }] };
invalidateSliderPath(cachedObject.id);
const cached = getSliderPath({} as never, cachedObject);
near(cached.totalLength, 100, 1e-9, '无 length 物件经缓存入口仍用几何全长');
ok(cached === getSliderPath({} as never, cachedObject), 'getSliderPath 缓存语义不变');
invalidateSliderPath(cachedObject.id);

const text = `osu file format v14\n\n[General]\nAudioFilename: audio.mp3\n\n[Metadata]\nTitle: Roundtrip\nArtist: Artist\nCreator: Mapper\nVersion: Insane\n\n[Difficulty]\nHPDrainRate:5\nCircleSize:4\nOverallDifficulty:8\nApproachRate:9\nSliderMultiplier:1.4\nSliderTickRate:1\n\n[HitObjects]\n64,96,1000,2,0,L|164:96,1\n`;
const parsed = parseOsu(text);
const roundtrip = parseOsu(serializeOsu(parsed));
ok(roundtrip.metadata.title === 'Roundtrip' && roundtrip.hitObjects.length === 1, '解析/序列化往返结构不变');
near(roundtrip.hitObjects[0].length ?? NaN, 100, 1e-9, '往返后几何长度不变');

if (failures) throw new Error(`TESTS_V645_FAILED: ${failures}`);
console.log('TESTS_V645_ALL_PASSED');
