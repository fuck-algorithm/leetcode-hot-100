import * as THREE from 'three';
import { createChineseDragonModel, scaleGeometry, taperedTube } from './chineseDragonModel';
import { dragonPalette } from './dragonPalette';
import { samplePathPoints } from './spine';

export interface WholeDragonLayout {
  width: number;
  paths: string[];
  head: { x: number; y: number; size: number };
}

/** Planar path, genuinely round cross-section: +Z is towards the user. */
export function sweptDragonBody(curve: THREE.CatmullRomCurve3, radiusAt: (t: number) => number, segments: number) {
  const sides = 20;
  const positions: number[] = [], indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t), tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const r = radiusAt(t);
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * Math.PI * 2;
      positions.push(p.x + side.x * Math.cos(a) * r, p.y + side.y * Math.cos(a) * r, p.z + Math.sin(a) * r);
    }
  }
  for (let i = 0; i < segments; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j, b = a + sides + 1;
    indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Sculpted limb with elbow, wrist, four jointed toes and curved dark talons. */
export function createDragonLimb(completed: boolean) {
  const palette = dragonPalette(completed);
  const group = new THREE.Group();
  group.name = 'anatomical-3d-claw';
  const skin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.46, metalness: 0.24 });
  const gold = new THREE.MeshStandardMaterial({ color: palette.highlight, roughness: 0.4, metalness: 0.25 });
  const nail = new THREE.MeshStandardMaterial({ color: palette.claw, roughness: 0.3, metalness: 0.15 });
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const ellipsoid = (name: string, p: number[], size: number[]) => {
    const obj = new THREE.Mesh(sphere, skin);
    obj.name = name;
    obj.position.set(p[0], p[1], p[2]);
    obj.scale.set(size[0], size[1], size[2]);
    group.add(obj);
  };
  const strand = (name: string, points: [number, number, number][], radius: number, mat: THREE.Material) => {
    const obj = new THREE.Mesh(taperedTube(points, radius, 24, 10), mat);
    obj.name = name;
    group.add(obj);
  };
  ellipsoid('shoulder-muscle', [0, 0, 0], [11, 14, 10]);
  strand('upper-arm', [[0, 0, 0], [14, -7, 5], [22, -19, 9], [20, -24, 12]], 10, skin);
  ellipsoid('elbow', [21, -21, 10], [7, 8, 7]);
  strand('forearm', [[21, -21, 10], [29, -28, 14], [39, -25, 16], [45, -25, 16]], 8, skin);
  ellipsoid('palm', [42, -27, 15], [12, 10, 7]);
  for (let i = 0; i < 4; i++) {
    const y = -18 - i * 6;
    const dx = i === 0 ? 9 : 18 - Math.abs(i - 2) * 2;
    const z = 15 + i * 0.5;
    strand(`toe-${i}`, [[44, y, z], [48 + dx * 0.45, y - 1, z + 3], [49 + dx, y - 7, z + 4], [49 + dx, y - 13, z + 2]], 4.1, skin);
    strand(`curved-talon-${i}`, [[49 + dx, y - 11, z + 3], [54 + dx, y - 15, z + 5], [53 + dx, y - 21, z + 3], [48 + dx, y - 23, z]], 3, nail);
    // Each phalanx is plated, not just four featureless cylinders.
    for (let j = 0; j < 3; j++) {
      strand('toe-plate', [[46 + j * 5, y + 1 - j, z + 3], [48 + j * 5, y - j, z + 5], [50 + j * 5, y - 1 - j, z + 3]], 0.9, gold);
    }
  }
  for (let i = 0; i < 4; i++) {
    strand('arm-plate', [[24 + i * 4, -23 - i, 17], [28 + i * 4, -26 - i, 21], [30 + i * 4, -29 - i, 17]], 1.3, gold);
  }
  group.traverse(obj => { if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true; } });
  return group;
}

