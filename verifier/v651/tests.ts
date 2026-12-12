// v651: 视图适配、平移缩放旋转与 client/canvas/osu 坐标往返。
import { viewTransform, playfieldTransform, clientToOsu, osuToClientPoint, osuToCanvasPoint, devicePxPerOsu, type PlayfieldViewState } from '../../src/osu/playfieldView';

(globalThis as unknown as { window: unknown }).window = { innerWidth: 2560, innerHeight: 1440, addEventListener() { } };
let failures = 0;
const ok = (condition: unknown, message: string) => {
  if (!condition) { failures++; console.error('  FAIL:', message); }
  else console.log('  ok:', message);
};
const near = (a: number, b: number, eps: number, message: string) => ok(Number.isFinite(a) && Math.abs(a - b) <= eps, `${message} (${a} vs ${b})`);
const state = (overrides: Partial<PlayfieldViewState> = {}): PlayfieldViewState => ({
  playfieldPanEnabled: false, playfieldPanX: 0, playfieldPanY: 0, playfieldScale: 1, playfieldRotation: 0, ...overrides,
});

const rect = { width: 2560, height: 1440, left: 100, top: 50 };
const base = viewTransform(rect);
near(base.scale, (1237 / 464) * 1.2, 1e-9, '2K 高度利用系数保持 1.2');
near(base.oy - 111, (1237 - 384 * base.scale) / 2, 1e-9, '垂直居中 slack 公式不变');
near(base.ox, (2560 - 512 * base.scale) / 2, 1e-9, '水平居中公式不变');

const small = viewTransform({ width: 640, height: 480 }, { top: 40, bottom: 30 });
near(small.oy - 40, (410 - 384 * small.scale) / 2, 1e-9, '自定义时间轴预留仍参与同一居中公式');

const custom = state({ playfieldPanEnabled: true, playfieldPanX: 10, playfieldPanY: -20, playfieldScale: 2, playfieldRotation: 33 });
const t = playfieldTransform(rect, custom);
near(t.scale, base.scale * 2, 1e-9, '缩放倍率叠乘');
near(t.ox, base.ox + base.scale * 10, 1e-9, 'x 偏移按基础 scale 换算');
near(t.oy, base.oy - base.scale * 20, 1e-9, 'y 偏移按基础 scale 换算');
ok(t.rot === 33, '旋转状态进入渲染变换');
ok(playfieldTransform(rect, state({ playfieldScale: 0 })).rot === 0, '非法倍率退回适配视图');

const p = { x: 123, y: 77 };
const client = osuToClientPoint(p, rect, custom);
const back = clientToOsu({ clientX: client.x, clientY: client.y }, rect, custom);
near(back.x, p.x, 1e-9, '旋转+平移+缩放后 client→osu 往返 x');
near(back.y, p.y, 1e-9, '旋转+平移+缩放后 client→osu 往返 y');
const c = { width: rect.width * 2, height: rect.height * 2 } as HTMLCanvasElement;
const cp = osuToCanvasPoint(p, c, rect, custom);
const expectedCx = (client.x - rect.left) * 2;
near(cp.x, expectedCx, 1e-9, 'canvas backing 与 client 使用同一仿射 x');
const expectedCy = (client.y - rect.top) * 2;
near(cp.y, expectedCy, 1e-9, 'canvas backing 与 client 使用同一仿射 y');
near(devicePxPerOsu(c, rect, custom), t.scale * 2, 1e-9, '设备 px/osu 系数 = backing ratio × playfield scale');

if (failures) throw new Error(`TESTS_V651_FAILED: ${failures}`);
console.log('TESTS_V651_ALL_PASSED');
