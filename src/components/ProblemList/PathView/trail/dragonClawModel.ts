import * as THREE from 'three';
import { scaleGeometry, taperedTube } from './chineseDragonModel';
import { dragonPalette } from './dragonPalette';
import { ellipsoidDistance, fieldNormal, sculptSurface, smoothUnion } from './dragonSculpt';

type Point = [number, number, number];

/** One fused shoulder/elbow/wrist/palm sculpt; three splayed fingers plus a thumb.
 * Local +X extends out of the body. All four digits have real 3D knuckles/pads. */
export function createDragonLimb(completed: boolean) {
  const palette = dragonPalette(completed);
  const root = new THREE.Group();
  root.name = 'anatomical-3d-claw';
  const skin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.56, metalness: 0.12 });
  // 四肢皮肤走顶点色（下侧深、关节压暗），需要白色底 + vertexColors
  const skinTint = skin.clone();
  skinTint.color.set('#ffffff');
  skinTint.vertexColors = true;
  const scute = new THREE.MeshStandardMaterial({ color: palette.scales, roughness: 0.47, metalness: 0.17, side: THREE.DoubleSide });
  scute.color.lerp(new THREE.Color(palette.skin), 0.3);
  const scuteScale = scute.clone();
  scuteScale.color.set('#ffffff');
  scuteScale.vertexColors = true;
  scuteScale.roughness = 0.4;
  scuteScale.metalness = 0.26;
  scuteScale.envMapIntensity = 0.9;
  // 鳞片色相与身体同一条连续色带，不做逐片花斑。
  const cuff = new THREE.MeshStandardMaterial({ color: palette.flank, roughness: 0.55, metalness: 0.1 });
  const padMat = new THREE.MeshStandardMaterial({ color: palette.dark, roughness: 0.83, metalness: 0 });
  const horn = new THREE.MeshStandardMaterial({ color: palette.talon, roughness: 0.3, metalness: 0.1 });
  // 爪尖走顶点色渐变，材质底色必须为白，否则基色会和顶点色相乘、
  // 把"青铜根 → 象牙梢"整根压成黑钉。
  horn.color.set('#ffffff');
  horn.vertexColors = true;
  const tipMat = new THREE.MeshStandardMaterial({ color: palette.talonTip, roughness: 0.32, metalness: 0.06 });
  const crease = new THREE.MeshStandardMaterial({ color: '#794717', roughness: 0.9 });
  const sphere = new THREE.SphereGeometry(1, 18, 12);
  const part = (name: string, pos: Point, scale: Point, mat: THREE.Material, parent: THREE.Object3D = root) => {
    const mesh = new THREE.Mesh(sphere, mat);
    mesh.name = name;
    mesh.position.set(...pos);
    mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
  };
  const strand = (name: string, pts: Point[], radius: number, mat: THREE.Material, parent: THREE.Object3D = root) => {
    const mesh = new THREE.Mesh(taperedTube(pts, radius, 30, 12), mat);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  };
  const muscles: number[][] = [
    [-2, 0, 0, 9.4, 11.2, 8], [8, -5, 1, 12, 7.6, 7.4], [18, -13, 2, 8.2, 10, 7.4],
    [19, -23, 4, 6.8, 9.5, 6.5], [29, -28, 7, 13, 6.5, 6],
    [40, -27, 9, 10.5, 7.8, 5.8], [46, -26, 9, 10, 11.5, 5.6],
  ];
  const field = (x: number, y: number, z: number) => {
    let d = 1000;
    for (const m of muscles) d = smoothUnion(d, ellipsoidDistance(x, y, z, m[0], m[1], m[2], m[3], m[4], m[5]), 3.2);
    return d;
  };
  const arm = new THREE.Mesh(sculptSurface(field, new THREE.Vector3(-14, -41, -12), new THREE.Vector3(59, 14, 20), 52), skinTint);
  arm.name = 'fused-limb-sculpt';
  const grainSkin = (geometry: THREE.BufferGeometry) => {
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const grain = Math.sin(p.getX(i) * 7.7 + p.getY(i) * 4.3) * Math.sin(p.getZ(i) * 8.1 - p.getY(i) * 6.2) * 0.035;
      p.setXYZ(i, p.getX(i) + n.getX(i) * grain, p.getY(i) + n.getY(i) * grain, p.getZ(i) + n.getZ(i) * grain);
    }
  };
  // 1) 皮肤顶点色：下侧偏深、关节处压暗，四肢不再是同色塑料管
  {
    const p = arm.geometry.getAttribute('position');
    const colors = new Float32Array(p.count * 3);
    const deep = new THREE.Color(palette.skinDeep);
    const light = new THREE.Color(palette.skinLight);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const t = THREE.MathUtils.clamp((y + 40) / 50, 0, 1);
      const c = new THREE.Color(palette.skin).lerp(deep, (1 - t) * 0.55).lerp(light, t * 0.3);
      // 关节褶处自然更深
      const jointDark = Math.exp(-Math.pow((p.getX(i) - 19) / 4, 2)) + Math.exp(-Math.pow((p.getX(i) - 40) / 4, 2));
      c.lerp(deep, Math.min(0.45, jointDark * 0.4));
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    arm.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  grainSkin(arm.geometry);
  root.add(arm);
  // Semantic landmarks retain their actual bone/joint positions, not decorative balls.
  for (const [name, p] of [['upper-arm', [8, -5, 1]], ['forearm', [29, -28, 7]], ['palm', [46, -26, 9]]] as [string, Point][]) {
    const bone = new THREE.Object3D(); bone.name = name; bone.position.set(...p); root.add(bone);
  }
  part('palm-pad', [46, -26, 4.4], [9, 10.2, 2], padMat);
  // Raised tendons track metacarpals into individual digits rather than ring armour.
  for (let i = 0; i < 3; i++) strand('extensor-tendon', [[26, -26 + i * 2, 12], [38, -25 + (i - 1) * 3, 14], [51, -25 + (i - 1) * 7, 13]], 0.65, scute);
  const digitSpecs: { base: Point; rotation: number; length: number }[] = [
    { base: [49, -18, 10], rotation: 0.38, length: 25 },
    { base: [52, -25, 10], rotation: -0.04, length: 29 },
    { base: [49, -33, 9], rotation: -0.47, length: 23 },
    { base: [38, -34, 8], rotation: -1.35, length: 19 },
  ];
  const digits: THREE.Group[] = [];
  const digitFields: ((x: number, y: number, z: number) => number)[] = [];
  digitSpecs.forEach((spec, i) => {
    const digit = new THREE.Group();
    digit.name = `articulated-digit-${i}`;
    digit.position.set(...spec.base);
    digit.rotation.z = spec.rotation;
    root.add(digit);
    const l = spec.length;
    const digitMuscles = [[0, 0, 0, 5.2, 4.5, 4.6], [l * 0.3, -1, 0.3, l * 0.29, 4.1, 4.2], [l * 0.65, -3.6, -0.4, l * 0.23, 3.5, 3.7], [l * 0.88, -6.7, -1.7, l * 0.18, 3, 3.2]];
    const digitField = (x: number, y: number, z: number) => {
      let d = 100;
      for (const m of digitMuscles) d = smoothUnion(d, ellipsoidDistance(x, y, z, m[0], m[1], m[2], m[3], m[4], m[5]), 1.5);
      return d;
    };
    digitFields.push(digitField);
    const toe = new THREE.Mesh(sculptSurface(digitField, new THREE.Vector3(-7, -12, -7), new THREE.Vector3(l + 8, 7, 7), 32), skin);
    toe.name = `toe-${i}`;
    grainSkin(toe.geometry);
    digit.add(toe);
    part('digital-pad', [l * 0.58, -4.6, -3.2], [l * 0.27, 2.7, 1.7], padMat, digit);
    // Tapered hooked keratin claw is elliptic, with a dorsally raised ridge.
    const talonPts: Point[] = [[l * 0.91, -6.5, -1.5], [l + 4, -8.5, 0], [l + 7, -14, 0.5], [l + 5, -21, -1.7], [l, -24, -3]];
    const talon = strand(`curved-talon-${i}`, talonPts, 3.6, horn, digit);
    talon.scale.z = 0.76;
    // 爪尖由根到梢的**渐变**：根深、腹侧一道浅色磨痕，先是一根黑钉。
    {
      const colors: number[] = [];
      // 与 strand() 里的 taperedTube(pts, radius, 30, 12) 对齐：顶点数 (30+1)*(12+1)
      const seg = 30, sides = 12;
      // 根段不再是近黑：暗褐先提到暖青铜，再从 1/4 处开始向象牙金过渡，
      // 远看是一只"青铜钩"，近看才有骨白爪尖，而不是四根黑钉。
      const root = new THREE.Color(palette.talon).lerp(new THREE.Color('#8a5a2a'), 0.5);
      const tip = new THREE.Color(palette.talonTip);
      for (let r = 0; r <= seg; r++) {
        const t = r / seg;
        const c = root.clone().lerp(tip, THREE.MathUtils.smoothstep(t, 0.22, 0.94));
        for (let j = 0; j <= sides; j++) colors.push(c.r, c.g, c.b);
      }
      talon.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      (talon.material as THREE.MeshStandardMaterial).vertexColors = true;
    }
    strand('talon-ridge', talonPts.map(([x, y, z]) => [x, y + 0.25, z + 1.7]), 0.65, tipMat, digit);
    part('nail-cuticle', [l * 0.9, -6.1, -1.4], [3.3, 3.1, 3], scute, digit);
    for (const joint of [0.32, 0.66]) {
      const x = l * joint, y = -joint * 5;
      strand('joint-fold', [[x - 1, y - 3.5, 1.8], [x, y, 4], [x + 1, y + 3.1, 2]], 0.35, crease, digit);
    }
    digits.push(digit);
  });
  const shield = scaleGeometry(completed);
  const dummy = new THREE.Object3D();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const transforms: THREE.Matrix4[] = [];
  // 鳞板更密、更小：之前 4×4 的格距配 2.2×2.8 的板，远看是一串大黄斑；
  // 缩小到 2.6 格距、1.6×2.0 的板，才读成"覆瓦"。
  for (let row = 0; row < 24; row++) for (let col = 0; col < 17; col++) {
    const x = -8 + row * 2.6, y = -37 + col * 2.6 + (row % 2) * 1.3;
    // Project each scute onto the fused skin; no loose scales hanging in space.
    let z = 25;
    let hit = false;
    for (let j = 0; j < 55; j++) {
      const d = field(x, y, z);
      if (d < 0.015) { hit = true; break; }
      z -= Math.max(0.04, d * 0.65);
      if (z < -2) break;
    }
    if (!hit || (x < 21 && y < -25)) continue;
    const p = new THREE.Vector3(x, y, z);
    const normal = fieldNormal(field, p);
    dummy.position.copy(p).addScaledVector(normal, 0.03);
    dummy.quaternion.setFromUnitVectors(zAxis, normal);
    dummy.rotateZ(-Math.PI / 2);
    dummy.scale.set(1.55, 1.95, 0.6);
    dummy.updateMatrix(); transforms.push(dummy.matrix.clone());
  }
  const plating = new THREE.InstancedMesh(shield, scuteScale, transforms.length);
  plating.name = 'claw-imbricated-scutes';
  const limbTint = new THREE.Color(palette.scales).lerp(new THREE.Color(palette.scalesLight), 0.18);
  transforms.forEach((matrix, i) => {
    plating.setMatrixAt(i, matrix);
    plating.setColorAt(i, limbTint.clone().multiplyScalar(0.94 + 0.06 * Math.sin(i * 1.7)));
  });
  root.add(plating);
  strand('wrist-pigment-fold', [[31, -32, 10], [35, -27, 13], [38, -23, 12]], 0.9, cuff);
  strand('wrist-pigment-fold', [[34, -33, 10], [38, -28, 14], [41, -23, 13]], 0.65, cuff);
  digits.forEach((digit, i) => {
    const matrices: THREE.Matrix4[] = [];
    for (let row = 0; row < 5; row++) for (let col = 0; col < 2; col++) {
      const x = 2 + row * digitSpecs[i].length / 5;
      const y = -row * 0.95 + (col ? 1.6 : -1.6);
      let z = 9, hit = false;
      for (let step = 0; step < 55; step++) {
        const distance = digitFields[i](x, y, z);
        if (distance < 0.01) { hit = true; break; }
        z -= Math.max(0.02, distance * 0.7);
        if (z < -5) break;
      }
      if (!hit) continue; // Missing the toe surface must not leave a floating plate.
      const p = new THREE.Vector3(x, y, z);
      const normal = fieldNormal(digitFields[i], p);
      dummy.position.copy(p).addScaledVector(normal, 0.015);
      dummy.quaternion.setFromUnitVectors(zAxis, normal);
      dummy.rotateZ(-Math.PI / 2);
      dummy.scale.set(1.65, 2.3, 0.65);
      dummy.updateMatrix(); matrices.push(dummy.matrix.clone());
    }
    const plates = new THREE.InstancedMesh(shield, scuteScale, matrices.length);
    plates.name = 'digital-scutes';
    matrices.forEach((matrix, index) => {
      plates.setMatrixAt(index, matrix);
      plates.setColorAt(index, limbTint.clone().multiplyScalar(0.9 + 0.05 * Math.sin(index * 2.1)));
    });
    digit.add(plates);
  });
  root.userData.digitFields = digitFields;
  root.userData.digits = digits;
  root.userData.digitRest = digits.map(d => d.rotation.z);
  root.traverse(obj => { if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true; } });
  return root;
}

export function animateDragonClaw(root: THREE.Group, seconds: number, phase: number) {
  const digits = root.userData.digits as THREE.Group[];
  const rest = root.userData.digitRest as number[];
  digits.forEach((digit, i) => {
    digit.rotation.z = rest[i] + Math.sin(seconds * 0.85 + phase + i * 0.35) * 0.035;
    digit.rotation.y = Math.sin(seconds * 0.85 + phase + i * 0.3) * 0.045;
  });
}
