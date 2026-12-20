import * as THREE from 'three';
import { dragonPalette } from './dragonPalette';

/**
 * 龙身下方的 3D 地形层：一条沿路径展开的暖色荒原石道，两侧散布低模岩块与芦苇。
 *
 * 为什么先做"地形"而不是"把节点也做成 3D 模型"：
 *   - 节点必须保留 DOM：`role="button"`、aria-label、hover/focus 详情、点击路由、
 *     键盘可达性，全部依赖真实 DOM 元素；换成 3D 就得重做整套无障碍与交互；
 *   - 3D 平台会**遮挡龙身**（见 artifacts/dragon-head/scene-3d-probe.png：
 *     实心圆盘正好压在脊线上），而成语"一条龙"的观感正是靠身体连续可见；
 *   - 场景里真正缺少的"世界感"是背景与地面，而不是可点的节点。
 *
 * 所以地形只做**装饰层**：不接收指针事件、不参与命中测试、不影响节点布局，
 * 3D 失败时整体随 canvas 一起降级到 SVG 兜底。
 *
 * 坐标约定与整条龙一致：世界 x = 页面 x，世界 y = -页面 y，+z 朝向观众。
 * 地形放在身体后方（z ≈ -r），于是它从龙身两侧露出来，读成"龙悬在一条石道上"。
 */
export interface TerrainOptions {
  /** 路径宽度（页面像素），与整龙模型一致。 */
  width: number;
  /** 已完成态：配色转青绿。 */
  completed?: boolean;
}

