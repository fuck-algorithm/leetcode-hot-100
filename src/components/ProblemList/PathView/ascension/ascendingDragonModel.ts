import * as THREE from 'three';
import { createChineseDragonModel, taperedTube } from '../trail/chineseDragonModel';
import { dragonPalette } from '../trail/dragonPalette';
import { applyInkGold, createInkUniforms, DEFORM_SAMPLES, HEAD_SLOT, InkOptions, LIT_SLOT, PartRef, partRef, SLOT_COUNT } from './inkGoldShader';
import { PartId } from './dragonGrowth';
import { ClawCount, createFiveClawLimb, createLimbKit } from './fiveClawLimb';

type P3 = [number, number, number];

/**
 * 升龙中心线（尾 → 首），世界坐标：y 向上，z 朝向观者。
 * 三处转弯带真实纵深，身体在空间里来回穿插，而不是平面正弦波。
 */
export const ASCENDING_SPINE: P3[] = [
  [-40, -745, -30], [55, -735, 0], [170, -690, 40], [222, -600, 90], [135, -510, 140],
  [-50, -440, 150], [-205, -345, 90], [-250, -205, 0], [-165, -85, -90], [25, 0, -120],
  [195, 90, -60], [250, 220, 40], [165, 345, 120], [-15, 405, 140], [-145, 470, 95],
  [-170, 590, 60], [-70, 650, 80],
];

/** 三停分界：尾 0–0.34 / 躯 0.34–0.76 / 颈 0.76–1。 */
export const HIND_LIMB_T = 0.37;
export const FORE_LIMB_T = 0.69;
const HEAD_SCALE = 108;
/** 飞行中龙首相对颈端的最大偏转（弧度） */
const MAX_HEAD_TURN = 1.48;
const HEAD_SOCKET: P3 = [0, 0.5, -0.72];
const NECK_END_R = 0.4 * HEAD_SCALE;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const gauss = (x: number, c: number, w: number) => Math.exp(-((x - c) * (x - c)) / (2 * w * w));

/** 当前构建中的形态粗细：身躯倍数、颈根随龙首放大的倍数（仅在 createAscendingDragon 同步构建期间使用） */
let bodyGirth = 1, neckBoost = 1;

/** 粗细曲线：尾部渐细，胸胯隆起，颈部收束后与龙首颈根对接。 */
export function radiusAt(t: number) {
  return baseRadius(t) * (bodyGirth + (neckBoost - bodyGirth) * smooth(0.75, 0.95, t));
}

function baseRadius(t: number) {
  // 尾端不收成针，保留一截粗度接火焰尾
  let r = 9 + 31 * Math.pow(smooth(0, 0.3, t), 0.8);
  r += 3 * gauss(t, HIND_LIMB_T, 0.03) + 4 * gauss(t, FORE_LIMB_T, 0.035);
  r += 2 * Math.sin(Math.PI * clamp01((t - 0.34) / 0.42));
  const neck = smooth(0.75, 0.92, t);
  r = r * (1 - neck) + (NECK_END_R * 0.94) * neck;
  r += smooth(0.95, 1, t) * NECK_END_R * 0.06;
  return r;
}

/** 背脊朝向绕切线的扭转角：转弯处露出腹甲，颈端回正以接龙首侧面。 */
const twistAt = (t: number) => -0.15 * (1 - t) + 0.85 * Math.sin(t * Math.PI * 3.2) * (1 - smooth(0.8, 1, t));

export interface SpineFrame { p: THREE.Vector3; T: THREE.Vector3; D: THREE.Vector3; L: THREE.Vector3 }

export function spineFrame(curve: THREE.CatmullRomCurve3, t: number): SpineFrame {
  const p = curve.getPointAt(t);
  const T = curve.getTangentAt(t).normalize();
  const S = new THREE.Vector3(-T.y, T.x, 0).normalize();
  const B = new THREE.Vector3().crossVectors(T, S).normalize();
  const a = twistAt(t);
  const D = S.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)).normalize();
  const L = new THREE.Vector3().crossVectors(T, D).normalize();
  return { p, T, D, L };
}

/**
 * 龙身鳞：尖尾盾鳞。圆钝的根部藏在上一片之下，尖端朝尾；中央一道隆起的脊，
 * 边缘压暗一圈（顶点色），叠在一起才读得出「一片一片」，而不是一枚枚金币。
 * 局部：+Y 为鳞尖方向，+Z 为法线。
 */
export function dragonScaleGeometry() {
  const RINGS = 5, N = 20;
  const pos: number[] = [0, -0.05, 0.16], col: number[] = [1, 1, 1], idx: number[] = [];
  for (let ring = 1; ring <= RINGS; ring++) {
    const r = ring / RINGS;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      // 尖端（+Y）收窄拉长，根部（-Y）圆钝
      const tip = Math.max(0, c);
      const x = sn * 0.82 * (1 - 0.55 * tip * tip) * r;
      const y = (c > 0 ? c * 1.25 : c * 0.85) * r;
      const keel = 0.07 * Math.max(0, 1 - Math.abs(x) * 4) * (0.4 + 0.6 * Math.max(0, y));
      const z = 0.16 * (1 - r * r) + keel * (1 - r) + 0.03 * (1 - r);
      pos.push(x, y, z);
      const shade = ring === RINGS ? 0.42 : ring === RINGS - 1 ? 0.78 : 1 - 0.04 * ring;
      col.push(shade, shade * 0.97, shade * 0.92);
    }
  }
  for (let i = 0; i < N; i++) idx.push(0, 1 + i, 1 + (i + 1) % N);
  for (let ring = 0; ring < RINGS - 1; ring++) for (let i = 0; i < N; i++) {
    const a = 1 + ring * N + i, b = 1 + ring * N + (i + 1) % N;
    idx.push(a, a + N, b, b, a + N, b + N);
  }
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface FollowOptions {
  /** 龙首朝向（世界坐标），与 headWeight 一起使用 */
  headForward?: THREE.Vector3;
  /** 0 = 龙首保持与身体的静止相对角度，1 = 完全朝 headForward */
  headWeight?: number;
}

