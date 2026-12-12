// v645: 纯滑条路径几何 — 从 sliderPath.ts 原样迁入，不依赖 parser 或编辑状态。
// 直线(L) / 三点圆弧(P) / 贝塞尔(B) / 卡特姆(C) / B 样条(B<n>, v387 起一等类型)。
import type { Vec2 } from './model';
import { bSplineToPiecewiseLinear } from './freehand/pathApproximator';

/** v387: 'B<n>' (B 样条) curveType 判定 + degree 提取 (无匹配返回 null) */
export function parseBSplineType(curveType: string | undefined): number | null {
  const m = /^B(\d+)$/.exec(curveType ?? '');
  return m ? (parseInt(m[1]) || 4) : null;
}

export class SliderPath {
  points: Vec2[] = []; // 等距采样点
  cumulative: number[] = []; // 每个采样点的累计长度
  totalLength = 0;

  constructor(curveType: string, controlPoints: Vec2[], expectedLength: number) {
    const raw = SliderPath.computeRawPath(curveType, controlPoints);
    this.buildEvenSpacing(raw, expectedLength);
  }

  static computeRawPath(curveType: string, pts: Vec2[]): Vec2[] {
    if (pts.length < 2) return pts.slice();
    // v387: 'B4'/'B<n>' (B 样条) — clamped 均匀 B 样条按红锚点分段直接求值 (lazer SliderPath.calculateSubPath 同款)
    const bSplineDeg = parseBSplineType(curveType);
    if (bSplineDeg !== null) return bsplineRawPath(pts, bSplineDeg);
    switch (curveType) {
      case 'L': return linearPath(pts);
      case 'P': return perfectArcPath(pts);
      case 'C': return catmullPath(pts);
      default: return bezierPath(pts); // B
    }
  }

  private buildEvenSpacing(raw: Vec2[], expectedLength: number) {
    // 先按弧长细分, 再重采样为等间距
    const fine: Vec2[] = [];
    const SEG = 1; // 每段细分为1px左右
    for (let i = 0; i < raw.length - 1; i++) {
      const a = raw[i], b = raw[i + 1];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(d / SEG));
      for (let j = 0; j < n; j++) {
        const t = j / n;
        fine.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    fine.push(raw[raw.length - 1]);
    // 重采样: acc 累积全部细分长度 (总长不丢), 点距上次保留点 >0.5px 才保留 (去抖)
    // v39 修复: 原实现按相邻细分点 d>0.5 才 acc += d — 密集采样路径 (如高密度 B->C 的 catmull, 细分 ~0.6px/步)
    // 大量步长 <=0.5 被整条跳过, 总长丢失 (276px 路径只剩 238px) 且曲线上留下长弦; 改为 since 累计判定
    this.points = []; this.cumulative = [0];
    if (fine.length === 0) return;
    this.points.push(fine[0]);
    let acc = 0, since = 0;
    for (let i = 1; i < fine.length; i++) {
      const d = Math.hypot(fine[i].x - fine[i - 1].x, fine[i].y - fine[i - 1].y);
      // v283: pixelLength 截断精确落点 (lazer SliderPath.calculateLength: 截短后把末顶点沿末段方向
      //   精确移到 expectedDistance 处) — 跨界时按 (expected-prev)/d 插值出精确切点加入再停;
      //   原实现 acc >= expected 直接 break, 0.5px 去抖还可能吞掉跨界点, 尾点落后 expected 且
      //   totalLength 与 cumulative 表互相矛盾 (positionAt(totalLength) 与 lazer 尾点不一致)
      if (acc + d >= expectedLength) {
        const t = d > 1e-9 ? (expectedLength - acc) / d : 0;
        this.points.push({ x: fine[i - 1].x + (fine[i].x - fine[i - 1].x) * t, y: fine[i - 1].y + (fine[i].y - fine[i - 1].y) * t });
        this.cumulative.push(expectedLength);
        acc = expectedLength;
        break;
      }
      acc += d; since += d;
      if (since > 0.5) { this.points.push(fine[i]); this.cumulative.push(acc); since = 0; }
    }
    // v148: expectedLength > 几何全长时沿末端切线线性延长 (lazer SliderPath.calculateLength:
    // calculatedPath[^1] = calculatedPath[^2] + dir * (expectedDistance - calculatedLength);
    // 例外: 路径末两点重合则不延长 (stable 同款 — lazer 注释: In osu-stable, if the last two
    // path points of a slider are equal, extension is not performed)。原实现只截短不延长,
    // 导致同一 .osu 滑条在 stable 中尾部超出末节点 (pixelLength > 几何长度), 本编辑器却恰好收在末节点。
    // 末点重合判定在 raw 上做: 重采样去重 (since>0.5) 会抹掉重合端点
    const rawEndDup = raw.length >= 2 && raw[raw.length - 1].x === raw[raw.length - 2].x && raw[raw.length - 1].y === raw[raw.length - 2].y;
    if (!rawEndDup && acc < expectedLength && this.points.length >= 2) {
      const p1 = this.points[this.points.length - 1], p0 = this.points[this.points.length - 2];
      const dx = p1.x - p0.x, dy = p1.y - p0.y;
      const dl = Math.hypot(dx, dy);
      if (dl > 1e-6) {
        this.points.push({ x: p1.x + dx / dl * (expectedLength - acc), y: p1.y + dy / dl * (expectedLength - acc) });
        this.cumulative.push(expectedLength);
        acc = expectedLength;
      }
    }
    this.totalLength = Math.min(acc, expectedLength);
  }

  positionAt(length: number): Vec2 {
    if (this.points.length === 0) return { x: 0, y: 0 };
    if (length <= 0) return this.points[0];
    if (length >= this.totalLength) return this.points[this.points.length - 1];
    // 二分查找
    let lo = 0, hi = this.cumulative.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.cumulative[mid] <= length) lo = mid; else hi = mid;
    }
    const l0 = this.cumulative[lo], l1 = this.cumulative[hi];
    const t = l1 > l0 ? (length - l0) / (l1 - l0) : 0;
    return {
      x: this.points[lo].x + (this.points[hi].x - this.points[lo].x) * t,
      y: this.points[lo].y + (this.points[hi].y - this.points[lo].y) * t,
    };
  }
}

