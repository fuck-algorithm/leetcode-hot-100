import * as THREE from 'three';
import { scaleGeometry, taperedTube } from '../trail/chineseDragonModel';
import { ellipsoidDistance, fieldNormal, sculptSurface, smoothUnion } from '../trail/dragonSculpt';

/**
 * 龙臂（三/四/五爪）：肩胛 → 上臂 → 肘 → 覆鳞前臂 → 腕 → 掌 → 四前趾 + 一对握趾。
 * 局部坐标：+X 自肩向外，+Y 为手背一侧，+Z 朝观者。
 * 每趾三节指骨 + 回钩爪甲；指骨可弯曲，因此能真正握住龙珠。
 *
 * 几何体按「一条龙一套」共享：手臂雕塑一次、指骨雕塑一次，各肢只复用并摆姿态。
 */

type V = [number, number, number];

/** 肩胛、肱二头、肘突、前臂、腕、掌——全部融合距离场，不是互相穿插的球管。 */
const ARM_MUSCLES: number[][] = [
  [-8, 0, -3, 12, 12, 10],        // 肩胛：埋进躯干，只作上臂的根
  [12, -5, 1, 15, 12, 12],        // 上臂
  [24, -12, 2, 11, 12, 11],       // 上臂下段
  [33, -18, 2, 8, 8.5, 8],        // 肘
  [43, -16, 3, 12, 9.5, 9],       // 前臂屈肌
  [54, -12, 3, 10, 8, 7.5],       // 前臂远端
  [62, -9, 3, 6.5, 6.5, 6.5],     // 腕
  [70, -8, 3, 9.5, 7.5, 5],       // 掌（扁）
];
export const PALM_TIP: V = [76, -8, 3];

const armField = (x: number, y: number, z: number) => {
  let d = 1000;
  for (const m of ARM_MUSCLES) d = smoothUnion(d, ellipsoidDistance(x, y, z, m[0], m[1], m[2], m[3], m[4], m[5]), 5);
  return d;
};

export interface LimbKit {
  arm: THREE.BufferGeometry;
  armScutes: THREE.Matrix4[];
  scute: THREE.BufferGeometry;
  talon: THREE.BufferGeometry;
  dispose: () => void;
}

export function createLimbKit(): LimbKit {
  const arm = sculptSurface(armField, new THREE.Vector3(-22, -36, -18), new THREE.Vector3(82, 24, 22), 72);
  // 皮肤颗粒：沿法线的细微起伏，打破塑料感
  {
    const p = arm.getAttribute('position'), n = arm.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const g = Math.sin(p.getX(i) * 1.9 + p.getY(i) * 1.1) * Math.sin(p.getZ(i) * 2.1 - p.getY(i) * 1.6) * 0.18;
      p.setXYZ(i, p.getX(i) + n.getX(i) * g, p.getY(i) + n.getY(i) * g, p.getZ(i) + n.getZ(i) * g);
    }
    arm.computeVertexNormals();
  }
  // 前臂与手背的覆瓦甲：从外侧（+Y/+Z 半球）投射到皮肤上，鳞尖朝手指
  const scute = scaleGeometry();
  const armScutes: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (let row = 0; row < 22; row++) for (let col = 0; col < 9; col++) {
    const x = 6 + row * 3.2;
    const angle = -0.2 + (col + (row % 2) * 0.5) / 9 * 2.2; // 只覆盖外侧
    const dir = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));
    let p = new THREE.Vector3(x, 0, 3).addScaledVector(dir, 30);
    let hit = false;
    for (let i = 0; i < 60; i++) {
      const d = armField(p.x, p.y, p.z);
      if (d < 0.02) { hit = true; break; }
      p.addScaledVector(dir, -Math.max(0.05, d * 0.7));
    }
    if (!hit || (x < 8 && angle > 1.2)) continue;
    const n = fieldNormal(armField, p);
    dummy.position.copy(p).addScaledVector(n, 0.1);
    dummy.quaternion.setFromUnitVectors(zAxis, n);
    // 让鳞片的 +Y（长轴）大致指向 -X（鳞尖朝肩、覆盖朝指）
    const tangent = new THREE.Vector3(-1, 0, 0).addScaledVector(n, n.x).normalize();
    const yNow = new THREE.Vector3(0, 1, 0).applyQuaternion(dummy.quaternion);
    const twist = Math.atan2(new THREE.Vector3().crossVectors(yNow, tangent).dot(n), yNow.dot(tangent));
    dummy.rotateZ(twist);
    const s = x > 40 ? 2.6 : 3.4;
    dummy.scale.set(s * 0.95, s * 1.25, s * 0.45);
    dummy.updateMatrix();
    armScutes.push(dummy.matrix.clone());
  }

  // 爪甲：回钩、扁锥形，根部深褐 → 尖端象牙
  const talon = taperedTube([[0, 0, 0], [5, 0.6, 0], [9.5, -1.6, 0], [12, -6, 0], [11.6, -10, 0]], 2.7, 30, 12);
  talon.scale(1, 1, 0.78);
  {
    const segments = 30, sides = 12;
    const colors: number[] = [];
    const root = new THREE.Color('#2b1a12'), mid = new THREE.Color('#6b4a2e'), tip = new THREE.Color('#f1e4c2');
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const c = t < 0.45 ? root.clone().lerp(mid, t / 0.45) : mid.clone().lerp(tip, (t - 0.45) / 0.55);
      for (let j = 0; j <= sides; j++) colors.push(c.r, c.g, c.b);
    }
    talon.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  return {
    arm, armScutes, scute, talon,
    dispose: () => { [arm, scute, talon].forEach(g => g.dispose()); },
  };
}

