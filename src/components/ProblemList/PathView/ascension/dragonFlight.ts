import * as THREE from 'three';
import { SpineFrame } from './ascendingDragonModel';

/**
 * 龙的飞行路径（世界坐标）。龙首沿路径前进、身体沿路径向后排开，整条龙顺着同一条轨迹蛇行。
 *
 * 标架规则与静止身形一致：背向 D 取切向在画面内的垂直方向（静止脊柱在龙首处扭转为 0，
 * 正是这条规则），所以从静止姿态接入飞行时没有跳变，飞行中身体也不会无故翻滚。
 * 切向几乎正对/背对镜头时画面内垂直方向不存在，此时沿用上一处背向（平行移动）。
 */
export interface FlightPath {
  length: number;
  /** 起点龙首（若接在静止身形之后）处的弧长 */
  headS: number;
  /** 各飞行控制点处的弧长 */
  controlS: number[];
  frameAt: (s: number) => SpineFrame;
}

/** 一段脊柱（局部标架）→ 世界坐标采样；龙根只有平移与均匀缩放 */
export function spineSamples(frameOf: (t: number) => SpineFrame, toWorld: (p: THREE.Vector3) => THREE.Vector3, n = 400): SpineFrame[] {
  const out: SpineFrame[] = [];
  for (let j = 0; j <= n; j++) {
    const f = frameOf(j / n);
    out.push({ p: toWorld(f.p.clone()), T: f.T.clone(), D: f.D.clone(), L: f.L.clone() });
  }
  return out;
}

/** 背向回正的最大速度（弧度 / 世界单位） */
const MAX_ROLL = 0.02;

/** 蛇行波幅与波长（世界单位） */
const WIGGLE_AMP = 115, WIGGLE_LENGTH = 820;

/**
 * @param from 接在前面的静止身形（尾 → 首，世界坐标）；没有则路径从第一个控制点开始
 * @param flight 飞行控制点
 * @param to 接在后面的静止身形（尾 → 首）：龙首最后顺着它游到原位，身体恰好躺回静止身形
 */