function subdivide(a: Vec2, b: Vec2, n: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

function linearPath(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    out.push(...subdivide(pts[i], pts[i + 1], Math.max(1, Math.ceil(d / 4))));
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function perfectArcPath(pts: Vec2[]): Vec2[] {
  // v283: lazer SliderPath.calculateSubPath PERFECT_CURVE 对齐 (原实现把多段三点弧拼接 / 退化回退折线):
  //   点数 != 3 不由本函数承担 — 解析层 (parser.ts v283) 已把 P≠3 整条转 'B'、3 点共线转 'L'
  //   (lazer ConvertHitObjectParser.convertPoints); 此处兜底同样转贝塞尔
  //   (lazer: subControlPoints.Length != 3 → break → BSplineToPiecewiseLinear, 即贝塞尔)
  if (pts.length !== 3) return bezierPath(pts);
  const [a, b, c] = pts;
  const arc = circumArc(a, b, c);
  // v283: 退化 (近共线, lazer CircularArcProperties.IsValid = false) 回退贝塞尔过 a,b,c (原回退折线)
  if (!arc) return bezierPath(pts);
  const { cx, cy, r, thetaStart, thetaRange, dir } = arc;
  // v306: lazer PathControlPointVisualiser.EnsureValidPathTypes 移植 — 3 点圆弧的包围盒
  //   宽 >=640 或高 >=480 (4:3 屏幕尺寸) 时 lazer 编辑器直接把该段转成贝塞尔。F07: 头夹在两锚点之间
  //   的近共线三点 (thetaRange≈2π, r 可达数万 px) 弧长逼近整个巨圆 — 几何全长爆炸 -> 放置/重吸附长度
  //   爆表 -> 滑条身离屏位图数万 px 直接打崩 GPU (冻结白屏, 恢复后贴图失效物件失色)。运行时回退
  //   贝塞尔与 lazer 编辑后的形状一致 (二次贝塞尔, 不保圆弧形状 — lazer 同款取舍)
  const bb = circularArcBBox(arc, a, c);
  if (bb.w >= 640 || bb.h >= 480) return bezierPath(pts);
  // v283: 采样数按径向误差 <=0.1px (lazer CircularArcToPiecewiseLinear):
  //   amountPoints = ceil(θ / (2·acos(1−0.1/r))); 2r <= 0.1 的病态小弧取 2;
  //   subPoints >= 1000 回退贝塞尔 (lazer SliderPath.calculateSubPath: 需 ~12 万 px 弧长才触发;
  //   实际已被上方包围盒规则先行拦截, 保留作双保险)
  const subPoints = 2 * r <= 0.1 ? 2 : Math.max(2, Math.ceil(thetaRange / (2 * Math.acos(1 - 0.1 / r))));
  if (subPoints >= 1000) return bezierPath(pts);
  const out: Vec2[] = [];
  for (let i = 0; i < subPoints; i++) {
    const theta = thetaStart + dir * (i / (subPoints - 1)) * thetaRange;
    out.push({ x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta) });
  }
  return out;
}

// v283: lazer CircularArcProperties 移植 — 退化判定统一到 double AlmostEquals(0, cross) (容差 1e-7,
//   原 |d|<1e-6); 方向用 b 相对 AC 的侧向 (ortho 点积), 与 lazer 完全一致
function circumArc(a: Vec2, b: Vec2, c: Vec2): { cx: number; cy: number; r: number; thetaStart: number; thetaRange: number; dir: number } | null {
  const cross = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y);
  if (Math.abs(cross) <= 1e-7) return null;
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);
  const thetaStart = Math.atan2(a.y - cy, a.x - cx);
  let thetaEnd = Math.atan2(c.y - cy, c.x - cx);
  while (thetaEnd < thetaStart) thetaEnd += 2 * Math.PI;
  let dir = 1, thetaRange = thetaEnd - thetaStart;
  // 方向: b 在 A->C 哪一侧 (lazer: orthoAtoC = (ac.y, -ac.x), dot(ortho, b-a) < 0 → 反向)
  const acx = c.x - a.x, acy = c.y - a.y;
  if (acy * (b.x - a.x) - acx * (b.y - a.y) < 0) { dir = -1; thetaRange = 2 * Math.PI - thetaRange; }
  return { cx, cy, r, thetaStart, thetaRange, dir };
}

