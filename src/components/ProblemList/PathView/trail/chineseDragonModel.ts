import * as THREE from 'three';
import { dragonPalette, dragonScalePigment, dragonScaleVertexColor, dragonSkinPigment } from './dragonPalette';
import { ellipsoidDistance, fieldNormal, sculptSurface, smoothSubtract, smoothUnion, SculptField } from './dragonSculpt';

/** Fully volumetric, bilaterally sculpted creature. All detail is authored geometry. */
export interface ChineseDragonModel {
  root: THREE.Group;
  update: (seconds: number, gaze?: { x: number; y: number }) => void;
  dispose: () => void;
}
type Point = [number, number, number];
const v = (p: Point) => new THREE.Vector3(...p);

export function taperedTube(points: Point[], radius: number, segments = 40, sides = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map(v));
  const geometry = new THREE.TubeGeometry(curve, segments, radius, sides, false);
  const position = geometry.getAttribute('position');
  for (let i = 0; i <= segments; i++) {
    const center = curve.getPointAt(i / segments);
    const taper = Math.max(0.008, Math.pow(1 - i / segments, 0.72));
    for (let j = 0; j <= sides; j++) {
      const index = i * (sides + 1) + j;
      const p = new THREE.Vector3().fromBufferAttribute(position, index);
      p.sub(center).multiplyScalar(taper).add(center);
      position.setXYZ(index, p.x, p.y, p.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

export interface ShapedTubeOptions {
  /** 半径沿长度衰减的指数：越大越"锥"（1-t)^taper。 */
  taper?: number;
  /** 梢端最小半径（相对 baseRadius 的比例）。 */
  minRadius?: number;
  /** 生长环的数量：角、爪根部那种一圈圈鼓起的骨痕。 */
  rings?: number;
  /** 生长环的鼓起幅度（相对半径的比例）。 */
  ringDepth?: number;
  /** 纵向棱数：真实角是有沟槽的，不是光滑圆锥。 */
  flutes?: number;
  /** 沟槽深度（相对半径的比例）。 */
  fluteDepth?: number;
  /** 沟槽沿长度扭转的弧度，让棱线螺旋上行而不是笔直一条。 */
  twist?: number;
}

/**
 * 车制感的角/爪：在 TubeGeometry 上按 (t, 角度) 调制半径，
 * 做出"根部一圈圈生长环 + 纵向棱沟 + 螺旋扭转 + 收尖"的角质结构。
 * 比单一的 taperedTube 更像一段被雕刻过的骨角，而不是白色塑料管。
 */
export function shapedTube(points: Point[], radius: number, segments = 48, sides = 12, options: ShapedTubeOptions = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(v));
  // 先用单位半径建管，再在顶点上乘以真实半径曲线，保持法线可重算。
  const geometry = new THREE.TubeGeometry(curve, segments, 1, sides, false);
  const { taper = 0.75, minRadius = 0.02, rings = 0, ringDepth = 0.1, flutes = 0, fluteDepth = 0.02, twist = 0.6 } = options;
  const position = geometry.getAttribute('position');
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const center = curve.getPointAt(t);
    const ring = rings ? ringDepth * Math.pow(Math.max(0, Math.sin(t * rings * Math.PI * 2)), 3) * (1 - t * 0.65) : 0;
    const width = Math.max(minRadius, Math.pow(1 - t, taper)) * (1 + ring);
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * Math.PI * 2;
      const groove = flutes ? 1 - fluteDepth * flutes * 0.5 * (1 + Math.cos(flutes * (a + twist * t))) : 1;
      const index = i * (sides + 1) + j;
      const p = new THREE.Vector3().fromBufferAttribute(position, index);
      p.sub(center).multiplyScalar(width * groove * radius).add(center);
      position.setXYZ(index, p.x, p.y, p.z);
    }
  }
  geometry.computeVertexNormals();
  return { geometry, curve };
}

/**
 * Head profile: **one continuous lofted surface**, not a pile of ellipsoids.
 *
 * 以前用十几颗椭球 smoothUnion 拼头，结果必然是一颗圆钝的肉球：没有平面、
 * 没有眉弓、吻部没有棱线，五官只能靠顶点色"画"上去——远看就是一坨。
 * 现在改为放样：沿 z 轴每个截面是一个超椭圆（p 控制方圆程度），
 * 由四条单调三次曲线给出该截面的顶、底、半宽和方圆指数。
 * 于是头顶、额头、吻部是**同一张连续曲面**，侧面轮廓是一条平滑的骨相线。
 */
type Key = [number, number];

