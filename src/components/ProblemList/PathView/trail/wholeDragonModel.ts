import * as THREE from 'three';
import { createChineseDragonModel, scaleGeometry, taperedTube } from './chineseDragonModel';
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
      // 轮廓边缘压暗：正交镜头下身体是一根竖直的带子，只有两侧剪影能读出
      // 圆柱体积。剪影附近（|cos a| → 1）向深琥珀过渡，正面正中保持蜂蜜金，
      // 这条明暗差就是"一条有厚度的身体"和"一条扁平飘带"的全部区别。
      c.lerp(dorsal, Math.pow(Math.abs(Math.cos(a)), 2.6) * 0.42);
      // 背半侧（sin a < 0）整体再压一档，避免背面和正面同样亮
      if (Math.sin(a) < 0) c.multiplyScalar(0.9);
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
  // 皮肤/鳞片的粗糙度必须往上抬：正交镜头下身体是一根竖直圆柱，
  // roughness 0.3~0.46 + 金属度 0.2~0.42 会在正中生成一条极窄的镜面高光，
  // 这条高光把身体切成"上暗 / 中亮白 / 下暗"三段——远看像一条奶油色飘带。
  // 抬到 0.58/0.62 后高光变成宽而柔的受光面，配合剪影压暗，整根才是圆柱。
  const skin = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.6, metalness: 0.14, envMapIntensity: 0.62 });
  const scaleMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.56, metalness: 0.3, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  const belly = new THREE.MeshStandardMaterial({ color: palette.belly, roughness: 0.62, metalness: 0.12, envMapIntensity: 0.6 });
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
  // 鳞片密度：每 6px 一排、每排 13 片。
  // 上一版每排 17 片、单片宽 10.8px（2×0.34r），横向压了 3 列，
  // 远看就并成一条条横向"档"——这是整根身体读成梯子/蜈蚣节的原因。
  // 现在每排 13 片，单片横宽 ≈ 6px（略盖住 4.8px 的列距），
  // 纵向 8.4px（压过 6px 排距 2px），横向只搭一道边：覆瓦但不并档。
  // 奇偶排错开半列，缝隙走砖墙斜线，不再连成贯通横沟。
  const scaleGeo = scaleGeometry(completed);
  const rows = Math.ceil(length / 6);
  const perRow = 13;
  const columnSpacingAngle = (1.32 * Math.PI) / (perRow - 1);
  // 每排额外 6 枚腹侧边鳞（每侧 3 枚），盖住腹甲与背侧鳞的接缝
  const lateralPerRow = 6;
  const lateralBase = (rows + 1) * perRow;
  const scales = new THREE.InstancedMesh(scaleGeo, scaleMaterial, (rows + 1) * (perRow + lateralPerRow));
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
      // 奇偶排各错开半列，鳞缝走砖墙斜线而不是连成横向长沟。
      const angle = (-0.66 + (j / (perRow - 1)) * 1.32) * Math.PI + ((i % 2) ? columnSpacingAngle * 0.5 : 0);
      const normal = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(posZ, Math.sin(angle));
      dummy.position.copy(surfaceAt(p, side, angle, r)).addScaledVector(normal, 0.02);
      // Y axis points along spine; Z along the radial normal (no Frenet flips).
      const xAxis = new THREE.Vector3().crossVectors(tangent, normal).normalize();
      const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
      dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, normal));
      // 一枚鳞：横宽 ≈ 1.05 个列距（只搭一道边），纵长 ≈ 1.4 个排距。
      // X 缩放 = 0.22r：几何横向半宽 0.8，放大后整片约 5.5px，
      // 正好盖住 r≈16 处 5.5px 的列距——相邻只压一道缝，不会并成横档。
      // Y 缩放 8.4/2 ≈ 4.2（几何纵向半宽 1.0）：整片 8.4px，压过 6px 排距 2.4px。
      // Z 是浮雕高度：几何圆顶只有 0.11 单位，Z=3.0 算出 ≈0.33px 起伏；
      // 上一版 5.2 会让每片都翻成玻璃珠，在近景里读成"玉米粒"。
      dummy.scale.set(Math.max(0.18, r * 0.22), 4.2, 3.0);
      dummy.updateMatrix();
      scales.setMatrixAt(i * perRow + j, dummy.matrix);
      // 色带位置用鳞片所在截面的 toward（a=π/2 为腹面，a=-π/2 为背脊）
      const toward = (Math.sin(angle) + 1) / 2;
      const tint = dragonBodyScalePigment(completed, toward, i * perRow + j, t);
      // 鳞片同样按径向位置压暗：剪影处的鳞要比正面亮部暗一档，
      // 否则整根身体在照片里是一块均匀的金色贴纸。
      tint.multiplyScalar(0.8 + 0.2 * Math.pow(Math.max(0, Math.sin(angle)), 0.7));
      if (Math.sin(angle) < 0) tint.multiplyScalar(0.88);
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
    // 腹侧边鳞（lateral scutes）：在腹甲与背侧鳞之间各压出一条小鳞带，
    // 专门盖住两者接缝处露出的深色皮肤；向腹部渐变为浅金，读成"腹甲包边"。
    for (const sgn of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const angle = sgn * (0.28 - k * 0.055) * Math.PI + (i % 2 ? 0.03 : -0.03);
        const normal = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(posZ, Math.sin(angle));
        dummy.position.copy(surfaceAt(p, side, angle, r)).addScaledVector(normal, 0.014);
        const xAxis = new THREE.Vector3().crossVectors(tangent, normal).normalize();
        const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
        dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, normal));
        dummy.scale.set(Math.max(0.2, r * 0.34), 8.2, 2.6);
        dummy.updateMatrix();
        // 每排 6 枚：紧跟在主鳞块之后（见 InstancedMesh 容量分配）
        const lateralIndex = lateralBase + i * lateralPerRow + (sgn > 0 ? 3 : 0) + k;
        scales.setMatrixAt(lateralIndex, dummy.matrix);
        const lateralTint = new THREE.Color(palette.scales)
          .lerp(new THREE.Color(palette.bellyLight), 0.45 - k * 0.1)
          .multiplyScalar(0.93 + 0.07 * Math.sin(i * 1.9 + k));
        scales.setColorAt(lateralIndex, lateralTint);
      }
    }
    // 腹甲：围绕身体正前方下缘的一排弧形横板，像真龙的"腹鳞"。
    const normal = side.clone().multiplyScalar(-0.28).addScaledVector(posZ, 0.9598).normalize();
    dummy.position.copy(surfaceAt(p, side, Math.atan2(0.9598, -0.28), r * 0.97));
    const plateX = new THREE.Vector3().crossVectors(tangent, normal).normalize();
    const plateY = new THREE.Vector3().crossVectors(normal, plateX).normalize();
    dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(plateX, plateY, normal));
    dummy.rotateZ(Math.PI / 2);
    // 腹面横向铺满（宽度必须盖住背侧鳞未覆盖的 ±28° 缺口），
    // 但**纵向只留 1.25 倍排距**：上一版给到 r*0.62（≈3 倍排距），
    // 20 多片互相压满，中心就成了没有任何分节的奶油色宽带——
    // 正交镜头正对着腹面，这条带正是"飘带/面条"读感的真正来源。
    // 现在每节腹板边缘都露出来，连同鳞缘压暗读成一列真实的腹鳞。
    // Z 抬到 2.2：腹甲同样要有浮雕起伏，但远低于鳞片，
    // 免得腹面变成一排鼓起的枕头。
    dummy.scale.set(r * 1.2, 7.2, 2.2);
    dummy.updateMatrix();
    plates.setMatrixAt(i, dummy.matrix);
    // 腹甲配色：中央亮、两侧收暗，向尾部渐浅，与背侧金鳞形成明确分区。
    // 明度压一档（不再接近奶白），免得腹面成为一条高亮白带。
    const plateLight = new THREE.Color(palette.bellyLight).lerp(new THREE.Color(palette.skinThroat), 0.5);
    const plateDeep = new THREE.Color(palette.belly).lerp(new THREE.Color(palette.flank), 0.3);
    plates.setColorAt(i, plateDeep.clone()
      .lerp(plateLight, 0.3 + 0.16 * Math.sin(i * 0.7))
      .lerp(new THREE.Color(palette.highlight), 0.05)
      .multiplyScalar(0.95 + 0.05 * Math.sin(i * 2.1)));
  }
  scaleMaterial.color.set('#ffffff');
  belly.color.set('#ffffff');
  scales.receiveShadow = true;
  root.add(scales, plates);
  /**
   * 背脊鬃：沿龙身背缘（**模型 +Y = 屏幕上方**）排列的一排火焰状鬃。
   *
   * 历史问题：
   *   1) 最早是一条连续鳍膜 + |sin| 高度函数，侧面看是等距同形的三角锯齿；
   *   2) 后来改成锥形管，但把 (0,-1,0) 当成"屏幕上方"——那个方向其实是
   *      屏幕下方，整排鬃倒伏贴体，读成体侧的一溜红刺；
   *   3) 根点又用错符号落到剪影下缘，尖朝上长时钻进身体里被遮挡。
   *
   * 现行做法：
   *   - 几何：taperedTube 带 -X 后掠弧线的火舌，有截面、正背面都有实体轮廓；
   *   - 根部：投影上缘（弯段）连续收敛到前表面中线（竖直段）；
   *   - 深度：根部推到身体正面之外（z≈1.3r），正交下不改变屏幕位置；
   *   - 朝向：宽面正对镜头、屏幕上方向生长并左右交替舔舐；
   *   - 配色：深朱根 → 赤橙中段 → 亮金梢，与龙头鬃毛同一套朱红梯度。
   */
  {
    // 间距 10.5：7.5 时整条龙读成密刺毛毛虫，火焰之间没有呼吸；
    // 放宽后是一排被风掀起的火舌，间隙里露出背脊鳞。
    const spacing = 10.5;
    const count = Math.floor(length / spacing);
    /**
     * 单片火舌的几何：沿局部 +Y 生长，同时向局部 -X 后掠弯曲，
     * 半径 2.0 → 0.06 收成尖。旧版是一根直锥，压扁后就成了等腰三角形
     * （"恐龙帆背"）；带上后掠弧线之后，轮廓才像被风掀起来的火焰。
     */
    // 后掠加大到梢端偏离根部 1/3 长度：火舌才像被风掀起，而不是竖直的红刺。
    const tonguePoints: [number, number, number][] = [
      [0, 0, 0], [-0.7, 4.5, 0.4], [-2.2, 9.5, 0.75], [-4.8, 15, 0.5], [-7.6, 20, -0.2],
    ];
    const maneMesh = new THREE.InstancedMesh(
      taperedTube(tonguePoints, 2.6, 16, 8),
      new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.56, metalness: 0.1, envMapIntensity: 0.6 }),
      count
    );
    // 顶点色按长度三段着色（与龙头鬃毛同一套朱红梯度）。
    {
      const geo = maneMesh.geometry;
      const colors: number[] = [];
      const seg = 16, sides = 8;
      // 与龙头鬃毛同一套朱红：根深朱 → 中赤橙 → 梢只在最前端转亮金。
      // 若中段就转金，整根鬃会读成"橙色尖刺"而不是火焰。
      const root = new THREE.Color(palette.crest);
      const mid = new THREE.Color(palette.crestLight);
      const tip = new THREE.Color(palette.crestTip);
      for (let r = 0; r <= seg; r++) {
        const t = r / seg;
        const c = root.clone()
          .lerp(mid, THREE.MathUtils.smoothstep(t, 0.1, 0.6))
          .lerp(tip, THREE.MathUtils.smoothstep(t, 0.62, 1) * 0.9);
        for (let j = 0; j <= sides; j++) {
          const a = j / sides * Math.PI * 2;
          // 圆周受光面提亮、背面压暗，锥体读得出体积
          const shade = 1.02 + 0.12 * Math.sin(a);
          colors.push(c.r * shade, c.g * shade, c.b * shade);
        }
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    }
    maneMesh.name = 'dorsal-flame-mane';
    const dummy = new THREE.Object3D();
    const yAxis = new THREE.Vector3();
    const xAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();
    let placed = 0;
    /**
     * 背脊鬃：沿龙身背缘（屏幕上方）长出的火焰状鬃片。
     *
     * 几何前提（很关键）：平面正交投影里，截面圆投影成一条垂直于切线
     * 的短线段。它在屏幕上"上缘"的位置是
     *   p + side * (-sign(side.y)) * (|side.y| * r)
     * ——注意这里的横向偏移**必须随 |side.y| 连续趋零**。上一版把方向
     * 归一化后再乘 r-1.2，竖直段（|side.y|≈0）时方向几乎纯横向，
     * 鬃根被甩到左/右剪影上，脊线上就只剩一溜漂在边缘外的红刺，
     * 中间还会出现断档。
     *
     * 现行做法：
     *   - 横向：走进投影上缘，幅度 |side.y|*r，弯段自然贴住背缘、
     *     竖直段连续收敛到 0（鬃根回到轮廓中线）；
     *   - 纵深：竖直段必须压到身体**前面**（z > r），否则顺着身体中线
     *     往上长的火舌会被正面的身体完全遮住；弯段只需略微离面。
     */
    // 屏幕上方是模型 +Y。这里曾经写成 (0,-1,0)（把屏幕下方当上方），
    // 结果整排鬃尖朝屏幕下方倒伏、贴着火舌变成体侧锯齿——这是"红刺挂边"
    // 的另一半原因。腿部代码的 DOWN=(0,-1,0) 与本文档一致。
    const upScreen = new THREE.Vector3(0, 1, 0);
    const zUnit = new THREE.Vector3(0, 0, 1);
    for (let i = 2; i < count - 1; i++) {
      const t = i / count;
      const p = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const radius = radiusAt(t);
      const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const upright = 1 - Math.min(1, Math.abs(side.y) * 3);
      // 高度：低频呼吸 + 逐根参差，两端收短融入身体
      const lowWave = 0.72 + 0.28 * Math.sin(t * length * 0.026 + 1.1);
      const jitter = 0.76 + 0.24 * Math.sin(i * 12.9898 + 4.1);
      const taper = Math.min(1, t * 22, (1 - t) * 18);
      // 高度收一档：13.5+0.75r 在页面缩放下接近身体直径，太夸张；
      // 9+0.5r ≈ 半个直径，读成背脊鬃而不是刺。
      const h = (9.0 + radius * 0.5) * lowWave * jitter * taper;
      if (h < 2.0) continue;
      // 根部：投影上缘（弯段）/ 前表面中线（竖直段），两者连续过渡。
      // 上缘方向 = side * sign(side.y)：截面点的屏幕 y 分量为
      // side.y * cos(a) * r，取最大时 cos(a) = sign(side.y)，
      // 偏移就是 side * sign(side.y) * r，其屏幕 y 分量 = |side.y| * r。
      // 千万别写成 -sign，那会落到剪影下缘，火舌朝上长时整根钻进身体里。
      dummy.position.copy(p)
        .addScaledVector(side, Math.sign(side.y || 1) * Math.abs(side.y) * radius)
        // 深度：根部必须落在身体**正面之外**（z > 前表面 z=+r）。
        // 若留在圆柱中面（z≈0），整根火舌会被前表面切掉、只露出顶上一小截，
        // 合成图里就成了一枚枚红色"水泡"。
        // 正交投影下 z 不影响屏幕位置，因此把根部推到 1.3r 只是让火舌
        // 完整地浮在带子前面，屏幕上仍精确地压在剪影上缘/中线上。
        .addScaledVector(zUnit, radius * (1.3 + 0.05 * upright));
      /**
       * 基向量：火舌必须是一片**宽面正对镜头**的叶片，而不是侧棱朝镜头。
       * 上一版把宽度轴取成切线、厚度轴取成径向——正交投影下那正好把
       * 管状截面转成一根 1~2px 的侧棱，整排鬃就并成一条红漆线。
       *
       * 现行做法：
       *   - 生长轴 y：屏幕上方向，略向尾侧倾；
       *   - 宽度/舔舐轴 x：屏幕水平方向（左右交替，像被风掀起的火苗）；
       *   - 厚度轴 z：朝观众。管截面在屏幕上因此展开成 ~10px 宽的叶面。
       */
      yAxis.copy(upScreen).addScaledVector(tangent, -0.4).normalize();
      // 舔舐幅度收小：0.85 时火舌横着甩出去，像棘刺；0.5 更像立起的火苗。
      const flick = (i % 2 ? 1 : -1) * (0.5 + 0.12 * Math.sin(i * 2.3));
      xAxis.set(flick, 0, 0);
      xAxis.addScaledVector(yAxis, -xAxis.dot(yAxis));
      if (xAxis.lengthSq() < 1e-3) xAxis.set(flick, 0, 0);
      xAxis.normalize();
      zAxis.crossVectors(xAxis, yAxis).normalize();
      dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
      // 局部 +Y 是生长轴（长度 = 高度）：横向收窄、纵深拉厚，
      // 让火舌是**细高**的一片，而不是宽过身身的三角帆。
      // 局部 +Y 是生长轴（长度 = 高度）：x 是屏幕横向的舌幅，z 是厚度。
      // x 必须给足（2.4 倍），火舌才在屏幕上展开成一片 ~11px 宽的火焰；
      // 上一版 1.5 倍配合"宽度轴=切线"的基向量，投影后只剩 1~2px 的侧棱。
      dummy.scale.set((1.55 + 0.4 * Math.sin(i * 2.1)) * (i % 3 === 1 ? -1 : 1), h / 20, 0.5 + 0.1 * Math.sin(i * 1.7));
      dummy.updateMatrix();
      maneMesh.setMatrixAt(placed, dummy.matrix);
      const tint = 0.92 + 0.1 * Math.sin(i * 4.3);
      maneMesh.setColorAt(placed, new THREE.Color(1, 1, 1).multiplyScalar(tint));
      placed++;
    }
    maneMesh.count = placed;
    maneMesh.instanceMatrix.needsUpdate = true;
    maneMesh.frustumCulled = false;
    root.add(maneMesh);
  }
  /**
   * 尾梢：一组**火焰状尾羽**，与背脊鬃共用同一种形态语言。
   *
   * 上一版是一片 15 根骨梁的折扇：外缘规矩、每根梁等长，远看就是一柄
   * 打开的纸扇，和体侧那些飘起来的火舌完全不搭。中国龙的尾端应该是一把
   * 向四处散开的、长短不一的焰羽。这里直接复用背鬃的锥形火舌几何，
   * 在尾尖周围按扇形角度排 13 片，各自长度/倾角/相位不同。
   */
  const tailTip = curve.getPointAt(Math.min(0.02, 40 / length));
  const tailTangent = curve.getTangentAt(0);
  {
    // 焰羽以屏幕上方（模型 +Y）为主轴展开成一把羽扇，左右微张。
    // 上一版把扇心写成 (-0.42,-1,0)（即朝屏幕**下方**），整把焰羽倒插
    // 进身体里、只在尾端露出一撮，读成一个尖角。
    const fanCenter = new THREE.Vector3(-0.3, 1, 0).normalize();
    // 张角 ~150°：顶端向两侧张开但不往下甩。
    const spread = Math.PI * 0.84;
    const plumeCount = 13;
    const tongues: [number, number, number][] = [
      [0, 0, 0], [-0.6, 5, 0.3], [-1.8, 10.5, 0.6], [-3.8, 16, 0.45], [-6.2, 20.5, -0.15],
    ];
    const plumeGeo = taperedTube(tongues, 2.8, 14, 8);
    // 焰羽顶点色：根深朱 → 中赤橙 → 梢亮金，与背鬃同一套梯度
    {
      const colors: number[] = [];
      const seg = 14, sides = 8;
      const root = new THREE.Color(palette.crest);
      const mid = new THREE.Color(palette.crestLight);
      const tip = new THREE.Color(palette.crestTip);
      for (let r = 0; r <= seg; r++) {
        const t = r / seg;
        const c = root.clone()
          .lerp(mid, THREE.MathUtils.smoothstep(t, 0.1, 0.6))
          .lerp(tip, THREE.MathUtils.smoothstep(t, 0.8, 1) * 0.9);
        for (let j = 0; j <= sides; j++) {
          const a = j / sides * Math.PI * 2;
          const shade = 1.02 + 0.12 * Math.sin(a);
          colors.push(c.r * shade, c.g * shade, c.b * shade);
        }
      }
      plumeGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    }
    const plumeMaterial = new THREE.MeshStandardMaterial({
      color: '#ffffff', vertexColors: true, roughness: 0.58, metalness: 0.1, envMapIntensity: 0.6,
    });
    const plumes = new THREE.InstancedMesh(plumeGeo, plumeMaterial, plumeCount);
    plumes.name = 'caudal-flame-plumes';
    const dummy = new THREE.Object3D();
    const yAxis = new THREE.Vector3(), xAxis = new THREE.Vector3(), zAxis = new THREE.Vector3();
    const zUp = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < plumeCount; i++) {
      const u = i / (plumeCount - 1);
      // 焰羽沿尾柄**错落生根**（而不是全挤在尾尖同一点）：根部在尾梢
      // 前 0~40px 内前后分层，后排先散开、前排再压上来，读成一把羽刷；
      // 全部根在同一处时，画面就是一撮蒲公英小球。
      const rootT = Math.min(0.055, (i % 4) * 0.014 + 0.004);
      const rootPoint = curve.getPointAt(rootT);
      // 长的一半向下垂（dy<0），但扇形顶端必须收在尾梢附近：
      // 上一版 spread 170° + 8px 反向 jitter，最下一根焰羽几乎朝下甩，
      // 尾端读成一个乱蓬蓬的蒲公英球。现在张角收到 ~165°、根部按
      // fanCenter 偏上，上下两端都保留"向上散开"的整体走势。
      const angle = (u - 0.5) * spread + 0.1 * Math.sin(i * 2.7);
      const dir = fanCenter.clone()
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(new THREE.Vector3(fanCenter.y, -fanCenter.x, 0).normalize(), Math.sin(angle))
        .normalize();
      // 长短参差：中间最长、两侧略短，再叠一层逐根抖动
      const midBoost = 1 - Math.pow((u - 0.5) * 2, 2) * 0.45;
      const jitter = 0.78 + 0.26 * Math.sin(i * 9.13 + 1.7);
      const len = (46 + 18 * Math.sin(i * 2.3)) * midBoost * jitter;
      // 根部沿身体法线方向错开一点，正反两层焰羽不会完全重叠
      rootPoint.z += (i % 2 ? 0.4 : -0.4);
      dummy.position.copy(rootPoint).addScaledVector(dir, 4);
      // 生长轴 = 扇形方向，再向下压一点让焰羽略向后（朝尾侧）垂
      yAxis.copy(dir).addScaledVector(tailTangent, 0.32).normalize();
      xAxis.crossVectors(zUp, yAxis).normalize();
      if (xAxis.lengthSq() < 1e-4) xAxis.set(1, 0, 0);
      zAxis.crossVectors(xAxis, yAxis).normalize();
      dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
      dummy.scale.set(2.6 + 0.3 * Math.sin(i * 3.1), len / 20.5, 0.9);
      dummy.updateMatrix();
      plumes.setMatrixAt(i, dummy.matrix);
      const tint = 0.93 + 0.09 * Math.sin(i * 5.7);
      plumes.setColorAt(i, new THREE.Color(1, 1, 1).multiplyScalar(tint));
    }
    plumes.instanceMatrix.needsUpdate = true;
    plumes.frustumCulled = false;
    root.add(plumes);
    // 尾柄：把焰羽与尾身连起来，不留下悬空的尾梢
    const stemLen = 16;
    const stemGeo = new THREE.CylinderGeometry(5.2, 2.4, stemLen, 12, 1, true);
    const stem = new THREE.Mesh(stemGeo, finMat);
    stem.name = 'caudal-stem';
    stem.position.set(tailTip.x, tailTip.y - stemLen * 0.35, 0);
    stem.rotation.z = Math.atan2(tailTangent.y, tailTangent.x) + Math.PI / 2;
    root.add(stem);
  }

  // 四条腿：两对，每对左右各一，左右腿共享同一截面点。
  //
  // 旧实现的方向是错的：肢体局部 +X 是手臂方向，但代码只给 rotation.z 一个
  // ±0.28 的微调，于是左右两侧爪子都朝世界 +X 伸，再靠 scale.x = -1 镜像；
  // 镜像把另一侧翻成"手背朝下、爪尖朝上"。位置也错：同一对腿给了
  // t=0.28 与 0.33（整条曲线 0.05 ≈ 300px），左右腿跑到不同高度。
  //
  // 现行做法：对每对腿取一个身体截面点 p 和该处的侧向法线 side，
  // 1) 肩点沿 side 外移到体表外侧（±r*1.5），保证肢体在轮廓外；
  // 2) 局部 +X 对齐"侧向 + 向下 + 朝观众"的 outward 方向；
  // 3) 局部 +Z 固定为世界 +Z（掌面朝观众），四条腿的手型一致，不用镜像。
  const legs: THREE.Group[] = [];
  const nodePositions = layout.paths.map(d => {
    const p = samplePathPoints(d, 12)[0];
    return new THREE.Vector3(p.x, -p.y, 0);
  });
  const DOWN = new THREE.Vector3(0, -1, 0);     // 屏幕下方（模型 -y）
  const UP = new THREE.Vector3(0, 1, 0);        // 屏幕上方
  const TOWARD = new THREE.Vector3(0, 0, 1);    // 朝观众
  for (let i = 0; i < 4; i++) {
    const pairT = i < 2 ? 0.30 : 0.72;           // 前对 / 后对
    const sign = i % 2 ? -1 : 1;                 // 左 / 右
    const foreHind = i < 2 ? 1 : -1;             // 前肢略朝头，后肢略朝尾
    let t = pairT;
    // 避让节点：按"对"整体平移，两腿始终共享同一截面。
    for (let attempt = 0; attempt < 24; attempt++) {
      const candidate = curve.getPointAt(t);
      if (nodePositions.every(node => candidate.distanceTo(node) > 100)) break;
      t += 0.003;
    }
    const p = curve.getPointAt(t);
    // 切线**越往下越要取长**（蛇尾向下走的路径上，切线方向是"向下"的），
    // 这里统一取"朝屏幕上方"的切向，side / outward 的符号才不会在
    // 上升段与下降段之间翻转。
    const rawTangent = curve.getTangentAt(t);
    const tangent = rawTangent.clone().multiplyScalar(rawTangent.y > 0 ? -1 : 1);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const r = radiusAt(t);
    const leg = createDragonLimb(completed);
    // 手臂伸展方向：**向外偏下**撑开（外 0.62 : 下 0.8），再略带一点朝后。
    // 关键是外向分量由 sign 决定：左右两条腿分别朝身体两侧伸出去，
    // 而不是都垂到身体正下方（都朝下时两条腿在屏幕上会重叠成一只）。
    // 爪从**腹侧**（朝屏幕下方的那一侧）伸出来，向侧下方张开。
    // 这条 2D 路径上的龙是"侧游"的：腿若挂在身体左右两侧的正中，
    // 屏幕上就是四只手平举在腰边；挂在腹缘才读成"爪"。
    // 每条腿朝"自己那一侧的侧下方"张开（左右对称的人字形），
    // 而不是两条腿都垂在腹中线——都朝下时两腿在屏幕上会叠成一只爪。
    const outward = side.clone().multiplyScalar(sign * 1.05)
      .addScaledVector(DOWN, 0.62)
      .addScaledVector(tangent, -foreHind * 0.28)
      .addScaledVector(TOWARD, 0.16)
      .normalize();
    // 肩点：落在腹缘偏自己那一侧（DOWN 为主、side 0.62），左右各分开一段，
    // 两腿因此各有清晰的轮廓。
    const shoulderAnchor = side.clone().multiplyScalar(sign * 0.62).addScaledVector(DOWN, -0.78).normalize();
    leg.position.copy(p).addScaledVector(shoulderAnchor, r * 0.98).addScaledVector(outward, -3);
    // 肢体整体压到身体**正面**（+Z，朝向观众那一侧）：
    // 截面半径 r 在 13~20 之间，若把腿放在 z≈1，整条腿会被身体正面遮住，
    // 屏幕上只剩爪尖从轮廓边缘探出来。
    leg.position.z += r * 0.55;
    // 基向量约束：局部 -Y 是**手指方向**（爪尖朝屏幕下），局部 +Y 取屏幕上方；
    // 局部 +X 是手臂方向；+Z 是掌面法线。用 x×y 补 Z 轴：
    //   右手（sign=+1）算出的 +Z 朝观众，直接用；
    //   左手（sign=-1）算出的 +Z 朝背面，于是给 scale.z = -1 镜像——
    //   左手本来就是右手的镜像，这样两只手的爪尖都朝下、掌面都朝观众。
    let yAxis = UP.clone().addScaledVector(outward, -UP.dot(outward));
    if (yAxis.lengthSq() < 0.05) yAxis.set(0, 0, 1);
    yAxis.normalize();
    const xAxis = outward.clone();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
    leg.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    const scale = layout.width < 560 ? 0.82 : 1.12;
    if (sign < 0) leg.scale.set(scale, scale, -scale);   // 左手 = 右手镜像
    else leg.scale.setScalar(scale);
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