// v306: lazer PathApproximator.CircularArcBoundingBox 移植 — 弧包围盒 = 起/终点 + 扫掠范围内
//   四个基准角 (0/90/180/270°, 即圆的左右下上极值点) 的外接矩形
function circularArcBBox(arc: { cx: number; cy: number; r: number; thetaStart: number; thetaRange: number; dir: number }, a: Vec2, c: Vec2): { w: number; h: number } {
  let minX = Math.min(a.x, c.x), maxX = Math.max(a.x, c.x);
  let minY = Math.min(a.y, c.y), maxY = Math.max(a.y, c.y);
  // 扫掠区间: dir=+1 => [thetaStart, thetaStart+thetaRange]; dir=-1 => [thetaStart-thetaRange, thetaStart]
  const lo = arc.dir > 0 ? arc.thetaStart : arc.thetaStart - arc.thetaRange;
  const hi = arc.dir > 0 ? arc.thetaStart + arc.thetaRange : arc.thetaStart;
  for (let i = 0; i < 4; i++) {
    const q = i * Math.PI / 2;
    const k = Math.ceil((lo - q) / (2 * Math.PI) - 1e-9);
    if (q + 2 * Math.PI * k <= hi + 1e-9) {
      const x = arc.cx + arc.r * Math.cos(q), y = arc.cy + arc.r * Math.sin(q);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return { w: maxX - minX, h: maxY - minY };
}

function bezierPath(pts: Vec2[]): Vec2[] {
  // 红点(重复点)分段, 每段 flattenBezier (v99: 原实现每采样点 O(k²) de Casteljau 密集求值,
  // 1000 控制点单段 = 12000 采样 × ~500k 次内循环 ≈ 6e9, 卡数十秒)
  const out: Vec2[] = [];
  let segment: Vec2[] = [];
  const flush = () => {
    if (segment.length >= 2) flattenBezier(segment, out);
    segment = [];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    // v283: lazer convertPoints — 最后一个控制点不允许开启新的隐式段:
    //   末尾重复对保留在同一贝塞尔段内 (更高阶); 原实现 flush 前段并丢弃最后的单点段 (贝塞尔降一阶)
    if (i < pts.length - 1 && segment.length > 0 && p.x === segment[segment.length - 1].x && p.y === segment[segment.length - 1].y) {
      // 红点: 结束当前段
      flush();
    }
    segment.push(p);
  }
  flush();
  if (out.length === 0) return linearPath(pts);
  return out;
}

// v283: lazer PathApproximator.BSplineToPiecewiseLinear (degree = n-1, 即 BezierToPiecewiseLinear) 移植,
//   全阶数统一: 迭代栈 + de Casteljau 中点剖分 (无递归, 大输入不会栈溢出), 平坦度 = 二阶差容差
//   (lazer bezierIsFlatEnough, BEZIER_TOLERANCE = 0.25), 平坦段 lazer bezierApproximate 输出
//   (与控制点同数量级的近似点)。扁平 number 数组零内层分配 — 1000 控制点锯齿/正弦实测 ~3-10ms
//   (v99 性能语义保持: 原每采样点 O(k²) de Casteljau 卡数十秒)。
//   原双轨 (<=24 弦高剖分 / >24 十二倍等参采样 + 截断 Bernstein) 移除: 大段等参采样在参数速度
//   剧烈变化时曲率大区会留 >0.5px 的弦, 与 lazer 递归剖分结果不符。
const BEZIER_FLAT_TOL_SQ = 0.25 * 0.25 * 4; // lazer: |p[i-1] - 2·p[i] + p[i+1]|² > 0.25²·4 → 不平坦

// lazer bezierIsFlatEnough: 控制多边形二阶差 (曲率近似) 全部在容差内即足够平坦
function bezierFlatEnough(xs: number[], ys: number[], n: number): boolean {
  for (let i = 1; i < n - 1; i++) {
    const dx = xs[i - 1] - 2 * xs[i] + xs[i + 1];
    const dy = ys[i - 1] - 2 * ys[i] + ys[i + 1];
    if (dx * dx + dy * dy > BEZIER_FLAT_TOL_SQ) return false;
  }
  return true;
}

// lazer bezierSubdivide: de Casteljau 中点剖分为左右两段同阶控制点 (mxs/mys 为工作缓冲)
function bezierSubdivideBuf(xs: number[], ys: number[], lxs: number[], lys: number[],
  rxs: number[], rys: number[], mxs: number[], mys: number[], n: number): void {
  for (let i = 0; i < n; i++) { mxs[i] = xs[i]; mys[i] = ys[i]; }
  for (let i = 0; i < n; i++) {
    lxs[i] = mxs[0]; lys[i] = mys[0];
    rxs[n - i - 1] = mxs[n - i - 1]; rys[n - i - 1] = mys[n - i - 1];
    for (let j = 0; j < n - i - 1; j++) {
      mxs[j] = (mxs[j] + mxs[j + 1]) / 2;
      mys[j] = (mys[j] + mys[j + 1]) / 2;
    }
  }
}

// lazer bezierApproximate: 平坦段用 de Casteljau 扩展输出 n-1 个近似点 (含首点; 全曲线末点由 flattenBezier 最后统一补)
function bezierApproximateBuf(xs: number[], ys: number[], n: number, out: Vec2[]): void {
  const lxs = new Array<number>(2 * n - 1), lys = new Array<number>(2 * n - 1);
  const rxs = new Array<number>(n), rys = new Array<number>(n), mxs = new Array<number>(n), mys = new Array<number>(n);
  bezierSubdivideBuf(xs, ys, lxs, lys, rxs, rys, mxs, mys, n);
  for (let i = 0; i < n - 1; i++) { lxs[n + i] = rxs[i + 1]; lys[n + i] = rys[i + 1]; }
  out.push({ x: xs[0], y: ys[0] });
  for (let i = 1; i < n - 1; i++) {
    const k = 2 * i;
    out.push({ x: 0.25 * (lxs[k - 1] + 2 * lxs[k] + lxs[k + 1]), y: 0.25 * (lys[k - 1] + 2 * lys[k] + lys[k + 1]) });
  }
}

export function flattenBezier(pts: Vec2[], out: Vec2[]): void {
  if (pts.length < 2) { for (const p of pts) out.push({ x: p.x, y: p.y }); return; }
  // 迭代栈模拟递归 (lazer 同款 DFS, 先左后右); 相邻段共享剖分顶点, 天然无重复接缝点
  const stack: { xs: number[]; ys: number[] }[] = [{ xs: pts.map(p => p.x), ys: pts.map(p => p.y) }];
  while (stack.length > 0) {
    const seg = stack.pop()!;
    const n = seg.xs.length;
    if (bezierFlatEnough(seg.xs, seg.ys, n)) { bezierApproximateBuf(seg.xs, seg.ys, n, out); continue; }
    const lxs = new Array<number>(n), lys = new Array<number>(n), rxs = new Array<number>(n), rys = new Array<number>(n),
      mxs = new Array<number>(n), mys = new Array<number>(n);
    bezierSubdivideBuf(seg.xs, seg.ys, lxs, lys, rxs, rys, mxs, mys, n);
    stack.push({ xs: rxs, ys: rys }, { xs: lxs, ys: lys });
  }
  out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y }); // 全曲线精确末点
}