/** Monotone cubic (Fritsch–Carlson): smooth interpolation that never overshoots. */
function monotoneProfile(keys: Key[]) {
  const n = keys.length;
  const xs = keys.map(k => k[0]), ys = keys.map(k => k[1]);
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m: number[] = new Array(n);
  m[0] = slope[0];
  m[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / slope[i], b = m[i + 1] / slope[i];
    const h = Math.hypot(a, b);
    if (h > 3) { m[i] = 3 * slope[i] * a / h; m[i + 1] = 3 * slope[i] * b / h; }
  }
  return (z: number) => {
    if (z <= xs[0]) return ys[0];
    if (z >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && z > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (z - xs[i]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i]
      + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** 颅骨的侧视轮廓：后脑高、眉弓处回落、吻部向前收低。 */
/**
 * 龙头比例（这一版的核心改动）：**短、宽、方**。
 *
 * 之前头长 3.2、宽 1.5，长宽比 2.1，放样出来是"鲸鱼/河马"；
 * 真龙头长宽比约 1.35，颅骨宽而短，吻部只是前额的一小段，
 * 眼睛占头长的 1/6 左右、几乎占到半个脸宽。
 */
const HEAD_TOP = monotoneProfile([
  [-0.80, 1.00], [-0.54, 1.36], [-0.24, 1.48], [0.04, 1.46],
  [0.26, 1.34], [0.44, 1.14], [0.58, 0.96], [0.72, 0.86],
  [0.86, 0.80], [0.98, 0.72], [1.08, 0.58], [1.14, 0.36],
]);
/** 颅骨底缘。z ≥ 0.56 这一段就是**上唇线**：嘴从眼角下方一直开到吻端。 */
const HEAD_BOTTOM = monotoneProfile([
  [-0.80, 0.44], [-0.54, 0.16], [-0.24, -0.04], [0.04, -0.26],
  [0.26, -0.36], [0.44, -0.42], [0.58, -0.44], [0.72, -0.44],
  [0.86, -0.42], [0.98, -0.38], [1.08, -0.30], [1.14, -0.18],
]);
/** 半宽：最宽处在颧骨（z≈0.02），吻部向前收窄但仍宽。 */
const HEAD_HALF_WIDTH = monotoneProfile([
  [-0.80, 0.40], [-0.54, 0.62], [-0.24, 0.72], [0.04, 0.74],
  [0.26, 0.71], [0.44, 0.66], [0.58, 0.60], [0.72, 0.55],
  [0.86, 0.50], [0.98, 0.45], [1.08, 0.40], [1.14, 0.31],
]);
/** 截面方圆指数：颅顶方（有额头平面），吻部也方（有鼻梁平面）。 */
const HEAD_SHAPE_EXPONENT = monotoneProfile([
  [-0.80, 2.3], [-0.54, 2.8], [-0.24, 3.1], [0.04, 3.1],
  [0.26, 3.0], [0.44, 2.9], [0.58, 2.9], [0.72, 3.0],
  [0.86, 3.0], [0.98, 3.1], [1.08, 3.2], [1.14, 3.4],
]);

const HEAD_Z_MIN = -0.80, HEAD_Z_MAX = 1.14;

/** 眼部在骨面上的位置（左眼为 x>0 一侧）。眼睛几乎占半个脸宽。 */
export const EYE_SITE = { x: 0.50, y: 0.62, z: 0.60 };

/**
 * Fused cranium with a brow shelf, a wedge muzzle, excavated eye sockets
 * and nostrils. The mouth is a real opening: the loft's bottom edge from
 * z=1.0 forward *is* the upper lip, and the lower jaw is a separate volume.
 */
export const dragonSkullField: SculptField = (x, y, z) => {
  const e = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) =>
    ellipsoidDistance(x, y, z, cx, cy, cz, rx, ry, rz);
  if (z < HEAD_Z_MIN - 0.35 || z > HEAD_Z_MAX + 0.35) return 1;
  const zc = Math.min(Math.max(z, HEAD_Z_MIN), HEAD_Z_MAX);
  const top = HEAD_TOP(zc), bottom = HEAD_BOTTOM(zc);
  const halfW = HEAD_HALF_WIDTH(zc), p = HEAD_SHAPE_EXPONENT(zc);
  const cy = (top + bottom) * 0.5, halfH = (top - bottom) * 0.5;
  const u = Math.abs(x) / halfW, v = Math.abs(y - cy) / halfH;
  const g = Math.pow(Math.pow(u, p) + Math.pow(v, p), 1 / p);
  let d = (g - 1) * Math.min(halfW, halfH);
  // 前后两端封口：超出 z 范围时按超出量扩张，轮廓自然收拢
  const over = Math.max(HEAD_Z_MIN - z, z - HEAD_Z_MAX, 0);
  if (over > 0) d = Math.max(d, over);
  // 眉弓：压在双眼上方的一道**硬骨檐**，向外挑出、向前探出眼窝。
  // 这是"龙相"最关键的一笔：眼睛因此陷在阴影里，而不是贴在脸上。
  for (const side of [-1, 1]) {
    // 眉弓：横跨双眼上方、向外前挑出的硬骨檐
    d = smoothUnion(d, e(side * 0.50, 0.96, 0.44, 0.32, 0.085, 0.22), 0.13);
    // 眉骨外角：眼角外侧挑起的骨块 -> 吊眼
    d = smoothUnion(d, e(side * 0.78, 0.92, 0.22, 0.17, 0.11, 0.20), 0.09);
    // 鼻梁两侧骨棱
    d = smoothUnion(d, e(side * 0.20, 0.28, 0.76, 0.09, 0.10, 0.26), 0.10);
    // 颧骨：面颊前缘的骨突
    d = smoothUnion(d, e(side * 0.62, 0.06, 0.26, 0.15, 0.22, 0.24), 0.12);
    // 颊侧收腮：颧骨后下方一块凹面（软凹，硬切会在骨面上留下相切退化）
    d = smoothSubtract(d, e(side * 0.94, -0.14, 0.04, 0.20, 0.22, 0.26), 0.08);
  }
  // 鼻梁：从眉间走向鼻端的一大条骨脊（宽而平，不是细棱）
  d = smoothUnion(d, e(0, 0.28, 0.78, 0.14, 0.085, 0.30), 0.12);
  // 上唇板：吻端一道横贯的宽扁骨边 = 上唇线的落脚处
  d = smoothUnion(d, e(0, -0.46, 0.92, 0.30, 0.075, 0.24), 0.07);
  // 眉间：两眼之间一块微凸的骨台
  d = smoothUnion(d, e(0, 0.54, 0.58, 0.10, 0.10, 0.18), 0.10);
  for (const side of [-1, 1]) {
    // 眼窝：椭圆碗。锯齿来自雕刻分辨率不足，不是布尔运算本身——
    // 颅骨雕刻分辨率已提到 128，眶缘在页面尺度上不再出现碎块。
    d = smoothSubtract(d, e(side * EYE_SITE.x, EYE_SITE.y, EYE_SITE.z - 0.22, 0.42, 0.36, 0.40), 0.06);
    // 鼻孔：斜向的窄缝
    d = smoothSubtract(d, e(side * 0.24, 0.00, 1.02, 0.060, 0.044, 0.11), 0.03);
  }
  // 张嘴：从唇线后方挖出口腔。正面看到"上唇—黑洞—下唇"三层。
  if (z > 0.52 && z < 1.10) {
    d = smoothSubtract(d, e(0, -0.52, 0.84, 0.31, 0.25, 0.32), 0.05);
  }
  return d;
};

/** 下颌：一块独立的放样骨，贴着上唇线下方，微微张开。 */
const JAW_Z0 = 0.54, JAW_Z1 = 1.08;
const JAW_TOP = monotoneProfile([
  [JAW_Z0, -0.50], [JAW_Z0 + 0.13, -0.545], [JAW_Z0 + 0.32, -0.565],
  [JAW_Z0 + 0.43, -0.545], [JAW_Z1, -0.48],
]);
const JAW_BOTTOM = monotoneProfile([
  [JAW_Z0, -0.74], [JAW_Z0 + 0.13, -0.82], [JAW_Z0 + 0.32, -0.85],
  [JAW_Z0 + 0.43, -0.82], [JAW_Z1, -0.68],
]);
const JAW_HALF_WIDTH = monotoneProfile([
  [JAW_Z0, 0.34], [JAW_Z0 + 0.13, 0.36], [JAW_Z0 + 0.32, 0.34],
  [JAW_Z0 + 0.43, 0.31], [JAW_Z1, 0.25],
]);
const jawField: SculptField = (x, y, z) => {
  if (z < JAW_Z0 - 0.12 || z > JAW_Z1 + 0.12) return 1;
  const zc = Math.min(Math.max(z, JAW_Z0), JAW_Z1);
  const top = JAW_TOP(zc), bottom = JAW_BOTTOM(zc);
  const halfW = JAW_HALF_WIDTH(zc);
  const cy = (top + bottom) * 0.5, halfH = (top - bottom) * 0.5;
  const u = Math.abs(x) / halfW, v = Math.abs(y - cy) / halfH;
  const g = Math.pow(Math.pow(u, 2.4) + Math.pow(v, 2.4), 1 / 2.4);
  const d = (g - 1) * Math.min(halfW, halfH);
  const over = Math.max(JAW_Z0 - z, z - JAW_Z1, 0);
  return over > 0 ? Math.max(d, over) : d;
};

/**
 * 口线与骨面底缘。上唇线 z>=1.0 就是放样曲面的底缘，直接由 HEAD_BOTTOM 给出，
 * 不再从挖空后的场里扫描——挖出张嘴的腔体后，扫描得到的"最低点"会落进嘴里。
 */
export function mouthProfileAt(z: number) {
  const zc = Math.min(Math.max(z, 0.54), HEAD_Z_MAX - 0.05);
  return { z, bottom: HEAD_BOTTOM(zc) + 0.012, halfWidth: HEAD_HALF_WIDTH(zc) * 0.90 };
}

/** 骨面底缘 y（x ≥ 0，按 |x| 取样；超出范围夹紧）。 */
export function skullRimAt(x: number, z: number) {
  const zc = Math.min(Math.max(z, 0.50), HEAD_Z_MAX);
  const halfW = HEAD_HALF_WIDTH(zc) * 0.90;
  const t = Math.min(1, Math.abs(x) / halfW);
  // 底面是一条弧：边缘向上收，中线最低
  return HEAD_BOTTOM(zc) + 0.012 + 0.055 * t * t;
}

/** 眼球三轴：虹膜、瞳孔、角膜、眼睑全部共用这一套，保证它们长在同一颗球上。
 *  尺寸要填满颅骨的眼窝凹口（0.27×0.215×0.25），不能是小玻璃珠。 */
export const EYE_AXES: [number, number, number] = [0.36, 0.27, 0.24];

/** 眼球局部球坐标 → 椭球面点（az = 方位角，0 看向 +Z；el = 仰角，正向上）。 */
export function eyeSurfacePoint(az: number, el: number, axes: [number, number, number] = EYE_AXES) {
  const [ax, ay, az0] = axes;
  return new THREE.Vector3(
    Math.sin(az) * Math.cos(el) * ax,
    Math.sin(el) * ay,
    Math.cos(az) * Math.cos(el) * az0,
  );
}

/**
 * 巩膜（眼球的可见部分）：一颗**贴合眼裂的椭圆穹顶**，不是整颗球。
 *
 * 为什么不能用整颗闭合椭球：眼眶宽度必须比眼球大一圈（否则睑皮没地方落，
 * 眼球还会被眶缘切开），于是整颗球就会从眶口里"鼓"出来——侧面看是一颗
 * 挂在脸上的个把球，这在任何角度都救不回来（它的背面没有眼睑覆盖）。
 *
 * 所以巩膜做成一块从正前方张开到某一角度的穹顶，横向、纵向分别按眼眶的
 * 比例收放：正面盖满眼裂，四周收在睑皮底下，侧面根本看不到它的边界。
 */
export function eyeDomeGeometry(options: {
  /** 正前方张开的角半径（弧度）：穹顶覆盖到这一圈为止。 */
  radius: number;
  ellipse?: [number, number];
  segments?: number;
  rings?: number;
  axes?: [number, number, number];
  pigmentation?: (u: number, v: number, r: number, angle: number) => THREE.Color;
}) {
  const { radius, ellipse = [1, 1], segments = 72, rings = 30, axes = EYE_AXES, pigmentation } = options;
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const emit = (u: number, v: number) => {
    const p = eyeSurfacePoint(u, v, axes);
    const n = eyeSurfaceNormal(p, axes);
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    if (pigmentation) {
      const r = Math.min(1, Math.hypot(u, v) / radius);
      const c = pigmentation(u, v, r, Math.atan2(v, u));
      colors.push(c.r, c.g, c.b);
    }
  };
  emit(0, 0);
  for (let ring = 1; ring <= rings; ring++) {
    const rr = radius * ring / rings;
    for (let i = 0; i < segments; i++) {
      const a = i / segments * Math.PI * 2;
      emit(Math.cos(a) * rr * ellipse[0], Math.sin(a) * rr * ellipse[1]);
    }
  }
  for (let i = 0; i < segments; i++) indices.push(0, 1 + i, 1 + (i + 1) % segments);
  for (let ring = 1; ring < rings; ring++) for (let i = 0; i < segments; i++) {
    const a = 1 + (ring - 1) * segments + i;
    const an = 1 + (ring - 1) * segments + (i + 1) % segments;
    const b = a + segments, bn = an + segments;
    indices.push(a, b, an, an, b, bn);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (pigmentation) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** 椭球表面的外法线（SDF 梯度方向）。 */
export function eyeSurfaceNormal(p: THREE.Vector3, axes: [number, number, number] = EYE_AXES) {
  const [ax, ay, az] = axes;
  return new THREE.Vector3(p.x / (ax * ax), p.y / (ay * ay), p.z / (az * az)).normalize();
}

/**
 * 贴在眼球表面的一片曲面（虹膜、瞳孔、反光点都应该是"球面上的一块"，
 * 不是浮在脸上的圆片）。按标准球坐标参数化后缩放到眼球椭球，
 * 从任何角度看都贴合曲率，边缘不会翘出轮廓。
 *
 * 几何按"中心点 + 一圈圈同心环"建，且可逐顶点上色。虹膜的全部纹理
 * （放射纤维、领环、角膜缘暗环）都写在顶点色里，不是浮在球面上的线框。
 */
export interface EyeSurfaceOptions {
  /** 角半径（弧度）：0.35 ≈ 20°，0.72 ≈ 41°。 */
  radius: number;
  /** 中心：u = 方位角（0 看向 +Z，正 = 向 +X），v = 仰角（正 = 向上）。 */
  centerU?: number;
  centerV?: number;
  /** 水平/垂直方向的半径比：竖瞳用 [0.16, 1]。 */
  ellipse?: [number, number];
  /** 椭圆绕中心旋转（弧度）：窗形高光是有角度的斜块，不是圆点。 */
  rotate?: number;
  /**
   * 超椭圆指数：2 = 正椭圆；< 2 时两侧向外凹、上下端收成**尖点**。
   * 竖瞳的两端不是圆头，而是收进一条细缝的尖端，靠这个指数实现。
   */
  exponent?: number;
  /** 沿法线向外的偏移（角膜浮在虹膜之上）。 */
  lift?: number;
  segments?: number;
  rings?: number;
  /** 眼球三个半轴。 */
  axes?: [number, number, number];
  /** 逐顶点颜色：u/v 是相对中心的角偏移（单位与 radius 相同），r ∈ [0,1]，angle ∈ [0,2π)。 */
  pigmentation?: (u: number, v: number, r: number, angle: number) => THREE.Color;
}
export function eyeSurfaceGeometry(options: EyeSurfaceOptions) {
  const {
    radius, centerU = 0, centerV = 0, ellipse = [1, 1], rotate = 0, exponent = 2, lift = 0,
    segments = 72, rings = 18, axes = EYE_AXES, pigmentation,
  } = options;
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const cosR = Math.cos(rotate), sinR = Math.sin(rotate);
  const emit = (u: number, v: number) => {
    // 椭圆可绕中心旋转：高光块、瞳孔都可以是有角度的，而不是轴对齐的圆/椭圆。
    const ru = u * cosR - v * sinR, rv = u * sinR + v * cosR;
    const azRel = centerU + ru, elRel = centerV + rv;
    const p = eyeSurfacePoint(azRel, elRel, axes);
    const n = eyeSurfaceNormal(p, axes);
    p.addScaledVector(n, lift);
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    uvs.push((u / radius + 1) / 2, (v / radius + 1) / 2);
    if (pigmentation) {
      // 着色用的半径按"超椭圆自身"重新归一：r=1 恰好落在轮廓上，
      // 否则瞳缘的晕会落在形状外面，看起来像一圈描边。
      const rr = exponent === 2
        ? Math.min(1, Math.hypot(u, v) / radius)
        : Math.min(1, Math.pow((Math.pow(Math.abs(u / ellipse[0] / radius), exponent)
          + Math.pow(Math.abs(v / ellipse[1] / radius), exponent)), 1 / exponent));
      const c = pigmentation(u, v, rr, Math.atan2(v / ellipse[1], u / ellipse[0]));
      colors.push(c.r, c.g, c.b);
    }
  };
  emit(0, 0);
  for (let ring = 1; ring <= rings; ring++) {
    const rr = radius * ring / rings;
    for (let i = 0; i < segments; i++) {
      const a = i / segments * Math.PI * 2;
      // 超椭圆的参数化：cos/sin 走指数后得到"上下收尖"的轮廓。
      const ca = Math.cos(a), sa = Math.sin(a);
      const shape = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), exponent === 2 ? 1 : 2 / exponent);
      emit(shape(ca) * rr * ellipse[0], shape(sa) * rr * ellipse[1]);
    }
  }
  // 中心扇形
  for (let i = 0; i < segments; i++) indices.push(0, 1 + i, 1 + (i + 1) % segments);
  // 同心环带
  for (let ring = 1; ring < rings; ring++) for (let i = 0; i < segments; i++) {
    const a = 1 + (ring - 1) * segments + i;
    const an = 1 + (ring - 1) * segments + (i + 1) % segments;
    const b = a + segments, bn = an + segments;
    indices.push(a, b, an, an, b, bn);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (pigmentation) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * 虹膜着色：真实的虹膜不是一块橙黄玻璃。
 *
 * 之前两版都栽在同一个坑：**把"纹理对比"做成了一条条等宽的亮针**。
 * 30 束裤丝 + 一圈纯白领环，在近景里读成太阳纹/罗盘/一枚琥珀纽扣——
 * 眼睛的"活"不在纹理密度，而在**明暗的层次与不对称**：
 *   1) 靠近瞳孔的虹膜最深（瞳孔不是一个贴上去的黑椭圆，而是"沉"下去的黑洞）；
 *   2) 中圈一条宽而软的亮带（collarette）——但它的半径随角度起伏、亮度随
 *      方位衰减，绝不能是一圈完美等高亮的银环；
 *   3) 外圈压向暗褐，最外 10% 压成角膜缘近黑，把眼球从脸皮上"切"出来；
 *   4) 上睑投影：虹膜上半被眼皮压暗将近一半——眼睛"在眶里"，不是发光的圆片；
 *   5) 纤维只在**低对比**下存在：56 束哈希纤维，亮暗幅度不超过 0.06，
 *      远看是均匀的琥珀质感，近看才出丝。
 *
 * 同时把整只眼压深、压暖：金眼之所以像玻璃珠，是因为它比周围的皮肤还亮。
 * 真正的金瞳只在亮带处小面积发光，其余是深琥珀与焦褐。
 */
export function eyeIrisPigmentation(completed: boolean) {
  const hash = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  // ---- 五级色阶：瞳孔缘焦褐 → 亮带 → 中带琥珀 → 外缘暗褐 → 角膜缘近黑 ----
  // 注意：生产视图里龙头只有 ~200px 高，眼睛不到 30px。
  // 上一版把虹膜压到 #7a4c0c 档，在近景里很"沉稳"，在真实尺寸下却读成两粒
  // 暗褐小点——"眼神"恰恰来自**小尺寸下仍能辨认的亮琥珀 + 黑竖瞳**。
  // 所以亮带与中带保留足够的饱和度，只把外缘与角膜缘压深，体积感由明暗梯度承担。
  const rimTone = new THREE.Color(completed ? '#22360e' : '#3b2307');
  // 亮带：带一点橙的金，绝不用纯白——纯白在暗虹膜上读成反光点。
  const bandTone = new THREE.Color(completed ? '#d6ec97' : '#ffc95a');
  const midTone = new THREE.Color(completed ? '#6f9a3a' : '#c1841a');
  const outerTone = new THREE.Color(completed ? '#2a3d1a' : '#4a2a08');
  const limbalTone = new THREE.Color(completed ? '#08130d' : '#0c0600');
  const cryptTone = new THREE.Color(completed ? '#102014' : '#1c0e02');
  return (u: number, v: number, r: number, angle: number) => {
    const c = new THREE.Color();
    // 窄而软的亮带：半径随角度缓慢起伏（不是正圆），方位也让它时亮时暗。
    // 亮带必须靠近瞳孔：离得太远就变成一圈大光晕，整只眼读成"琥珀圆盘"。
    const bandR = 0.36 + 0.03 * Math.sin(angle * 3 + 0.7) + 0.015 * Math.sin(angle * 7 - 1.2);
    const bandWidth = 0.13 + 0.03 * Math.sin(angle * 2 - 0.4);
    const band = Math.exp(-Math.pow((r - bandR) / bandWidth, 2));
    // ---- 1) 底色：瞳孔缘最深，亮带提亮，亮带外迅速压入暗褐 ----
    c.copy(rimTone);
    c.lerp(midTone, THREE.MathUtils.smoothstep(r, 0.16, 0.34));
    c.lerp(bandTone, band * 0.8);
    c.lerp(outerTone, THREE.MathUtils.smoothstep(r, Math.max(0.42, bandR), 0.74));
    c.lerp(limbalTone, THREE.MathUtils.smoothstep(r, 0.8, 0.97));
    // 整体不再压暗：小尺寸下需要的正是这一点亮度。
    // ---- 2) 纤维：56 束，低对比、粗细不等，只在亮带附近可见 ----
    const spokes = 56;
    const cellF = (angle + Math.PI) / (Math.PI * 2) * spokes;
    const cell = Math.floor(cellF);
    const heir = hash(cell * 1.37 + 3.1), heir2 = hash(cell * 4.1 + 17);
    const toCentre = Math.abs(cellF - cell - 0.5) * 2; // 0 = 纤维中心, 1 = 间隙
    const core = 1 - THREE.MathUtils.smoothstep(toCentre, 0.35, 0.95);
    // 纤维在瞳孔缘附近淡出、在角膜缘也淡出；亮带处最清楚
    const fibreBand = THREE.MathUtils.smoothstep(r, 0.16, 0.3)
      * (1 - THREE.MathUtils.smoothstep(r, 0.55, 0.78));
    const strength = fibreBand * core * (0.55 + 0.45 * heir);
    if (strength > 0) {
      if (heir > 0.46) c.lerp(bandTone, strength * 0.06 * (0.4 + heir));
      else c.lerp(cryptTone, strength * 0.16 * (1 - heir));
    }
    // 隐窝：亮带外缘一圈断续的深色坑（不是一整圈暗环）
    const crypt = Math.exp(-Math.pow((r - bandR - bandWidth * 0.95) / 0.1, 2));
    if (crypt > 0) c.lerp(cryptTone, crypt * (0.1 + 0.12 * hash(cell * 2.3 + 5)));
    // ---- 3) 上睑投影：虹膜上半被眼皮压暗，越靠上越深 ----
    c.multiplyScalar(1 - 0.52 * THREE.MathUtils.smoothstep(v, -0.02, 0.28));
    // 下缘也收一点：眼球是球，不是发光圆片
    c.multiplyScalar(1 - 0.2 * THREE.MathUtils.smoothstep(-v, 0.14, 0.36));
    // 外眼角一侧再压一档（眼裂两端本来就背光）
    c.multiplyScalar(1 - 0.12 * THREE.MathUtils.smoothstep(Math.abs(u), 0.2, 0.42));
    // ---- 4) 角膜缘：最外圈压成近黑，与巩膜/眼睑压出分界 ----
    const limbal = THREE.MathUtils.smoothstep(r, 0.86, 0.99);
    c.lerp(limbalTone, limbal * 0.97);
    // 极轻微明度斑驳，避免整片平涂
    c.offsetHSL((heir - 0.5) * 0.008, (heir2 - 0.5) * 0.02, (heir2 - 0.5) * 0.012);
    return c;
  };
}

