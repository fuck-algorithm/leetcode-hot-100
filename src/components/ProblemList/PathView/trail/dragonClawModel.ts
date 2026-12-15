import * as THREE from 'three';
import { scaleGeometry, taperedTube } from './chineseDragonModel';
import { dragonPalette } from './dragonPalette';
import { ellipsoidDistance, fieldNormal, sculptSurface, smoothUnion } from './dragonSculpt';

type Point = [number, number, number];

/**
 * 一条四肢：肩-肘-腕-掌是一段连续的肌肉雕塑，掌上四趾（三前一拇），
 * 每趾有骨节、肉垫与弯钩爪。
 *
 * 局部坐标约定：
 *   +X → 离开身体的方向（手臂伸展方向）
 *   +Y → 屏幕上方
 *   +Z → 朝向观众（掌面朝向）
 *
 * 这一版重做的是"骨相"：
 *   1) 肩、肘、腕三个关节点真正在一条折线上（上臂外下、前臂更陡地向下），
 *      不再是一条从肩直奔手掌的直筒；
 *   2) 趾从掌缘的**腹侧**伸出、整体朝"外下方"张开，爪尖一律向下钩，
 *      不再出现向上翘的趾；
 *   3) 掌垫、趾垫移到掌的 +Z 面（朝向观众的那一侧），正面能看见肉垫；
 *   4) 鳞片沿肢体主轴排、不再随机翻滚；
 *   5) 手指上的肌腱贴着掌面走，不再有三根悬空的细线。
 */
