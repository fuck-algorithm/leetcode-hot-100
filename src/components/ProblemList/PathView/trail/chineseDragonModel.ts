import * as THREE from 'three';
import { dragonPalette, dragonScalePigment } from './dragonPalette';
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
    d = Math.max(d, -e(side * 0.67, 0.65, 0.66, 0.25, 0.19, 0.26));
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

/** Curved overlapping shield, not an extruded 2D badge. +Z is the surface normal. */
export function scaleGeometry() {
  const p: number[] = [0, 0, 0.11], index: number[] = [];
  const n = 12;
  for (let ring = 1; ring <= 3; ring++) {
    const r = ring / 3;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const y = Math.cos(a);
      p.push(Math.sin(a) * (0.8 + y * 0.15) * r, y * r, 0.11 * (1 - r * r) + 0.025 * Math.sin(a * 2));
    }
  }
  for (let i = 0; i < n; i++) index.push(0, 1 + i, 1 + (i + 1) % n);
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) {
    const a = 1 + ring * n + i, b = 1 + ring * n + (i + 1) % n;
    index.push(a, a + n, b, b, a + n, b + n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  // The ring runs clockwise when viewed from +Z; reverse its winding.
  for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 龙首距离场雕塑与头鳞摆放的缓存（只依赖配色，与形态无关） */
const SCULPT_CACHE = new Map<string, THREE.BufferGeometry>();
const SCALE_CACHE = new Map<string, { transforms: THREE.Matrix4[]; colors: THREE.Color[] }>();

export function createChineseDragonModel(completed: boolean, options: { includeNeck?: boolean } = {}): ChineseDragonModel {
  const palette = dragonPalette(completed);
  const root = new THREE.Group();
  root.name = 'sculpted-chinese-dragon';
  const head = new THREE.Group();
  head.name = 'living-head';
  root.add(head);
  const materials: THREE.Material[] = [];
  const material = (color: string, roughness = 0.48, metalness = 0.12) => {
    const m = new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: 0.12, clearcoatRoughness: 0.4 });
    materials.push(m);
    return m;
  };
  const skin = material(palette.skin, 0.5, 0.22);
  const scaleMat = material(palette.scales, 0.46, 0.24);
  scaleMat.color.set('#ffffff');
  scaleMat.side = THREE.DoubleSide;
  const ridge = material(palette.highlight, 0.49, 0.18);
  const crease = material(completed ? '#344c26' : '#513a24', 0.75, 0);
  const horn = material(palette.horn, 0.48, 0.07);
  const hornTip = material(palette.hornTip, 0.56, 0.03);
  const maneMat = material(palette.mane, 0.65, 0.05);
  const maneLight = material(palette.maneLight, 0.63, 0.06);
  const tooth = material('#ddc79a', 0.34, 0.02);
  const accent = material(palette.flank, 0.5, 0.12);
  const oral = material('#24181a', 0.86, 0);
  const gum = material('#9e363e', 0.45, 0);
  const tongueMat = material('#d57479', 0.4, 0);
  const eyeWhite = material('#211c13', 0.25, 0);
  const iris = material('#f5ad22', 0.3, 0.1);
  const pupil = material('#070a08', 0.15, 0);
  const cornea = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.23, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false });
  materials.push(cornea);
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
  const sculpt = (field: SculptField, min: Point, max: Point, resolution: number, name: string, parent: THREE.Object3D = head) => {
    // 距离场雕塑与形态无关、耗时上秒：同一页面内只雕一次，之后复制几何体
    const cacheKey = `${name}:${resolution}:${palette.skin}`;
    const cached = SCULPT_CACHE.get(cacheKey);
    const mat = skin.clone();
    mat.color.set('#ffffff');
    mat.vertexColors = true;
    materials.push(mat);
    if (cached) return mesh(cached.clone(), mat, name, parent);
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
      const c = new THREE.Color(palette.skin);
      c.multiplyScalar(0.93 + grain * 0.035 + 0.06 * Math.sin(x * 9 + y * 5 + z * 12));
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    SCULPT_CACHE.set(cacheKey, geometry.clone());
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
  for (const s of [-1, 1]) {
    const pts: Point[] = [[s * 0.6, 1.25, -0.25], [s * 0.88, 1.77, -0.5], [s * 1.18, 2.16, -0.73], [s * 1.37, 2.56, -0.91], [s * 1.27, 2.9, -1.02]];
    const antler = strand(`antler-${s < 0 ? 'near' : 'far'}`, pts, 0.17, horn, head, 64, 14);
    const pos = antler.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const phase = i % 15 / 14 * Math.PI * 2;
      const amount = Math.sin(phase * 7 + Math.floor(i / 15) * 0.15) * 0.007;
      pos.setX(i, pos.getX(i) + amount);
      pos.setZ(i, pos.getZ(i) + amount * 0.7);
    }
    antler.geometry.computeVertexNormals();
    const hornCurve = new THREE.CatmullRomCurve3(pts.map(v));
    for (let ring = 0; ring < 9; ring++) {
      const t = 0.055 + ring * 0.057;
      const p = hornCurve.getPointAt(t);
      const ringMesh = mesh(new THREE.TorusGeometry(0.17 * Math.pow(1 - t, 0.72), 0.009, 5, 18), ring % 3 ? horn : hornTip, 'antler-growth-ridge');
      ringMesh.position.copy(p);
      ringMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hornCurve.getTangentAt(t));
    }
    strand('antler-forward-prong', [[s * 0.86, 1.73, -0.45], [s * 0.67, 2.08, -0.1], [s * 0.73, 2.43, 0.12]], 0.1, horn);
    strand('antler-outer-prong', [[s * 1.13, 2.1, -0.7], [s * 1.56, 2.2, -0.52], [s * 1.76, 2.52, -0.43]], 0.085, horn);
    strand('antler-dark-tip', [[s * 1.37, 2.56, -0.91], [s * 1.35, 2.75, -0.97], [s * 1.27, 2.9, -1.02]], 0.043, hornTip);
    ellipsoid('horn-root', [s * 0.6, 1.28, -0.25], [0.23, 0.16, 0.23], skin);
  }

  // Recessed eyes on BOTH sides, with radial iris fibres and a wet corneal surface.
  const eyes: THREE.Group[] = [];
  const eyelids: THREE.Mesh[] = [];
  const gazeGroups: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.name = s < 0 ? 'eye' : 'eye-far';
    eye.position.set(s * 0.65, 0.65, 0.66);
    eye.scale.setScalar(0.88);
    eye.rotation.y = s * 0.62;
    head.add(eye);
    eyes.push(eye);
    ellipsoid('eye-globe', [0, 0, 0], [0.225, 0.195, 0.18], eyeWhite, eye);
    const gazeGroup = new THREE.Group();
    gazeGroup.name = 'iris-tracking';
    eye.add(gazeGroup);
    gazeGroups.push(gazeGroup);
    ellipsoid('eye-iris', [0, 0, 0.152], [0.137, 0.137, 0.035], iris, gazeGroup);
    ellipsoid('vertical-pupil', [0, 0, 0.185], [0.018, 0.119, 0.01], pupil, gazeGroup);
    const fibreGeo = new THREE.BufferGeometry();
    const fibres: number[] = [];
    for (let i = 0; i < 70; i++) {
      const a = i / 70 * Math.PI * 2;
      fibres.push(Math.sin(a) * 0.06, Math.cos(a) * 0.075, 0.187, Math.sin(a + 0.05) * 0.143, Math.cos(a + 0.05) * 0.14, 0.17);
    }
    fibreGeo.setAttribute('position', new THREE.Float32BufferAttribute(fibres, 3));
    const fibreMat = new THREE.LineBasicMaterial({ color: '#62451c', transparent: true, opacity: 0.65 });
    materials.push(fibreMat);
    gazeGroup.add(new THREE.LineSegments(fibreGeo, fibreMat));
    ellipsoid('corneal-shell', [0, 0, 0.142], [0.15, 0.148, 0.068], cornea, eye).castShadow = false;
    const lid = ellipsoid('nictitating-eyelid', [0, 0.22, 0.09], [0.235, 0.02, 0.13], skin, eye);
    eyelids.push(lid);
    strand('upper-orbital-lid', [[-0.24, 0.01, 0], [-0.14, 0.13, 0.14], [0.09, 0.15, 0.14], [0.24, 0.07, 0]], 0.057, skin, eye);
    strand('lower-eyelid', [[-0.23, 0, 0], [-0.12, -0.15, 0.12], [0.1, -0.15, 0.12], [0.23, 0, 0]], 0.042, ridge, eye);
    strand('brow-bone', [[s * 0.27, 0.8, 0.9], [s * 0.59, 0.99, 0.87], [s * 0.9, 1.03, 0.55], [s * 1.05, 1.27, 0.07]], 0.075, skin);
    for (let j = 0; j < 4; j++) {
      strand('brow-crease', [[s * (0.3 + j * 0.11), 1.04 + j * 0.025, 0.78 - j * 0.06], [s * (0.4 + j * 0.12), 1.21, 0.66 - j * 0.08], [s * (0.48 + j * 0.12), 1.35, 0.39 - j * 0.05]], 0.011, crease);
    }
    // 鼻孔：**斜缝**而不是圆洞。两个圆洞是猪、圆洞正面看还像鼻环；
    // 龙的鼻孔是向斜上方开的窄缝，外侧有翻起的鼻翼边。
    const nostril = ellipsoid('nostril-depth', [s * 0.34, 0.19, 1.86], [0.085, 0.036, 0.05], oral);
    nostril.rotation.z = s * 0.55;
    nostril.rotation.x = -0.35;
    strand('nostril-rim', [[s * 0.22, 0.18, 1.95], [s * 0.31, 0.25, 1.93], [s * 0.43, 0.24, 1.87], [s * 0.47, 0.17, 1.83]], 0.024, ridge);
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
    strand('upper-lip', [[0, -0.16, 1.99], [s * 0.47, -0.18, 1.79], [s * 0.58, -0.19, 1.02], [s * 0.66, -0.08, 0.29]], 0.06, skin);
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
  const scaleGeo = scaleGeometry();

  const scaleKey = `skull-scales:${palette.scales}`;
  const cachedScales = SCALE_CACHE.get(scaleKey);
  const transforms: THREE.Matrix4[] = cachedScales ? cachedScales.transforms : [];
  const scaleColors: THREE.Color[] = cachedScales ? cachedScales.colors : [];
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
    const c = dragonScalePigment(completed, temple * (p.z < 0.7 ? 0.9 : 0.3), seed);
    scaleColors.push(c);
  };
  if (!cachedScales) for (let row = 0; row < 24; row++) for (let col = 0; col < 23; col++) {
    const x = -0.99 + col * 0.087 + (row % 2) * 0.043;
    const y = -0.08 + row * 0.073;
    addScale(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1), 0.052 + row * 0.0007, row * 23 + col);
  }
  if (!cachedScales) for (const s of [-1, 1]) for (let row = 0; row < 20; row++) for (let col = 0; col < 22; col++) {
    const y = -0.07 + row * 0.078;
    const z = -0.75 + col * 0.11 + (row % 2) * 0.055;
    addScale(new THREE.Vector3(s * 2, y, z), new THREE.Vector3(-s, 0, 0), 0.054, row * 47 + col);
  }
  if (!cachedScales) SCALE_CACHE.set(scaleKey, { transforms, colors: scaleColors });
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
    neckScales.setColorAt(row * 18 + col, new THREE.Color(palette.scales));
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
      const lock = strand(`mane-${s}-${i}`, pts, 0.062 + (i % 3) * 0.009, maneMat);
      maneLocks.push({ obj: lock, phase: i * 0.6 + s });
      for (let j = 0; j < 5; j++) {
        const offset = (j - 2) * 0.022;
        const hair = taperedTube(pts.map(([x, py, z]) => [x + s * 0.018, py + offset, z + 0.065]), 0.009 + (j % 2) * 0.003, 30, 6);
        hairBatches[j % 2].push(hair);
      }
    }
  }
  hairBatches.forEach((batch, i) => {
    const positions: number[] = [], normals: number[] = [], indices: number[] = [];
    for (const geometry of batch) {
      const offset = positions.length / 3;
      positions.push(...Array.from(geometry.getAttribute('position').array));
      normals.push(...Array.from(geometry.getAttribute('normal').array));
      indices.push(...Array.from(geometry.index!.array).map(index => index + offset));
      geometry.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    merged.setIndex(indices);
    const hair = mesh(merged, i ? maneMat : maneLight, 'mane-hair-batch');
    hair.castShadow = false;
    hair.receiveShadow = false;
  });
  for (const s of [-1, 1]) {
    const ear = ellipsoid('ear-cartilage', [s * 0.89, 0.8, -0.37], [0.18, 0.29, 0.12], skin);
    ear.rotation.z = -s * 0.55;
    const inner = ellipsoid('ear-interior', [s * 0.99, 0.84, -0.24], [0.07, 0.18, 0.03], accent);
    inner.rotation.z = -s * 0.55;
    strand('temple-colour-ridge', [[s * 0.88, 0.49, 0.17], [s * 0.94, 0.19, 0.18], [s * 0.84, -0.05, 0.12]], 0.035, accent);
    strand('cheek-fold-highlight', [[s * 0.72, 0.04, 0.54], [s * 0.79, -0.1, 0.42], [s * 0.65, -0.19, 0.32]], 0.02, ridge);
    strand('cheek-horn', [[s * 0.77, -0.06, 0.1], [s * 1.02, -0.05, -0.08], [s * 1.17, 0.12, -0.29]], 0.09, horn);
  }

  // Forehead crest and whisker follicles break up the polished toy-like silhouette.
  for (let i = 0; i < 7; i++) {
    strand('crown-crest', [[0, 1.43 - i * 0.045, 0.1 - i * 0.15], [0, 1.66, -i * 0.16], [0, 1.79, -0.2 - i * 0.15]], 0.09, ridge);
  }

  const whiskers: { mesh: THREE.Mesh; rest: Float32Array; phase: number; segments: number; sides: number }[] = [];
  const addWhisker = (name: string, pts: Point[], radius: number, phase: number, parent: THREE.Object3D = head) => {
    const segments = 56, sides = 7;
    const obj = strand(name, pts, radius, maneLight, parent, segments, sides);
    obj.frustumCulled = false;
    const attr = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.setUsage(THREE.DynamicDrawUsage);
    whiskers.push({ mesh: obj, rest: new Float32Array(attr.array), phase, segments, sides });
  };
  for (const s of [-1, 1]) {
    ellipsoid('whisker-follicle', [s * 0.48, -0.08, 1.7], [0.09, 0.075, 0.09], skin);
    addWhisker(s < 0 ? 'whisker-near' : 'whisker-far', [[s * 0.48, -0.06, 1.72], [s * 1.12, 0.12, 1.85], [s * 1.9, 0.02, 1.57], [s * 2.21, -0.49, 1.27], [s * 2.02, -0.99, 1.04]], 0.034, s === -1 ? 0 : 1.8);
    addWhisker('whisker-lower', [[s * 0.5, -0.17, 1.57], [s * 1.1, -0.34, 1.72], [s * 1.62, -0.63, 1.53], [s * 1.73, -1.15, 1.22]], 0.019, 3 + s);
    for (let i = 0; i < 8; i++) {
      const x = s * (0.06 + i * 0.06);
      addWhisker(`beard-${s}-${i}`, [[x, -0.37, 1.57 - i * 0.07], [x * 1.2, -0.69, 1.6 - i * 0.05], [x * 1.5, -1.12 - 0.12 * Math.sin(i), 1.25 - i * 0.04]], 0.024, i * 0.7, jaw);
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
    eyes.forEach(eye => { eye.scale.y = 0.88 * (1 - closure * 0.92); });
    eyelids.forEach(lid => { lid.position.y = 0.22 - closure * 0.19; lid.scale.y = 0.02 + closure * 0.17; });
    maneLocks.forEach(({ obj, phase }) => { obj.rotation.y = Math.sin(seconds * 1.2 + phase) * 0.012; });
    for (const w of whiskers) {
      const attr = w.mesh.geometry.getAttribute('position');
      for (let i = 0; i <= w.segments; i++) {
        const t = i / w.segments, weight = t * t;
        const dy = weight * (0.14 * Math.sin(seconds * 1.9 - t * 4.5 + w.phase) + 0.045 * Math.sin(seconds * 3.1 - t * 7 + w.phase));
        const dz = weight * 0.13 * Math.sin(seconds * 1.6 - t * 4 + w.phase);
        for (let j = 0; j <= w.sides; j++) {
          const n = (i * (w.sides + 1) + j) * 3;
          attr.setXYZ(n / 3, w.rest[n], w.rest[n + 1] + dy, w.rest[n + 2] + dz);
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
