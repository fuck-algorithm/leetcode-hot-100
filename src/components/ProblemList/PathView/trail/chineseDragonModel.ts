import * as THREE from 'three';
import { dragonPalette, dragonScalePigment, dragonScaleVertexColor, dragonSkinPigment } from './dragonPalette';
import { ellipsoidDistance, fieldNormal, sculptSurface, smoothUnion, SculptField } from './dragonSculpt';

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

/** Fused cranium, brow, cheek and muzzle, with excavated eye sockets/nostrils. */
export const dragonSkullField: SculptField = (x, y, z) => {
  const e = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) =>
    ellipsoidDistance(x, y, z, cx, cy, cz, rx, ry, rz);
  let d = e(0, 0.68, -0.08, 0.82, 0.92, 0.77);
  d = smoothUnion(d, e(0, 0.22, 0.62, 0.51, 0.51, 0.78), 0.27);
  d = smoothUnion(d, e(0, -0.02, 1.17, 0.56, 0.31, 0.78), 0.22);
  d = smoothUnion(d, e(0, 0.09, 1.73, 0.62, 0.28, 0.3), 0.16);
  for (const side of [-1, 1]) {
    d = smoothUnion(d, e(side * 0.65, 0.14, 0.25, 0.36, 0.48, 0.49), 0.23);
    d = smoothUnion(d, e(side * 0.59, 0.92, 0.54, 0.4, 0.21, 0.34), 0.18);
    d = smoothUnion(d, e(side * 0.47, -0.1, 1.29, 0.22, 0.22, 0.47), 0.14);
    // Orbital recess, not a dark disc pasted onto a planar skull.
    // 眼窝再深一点、口沿再收一点：眼球要"嵌"进骨头里，不能像两颗贴在脸上的玻璃珠。
    // 凹口尺寸与眼球匹配：洞口略大于眼球，眼睑边缘才能搭在眶缘的骨面上。
    d = Math.max(d, -e(side * 0.67, 0.64, 0.45, 0.27, 0.215, 0.25));
    d = Math.max(d, -e(side * 0.36, 0.22, 1.88, 0.135, 0.11, 0.2));
  }
  return d;
};

/**
 * 下颌：必须是**楔形**——从颌角向前收窄，前端是一个尖下巴，不是圆鼓鼓的肉球。
 * 旧版的三个椭球（0.52×0.22 / 0.56×0.25 / 侧颊 0.22×0.38）都太圆，
 * 圆起来就成了"猪下巴"。这一版把前端椭球压扁并前推，同时把中段抬高，
 * 形成从颌角到下巴的斜线——那才是龙下半张脸的骨相。
 */
const jawField: SculptField = (x, y, z) => {
  // 后端（颌角处）：较宽、较厚
  let d = ellipsoidDistance(x, y, z, 0, -0.23, 0.75, 0.5, 0.2, 0.78);
  // 中段：略窄、更扁
  d = smoothUnion(d, ellipsoidDistance(x, y, z, 0, -0.26, 1.3, 0.42, 0.16, 0.4), 0.14);
  // 前端：窄而平，向前伸出（下巴尖）
  d = smoothUnion(d, ellipsoidDistance(x, y, z, 0, -0.28, 1.72, 0.3, 0.11, 0.22), 0.1);
  // 两侧的颌角肌：位置后移、变瘦，不与前部连成一个圆球
  for (const s of [-1, 1]) {
    d = smoothUnion(d, ellipsoidDistance(x, y, z, s * 0.48, 0.0, 0.1, 0.19, 0.34, 0.36), 0.16);
  }
  return d;
};

/** 眼球三轴：虹膜、瞳孔、角膜、眼睑全部共用这一套，保证它们长在同一颗球上。
 *  尺寸要填满颅骨的眼窝凹口（0.27×0.215×0.25），不能是小玻璃珠。 */
export const EYE_AXES: [number, number, number] = [0.23, 0.185, 0.16];

/** 眼球局部球坐标 → 椭球面点（az = 方位角，0 看向 +Z；el = 仰角，正向上）。 */
export function eyeSurfacePoint(az: number, el: number, axes: [number, number, number] = EYE_AXES) {
  const [ax, ay, az0] = axes;
  return new THREE.Vector3(
    Math.sin(az) * Math.cos(el) * ax,
    Math.sin(el) * ay,
    Math.cos(az) * Math.cos(el) * az0,
  );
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
    radius, centerU = 0, centerV = 0, ellipse = [1, 1], lift = 0,
    segments = 72, rings = 18, axes = EYE_AXES, pigmentation,
  } = options;
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const emit = (u: number, v: number) => {
    const azRel = centerU + u, elRel = centerV + v;
    const p = eyeSurfacePoint(azRel, elRel, axes);
    const n = eyeSurfaceNormal(p, axes);
    p.addScaledVector(n, lift);
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    uvs.push((u / radius + 1) / 2, (v / radius + 1) / 2);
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
 *   1) 底色由中心向外由金橙过渡到深棕（角膜缘处最深）；
 *   2) 放射纤维：96 根高频亮暗纤维 + 37 根低频组，纤维在领环处断开；
 *   3) 领环（collarette）：约 45% 半径处一圈亮金色环，是虹膜最集中的亮部；
 *   4) 隐窝：领环外一圈深色槽；
 *   5) 瞳孔缘：向竖瞳收成深褐，不留硬边；
 *   6) 外缘角膜缘暗环：把虹膜和巩膜压出一道分界。
 */