export interface LimbMaterials {
  skin: THREE.Material;
  scute: THREE.Material;
  talon: THREE.Material;
}

interface Digit {
  root: THREE.Object3D;
  joints: THREE.Object3D[];
  lengths: number[];
  th: number;
  rest: number[];
}

/** 指骨骨架（不渲染）：沿局部 +X 生长，绕局部 Z 向 -Y（掌侧）弯曲。只用于求姿态。 */
function buildDigitSkeleton(lengths: number[], th: number): Digit {
  const root = new THREE.Object3D();
  const joints: THREE.Object3D[] = [];
  let parent: THREE.Object3D = root;
  lengths.forEach((len, i) => {
    const joint = new THREE.Object3D();
    if (i > 0) joint.position.x = lengths[i - 1];
    parent.add(joint);
    joints.push(joint);
    parent = joint;
  });
  return { root, joints, lengths, th, rest: lengths.map(() => 0) };
}

const gauss = (x: number, c: number, w: number) => Math.exp(-((x - c) * (x - c)) / (2 * w * w));

/**
 * 姿态定好后，沿骨架扫掠一整根连续的趾：指节处微隆、掌侧肉垫鼓起、背侧略扁，
 * 再沿背脊铺覆瓦甲鳞、末端接爪甲。整根趾挂在 root 下，动画只转 root。
 */
