import * as THREE from 'three';
import { SpineFrame } from './ascendingDragonModel';

/**
 * 跃龙门飞行路径（世界坐标）：旧形态的脊柱（尾 → 首）→ 飞行段 → 新形态的脊柱（尾 → 首）。
 * 龙首沿路径前进、身体沿路径向后排开，整条龙像蛇一样顺着同一条轨迹游过去。
 * 起点时旧龙恰好躺在自己的静止姿态上，终点时新龙恰好躺在新的静止姿态上，前后无跳变。
 */
export interface FlightPath {
  length: number;
  /** 旧龙龙首（起点）处的弧长 */
  headS: number;
  /** 飞行段各控制点处的弧长 */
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

/** 蛇行波幅与波长（世界单位） */
const WIGGLE_AMP = 95, WIGGLE_LENGTH = 980;

const signedAngle = (a: THREE.Vector3, b: THREE.Vector3, axis: THREE.Vector3) =>
  Math.atan2(new THREE.Vector3().crossVectors(a, b).dot(axis), a.dot(b));

export function buildFlightPath(from: SpineFrame[], flight: THREE.Vector3[], to: SpineFrame[]): FlightPath {
  // 飞行段：首尾接上两条脊柱，切向连续
  const head = from[from.length - 1], tail = to[0];
  // 首尾各留一段顺着身体方向的引出/引入，避免在接缝处急转导致身体突然扭转
  const pts = [head.p.clone(), head.p.clone().addScaledVector(head.T, 160), ...flight, tail.p.clone().addScaledVector(tail.T, -320), tail.p.clone().addScaledVector(tail.T, -60), tail.p.clone()];
  const base = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  // 蛇行：沿路径叠一道横向波，两端收为 0 以接上静止身形——身体在飞行中一直是 S 形，而不是一根直杆
  const baseLen = base.getLength();
  const nW = Math.max(120, Math.ceil(baseLen / 40));
  const wiggled: THREE.Vector3[] = [];
  let side = new THREE.Vector3();
  for (let j = 0; j <= nW; j++) {
    const u = j / nW;
    const p = base.getPointAt(u), T = base.getTangentAt(u).normalize();
    // 横向：与切向和视线方向都垂直，波在画面里看得见
    side = new THREE.Vector3().crossVectors(T, new THREE.Vector3(0, 0, 1));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const env = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.7) * Math.min(1, u * 8) * Math.min(1, (1 - u) * 8);
    wiggled.push(p.addScaledVector(side, WIGGLE_AMP * env * Math.sin((u * baseLen) / WIGGLE_LENGTH * Math.PI * 2)));
  }
  const curve = new THREE.CatmullRomCurve3(wiggled, false, 'centripetal');
  const nB = Math.max(200, Math.ceil(curve.getLength() / 10));
  const mid: SpineFrame[] = [];
  let D = head.D.clone();
  for (let j = 1; j < nB; j++) {
    const u = j / nB;
    const T = curve.getTangentAt(u).normalize();
    D.addScaledVector(T, -D.dot(T)).normalize(); // 平行移动：不额外扭转
    mid.push({ p: curve.getPointAt(u), T, D: D.clone(), L: new THREE.Vector3() });
  }
  // 末端背向与新脊柱起点对齐：把差的那点扭转均匀摊到整段飞行上
  const endT = tail.T;
  const roll = signedAngle(D.clone().addScaledVector(endT, -D.dot(endT)).normalize(), tail.D, endT);
  mid.forEach((f, j) => {
    f.D.applyAxisAngle(f.T, roll * (j + 1) / nB).normalize();
    f.L.crossVectors(f.T, f.D).normalize();
  });
  const frames = [...from, ...mid, ...to];
  const cum = [0];
  for (let i = 1; i < frames.length; i++) cum.push(cum[i - 1] + frames[i].p.distanceTo(frames[i - 1].p));
  const length = cum[cum.length - 1];
  // 飞行控制点的弧长：取最近采样
  const controlS = flight.map(c => {
    let best = 0, bd = Infinity;
    for (let i = from.length; i < from.length + mid.length; i++) {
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
  return { length, headS: cum[from.length - 1], controlS, frameAt };
}

/**
 * 单调三次插值（Fritsch–Carlson）：按关键帧 (时间, 弧长) 求任意时刻的弧长，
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