export function createWholeDragonModel(layout: WholeDragonLayout, completed: boolean) {
  const root = new THREE.Group();
  root.name = 'whole-volumetric-dragon';
  const palette = dragonPalette(completed);
  const skin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.48, metalness: 0.26 });
  const scaleMaterial = new THREE.MeshStandardMaterial({ color: palette.scales, roughness: 0.43, metalness: 0.28, side: THREE.DoubleSide });
  const belly = new THREE.MeshStandardMaterial({ color: palette.belly, roughness: 0.5, metalness: 0.12 });
  const finMat = new THREE.MeshStandardMaterial({ color: palette.fin, roughness: 0.56, metalness: 0.12, side: THREE.DoubleSide });
  const points: THREE.Vector3[] = [];
  for (const d of layout.paths) for (const p of samplePathPoints(d, 7)) {
    const v = new THREE.Vector3(p.x, -p.y, 0);
    if (!points.length || points[points.length - 1].distanceTo(v) > 1) points.push(v);
  }
  if (points.length < 2) throw new Error('Dragon spine needs at least two points');
  const first = points[0];
  // The pointed tail grows continuously into the very first route node.
  const tailLength = Math.min(120, Math.max(60, -first.y - 16));
  points.unshift(new THREE.Vector3(first.x - 32, first.y + tailLength * 0.48, 0));
  points.unshift(new THREE.Vector3(first.x - 48, first.y + tailLength, 0));
  const size = layout.head.size;
  const headScale = size / 5.65;
  const headPosition = new THREE.Vector3(layout.head.x, -layout.head.y, 18);
  const head = createChineseDragonModel(completed, { includeNeck: false });
  head.root.scale.setScalar(headScale);
  head.root.rotation.y = 0.62;
  head.root.position.copy(headPosition);
  root.add(head.root);
  // Last section is the neck, in the SAME camera and world units, no canvas seam.
  const attachment = new THREE.Vector3(0, 1.18, -0.44).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.62).multiplyScalar(headScale).add(headPosition);
  const end = points[points.length - 1];
  const neckStartDistance = points.reduce((sum, p, i) => i ? sum + p.distanceTo(points[i - 1]) : 0, 0);
  points.push(new THREE.Vector3(end.x + (attachment.x - end.x) * 0.45, (end.y + attachment.y) / 2, attachment.z * 0.45));
  points.push(attachment);
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const length = curve.getLength();
  const neckT = Math.min(0.98, neckStartDistance / length);
  const radiusAt = (t: number) => {
    const tailFade = Math.min(1, 0.025 + t * length / tailLength);
    const base = 10 + 8 * Math.pow(t, 0.75);
    const neck = Math.max(0, (t - neckT) / (1 - neckT));
    return tailFade * (base + neck * neck * (headScale * 0.56 - base));
  };
  const bodyGeometry = sweptDragonBody(curve, radiusAt, Math.min(2200, Math.ceil(length / 4)));
  const body = new THREE.Mesh(bodyGeometry, skin);
  body.name = 'continuous-tail-body-neck';
  body.receiveShadow = true;
  root.add(body);
  const scaleGeo = scaleGeometry();
  const rows = Math.ceil(length / 6.2);
  const scales = new THREE.InstancedMesh(scaleGeo, scaleMaterial, (rows + 1) * 12);
  scales.name = 'body-geometric-scales';
  const plates = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), belly, rows + 1);
  plates.name = 'segmented-belly-armour';
  const dummy = new THREE.Object3D();
  const posZ = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, p = curve.getPointAt(t), tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const r = radiusAt(t);
    for (let j = 0; j < 12; j++) {
      const angle = (j / 12 + (i % 2) / 24) * Math.PI * 2;
      const normal = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(posZ, Math.sin(angle));
      dummy.position.copy(p).addScaledVector(normal, r * 1.005);
      // Y axis points along spine; Z along the radial normal (no Frenet flips).
      const xAxis = new THREE.Vector3().crossVectors(tangent, normal).normalize();
      const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
      dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, normal));
      dummy.scale.set(Math.max(0.08, r * 0.29), 5.2, 1.6);
      dummy.updateMatrix();
      scales.setMatrixAt(i * 12 + j, dummy.matrix);
    }
    // Broad ventral plates wrap round a lower front quadrant of the cylinder.
    const normal = side.clone().multiplyScalar(-0.72).addScaledVector(posZ, 0.7).normalize();
    dummy.position.copy(p).addScaledVector(normal, r * 0.98);
    dummy.quaternion.setFromUnitVectors(posZ, normal);
    dummy.scale.set(r * 0.43, 2.4, 1.1);
    dummy.updateMatrix();
    plates.setMatrixAt(i, dummy.matrix);
  }
  scales.receiveShadow = true;
  root.add(scales, plates);
  // A continuous ribbed dorsal sail, made of actual thickness-bearing geometry.
  const finPositions: number[] = [], finIndices: number[] = [];
  const finSegments = Math.ceil(length / 4);
  for (let i = 0; i <= finSegments; i++) {
    const t = i / finSegments;
    const p = curve.getPointAt(t), tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const radius = radiusAt(t);
    const wave = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(t * length / 24 * Math.PI)), 1.4);
    const h = (7 + radius * 0.32) * wave * Math.min(1, t * 40, (1 - t) * 25);
    for (const dz of [-1.2, 1.2]) for (const edge of [0, 1]) {
      finPositions.push(p.x + side.x * (radius - 1 + edge * h), p.y + side.y * (radius - 1 + edge * h), p.z + dz);
    }
  }
  for (let i = 0; i < finSegments; i++) {
    const a = i * 4, b = a + 4;
    finIndices.push(a, b, a + 1, b, b + 1, a + 1, a + 2, a + 3, b + 2, b + 2, a + 3, b + 3, a + 1, b + 1, a + 3, b + 1, b + 3, a + 3);
  }
  const finGeometry = new THREE.BufferGeometry();
  finGeometry.setAttribute('position', new THREE.Float32BufferAttribute(finPositions, 3));
  finGeometry.setIndex(finIndices);
  finGeometry.computeVertexNormals();
  const sail = new THREE.Mesh(finGeometry, finMat);
  sail.name = 'continuous-dorsal-sail';
  root.add(sail);
  // Three curved caudal lobes make a recognisable solid tail, not a loose hair.
  const tip = curve.getPointAt(Math.min(0.02, 40 / length));
  for (let i = 0; i < 3; i++) {
    const points: [number, number, number][] = [
      [tip.x, tip.y - 20, 0], [tip.x - 13 - i * 9, tip.y - 4, 1 + i],
      [tip.x - 24 - i * 12, tip.y + 12 + i * 6, 1],
      [tip.x - 14 - i * 14, tip.y + 34 + i * 6, 0],
    ];
    const tuft = new THREE.Mesh(taperedTube(points, 7 + i * 1.5, 32, 12), finMat);
    tuft.name = 'solid-caudal-fin';
    root.add(tuft);
  }

  // Four legs, not a hand stuck on every route segment. Each pair sits near nodes
  // but below the clickable label, with the shoulder embedded in the body.
  const legs: THREE.Group[] = [];
  const nodePositions = layout.paths.map(d => {
    const p = samplePathPoints(d, 12)[0];
    return new THREE.Vector3(p.x, -p.y, 0);
  });
  for (let i = 0; i < 4; i++) {
    let t = [0.28, 0.33, 0.7, 0.76][i];
    // Move shoulders away from route buttons/labels instead of hiding arms below UI.
    for (let attempt = 0; attempt < 24; attempt++) {
      const candidate = curve.getPointAt(t);
      if (nodePositions.every(node => candidate.distanceTo(node) > 100)) break;
      t += 0.003;
    }
    const p = curve.getPointAt(t);
    const sign = i % 2 ? -1 : 1;
    const leg = createDragonLimb(completed);
    leg.position.copy(p);
    leg.position.x += sign * radiusAt(t) * 0.55;
    leg.position.z += 5;
    leg.rotation.z = sign * -0.15;
    const scale = layout.width < 560 ? 0.82 : 1.12;
    leg.scale.set(sign * scale, scale, scale);
    root.add(leg);
    legs.push(leg);
  }
  let disposed = false;
  return {
    root, curve, radiusAt, head, legs, attachment,
    update: (time: number, yaw = 0.62) => {
      head.update(time);
      // Rotate around the attached neck axis, never pull the head out of its socket.
      const pivot = new THREE.Vector3(0, 1.18, -0.44).multiplyScalar(headScale);
      head.root.rotation.y = yaw;
      head.root.position.copy(attachment).sub(pivot.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      const headObjects = new Set<THREE.Object3D>();
      head.root.traverse(obj => headObjects.add(obj));
      head.dispose();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      root.traverse(obj => {
        if (headObjects.has(obj)) return;
        if (obj instanceof THREE.Mesh) {
          geometries.add(obj.geometry);
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(m => materials.add(m));
          if (obj instanceof THREE.InstancedMesh) obj.dispose();
        }
      });
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
    },
  };
}