export function createDragonLimb(completed: boolean) {
  const palette = dragonPalette(completed);
  const root = new THREE.Group();
  root.name = 'anatomical-3d-claw';
  // 四肢与头部同样是哑光鳞甲：粗糙度抬到与整龙身体一致，金属/环境反射压低。
  // 旧版 0.56/0.12 的皮肤在暖色环境贴图下整条腿是一层湿亮的塑料。
  const skin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.78, metalness: 0.05, envMapIntensity: 0.3 });
  // 四肢皮肤走顶点色（下侧深、关节压暗），需要白色底 + vertexColors
  const skinTint = skin.clone();
  skinTint.color.set('#ffffff');
  skinTint.vertexColors = true;
  const scute = new THREE.MeshStandardMaterial({ color: palette.scales, roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide, envMapIntensity: 0.34 });
  scute.color.lerp(new THREE.Color(palette.skin), 0.3);
  const scuteScale = scute.clone();
  scuteScale.color.set('#ffffff');
  scuteScale.vertexColors = true;
  scuteScale.roughness = 0.7;
  scuteScale.metalness = 0.1;
  scuteScale.envMapIntensity = 0.34;
  // 鳞片色相与身体同一条连续色带，不做逐片花斑。
  const cuff = new THREE.MeshStandardMaterial({ color: palette.flank, roughness: 0.74, metalness: 0.05, envMapIntensity: 0.3 });
  // 肉垫不能是纯黑：黑色椭圆贴在金黄趾节上会读成"洞"。
  // 用比皮肤深一档的暖褐，只做"压暗"，不做"镂空"。
  const padMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(palette.dark).lerp(new THREE.Color(palette.flank), 0.45), roughness: 0.78, metalness: 0.04 });
  const horn = new THREE.MeshStandardMaterial({ color: palette.talon, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.24 });
  // 爪尖走顶点色渐变，材质底色必须为白，否则基色会和顶点色相乘、
  // 把"青铜根 → 象牙梢"整根压成黑钉。
  horn.color.set('#ffffff');
  horn.vertexColors = true;
  const tipMat = new THREE.MeshStandardMaterial({ color: palette.talonTip, roughness: 0.66, metalness: 0.03, envMapIntensity: 0.22 });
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
  const strand = (name: string, pts: Point[], radius: number, mat: THREE.Material, parent: THREE.Object3D = root, segments = 30, sides = 12) => {
    const mesh = new THREE.Mesh(taperedTube(pts, radius, segments, sides), mat);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  };
  // 肩 / 肘 / 腕 / 掌：折线骨架。上臂先往外下，前臂更陡地下压，
  // 掌再向前伸出——四条腿因此有了"关节感"，不再是一根软管。
  const SHOULDER: Point = [0, 1, 0];
  const ELBOW: Point = [11, -6, 2];
  const WRIST: Point = [22, -15, 5.0];
  const PALM: Point = [29, -21, 6.8];
  const armAxis = new THREE.Vector3(...PALM).sub(new THREE.Vector3(...SHOULDER)).normalize();
  const muscles: number[][] = [
    [1, 0, 0, 8.4, 7.4, 7.6],
    [6, -3, 1, 6.6, 6.8, 6.6],
    [11, -6, 2, 5.6, 6.4, 5.8],
    [16, -11, 4, 5.0, 6.0, 5.2],
    [22, -15, 6, 5.2, 5.4, 4.8],
    [29, -21, 7.5, 6.4, 5.0, 4.6],
  ];
  const field = (x: number, y: number, z: number) => {
    let d = 1000;
    for (const m of muscles) d = smoothUnion(d, ellipsoidDistance(x, y, z, m[0], m[1], m[2], m[3], m[4], m[5]), 3.2);
    return d;
  };
  const arm = new THREE.Mesh(sculptSurface(field, new THREE.Vector3(-10, -32, -9), new THREE.Vector3(44, 10, 16), 56), skinTint);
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
      const t = THREE.MathUtils.clamp((y + 46) / 56, 0, 1);
      const c = new THREE.Color(palette.skin).lerp(deep, (1 - t) * 0.55).lerp(light, t * 0.3);
      // 肘、腕两处关节褶自然更深
      const jointDark = Math.exp(-Math.pow((p.getX(i) - 13) / 3.5, 2)) + Math.exp(-Math.pow((p.getX(i) - 28) / 3.5, 2));
      c.lerp(deep, Math.min(0.45, jointDark * 0.4));
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    arm.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  grainSkin(arm.geometry);
  root.add(arm);
  // Semantic landmarks retain their actual bone/joint positions, not decorative balls.
  for (const [name, p] of [['upper-arm', ELBOW], ['forearm', WRIST], ['palm', PALM]] as [string, Point][]) {
    const bone = new THREE.Object3D(); bone.name = name; bone.position.set(...p); root.add(bone);
  }
  // 掌垫：贴在掌的 +Z 面（朝观众），正面能看见一块深色肉垫
  part('palm-pad', [PALM[0] - 1, PALM[1] - 1, 9.2], [4.8, 3.4, 1.2], padMat);
  // 腕部内侧的第二块小垫
  part('wrist-pad', [19, -12, 9.6], [2.7, 2.2, 0.9], padMat);
  // 掌背的肌腱：贴着手背表面走，从腕到每个趾基，粗细明显小于旧版，
  // 不再像三根悬空的细线。
  const digitSpecs: { base: Point; rotation: number; length: number }[] = [
    // 三个前趾：从掌的外缘向前下方张开
    { base: [35.2, -18.8, 8.6], rotation: -0.18, length: 19 },
    { base: [36.0, -21.4, 8.6], rotation: -0.48, length: 22 },
    { base: [34.0, -23.6, 8.0], rotation: -0.8, length: 18 },
    // 拇趾：从掌的内缘（靠近身体）向下后方挑起，与前趾相对
    { base: [24.0, -21.6, 6.8], rotation: -1.55, length: 15 },
  ];
  for (let i = 0; i < 3; i++) {
    const theta = -0.15 - i * 0.3;
    const x1 = WRIST[0] + 3, y1 = WRIST[1] - 3, z1 = 10.4;
    const x2 = digitSpecs[i].base[0], y2 = digitSpecs[i].base[1], z2 = digitSpecs[i].base[2] + 1.2;
    strand('extensor-tendon', [[x1, y1 + i * 1.3, z1], [(x1 + x2) / 2, (y1 + y2) / 2 + i * 0.6, (z1 + z2) / 2 + 0.2], [x2, y2, z2]], 0.42, crease, root, 20, 8);
    void theta;
  }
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
    // 趾垫：贴在趾的 +Z 面（看到的那一侧），让趾不是一根光滑的管子
    part('digital-pad', [l * 0.56, -4.2, 4.35], [l * 0.2, 1.7, 0.55], padMat, digit);
    part('digital-pad-2', [l * 0.34, -1.8, 4.5], [l * 0.13, 1.2, 0.45], padMat, digit);
    // Tapered hooked keratin claw is elliptic, with a dorsally raised ridge.
    // 爪尖全部向下收钩（-Y），并略微向掌心回弯（-Z），从正面看是一排尖钩。
    const talonPts: Point[] = [[l * 0.9, -6.3, -1.2], [l + 4.5, -9.6, 0], [l + 5.5, -14.5, 0.3], [l + 2, -18.8, -1.4], [l - 1, -20.4, -2.5]];
    const talon = strand(`curved-talon-${i}`, talonPts, 2.7, horn, digit);
    talon.scale.z = 0.76;
    // 爪尖由根到梢的**渐变**：根深青铜，腹侧一道浅色磨痕，梢端象牙白。
    {
      const colors: number[] = [];
      // 与 strand() 里的 taperedTube(pts, radius, 30, 12) 对齐：顶点数 (30+1)*(12+1)
      const seg = 30, sides = 12;
      const rootColor = new THREE.Color(palette.talon).lerp(new THREE.Color('#8a5a2a'), 0.5);
      const tip = new THREE.Color(palette.talonTip);
      for (let r = 0; r <= seg; r++) {
        const t = r / seg;
        // 底侧（sin(a) < 0）更浅：那是爪与地面磨出的浅痕
        const c = rootColor.clone().lerp(tip, THREE.MathUtils.smoothstep(t, 0.12, 0.9));
        for (let j = 0; j <= sides; j++) {
          const a = j / sides * Math.PI * 2;
          const wear = 1 + 0.1 * Math.max(0, -Math.sin(a)) * t;
          colors.push(Math.min(1, c.r * wear), Math.min(1, c.g * wear), Math.min(1, c.b * wear));
        }
      }
      talon.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      (talon.material as THREE.MeshStandardMaterial).vertexColors = true;
    }
    strand('talon-ridge', talonPts.map(([x, y, z]) => [x, y + 0.3, z + 1.5]), 0.5, tipMat, digit, 30, 8);
    part('nail-cuticle', [l * 0.88, -5.9, -1.1], [2.9, 2.8, 2.6], scute, digit);
    // 关节褶：每一节骨节处横向压一根深色褶线，趾不再是光滑香肠
    for (const joint of [0.3, 0.62]) {
      const x = l * joint, y = -joint * 5.4;
      strand('joint-fold', [[x - 1, y - 2.6, 3.4], [x, y, 4.6], [x + 1, y + 2.2, 3.6]], 0.22, crease, digit, 20, 8);
    }
    digits.push(digit);
  });
  const shield = scaleGeometry(completed);
  const dummy = new THREE.Object3D();
  const transforms: THREE.Matrix4[] = [];
  // 鳞板沿肢体主轴排布：+Y 沿肢体方向、+X 横跨体表、+Z 为法线。
  // 旧版只对齐法线再 rotateZ，鳞片的朝向在世界里是随机的，远看是一串黄斑。
  const scuteBasis = (p: THREE.Vector3, normal: THREE.Vector3) => {
    const yAxis = armAxis.clone().addScaledVector(normal, -armAxis.dot(normal));
    if (yAxis.lengthSq() < 1e-4) yAxis.set(0, -1, 0);
    yAxis.normalize();
    const xAxis = new THREE.Vector3().crossVectors(yAxis, normal).normalize();
    return new THREE.Matrix4().makeBasis(xAxis, yAxis, normal);
  };
  for (let row = 0; row < 22; row++) for (let col = 0; col < 15; col++) {
    const x = -7 + row * 2.0, y = -26 + col * 2.0 + (row % 2) * 1.0;
    // Project each scute onto the fused skin; no loose scales hanging in space.
    let z = 25;
    let hit = false;
    for (let j = 0; j < 55; j++) {
      const d = field(x, y, z);
      if (d < 0.015) { hit = true; break; }
      z -= Math.max(0.04, d * 0.65);
      if (z < -2) break;
    }
    if (!hit || (x < 13 && y < -17)) continue;
    const p = new THREE.Vector3(x, y, z);
    const normal = fieldNormal(field, p);
    dummy.position.copy(p).addScaledVector(normal, 0.03);
    dummy.quaternion.setFromRotationMatrix(scuteBasis(p, normal));
    dummy.scale.set(1.25, 1.9, 0.5);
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
  strand('wrist-pigment-fold', [[19, -19, 9.2], [22, -15, 11.0], [25, -11, 10.2]], 0.6, cuff, root, 20, 8);
  strand('wrist-pigment-fold', [[22, -20, 9.2], [25, -16, 11.6], [28, -11, 10.8]], 0.4, cuff, root, 20, 8);
  digits.forEach((digit, i) => {
    const matrices: THREE.Matrix4[] = [];
    for (let row = 0; row < 6; row++) for (let col = 0; col < 2; col++) {
      const x = 2 + row * digitSpecs[i].length / 6;
      const y = -row * 0.9 + (col ? 1.5 : -1.5);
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
      dummy.quaternion.setFromRotationMatrix(scuteBasis(p, normal));
      dummy.scale.set(0.95, 1.35, 0.4);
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
    // 趾的抓握动作：绕掌心小幅张合，幅度很小，避免四趾在屏幕上"乱甩"
    digit.rotation.z = rest[i] + Math.sin(seconds * 0.85 + phase + i * 0.35) * 0.03;
    digit.rotation.y = Math.sin(seconds * 0.85 + phase + i * 0.3) * 0.035;
  });
}