/**
 * 眼睑皮：一道环绕眼裂的"环状睑皮"，不是两片叶子。
 *
 * 以杏仁形眼裂（半宽 a、半高 b，中心上移 skew）为内缘，向外扩 spread 形成外缘，
 * 整片贴在眼球椭球表面并沿法线鼓起 puff（眼睑的真实体积），
 * 内缘处还有一道 lip 卷边——眼缘是眼睑最厚的地方，向眶缘逐渐摊平。
 * 这样眼球是"被眼睑围住的"，从任何角度看眼裂都是干净的杏仁缝。
 */
export interface EyelidOptions {
  /** 眼裂半宽/半高（弧度）。 */
  aperture: [number, number];
  /** 眼裂中心的上移量（弧度，正 = 向上）。 */
  skew?: number;
  /** 眼裂的"吊角"：整只眼绕中心倾斜（弧度，正 = 外眼角抬高）。 */
  cant?: number;
  /** 上睑对眼裂的压缩比例：0.8 = 上睑压下来盖住虹膜上沿（重睑/眯眼）。 */
  upperLid?: number;
  /** 外缘相对眼裂的额外角宽 [u, v]。 */
  spread?: [number, number];
  /** 整片眼睑的鼓起高度（眼球局部单位）。 */
  puff?: number;
  /** 睑缘卷边高度。 */
  lip?: number;
  /** 上睑褶的深度：褶线以上是一道压进眼窝的沟，褶线以下才是睑板。 */
  crease?: number;
  /** 上睑褶所在的径向位置（t，0 = 睑缘）。 */
  creaseAt?: number;
  /** 眼睑皮肤的细褶幅度（让睑面不是一块光板）。 */
  ripple?: number;
  /** 沿径向的环数。 */
  rings?: number;
  /** 沿眼裂一圈的分段。 */
  segments?: number;
  /** 眼球三个半轴。 */
  axes?: [number, number, number];
  /** 逐顶点颜色（t ∈ [0,1] 从睑缘到眶缘）。 */
  pigmentation?: (t: number, angle: number) => THREE.Color;
}
export function eyelidPatchGeometry(options: EyelidOptions) {
  const {
    aperture, skew = 0, cant = 0, upperLid = 1, spread = [0.55, 0.5], puff = 0.02, lip = 0.012,
    crease = 0, creaseAt = 0.34, ripple = 0.006, rings = 14, segments = 96, axes = EYE_AXES, pigmentation,
  } = options;
  const [a, b] = aperture;
  const cosC = Math.cos(cant), sinC = Math.sin(cant);
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const angleAt = (i: number) => i / segments * Math.PI * 2;
  /** 眼裂轮廓（含吊角 + 上睑压缩）。 */
  const apertureAt = (angle: number): [number, number] => {
    const cu = Math.cos(angle), sv = Math.sin(angle);
    const upper = sv > 0;
    // 上睑压下来：上半圈收一点，眼裂上沿更平、更贴近瞳孔上端。
    const innerU = a * cu;
    const innerV = b * sv * (upper ? upperLid : 1) + skew;
    // 吊角：整只眼绕中心旋转，外眼角被抬高、内眼角被压低。
    return [innerU * cosC - innerV * sinC, innerU * sinC + innerV * cosC];
  };
  const radiusAt = (t: number, angle: number): [number, number] => {
    const cu = Math.cos(angle), sv = Math.sin(angle);
    const upper = sv > 0;
    // 上睑：外缘更高、内侧眼角压低 → 形成上扬的吊眼轮廓；
    // 下睑：外缘只铺到颧骨上方，内侧眼角上收。
    const sideBias = 0.86 + 0.26 * cu + 0.16 * cu * cu;
    const rise = upper ? 1.0 + 0.18 * cu : 0.5 - 0.06 * cu;
    const [innerU, innerV] = apertureAt(angle);
    const outerU = a * cu * sideBias + spread[0] * cu;
    const outerV = b * sv * sideBias + (upper ? 1 : -1) * spread[1] * rise;
    return [innerU + (outerU - innerU) * t, innerV + (outerV - innerV) * t];
  };
  const liftAt = (t: number, angle: number) => {
    // t=0 在睑缘：一段薄卷边；向外鼓成睑板体积；到眶缘再压平，
    // 这样眼睑读成"一片包在眼球上的皮肉"，不是一只光滑的甜甜圈。
    const roll = lip * Math.exp(-t * 14);
    // 睑板体积只鼓在睑缘外侧不远的地方；到眶缘必须摊平埋进骨面。
    const puffCurve = Math.exp(-Math.pow((t - 0.22) / 0.2, 2));
    const settle = 1 - THREE.MathUtils.smoothstep(t, 0.55, 1);
    // 上睑褶：睑板之上压进一道浅沟（真实的上眼睑是"皮褶 + 睑板"两段，
    // 一整片鼓起的圆环读成橡皮眼罩）。只在虹膜上沿那一段（angle 上半）生效。
    const upperWeight = THREE.MathUtils.smoothstep(Math.sin(angle), -0.15, 0.55);
    const fold = crease * upperWeight * Math.exp(-Math.pow((t - creaseAt) / 0.1, 2));
    // 眼睑细褶：几条沿眼裂方向的软波，睑面因此有皮肤质感
    const wrinkle = ripple * Math.sin(angle * 9 + t * 4.2) * Math.pow(t, 1.4) * (1 - THREE.MathUtils.smoothstep(t, 0.7, 1));
    // 基础抬升 0.0055：睑皮必须始终在巩膜前面（旧版 0.0018 在掠射角下
    // 会被穹顶穿透，近景里睑缘出现一条锯齿状的接缝）。
    return 0.0055 + roll + puff * puffCurve * settle - fold + wrinkle;
  };
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    for (let i = 0; i <= segments; i++) {
      const angle = angleAt(i);
      const [u, v] = radiusAt(t, angle);
      const p = eyeSurfacePoint(u, v, axes);
      const n = eyeSurfaceNormal(p, axes);
      p.addScaledVector(n, liftAt(t, angle));
      // 外沿只轻微向眶后收（0.012）：旧版收到 0.03 会把睑皮外圈推到
      // 巩膜穹顶**后面**，于是穹顶从睑皮外侧鼓出来一圈亮边。
      p.z -= 0.004 * THREE.MathUtils.smoothstep(t, 0.7, 1);
      positions.push(p.x, p.y, p.z);
      if (pigmentation) {
        const c = pigmentation(t, angle);
        colors.push(c.r, c.g, c.b);
      }
    }
  }
  for (let ring = 0; ring < rings; ring++) for (let i = 0; i < segments; i++) {
    const a0 = ring * (segments + 1) + i, b0 = a0 + segments + 1;
    indices.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (pigmentation) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** 眼裂轮廓上的点（theta: 0 = 外眼角方向，π/2 = 正上）。 */
export function eyeAperturePoint(theta: number, scale = 0.99, aperture: [number, number] = [0.46, 0.235], skew = 0.04) {
  return eyeSurfacePoint(aperture[0] * Math.cos(theta) * scale, aperture[1] * Math.sin(theta) * scale + skew, EYE_AXES);
}

/** 睑缘内的一段"湿边"：两条极窄的亮线贴着眼裂轮廓（泪膜的折射边），
 *  只画上下睑中段（arc 区间），不绕成一只发光的白圈。 */
export function eyeWetLineGeometry(options: {
  aperture: [number, number];
  skew?: number;
  /** 相对眼裂半高，1.0 = 刚好在轮廓上。 */
  scale?: number;
  lift?: number;
  segments?: number;
  /** theta 区间（弧度），默认上睑中段。 */
  arc?: [number, number];
}) {
  const { aperture, skew = 0.04, scale = 1.0, lift = 0.005, segments = 96, arc = [0.45, Math.PI - 0.45] } = options;
  const positions: number[] = [], indices: number[] = [];
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i <= segments; i++) {
      const theta = arc[0] + (arc[1] - arc[0]) * i / segments;
      const r = scale + (row === 0 ? -0.022 : 0.022);
      const u = aperture[0] * Math.cos(theta) * r;
      const v = aperture[1] * Math.sin(theta) * r + skew;
      const p = eyeSurfacePoint(u, v, EYE_AXES);
      p.addScaledVector(eyeSurfaceNormal(p, EYE_AXES), lift);
      positions.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a0 = i, b0 = i + segments + 1;
    indices.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Curved overlapping shield, not an extruded 2D badge. +Z is the surface normal. */
export function scaleGeometry(completed = false) {
  const p: number[] = [0, 0, 0.11], index: number[] = [];
  const colors: number[] = [];
  const n = 12;
  const paint = (ring: number) => {
    const c = dragonScaleVertexColor(completed, ring);
    colors.push(c.r, c.g, c.b);
  };
  paint(0);
  for (let ring = 1; ring <= 3; ring++) {
    const r = ring / 3;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const y = Math.cos(a);
      p.push(Math.sin(a) * (0.8 + y * 0.15) * r, y * r, 0.11 * (1 - r * r) + 0.025 * Math.sin(a * 2));
      paint(ring);
    }
  }
  for (let i = 0; i < n; i++) index.push(0, 1 + i, 1 + (i + 1) % n);
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) {
    const a = 1 + ring * n + i, b = 1 + ring * n + (i + 1) % n;
    index.push(a, a + n, b, b, a + n, b + n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // The ring runs clockwise when viewed from +Z; reverse its winding.
  for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 沿管道长度刷一条颜色渐变（根 → 中段 → 梢），用于鬃毛、龙须、龙角。 */
export function paintTubeGradient(
  geometry: THREE.BufferGeometry,
  segments: number,
  sides: number,
  root: THREE.Color,
  mid: THREE.Color,
  tip: THREE.Color,
  /** 沿"圆周方向"叠一层明暗：让管状须不是一支单色圆棒，边缘有受光/背光之分。 */
  rimShade = 0.14
) {
  const colors: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const c = root.clone().lerp(mid, THREE.MathUtils.smoothstep(t, 0, 0.55))
      .lerp(tip, THREE.MathUtils.smoothstep(t, 0.5, 1));
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * Math.PI * 2;
      // 圆周上的受光面（sin(a) 大的半边）提亮、背面压暗；龙须/鬃毛因此有体积感。
      const shade = 1 + rimShade * Math.sin(a) - rimShade * 0.35;
      colors.push(c.r * shade, c.g * shade, c.b * shade);
    }
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

export function createChineseDragonModel(completed: boolean, options: { includeNeck?: boolean } = {}): ChineseDragonModel {
  const palette = dragonPalette(completed);
  const root = new THREE.Group();
  root.name = 'sculpted-chinese-dragon';
  const head = new THREE.Group();
  head.name = 'living-head';
  root.add(head);
  const materials: THREE.Material[] = [];
  // 龙的皮肤/鳞/角是哑光漆面 + 微金属，不是上了一层油。
  // 旧版默认 clearcoat 0.18 + roughness 0.48 + metalness 0.12，在暖色摄影棚
  // 环境贴图下整张脸糊成一层湿塑料膜——这是"油腻"的主因。
  // 这里把默认值压到近乎哑光；只有眼睛自己另配高光材质，
  // 于是"哑光的脸 + 湿润的眼"形成对比，眼神才立得起来。
  const material = (color: string, roughness = 0.66, metalness = 0.04) => {
    const m = new THREE.MeshPhysicalMaterial({
      color, roughness, metalness,
      clearcoat: 0.015, clearcoatRoughness: 0.7,
      // 场景里有程序化环境贴图；反射强度压低，金鳞只留一层柔光
      envMapIntensity: 0.26,
    });
    materials.push(m);
    return m;
  };
  // 皮肤/吻部是哑光皮革：粗糙度拉到 0.9、金属度归零、无清漆。
  // 旧版这里残留的高光（鼻梁上一条白亮）把整张脸读成"抹了油"——
  // 龙的皮肤是鳞间的一层干皮，不该有塑料感的高光带。
  // 高光全部留给眼睛与鳞片，脸面只靠受光方向读出体积。
  const skin = material(palette.skin, 0.92, 0.0);
  skin.clearcoat = 0;
  skin.envMapIntensity = 0.12;
  skin.specularIntensity = 0.35;
  const scaleMat = material(palette.scales, 0.7, 0.04);
  scaleMat.color.set('#ffffff');
  scaleMat.side = THREE.DoubleSide;
  scaleMat.vertexColors = true;
  scaleMat.envMapIntensity = 0.2;
  // 鳞片的高光靠自身的顶点色（鳞心亮、鳞缘暗），材质本身不再加反射。
  scaleMat.specularIntensity = 0.5;
  const ridge = material(palette.highlight, 0.76, 0.02);
  ridge.envMapIntensity = 0.16;
  const crease = material(completed ? '#344c26' : '#4a3018', 0.9, 0);
  const horn = material(palette.horn, 0.62, 0.02);
  horn.clearcoat = 0.01;
  const hornGradient = material('#ffffff', 0.64, 0.02);
  hornGradient.vertexColors = true;
  hornGradient.clearcoat = 0.01;
  const hornTip = material(palette.hornTip, 0.7, 0.02);
  const maneGradient = material('#ffffff', 0.7, 0.03);
  maneGradient.vertexColors = true;
  const maneLight = material(palette.maneLight, 0.7, 0.03);
  maneLight.vertexColors = true;
  const tooth = material(palette.tooth, 0.5, 0.02);
  const accent = material(palette.flank, 0.7, 0.04);
  const jade = material(palette.jade, 0.66, 0.03);
  // 口腔/口缝不再用实体材质（暗色直接写进颅骨顶点色），palette.oral 仍作色值使用。
  // 鼻孔内壁是湿润黏膜，不是两个黑洞；但要足够暗，否则在金色吻部上像第二对眼睛
  const mucosa = material(palette.mucosa, 0.55, 0);
  const nostrilDepth = new THREE.MeshStandardMaterial({
    // 洞口内壁是骨腔的暗面，只留一点点暖调，绝不能是粉色的"第二个眼球"
    color: new THREE.Color(palette.dark).lerp(new THREE.Color(palette.mucosa), 0.16),
    roughness: 0.9, metalness: 0,
  });
  materials.push(nostrilDepth);
  const gum = material(palette.gum, 0.6, 0);
  // 眼睛的虹膜/瞳孔/巩膜改走顶点色（球面纹理），这里只留眼睑与睫毛的哑光材质。
  const eyelash = material(completed ? '#1d4a3a' : '#2b1a0c', 0.6, 0.02);
  // 高光点：主点小而锐（光源反射），次点更小更暗（环境反射），第三点极暗（对侧补光）。
  // 高光不能是纯白实心片：纯白片在暗虹膜上读成"贴上去的白圆点"。
  // 用半透明的暖白 + 沿边缘变淡的 alpha 感（靠两层叠出软边）。
  const catchlight = new THREE.MeshBasicMaterial({ color: '#fffaf0', transparent: true, opacity: 0.92, depthWrite: false });
  materials.push(catchlight);
  const catchlightSoft = new THREE.MeshBasicMaterial({ color: '#ffe9c2', transparent: true, opacity: 0.4, depthWrite: false });
  materials.push(catchlightSoft);
  // 光晕层：贴在角膜外面一层极低透明度的大椭圆，把硬边小点"化开"成肉眼里的反光。
  const catchlightHalo = new THREE.MeshBasicMaterial({ color: '#ffe7bd', transparent: true, opacity: 0.16, depthWrite: false });
  materials.push(catchlightHalo);
  const cornea = new THREE.MeshPhysicalMaterial({
    // 角膜必须近乎全透：白色 opacity 叠在瞳孔上会把竖瞳冲成灰带，
    // 湿润感交给镜面反射 + 贴着角膜的窗形高光。
    color: '#ffffff', transparent: true, opacity: 0.02, roughness: 0.045, metalness: 0,
    clearcoat: 1.0, clearcoatRoughness: 0.04, depthWrite: false, side: THREE.DoubleSide,
  });
  cornea.specularIntensity = 1.0;
  cornea.envMapIntensity = 1.35;
  materials.push(cornea);
  // 虹膜与瞳孔走顶点色：球面纹理（纤维、领环、角膜缘）全在顶点色里，材质底色必须为白。
  const irisMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.62, metalness: 0.02, clearcoat: 0.12, clearcoatRoughness: 0.3,
  });
  // 虹膜不能自发光：一层暖色 emissive 会把琥珀金冲成一块发光的奶油贴片。
  irisMat.emissive = new THREE.Color(completed ? '#0f0c02' : '#170d02');
  irisMat.emissiveIntensity = 0.12;
  irisMat.envMapIntensity = 0.22;
  materials.push(irisMat);
  const pupilMat = new THREE.MeshPhysicalMaterial({
    color: '#050505', vertexColors: false, roughness: 1, metalness: 0,
    // 瞳孔不要吃任何环境反射：否则影棚环境贴图把竖瞳冲成一条灰带。
    clearcoat: 0, specularIntensity: 0, envMapIntensity: 0,
  });
  materials.push(pupilMat);
  // 眼睑外皮：与皮肤同色但略薄；睑缘一圈压深成眼线。
  // 走顶点色：睑缘一圈压暗、眶缘恢复皮肤色，眼睑与面骨之间只用颜色过渡。
  // 眼睑同样是哑光皮肤，全脸唯一的高光来自眼睛本身。
  const lidMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.66, metalness: 0.04, clearcoat: 0.03, clearcoatRoughness: 0.6,
    envMapIntensity: 0.38, side: THREE.DoubleSide,
  });
  materials.push(lidMat);
  const lidMatInner = lidMat.clone();
  lidMatInner.color = new THREE.Color(palette.mucosa);
  lidMatInner.roughness = 0.6;
  lidMatInner.metalness = 0;
  materials.push(lidMatInner);
  // 睑缘湿边（泪膜反光）：一圈极窄的冷白高光，只在眼裂轮廓内侧。
  const wetLineMat = new THREE.MeshBasicMaterial({ color: '#fff6e6', transparent: true, opacity: 0.24, depthWrite: false });
  materials.push(wetLineMat);
  // 眼线：沿眼缘的一道深色湿边（不是黑圈，是内衬阴影 + 少量黏液）
  const lashLineMat = new THREE.MeshPhysicalMaterial({ color: completed ? '#10241e' : '#150d03', roughness: 0.72, metalness: 0 });
  materials.push(lashLineMat);
  const sphere = new THREE.SphereGeometry(1, 28, 20);
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, parent: THREE.Object3D = head) => {
    const o = new THREE.Mesh(g, m);
    o.name = name;
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const ellipsoid = (name: string, p: Point, size: Point, m: THREE.Material, parent: THREE.Object3D = head) => {
    const o = mesh(sphere, m, name, parent);
    o.position.set(...p);
    o.scale.set(...size);
    return o;
  };
  const strand = (name: string, pts: Point[], r: number, m: THREE.Material, parent: THREE.Object3D = head, segments = 40, sides = 10) =>
    mesh(taperedTube(pts, r, segments, sides), m, name, parent);
  /** 带螺旋棱/生长环的角、爪形管，返回 geometry 便于再刷色。 */
  const shaped = (name: string, pts: Point[], r: number, m: THREE.Material, parent: THREE.Object3D, segments: number, sides: number, options: ShapedTubeOptions) =>
    mesh(shapedTube(pts, r, segments, sides, options).geometry, m, name, parent);
  const sculpt = (
    field: SculptField, min: Point, max: Point, resolution: number, name: string,
    parent: THREE.Object3D = head,
    /** 顶点色的后处理：口腔内部需要压成暗腔、唇线需要单独的边缘色。 */
    tint?: (color: THREE.Color, x: number, y: number, z: number, worldY: number, worldZ: number) => void,
  ) => {
    const geometry = sculptSurface(field, v(min), v(max), resolution);
    // Geometric pores and soft skin variation; no image cards or face textures.
    const pos = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const colors: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const grain = Math.sin(x * 87 + Math.sin(z * 53)) * Math.sin(y * 79 + z * 47);
      const amount = 0.0025 * grain;
      pos.setXYZ(i, x + normals.getX(i) * amount, y + normals.getY(i) * amount, z + normals.getZ(i) * amount);
      const c = dragonSkinPigment(completed, x, y, z);
      c.multiplyScalar(0.94 + grain * 0.035 + 0.05 * Math.sin(x * 9 + y * 5 + z * 12));
      if (tint) {
        const world = new THREE.Vector3(x, y, z).applyMatrix4(parent.matrixWorld);
        tint(c, x, y, z, world.y, world.z);
      }
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mat = skin.clone();
    mat.color.set('#ffffff');
    mat.vertexColors = true;
    materials.push(mat);
    return mesh(geometry, mat, name, parent);
  };
  sculpt(dragonSkullField, [-1.30, -1.05, -1.35], [1.30, 1.90, 1.85], 112, 'sculpted-skull', head, (c, x, y, z) => {
    // 口缝：龙骨架上不需要额外几何体来表达"闭着嘴"——把上颌唇缘那条带
    // 直接压成暗色。从侧面/低角度看是贴着唇缘的一道缝；
    // 从正面看（吻端几乎垂直的正面），这道缝要往上带够高（0.10），
    // 否则正面只剩一片光滑的吻部、读不出嘴。
    if (z < 0.56 || z > 1.12 || Math.abs(x) > 0.55) return;
    const p = mouthProfileAt(z);
    const rim = skullRimAt(x, z);
    const dy = y - rim;
    // 缝的可见高度沿 z 变化：口角处贴边（0.02），吻端抬起（0.09）
    const band = 0.02 + 0.07 * THREE.MathUtils.smoothstep(z, 0.70, 1.05);
    if (dy < -0.02 || dy > band) return;
    const inHalf = THREE.MathUtils.smoothstep(p.halfWidth * 1.15, p.halfWidth * 0.82, Math.abs(x));
    if (inHalf <= 0) return;
    const near = THREE.MathUtils.smoothstep(dy / band, 1.0, 0.0);
    c.lerp(new THREE.Color(palette.oral), near * inHalf * 0.95);
  });

  // A curved muscular neck: it stays attached while the head subtly breathes.
  const neckCurve = new THREE.CatmullRomCurve3([v([0.32, 4.6, -0.72]), v([-0.17, 2.65, -0.83]), v([0.16, 1.65, -0.73]), v([0, 0.4, -0.42])]);
  const neckGeo = new THREE.TubeGeometry(neckCurve, 60, 1, 28, false);
  const neckPositions = neckGeo.getAttribute('position');
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const center = neckCurve.getPointAt(t);
    const radius = 0.23 + 0.41 * Math.pow(t, 1.3);
    for (let j = 0; j <= 28; j++) {
      const index = i * 29 + j;
      const p = new THREE.Vector3().fromBufferAttribute(neckPositions, index).sub(center).multiplyScalar(radius).add(center);
      neckPositions.setXYZ(index, p.x, p.y, p.z);
    }
  }
  neckGeo.computeVertexNormals();
  mesh(neckGeo, skin, 'neck', root);
  for (let i = 0; i < 13; i++) {
    const t = 0.12 + i * 0.057;
    const p = neckCurve.getPointAt(t);
    const r = 0.23 + 0.41 * Math.pow(t, 1.3);
    strand('neck-fold', [[p.x - r * 0.85, p.y, p.z + r * 0.48], [p.x, p.y - 0.05, p.z + r], [p.x + r * 0.85, p.y, p.z + r * 0.48]], 0.018, ridge, root);
  }

  // Antlers are asymmetric, ridged bone and branching in all three dimensions.
  //
  // 这一版把角当作真正被"雕过"的骨角来做：
  //   1) 主干不再是一根光管，而是 shapedTube —— 纵向 6 道沟槽 + 缓慢螺旋 + 一圈圈生长节；
  //   2) 角根埋进一块额骨鼓包，出角处盘出"角座"的软组织褶；
  //   3) 三叉之外再加一根朝后的细叉、一根眉叉（龙角最典型的"鹿角式"分叉）；
  //   4) 末梢单独一段暗褐的角尖，让整支角有由骨白到深褐的自然过渡。
  const antlerBase = new THREE.Color(palette.hornBase);
  const antlerMid = new THREE.Color(palette.horn);
  const antlerTip = new THREE.Color(palette.hornTip);
  const antlerPlates: THREE.Matrix4[] = [];
  for (const s of [-1, 1]) {
    // 主干：从额顶出发，先外后上再回勾（鹿角式的 S 形）
    const pts: Point[] = [
      [s * 0.46, 1.12, -0.16], [s * 0.70, 1.56, -0.42], [s * 0.92, 1.94, -0.66],
      [s * 1.14, 2.28, -0.84], [s * 1.26, 2.62, -0.94], [s * 1.18, 2.91, -1.02],
    ];
    const antler = shaped(`antler-${s < 0 ? 'near' : 'far'}`, pts, 0.175, hornGradient, head, 72, 16, {
      taper: 0.62, minRadius: 0.12,
      rings: 6, ringDepth: 0.075,
      flutes: 6, fluteDepth: 0.025, twist: 1.1,
    });
    const coatAntler = (geometry: THREE.BufferGeometry, segments: number, sides: number) =>
      paintTubeGradient(geometry, segments, sides, antlerBase, antlerMid, antlerTip, 0.2);
    coatAntler(antler.geometry, 72, 16);
    const hornCurve = new THREE.CatmullRomCurve3(pts.map(v));
    // 生长节：一圈圈比主干略粗的骨环，越往梢越细、越浅
    for (let ring = 0; ring < 10; ring++) {
      const t = 0.05 + ring * 0.062;
      const p = hornCurve.getPointAt(t);
      const radius = 0.175 * Math.pow(1 - t * 0.9, 0.62);
      const ringMesh = mesh(new THREE.TorusGeometry(radius * 1.04, 0.0075, 5, 20), ring % 3 ? horn : hornTip, 'antler-growth-ridge');
      ringMesh.position.copy(p);
      ringMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hornCurve.getTangentAt(t));
    }
    // 三道主叉：前叉（眉叉）、上叉、后叉，越出主干越细，全部带沟槽
    const prong = (name: string, points: Point[], radius: number, length: number) => {
      const piece = shaped(name, points, radius, hornGradient, head, 40, 10, {
        taper: 0.85, minRadius: 0.06,
        flutes: 4, fluteDepth: 0.02, twist: 0.7,
        rings: length, ringDepth: 0.05,
      });
      coatAntler(piece.geometry, 40, 10);
      return piece;
    };
    // 眉叉：从头角中段向前上方挑出，是"龙"区别于普通鹿角的那一根
    prong('antler-forward-prong', [[s * 0.8, 1.62, -0.44], [s * 0.6, 1.98, -0.06], [s * 0.64, 2.32, 0.16], [s * 0.71, 2.56, 0.2]], 0.095, 4);
    // 上叉：继续向上、略外翻
    prong('antler-outer-prong', [[s * 1.02, 1.98, -0.68], [s * 1.42, 2.08, -0.5], [s * 1.69, 2.34, -0.38], [s * 1.82, 2.6, -0.28]], 0.082, 4);
    // 后叉：向脑后甩出，制造剪影上的纵深
    prong('antler-rear-prong', [[s * 1.26, 2.32, -0.86], [s * 1.36, 2.4, -1.26], [s * 1.3, 2.6, -1.56]], 0.07, 3);
    // 角尖：末梢一段深褐，压住"整根都是奶白骨头"的塑料感
    const darkTip = shaped('antler-dark-tip', [[s * 1.4, 2.66, -0.96], [s * 1.38, 2.85, -1.02], [s * 1.32, 2.95, -1.04]], 0.062, hornGradient, head, 24, 10, {
      taper: 1.0, minRadius: 0.55, flutes: 4, fluteDepth: 0.03,
    });
    paintTubeGradient(darkTip.geometry, 24, 10, antlerMid, antlerTip, new THREE.Color(palette.dark), 0.16);
    // 角根：皮肤鼓包 + 一圈皱褶，角"从肉里长出来"而不是插进去
    ellipsoid('horn-root', [s * 0.58, 1.22, -0.15], [0.25, 0.17, 0.24], skin);
    for (let i = 0; i < 3; i++) {
      const r = 0.2 + i * 0.035;
      strand('antler-root-fold', [
        [s * (0.58 - r), 1.2 + i * 0.03, -0.15 + r * 0.4],
        [s * 0.58, 1.29 + i * 0.04, -0.15 - r],
        [s * (0.58 + r), 1.2 + i * 0.03, -0.15 + r * 0.4],
      ], 0.012, crease);
    }
    // 角座边缘的细小鳞：角与头皮衔接处有一圈甲片，接缝不会显得"穿模"
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      const d = new THREE.Object3D();
      d.position.set(s * (0.58 + Math.cos(a) * 0.21), 1.26, -0.15 + Math.sin(a) * 0.2);
      d.quaternion.setFromEuler(new THREE.Euler(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6));
      d.scale.set(0.055, 0.07, 0.02);
      d.updateMatrix();
      antlerPlates.push(d.matrix.clone());
    }
  }
  // 角座鳞：用与头部同一种"瓦片"几何，摆成一圈压在角根头皮上
  const antlerScaleMesh = new THREE.InstancedMesh(scaleGeometry(completed), scaleMat, antlerPlates.length);
  antlerScaleMesh.name = 'antler-socket-scales';
  {
    const tint = new THREE.Color(palette.scales).lerp(new THREE.Color(palette.hornBase), 0.35);
    antlerPlates.forEach((matrix, i) => {
      antlerScaleMesh.setMatrixAt(i, matrix);
      antlerScaleMesh.setColorAt(i, tint.clone().multiplyScalar(0.9 + 0.1 * Math.sin(i * 2.3)));
    });
  }
  antlerScaleMesh.castShadow = false;
  antlerScaleMesh.receiveShadow = true;
  head.add(antlerScaleMesh);

  // Recessed eyes on BOTH sides, with radial iris fibres and a wet corneal surface.
  //
  // 眼睛这一版按"爬行类/龙"的眼球结构拆开做，而不是两颗琥珀玻璃珠：
  //   - 巩膜不是纯色球，眼白里带血丝（细线）；
  //   - 虹膜加了双层放射纹理：内圈细密纤维、外圈粗一点的纤维，再加一圈金色环带；
  //   - 竖瞳外侧有一圈"瞳缘暗环"，瞳孔边缘不再直接切到虹膜；
  //   - 上眼睑有一段从内眼角挑起的"眉睫"（龙的眼角上扬、凶相来自这里）；
  //   - 眼窝加了一圈"泪骨突"，把眼球三面嵌进骨头。
  const eyes: THREE.Group[] = [];
  const gazeGroups: THREE.Group[] = [];
  const eyePivots: number[] = [];
  // 巩膜材质：顶点色（眼白、血丝、上睑投影都在顶点色里）。
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.36, metalness: 0.02, clearcoat: 0.5, clearcoatRoughness: 0.1,
  });
  scleraMat.envMapIntensity = 0.7;
  materials.push(scleraMat);
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.name = s < 0 ? 'eye' : 'eye-far';
    // 眼球中心在眶窝中后部，前表面（含角膜）略低于眉骨与眶缘：
    // 眼裂露在眶口，眶外的球面被睑皮盖住，不再是一颗贴在脸上的玻璃球。
    // 眼球必须**嵌进**眶口里，而不是浮在脸前。
    // 眼睛在 z=0.3 时，前表面 ≈0.49，而眶口周围的颅骨面只有 0.23~0.29，
    // 整颗球比脸鼓出 0.2 个单位——近景里就是一片扣在脸上的"护目镜镜片"。
    // 现在把眼球放到 z=0.18：前表面 ≈0.37，与眶缘骨面齐平，
    // 挖出来的眼窝（洞口 z 从 -0.13 到 0.33）正好把它收进去，只剩睑缘露在眶口。
    eye.position.set(s * EYE_SITE.x, EYE_SITE.y, EYE_SITE.z);
    eye.scale.setScalar(1.0);
    // 眼球光轴朝正前方（只留很小外张，保持立体感）。
    // 之前 ±0.5 rad（≈29°）外张，正面看两只瞳各看一边，整张脸读成"斗鸡眼/外斜视"。
    // 瞳孔的"聚焦感"不靠眼球旋转，而由 iris-tracking 组沿 x 方向朝内偏一点实现。
    eye.rotation.y = s * 0.10;
    head.add(eye);
    eyes.push(eye);
    eyePivots.push(0.55);
    const gazeGroup = new THREE.Group();
    gazeGroup.name = 'iris-tracking';
    eye.add(gazeGroup);
    gazeGroups.push(gazeGroup);

    // 眶内衬：眼窝是一个挖出来的洞，洞壁不能是"空心的颅骨"。
    // 一块比眼球略大的深色球面垫在眼球**后面**，把洞壁与外层皮肤隔开，
    // 眶缘因此有一圈自然的暗内衬（也挡住背后那层被挖穿的骨面）。
    const socketLiner = mesh(
      // 内衬只比眼球略大一点点、并且更深地藏到眼球后面：
      // 旧版 0.95×(0.3,0.26,0.24) 的尺寸让它在眼睑上方露出一圈深色月牙，
      // 近景就是眼睛上面那道"画上去"的黑弧。收到刚刚包住眼球即可。
      eyeDomeGeometry({ radius: 0.86, segments: 64, rings: 20, ellipse: [1.0, 0.95], axes: [0.43, 0.33, 0.29] }),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(completed ? '#0d1f18' : '#2a1505'),
        roughness: 0.95, metalness: 0,
      }),
      'orbital-liner', eye,
    );
    socketLiner.position.z = -0.17;
    socketLiner.castShadow = false;
    socketLiner.renderOrder = 0;

    // 巩膜（眼球的可见部分）：贴合眼裂的椭圆穹顶。
    // 旧版用 eyeSurfaceGeometry 贴 0.62 rad 的球壳，边缘会从侧面露出来（一块带直边的方块）；
    // 改用整颗闭合椭球后，因为眼眶必须比眼球宽一圈，整颗球又会从眶口鼓出来，
    // 从侧面看是一颗挂在脸上的球。穹顶是折中：正面盖满眼裂、
    // 四周收在睑皮底下，任何角度都看不到它的边界。
    const scleraGeo = eyeDomeGeometry({
      // 半径必须**收在眼裂以内**：旧版 0.74 rad 横向与眼裂 0.68 几乎等大，
      // 穹顶的硬边就从上下睑之间露出来（近景里眼睛两侧各一大片奶白）。
      // 横向 0.62 留出睑皮重叠，纵向 0.72 的椭圆缩放刚好盖住下眼裂 0.435。
      radius: 0.62, segments: 72, rings: 30, ellipse: [1.0, 0.72], axes: EYE_AXES,
      pigmentation: (u, v, r, angle) => {
        const pale = new THREE.Color(completed ? '#6d7c4a' : '#8d6a34');
        const deep = new THREE.Color(completed ? '#3a4526' : '#5c4020');
        const c = deep.clone().lerp(pale, 0.3 + 0.25 * (1 - r));
        // 血丝：越靠眼角、越靠外缘越明显
        const vein = Math.pow(Math.max(0, Math.sin(angle * 23 + r * 6.3 + Math.sin(angle * 4) * 1.8)), 18);
        c.lerp(new THREE.Color(completed ? '#3f3420' : '#6a3218'), vein * (0.22 + r * 0.3));
        // 眼角偏红（眼裂两端）
        c.lerp(new THREE.Color(completed ? '#463a24' : '#70331a'), Math.pow(Math.abs(Math.cos(angle * 0.5)), 6) * r * 0.35);
        // 上睑投影：眼白上缘被眼睑压暗，眼睛才有"陷在眶里"的体积
        c.multiplyScalar(1 - 0.4 * THREE.MathUtils.smoothstep(v, 0.1, 0.42));
        // 边缘压暗，与睑皮/眶内阴影衔接
        c.multiplyScalar(1 - 0.42 * THREE.MathUtils.smoothstep(r, 0.7, 1.0));
        return c;
      },
    });
    const sclera = mesh(scleraGeo, scleraMat, 'eye-globe', eye);
    sclera.frustumCulled = false;
    const irisGeo = eyeSurfaceGeometry({
      radius: 0.5, segments: 160, rings: 48, lift: 0.0045, centerV: 0.05, ellipse: [0.92, 1.06],
      axes: EYE_AXES, pigmentation: eyeIrisPigmentation(completed),
    });
    const irisMesh = mesh(irisGeo, irisMat, 'eye-iris', gazeGroup);
    irisMesh.renderOrder = 1;

    // 竖瞳：球面上的一片窄椭圆，上下几乎顶到眼裂边缘、边缘收成尖端，
    // 这正是龙/猫的竖瞳比例。旧版瞳孔半径 0.40 + 椭圆 [0.13, 1.25]
    // 竖向半高 0.5 rad，远超虹膜 0.378，被睑缘硬切成一条"黑胶带"。
    // 现在瞳孔完全落在虹膜内，两端收尖，瞳缘向虹膜压深。
    const pupilGeo = eyeSurfaceGeometry({
      radius: 0.4, segments: 110, rings: 44, centerV: 0.03, ellipse: [0.135, 0.5], exponent: 1.45, lift: 0.0075,
      axes: EYE_AXES,
      pigmentation: (_u, _v, r, angle) => {
        // 瞳孔中心纯黑，边缘微暖（虹膜从瞳孔边缘透过来的一点光）
        const c = new THREE.Color(completed ? '#030604' : '#040302');
        const edge = Math.pow(r, 2.4);
        c.lerp(new THREE.Color(completed ? '#1d2a0e' : '#241404'), edge * 0.36);
        // 瞳孔边缘加一圈极窄的深褐晕，竖瞳不会像贴上去的黑条
        const halo = THREE.MathUtils.smoothstep(r, 0.86, 1.0);
        c.lerp(new THREE.Color(completed ? '#14200c' : '#1a1004'), halo * 0.55);
        void angle;
        return c;
      },
    });
    const pupilMesh = mesh(pupilGeo, pupilMat, 'vertical-pupil', gazeGroup);
    pupilMesh.renderOrder = 2;

    // 角膜：盖住虹膜+瞳孔那一片的湿润玻璃壳，向上凸起一点形成"眼角膜弓"。
    const corneaGeo = eyeSurfaceGeometry({
      radius: 0.56, segments: 80, rings: 24, lift: 0.016, centerV: 0.05, ellipse: [0.86, 1.04], axes: EYE_AXES,
    });
    const corneaMesh = mesh(corneaGeo, cornea, 'corneal-shell', gazeGroup);
    corneaMesh.castShadow = false;
    corneaMesh.renderOrder = 3;

    // 角膜弧高光：一块宽的窗形反光 + 两点小反射，全部贴在角膜表面。
    // "有神"最关键的不是虹膜纹理，而是角膜上那块大而软的环境窗反射：
    // 旧版只有两个小圆点，眼睛读成贴片；现在主反光拉成横向的长条窗，
    // 边缘用低透明度的第二层叠出柔和过渡。
    const highlightSpot = (name: string, az: number, el: number, w: number, h: number, mat: THREE.Material, order: number, rotate = 0, lift = 0.019) => {
      const g = eyeSurfaceGeometry({
        radius: 0.62, segments: 28, rings: 8, centerU: az, centerV: el, ellipse: [w, h], rotate, lift, axes: EYE_AXES,
      });
      const m = mesh(g, mat, name, gazeGroup);
      m.castShadow = false;
      m.renderOrder = order;
      return m;
    };
    // 主反光：左上一块横向的窗光（摄影棚主灯在角膜上的映照），
    // 外面先垫一层更大的低透明度光晕，反光才有"光"的软边而不是贴纸的硬边。
    highlightSpot('eye-window-halo', -0.1, 0.19, 0.2, 0.075, catchlightHalo, 6, -0.32, 0.0165);
    highlightSpot('eye-window', -0.1, 0.19, 0.125, 0.032, catchlightSoft, 7, -0.32);
    // 锐利小块：窗的转角处更亮的一小段，给反光一个"焦点"
    highlightSpot('eye-catchlight', -0.2, 0.16, 0.031, 0.042, catchlight, 8, 0.5);
    // 次高光：右下一小块更弱的反射，与主点成对角线
    highlightSpot('eye-catchlight-soft', 0.2, -0.09, 0.022, 0.026, catchlightSoft, 8, -0.35);

    // 眼睑：一整圈环状睑皮围出杏仁眼裂——眼球被"眼皮包住"，而不是两片叶子贴在脸上。
    //   内缘 = 眼裂轮廓（睑缘，最厚、带卷边 lip）；
    //   向外铺开 spread 到眶缘，贴球面并鼓起 puff 形成眼睑体积；
    //   上睑比下睑厚、外边更宽，眼角处两端收窄。
    //
    // 关键是"巩膜不外露"：睑皮内缘正好落进眼裂轮廓内侧一点（内沿落在虹膜上），
    // 眼裂里看到的几乎只有虹膜+瞳孔+上下两窄条泪膜边——那是龙的眼睛，
    // 不是一颗露出大片眼白的玻璃球。
    const EYE_APERTURE: [number, number] = [0.92, 0.46];
    const EYE_SKEW = 0.10;
    // 睑皮从眼裂一路铺到眼球背面（外沿埋在颅骨里）：颅骨外露出的每一寸都是眼睑皮肤，
    // 眼窝里不会有一圈奶白巩膜或橙色眶环。
    // 睑皮必须铺到眼球背侧，否则整颗球的轮廓会从睑皮后面露出来（侧看就是一颗
    // 挂在脸上的球）。眼睑现在是"球上的一整片皮"：从眼裂一路铺到眶后，边缘
    // 与颅骨皮肤同色、并且被眶缘挡住，所以看起来不是环，而是眼睛周围的一块睑面。
    // 眼睑外缘要**宽于**眼裂、但窄于眼球穹顶——外沿在眶口以内，
    // 嵌进挖好的眼窝里，不会被颅骨切成一片片直边。旧版 spread 1.15 rad
    // 铺得比眼眶还大，整片睑皮被眶缘切开成一块块多边形，这就是近景里
    // 眼睛周围那些"裂开的皮肤块"。
    const lidGeo = eyelidPatchGeometry({
      aperture: EYE_APERTURE, skew: EYE_SKEW, cant: s * 0.14, upperLid: 0.90,
      // 外沿加宽到 0.52/0.56：睑皮要真正盖住巩膜穹顶的边缘并压到眶缘，
      // 否则穹顶的边界会在睑皮外侧露出一道弧。
      spread: [0.66, 0.78],
      puff: 0.010, lip: 0.005, crease: 0.008, creaseAt: 0.34, ripple: 0.0018,
      rings: 34, segments: 144, axes: EYE_AXES,
      pigmentation: (t: number, angle: number) => {
        // 睑缘：前 12% 从深褐眼线过渡到皮肤色。旧版只有 2%，睑缘几乎看不见，
        // 眼球像直接贴在脸上；现在有一道清晰的湿边眼线把眼裂"收"住。
        const edge = THREE.MathUtils.smoothstep(t, 0.01, 0.12);
        // 睑皮的颜色必须**直接从眼睛所在的骨面采样**：
        // 旧版按局部环形坐标伪造一个位置去取色，取到的是额头/鼻梁的颜色，
        // 于是眼睑成了脸上一块颜色不对的"棕色补丁"（正面看最明显）。
        // 眼睑相对眼球从眼裂向外扩约一个球半径，所以实际骨面位置在
        // (eye 中心 + 球面点的朝向 × 眼球尺寸) 附近；t 越大越靠眶缘。
        const radial = 0.42 + t * 0.34;
        const tx = Math.cos(angle) * radial * 0.62;
        const ty = Math.sin(angle) * radial * 0.5;
        const skinTone = dragonSkinPigment(completed, s * (0.66 + tx), 0.7 + ty, 0.3 - t * 0.2);
        // 眼睑只比骨面略暗一档（0.9 左右）：眶内阴影落在睑皮上，但它仍然是
        // 脸的一部分。压得太狠会变成一块深褐补丁，与周围的浅金骨面脱节。
        skinTone.multiplyScalar(0.88 + 0.1 * t);
        // 上睑外侧偏暗（眉下阴影），下睑略亮
        skinTone.multiplyScalar(0.94 + 0.06 * Math.sin(angle));
        // 上褶沟里压一档深色（阴影落在褶线上，不是画上去的一条线）
        skinTone.multiplyScalar(1 - 0.26 * THREE.MathUtils.smoothstep(Math.sin(angle), -0.1, 0.5)
          * Math.exp(-Math.pow((t - 0.3) / 0.09, 2)));
        // 外缘（眶缘）再压暗：眼睑与颅骨之间有一圈过渡而不是一块亮肉
        skinTone.multiplyScalar(1 - 0.3 * THREE.MathUtils.smoothstep(t, 0.7, 1.0));
        const c = new THREE.Color(completed ? '#0d241c' : '#160b02');
        c.lerp(skinTone, edge);
        return c;
      },
    });
    const lidMesh = mesh(lidGeo, lidMat, 'eyelid-patch', eye);
    lidMesh.renderOrder = 4;
    // 睑缘湿边：上下睑中段各一条贴着眼裂轮廓的冷白反光（泪膜），
    // 只在眼裂最上/最下沿，不绕成白圈，也不在眼角发亮。
    for (const [arc, name] of [
      [[0.7, Math.PI - 0.7], 'tear-film-upper'],
      [[Math.PI + 0.7, Math.PI * 2 - 0.7], 'tear-film-lower'],
    ] as [[number, number], string][]) {
      const wetLine = mesh(
        eyeWetLineGeometry({ aperture: EYE_APERTURE, skew: EYE_SKEW, scale: 1.0, lift: 0.005, segments: 96, arc }),
        wetLineMat, name, eye,
      );
      wetLine.castShadow = false;
      wetLine.renderOrder = 7;
    }

    // 泪管：内眼角一个小凹点（湿点），紧贴睑缘、不浮在眼球前面
    const tearDuct = ellipsoid('tear-duct', [0, 0, 0], [0.004, 0.0035, 0.002], lashLineMat, eye);
    const ductPos = eyeAperturePoint(Math.PI * 0.96, 0.92, EYE_APERTURE, EYE_SKEW);
    tearDuct.position.copy(ductPos).addScaledVector(eyeSurfaceNormal(ductPos, EYE_AXES), -0.006);
    tearDuct.rotation.y = -s * 0.5;
    tearDuct.scale.set(0.005, 0.004, 0.003);

    // 眶环彻底删掉：眼睑外沿现在直接铺到眶缘、埋进颅骨（spread 收到 0.72），
    // 再套一圈圆环就是"护目镜"——之前正面看眼睛外面那圈橙色宽带正是它。
    // 泪骨突：眼眶下缘一块外凸的骨片，眼球下方"被骨头托住"。
    // 它必须落在**下睑以外**：旧版写在局部 y=-0.23、z≈0，那个位置接近虹膜
    // 前表面，正交投影下就是一条竖着穿过角膜的亮带（近景里最扎眼的一处）。
    // 现在下移到 -0.34 并后收 z=-0.06，只在下眼睑下缘露一窄条。
    const tearBone = ellipsoid('tear-bone', [0, -0.34, -0.06], [0.1, 0.022, 0.028], skin, eye);
    tearBone.rotation.z = s * 0.18;
    // 外眼角向上挑起的"眼尾弧"：一条从外眼角沿上眼缘甩向眉侧的皮肉脊，
    // 这是龙相凶不凶的关键——眼角上扬，眼睛才不是圆眼。
    const tailStart = eyeAperturePoint(0.06, 1.12, EYE_APERTURE, EYE_SKEW);
    // 眼尾弧只是一小段贴在睑面的窄脊（长度收到旧版的 40%），
    // 它只在眼角处把眼形挑起，不再甩成一条横贯眉侧的深色长线。
    strand('outer-eye-lift', [
      [tailStart.x, tailStart.y, tailStart.z],
      [tailStart.x + 0.02, tailStart.y + 0.02, tailStart.z - 0.025],
      [tailStart.x + 0.025, tailStart.y + 0.05, tailStart.z - 0.06],
    ], 0.0055, skin, eye);
    strand('eye-tail-lash', [
      [tailStart.x + 0.008, tailStart.y + 0.012, tailStart.z - 0.01],
      [tailStart.x + 0.038, tailStart.y + 0.04, tailStart.z - 0.05],
      [tailStart.x + 0.07, tailStart.y + 0.03, tailStart.z - 0.1],
    ], 0.004, eyelash, eye, 18, 5);
    // 上睑睫毛：从睑缘外侧出发，短促地朝外上方挑——不横跨虹膜，
    // 只是睑缘上一圈细密的毛边（爬行类的睫毛本身就很短）。
    for (let i = 0; i < 9; i++) {
      const u = i / 8;
      const theta = Math.PI * (0.22 + u * 0.56);
      const p = eyeAperturePoint(theta, 1.16, EYE_APERTURE, EYE_SKEW);
      // 睫毛贴着睑面朝外上方倒伏，而不是从睑缘竖直向外长成一道"栅栏"。
      const len = 0.010 + 0.004 * Math.sin(Math.PI * u);
      strand('upper-lash', [
        [p.x, p.y, p.z],
        [p.x + 0.0015, p.y + len * 0.5, p.z - len * 0.2],
        [p.x + 0.004 + u * 0.004, p.y + len, p.z - len * 0.45],
      ], 0.0012 + u * 0.0003, eyelash, eye, 8, 4);
    }
    // 下睑边缘几根很短的毛，让下眼缘不是一条光板塑料边
    for (let i = 0; i < 6; i++) {
      const u = i / 5;
      const theta = Math.PI * (1.16 + u * 0.68);
      const p = eyeAperturePoint(theta, 1.14, EYE_APERTURE, EYE_SKEW);
      strand('lower-lash', [
        [p.x, p.y, p.z],
        [p.x + 0.001, p.y - 0.01, p.z - 0.002],
        [p.x + 0.003, p.y - 0.019, p.z - 0.004],
      ], 0.0012, eyelash, eye, 8, 4);
    }
    // 鼻孔：**斜缝**而不是圆洞。两个圆洞是猪、圆洞正面看还像鼻环；
    // 龙的鼻孔是向斜上方开的窄缝，外侧有翻起的鼻翼边。
    // 内壁要暗且缩进骨面里：亮色椭圆坑在金色吻部上会读成另一对小眼睛。
    // 内壁暗面跟着收小的鼻孔走：比洞口再小一档，贴在缝底。
    const nostril = ellipsoid('nostril-depth', [s * 0.245, 0.02, 1.00], [0.030, 0.011, 0.038], nostrilDepth);
    nostril.rotation.z = s * 0.72;
    nostril.rotation.x = -0.45;
    // 鼻翼边：与皮肤同色的窄褶，只在洞沿外翻一圈，不highlight成"眼圈"
    strand('nostril-rim', [[s * 0.17, -0.02, 1.06], [s * 0.24, 0.035, 1.03], [s * 0.35, 0.03, 1.00], [s * 0.39, -0.02, 0.97]], 0.013, skin);
    // 鼻脊（只画一次，放在 s=-1 分支外）
    for (let j = 0; j < 3; j++) {
      strand('muzzle-wrinkle', [[s * (0.23 + j * 0.08), 0.03, 0.94 - j * 0.08], [s * (0.30 + j * 0.08), 0.10, 0.91 - j * 0.08], [s * (0.35 + j * 0.08), 0.11, 0.83 - j * 0.08]], 0.010, crease);
    }
  }

  // Small recessed follicle pores follow the muzzle surface, not a painted decal.
  const pores = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), crease, 18);
  pores.name = 'muzzle-follicle-pores';
  const poreTransform = new THREE.Object3D();
  let poreIndex = 0;
  for (const s of [-1, 1]) for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    const p = new THREE.Vector3(s * (0.16 + col * 0.09), -0.05 - row * 0.055, 1.22);
    for (let step = 0; step < 50; step++) {
      const distance = dragonSkullField(p.x, p.y, p.z);
      if (distance < 0.001) break;
      p.z -= Math.max(0.001, distance * 0.7);
    }
    const normal = fieldNormal(dragonSkullField, p);
    poreTransform.position.copy(p).addScaledVector(normal, 0.001);
    poreTransform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    poreTransform.scale.set(0.009, 0.006, 0.0012);
    poreTransform.updateMatrix(); pores.setMatrixAt(poreIndex++, poreTransform.matrix);
  }
  head.add(pores);

  // 下颌：一块独立的放样骨（jawField），在上唇线下方张开约 12°。
  // 它自己就是"下唇 + 下巴"的完整体量，不再是贴在上颌的一层壳。
  const jaw = new THREE.Group();
  jaw.name = 'breathing-jaw';
  head.add(jaw);
  sculpt(jawField, [-0.42, -0.90, 0.46], [0.42, -0.42, 1.22], 72, 'lower-jaw', jaw, c => {
    // 下颌底面比上颌暗一档、略偏红，迎面光读成阴影里的下唇
    c.lerp(new THREE.Color(palette.flank).multiplyScalar(0.72), 0.55);
  });
  // 口腔：上下颌之间的一团暗腔，正面透过嘴缝看进去是黑的（不是透出背景）
  const mouthCavity = ellipsoid('mouth-cavity', [0, -0.46, 0.86], [0.27, 0.15, 0.26],
    new THREE.MeshStandardMaterial({ color: new THREE.Color(palette.oral), roughness: 0.95, metalness: 0 }), head);
  materials.push(mouthCavity.material as THREE.Material);
  // 舌头：暗红的一小块，只在下颌内侧露一点
  ellipsoid('tongue', [0, -0.58, 0.86], [0.19, 0.045, 0.19], material(palette.tongue, 0.8, 0));
  for (const s of [-1, 1]) {
    // 口缝线：沿颅骨唇缘的一根细管，从口角一直走到吻端并跨过中线。
    // 顶点色只在侧视时读得出来；正面看吻端是一颗圆球，缝被挤在轮廓边缘。
    // 所以在唇缘上再叠一条**细的**几何线（半径 0.011，半埋进骨面），
    // 正面、侧面、低角度都能看到一道连续的嘴线。
    const seamPts: Point[] = [];
    for (let zz = 1.06; zz >= 0.56; zz -= 0.035) {
      const p = mouthProfileAt(zz);
      const x = p.halfWidth * 0.99;
      seamPts.push([s * x, skullRimAt(x, zz) + 0.004, zz]);
    }
    strand('mouth-seam', seamPts, 0.010, crease, head, 48, 6);
    // 下唇脊：沿下颌上缘的一道圆润唇边，把"下颌上沿"从一条硬边
    // 读成一片有厚度的唇。它是龙的嘴最容易辨认的一笔。
    const lipPts: Point[] = [];
    for (let zz = 1.06; zz >= 0.58; zz -= 0.035) {
      const x = JAW_HALF_WIDTH(Math.min(Math.max(zz, JAW_Z0), JAW_Z1)) * 0.92;
      lipPts.push([s * x, JAW_TOP(Math.min(Math.max(zz, JAW_Z0), JAW_Z1)) + 0.016, zz]);
    }
    strand('lower-lip-rim', lipPts, 0.017, skin, head, 48, 7);
    // 闭着嘴的龙，嘴里只需要露出**两颗獠牙**：从上颌口角处向下探出唇外的一截，
    // 这是中国龙最有辨识度的表情。旧版两侧各 9 颗小牙 + 9 颗下牙 + 上牙龈 +
    // 下牙龈排成两列，从侧面看就是"嘴缝里露出一排白珠子"，反而读不懂。
    const p = mouthProfileAt(0.84);
    const x = s * (p.halfWidth * 0.94);
    // 獠牙从上唇缘向下探出唇外，这是中国龙最有辨识度的一笔
    strand('upper-canine', [
      [x, p.bottom + 0.02, 0.84],
      [x * 1.02, p.bottom - 0.11, 0.81],
      [x * 0.96, p.bottom - 0.22, 0.77],
    ], 0.038, tooth, head, 16, 8);
    ellipsoid('canine-root', [x, p.bottom + 0.01, 0.84], [0.035, 0.015, 0.029], gum);
    // 吻端的两颗小门齿：只露一丁点尖端，藏在唇缝里
    const mi = mouthProfileAt(1.02);
    strand('incisor', [
      [s * mi.halfWidth * 0.55, mi.bottom - 0.004, 1.02],
      [s * mi.halfWidth * 0.5, mi.bottom - 0.018, 1.02],
      [s * mi.halfWidth * 0.46, mi.bottom - 0.03, 1.015],
    ], 0.007, tooth, head, 10, 6);
  }

  // 头鳞：只长在**颅顶与颊侧**，骨面正面（额头、鼻梁、吻部、眼眶周围）一律留光皮。
  // 之前在整张脸上铺 900+ 片 6px 的小鳞，远看就是一张豹皮——这是"越迭代越丑"
  // 最直接的原因：每加一层细节就多一层高频噪点，而五官反而被淹没。
  // 龙的脸是有骨相的皮革，鳞甲集中在头冠和腮部，像一条"鳞线"从后脑收向前额。
  const scaleGeo = scaleGeometry(completed);

  const transforms: THREE.Matrix4[] = [];
  const scaleColors: THREE.Color[] = [];
  const dummy = new THREE.Object3D();
  const addScale = (origin: THREE.Vector3, direction: THREE.Vector3, size: number, seed: number) => {
    const p = origin.clone();
    let hit = false;
    for (let i = 0; i < 110; i++) {
      const distance = dragonSkullField(p.x, p.y, p.z);
      if (distance < 0.001) { hit = true; break; }
      p.addScaledVector(direction, Math.max(0.003, distance * 0.65));
      if (p.distanceToSquared(origin) > 20) break;
    }
    if (!hit) return;
    const z = p.z;
    // 鳞区：颅顶后部（z < 0.34）与腮/太阳穴（|x| > 0.52），眼睛周围留空
    const crown = z < 0.26 ? 1 : 0;
    const cheek = Math.abs(p.x) > 0.58 && z < 0.12 && p.y > 0.30 ? 1 : 0;
    if (!crown && !cheek) return;
    if (Math.abs(p.y - EYE_SITE.y) < 0.38 && Math.abs(p.x) > 0.18 && z > 0.10 && z < 0.92) return;
    if (p.y < -0.10 || z < -0.72) return;
    const normal = fieldNormal(dragonSkullField, p);
    dummy.position.copy(p).addScaledVector(normal, 0.004);
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    dummy.rotateZ(Math.sin(seed * 9.13) * 0.18);
    // 鳞片放大一档：页面尺度上必须读成"一片片甲"，而不是像素噪点
    const big = size * 1.45;
    dummy.scale.set(big, big * 1.12, big * 0.28);
    dummy.updateMatrix();
    transforms.push(dummy.matrix.clone());
    const crownWeight = THREE.MathUtils.smoothstep(z, 0.34, -0.5) * 0.9;
    const cheekWeight = THREE.MathUtils.smoothstep(Math.abs(p.x), 0.50, 0.76) * 0.8;
    // 鳞色只用**一条琥珀明度带**：之前掺玉青/赤红碎色，页面尺度上看是
    // 满脸地衣斑。鳞片靠凹凸与明暗读出结构，不靠色块。
    const base = new THREE.Color(palette.scales).lerp(new THREE.Color(palette.skinDeep), 0.30 + 0.22 * Math.max(crownWeight, cheekWeight));
    base.multiplyScalar(0.86 + 0.14 * Math.sin(seed * 1.7));
    scaleColors.push(base);
  };
  // 只有顶面与两侧排鳞
  for (let row = 0; row < 13; row++) for (let col = 0; col < 16; col++) {
    const x = -0.78 + col * 0.104 + (row % 2) * 0.052;
    const y = 0.30 + row * 0.088;
    addScale(new THREE.Vector3(x, y, 2.2), new THREE.Vector3(0, 0, -1), 0.080 + row * 0.0008, row * 23 + col);
  }
  for (const sSign of [-1, 1]) for (let row = 0; row < 12; row++) for (let col = 0; col < 12; col++) {
    const y = 0.20 + row * 0.092;
    const z = -0.62 + col * 0.115 + (row % 2) * 0.058;
    addScale(new THREE.Vector3(sSign * 2, y, z), new THREE.Vector3(-sSign, 0, 0), 0.078, row * 47 + col);
  }
  const scales = new THREE.InstancedMesh(scaleGeo, scaleMat, transforms.length);
  scales.name = 'anatomical-scales';
  transforms.forEach((matrix, i) => { scales.setMatrixAt(i, matrix); scales.setColorAt(i, scaleColors[i]); });
  scales.castShadow = false;
  scales.receiveShadow = true;
  head.add(scales);

  const neckScales = new THREE.InstancedMesh(scaleGeo, scaleMat, 720);
  neckScales.name = 'neck-scales';
  for (let row = 0; row < 40; row++) for (let col = 0; col < 18; col++) {
    const t = 0.12 + row / 40 * 0.84;
    const center = neckCurve.getPointAt(t);
    const radius = 0.23 + 0.41 * Math.pow(t, 1.3);
    const angle = (col / 18 + (row % 2) / 36) * Math.PI * 2;
    const normal = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    dummy.position.copy(center).addScaledVector(normal, radius);
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    dummy.scale.set(0.05 + t * 0.025, 0.075, 0.025);
    dummy.updateMatrix();
    neckScales.setMatrixAt(row * 18 + col, dummy.matrix);
    neckScales.setColorAt(row * 18 + col, dragonScalePigment(completed, 0.12, row * 18 + col));
  }
  neckScales.castShadow = false;
  neckScales.receiveShadow = true;
  root.add(neckScales);
  // 整龙模式：头自带的那截颈会与身体曲线在颈部重叠，所以只保留头本体
  // （颈由整龙模型的"尾-身-颈"一体曲线负责，不重复画）。
  if (options.includeNeck === false) {
    root.children.forEach(obj => { if (obj !== head) obj.visible = false; });
  }

  // Flowing mane: curved, irregular locks with fine cylindrical hair filaments.
  const maneLocks: { obj: THREE.Mesh; phase: number }[] = [];
  const hairBatches: THREE.BufferGeometry[][] = [[], []];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 23; i++) {
      const y = 1.26 - i * 0.079 + Math.sin(i * 4.7) * 0.032;
      const spread = 1.06 + Math.sin(i * 1.73) * 0.2;
      const pts: Point[] = [[s * 0.52, y, -0.24], [s * (spread * 0.86), y - 0.09, -0.56], [s * (spread * 0.86 + 0.16), y + 0.04 + Math.sin(i) * 0.09, -0.94], [s * (spread * 0.86 + 0.12), y + 0.32 + Math.sin(i * 2.7) * 0.2, -1.36 - Math.sin(i) * 0.13]];
      const lock = strand(`mane-${s}-${i}`, pts, 0.062 + (i % 3) * 0.009, maneGradient);
      // 鬃毛三层渐变：发根深朱红 → 中段橙红 → 发梢金；
      // 再加一条沿长度跑的金色高光细丝（头发反光），整把鬃毛有光泽层次。
      paintTubeGradient(lock.geometry, 40, 10, new THREE.Color(palette.mane), new THREE.Color(palette.maneLight), new THREE.Color(palette.maneTip));
      maneLocks.push({ obj: lock, phase: i * 0.6 + s });
      // 每束鬃毛加一根沿上缘跑的金色高光丝，像被光照亮的发丝
      const glint = taperedTube(pts.map(([x, py, z]) => [x + s * 0.006, py + 0.052, z + 0.02]), 0.007, 30, 5);
      paintTubeGradient(glint, 30, 5, new THREE.Color(palette.maneLight), new THREE.Color(palette.maneTip), new THREE.Color(palette.highlight));
      hairBatches[0].push(glint);
      for (let j = 0; j < 5; j++) {
        const offset = (j - 2) * 0.022;
        const hair = taperedTube(pts.map(([x, py, z]) => [x + s * 0.018, py + offset, z + 0.065]), 0.009 + (j % 2) * 0.003, 30, 6);
        paintTubeGradient(hair, 30, 6, new THREE.Color(palette.mane), new THREE.Color(palette.maneLight), new THREE.Color(palette.maneTip));
        hairBatches[j % 2].push(hair);
      }
    }
  }
  hairBatches.forEach((batch, i) => {
    const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
    for (const geometry of batch) {
      const offset = positions.length / 3;
      positions.push(...Array.from(geometry.getAttribute('position').array));
      normals.push(...Array.from(geometry.getAttribute('normal').array));
      colors.push(...Array.from(geometry.getAttribute('color').array));
      indices.push(...Array.from(geometry.index!.array).map(index => index + offset));
      geometry.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    merged.setIndex(indices);
    const hair = mesh(merged, maneGradient, 'mane-hair-batch');
    hair.castShadow = false;
    hair.receiveShadow = false;
  });
  for (const s of [-1, 1]) {
    // 耳廓必须**长在颅骨上**：旧版中心在 x=0.89，而该高度的骨面只到 0.66，
    // 于是耳朵整只浮在头侧外，加上内耳是一块前凸的玉青椭球，
    // 近景就读成"贴在脸上的两片绿叶"。现在把耳廓往里埋到 0.76（与骨面重叠），
    // 内耳缩小、后移进耳廓内部，只露出一圈窄的玉色耳窝。
    const ear = ellipsoid('ear-cartilage', [s * 0.62, 0.74, -0.30], [0.15, 0.24, 0.12], skin);
    ear.rotation.z = -s * 0.55;
    const inner = ellipsoid('ear-interior', [s * 0.68, 0.76, -0.36], [0.05, 0.13, 0.03], jade);
    inner.rotation.z = -s * 0.55;
    strand('temple-colour-ridge', [[s * 0.70, 0.45, 0.05], [s * 0.76, 0.10, 0.08], [s * 0.70, -0.12, 0.04]], 0.030, accent);
    strand('cheek-fold-highlight', [[s * 0.60, 0.02, 0.50], [s * 0.65, -0.10, 0.40], [s * 0.58, -0.18, 0.32]], 0.012, crease);
  }

  // 额顶冠鬃：两列从额骨中线长出来、向后脑翻起的火焰形鬃片（中缝两侧各一列）。
  // 旧版是单列竖直细管，正面看就是"额顶插着一根白刺"。现在：
  //   - 左右各一列、根部埋进额骨（起点取在颅顶表面附近，不是悬空）；
  //   - 长度中间长、两侧短，一路向脑后倒伏，形成一道"鬃冠"；
  //   - 颜色走鬃毛的朱红 → 橙金 → 金梢梯度。
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const spread = 1 - i / 4;
      const length = 0.22 + spread * 0.26;
      const rootX = side * (0.07 + i * 0.04);
      const pts: Point[] = [
        [rootX, 1.22 - i * 0.06, -0.02 - i * 0.14],
        [rootX + side * 0.05, 1.44 + length * 0.16, -0.24 - i * 0.15],
        [rootX + side * 0.09, 1.50 + length * 0.3, -0.42 - i * 0.14],
        [rootX + side * 0.11, 1.46 + length * 0.42, -0.58 - i * 0.12],
      ];
      const crestLock = strand('crown-crest', pts, 0.048 + spread * 0.03, maneGradient, head, 30, 8);
      // 冠鬃走**深朱红 → 赤橙**，不用亮金梢：额顶上金色小尖会读成"第二对龙角"。
      paintTubeGradient(crestLock.geometry, 30, 8, new THREE.Color(palette.mane), new THREE.Color(palette.crest), new THREE.Color(palette.crestLight), 0.18);
    }
  }

  //
  // 龙须：这一版按"活须"来做，而不是几根从脸上伸出去的红管。
  //   1) 主须走一条**S 形长弧 + 收梢回勾**的曲线，末端卷成小钩，像被风带起来的须；
  //   2) 每根主须再分三丝（内侧、外侧、后背各一根细丝），末端是"分叉的须梢"；
  //   3) 主须近梢沿身侧再挂一排**须刺**（细短毛），从远看是带着毛边的软须；
  //   4) 颜色是沿长度三段渐变（朱红 → 橙金 → 亮金），并要求圆周方向有明暗；
  //   5) 动画叠加三层频率：整体缓摆 + 中层波动 + 梢部抽动，越往梢振幅越大。
  const whiskers: { mesh: THREE.Mesh; rest: Float32Array; phase: number; segments: number; sides: number }[] = [];
  type WhiskerTint = [string, string, string];
  const addWhisker = (
    name: string, pts: Point[], radius: number, phase: number,
    parent: THREE.Object3D = head,
    tint: WhiskerTint = [palette.mane, palette.maneLight, palette.maneTip],
    segments = 64, sides = 8
  ) => {
    const obj = strand(name, pts, radius, maneLight, parent, segments, sides);
    paintTubeGradient(obj.geometry, segments, sides, new THREE.Color(tint[0]), new THREE.Color(tint[1]), new THREE.Color(tint[2]), 0.22);
    obj.frustumCulled = false;
    const attr = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.setUsage(THREE.DynamicDrawUsage);
    whiskers.push({ mesh: obj, rest: new Float32Array(attr.array), phase, segments, sides });
    return obj;
  };
  // 三套须色：上须朱红→橙金、中须铜红→金梢、下颌须深红→橙。
  // 同一张脸上三种红铜梯度，龙须不再是几根一模一样的红管。
  const whiskerTint: WhiskerTint = [palette.mane, palette.maneLight, palette.maneTip];
  const copperTint: WhiskerTint = [palette.crest, palette.crestLight, palette.crestTip];
  const beardTint: WhiskerTint = [palette.mane, palette.crestLight, palette.maneTip];
  const glintTint: WhiskerTint = [palette.maneLight, palette.maneTip, palette.highlight];
  for (const s of [-1, 1]) {
    ellipsoid('whisker-follicle', [s * 0.48, -0.08, 1.7], [0.09, 0.075, 0.09], skin);
    // 须囊：须根处一圈湿润黏膜褶，龙须是"从肉里长出来"的，不是插进脸颊的红管
    const whiskerRoot = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.017, 8, 20), mucosa);
    whiskerRoot.name = 'whisker-root';
    whiskerRoot.position.set(s * 0.5, -0.055, 1.735);
    whiskerRoot.rotation.y = s * 1.15;
    whiskerRoot.rotation.z = s * 0.25;
    head.add(whiskerRoot);
    // 须根处的一小撮茸毛：龙须不是凭空插在脸上
    for (let i = 0; i < 4; i++) {
      const a = i * 0.7 + 0.4;
      addWhisker('whisker-root-down', [
        [s * 0.34, -0.16, 1.06],
        [s * (0.5 + Math.cos(a) * 0.07), -0.07 + Math.sin(a) * 0.05, 1.72 + Math.cos(a) * 0.05],
        [s * (0.51 + Math.cos(a) * 0.1), -0.06 + Math.sin(a) * 0.09, 1.73 + Math.cos(a) * 0.09],
      ], 0.006, i * 0.4, head, whiskerTint, 16, 5);
    }
    // 主须：S 形长弧 + 梢端回勾成卷。
    // 曲线用**解析式**生成而不是手工四个点：须身由一道道正弦行波叠出来的，
    // 每一段的朝向都在缓慢改变，因此停下来的时候也像"被风托着"，
    // 而不是几根直线折成的红棍。梢端最后卷成一个小环，是活的须。
    const mainCurve = (u: number): Point => {
      // x 从须根 (0.48) 一路向外伸展到约 2.45，后半程开始回收
      const out = 0.48 + Math.sin(Math.min(1, u * 1.35) * Math.PI * 0.5) * 1.95
        - Math.pow(Math.max(0, u - 0.72) / 0.28, 2) * 0.34;
      const lift = Math.sin(u * Math.PI * 1.15) * 0.34 - u * 0.55
        - Math.pow(Math.max(0, u - 0.8) / 0.2, 2) * 0.5;
      const sag = Math.max(0, u - 0.62) / 0.38;
      const curl = sag * sag * 0.62;
      return [
        s * (out - curl * 0.7),
        -0.06 + lift + curl * 0.52,
        1.72 + Math.sin(u * Math.PI * 0.85) * 0.32 - u * 0.42 + curl * 0.5,
      ].map(v => Number(v.toFixed(4))) as Point;
    };
    const main: Point[] = [];
    for (let i = 0; i <= 13; i++) main.push(mainCurve(i / 13));
    addWhisker(s < 0 ? 'whisker-near' : 'whisker-far', main, 0.034, s === -1 ? 0 : 1.8, head, whiskerTint, 88, 9);
    // 在须身的任意参数位置取点（用于分叉、须刺、卷梢），保证它们真的长在须上
    const at = (u: number): Point => mainCurve(u);
    // 须梢分岔：主须在 0.62 / 0.8 处各分出细丝，末梢继续弯向不同方向，
    // 三根须梢因此各自卷成不同弧度，而不是三根平行红管。
    const fork = (from: number, end: number, bend: number, radius: number, tint: WhiskerTint, phase: number) => {
      const pts: Point[] = [];
      for (let i = 0; i <= 6; i++) {
        const u = from + (end - from) * i / 6;
        const base = at(u);
        const w = i / 6;
        pts.push([base[0] + s * bend * w, base[1] - bend * 0.42 * w * w, base[2] - bend * 0.5 * w]);
      }
      addWhisker('whisker-fork', pts, radius, phase, head, tint, 40, 6);
    };
    fork(0.6, 0.78, 0.3, 0.011, whiskerTint, 1.1 + s);
    fork(0.72, 0.9, 0.42, 0.009, copperTint, 2.7 + s);
    fork(0.8, 0.96, 0.26, 0.0075, glintTint, 4.2 - s);
    // 须刺：主须前半段沿外侧挂的一排细短毛，远看是带毛边的软须
    for (let i = 0; i < 9; i++) {
      const u = 0.18 + i * 0.07;
      const base = at(u);
      const length = 0.2 - i * 0.011;
      addWhisker('whisker-barb', [
        base,
        [base[0] + s * length * 0.4, base[1] + length * 0.5, base[2] - length * 0.25],
        [base[0] + s * length * 0.62, base[1] + length * 0.78, base[2] - length * 0.58],
      ], 0.0052, i * 0.9 + s, head, whiskerTint, 14, 4);
    }
    // 中须：位于上下须之间，更细、偏铜色，正面看有层次
    addWhisker('whisker-mid', [
      [s * 0.40, -0.24, 1.06], [s * 1.00, -0.24, 1.24], [s * 1.56, -0.46, 1.10],
      [s * 1.94, -0.86, 0.78], [s * 2.02, -1.14, 0.52], [s * 1.88, -1.22, 0.38],
    ], 0.013, 2.4 - s, head, copperTint, 56, 7);
    // 下须
    addWhisker('whisker-lower', [
      [s * 0.5, -0.17, 1.57], [s * 1.08, -0.32, 1.82], [s * 1.6, -0.6, 1.64],
      [s * 1.86, -1.0, 1.36], [s * 1.78, -1.22, 1.16],
    ], 0.019, 3 + s, head, copperTint, 52, 7);
    // 颊须：从下颌角向后甩的一根长须，侧面看把头部轮廓拖长
    addWhisker('whisker-cheek', [
      [s * 0.52, -0.3, 1.2], [s * 0.86, -0.46, 0.72], [s * 1.02, -0.82, 0.2],
      [s * 0.94, -1.16, -0.3], [s * 0.76, -1.3, -0.62],
    ], 0.016, 5.1 + s, head, beardTint, 56, 7);
    for (let i = 0; i < 6; i++) {
      const x = s * (0.07 + i * 0.075);
      const len = 0.72 + (i % 3) * 0.14;
      const wob = Math.sin(i * 1.9) * 0.12;
      addWhisker(`beard-${s}-${i}`, [
        [x, -0.62, 1.10 - i * 0.07],
        [x * 1.18, -0.86, 1.14 - i * 0.06],
        [x * 1.42, -1.12 - len * 0.22, 0.96 - i * 0.05],
        [x * 1.5 + wob, -1.32 - len * 0.36, 0.76 - i * 0.04],
        [x * 1.34 + wob, -1.46 - len * 0.45, 0.60 - i * 0.03],
      ], 0.016 - i * 0.001, i * 0.7, jaw, beardTint, 44, 6);
    }
    // 颌下一撮向前的短须，收住整片胡须的下缘
    for (let i = 0; i < 3; i++) {
      addWhisker(`beard-centre-${s}-${i}`, [
        [s * 0.04, -0.36, 1.62 - i * 0.06], [s * 0.1, -0.66, 1.78 - i * 0.08],
        [s * 0.14, -1.0, 1.7 - i * 0.06], [s * 0.12, -1.16, 1.5 - i * 0.05],
      ], 0.011, i * 1.3 + s, jaw, beardTint, 32, 5);
    }
    // 眼睑上方的第二条深色弧线来自「眼尾弧」：它从外眼角一路甩向眉侧，
    // 底端贴在眼眶外，整条是一根 skin 材质的细管，在暖光下必然暗于骨面，
    // 远看就是一道"画上去"的眉。改成从眼角内侧起笔、贴着上睑外侧走，
    // 并且缩短——它只负责把眼角挑起来，不该横贯到眉骨。
    // 眉梢短毛：把眉骨管端收进一撮火焰眉，正面看不到"悬空的管口"
    for (let j = 0; j < 3; j++) {
      const tuft = strand('brow-tuft', [
        [s * (1.02 + j * 0.03), 1.0 + j * 0.02, 0.06 - j * 0.03],
        [s * (1.12 + j * 0.04), 1.13 + j * 0.03, -0.11 - j * 0.04],
        [s * (1.14 + j * 0.06), 1.27 + j * 0.02, -0.29 - j * 0.06],
        [s * (1.08 + j * 0.08), 1.39 + j * 0.01, -0.45 - j * 0.08],
      ], 0.020 - j * 0.004, maneLight, head, 24, 6);
      paintTubeGradient(tuft.geometry, 24, 6, new THREE.Color(palette.crest), new THREE.Color(palette.crestLight), new THREE.Color(palette.crestTip));
    }
  }

  let disposed = false;
  const update = (seconds: number, gaze = { x: 0, y: 0 }) => {
    if (disposed) return;
    head.rotation.y = options.includeNeck === false ? 0 : Math.sin(seconds * 0.37) * 0.045;
    head.rotation.x = options.includeNeck === false ? 0 : Math.sin(seconds * 0.9) * 0.013;
    gazeGroups.forEach(group => {
      group.position.x = THREE.MathUtils.clamp(gaze.x, -0.045, 0.045);
      group.position.y = THREE.MathUtils.clamp(gaze.y, -0.035, 0.035);
    });
    jaw.rotation.x = Math.sin(seconds * 1.15) * 0.012;
    const blink = seconds % 6.8;
    const closure = blink > 5.9 && blink < 6.12 ? Math.sin((blink - 5.9) / 0.22 * Math.PI) : 0;
    eyes.forEach(eye => { eye.scale.y = 0.94 * (1 - closure * 0.92); });
    maneLocks.forEach(({ obj, phase }) => { obj.rotation.y = Math.sin(seconds * 1.2 + phase) * 0.012; });
    for (const w of whiskers) {
      const attr = w.mesh.geometry.getAttribute('position');
      for (let i = 0; i <= w.segments; i++) {
        const t = i / w.segments;
        // 三层运动叠加：越往梢权重越大。
        //   - 0.11 的整根缓摆（低频、全场同相，像被气流带着走）
        //   - 0.05 的中段波（沿长度行进的慢波，让须身有起伏）
        //   - 0.018 的梢部抽动（高频短促，只有最后两三成可见）
        const weight = Math.pow(t, 2.1);
        const slow = Math.sin(seconds * 0.9 - t * 2.6 + w.phase);
        const wave = Math.sin(seconds * 1.8 - t * 4.6 + w.phase);
        const flick = Math.sin(seconds * 3.4 - t * 9.0 + w.phase) * Math.pow(Math.max(0, t - 0.55) / 0.45, 2);
        const dy = weight * (0.15 * slow + 0.05 * wave + 0.034 * flick);
        const dz = weight * (0.11 * wave + 0.03 * flick);
        const dx = weight * 0.035 * Math.sin(seconds * 1.1 - t * 3.2 + w.phase * 1.7);
        for (let j = 0; j <= w.sides; j++) {
          const n = (i * (w.sides + 1) + j) * 3;
          attr.setXYZ(n / 3, w.rest[n] + dx, w.rest[n + 1] + dy, w.rest[n + 2] + dz);
        }
      }
      attr.needsUpdate = true;
      w.mesh.geometry.computeVertexNormals();
    }
  };
  return {
    root, update,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<THREE.BufferGeometry>();
      root.traverse(obj => {
        const renderable = obj as THREE.Mesh;
        if (renderable.geometry) geometries.add(renderable.geometry);
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
      });
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
    },
  };
}
