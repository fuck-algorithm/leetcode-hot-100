import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createAscendingDragon } from './ascendingDragonModel';
import { createDragonGate } from './dragonGate3D';

/** 世界坐标里画面需要容纳的高度（尾在海中 → 龙门在顶）。
 *  画面上缘多留给龙门：龙整体落在画面偏下，龙首在门洞中段、不顶到匾额。 */
export const WORLD_HEIGHT = 2650;
const WORLD_CENTER_Y = 430;
const FOV = 26;
/** 画布宽高比（高 = 宽 × ASPECT） */
export const SCENE_ASPECT = 1.9;

export interface ScreenPoint { x: number; y: number }

/** 柔边云团贴图：一组径向渐变团块，四边逐像素羽化到全透明，不露矩形边。 */
function cloudTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 40; i++) {
    const x = 70 + (i * 97) % 372, y = 140 + Math.sin(i * 1.7) * 30, r = 40 + (i * 37) % 46;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(253,249,240,0.75)');
    grad.addColorStop(1, 'rgba(250,244,230,0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const img = g.getImageData(0, 0, 512, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 512; x++) {
    const dx = (x - 256) / 256, dy = (y - 128) / 128;
    const k = Math.max(0, 1 - Math.pow(dx * dx + dy * dy, 1.4));
    img.data[(y * 512 + x) * 4 + 3] *= k;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface DragonSceneOptions {
  width: number;
  height: number;
  edges: number[];
  fills: number[];
  /** 审查用特写：grasp | hind | head | gate */
  focus?: string | null;
}

/**
 * 「点睛化龙」三维场景：一个渲染器、一台透视相机，金龙 + 龙门 + 云。
 * 只在画布进入视口、标签页可见时以 30fps 渲染；减少动态效果时静止。
 * 返回的 API 供页面做拾取（悬停/点击哪一段）、进度更新和投影 2D 层位置。
 */
export function createDragonScene(mount: HTMLElement, opts: DragonSceneOptions) {
  const { width, height } = opts;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.setClearColor(0x000000, 0);
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.environment = envTex;
  scene.add(new THREE.HemisphereLight(0xfff3dc, 0x5a3b26, 0.45));
  const key = new THREE.DirectionalLight(0xffe2ad, 2.6);
  key.position.set(-900, 1300, 1600);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffb45a, 1.6);
  rim.position.set(900, 400, -900);
  scene.add(rim);

  const dist = WORLD_HEIGHT / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const camera = new THREE.PerspectiveCamera(FOV, width / height, 50, dist * 3);
  camera.position.set(0, WORLD_CENTER_Y, dist);
  camera.lookAt(0, WORLD_CENTER_Y, 0);

  const dragon = createAscendingDragon(opts.edges, opts.fills);
  scene.add(dragon.root);
  const head = dragon.headPoint();

  // 龙门：立在龙与观者之间、离镜头更近的巨大牌坊，像一道画框。
  // 龙正从明间门洞里穿出、迎面飞向观者；屋脊落在画面顶部之内。
  const GATE_SCALE = 3.5, GATE_FRONT = 700;
  const gate = createDragonGate();
  gate.root.scale.setScalar(GATE_SCALE);
  const gateZ = head.z + GATE_FRONT;
  const visHalf = (camera.position.z - gateZ) * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  gate.root.position.set(20, WORLD_CENTER_Y + visHalf - 40 - 305 * GATE_SCALE, gateZ);
  scene.add(gate.root);

  const cloudTex = cloudTexture();
  const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, toneMapped: false });
  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  const cloud = (w: number, h: number, x: number, y: number, z: number) => {
    const p = new THREE.Mesh(cloudGeo, cloudMat);
    p.scale.set(w, h, 1);
    p.position.set(x, y, z);
    p.raycast = () => {}; // 云不参与拾取
    scene.add(p);
  };
  // 每根柱脚一团云，中间门洞留空
  [-178, -86, 86, 178].forEach(cx => cloud(Math.abs(cx) > 120 ? 520 : 380, 230,
    gate.root.position.x + (cx + Math.sign(cx) * 14) * GATE_SCALE, gate.root.position.y + 40, gate.root.position.z + 40));
  // 龙身流云：前后交替，龙在云里穿行；避开龙首、四爪与龙珠
  ([
    [0.06, -120, -260, 820, 260], [0.2, 40, 140, 700, 200], [0.33, -260, -300, 760, 240],
    [0.47, 120, 120, 640, 190], [0.6, -200, -340, 900, 280], [0.73, 260, -220, 700, 220],
  ] as const).forEach(([t, dx, dz, w, h]) => {
    const p0 = dragon.pointAt(t);
    cloud(w, h, p0.x + dx, p0.y - 30, p0.z + dz);
  });

  const focusPoint = opts.focus === 'gate'
    ? gate.root.position.clone().add(new THREE.Vector3(0, 200 * GATE_SCALE, 0))
    : opts.focus ? dragon.focus[opts.focus] : undefined;
  if (focusPoint) {
    camera.position.set(focusPoint.x, focusPoint.y, focusPoint.z + dist * 0.32);
    camera.lookAt(focusPoint);
  }

  const project = (v: THREE.Vector3): ScreenPoint => {
    const p = v.clone().project(camera);
    return { x: (p.x + 1) / 2 * width, y: (1 - p.y) / 2 * height };
  };

  // 指针 → 龙首前方平面上的世界坐标；龙首转向它
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const raycaster = new THREE.Raycaster();
  const lookPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(head.z + 420));
  const look = new THREE.Vector3();
  let pointer: { x: number; y: number } | null = null;
  const toNdc = (clientX: number, clientY: number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  };
  const lookTarget = () => {
    if (!pointer || motion.matches) return null;
    raycaster.setFromCamera(toNdc(pointer.x, pointer.y), camera);
    return raycaster.ray.intersectPlane(lookPlane, look);
  };
  const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY }; };
  const onLeave = () => { pointer = null; };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('blur', onLeave);

  // 只在可见时渲染
  let visible = true;
  const io = new IntersectionObserver(entries => { visible = entries.some(e => e.isIntersecting); }, { rootMargin: '120px' });
  io.observe(mount);

  let frame = 0, last = 0, elapsed = 0;
  const render = () => renderer.render(scene, camera);
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (document.hidden || !visible) { last = 0; return; }
    if (now - last < 1000 / 30) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    elapsed += dt;
    last = now;
    dragon.uniforms.uSwim.value = motion.matches ? 0 : 1;
    dragon.update(motion.matches ? 0 : elapsed, lookTarget(), motion.matches ? 0 : dt);
    mount.dataset.headQuat = dragon.head.root.quaternion.toArray().map(v => v.toFixed(3)).join(',');
    render();
  };
  dragon.update(0);
  render();
  frame = requestAnimationFrame(tick);

  return {
    dragon,
    anchors: {
      head: project(head),
      gate: project(gate.root.position.clone().add(new THREE.Vector3(0, 120 * GATE_SCALE, 0))),
    },
    /** 屏幕坐标下指到龙身哪一段；没指到返回 -1 */
    pickSegment: (clientX: number, clientY: number) => {
      raycaster.setFromCamera(toNdc(clientX, clientY), camera);
      const hit = raycaster.intersectObject(dragon.pickMesh, false)[0];
      if (!hit || !hit.face) return -1;
      const t = (dragon.pickMesh.geometry.getAttribute('aSpineT') as THREE.BufferAttribute).getX(hit.face.a);
      return dragon.segmentAt(t);
    },
    /** 某段中点在画布上的位置，用于放卷轴、键盘焦点提示 */
    segmentScreenPoint: (seg: number) => {
      const t = (dragon.edges[seg] + dragon.edges[seg + 1]) / 2;
      return project(dragon.pointAt(t));
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      gate.dispose();
      dragon.dispose();
      cloudTex.dispose(); cloudMat.dispose(); cloudGeo.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

export type DragonScene = ReturnType<typeof createDragonScene>;
