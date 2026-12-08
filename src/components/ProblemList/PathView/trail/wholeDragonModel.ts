import * as THREE from 'three';
import { createChineseDragonModel, scaleGeometry } from './chineseDragonModel';
import { dragonPalette, dragonBodyScalePigment } from './dragonPalette';
import { samplePathPoints } from './spine';
import { createDragonLimb, animateDragonClaw } from './dragonClawModel';
import { bodyDisplacement, installBodyMotion } from './dragonMotion';
export { createDragonLimb } from './dragonClawModel';

export interface WholeDragonLayout {
  width: number;
  paths: string[];
  head: { x: number; y: number; size: number };
}

/** Planar path, genuinely round cross-section: +Z is towards the user. */
export function sweptDragonBody(
  curve: THREE.CatmullRomCurve3,
  radiusAt: (t: number) => number,
  segments: number,
  completed = false
) {
  const sides = 20;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const palette = dragonPalette(completed);
  const dorsal = new THREE.Color(palette.skinDeep);
  // 腹面不再是接近白的奶油色：亮到发白会在镜头正对的那一长条上读成
  // 一条"塑料腹带"，并且和龙头的深金色断成两截。改用暖蜂蜜金。
  const belly = new THREE.Color(palette.skinMuzzle);
  const flank = new THREE.Color(palette.flank);
  const headGold = new THREE.Color(palette.skin);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t), tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const r = radiusAt(t);
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * Math.PI * 2;
      // 蛇腹：皮肤横截面**不是正圆**。在背腹方向压扁（腹面略平），
      // 侧面半径略大，读起来才像一段有肌肉的身体，而不是一根水管/香肠。
      const flatten = 1 - 0.16 * Math.max(0, Math.sin(a)) + 0.06 * Math.max(0, -Math.sin(a));
      const bulge = 1 + 0.04 * Math.cos(a * 2);
      positions.push(p.x + side.x * Math.cos(a) * r * bulge, p.y + side.y * Math.cos(a) * r * bulge, p.z + Math.sin(a) * r * flatten);
      // +Z 朝镜头一侧是腹部（暖蜂蜜金），-Z 是背脊（深琥珀），
      // 侧面是赤铜过渡。有了这层顶点色，鳞缝里露出的皮肤不再是一片死金。
      const toward = (Math.sin(a) + 1) / 2;
      const c = dorsal.clone().lerp(belly, 0.08 + toward * 0.72);
      c.lerp(flank, Math.abs(Math.cos(a)) * 0.22);
      // 靠近颈根（t → 1）皮肤向龙头的深金色过渡，避免"奶油脖子 + 金脸"的接缝
      const neckBlend = THREE.MathUtils.smoothstep(t, 0.8, 1);
      c.lerp(headGold, neckBlend * 0.42);
      colors.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < segments; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j, b = a + sides + 1;
    indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createWholeDragonModel(layout: WholeDragonLayout, completed: boolean) {
  const root = new THREE.Group();
  root.name = 'whole-volumetric-dragon';
  const palette = dragonPalette(completed);
  const skin = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.46, metalness: 0.2, envMapIntensity: 0.7 });
  const scaleMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.3, metalness: 0.42, side: THREE.DoubleSide, envMapIntensity: 1.0 });
  const belly = new THREE.MeshStandardMaterial({ color: palette.belly, roughness: 0.46, metalness: 0.16, envMapIntensity: 0.75 });
  const finMat = new THREE.MeshStandardMaterial({ color: palette.fin, roughness: 0.54, metalness: 0.14, side: THREE.DoubleSide, envMapIntensity: 0.7 });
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
    const muscle = 1 + 0.026 * Math.sin(t * length / 57) * Math.sin(Math.PI * t);
    return tailFade * (base + neck * neck * (headScale * 0.56 - base)) * muscle;
  };
  const bodyGeometry = sweptDragonBody(curve, radiusAt, Math.min(2200, Math.ceil(length / 4)), completed);
  const body = new THREE.Mesh(bodyGeometry, skin);
  body.name = 'continuous-tail-body-neck';
  body.receiveShadow = true;
  root.add(body);
  // 鳞片密度：之前每 6.2px 一排、每排 12 列，结果是满身细密条纹（像蛇皮）。
  // 现在一排间隔 ~9px、每排 13 片，只贴在**背侧 2/3 圈**，
  // 腹部留给腹甲——这样鳞片才是一枚枚"片"，而不是连续条纹。
  const scaleGeo = scaleGeometry(completed);
  const rows = Math.ceil(length / 9);
  const perRow = 13;
  const scales = new THREE.InstancedMesh(scaleGeo, scaleMaterial, (rows + 1) * perRow);
  scales.name = 'body-geometric-scales';
  // 腹甲：用同一片"瓦"几何放大成腹鳞板，而不是一排压扁的球——
  // 球板在侧面看是椭圆贴片，才会读成"骷髅肋骨"。
  const plates = new THREE.InstancedMesh(scaleGeo, belly, rows + 1);
  plates.name = 'segmented-belly-armour';
  const dummy = new THREE.Object3D();
  const posZ = new THREE.Vector3(0, 0, 1);
  // 截面是背腹压扁的椭圆（与 sweptDragonBody 一致）。鳞片/腹甲的落点必须
  // 乘同一个 flatten/bulge，否则按正圆算出来的位置会在背腹方向浮离皮肤。
  const flattenAt = (a: number) => 1 - 0.16 * Math.max(0, Math.sin(a)) + 0.06 * Math.max(0, -Math.sin(a));
  const bulgeAt = (a: number) => 1 + 0.04 * Math.cos(a * 2);
  const surfaceAt = (p: THREE.Vector3, side: THREE.Vector3, a: number, r: number) => p.clone()
    .addScaledVector(side, Math.cos(a) * r * bulgeAt(a))
    .addScaledVector(posZ, Math.sin(a) * r * flattenAt(a));
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, p = curve.getPointAt(t), tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const r = radiusAt(t);
    for (let j = 0; j < perRow; j++) {
      // 只覆盖背侧约 3/4 圈（角度从 -0.66π 到 +0.66π），腹侧留给腹甲
      const angle = (-0.66 + (j / (perRow - 1)) * 1.32) * Math.PI + ((i % 2) ? 0.06 : -0.06);
      const normal = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(posZ, Math.sin(angle));
      dummy.position.copy(surfaceAt(p, side, angle, r)).addScaledVector(normal, 0.02);
      // Y axis points along spine; Z along the radial normal (no Frenet flips).
      const xAxis = new THREE.Vector3().crossVectors(tangent, normal).normalize();
      const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
      dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, normal));
      // 一枚鳞：横向略宽、纵向沿脊线拉长，弧面像"瓦"一样层层压叠
      dummy.scale.set(Math.max(0.24, r * 0.72), 4.0, 2.4);
      dummy.updateMatrix();
      scales.setMatrixAt(i * perRow + j, dummy.matrix);
      // 色带位置用鳞片所在截面的 toward（a=π/2 为腹面，a=-π/2 为背脊）
      const toward = (Math.sin(angle) + 1) / 2;
      const tint = dragonBodyScalePigment(completed, toward, i * perRow + j, t);
      // 稀疏点缀：极少数背侧鳞片泛一点玉青/亮金，像老龙的包浆。
      // 用散列挑选而不是周期取模，落点不成条纹；比例控制在 3%/2% 以内，
      // 远看仍是一条连续金鳞，近看才有零星的玉与高光。
      const seed = i * perRow + j;
      const hash = Math.sin(seed * 12.9898) * 43758.5453;
      const pick = hash - Math.floor(hash);
      if (toward < 0.55 && pick < 0.06) tint.lerp(new THREE.Color(palette.jade), 0.26);
      else if (pick > 0.96) tint.lerp(new THREE.Color(palette.highlight), 0.24);
      scales.setColorAt(i * perRow + j, tint);
    }
    // 腹甲：围绕身体正前方下缘的一排弧形横板，像真龙的"腹鳞"。
    const normal = side.clone().multiplyScalar(-0.28).addScaledVector(posZ, 0.9598).normalize();
    dummy.position.copy(surfaceAt(p, side, Math.atan2(0.9598, -0.28), r * 0.97));
    const plateX = new THREE.Vector3().crossVectors(tangent, normal).normalize();
    const plateY = new THREE.Vector3().crossVectors(normal, plateX).normalize();
    dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(plateX, plateY, normal));
    dummy.rotateZ(Math.PI / 2);
    // 横向铺满腹面、纵向几乎相连：腹鳞是**宽横板**，一节压一节，
    // 读成一条连续的奶油色腹甲，而不是一排间距很大的横档。
    dummy.scale.set(r * 0.92, r * 0.78, 0.9);
    dummy.updateMatrix();
    plates.setMatrixAt(i, dummy.matrix);
    // 腹甲配色：中央亮、两侧收暗，向尾部渐浅，与背侧金鳞形成明确分区。
    const plateLight = new THREE.Color(palette.bellyLight).lerp(new THREE.Color(palette.skinThroat), 0.35);
    const plateDeep = new THREE.Color(palette.belly).lerp(new THREE.Color(palette.flank), 0.2);
    plates.setColorAt(i, plateDeep.clone()
      .lerp(plateLight, 0.42 + 0.22 * Math.sin(i * 0.7))
      .lerp(new THREE.Color(palette.highlight), 0.06)
      .multiplyScalar(0.97 + 0.05 * Math.sin(i * 2.1)));
  }
  scaleMaterial.color.set('#ffffff');
  belly.color.set('#ffffff');
  scales.receiveShadow = true;
  root.add(scales, plates);
  /**
   * 背鳍：沿龙身**背侧**那一边（屏幕上朝上的那一侧）铺开的一条连续鳍膜。
   *
   * 上一版把鳍铺在侧面法线 side 上（side 是曲线的法线，指向 x/y 方向），
   * 于是鳍立在身体侧面，从正面（相机沿 -Z 看）根本看不见，
   * 只看到身体边缘一圈小凸起。真正的背鳍应该站在**屏幕平面内的上缘**——
   * 也就是 -y 方向。这里的 "背" 取 (0,-1,0)，因为画布 y 轴向下。
   */
  const finPositions: number[] = [], finIndices: number[] = [], finColors: number[] = [];
  const finSegments = Math.ceil(length / 3);
  const dorsal = new THREE.Vector3(0, -1, 0);
  for (let i = 0; i <= finSegments; i++) {
    const t = i / finSegments;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    // 背侧方向：屏幕平面内的 -y，与切线正交化（保证永远垂直于身体走向）
    const back = dorsal.clone().addScaledVector(tangent, -dorsal.dot(tangent)).normalize();
    const radius = radiusAt(t);
    // 背鳍是**尖脊**而不是一排格子：尖端上翻、基部收窄，鳍从远看是一条锯齿状的背脊线
    const wave = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(t * length / 26 * Math.PI)), 1.2);
    const h = (7 + radius * 0.62) * wave * Math.min(1, t * 40, (1 - t) * 25) * (1 + 0.35 * Math.sin(t * length * 0.35));
    // 鳍膜有厚度（z 方向 ±0.9），但只占背缘一条，不遮挡身体正面
    for (const dz of [-0.9, 0.9]) for (const edge of [0, 1]) {
      const across = radius - 0.5 + edge * h;
      finPositions.push(p.x + back.x * across, p.y + back.y * across, p.z + dz);
      // 背鳍三段色：根部深琥珀（鳍膜），中段橙金，鳍尖亮金——
      // 高浪处的鳍尖再往「火焰鬃」的橙梢偏一档，背脊线上有明暗起伏，
      // 不再是一条均匀的琥珀色锯齿带。
      let pigment: THREE.Color;
      if (!edge) pigment = new THREE.Color(palette.fin);
      else {
        pigment = new THREE.Color(palette.finTip)
          .lerp(new THREE.Color(palette.crestLight), wave * 0.35)
          .lerp(new THREE.Color(palette.crestTip), Math.max(0, wave - 0.55) * 0.5);
      }
      if (dz > 0) pigment.multiplyScalar(0.94);   // 背面一片略暗，有厚度感
      finColors.push(pigment.r, pigment.g, pigment.b);
    }
  }
  for (let i = 0; i < finSegments; i++) {
    const a = i * 4, b = a + 4;
    finIndices.push(a, b, a + 1, b, b + 1, a + 1, a + 2, a + 3, b + 2, b + 2, a + 3, b + 3, a + 1, b + 1, a + 3, b + 1, b + 3, a + 3);
  }
  const finGeometry = new THREE.BufferGeometry();
  finGeometry.setAttribute('position', new THREE.Float32BufferAttribute(finPositions, 3));
  finGeometry.setAttribute('color', new THREE.Float32BufferAttribute(finColors, 3));
  finGeometry.setIndex(finIndices);
  finGeometry.computeVertexNormals();
  const sailMat = finMat.clone();
  sailMat.color.set('#ffffff');
  sailMat.vertexColors = true;
  const sail = new THREE.Mesh(finGeometry, sailMat);
  sail.name = 'continuous-dorsal-sail';
  root.add(sail);
  /**
   * 尾鳍：一片**扇形**的尾鳍，不是三根细"天线"。
   *
   * 之前是三根 7~10px 半径的 taperedTube 从尾尖伸出，画面上就是三根毛。
   * 尾鳍应该是一片扇形膜：根部宽、外缘是三道波浪，中间厚、边缘薄。
   * 用一段"扇形带"几何直接生成：沿弧线扫出一圈弦，中间给出厚度。
   */
  const tailTip = curve.getPointAt(Math.min(0.02, 40 / length));
  const tailTangent = curve.getTangentAt(0);
  // 尾鳍从尾尖**向上**张开（屏幕上方），并与尾轴正交：
  // 这样它不会缩在「开始」按钮后面，而是一片从节点上方挑开的扇。
  // 尾鳍向上偏左张开（屏幕坐标 y 向下，所以向上是 -y、向左是 -x）：
  // 这样整片鳍都落在「开始」胶囊的左上方空白处，不与节点圆、标签打架。
  const tailUp = new THREE.Vector3(0, -1, 0).normalize();
  const tailBack = tailUp.addScaledVector(tailTangent, -tailUp.dot(tailTangent)).normalize();
  {
    // 尾尖本身在"开始"节点圆的正上方；扇形再从尾尖**向上**铺开 40px，
    // 这样整片尾鳍都在节点圆上方，不会被节点盖住。
    // 尾尖在节点圆正上方；鳍座整体再向左上方挪一段
    // 底座放在节点圆顶部之上 26px 的位置（"开始"胶囊在节点上方约 60px，
    // 这两者之间有足够空白容纳一片尾鳍）
    // 鳍座放在「开始」胶囊与节点圆之间那条空白的中线附近
    const hub = new THREE.Vector3(tailTip.x - 6, tailTip.y - 52, 0);
    const fanPositions: number[] = [], fanColors: number[] = [], fanIndices: number[] = [];
    const fanRoot = new THREE.Color(palette.fin);
    const fanTip = new THREE.Color(palette.finTip);
    const rays = 11;                // 扇面上的射线（骨梁）
    const span = Math.PI * 0.95;    // 张角 ~170°：一片干净的扇，不会拖到节点下方
    const R = 52;                   // 鳍展半径（节点圆半径约 56，留出空白）
    const rootW = 9;                // 根部半宽
    for (let i = 0; i <= rays; i++) {
      const u = i / rays;
      const a = (u - 0.5) * span;
      // 扇形方向：从尾尖沿 tailTangent 方向张开，再向 tailBack 侧铺
      const dirX = tailBack.x * Math.cos(a) - tailBack.y * Math.sin(a);
      const dirY = tailBack.y * Math.cos(a) + tailBack.x * Math.sin(a);
      // 浪形外缘：每个射线端点在 R 附近起伏
      const rr = R * (0.82 + 0.36 * Math.abs(Math.sin(u * Math.PI * 3.5)));
      const rootX = hub.x + dirX * 2;
      const rootY = hub.y + dirY * 2 - rootW * 0.15;
      for (const z of [-0.7, 0.7]) {
        fanPositions.push(rootX, rootY, z);
        fanColors.push(fanRoot.r, fanRoot.g, fanRoot.b);
        fanPositions.push(hub.x + dirX * rr, hub.y + dirY * rr, z);
        fanColors.push(fanTip.r, fanTip.g, fanTip.b);
      }
    }
    // 每个射线 4 个顶点：[内-左z, 外-左z, 内-右z, 外-右z]
    for (let i = 0; i < rays; i++) {
      const a = i * 4, b = a + 4;
      // 每个射线块 4 个顶点：[内-z0, 外-z0, 内-z1, 外-z1]
      // 双面材质下不必区分正反面，按同一方向给三角形即可。
      fanIndices.push(a, a + 1, b, b, a + 1, b + 1);
      fanIndices.push(a + 2, a + 3, b + 2, b + 2, a + 3, b + 3);
      fanIndices.push(a, a + 2, b, b, a + 2, b + 2);
      fanIndices.push(a + 1, a + 3, b + 1, b + 1, a + 3, b + 3);
    }
    const fanGeo = new THREE.BufferGeometry();
    fanGeo.setAttribute('position', new THREE.Float32BufferAttribute(fanPositions, 3));
    fanGeo.setAttribute('color', new THREE.Float32BufferAttribute(fanColors, 3));
    fanGeo.setIndex(fanIndices);
    fanGeo.computeVertexNormals();
    const fanMat = finMat.clone();
    fanMat.color.set('#ffffff');
    fanMat.vertexColors = true;
    const fan = new THREE.Mesh(fanGeo, fanMat);
    fan.name = 'solid-caudal-fin';
    root.add(fan);
    // 尾柄：把鳍根与尾身连起来，不留下悬空的扇形
    const dx = hub.x - tailTip.x, dy = hub.y - tailTip.y;
    const stemLen = Math.hypot(dx, dy) + 10;
    const stemGeo = new THREE.CylinderGeometry(rootW * 0.5, rootW * 0.2, stemLen, 14, 1, true);
    const stem = new THREE.Mesh(stemGeo, finMat);
    stem.name = 'caudal-stem';
    stem.position.set((tailTip.x + hub.x) / 2, (tailTip.y + hub.y) / 2, 0);
    // 圆柱默认沿 +y，把 +y 转到 (dx,dy) 方向
    stem.rotation.z = -Math.atan2(dx, dy) + Math.PI;
    root.add(stem);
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
    // 肩部要**嵌进**身体：之前把肩膀放在轴线外侧 r*0.55 处，
    // 手臂像贴上去的玩具胳膊，肩球完全露在形体外面。
    // 现在肩膀中心沿身体法线内收半个半径，再用四肢的胖肩球包住这一节。
    leg.position.copy(p);
    const radial = new THREE.Vector3(-curve.getTangentAt(t).y, curve.getTangentAt(t).x, 0).normalize();
    leg.position.addScaledVector(radial, sign * radiusAt(t) * 0.18);
    leg.position.z += 4;
    // 让臂根更靠近体表、朝向斜下方：前肢与后肢用不同姿态，四只爪子才不会像四根相同的图钉。
    leg.rotation.z = sign * (-0.28 + (i < 2 ? 0.06 : -0.1));
    leg.rotation.y = sign * 0.12 * (i < 2 ? 1 : -1);
    const scale = layout.width < 560 ? 0.86 : 1.16;
    leg.scale.set(sign * scale, scale, scale);
    root.add(leg);
    legs.push(leg);
  }
  const nodeYs = nodePositions.map(node => node.y);
  // Include the final ascension waypoint so UI-adjacent deformation is pinned too.
  nodeYs.push(end.y);
  const headObjects = new Set<THREE.Object3D>();
  head.root.traverse(obj => headObjects.add(obj));
  const motionMaterials = new Set<THREE.MeshStandardMaterial>();
  root.traverse(obj => {
    if (headObjects.has(obj) || !(obj instanceof THREE.Mesh)) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    materials.forEach(mat => { if (mat instanceof THREE.MeshStandardMaterial) motionMaterials.add(mat); });
    obj.frustumCulled = false; // Rest bounds do not include the 5px swimming envelope.
  });
  const updateUniforms = Array.from(motionMaterials).map(mat => installBodyMotion(mat, nodeYs));
  const movedAttachment = new THREE.Vector3();
  const pivot = new THREE.Vector3(0, 1.18, -0.44).multiplyScalar(headScale);
  const rotation = new THREE.Euler();
  const quaternion = new THREE.Quaternion();
  const rotatedPivot = new THREE.Vector3();
  let disposed = false;
  return {
    root, curve, radiusAt, head, legs, attachment, nodeYs,
    update: (time: number, yaw = 0.42, pitch = 0, gaze = { x: 0, y: 0 }, headVisible = true) => {
      if (disposed) return;
      updateUniforms.forEach(update => update(time));
      legs.forEach((leg, i) => animateDragonClaw(leg, time, i * 0.9));
      if (headVisible) head.update(time, gaze);
      // Body, head socket and limb shoulders share the same world-space wave.
      movedAttachment.copy(attachment).add(bodyDisplacement(attachment.y, time, nodeYs));
      rotation.set(pitch, yaw, 0, 'YXZ');
      quaternion.setFromEuler(rotation);
      head.root.quaternion.copy(quaternion);
      rotatedPivot.copy(pivot).applyQuaternion(quaternion);
      head.root.position.copy(movedAttachment).sub(rotatedPivot);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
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
