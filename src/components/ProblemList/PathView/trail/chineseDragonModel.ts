import * as THREE from 'three';

/** Authored in code: no downloaded assets, textures or model-loader dependencies. */
export interface ChineseDragonModel {
  root: THREE.Group;
  update: (seconds: number) => void;
  dispose: () => void;
}

type Point = [number, number, number];
const vector = (p: Point) => new THREE.Vector3(...p);

/** A tube tapering to a fine tip; animated whiskers reuse this fixed topology. */
export function taperedTube(points: Point[], radius: number, segments = 32, sides = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map(vector));
  const geometry = new THREE.TubeGeometry(curve, segments, radius, sides, false);
  const position = geometry.getAttribute('position');
  for (let i = 0; i <= segments; i++) {
    const center = curve.getPointAt(i / segments);
    const taper = Math.max(0.015, Math.pow(1 - i / segments, 0.75));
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

export function createChineseDragonModel(completed: boolean): ChineseDragonModel {
  const root = new THREE.Group();
  root.name = 'procedural-chinese-dragon';
  const materials: THREE.MeshStandardMaterial[] = [];
  const material = (color: string, metalness = 0.25, roughness = 0.42) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness });
    materials.push(m);
    return m;
  };
  const gold = material(completed ? '#8fc84a' : '#d9a230', 0.48);
  const lightGold = material(completed ? '#c3e87a' : '#f4cf71', 0.4);
  const darkGold = material(completed ? '#416521' : '#895018', 0.35);
  const maneGold = material(completed ? '#648d2f' : '#ac6b20', 0.42);
  const ivory = material('#f3dfac', 0.12, 0.32);
  const hornDark = material('#a78448', 0.2);
  const mouth = material('#300f13', 0, 0.9);
  const gums = material('#873d35', 0, 0.7);
  const tongue = material('#be6260', 0, 0.58);
  const black = material('#170d08', 0.05, 0.28);
  const iris = material(completed ? '#d4f76b' : '#ffb62c', 0.35, 0.2);
  iris.emissive.set(completed ? '#739b1b' : '#b45a08');
  iris.emissiveIntensity = 0.25;
  const glint = material('#fff9dc', 0, 0.12);
  const sphere = new THREE.SphereGeometry(1, 24, 16);

  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material, name: string, parent = root) => {
    const obj = new THREE.Mesh(geometry, mat);
    obj.name = name;
    parent.add(obj);
    return obj;
  };
  const ellipsoid = (name: string, p: Point, scale: Point, mat: THREE.Material, parent = root) => {
    const obj = mesh(sphere, mat, name, parent);
    obj.position.set(...p);
    obj.scale.set(...scale);
    return obj;
  };
  const strand = (name: string, points: Point[], radius: number, mat: THREE.Material, parent = root) =>
    mesh(taperedTube(points, radius), mat, name, parent);

  // The neck enters at the top centre, exactly where the learning-path spine ends.
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 3.15, -0.28), new THREE.Vector3(0.12, 2.25, -0.25),
    new THREE.Vector3(0.47, 1.58, -0.18), new THREE.Vector3(0.7, 0.88, -0.1),
  ]);
  mesh(new THREE.TubeGeometry(neckCurve, 36, 0.25, 16, false), gold, 'neck');
  for (let i = 0; i < 7; i++) {
    strand(`neck-plate-${i}`, [[0.07 + i * 0.07, 2.23 - i * 0.19, 0.04], [0.24 + i * 0.07, 2.18 - i * 0.19, 0.1], [0.36 + i * 0.07, 2.11 - i * 0.19, 0.02]], 0.025, lightGold);
  }

  // Layered swept mane, with individual raised filaments rather than flat triangles.
  for (let i = 0; i < 13; i++) {
    const y = 1.32 - i * 0.17;
    const x = 0.68 + Math.sin(i * 0.3) * 0.15;
    const tipX = 1.48 + 0.23 * Math.sin(i * 1.7);
    const pts: Point[] = [[x, y, -0.12], [1.22, y + 0.1, 0], [tipX, y + 0.34, 0.05], [tipX + 0.1, y + 0.65, 0.02]];
    strand(`mane-${i}`, pts, 0.19, i % 3 === 0 ? lightGold : maneGold);
    strand(`mane-fibre-${i}`, pts.map(([px, py, pz]) => [px - 0.025, py + 0.02, pz + 0.14]), 0.028, lightGold);
  }

  // Paired antlers: thick curved main beams, two branches, and ridged roots.
  for (const far of [true, false]) {
    const x = far ? 0.57 : 0.02;
    const z = far ? -0.35 : 0.28;
    const side = far ? 1 : -1;
    strand(`antler-${far ? 'far' : 'near'}`, [[x, 1.15, z], [x + side * 0.22, 1.66, z], [x + side * 0.62, 1.99, z - 0.06], [x + side * 0.82, 2.39, z - 0.1]], 0.15, ivory);
    strand('antler-branch', [[x + side * 0.25, 1.7, z], [x + side * 0.08, 1.99, z], [x + side * 0.16, 2.26, z]], 0.092, ivory);
    strand('antler-outer-prong', [[x + side * 0.57, 1.96, z], [x + side * 0.91, 2.02, z], [x + side * 1.05, 2.22, z]], 0.075, ivory);
    for (let j = 0; j < 4; j++) {
      const ring = mesh(new THREE.TorusGeometry(0.13 - j * 0.012, 0.018, 6, 16), hornDark, 'antler-root-ring');
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x + side * j * 0.025, 1.26 + j * 0.07, z);
    }
  }

  // Bevelled sculpted profile: raised forehead, sloping bridge, short upturned nose.
  const profile = new THREE.Shape();
  profile.moveTo(-1.32, -0.42);
  profile.bezierCurveTo(-1.42, -0.1, -1.27, 0.16, -1.03, 0.22);
  profile.bezierCurveTo(-0.84, 0.35, -0.63, 0.64, -0.51, 0.91);
  profile.bezierCurveTo(-0.4, 1.4, 0.04, 1.56, 0.47, 1.31);
  profile.bezierCurveTo(0.94, 1.11, 1.07, 0.51, 0.99, 0.06);
  profile.bezierCurveTo(0.94, -0.19, 0.86, -0.27, 0.68, -0.3);
  profile.bezierCurveTo(0.02, -0.38, -0.74, -0.58, -1.32, -0.42);
  const skull = mesh(new THREE.ExtrudeGeometry(profile, { depth: 0.5, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.18, bevelSegments: 4, steps: 1, curveSegments: 20 }), gold, 'sculpted-skull');
  skull.position.z = -0.25;
  // Sculpt the front plane into a domed forehead/bridge, rather than a flat plaque.
  const skullPositions = skull.geometry.getAttribute('position');
  for (let i = 0; i < skullPositions.count; i++) {
    const x = skullPositions.getX(i);
    const y = skullPositions.getY(i);
    const z = skullPositions.getZ(i);
    if (z > 0.25) {
      const dome = Math.exp(-((x - 0.12) ** 2 / 0.65 + (y - 0.65) ** 2 / 0.65));
      skullPositions.setZ(i, z + dome * 0.2);
    }
  }
  skull.geometry.computeVertexNormals();
  ellipsoid('cheek-muscle', [0.68, 0.06, 0.35], [0.31, 0.38, 0.17], gold);
  ellipsoid('nose-pad', [-1.22, -0.16, 0.26], [0.25, 0.25, 0.25], lightGold);
  const nostril = ellipsoid('nostril', [-1.28, -0.13, 0.485], [0.095, 0.057, 0.022], black);
  nostril.rotation.z = 0.45;
  strand('nose-fold', [[-1.41, -0.04, 0.44], [-1.29, 0.055, 0.49], [-1.13, -0.025, 0.47]], 0.035, darkGold);

  ellipsoid('mouth-cavity', [-0.23, -0.64, 0.02], [1.05, 0.48, 0.32], mouth);
  strand('upper-gum', [[-1.26, -0.45, 0.32], [-0.55, -0.48, 0.36], [0.22, -0.31, 0.36], [0.76, -0.4, 0.3]], 0.075, gums);
  const jaw = new THREE.Group();
  jaw.name = 'breathing-jaw';
  jaw.position.set(0.78, -0.44, 0);
  root.add(jaw);
  const jawShape = new THREE.Shape();
  jawShape.moveTo(-1.92, -0.58);
  jawShape.bezierCurveTo(-1.38, -0.68, -0.65, -0.65, -0.03, -0.28);
  jawShape.bezierCurveTo(-0.05, -0.69, -0.47, -0.98, -1.16, -1.02);
  jawShape.bezierCurveTo(-1.64, -1.06, -1.96, -0.87, -1.92, -0.58);
  const lowerJaw = mesh(new THREE.ExtrudeGeometry(jawShape, {
    depth: 0.38, bevelEnabled: true, bevelSize: 0.09,
    bevelThickness: 0.12, bevelSegments: 3, curveSegments: 14,
  }), gold, 'lower-jaw', jaw);
  lowerJaw.position.z = -0.17;
  strand('jaw-ridge', [[-1.87, -0.82, 0.34], [-1.5, -0.96, 0.36], [-0.82, -0.91, 0.35], [-0.22, -0.57, 0.29]], 0.035, lightGold, jaw);
  ellipsoid('tongue', [-1.02, -0.49, 0.28], [0.62, 0.095, 0.14], tongue, jaw);
  strand('tongue-groove', [[-1.55, -0.46, 0.37], [-1.18, -0.43, 0.4], [-0.75, -0.45, 0.39]], 0.013, gums, jaw);
  for (let i = 0; i < 7; i++) {
    const x = -1.1 + i * 0.25;
    const y = -0.46 + i * 0.025;
    const length = i === 0 ? 0.46 : 0.21 + (i % 2) * 0.06;
    strand(`upper-tooth-${i}`, [[x, y, 0.4], [x - 0.02, y - length * 0.6, 0.43], [x + 0.065, y - length, 0.43]], i === 0 ? 0.095 : 0.058, ivory);
    strand(`lower-tooth-${i}`, [[x - 0.7, -0.59, 0.38], [x - 0.73, -0.46, 0.4], [x - 0.7, -0.35, 0.4]], 0.05, ivory, jaw);
  }
  strand('upper-lip', [[-1.4, -0.4, 0.46], [-0.96, -0.45, 0.49], [-0.23, -0.36, 0.48], [0.69, -0.27, 0.44]], 0.065, lightGold);

  // Small overlapping raised scales on forehead and cheek, following the bone planes.
  const scaleShape = new THREE.Shape();
  scaleShape.moveTo(-1, 0.3);
  scaleShape.quadraticCurveTo(-0.85, 1, 0, 0.95);
  scaleShape.quadraticCurveTo(0.85, 1, 1, 0.3);
  scaleShape.quadraticCurveTo(0.72, -0.6, 0, -1);
  scaleShape.quadraticCurveTo(-0.72, -0.6, -1, 0.3);
  const scaleGeo = new THREE.ExtrudeGeometry(scaleShape, {
    depth: 0.15, bevelEnabled: true, bevelSize: 0.1,
    bevelThickness: 0.12, bevelSegments: 2, curveSegments: 6,
  });
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const x = -0.35 + col * 0.22 + (row % 2) * 0.09;
      const y = 1.12 - row * 0.16;
      const s = mesh(scaleGeo, (row + col) % 3 === 0 ? lightGold : gold, 'forehead-scale');
      s.position.set(x, y, 0.48 + 0.09 * Math.exp(-((x - 0.12) ** 2 + (y - 0.65) ** 2) / 0.5));
      s.scale.set(0.1, 0.082, 0.12);
      s.rotation.z = -0.25;
    }
  }
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const s = mesh(scaleGeo, col % 2 ? lightGold : gold, 'cheek-scale');
      s.position.set(0.58 + col * 0.14 + (row % 2) * 0.04, 0.31 - row * 0.14, 0.5 + (col === 1 ? 0.04 : 0));
      s.scale.set(0.074, 0.07, 0.12);
      s.rotation.z = -0.4;
    }
  }

  strand('bridge-ridge', [[-1.05, 0.16, 0.45], [-0.79, 0.31, 0.5], [-0.54, 0.56, 0.51], [-0.43, 0.85, 0.5]], 0.035, lightGold);
  strand('cheek-fold', [[0.36, 0.21, 0.57], [0.44, 0.08, 0.58], [0.4, -0.08, 0.55]], 0.022, darkGold);
  for (let i = 0; i < 6; i++) {
    const s = mesh(scaleGeo, i % 2 ? gold : lightGold, 'muzzle-scale');
    s.position.set(-0.92 + i * 0.18, -0.22 + i * 0.03, 0.46);
    s.scale.set(0.063, 0.049, 0.08);
    s.rotation.z = -0.18;
  }

  // Recessed eye, amber iris, vertical pupil and a heavy swept brow.
  const eye = new THREE.Group();
  eye.name = 'eye';
  eye.position.set(0.02, 0.53, 0.51);
  root.add(eye);
  ellipsoid('eye-socket', [0, 0, 0], [0.31, 0.21, 0.09], darkGold, eye);
  ellipsoid('eye-iris', [-0.015, 0, 0.07], [0.205, 0.145, 0.08], iris, eye);
  ellipsoid('vertical-pupil', [-0.04, 0, 0.143], [0.035, 0.125, 0.018], black, eye);
  ellipsoid('eye-highlight', [-0.09, 0.055, 0.16], [0.043, 0.028, 0.012], glint, eye);
  strand('lower-eyelid', [[-0.23, 0.49, 0.59], [0, 0.37, 0.61], [0.25, 0.51, 0.56]], 0.035, lightGold);
  strand('angry-brow', [[-0.36, 0.52, 0.55], [-0.15, 0.72, 0.63], [0.2, 0.8, 0.57], [0.61, 0.67, 0.45]], 0.12, darkGold);
  strand('brow-ridge', [[-0.35, 0.61, 0.58], [-0.08, 0.8, 0.62], [0.34, 0.83, 0.51], [0.7, 0.99, 0.38]], 0.055, lightGold);

  // Deform existing whisker vertices with a travelling wave. Roots never move.
  const whiskers: { mesh: THREE.Mesh; rest: Float32Array; phase: number; segments: number; sides: number }[] = [];
  const addWhisker = (name: string, pts: Point[], radius: number, phase: number, parent = root) => {
    const segments = 48;
    const sides = 7;
    const obj = mesh(taperedTube(pts, radius, segments, sides), ivory, name, parent);
    obj.frustumCulled = false; // Animated tips can move outside the rest-pose bounds.
    const attr = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.setUsage(THREE.DynamicDrawUsage);
    whiskers.push({ mesh: obj, rest: new Float32Array(attr.array), phase, segments, sides });
  };
  addWhisker('whisker-near', [[-1.18, -0.36, 0.57], [-1.78, -0.24, 0.65], [-2.03, -0.61, 0.63], [-1.82, -1.13, 0.57], [-2.1, -1.48, 0.5]], 0.047, 0);
  addWhisker('whisker-far', [[-1.2, -0.27, -0.17], [-1.73, 0.02, -0.1], [-2.06, 0.2, 0.05], [-2.21, -0.08, 0.15]], 0.035, 1.8);
  addWhisker('whisker-lower', [[-1.08, -0.42, 0.54], [-1.52, -0.65, 0.6], [-1.57, -1.2, 0.65], [-1.32, -1.53, 0.6]], 0.029, 3.1);
  for (let i = 0; i < 5; i++) {
    addWhisker(`beard-${i}`, [[-1.45 + i * 0.15, -0.86, 0.25], [-1.55 + i * 0.18, -1.12, 0.28], [-1.38 + i * 0.18, -1.52 + Math.abs(i - 2) * 0.09, 0.25]], 0.055, i * 0.8, jaw);
  }

  let disposed = false;
  const update = (seconds: number) => {
    if (disposed) return;
    jaw.rotation.z = -0.025 + Math.sin(seconds * 1.35) * 0.018;
    // One brief blink per 6.8 seconds; fixed time input keeps tests deterministic.
    const blink = seconds % 6.8;
    eye.scale.y = blink > 5.9 && blink < 6.12 ? 1 - 0.92 * Math.sin((blink - 5.9) / 0.22 * Math.PI) : 1;
    for (const w of whiskers) {
      const attr = w.mesh.geometry.getAttribute('position');
      for (let i = 0; i <= w.segments; i++) {
        const t = i / w.segments;
        const weight = t * t;
        const dy = weight * (0.13 * Math.sin(seconds * 1.9 - t * 4.5 + w.phase) + 0.045 * Math.sin(seconds * 3.1 - t * 7 + w.phase));
        const dz = weight * 0.1 * Math.sin(seconds * 1.6 - t * 4 + w.phase);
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
    root,
    update,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<THREE.BufferGeometry>();
      root.traverse(obj => {
        if (obj instanceof THREE.Mesh) geometries.add(obj.geometry);
      });
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
    },
  };
}