/** 沿曲线的地形带与散落物；调用方负责把它挂到龙根节点上。 */
export function createDragonTerrain(
  curve: THREE.CatmullRomCurve3,
  radiusAt: (t: number) => number,
  radiusLength: number,
  options: TerrainOptions,
) {
  const palette = dragonPalette(!!options.completed);
  const group = new THREE.Group();
  group.name = 'dragon-terrain';
  group.userData.noMotion = true;

  // ---- 1) 贴地暗影带：5 点截面 × N 段 ----
  // 尺度必须**克制**：带宽只比身体略宽（r + 22），颜色压暗降饱和。
  // 第一版做成 26 + 2.6r 的浅沙色土路，在页面上是一条比龙还宽的棕色
  // 带子，把整条龙吞掉了——它不是主角，只是一块让龙"落地"的舞台底面。
  const length = Math.max(1, radiusLength);
  const rows = Math.max(2, Math.ceil(length / 9));
  const cross = [-1, -0.55, 0, 0.55, 1];
  // 断面：外沿略抬、中间微凹，读成被踩实的土面而不是一张纸片。
  const lift = [2.6, 0.5, -2.0, 0.5, 2.6];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  // 颜色整体压暗降饱和：这条带子是**接地影**，不能和龙抢明度。
  const sand = new THREE.Color(palette.skinDeep).lerp(new THREE.Color(palette.flank), 0.3).multiplyScalar(0.62);
  const sandDeep = new THREE.Color(palette.dark).lerp(new THREE.Color(palette.skinDeep), 0.3).multiplyScalar(0.7);
  const sandEdge = new THREE.Color(palette.dark).multiplyScalar(0.85);
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const r = radiusAt(t);
    const halfWidth = r * 1.05 + 10;
    const depth = -r * 0.95;
    for (let j = 0; j < cross.length; j++) {
      const f = cross[j];
      const px = p.x + side.x * halfWidth * f;
      const py = p.y + side.y * halfWidth * f + lift[j];
      positions.push(px, py, depth);
      // 中线最暗（身体正下方是投影），外沿再深一档，整条带读成一个接地影。
      const edge = Math.abs(f);
      const c = sand.clone()
        .lerp(sandDeep, Math.pow(edge, 1.4) * 0.75)
        .lerp(sandEdge, Math.pow(edge, 2.6) * 0.35);
      const grain = 0.93 + 0.07 * Math.sin(px * 0.7 + py * 0.9);
      colors.push(c.r * grain, c.g * grain, c.b * grain);
    }
  }
  for (let i = 0; i < rows; i++) {
    const a = i * cross.length, b = (i + 1) * cross.length;
    for (let j = 0; j < cross.length - 1; j++) {
      indices.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
    }
  }
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  roadGeometry.setIndex(indices);
  roadGeometry.computeVertexNormals();
  const roadMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.94, metalness: 0.02,
    side: THREE.DoubleSide, envMapIntensity: 0.16,
  });
  const road = new THREE.Mesh(roadGeometry, roadMaterial);
  road.name = 'terrain-road';
  road.userData.noMotion = true;
  road.receiveShadow = true;
  group.add(road);

  // ---- 2) 岩块：低模十二面体，只沿路沿散落 ----
  const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
  const rockMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.86, metalness: 0.04, envMapIntensity: 0.2,
  });
  const rockCount = Math.min(80, Math.max(8, Math.floor(length / 44)));
  const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, rockCount * 2);
  rocks.name = 'terrain-rocks';
  rocks.userData.noMotion = true;
  rocks.castShadow = false;
  rocks.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const rockLight = new THREE.Color(palette.flankLight).lerp(new THREE.Color(palette.bellyLight), 0.2);
  const rockDark = new THREE.Color(palette.flank).lerp(new THREE.Color(palette.dark), 0.35);
  let placed = 0;
  for (let i = 0; i < rockCount; i++) {
    const t = 0.06 + (i / rockCount) * 0.88;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const r = radiusAt(t);
    const halfWidth = r * 1.05 + 10;
    for (const sgn of [-1, 1]) {
      const size = 2.6 + Math.abs(Math.sin(i * 7.31 + sgn * 2.1)) * 4.4;
      dummy.position.set(
        p.x + side.x * halfWidth * 1.06 * sgn + Math.sin(i * 3.7) * 3,
        p.y + side.y * halfWidth * 1.06 * sgn + 0.6 + Math.cos(i * 5.1) * 1.4,
        -r * 0.95 - size * 0.35,
      );
      dummy.rotation.set(Math.sin(i * 1.7) * 0.7, Math.cos(i * 2.3) * 1.2, Math.sin(i * 0.9) * 0.5);
      dummy.scale.set(size, size * 0.72, size * 0.9);
      dummy.updateMatrix();
      rocks.setMatrixAt(placed, dummy.matrix);
      rocks.setColorAt(placed, rockDark.clone().lerp(rockLight, 0.25 + 0.5 * Math.abs(Math.sin(i * 2.9))));
      placed++;
    }
  }
  rocks.count = placed;
  group.add(rocks);

  // ---- 3) 芦苇/草丛：极细的锥管，玉青偏橄榄，给暖色地形一点冷色锚点 ----
  const reedGeometry = new THREE.CylinderGeometry(0.55, 0.05, 1, 5, 1, true);
  reedGeometry.translate(0, 0.5, 0);
  const reedMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide, envMapIntensity: 0.18,
  });
  const reedClusters = Math.min(44, Math.max(6, Math.floor(length / 70)));
  const reeds = new THREE.InstancedMesh(reedGeometry, reedMaterial, reedClusters * 4);
  reeds.name = 'terrain-reeds';
  reeds.userData.noMotion = true;
  const reedRoot = new THREE.Color(palette.jade);
  const reedTip = new THREE.Color(palette.jadeLight);
  let reedIndex = 0;
  for (let i = 0; i < reedClusters; i++) {
    const t = 0.08 + (i / reedClusters) * 0.84;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
    const r = radiusAt(t);
    const halfWidth = r * 1.05 + 10;
    for (let k = 0; k < 4; k++) {
      const sgn = k % 2 ? 1 : -1;
      const height = 6 + Math.abs(Math.sin(i * 4.1 + k)) * 7;
      dummy.position.set(
        p.x + side.x * halfWidth * (1.01 + k * 0.02) * sgn,
        p.y + side.y * halfWidth * (1.01 + k * 0.02) * sgn + 1.6,
        -r * 0.95,
      );
      dummy.rotation.set(Math.sin(i * 2.1 + k) * 0.22, 0, sgn * (0.14 + 0.1 * Math.sin(i * 1.3 + k)));
      dummy.scale.set(1.4, height, 1.4);
      dummy.updateMatrix();
      reeds.setMatrixAt(reedIndex, dummy.matrix);
      reeds.setColorAt(reedIndex, reedRoot.clone().lerp(reedTip, 0.35 + 0.4 * Math.abs(Math.sin(i * 1.9 + k))));
      reedIndex++;
    }
  }
  reeds.count = reedIndex;
  group.add(reeds);

  return group;
}