function skinDigit(d: Digit, kit: LimbKit, mats: LimbMaterials) {
  d.root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(d.root.matrixWorld).invert();
  const pts: THREE.Vector3[] = [];
  const total = d.lengths.reduce((a, b) => a + b, 0);
  const knuckles: number[] = [];
  let acc = 0;
  d.joints.forEach((j, i) => {
    const len = d.lengths[i];
    for (const f of [0, 0.5]) pts.push(new THREE.Vector3(len * f, 0, 0).applyMatrix4(j.matrixWorld).applyMatrix4(toRoot));
    knuckles.push(acc / total);
    acc += len;
  });
  const last = d.joints[d.joints.length - 1];
  pts.push(new THREE.Vector3(d.lengths[d.lengths.length - 1], 0, 0).applyMatrix4(last.matrixWorld).applyMatrix4(toRoot));
  // 近端向掌内延伸一点，埋进掌心
  pts.unshift(pts[0].clone().addScaledVector(pts[1].clone().sub(pts[0]).normalize(), -3));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const Zd = new THREE.Vector3(0, 0, 1);
  const SEG = 48, SIDES = 18;
  const pos: number[] = [], idx: number[] = [];
  const radiusAt = (s: number) => {
    let r = d.th * (1 - 0.32 * s);
    knuckles.forEach(k => { r *= 1 + 0.08 * gauss(s, k + 0.03, 0.035); });
    return r;
  };
  const padAt = (s: number) => {
    let p = 0;
    let a2 = 0;
    d.lengths.forEach(len => { p = Math.max(p, gauss(s, (a2 + len * 0.55) / total, 0.06)); a2 += len; });
    return p;
  };
  const frameAt = (s: number) => {
    const T = curve.getTangentAt(s).normalize();
    const Y = new THREE.Vector3().crossVectors(Zd, T).normalize();
    return { p: curve.getPointAt(s), T, Y };
  };
  for (let i = 0; i <= SEG; i++) {
    const sCurve = i / SEG;
    const s = Math.max(0, (sCurve * (total + 3) - 3) / total); // 掌内延伸段不计入
    const { p, Y } = frameAt(sCurve);
    const r = radiusAt(s), pad = padAt(s);
    for (let j = 0; j <= SIDES; j++) {
      const a = j / SIDES * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      const rr = r * (c > 0 ? 0.9 + 0.1 * (1 - c) : 1 + 0.26 * pad * c * c);
      pos.push(p.x + (Y.x * c + Zd.x * sn) * rr, p.y + (Y.y * c + Zd.y * sn) * rr, p.z + (Y.z * c + Zd.z * sn) * rr * 1.06);
    }
  }
  for (let i = 0; i < SEG; i++) for (let j = 0; j < SIDES; j++) {
    const a = i * (SIDES + 1) + j, b = a + SIDES + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  d.root.add(new THREE.Mesh(g, mats.skin));
  // 背侧覆瓦甲：鳞尖朝指尖
  const n = 11;
  const plates = new THREE.InstancedMesh(kit.scute, mats.scute, n);
  const m = new THREE.Matrix4();
  for (let k = 0; k < n; k++) {
    const sCurve = 0.1 + k / n * 0.84;
    const s = Math.max(0, (sCurve * (total + 3) - 3) / total);
    const { p, T, Y } = frameAt(sCurve);
    const X = new THREE.Vector3().crossVectors(T, Y).normalize();
    const r = radiusAt(s);
    m.makeBasis(X, T, Y).scale(new THREE.Vector3(r * 0.72, r * 0.85, r * 0.3));
    m.setPosition(p.clone().addScaledVector(Y, r * 0.8));
    plates.setMatrixAt(k, m);
  }
  d.root.add(plates);
  // 爪甲：贴合趾端粗细，沿末端切线回钩向掌侧
  const end = frameAt(1);
  const talon = new THREE.Mesh(kit.talon, mats.talon);
  const X = new THREE.Vector3().crossVectors(end.T, end.Y).normalize();
  const k = radiusAt(1) * 1.08 / 2.7;
  talon.matrixAutoUpdate = false;
  talon.matrix.makeBasis(end.T, end.Y, X).scale(new THREE.Vector3(k, k, k)).setPosition(end.p.clone().addScaledVector(end.T, -radiusAt(1) * 0.4));
  d.root.add(talon);
  return g;
}

export type LimbPose =
  | { kind: 'spread'; splay?: number }
  /** 握珠：球心在局部坐标、半径为局部单位 */
  | { kind: 'grasp'; center: THREE.Vector3; radius: number };

/** 爪数：五爪 = 四前趾 + 对握趾；四爪 = 三前趾 + 对握趾；三爪 = 三前趾。 */
export type ClawCount = 3 | 4 | 5;

export function createFiveClawLimb(kit: LimbKit, mats: LimbMaterials, pose: LimbPose, claws: ClawCount = 5) {
  const root = new THREE.Group();
  root.name = 'five-claw-limb';
  root.add(new THREE.Mesh(kit.arm, mats.skin));
  const plating = new THREE.InstancedMesh(kit.scute, mats.scute, kit.armScutes.length);
  kit.armScutes.forEach((m, i) => plating.setMatrixAt(i, m));
  root.add(plating);

  const palm = new THREE.Vector3(...PALM_TIP);
  const frontAll = [
    { lengths: [11.5, 10.2, 8.6], th: 4.0 },
    { lengths: [13, 11.5, 9.5], th: 4.2 },
    { lengths: [12.4, 11, 9], th: 4.1 },
    { lengths: [10.6, 9.4, 7.8], th: 3.8 },
  ];
  const thumbSpec = { lengths: [9, 7.8], th: 4.0 };   // 对握趾
  // 趾少时每趾更粗壮，整只爪的分量不缩水
  const front = claws === 5 ? frontAll : frontAll.slice(0, 3).map(s => ({ lengths: s.lengths.map(l => l * 1.06), th: s.th * 1.12 }));
  const hasThumb = claws >= 4;
  const specs = hasThumb ? [...front, thumbSpec] : front;
  const digits: Digit[] = specs.map(s => buildDigitSkeleton(s.lengths, s.th));
  digits.forEach(d => root.add(d.root));
  const setCurl = (d: Digit, c: number[]) => d.joints.forEach((j, i) => { j.rotation.z = -(c[i] ?? c[c.length - 1]); });

  if (pose.kind === 'spread') {
    // 四趾在画面平面扇形张开，略向下钩；对握趾从腕内侧向后伸
    const splay = pose.splay ?? 1;
    // 参照九龙壁：四趾呈星形放射张开，而不是一排向下垂
    const fan = front.length === 4 ? [1.25, 0.45, -0.35, -1.1] : [1.05, 0.05, -0.95];
    const mid = (front.length - 1) / 2;
    fan.forEach((a, i) => {
      const d = digits[i];
      d.root.position.copy(palm).add(new THREE.Vector3(-1, a * 7, (i - mid) * 2.2));
      d.root.rotation.set((i - mid) * 0.18, 0, a * splay - 0.12);
      d.rest = [0.14, 0.3, 0.45];
      setCurl(d, d.rest);
    });
    if (hasThumb) {
      const thumb = digits[front.length];
      thumb.root.position.set(66, -14, 3);
      thumb.root.rotation.set(0.25, 0, -1.75);
      thumb.rest = [0.3, 0.5];
      setCurl(thumb, thumb.rest);
    }
  } else {
    // 握珠：五趾绕球周分布，先外张再向球心弯，求解每趾弯度使爪尖贴住球面
    const { center, radius } = pose;
    const axis = center.clone().sub(palm).normalize();
    const base = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis);
    const phis = specs.map((_, i) => 0.35 + i * (Math.PI * 2 / specs.length));
    root.updateMatrixWorld(true);
    digits.forEach((d, i) => {
      const phi = phis[i];
      const ring = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), phi);
      const q = base.clone().multiply(ring);
      d.root.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.35));
      d.root.position.copy(palm).add(new THREE.Vector3(-2, 6.5, 0).applyQuaternion(q));
      const target = radius + specs[i].th * 0.7;
      let lo = 0, hi = 1.1;
      const tipOf = () => {
        root.updateMatrixWorld(true);
        const last = d.joints[d.joints.length - 1];
        const len = specs[i].lengths[specs[i].lengths.length - 1];
        return new THREE.Vector3(len, 0, 0).applyMatrix4(last.matrixWorld)
          .applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert());
      };
      for (let k = 0; k < 22; k++) {
        const mid = (lo + hi) / 2;
        setCurl(d, [mid, mid, mid]);
        if (tipOf().distanceTo(center) > target) lo = mid; else hi = mid;
      }
      d.rest = d.joints.map(() => lo);
      setCurl(d, d.rest);
    });
  }
  root.updateMatrixWorld(true);
  const skins = digits.map(d => skinDigit(d, kit, mats));
  const baseQuat = digits.map(d => d.root.quaternion.clone());
  const zAxis = new THREE.Vector3(0, 0, 1);
  const flex = new THREE.Quaternion();
  root.traverse(o => { o.frustumCulled = false; });
  return {
    root,
    /** 生命动作：握珠时整趾轻轻收紧，张爪时缓慢屈伸。amount=0 时保持静止。 */
    animate: (seconds: number, phase: number, amount: number) => {
      digits.forEach((d, i) => {
        const w = amount * (pose.kind === 'grasp' ? 0.03 : 0.07) * Math.sin(seconds * 1.1 + phase + i * 0.45);
        d.root.quaternion.copy(baseQuat[i]).multiply(flex.setFromAxisAngle(zAxis, -w));
      });
    },
    dispose: () => skins.forEach(g => g.dispose()),
  };
}