export interface DragonForm {
  /** 爪数；0 = 蛟，尚未生出四肢 */
  claws?: 0 | ClawCount;
  /** 龙首相对放大倍数：幼体头大身短 */
  headBoost?: number;
  /** 身躯粗细倍数：幼体圆壮 */
  girth?: number;
}

/**
 * @param slots 每个部位对应的路径下标（着色器槽位）；缺省的部位恒亮
 * @param form 形态：爪数、头身比例
 */
export function createAscendingDragon(slots: Partial<Record<PartId, number>>, form: DragonForm = {}) {
  const claws = form.claws ?? 5;
  bodyGirth = form.girth ?? 1;
  neckBoost = form.headBoost ?? 1;
  const root = new THREE.Group();
  root.name = 'ascending-dragon';
  const palette = dragonPalette(false);
  const uniforms = createInkUniforms();
  const slotOf = (part: PartId) => slots[part] ?? LIT_SLOT;
  const ref = (part: PartId, j: number, m: number) => partRef(slotOf(part), j, m);
  /** 部位整件完成（小关通关）后才有生命动作 */
  const done = (part: PartId) => uniforms.uFill.value[slotOf(part)] >= 1;
  /** 常数归属的材质 → 槽位，供拾取 */
  const materialSlot = new Map<THREE.Material, number>();
  /** 按部位收集的物体，供按形态显隐 */
  const parts: Record<PartId, THREE.Object3D[]> = {
    tail: [], whiskers: [], body: [], belly: [], spikes: [], antlers: [], clouds: [],
    mane: [], elbow: [], hindLimbs: [], crown: [], graspLimb: [], pearl: [], farLimb: [],
  };
  const curve = new THREE.CatmullRomCurve3(ASCENDING_SPINE.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const length = curve.getLength();
  // 静止标架表（局部坐标）：飞行变形以它为基准
  const restP: THREE.Vector3[] = [], restQ: THREE.Quaternion[] = [];
  for (let i = 0; i < DEFORM_SAMPLES; i++) {
    const f = spineFrame(curve, i / (DEFORM_SAMPLES - 1));
    restP.push(f.p);
    restQ.push(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.T, f.D, f.L)));
  }
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const mat = (params: THREE.MeshPhysicalMaterialParameters, opts: InkOptions) => {
    const m = new THREE.MeshPhysicalMaterial(params);
    applyInkGold(m, uniforms, opts);
    if (opts.part !== 'attr') materialSlot.set(m, opts.part[0]);
    materials.push(m);
    return m;
  };
  const ATTR: InkOptions = { move: 'attr', part: 'attr' };
  // 鳞下皮肤与鳞片同一路金色：飞行中颈端露出时不显成一截深褐的杆
  const skin = mat({ color: '#c08a2a', roughness: 0.38, metalness: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.35, envMapIntensity: 0.8 }, ATTR);
  const scaleMat = mat({ color: '#ffffff', vertexColors: true, roughness: 0.3, metalness: 0.62, clearcoat: 0.4, clearcoatRoughness: 0.25, side: THREE.DoubleSide, envMapIntensity: 0.8 }, ATTR);
  const bellyMat = mat({ color: '#ffffff', vertexColors: true, roughness: 0.5, metalness: 0.15, clearcoat: 0.25, envMapIntensity: 0.5 }, ATTR);
  const spikeMat = mat({ color: '#a8701e', roughness: 0.32, metalness: 0.72, clearcoat: 0.4, envMapIntensity: 0.9 }, ATTR);
  /** 沿脊柱按 t 均分成 m 件 */
  const band = (t: number, m: number, tMax = 1) => Math.min(m - 1, Math.floor(t / tMax * m));
  const partAttr = (refs: PartRef[], instanced: boolean) => {
    const a = new Float32Array(refs.length * 3);
    refs.forEach((r, i) => a.set(r, i * 3));
    return instanced ? new THREE.InstancedBufferAttribute(a, 3) : new THREE.Float32BufferAttribute(a, 3);
  };

  const frames: SpineFrame[] = [];
  const SEG = Math.ceil(length / 5);
  for (let i = 0; i <= SEG; i++) frames.push(spineFrame(curve, i / SEG));
  const arcLen = (i: number) => i / SEG * length;

  // ---- 躯干：沿中心线按扭转标架扫掠，腹面略扁，背脊略隆 ----
  {
    const sides = 36;
    const pos: number[] = [], spineT: number[] = [], idx: number[] = [], refs: PartRef[] = [];
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, f = frames[i], r = radiusAt(t);
      const muscle = 1 + 0.025 * Math.sin(arcLen(i) / 23);
      const bodyRef = ref('body', band(t, 5), 5);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        const k = (c < 0 ? 0.9 : 1 + 0.05 * c * c) * muscle;
        pos.push(f.p.x + (f.D.x * c + f.L.x * s) * r * k, f.p.y + (f.D.y * c + f.L.y * s) * r * k, f.p.z + (f.D.z * c + f.L.z * s) * r * k);
        spineT.push(t);
        refs.push(bodyRef);
      }
    }
    // 绕向必须让法线朝外（D×L 与切线同向），否则正面被剔除、看到的是管子内壁
    for (let i = 0; i < SEG; i++) for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j, b = a + sides + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSpineT', new THREE.Float32BufferAttribute(spineT, 1));
    g.setAttribute('aPart', partAttr(refs, false));
    g.setIndex(idx);
    g.computeVertexNormals();
    geometries.push(g);
    const body = new THREE.Mesh(g, skin);
    parts.body.push(body);
    body.name = 'ascending-body';
    root.add(body);
  }

  // ---- 腹甲：腹面一整条分节甲带，每节边缘略翘起 ----
  {
    const cols = 16, half = 1.15;
    const pos: number[] = [], spineT: number[] = [], idx: number[] = [], col: number[] = [], refs: PartRef[] = [];
    const cream = new THREE.Color('#e9c77c'), seam = new THREE.Color('#8a5a1e'), edge = new THREE.Color('#c99a3e');
    const rows = SEG;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, f = frames[i], r = radiusAt(t);
      const plate = Math.max(6, r * 0.42);
      const s = (arcLen(i) / plate) % 1;
      const rib = s < 0.82 ? s / 0.82 : (1 - s) / 0.18;
      for (let j = 0; j <= cols; j++) {
        const a = Math.PI - half + (j / cols) * half * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        const edgeFade = 1 - Math.pow(Math.abs(j / cols - 0.5) * 2, 3);
        // 与躯干同一肌肉起伏，否则腹甲会被埋进皮肤下
        const k = 0.9 * (1 + 0.025 * Math.sin(arcLen(i) / 23)) * (1.018 + 0.1 * Math.pow(rib, 1.6) * edgeFade);
        pos.push(f.p.x + (f.D.x * c + f.L.x * sn) * r * k, f.p.y + (f.D.y * c + f.L.y * sn) * r * k, f.p.z + (f.D.z * c + f.L.z * sn) * r * k);
        spineT.push(t);
        refs.push(ref('belly', band(t, 9), 9));
        // 每节腹甲奶白，节间压一道深色缝，两侧边缘偏金，与鳞片区分得开
        const cc = cream.clone().lerp(edge, 1 - edgeFade).lerp(seam, s > 0.86 ? 0.75 : 0);
        col.push(cc.r, cc.g, cc.b);
      }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j, b = a + cols + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSpineT', new THREE.Float32BufferAttribute(spineT, 1));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aPart', partAttr(refs, false));
    g.setIndex(idx);
    g.computeVertexNormals();
    geometries.push(g);
    const belly = new THREE.Mesh(g, bellyMat);
    parts.belly.push(belly);
    belly.name = 'ventral-plates';
    root.add(belly);
  }

  // ---- 鳞甲：覆瓦状实例鳞片，鳞尖朝尾，避开腹甲带 ----
  {
    const geo = dragonScaleGeometry();
    const placements: { m: THREE.Matrix4; t: number; c: THREE.Color }[] = [];
    const dummy = new THREE.Object3D();
    const base = new THREE.Color('#d99a1e'), hi = new THREE.Color('#f3c95a'), dark = new THREE.Color('#8a520c');
    let row = 0;
    // 鳞片铺到颈端前一点：再往后会从静止龙首的头顶冒出来（颈端露出时由同为金色的皮肤兜底）
    for (let s = 6; s < length * 0.985; row++) {
      const t = s / length, r = radiusAt(t);
      const step = Math.max(3.6, r * 0.4);
      const f = spineFrame(curve, t);
      const around = Math.max(6, Math.round((Math.PI * 2 * r * 0.72) / Math.max(3.4, r * 0.36)));
      for (let j = 0; j < around; j++) {
        const a = -Math.PI * 0.66 + ((j + (row % 2) * 0.5) / around) * Math.PI * 1.32;
        const c = Math.cos(a), sn = Math.sin(a);
        const n = f.D.clone().multiplyScalar(c).addScaledVector(f.L, sn).normalize();
        // 与躯干扫掠用同一截面与肌肉起伏，鳞片才贴在皮肤上而不是被埋进去
        const muscle = 1 + 0.025 * Math.sin(s / 23);
        dummy.position.copy(f.p).addScaledVector(n, r * (c < 0 ? 0.9 : 1 + 0.05 * c * c) * muscle * 1.015);
        const y = f.T.clone().negate();
        const x = new THREE.Vector3().crossVectors(y, n).normalize();
        const yy = new THREE.Vector3().crossVectors(n, x).normalize();
        dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, yy, n));
        const w = Math.PI * 2 * r * 0.72 / around * 0.62;
        dummy.scale.set(w * 1.12, step * 1.18, Math.max(1.4, r * 0.13));
        dummy.position.addScaledVector(f.T, -step * 0.35);
        dummy.updateMatrix();
        const tint = base.clone().lerp(hi, 0.1 + 0.3 * Math.max(0, c) + 0.08 * Math.sin(row * 1.7 + j * 2.3)).lerp(dark, 0.25 * Math.max(0, -c));
        placements.push({ m: dummy.matrix.clone(), t, c: tint });
      }
      s += step;
    }
    geo.setAttribute('aSpineT', new THREE.InstancedBufferAttribute(Float32Array.from(placements.map(p => p.t)), 1));
    geo.setAttribute('aPart', partAttr(placements.map(p => ref('body', band(p.t, 5), 5)), true));
    geometries.push(geo);
    const scales = new THREE.InstancedMesh(geo, scaleMat, placements.length);
    placements.forEach((p, i) => { scales.setMatrixAt(i, p.m); scales.setColorAt(i, p.c); });
    scales.name = 'imbricated-scales';
    root.add(scales);
    parts.body.push(scales);
  }

  // ---- 背棘：参照 #13，一排与身体同色的金色尖刺，从颈后一直排到尾尖，后掠 ----
  {
    const cone = new THREE.ConeGeometry(1, 1, 7, 1);
    cone.translate(0, 0.5, 0);
    const items: { m: THREE.Matrix4; t: number }[] = [];
    const m = new THREE.Matrix4();
    for (let s = 4; s < length * 0.93;) {
      const t = s / length, r = radiusAt(t);
      const f = spineFrame(curve, t);
      const h = (7 + r * 0.75) * (0.8 + 0.2 * Math.sin(s * 0.7));
      const up = f.D.clone().multiplyScalar(Math.cos(0.75)).addScaledVector(f.T, -Math.sin(0.75)).normalize();
      const x = new THREE.Vector3().crossVectors(up, f.T).normalize();
      const z = new THREE.Vector3().crossVectors(x, up).normalize();
      m.makeBasis(x, up, z).scale(new THREE.Vector3(r * 0.13 + 1.2, h, r * 0.1 + 1));
      m.setPosition(f.p.clone().addScaledVector(f.D, r * 0.9));
      items.push({ m: m.clone(), t });
      s += Math.max(6, r * 0.42);
    }
    cone.setAttribute('aSpineT', new THREE.InstancedBufferAttribute(Float32Array.from(items.map(i => i.t)), 1));
    cone.setAttribute('aPart', partAttr(items.map(i => ref('spikes', band(i.t, 14, 0.93), 14)), true));
    geometries.push(cone);
    const spikes = new THREE.InstancedMesh(cone, spikeMat, items.length);
    items.forEach((it, i) => spikes.setMatrixAt(i, it.m));
    spikes.name = 'dorsal-spikes';
    root.add(spikes);
    parts.spikes.push(spikes);
  }

  // ---- 火焰形毛束（尾鳍、颈鬃、肘毛） ----
  const tuftMats = new Map<string, THREE.Material>();
  const tuftMat = (part: PartRef, moveT: number) => {
    const mt = Math.round(moveT * 100) / 100;
    const key = `${part.join(',')}:${mt}`;
    if (!tuftMats.has(key)) tuftMats.set(key, mat({ color: '#c48a24', roughness: 0.38, metalness: 0.6, clearcoat: 0.3, side: THREE.DoubleSide, envMapIntensity: 0.8 }, { move: mt, part }));
    return tuftMats.get(key)!;
  };
  const tuft = (pts: THREE.Vector3[], radius: number, part: PartRef, moveT: number, parent: THREE.Object3D = root) => {
    const g = taperedTube(pts.map(p => [p.x, p.y, p.z] as P3), radius, 28, 10);
    geometries.push(g);
    const m = new THREE.Mesh(g, tuftMat(part, moveT));
    parent.add(m);
    return m;
  };
  // 尾鳍：七片火焰叶在画面平面内扇形展开，叶尖回卷；尾鳍完成后绕尾根摆动
  const tailPivot = new THREE.Group();
  {
    const f = spineFrame(curve, 0.006);
    const back = f.T.clone().negate();
    const S = new THREE.Vector3(-back.y, back.x, 0).normalize();
    tailPivot.position.copy(f.p);
    // 幼体头大，尾鳍也相应放大：第一关第一件奖励要看得清
    tailPivot.scale.setScalar(form.headBoost ?? 1);
    root.add(tailPivot);
    const tailGroup = new THREE.Group();
    tailGroup.name = 'flame-tail';
    tailGroup.position.copy(f.p).negate();
    tailPivot.add(tailGroup);
    // 尾鳍：参照 #13，尾端收成一簇后掠的金色长刺，与背棘连成一体
    const tailCone = new THREE.ConeGeometry(1, 1, 7, 1);
    tailCone.translate(0, 0.5, 0);
    tailCone.setAttribute('aSpineT', new THREE.InstancedBufferAttribute(new Float32Array(9).fill(0), 1));
    // 尾鳍三叶：左、中、右各三根为一件
    tailCone.setAttribute('aPart', partAttr(Array.from({ length: 9 }, (_, k) => ref('tail', Math.floor(k / 3), 3)), true));
    geometries.push(tailCone);
    const tailSpikes = new THREE.InstancedMesh(tailCone, spikeMat, 9);
    const tm = new THREE.Matrix4();
    [-1.0, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1.0].forEach((a, k) => {
      const dir = back.clone().multiplyScalar(Math.cos(a)).addScaledVector(S, Math.sin(a)).normalize();
      const x = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize();
      const z = new THREE.Vector3().crossVectors(x, dir).normalize();
      const len = 120 - Math.abs(a) * 50;
      tm.makeBasis(x, dir, z).scale(new THREE.Vector3(7 - Math.abs(a) * 2, len, 4));
      tm.setPosition(f.p.clone().addScaledVector(back, -4).add(new THREE.Vector3(0, 0, (k % 3 - 1) * 3)));
      tailSpikes.setMatrixAt(k, tm);
    });
    tailGroup.add(tailSpikes);
    parts.tail.push(tailPivot);
  }
  // 颈鬃：沿颈背向后飘；颈部点亮后绕各自根部飘动
  const manes: { pivot: THREE.Group; axis: THREE.Vector3; t: number; phase: number }[] = [];
  for (let k = 0; k < 18; k++) {
    const t = 0.76 + k * 0.012;
    const f = spineFrame(curve, t), r = radiusAt(t);
    const side = (k % 3) - 1;
    const b = f.p.clone().addScaledVector(f.D, r * 0.85).addScaledVector(f.L, side * r * 0.45);
    const len = 50 + (k % 4) * 12 + k * 1.5;
    const pivot = new THREE.Group();
    pivot.position.copy(b);
    root.add(pivot);
    tuft([
      new THREE.Vector3(),
      new THREE.Vector3().addScaledVector(f.D, 22).addScaledVector(f.T, -len * 0.25).addScaledVector(f.L, side * 10),
      new THREE.Vector3().addScaledVector(f.D, 34).addScaledVector(f.T, -len * 0.62).addScaledVector(f.L, side * 18),
      new THREE.Vector3().addScaledVector(f.D, 26 + (k % 2) * 14).addScaledVector(f.T, -len).addScaledVector(f.L, side * 22),
    ], 5 + (k % 3), ref('mane', Math.floor(k * 8 / 18), 9), t, pivot);
    manes.push({ pivot, axis: f.T.clone(), t, phase: k * 0.7 });
    parts.mane.push(pivot);
  }

  // ---- 四肢：肩胯处长出，五爪；前爪之一擒珠 ----
  const kit = createLimbKit();
  const limbs: { root: THREE.Group; animate: (s: number, p: number, a: number) => void; t: number; part: PartId }[] = [];
  /** 一只肢体三件：皮、甲、爪甲；part 部位从第 j0 件起，共 m 件 */
  const limbMats = (t: number, part: PartId, j0: number, m: number) => ({
    skin: mat({ color: '#b07a1c', roughness: 0.36, metalness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.85 }, { move: t, part: ref(part, j0, m) }),
    scute: mat({ color: '#d29a2e', roughness: 0.3, metalness: 0.65, clearcoat: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.7 }, { move: t, part: ref(part, j0 + 1, m) }),
    talon: mat({ color: '#ffffff', vertexColors: true, roughness: 0.25, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.2 }, { move: t, part: ref(part, j0 + 2, m) }),
  });
  // 肘毛：除擒珠臂外每臂三束，六件（二分查找）
  const elbowTotal = 3 * (claws === 5 ? 3 : 4);
  let elbowIndex = 0;
  const PEARL_R = 34;
  const placeLimb = (t: number, side: 1 | -1, scale: number, owner: { part: PartId; j0: number; m: number }, opts: { reach?: THREE.Vector3; grasp?: boolean; splay?: number; trail?: number; dir?: THREE.Vector3 } = {}) => {
    const f = spineFrame(curve, t), r = radiusAt(t);
    // 画面内朝外的方向：肢体从身体这一侧的轮廓边长出去，绝不横穿躯干
    const outward = opts.dir
      ? new THREE.Vector3(opts.dir.x, opts.dir.y, 0).normalize()
      : new THREE.Vector3(-f.T.y, f.T.x, 0).normalize().multiplyScalar(side);
    const anchor = opts.reach
      ? f.p.clone().addScaledVector(f.L, side * r * 0.55).addScaledVector(f.D, -r * 0.25)
      : f.p.clone().addScaledVector(outward, r * 0.3).add(new THREE.Vector3(0, 0, side * r * 0.3));
    const out = opts.reach
      ? opts.reach.clone().sub(anchor).normalize()
      : opts.dir ? opts.dir.clone().normalize()
      // 在画面平面里向身体外侧伸出（侧影清楚，不贴着身体），略向尾、向下；近侧一只朝观者、远侧一只朝后
      : outward.clone().addScaledVector(f.T, -(opts.trail ?? 0)).add(new THREE.Vector3(0, -0.3, side * 0.2)).normalize();
    let z = new THREE.Vector3(0, 0, 1).addScaledVector(out, -out.z).normalize();
    let y = new THREE.Vector3().crossVectors(z, out).normalize();
    if (y.y < 0) { y.negate(); z.negate(); }
    const basis = new THREE.Matrix4().makeBasis(out, y, z);
    let pose: Parameters<typeof createFiveClawLimb>[2] = { kind: 'spread', splay: opts.splay };
    if (opts.grasp && opts.reach) {
      const local = opts.reach.clone().sub(anchor).applyMatrix4(new THREE.Matrix4().extractRotation(basis).invert()).divideScalar(scale);
      pose = { kind: 'grasp', center: local, radius: PEARL_R / scale };
    }
    const limb = createFiveClawLimb(kit, limbMats(t, owner.part, owner.j0, owner.m), pose, claws || 5);
    limb.root.quaternion.setFromRotationMatrix(basis);
    limb.root.scale.setScalar(scale);
    limb.root.position.copy(anchor);
    // 肘后火焰毛（擒珠的前臂伸直，不挂肘毛，免得像多出一只爪）
    for (let k = 0; k < (opts.grasp ? 0 : 3); k++) {
      const spread = (k - 1) * 0.45;
      const dir = new THREE.Vector3(-Math.cos(spread * 0.5), -0.18 - Math.sin(spread) * 0.3, 0).normalize();
      const len = 26 - Math.abs(k - 1) * 6;
      const base = new THREE.Vector3(34, -22, 4 + k * 2);
      const side = new THREE.Vector3(-dir.y, dir.x, 0);
      tuft([
        base,
        base.clone().addScaledVector(dir, len * 0.35).addScaledVector(side, 3),
        base.clone().addScaledVector(dir, len * 0.7).addScaledVector(side, -1),
        base.clone().addScaledVector(dir, len).addScaledVector(side, 5),
      ], 4.2 - Math.abs(k - 1) * 0.8, ref('elbow', Math.floor(elbowIndex++ * 6 / elbowTotal), 6), t, limb.root);
      parts.elbow.push(limb.root.children[limb.root.children.length - 1]);
    }
    root.add(limb.root);
    parts[owner.part].push(limb.root);
    limbs.push({ ...limb, t, part: owner.part });
    return limb;
  };
  placeLimb(HIND_LIMB_T, 1, 1.65, { part: 'hindLimbs', j0: 0, m: 6 }, { splay: 0.9, trail: 0.3 });
  placeLimb(HIND_LIMB_T + 0.012, -1, 1.55, { part: 'hindLimbs', j0: 3, m: 6 }, { splay: 0.75, trail: 0.3 });
  const foreA = spineFrame(curve, FORE_LIMB_T);
  // 珠位：前臂伸展后掌心正前方，距离按臂长折算
  const anchorA = foreA.p.clone().addScaledVector(foreA.L, radiusAt(FORE_LIMB_T) * 0.55);
  const reachDir = new THREE.Vector3(250, 50, 90).normalize();
  const FORE_SCALE = 1.85;
  const grip = anchorA.clone().addScaledVector(reachDir, 76 * FORE_SCALE + PEARL_R * 0.9);
  // 五爪龙才擒珠；之前的形态前爪向珠位方向张开探出
  const graspOwner = { part: 'graspLimb' as PartId, j0: 0, m: 3 };
  if (claws === 5) placeLimb(FORE_LIMB_T, 1, FORE_SCALE, graspOwner, { reach: grip, grasp: true });
  else placeLimb(FORE_LIMB_T, 1, FORE_SCALE, graspOwner, { splay: 1, dir: reachDir.clone().add(new THREE.Vector3(0, 0.2, 0)) });
  // 另一只前爪：与擒珠爪相对，向左上方张开探爪，略在身后
  placeLimb(FORE_LIMB_T + 0.01, -1, 1.7, { part: 'farLimb', j0: 0, m: 3 }, { splay: 1.1, dir: new THREE.Vector3(-0.8, 0.45, -0.3) });

  // ---- 龙珠 ----
  const pearlGroup = new THREE.Group();
  pearlGroup.name = 'dragon-pearl';
  const pearlMat = mat({ color: '#fff2c9', roughness: 0.12, metalness: 0.05, clearcoat: 1, emissive: new THREE.Color('#ffb53a'), emissiveIntensity: 0.55 }, { move: FORE_LIMB_T, part: ref('pearl', 0, 7) });
  const pearlGeo = new THREE.SphereGeometry(PEARL_R, 48, 32);
  geometries.push(pearlGeo);
  const pearl = new THREE.Mesh(pearlGeo, pearlMat);
  pearlGroup.add(pearl);
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2 + 0.3;
    const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.2 * Math.sin(a * 2));
    const side = new THREE.Vector3(-dir.y, dir.x, 0);
    tuft([
      dir.clone().multiplyScalar(PEARL_R * 0.92),
      dir.clone().multiplyScalar(PEARL_R + 14).addScaledVector(side, 10),
      dir.clone().multiplyScalar(PEARL_R + 30).addScaledVector(side, 5),
      dir.clone().multiplyScalar(PEARL_R + 46).addScaledVector(side, -8),
    ], 3.6, ref('pearl', k + 1, 7), FORE_LIMB_T, pearlGroup);
  }
  pearlGroup.position.copy(grip);
  root.add(pearlGroup);
  parts.pearl.push(pearlGroup);

  // ---- 龙首：沿用现有雕塑，按颈端标架定向（侧面，略仰） ----
  const head = createChineseDragonModel(false, { includeNeck: false });
  // 龙首原配色偏柠檬黄，压到与龙身一致的赤金。
  const goldKeys = new Set([palette.skin, palette.scales, palette.highlight].map(c => new THREE.Color(c).getHex()));
  const headMats = new Set<THREE.Material>();
  head.root.traverse(o => {
    if (o instanceof THREE.Mesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => headMats.add(m));
  });
  head.root.traverse(o => {
    if (!(o instanceof THREE.Mesh) || !['whisker-near', 'whisker-far', 'whisker-lower'].includes(o.name)) return;
    const p = o.geometry.getAttribute('position');
    const base = new THREE.Vector3(p.getX(0), p.getY(0), p.getZ(0));
    const k = 1.4;
    o.scale.setScalar(k);
    o.position.copy(base).multiplyScalar(1 - k);
  });
  const maneKeys = new Set([palette.mane, palette.maneLight].map(c => new THREE.Color(c).getHex()));
  headMats.forEach(m => {
    const pm = m as THREE.MeshPhysicalMaterial;
    if (pm.color && goldKeys.has(pm.color.getHex())) { pm.color.lerp(new THREE.Color('#9a5f10'), 0.35); pm.metalness = 0.6; pm.roughness = 0.34; }
    // 参照 #13：鬃毛也是金色，只靠明暗分层，不再用红橙
    if (pm.color && maneKeys.has(pm.color.getHex())) { pm.color.set(pm.color.getHex() === new THREE.Color(palette.mane).getHex() ? '#a8721c' : '#d9a23c'); pm.metalness = 0.55; pm.roughness = 0.4; }
    if (pm.color && pm.color.getHex() === 0xffffff) pm.metalness = 0.55;
    if (pm.color && pm.color.getHex() === new THREE.Color('#f2d99b').getHex()) { pm.color.set('#d8aa48'); pm.metalness = 0.65; pm.roughness = 0.3; }
  });
  // 龙首各件归属：须（双指针）、角（二叉树：角根 → 主干 → 前叉 → 外叉 → 角尖）、头鬃（回溯末件），其余随龙首
  const HEAD_PARTS: Record<string, [PartId, number, number]> = {
    'whisker-near': ['whiskers', 0, 4], 'whisker-follicle': ['whiskers', 0, 4], 'whisker-far': ['whiskers', 1, 4],
    'whisker-lower': ['whiskers', 2, 4], 'cheek-horn': ['whiskers', 3, 4],
    'horn-root': ['antlers', 0, 5], 'antler-near': ['antlers', 1, 5], 'antler-far': ['antlers', 1, 5],
    'antler-forward-prong': ['antlers', 2, 5], 'antler-outer-prong': ['antlers', 3, 5], 'antler-dark-tip': ['antlers', 4, 5],
    'mane-hair-batch': ['mane', 8, 9],
  };
  const headClones = new Map<string, THREE.Material>();
  const inkFor = (m: THREE.Material, part: PartRef) => {
    const key = `${m.uuid}|${part.join(',')}`;
    if (!headClones.has(key)) {
      const c = m.clone();
      applyInkGold(c, uniforms, { move: 1, part });
      materialSlot.set(c, part[0]);
      materials.push(c);
      headClones.set(key, c);
    }
    return headClones.get(key)!;
  };
  head.root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const spec = HEAD_PARTS[o.name];
    const part: PartRef = spec ? ref(spec[0], spec[1], spec[2]) : [HEAD_SLOT, 1, 1];
    o.material = Array.isArray(o.material) ? o.material.map(m => inkFor(m, part)) : inkFor(o.material, part);
    if (spec) parts[spec[0]].push(o);
  });
  const end = spineFrame(curve, 1);
  // 龙门在龙与观者之间：龙首正面朝向观者、微仰，正穿过门洞迎面飞来
  const forward = new THREE.Vector3(0.06, 0.32, 0.95).normalize();
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(forward, -forward.y).normalize();
  const xAxis = new THREE.Vector3().crossVectors(up, forward).normalize();
  const restQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, up, forward));
  head.root.quaternion.copy(restQuat);
  // 吻部略拉长，不过度变形
  const headScale = new THREE.Vector3(HEAD_SCALE * 0.96, HEAD_SCALE * 0.96, HEAD_SCALE * 1.08).multiplyScalar(form.headBoost ?? 1);
  head.root.scale.copy(headScale);
  const pivot = new THREE.Vector3(...HEAD_SOCKET).multiply(headScale);
  // 头后一圈向后炸开的金刺冠，取代软塌的毛发轮廓
  {
    const cone = new THREE.ConeGeometry(1, 1, 6, 1);
    cone.translate(0, 0.5, 0);
    geometries.push(cone);
    // 龙首部件整体用 t=1（点亮与游动都跟随龙首），不能复用按顶点取 t 的背棘材质
    // 冠刺（堆）：14 根分三件，中间一件为「堆顶」
    cone.setAttribute('aPart', partAttr(Array.from({ length: 14 }, (_, i) => ref('crown', i < 5 ? 0 : i < 9 ? 2 : 1, 3)), true));
    const crownMat = mat({ color: '#a8701e', roughness: 0.32, metalness: 0.72, clearcoat: 0.4, envMapIntensity: 0.9 }, { move: 1, part: 'attr' });
    const crown = new THREE.InstancedMesh(cone, crownMat, 14);
    const cm = new THREE.Matrix4();
    for (let i = 0; i < 14; i++) {
      const a = -1.35 + (i / 13) * 2.7;
      const base = new THREE.Vector3(Math.sin(a) * 0.72, 0.62 + Math.cos(a) * 0.55, -0.45 - Math.abs(Math.sin(a)) * 0.1);
      const dir = new THREE.Vector3(Math.sin(a) * 0.55, 0.25 + Math.cos(a) * 0.35, -1).normalize();
      const x = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize();
      if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
      const z = new THREE.Vector3().crossVectors(x, dir).normalize();
      const len = 0.9 + 0.7 * Math.cos(a * 0.9);
      cm.makeBasis(x, dir, z).scale(new THREE.Vector3(0.11, len, 0.09)).setPosition(base);
      crown.setMatrixAt(i, cm);
    }
    crown.name = 'spike-crown';
    head.root.add(crown);
    parts.crown.push(crown);
  }
  const socketWorld = end.p.clone();
  const placeHead = () => {
    head.root.position.copy(socketWorld).sub(pivot.clone().applyQuaternion(head.root.quaternion));
  };
  placeHead();
  root.add(head.root);
  /** 龙首「看向」方向：以静止朝向为基准，最多偏转 MAX_TURN。 */
  const MAX_TURN = 0.32;
  const lookQuat = new THREE.Quaternion();
  const restForward = new THREE.Vector3(0, 0, 1).applyQuaternion(restQuat);
  const gazeLocal = new THREE.Vector3();

  // 虹膜纤维是线段（不走变形着色器）：飞行时藏起，落位后再显示
  const headLines: THREE.Object3D[] = [];
  // 龙首自带的一截颈部（颈鳞、颈褶）与龙首刚性相连：飞行中龙首转向时它会从头后戳出，飞行时一并藏起
  head.root.traverse(o => { if (o instanceof THREE.LineSegments || o.name === 'neck-scales' || o.name === 'neck-fold') headLines.push(o); });
  // 落位后恢复成原本的显隐（颈鳞在静止时本就不显示，不能一律打开）
  const headLinesShown = headLines.map(o => o.visible);
  // 龙门裁切面：所有材质共用一个，缺省远在画外（不裁切）
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e7);
  materials.forEach(m => { m.clippingPlanes = [clipPlane]; });
  // 飞行在着色器里移动顶点，几何包围盒不再可靠：不做视锥剔除
  root.traverse(o => { o.frustumCulled = false; });
  let disposed = false;
  let lifeClock = 0;
  let awake = false;
  return {
    root, curve, uniforms, head, pearl: pearlGroup, length,
    /** 按部位收集的物体，供按形态显隐 */
    parts,
    /**
     * 射线命中 → 路径槽位（0–13）；龙首本体、恒亮件返回 -1。
     * 实例件读实例属性，扫掠件读顶点属性，其余按材质。
     */
    slotOfHit: (hit: THREE.Intersection): number => {
      const o = hit.object as THREE.Mesh;
      const attr = o.geometry?.getAttribute('aPart') as THREE.BufferAttribute | undefined;
      let slot = -1;
      if (attr && attr.count) {
        const i = o instanceof THREE.InstancedMesh ? hit.instanceId ?? -1 : hit.face ? hit.face.a : -1;
        if (i >= 0 && i < attr.count) slot = Math.round(attr.getX(i));
      } else {
        const m = Array.isArray(o.material) ? o.material[hit.face?.materialIndex ?? 0] : o.material;
        slot = materialSlot.get(m) ?? -1;
      }
      return slot >= 0 && slot < SLOT_COUNT - 2 ? slot : -1;
    },
    /**
     * 写入完成度（不重建模型）。
     * @param fills 各路径完成度 0–1，按路径下标（=槽位）
     * @param headLit 龙首是否点亮（通过第一大关）
     */
    setProgress: (fills: number[], headLit: boolean) => {
      const v = uniforms.uFill.value;
      for (let i = 0; i < HEAD_SLOT; i++) v[i] = i < fills.length ? fills[i] : 1;
      v[HEAD_SLOT] = headLit ? 1 : 0;
      v[LIT_SLOT] = 1;
      awake = fills.length > 0 && fills.every(f => f >= 1);
    },
    setHover: (slot: number) => { uniforms.uHover.value = slot; },
    /** 世界坐标下的身长 */
    worldLength: () => length * root.scale.x,
    /**
     * 让整条龙沿一条世界坐标路径游动：龙首在路径弧长 s0 处，身体沿路径向后排开。
     * frameAt(s) 给出路径在弧长 s 处的位置与标架（T 切向，D 背向，L = T×D）。
     */
    followPath: (frameAt: (s: number) => SpineFrame, s0: number, opts: FollowOptions = {}) => {
      const d = uniforms.uDeformTex.value.image.data as unknown as Float32Array;
      const k = root.scale.x, Lw = length * k;
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3();
      // 龙首朝前进方向：头顶尽量朝上
      let headQ: THREE.Quaternion | null = null;
      if (opts.headForward && (opts.headWeight ?? 0) > 0) {
        const f = opts.headForward.clone().normalize();
        // 近乎竖直飞时「上」不可用：向上飞头顶朝里（看得到脸），向下飞头顶朝外（仍是正脸，不倒置）
        const upRef = new THREE.Vector3(0, 1, 0).lerp(new THREE.Vector3(0, 0, f.y > 0 ? -1 : 1), THREE.MathUtils.smoothstep(Math.abs(f.y), 0.75, 0.97)).normalize();
        const u = upRef.addScaledVector(f, -upRef.dot(f)).normalize();
        const x = new THREE.Vector3().crossVectors(u, f).normalize();
        headQ = new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(x, u, f)).multiply(restQuat.clone().invert());
        // 龙首相对颈端最多偏 MAX_HEAD_TURN：再多，颈部就得在一小段里急弯，弯得比自身还粗时会向内翻折
        const fh = frameAt(s0);
        const neckEnd = new THREE.Quaternion().setFromRotationMatrix(m.makeBasis(fh.T, fh.D, fh.L)).multiply(restQ[DEFORM_SAMPLES - 1].clone().invert());
        const ang = neckEnd.angleTo(headQ);
        if (ang > MAX_HEAD_TURN) headQ = neckEnd.clone().slerp(headQ, MAX_HEAD_TURN / ang);
      }
      for (let i = 0; i < DEFORM_SAMPLES; i++) {
        const t = i / (DEFORM_SAMPLES - 1);
        const f = frameAt(s0 - (1 - t) * Lw);
        q.setFromRotationMatrix(m.makeBasis(f.T, f.D, f.L)).multiply(restQ[i].clone().invert());
        // 颈部最后一段随龙首转向逐渐弯过去：颈端与龙首保持静止时的相对关系，不会从头侧戳出来
        if (headQ) q.slerp(headQ, (opts.headWeight ?? 0) * THREE.MathUtils.smoothstep(t, 0.6, 1));
        p.copy(f.p).sub(root.position).divideScalar(k).sub(restP[i].clone().applyQuaternion(q));
        d.set([p.x, p.y, p.z, 1], i * 4);
        d.set([q.x, q.y, q.z, q.w], (DEFORM_SAMPLES + i) * 4);
      }
      uniforms.uDeformTex.value.needsUpdate = true;
      uniforms.uDeform.value = 1;
      headLines.forEach(o => { o.visible = false; });
    },
    /** 回到静止姿态 */
    clearPath: () => { uniforms.uDeform.value = 0; headLines.forEach((o, i) => { o.visible = headLinesShown[i]; }); },
    /** 化形效果：蓄力金光、扫身光带位置、龙门平面与门前金光 */
    setCharge: (v: number) => { uniforms.uCharge.value = v; },
    setSweep: (t: number) => { uniforms.uSweep.value = t; },
    setGateGlow: (gateZ: number, v: number) => { uniforms.uGateZ.value = gateZ; uniforms.uGateGlow.value = v; },
    /**
     * 按龙门平面裁切：'behind' 只画门后（z < gateZ）的部分，'front' 只画门前，'none' 不裁切。
     * 每条龙的材质从建成起就带着这一个裁切面（缺省远在画外），切换时只改平面、不重编着色器。
     */
    setClip: (side: 'behind' | 'front' | 'none', gateZ = 0) => {
      if (side === 'behind') clipPlane.set(new THREE.Vector3(0, 0, -1), gateZ);
      else if (side === 'front') clipPlane.set(new THREE.Vector3(0, 0, 1), -gateZ);
      else clipPlane.set(new THREE.Vector3(0, 0, 1), 1e7);
    },
    /** 每帧同步矩阵（着色器在龙根局部坐标里做变形） */
    syncMatrices: (camera: THREE.Camera) => {
      root.updateMatrixWorld();
      uniforms.uRoot.value.copy(root.matrixWorld);
      uniforms.uRootInv.value.copy(root.matrixWorld).invert();
      uniforms.uViewInv.value.copy(camera.matrixWorld);
    },
    setCurrent: (slot: number) => { uniforms.uCurrent.value = slot; },
    /** 把脊柱参数投到世界坐标，页面用来摆放云层、光点等 2D 层。 */
    pointAt: (t: number) => curve.getPointAt(clamp01(t)),
    headPoint: () => socketWorld.clone().add(new THREE.Vector3(0, 40, 0)),
    /** 审查用特写位置 */
    focus: { grasp: grip.clone(), hind: spineFrame(curve, HIND_LIMB_T).p.clone(), head: socketWorld.clone().add(new THREE.Vector3(60, 40, 0)) } as Record<string, THREE.Vector3>,
    /**
     * @param seconds 动画时钟（减少动态效果时恒为 0）
     * @param look 龙首应看向的世界坐标；null 回到自然姿态
     */
    update: (seconds: number, look: THREE.Vector3 | null = null, dt = 0) => {
      if (disposed) return;
      uniforms.uTime.value = seconds;
      // 生命动作：部位整件完成（小关通关）才活起来
      tailPivot.rotation.z = done('tail') ? 0.12 * Math.sin(seconds * 1.7) : 0;
      limbs.forEach((l, i) => l.animate(seconds, i * 0.8, done(l.part) ? 1 : 0));
      pearlGroup.rotation.z = done('pearl') ? seconds * 0.4 : 0;
      const maneAlive = done('mane');
      manes.forEach(m => {
        m.pivot.quaternion.setFromAxisAngle(m.axis, maneAlive ? 0.16 * Math.sin(seconds * 1.8 + m.phase) : 0);
      });
      // 龙首：任何阶段都会转头；全部路径完成（点睛）后眼珠才跟随，须发与下颌才开始动
      if (awake) lifeClock += dt;
      let target = restQuat;
      if (look) {
        const dir = look.clone().sub(socketWorld).normalize();
        const angle = Math.min(MAX_TURN, restForward.angleTo(dir));
        const axis = new THREE.Vector3().crossVectors(restForward, dir);
        if (axis.lengthSq() > 1e-6) {
          lookQuat.setFromAxisAngle(axis.normalize(), angle * 0.85).multiply(restQuat);
          target = lookQuat;
        }
        gazeLocal.copy(dir).applyQuaternion(head.root.quaternion.clone().invert());
      } else gazeLocal.set(0, 0, 1);
      head.root.quaternion.slerp(target, seconds === 0 ? 1 : 0.08);
      placeHead();
      head.update(awake ? lifeClock : 0, awake ? { x: gazeLocal.x * 0.09, y: gazeLocal.y * 0.07 } : { x: 0, y: 0 });
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      head.dispose();
      kit.dispose();
      root.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); if (o instanceof THREE.Mesh) geometries.push(o.geometry); });
      new Set(geometries).forEach(g => g.dispose());
      new Set(materials).forEach(m => m.dispose());
    },
  };
}

export type AscendingDragon = ReturnType<typeof createAscendingDragon>;
