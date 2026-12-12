import * as THREE from 'three';
import { createDragonLimb, createWholeDragonModel, sweptDragonBody } from './wholeDragonModel';
import { dragonPalette } from './dragonPalette';
import { bodyDisplacement } from './dragonMotion';
import { animateDragonClaw } from './dragonClawModel';

it('sweeps a tapered elliptical cylinder with outward normals', () => {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -100, 0), new THREE.Vector3(20, -200, 0)]);
  const geometry = sweptDragonBody(curve, t => 4 + 10 * t, 60);
  const pos = geometry.getAttribute('position'), norm = geometry.getAttribute('normal');
  for (let i = 0; i <= 60; i++) {
    const center = curve.getPointAt(i / 60);
    const r = 4 + i / 60 * 10;
    for (let j = 0; j < 20; j++) {
      const index = i * 21 + j;
      const a = j / 20 * Math.PI * 2;
      // 与 sweptDragonBody 的背腹压扁/侧面鼓起一致：不是正圆，但仍是连续闭合截面
      const flatten = 1 - 0.16 * Math.max(0, Math.sin(a)) + 0.06 * Math.max(0, -Math.sin(a));
      const bulge = 1 + 0.04 * Math.cos(a * 2);
      const expected = r * Math.hypot(Math.cos(a) * bulge, Math.sin(a) * flatten);
      const radial = new THREE.Vector3().fromBufferAttribute(pos, index).sub(center);
      expect(radial.length()).toBeCloseTo(expected, 3);
      expect(radial.dot(new THREE.Vector3().fromBufferAttribute(norm, index))).toBeGreaterThan(0);
    }
  }
  geometry.dispose();
});

it('models a full limb with four articulated toes and hooked volumetric talons', () => {
  const limb = createDragonLimb(false);
  expect(limb.getObjectByName('upper-arm')).toBeDefined();
  expect(limb.getObjectByName('forearm')).toBeDefined();
  expect(limb.getObjectByName('palm')).toBeDefined();
  const sculpt = limb.getObjectByName('fused-limb-sculpt') as THREE.Mesh;
  expect(sculpt.geometry.getAttribute('position').count).toBeGreaterThan(3000);
  expect((limb.getObjectByName('claw-imbricated-scutes') as THREE.InstancedMesh).count).toBeGreaterThan(50);
  const digits = limb.userData.digits as THREE.Group[];
  expect(digits).toHaveLength(4);
  expect(digits[3].rotation.z).toBeLessThan(-1); // opposed thumb, not four parallel fingers
  expect(limb.getObjectByName('digital-pad')).toBeDefined();
  expect(limb.getObjectByName('joint-fold')).toBeDefined();
  const rest = digits.map(digit => digit.rotation.z);
  animateDragonClaw(limb, 2, 0);
  expect(digits[0].rotation.z).not.toBe(rest[0]);
  const posed = digits.map(digit => digit.rotation.z);
  animateDragonClaw(limb, 10, 0);
  animateDragonClaw(limb, 2, 0);
  expect(digits.map(digit => digit.rotation.z)).toEqual(posed);
  for (let i = 0; i < 4; i++) {
    const talon = limb.getObjectByName(`curved-talon-${i}`) as THREE.Mesh;
    expect(limb.getObjectByName(`toe-${i}`)).toBeDefined();
    talon.geometry.computeBoundingBox();
    expect(talon.geometry.boundingBox!.getSize(new THREE.Vector3()).z).toBeGreaterThan(3);
  }
  const geometry = new Set<THREE.BufferGeometry>(), material = new Set<THREE.Material>();
  limb.traverse(obj => { if (obj instanceof THREE.Mesh) { geometry.add(obj.geometry); material.add(obj.material as THREE.Material); } });
  geometry.forEach(g => g.dispose());
  material.forEach(m => m.dispose());
});

it('shares a single continuous tail/body/neck and a stable head socket with four 3D legs', () => {
  const model = createWholeDragonModel({
    width: 680,
    paths: ['M 300 160 C 420 300 180 430 300 600', 'M 300 600 C 460 800 220 900 340 1150'],
    head: { x: 340, y: 1320, size: 420 },
  }, false);
  expect(model.legs).toHaveLength(4);
  expect(model.root.getObjectByName('continuous-tail-body-neck')).toBeDefined();
  const mane = model.root.getObjectByName('dorsal-flame-mane') as THREE.InstancedMesh;
  expect(mane).toBeDefined();
  // 背脊鬃必须有体积且足够密：一束火舌沿脊线排开，而不是稀疏几个尖刺
  expect(mane.count).toBeGreaterThan(60);
  expect(mane.geometry.getAttribute('color')).toBeDefined();
  const plumes = model.root.getObjectByName('caudal-flame-plumes') as THREE.InstancedMesh;
  expect(plumes).toBeDefined();
  expect(plumes.count).toBeGreaterThanOrEqual(9);
  expect((model.root.getObjectByName('body-geometric-scales') as THREE.InstancedMesh).count).toBeGreaterThan(120);
  // 鳞片要是一枚枚"片"而不是满身细条纹：同一排的鳞片数不能太多
  expect(model.root.getObjectByName('dorsal-fin-bone-rays')).toBeUndefined();
  expect(model.curve.getPointAt(1).distanceTo(model.attachment)).toBeLessThan(0.001);
  expect(model.radiusAt(0)).toBeLessThan(model.radiusAt(0.5));
  for (const yaw of [-0.8, 0.62, 1.4]) {
    model.update(1.3, yaw, -0.2);
    model.root.updateMatrixWorld(true);
    const socket = new THREE.Vector3(0, 1.18, -0.44);
    model.head.root.localToWorld(socket);
    expect(socket.distanceTo(model.attachment.clone().add(bodyDisplacement(model.attachment.y, 1.3, model.nodeYs)))).toBeLessThan(0.001);
  }
  const eye = model.head.root.getObjectByName('iris-tracking')!;
  model.update(2, -0.7, -0.2, { x: -0.04, y: 0.03 });
  expect(eye.position.x).toBe(-0.04);
  expect(eye.position.y).toBe(0.03);
  const body = model.root.getObjectByName('continuous-tail-body-neck') as THREE.Mesh;
  const dispose = jest.spyOn(body.geometry, 'dispose');
  model.dispose();
  model.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});

it('uses saturated gold and red pigments, with a jade completion palette', () => {
  const gold = dragonPalette(false), jade = dragonPalette(true);
  expect(gold.skin).not.toBe(jade.skin);
  const hsl = new THREE.Color(gold.scales).getHSL({ h: 0, s: 0, l: 0 });
  expect(hsl.s).toBeGreaterThan(0.7);
  expect(new THREE.Color(gold.mane).r).toBeGreaterThan(new THREE.Color(gold.mane).g * 2);
});