export function eyeIrisPigmentation(completed: boolean) {
  const p = dragonPalette(completed);
  // 虹膜不是一块橙黄玻璃。真实的虹膜有四个可读的结构层：
  //   1) 底色：中心（瞳孔缘）深褐，向领环提亮成蜜金，最外角膜缘再压深；
  //   2) 放射纤维：大量细针状纤维，从瞳孔缘向领环方向收拢，
  //      在领环处断开（不是一根根贯穿到角膜缘的直线）；
  //   3) 领环（collarette）：约 0.42 半径处一圈亮金凸脊 + 外缘一圈隐窝暗槽；
  //   4) 外缘的阶梯状隐窝斑块：虹膜表面上一圈粗糙的环状纹理。
  const pupilRimTone = new THREE.Color(completed ? '#1e2408' : '#20140a');
  const deepTone = new THREE.Color(completed ? '#5a4410' : '#5b3410');
  const midTone = new THREE.Color(p.iris);
  const brightTone = new THREE.Color(completed ? '#fff2b0' : '#ffd477');
  const hotTone = new THREE.Color(completed ? '#fffbe0' : '#fff0b8');
  const cryptTone = new THREE.Color(completed ? '#2a2210' : '#2c1806');
  const limbalTone = new THREE.Color(p.limbal);
  return (u: number, v: number, r: number, angle: number) => {
    const c = new THREE.Color();
    // ---- 1) 底色：从瞳孔缘深褐 → 中带蜜金 → 外缘再压深 ----
    if (r < 0.36) c.copy(pupilRimTone).lerp(deepTone, r / 0.36 * 0.7);
    else c.copy(deepTone).lerp(midTone, Math.min(1, (r - 0.36) / 0.14));
    c.lerp(midTone, 0.18);
    c.lerp(brightTone, THREE.MathUtils.smoothstep(r, 0.36, 0.44) * 0.34);
    c.lerp(deepTone, THREE.MathUtils.smoothstep(r, 0.5, 0.9) * 0.42);
    // ---- 2) 放射纤维：92 根细针，按帧率抗混叠取 40 与 23 两档 ----
    const fine = 0.5 + 0.5 * Math.sin(angle * 40 + r * 0.7);
    const coarse = 0.5 + 0.5 * Math.sin(angle * 23 - r * 2.2 + 1.7);
    // 纤维只在瞳孔缘 → 领环之间清晰，过领环后渐隐（真实虹膜的纤维是径向纤维束）
    const fibreBand = THREE.MathUtils.smoothstep(r, 0.04, 0.14) * (1 - THREE.MathUtils.smoothstep(r, 0.72, 0.94));
    const fibreStr = 0.16 + 0.1 * fine + 0.06 * coarse;
    if (fibreBand > 0) {
      c.lerp(hotTone, fibreBand * (0.2 * fine + 0.06 * coarse));
      c.lerp(cryptTone, fibreBand * (0.42 * (1 - fine) + 0.12 * (1 - coarse)));
      void fibreStr;
    }
    // ---- 3) 领环（collarette）：亮金凸脊，是虹膜最亮的一圈 ----
    const collar = Math.max(0, 1 - Math.abs(r - 0.42) / 0.055);
    if (collar > 0) c.lerp(hotTone, collar * collar * 0.62);
    // 领环外一圈隐窝暗槽（颜色更深、有粗糙的径向刻痕）
    const crypt = Math.max(0, 1 - Math.abs(r - 0.52) / 0.06);
    if (crypt > 0) {
      const notch = 0.5 + 0.5 * Math.sin(angle * 26 + 0.6);
      c.lerp(cryptTone, crypt * (0.2 + 0.3 * notch));
    }
    // ---- 4) 外缘阶梯状隐窝斑块：环状的深浅台阶，不用噪声 ----
    const stair = Math.floor(r * 14) / 14;
    const patch = 0.5 + 0.5 * Math.sin(angle * 13 + stair * 9.1);
    if (r > 0.55) c.lerp(cryptTone, 0.16 * patch * THREE.MathUtils.smoothstep(r, 0.55, 0.82));
    // ---- 5) 瞳孔缘：向竖瞳压深，与瞳孔无缝 ----
    const pupilEdge = 1 - THREE.MathUtils.clamp((r - 0.05) / 0.12, 0, 1);
    if (pupilEdge > 0) c.lerp(pupilRimTone, pupilEdge * 0.85);
    // ---- 6) 角膜缘暗环 ----
    const limbal = THREE.MathUtils.clamp((r - 0.86) / 0.18, 0, 1);
    c.lerp(limbalTone, limbal * limbal * 0.7);
    // 极轻微的明度斑驳，避免整片平涂
    c.offsetHSL(0, Math.sin(angle * 17 + r * 11) * 0.004, Math.sin(angle * 29 + r * 15) * 0.012);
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
  /** 外缘相对眼裂的额外角宽 [u, v]。 */
  spread?: [number, number];
  /** 整片眼睑的鼓起高度（眼球局部单位）。 */
  puff?: number;
  /** 睑缘卷边高度。 */
  lip?: number;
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
    aperture, skew = 0, spread = [0.55, 0.5], puff = 0.02, lip = 0.012,
    rings = 14, segments = 96, axes = EYE_AXES, pigmentation,
  } = options;
  const [a, b] = aperture;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const angleAt = (i: number) => i / segments * Math.PI * 2;
  const radiusAt = (t: number, angle: number): [number, number] => {
    const cu = Math.cos(angle), sv = Math.sin(angle);
    const upper = sv > 0;
    // 上睑：外缘更高、内侧眼角压低 → 形成上扬的吊眼轮廓；
    // 下睑：外缘只铺到颧骨上方，内侧眼角上收。
    const sideBias = 0.86 + 0.26 * cu + 0.16 * cu * cu;
    const rise = upper ? 1.0 + 0.18 * cu : 0.5 - 0.06 * cu;
    const innerU = a * cu, innerV = b * sv + skew;
    const outerU = a * cu * sideBias + spread[0] * cu;
    const outerV = b * sv * sideBias + (upper ? 1 : -1) * spread[1] * rise;
    return [innerU + (outerU - innerU) * t, innerV + (outerV - innerV) * t];
  };
  const liftAt = (t: number) => {
    // t=0 在睑缘：一段薄卷边；向外鼓成睑板体积；到眶缘再压平，
    // 这样眼睑读成"一片包在眼球上的皮肉"，不是一只光滑的甜甜圈。
    const roll = lip * Math.exp(-t * 14);
    const puffCurve = Math.sin(Math.PI * Math.pow(t, 0.62));
    const settle = 1 - THREE.MathUtils.smoothstep(t, 0.78, 1);
    return 0.0018 + roll + puff * puffCurve * settle;
  };
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    for (let i = 0; i <= segments; i++) {
      const angle = angleAt(i);
      const [u, v] = radiusAt(t, angle);
      const p = eyeSurfacePoint(u, v, axes);
      const n = eyeSurfaceNormal(p, axes);
      p.addScaledVector(n, liftAt(t));
      // 外沿略微向眶后收，别亮亮地浮在眼窝里
      p.z -= 0.03 * THREE.MathUtils.smoothstep(t, 0.6, 1);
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
  const material = (color: string, roughness = 0.48, metalness = 0.12) => {
    const m = new THREE.MeshPhysicalMaterial({
      color, roughness, metalness,
      clearcoat: 0.18, clearcoatRoughness: 0.35,
      // 场景里有程序化环境贴图；给一个适中的反射强度，金鳞才有金属高光
      envMapIntensity: 0.65,
    });
    materials.push(m);
    return m;
  };
  const skin = material(palette.skin, 0.5, 0.2);
  const scaleMat = material(palette.scales, 0.36, 0.3);
  scaleMat.color.set('#ffffff');
  scaleMat.side = THREE.DoubleSide;
  scaleMat.vertexColors = true;
  scaleMat.envMapIntensity = 0.95;
  const ridge = material(palette.highlight, 0.46, 0.2);
  ridge.envMapIntensity = 0.8;
  const crease = material(completed ? '#344c26' : '#513a24', 0.75, 0);
  const horn = material(palette.horn, 0.4, 0.04);
  const hornGradient = material('#ffffff', 0.4, 0.05);
  hornGradient.vertexColors = true;
  const hornTip = material(palette.hornTip, 0.52, 0.03);
  const maneGradient = material('#ffffff', 0.58, 0.05);
  maneGradient.vertexColors = true;
  const maneLight = material(palette.maneLight, 0.58, 0.05);
  maneLight.vertexColors = true;
  const tooth = material(palette.tooth, 0.3, 0.02);
  const accent = material(palette.flank, 0.48, 0.15);
  const jade = material(palette.jade, 0.45, 0.08);
  const oral = material(palette.oral, 0.86, 0);
  // 鼻孔内壁是湿润黏膜，不是两个黑洞；但要足够暗，否则在金色吻部上像第二对眼睛
  const mucosa = material(palette.mucosa, 0.34, 0);
  const nostrilDepth = new THREE.MeshStandardMaterial({
    // 洞口内壁是骨腔的暗面，只留一点点暖调，绝不能是粉色的"第二个眼球"
    color: new THREE.Color(palette.dark).lerp(new THREE.Color(palette.mucosa), 0.16),
    roughness: 0.72, metalness: 0,
  });
  materials.push(nostrilDepth);
  const gum = material(palette.gum, 0.42, 0);
  const tongueMat = material(palette.tongue, 0.36, 0);
  // 眼睛的虹膜/瞳孔/巩膜改走顶点色（球面纹理），这里只留眼睑与睫毛的哑光材质。
  const eyelash = material(completed ? '#1d4a3a' : '#2b1a0c', 0.6, 0.02);
  // 高光点：主点小而锐（光源反射），次点更小更暗（环境反射），第三点极暗（对侧补光）。
  const catchlight = new THREE.MeshBasicMaterial({ color: '#fff8ea', transparent: true, opacity: 0.92, depthWrite: false });
  materials.push(catchlight);
  const catchlightSoft = new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, opacity: 0.5, depthWrite: false });
  materials.push(catchlightSoft);
  const cornea = new THREE.MeshPhysicalMaterial({
    // 角膜必须近乎全透：白色 opacity 叠在瞳孔上会把竖瞳冲成灰带，
    // 只剩镜面反射 + 两点高光表现"湿润"。
    color: '#ffffff', transparent: true, opacity: 0.012, roughness: 0.03, metalness: 0,
    clearcoat: 0.7, clearcoatRoughness: 0.02, depthWrite: false, side: THREE.DoubleSide,
  });
  cornea.specularIntensity = 0.7;
  cornea.envMapIntensity = 1.2;
  materials.push(cornea);
  // 虹膜与瞳孔走顶点色：球面纹理（纤维、领环、角膜缘）全在顶点色里，材质底色必须为白。
  const irisMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.34, metalness: 0.04, clearcoat: 0.55, clearcoatRoughness: 0.08,
  });
  irisMat.emissive = new THREE.Color(completed ? '#3d2600' : '#4a2400');
  irisMat.emissiveIntensity = 0.08;
  irisMat.envMapIntensity = 0.55;
  materials.push(irisMat);
  const pupilMat = new THREE.MeshPhysicalMaterial({
    color: '#050505', vertexColors: false, roughness: 1, metalness: 0,
    // 瞳孔不要吃任何环境反射：否则影棚环境贴图把竖瞳冲成一条灰带。
    clearcoat: 0, specularIntensity: 0, envMapIntensity: 0,
  });
  materials.push(pupilMat);
  // 眼睑外皮：与皮肤同色但更薄、更湿（眼睑皮肤带一点油光）。
  // 走顶点色：睑缘一圈压暗、眶缘恢复皮肤色，眼睑与面骨之间只用颜色过渡。
  const lidMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.58, metalness: 0.12, clearcoat: 0.12, clearcoatRoughness: 0.45,
    envMapIntensity: 0.55, side: THREE.DoubleSide,
  });
  materials.push(lidMat);
  const lidMatInner = lidMat.clone();
  lidMatInner.color = new THREE.Color(palette.mucosa);
  lidMatInner.roughness = 0.55;
  lidMatInner.metalness = 0;
  materials.push(lidMatInner);
  // 睑缘湿边（泪膜反光）：一圈极窄的冷白高光，只在眼裂轮廓内侧。
  const wetLineMat = new THREE.MeshBasicMaterial({ color: '#fff6e6', transparent: true, opacity: 0.13, depthWrite: false });
  materials.push(wetLineMat);
  // 眼线：沿眼缘的一道深色湿边（不是黑圈，是内衬阴影 + 少量黏液）
  const lashLineMat = new THREE.MeshPhysicalMaterial({ color: completed ? '#10241e' : '#1d1206', roughness: 0.7, metalness: 0 });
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
  const sculpt = (field: SculptField, min: Point, max: Point, resolution: number, name: string, parent: THREE.Object3D = head) => {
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
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mat = skin.clone();
    mat.color.set('#ffffff');
    mat.vertexColors = true;
    materials.push(mat);
    return mesh(geometry, mat, name, parent);
  };
  sculpt(dragonSkullField, [-1.2, -0.5, -1.1], [1.2, 1.8, 2.16], 72, 'sculpted-skull');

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
      [s * 0.58, 1.2, -0.15], [s * 0.8, 1.62, -0.44], [s * 1.02, 1.98, -0.68],
      [s * 1.26, 2.32, -0.86], [s * 1.4, 2.66, -0.96], [s * 1.32, 2.95, -1.04],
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
  // 巩膜顶点色：奶黄底，向眼角略偏红，带几条极淡的血丝（用顶点色而不是浮线）。
  const scleraPigment = (u: number, v: number, r: number, angle: number) => {
    const c = new THREE.Color(palette.sclera).multiplyScalar(0.5);
    c.lerp(new THREE.Color(completed ? '#a8b890' : '#c8a870'), (1 - r) * 0.18);
    const vein = Math.pow(Math.max(0, Math.sin(angle * 23 + r * 6.3 + Math.sin(angle * 4) * 1.8)), 18);
    c.lerp(new THREE.Color(completed ? '#5e5230' : '#9e6630'), vein * (0.3 + r * 0.35));
    // 眼角处偏红（眼裂两端）
    c.lerp(new THREE.Color(completed ? '#6e6440' : '#b06e34'), Math.pow(Math.abs(Math.cos(angle * 0.5)), 6) * r * 0.4);
    return c;
  };
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.24, metalness: 0.04, clearcoat: 0.6, clearcoatRoughness: 0.15,
  });
  scleraMat.envMapIntensity = 0.85;
  materials.push(scleraMat);
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.name = s < 0 ? 'eye' : 'eye-far';
    // 眼球中心在眶窝中后部，前表面（含角膜）略低于眉骨与眶缘：
    // 眼裂露在眶口，眶外的球面被睑皮盖住，不再是一颗贴在脸上的玻璃球。
    eye.position.set(s * 0.66, 0.66, 0.33);
    eye.scale.setScalar(1.0);
    // 眼球光轴朝正前方（只留很小外张，保持立体感）。
    // 之前 ±0.5 rad（≈29°）外张，正面看两只瞳各看一边，整张脸读成"斗鸡眼/外斜视"。
    // 瞳孔的"聚焦感"不靠眼球旋转，而由 iris-tracking 组沿 x 方向朝内偏一点实现。
    eye.rotation.y = s * 0.07;
    head.add(eye);
    eyes.push(eye);
    eyePivots.push(0.55);
    const gazeGroup = new THREE.Group();
    gazeGroup.name = 'iris-tracking';
    eye.add(gazeGroup);
    gazeGroups.push(gazeGroup);

    // 巩膜：只做眼裂里的那一小片，不是整颗球——整颗球会鼓出眼窝变成奶白玻璃球。
    const scleraGeo = eyeSurfaceGeometry({
      radius: 1.22, segments: 80, rings: 40, lift: 0.0, axes: EYE_AXES, pigmentation: scleraPigment,
    });
    const sclera = mesh(scleraGeo, scleraMat, 'eye-globe', eye);
    sclera.frustumCulled = false;
    // 虹膜：约 ±10°，正好填满眼裂宽度、上下各留一条很窄的巩膜；
    // 带放射纤维、领环、隐窝、角膜缘暗环的顶点色。
    const irisGeo = eyeSurfaceGeometry({
      radius: 0.43, segments: 144, rings: 40, lift: 0.0045, centerV: 0.068, ellipse: [1.02, 0.88],
      axes: EYE_AXES, pigmentation: eyeIrisPigmentation(completed),
    });
    const irisMesh = mesh(irisGeo, irisMat, 'eye-iris', gazeGroup);
    irisMesh.renderOrder = 1;

    // 竖瞳：球面上的一片窄椭圆（左右 ±1.4°、上下 ±13°），上下几乎贯穿虹膜，
    // 这正是龙/猫的竖瞳比例；边缘向虹膜压深。
    const pupilGeo = eyeSurfaceGeometry({
      radius: 0.4, segments: 64, rings: 32, centerV: 0.068, ellipse: [0.13, 1.25], lift: 0.0075,
      axes: EYE_AXES,
      pigmentation: (_u, _v, r, angle) => {
        // 瞳孔中心纯黑，边缘微暖（虹膜从瞳孔边缘透过来的一点光）
        const c = new THREE.Color(completed ? '#050a07' : '#060805');
        const edge = Math.pow(r, 3.2);
        c.lerp(new THREE.Color(completed ? '#3a2c10' : '#3b2208'), edge * 0.5);
        void angle;
        return c;
      },
    });
    const pupilMesh = mesh(pupilGeo, pupilMat, 'vertical-pupil', gazeGroup);
    pupilMesh.renderOrder = 2;

    // 角膜：盖住虹膜+瞳孔那一片的湿润玻璃壳，向上凸起一点形成"眼角膜弓"。
    const corneaGeo = eyeSurfaceGeometry({
      radius: 0.52, segments: 72, rings: 20, lift: 0.0125, centerV: 0.068, ellipse: [1.02, 0.89], axes: EYE_AXES,
    });
    const corneaMesh = mesh(corneaGeo, cornea, 'corneal-shell', gazeGroup);
    corneaMesh.castShadow = false;
    corneaMesh.renderOrder = 3;

    // 角膜弧高光：窗形反光（一条斜置的亮条 + 两点），全部贴着角膜表面。
    const highlightSpot = (name: string, az: number, el: number, w: number, h: number, mat: THREE.Material, order: number) => {
      const g = eyeSurfaceGeometry({
        radius: 0.6, segments: 24, rings: 6, centerU: az, centerV: el, ellipse: [w / 3.2, h / 3.2], lift: 0.0145, axes: EYE_AXES,
      });
      const m = mesh(g, mat, name, gazeGroup);
      m.castShadow = false;
      m.renderOrder = order;
      return m;
    };
    // 主高光：左上方一块小的方形窗光（来源：摄影棚主灯）
    highlightSpot('eye-catchlight', -0.13, 0.175, 0.085, 0.11, catchlight, 6);
    // 次高光：右上角环境反射的一点，更小更暗
    highlightSpot('eye-catchlight-soft', 0.16, 0.135, 0.04, 0.05, catchlightSoft, 6);
    // 第三点：下方补光的极淡反射，让眼睛不"死黑"
    highlightSpot('eye-catchlight-fill', 0.07, -0.11, 0.028, 0.028, catchlightSoft, 6);

    // 眼睑：一整圈环状睑皮围出杏仁眼裂——眼球被"眼皮包住"，而不是两片叶子贴在脸上。
    //   内缘 = 眼裂轮廓（睑缘，最厚、带卷边 lip）；
    //   向外铺开 spread 到眶缘，贴球面并鼓起 puff 形成眼睑体积；
    //   上睑比下睑厚、外边更宽，眼角处两端收窄。
    //
    // 关键是"巩膜不外露"：睑皮内缘正好落进眼裂轮廓内侧一点（内沿落在虹膜上），
    // 眼裂里看到的几乎只有虹膜+瞳孔+上下两窄条泪膜边——那是龙的眼睛，
    // 不是一颗露出大片眼白的玻璃球。
    const EYE_APERTURE: [number, number] = [0.45, 0.208];
    const EYE_SKEW = 0.062;
    // 睑皮从眼裂一路铺到眼球背面（外沿埋在颅骨里）：颅骨外露出的每一寸都是眼睑皮肤，
    // 眼窝里不会有一圈奶白巩膜或橙色眶环。
    const lidGeo = eyelidPatchGeometry({
      aperture: EYE_APERTURE, skew: EYE_SKEW, spread: [1.45, 1.35],
      puff: 0.011, lip: 0.006, rings: 30, segments: 144, axes: EYE_AXES,
      pigmentation: (t: number, angle: number) => {
        // 睑缘 2% 内压深（眼线），再往外已是皮肤色——窄到只有一条线。
        const edge = THREE.MathUtils.clamp((t - 0.012) / 0.03, 0, 1);
        const skinTone = new THREE.Color(completed ? palette.skinMuzzle : palette.skinLight);
        skinTone.lerp(new THREE.Color(palette.skin), 0.45 * (1 - THREE.MathUtils.smoothstep(t, 0.2, 0.9)));
        // 上睑外侧偏暗（眉下阴影），下睑略亮
        skinTone.multiplyScalar(0.9 + 0.1 * Math.sin(angle));
        const c = new THREE.Color(completed ? '#12342a' : '#2a1608');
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

    // 眶环：眼睑外缘与面骨之间一小圈皮肉过渡（不做粗环，避免护目镜）。
    const socketRing = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.007, 8, 40), skin);
    socketRing.name = 'orbital-ring';
    socketRing.position.set(0, -0.005, -0.02);
    socketRing.scale.set(1.0, 0.78, 0.36);
    eye.add(socketRing);
    // 泪骨突：眼眶下缘一块外凸的骨片，眼球下方"被骨头托住"
    const tearBone = ellipsoid('tear-bone', [0, -0.23, -0.005], [0.11, 0.026, 0.03], skin, eye);
    tearBone.rotation.z = s * 0.18;
    // 外眼角向上挑起的"眼尾弧"：一条从外眼角沿上眼缘甩向眉侧的皮肉脊，
    // 这是龙相凶不凶的关键——眼角上扬，眼睛才不是圆眼。
    const tailStart = eyeAperturePoint(0.06, 1.12, EYE_APERTURE, EYE_SKEW);
    strand('outer-eye-lift', [
      [tailStart.x, tailStart.y, tailStart.z],
      [tailStart.x + 0.05, tailStart.y + 0.05, tailStart.z - 0.06],
      [tailStart.x + 0.06, tailStart.y + 0.12, tailStart.z - 0.16],
    ], 0.0065, skin, eye);
    strand('eye-tail-lash', [
      [tailStart.x + 0.015, tailStart.y + 0.03, tailStart.z - 0.03],
      [tailStart.x + 0.08, tailStart.y + 0.09, tailStart.z - 0.12],
      [tailStart.x + 0.14, tailStart.y + 0.07, tailStart.z - 0.22],
    ], 0.0045, eyelash, eye, 18, 5);
    // 上睑睫毛：从睑缘外侧出发，短促地朝外上方挑——不横跨虹膜，
    // 只是睑缘上一圈细密的毛边（爬行类的睫毛本身就很短）。
    for (let i = 0; i < 9; i++) {
      const u = i / 8;
      const theta = Math.PI * (0.22 + u * 0.56);
      const p = eyeAperturePoint(theta, 1.16, EYE_APERTURE, EYE_SKEW);
      // 睫毛贴着睑面朝外上方倒伏，而不是从睑缘竖直向外长成一道"栅栏"。
      const len = 0.014 + 0.006 * Math.sin(Math.PI * u);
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
    // 眉骨：从眼眶内上方向后上走的一条粗壮骨脊。
    // 起点收进眼眶环内侧，末端交给眉梢短毛——两头都埋进结构，不再悬空。
    // 眉骨：细一档、更贴骨。旧版是一根粗橙管横在脸上，正面看像"贴了两根眉毛道具"；
    // 现在根部收进眼眶、中段压薄、末端交给眉梢短毛，读成一道骨脊。
    strand('brow-bone', [[s * 0.29, 0.79, 0.82], [s * 0.58, 0.97, 0.8], [s * 0.86, 1.0, 0.48], [s * 1.0, 1.2, 0.04], [s * 0.99, 1.27, -0.12]], 0.046, accent);
    for (let j = 0; j < 4; j++) {
      strand('brow-crease', [[s * (0.3 + j * 0.11), 1.04 + j * 0.025, 0.78 - j * 0.06], [s * (0.4 + j * 0.12), 1.21, 0.66 - j * 0.08], [s * (0.48 + j * 0.12), 1.35, 0.39 - j * 0.05]], 0.011, crease);
    }
    // 鼻孔：**斜缝**而不是圆洞。两个圆洞是猪、圆洞正面看还像鼻环；
    // 龙的鼻孔是向斜上方开的窄缝，外侧有翻起的鼻翼边。
    // 内壁要暗且缩进骨面里：亮色椭圆坑在金色吻部上会读成另一对小眼睛。
    const nostril = ellipsoid('nostril-depth', [s * 0.345, 0.2, 1.805], [0.05, 0.017, 0.06], nostrilDepth);
    nostril.rotation.z = s * 0.72;
    nostril.rotation.x = -0.45;
    // 鼻翼边：与皮肤同色的窄褶，只在洞沿外翻一圈，不highlight成"眼圈"
    strand('nostril-rim', [[s * 0.24, 0.17, 1.94], [s * 0.31, 0.236, 1.915], [s * 0.415, 0.232, 1.875], [s * 0.45, 0.18, 1.845]], 0.016, skin);
    // 鼻脊（只画一次，放在 s=-1 分支外）
    for (let j = 0; j < 3; j++) {
      strand('muzzle-wrinkle', [[s * (0.27 + j * 0.1), 0.16, 1.52 - j * 0.12], [s * (0.35 + j * 0.1), 0.23, 1.49 - j * 0.12], [s * (0.4 + j * 0.1), 0.24, 1.38 - j * 0.12]], 0.012, crease);
    }
  }

  // Small recessed follicle pores follow the muzzle surface, not a painted decal.
  const pores = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), crease, 18);
  pores.name = 'muzzle-follicle-pores';
  const poreTransform = new THREE.Object3D();
  let poreIndex = 0;
  for (const s of [-1, 1]) for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    const p = new THREE.Vector3(s * (0.2 + col * 0.12), -0.01 - row * 0.055, 2.2);
    for (let step = 0; step < 50; step++) {
      const distance = dragonSkullField(p.x, p.y, p.z);
      if (distance < 0.001) break;
      p.z -= Math.max(0.001, distance * 0.7);
    }
    const normal = fieldNormal(dragonSkullField, p);
    poreTransform.position.copy(p).addScaledVector(normal, 0.001);
    poreTransform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    poreTransform.scale.set(0.012, 0.008, 0.002);
    poreTransform.updateMatrix(); pores.setMatrixAt(poreIndex++, poreTransform.matrix);
  }
  head.add(pores);

  // Jaw is a separate volumetric sculpture, hinged at the skull, with a deep mouth.
  ellipsoid('mouth-cavity', [0, -0.43, 0.85], [0.53, 0.27, 0.96], oral);
  const jaw = new THREE.Group();
  jaw.name = 'breathing-jaw';
  jaw.position.set(0, -0.45, 0);
  head.add(jaw);
  // 采样盒向后收一点、向下拉一点：下颌前端要够到 z≈1.95（吻端下方）
  sculpt(jawField, [-0.8, -0.62, -0.35], [0.8, 0.5, 1.98], 52, 'lower-jaw', jaw);
  // 下巴尖：一个向下前探的骨节，把"肉球"收成"尖"
  ellipsoid('chin-beak', [0, -0.34, 1.92], [0.19, 0.075, 0.1], skin, jaw);
  ellipsoid('tongue', [0, -0.01, 1.03], [0.33, 0.09, 0.7], tongueMat, jaw);
  // 下颌底面的阴影带：不靠灯光，直接一块深色几何把它压下去，
  // 否则下颌在强主光下是一块发白的"肉垫"，读作猪嘴。
  const jawShade = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 12),
    new THREE.MeshStandardMaterial({ color: palette.dark, roughness: 0.85, metalness: 0 })
  );
  jawShade.name = 'jaw-under-shadow';
  jawShade.position.set(0, -0.34, 1.05);
  jawShade.scale.set(0.4, 0.075, 0.86);
  jaw.add(jawShade);
  strand('tongue-groove', [[0, 0.08, 0.5], [0, 0.08, 1.1], [0, 0.055, 1.62]], 0.009, gum, jaw);
  for (const s of [-1, 1]) {
    strand('upper-gum', [[s * 0.36, -0.19, 1.83], [s * 0.48, -0.25, 1.35], [s * 0.48, -0.25, 0.65], [s * 0.48, -0.17, 0.18]], 0.065, gum);
    strand('upper-lip', [[0, -0.16, 1.99], [s * 0.47, -0.18, 1.79], [s * 0.58, -0.19, 1.02], [s * 0.66, -0.08, 0.29]], 0.06, accent);
    strand('lower-gum', [[s * 0.26, -0.06, 1.8], [s * 0.4, 0.0, 1.2], [s * 0.44, 0.06, 0.3]], 0.05, gum, jaw);
    for (let i = 0; i < 9; i++) {
      const z = 1.71 - i * 0.17;
      const x = s * (0.38 + Math.sin(i / 8 * Math.PI) * 0.08);
      const length = i === 1 ? 0.38 : 0.15 + 0.06 * Math.sin(i * 2.3);
      strand(`upper-tooth-${s}-${i}`, [[x, -0.22, z], [x * 0.96, -0.22 - length * 0.65, z + 0.02], [x * 0.9, -0.22 - length, z - 0.045]], i === 1 ? 0.067 : 0.04, tooth, head, 18, 9);
      strand(`lower-tooth-${s}-${i}`, [[x, -0.02, z], [x * 0.95, 0.08, z], [x * 0.9, 0.17, z - 0.03]], 0.032, tooth, jaw, 18, 8);
    }
  }

  // Thousands of true overlapping scales follow the SDF's normals around the skull.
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
    // Leave mobile lips, nose and orbital skin exposed. No scales over the eyes.
    if ((Math.abs(p.x) > 0.43 && Math.abs(p.x) < 0.93 && Math.abs(p.y - 0.65) < 0.28 && p.z > 0.4) || (p.z > 1.58) || p.y < -0.15) return;
    const normal = fieldNormal(dragonSkullField, p);
    dummy.position.copy(p).addScaledVector(normal, 0.003);
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    dummy.rotateZ(Math.sin(seed * 9.13) * 0.15);
    dummy.scale.set(size, size * 1.16, size * 0.3);
    dummy.updateMatrix();
    transforms.push(dummy.matrix.clone());
    const temple = THREE.MathUtils.smoothstep(Math.abs(p.x), 0.55, 0.94);
    // 头顶/后脑的鳞片压深一档：冠部处在暗面，天然比面颊深
    const crown = THREE.MathUtils.smoothstep(p.y, 0.55, 1.6) * (1 - THREE.MathUtils.smoothstep(p.z, -0.5, 1.15)) * 0.95;
    const c = dragonScalePigment(completed, Math.max(temple * (p.z < 0.7 ? 0.9 : 0.3), crown), seed);
    scaleColors.push(c);
  };
  for (let row = 0; row < 24; row++) for (let col = 0; col < 23; col++) {
    const x = -0.99 + col * 0.087 + (row % 2) * 0.043;
    const y = -0.08 + row * 0.073;
    addScale(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1), 0.052 + row * 0.0007, row * 23 + col);
  }
  for (const s of [-1, 1]) for (let row = 0; row < 20; row++) for (let col = 0; col < 22; col++) {
    const y = -0.07 + row * 0.078;
    const z = -0.75 + col * 0.11 + (row % 2) * 0.055;
    addScale(new THREE.Vector3(s * 2, y, z), new THREE.Vector3(-s, 0, 0), 0.054, row * 47 + col);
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
      const y = 1.36 - i * 0.083 + Math.sin(i * 4.7) * 0.034;
      const spread = 0.95 + Math.sin(i * 1.73) * 0.2;
      const pts: Point[] = [[s * 0.69, y, -0.3], [s * spread, y - 0.09, -0.64], [s * (spread + 0.17), y + 0.04 + Math.sin(i) * 0.09, -1.03], [s * (spread + 0.13), y + 0.32 + Math.sin(i * 2.7) * 0.2, -1.47 - Math.sin(i) * 0.13]];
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
    const ear = ellipsoid('ear-cartilage', [s * 0.89, 0.8, -0.37], [0.18, 0.29, 0.12], skin);
    ear.rotation.z = -s * 0.55;
    const inner = ellipsoid('ear-interior', [s * 0.99, 0.84, -0.24], [0.07, 0.18, 0.03], jade);
    inner.rotation.z = -s * 0.55;
    strand('temple-colour-ridge', [[s * 0.88, 0.49, 0.17], [s * 0.94, 0.19, 0.18], [s * 0.84, -0.05, 0.12]], 0.035, accent);
    strand('cheek-fold-highlight', [[s * 0.72, 0.04, 0.54], [s * 0.78, -0.08, 0.44], [s * 0.7, -0.16, 0.36]], 0.013, crease);
    strand('cheek-horn', [[s * 0.77, -0.06, 0.1], [s * 1.02, -0.05, -0.08], [s * 1.17, 0.12, -0.29]], 0.09, horn);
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
        [rootX, 1.28 - i * 0.05, 0.1 - i * 0.16],
        [rootX + side * 0.05, 1.4 + length * 0.18, -0.12 - i * 0.17],
        [rootX + side * 0.09, 1.44 + length * 0.3, -0.32 - i * 0.16],
        [rootX + side * 0.11, 1.4 + length * 0.42, -0.5 - i * 0.14],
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
        [s * 0.48, -0.07, 1.72],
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
      [s * 0.47, -0.12, 1.63], [s * 1.02, -0.12, 1.86], [s * 1.58, -0.34, 1.72],
      [s * 1.96, -0.74, 1.4], [s * 2.04, -1.02, 1.14], [s * 1.9, -1.1, 1.0],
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
        [x, -0.37, 1.57 - i * 0.075],
        [x * 1.18, -0.64, 1.62 - i * 0.06],
        [x * 1.42, -0.95 - len * 0.25, 1.42 - i * 0.05],
        [x * 1.5 + wob, -1.16 - len * 0.4, 1.2 - i * 0.04],
        [x * 1.34 + wob, -1.32 - len * 0.5, 1.02 - i * 0.03],
      ], 0.017 - i * 0.001, i * 0.7, jaw, beardTint, 44, 6);
    }
    // 颌下一撮向前的短须，收住整片胡须的下缘
    for (let i = 0; i < 3; i++) {
      addWhisker(`beard-centre-${s}-${i}`, [
        [s * 0.04, -0.36, 1.62 - i * 0.06], [s * 0.1, -0.66, 1.78 - i * 0.08],
        [s * 0.14, -1.0, 1.7 - i * 0.06], [s * 0.12, -1.16, 1.5 - i * 0.05],
      ], 0.011, i * 1.3 + s, jaw, beardTint, 32, 5);
    }
    // 眉梢短毛：把眉骨管端收进一撮火焰眉，正面看不到"悬空的管口"
    for (let j = 0; j < 3; j++) {
      const tuft = strand('brow-tuft', [
        [s * (0.98 + j * 0.04), 1.22 + j * 0.02, 0.1 - j * 0.03],
        [s * (1.1 + j * 0.05), 1.36 + j * 0.04, -0.1 - j * 0.05],
        [s * (1.12 + j * 0.08), 1.52 + j * 0.03, -0.3 - j * 0.08],
        [s * (1.06 + j * 0.1), 1.66 + j * 0.01, -0.48 - j * 0.1],
      ], 0.028 - j * 0.006, maneLight, head, 24, 6);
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
    jaw.rotation.x = 0.075 + Math.sin(seconds * 1.35) * 0.025;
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