// v74: clamped 均匀 B 样条 -> 折线 (红点(重复点)分段); v387: 加 degree 参数, 供 'B<n>' curveType 渲染与手绘预览共用
export function bsplineRawPath(pts: Vec2[], degree = 4): Vec2[] {
  const out: Vec2[] = [];
  let segment: Vec2[] = [];
  const flush = () => {
    if (segment.length >= 2) {
      const pl = bSplineToPiecewiseLinear(segment, degree);
      for (let i = 0; i < pl.length; i++) {
        if (out.length > 0 && i === 0) continue; // 段间共享端点去重
        out.push(pl[i]);
      }
    }
    segment = [];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (segment.length > 0 && p.x === segment[segment.length - 1].x && p.y === segment[segment.length - 1].y) flush();
    segment.push(p);
  }
  flush();
  if (out.length === 0) return linearPath(pts);
  return out;
}

function catmullPath(pts: Vec2[]): Vec2[] {
  // lazer PathApproximator.CatmullToPiecewiseLinear / BezierConverter.ConvertCatmullToBezierAnchors(:259) 同款端点约定:
  //   首端 clamp (v1 = v2), 末端外推 (v4 = 2*v3 - v2) — 与 C→B 转换 (bezierPath.ts catmullToBezier) 是同一曲线,
  //   保证 catmull->bezier 转换后渲染形状精确不变 (v39 修复: 原实现末端也 clamp, 末段与 lazer 有 ~0.074*末段长 的偏差)
  // 红锚点 (重复点): lazer 传统格式解码时 catmull 不按重复点分段 (ConvertHitObjectParser.cs:403
  //   "Legacy CATMULL sliders don't support multiple segments"), 整条作为一个样条链 (重复点为双重结点), 此处行为一致
  const out: Vec2[] = [];
  const n0 = pts.length;
  const get = (i: number): Vec2 => {
    if (i < 0) return pts[0]; // 首端 clamp
    if (i >= n0) { // 末端外推: v4 = 2*v3 - v2
      const a = pts[n0 - 2], b = pts[n0 - 1];
      return { x: 2 * b.x - a.x, y: 2 * b.y - a.y };
    }
    return pts[i];
  };
  for (let i = 0; i < n0 - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const n = 50; // v283: lazer PathApproximator.catmull_detail = 50 (原 15, 采样密度不足)
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** 滑条路径几何全长 (px, 不做 expectedLength 截断; 与渲染路径同一 computeRawPath 算法) */
export function sliderGeometryLength(curveType: string, pts: Vec2[]): number {
  const raw = SliderPath.computeRawPath(curveType, pts);
  let len = 0;
  for (let i = 1; i < raw.length; i++) len += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
  return len;
}