export function buildFlightPath(from: SpineFrame[] | null, flight: THREE.Vector3[], to: SpineFrame[] | null = null): FlightPath {
  const head = from ? from[from.length - 1] : null;
  const tail = to ? to[0] : null;
  // 接在身形之后：先顺着颈部方向引出一段；接入身形前顺着尾根方向引入一段，避免接缝处急转
  const pts = [
    ...(head ? [head.p.clone(), head.p.clone().addScaledVector(head.T, 140)] : []),
    ...flight.map(p => p.clone()),
    ...(tail ? [tail.p.clone().addScaledVector(tail.T, -320), tail.p.clone().addScaledVector(tail.T, -60), tail.p.clone()] : []),
  ];
  const base = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  // 蛇行：沿路径叠一道画面内的横向波，起点处收为 0 以接上静止身形
  const baseLen = base.getLength();
  const nW = Math.max(160, Math.ceil(baseLen / 30));
  const wiggled: THREE.Vector3[] = [];
  for (let j = 0; j <= nW; j++) {
    const u = j / nW;
    const p = base.getPointAt(u), T = base.getTangentAt(u);
    const side = new THREE.Vector3(-T.y, T.x, 0);
    const env = side.length() * Math.min(1, u * 6) * Math.min(1, (1 - u) * 10);
    if (side.lengthSq() > 1e-6) side.normalize();
    wiggled.push(p.addScaledVector(side, WIGGLE_AMP * env * Math.sin((u * baseLen) / WIGGLE_LENGTH * Math.PI * 2)));
  }
  const curve = new THREE.CatmullRomCurve3(wiggled, false, 'centripetal');
  const nB = Math.max(240, Math.ceil(curve.getLength() / 8));
  const mid: SpineFrame[] = [];
  let D = head ? head.D.clone() : new THREE.Vector3();
  const curveLen = curve.getLength();
  for (let j = head ? 1 : 0; j <= (tail ? nB - 1 : nB); j++) {
    const u = j / nB;
    const T = curve.getTangentAt(u).normalize();
    const S = new THREE.Vector3(-T.y, T.x, 0);
    const w = THREE.MathUtils.smoothstep(S.length(), 0.12, 0.4);
    if (S.lengthSq() > 1e-8) S.normalize();
    if (D.lengthSq() < 1e-6) D.copy(S.lengthSq() > 0 ? S : new THREE.Vector3(0, 0, -1));
    // 画面内垂直方向可用时就用它（与静止身形同一规则），否则平行移动
    const carried = D.clone().addScaledVector(T, -D.dot(T)).normalize();
    const target = carried.clone().multiplyScalar(1 - w).addScaledVector(S, w);
    // 接入静止身形前，背向渐渐转到尾根的背向，接缝处无扭转
    const endW = tail ? THREE.MathUtils.smoothstep(u * curveLen, curveLen - 380, curveLen - 40) : 0;
    if (tail) target.lerp(tail.D, endW);
    target.addScaledVector(T, -target.dot(T)).normalize();
    // 向目标背向转过去，但每单位弧长最多转 MAX_ROLL：迎面飞过门洞后慢慢回正，不会猛地一拧
    const ang = Math.atan2(new THREE.Vector3().crossVectors(carried, target).dot(T), carried.dot(target));
    const step = curveLen / nB;
    const lim = MAX_ROLL * step * (1 + 4 * endW);
    D = carried.applyAxisAngle(T, THREE.MathUtils.clamp(ang, -lim, lim)).normalize();
    mid.push({ p: curve.getPointAt(u), T, D: D.clone(), L: new THREE.Vector3().crossVectors(T, D).normalize() });
  }
  const frames = [...(from ?? []), ...mid, ...(to ?? [])];
  const cum = [0];
  for (let i = 1; i < frames.length; i++) cum.push(cum[i - 1] + frames[i].p.distanceTo(frames[i - 1].p));
  const length = cum[cum.length - 1];
  const start = from ? from.length : 0;
  // 控制点的弧长：在飞行段里取离控制点最近的采样（蛇行偏移不大）
  const controlS = flight.map(c => {
    let best = start, bd = Infinity;
    for (let i = start; i < start + mid.length; i++) {
      const d = frames[i].p.distanceToSquared(c);
      if (d < bd) { bd = d; best = i; }
    }
    return cum[best];
  });
  const frameAt = (s: number): SpineFrame => {
    if (s <= 0) { const f = frames[0]; return { p: f.p.clone().addScaledVector(f.T, s), T: f.T, D: f.D, L: f.L }; }
    if (s >= length) { const f = frames[frames.length - 1]; return { p: f.p.clone().addScaledVector(f.T, s - length), T: f.T, D: f.D, L: f.L }; }
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const k = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    const a = frames[lo], b = frames[hi];
    const T = a.T.clone().lerp(b.T, k).normalize();
    const Dv = a.D.clone().lerp(b.D, k);
    Dv.addScaledVector(T, -Dv.dot(T)).normalize();
    return { p: a.p.clone().lerp(b.p, k), T, D: Dv, L: new THREE.Vector3().crossVectors(T, Dv).normalize() };
  };
  return { length, headS: from ? cum[from.length - 1] : 0, controlS, frameAt };
}

/**
 * 单调三次插值（Fritsch–Carlson）：按关键帧 (时间, 值) 求任意时刻的值，
 * 速度连续、不倒退，首尾速度为 0。
 */
export function monotoneTimeline(keys: [number, number][]) {
  const n = keys.length;
  const x = keys.map(k => k[0]), y = keys.map(k => k[1]);
  const d = x.slice(0, -1).map((_, i) => (y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  const m = x.map((_, i) => (i === 0 || i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (t: number) => {
    if (t <= x[0]) return y[0];
    if (t >= x[n - 1]) return y[n - 1];
    let i = 0;
    while (t > x[i + 1]) i++;
    const h = x[i + 1] - x[i], u = (t - x[i]) / h;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    return h00 * y[i] + h10 * h * m[i] + h01 * y[i + 1] + h11 * h * m[i + 1];
  };
}
