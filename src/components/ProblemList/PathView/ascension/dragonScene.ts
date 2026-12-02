import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AscendingDragon, createAscendingDragon, spineFrame } from './ascendingDragonModel';
import { buildFlightPath, monotoneTimeline, spineSamples } from './dragonFlight';
import { createDragonGate } from './dragonGate3D';
import { fillOf, FORMS, GrowthPath, levelsPassed, nextPathIndex, PartId, partVisible, PATH_PARTS } from './dragonGrowth';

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
  /** 各路径进度，按学习顺序（下标即着色槽位） */
  paths: GrowthPath[];
  /** 形态 1–5：蛟 → 三爪 → 四爪 → 五爪 → 五爪金龙 */
  stage: number;
  /** 审查用特写：grasp | hind | head | gate */
  focus?: string | null;
}

export interface PickResult { slot: number; x: number; y: number }

/** 拾取到龙门匾额（飞升目标）时的槽位 */
export const PLAQUE_SLOT = -2;

/** 匾额上的飞升目标：图片地址（SVG data URL 或上传图）或文字标识 */
export interface GoalPlaque { name: string; imageSrc?: string | null; text?: string }


/** 龙门光幕：门洞里一片金光，四边羽化，带竖向光纹 */
function curtainTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 320;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 320);
  for (let y = 0; y < 320; y++) for (let x = 0; x < 256; x++) {
    const u = x / 255, v = y / 319;
    const edge = Math.min(u, 1 - u, v, 1 - v);
    const feather = THREE.MathUtils.smoothstep(edge, 0, 0.22);
    const streak = 0.75 + 0.25 * Math.sin(u * 46 + Math.sin(v * 7) * 2) * Math.sin(u * 13.7);
    const core = 0.55 + 0.45 * Math.exp(-((u - 0.5) ** 2 + (v - 0.55) ** 2) / 0.08);
    const a = feather * streak * core;
    const i = (y * 256 + x) * 4;
    img.data[i] = 255; img.data[i + 1] = 222; img.data[i + 2] = 140; img.data[i + 3] = Math.min(255, a * 255);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 飞升光柱：竖直方向上亮下淡、左右羽化的一道光 */
function pillarTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 512);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 128; x++) {
    const dx = Math.abs(x - 64) / 64;
    const across = Math.pow(Math.max(0, 1 - dx * dx), 2.2);
    const along = Math.pow(1 - y / 512, 0.6) * Math.min(1, (512 - y) / 60);
    const a = across * along;
    const i = (y * 128 + x) * 4;
    img.data[i] = 255; img.data[i + 1] = 214 - dx * 50; img.data[i + 2] = 120 - dx * 70; img.data[i + 3] = Math.min(255, a * 330);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 化形时的光团贴图：中心白金、外圈渐隐；ring 为一圈光环 */
function glowTexture(ring: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  if (ring) {
    grad.addColorStop(0.55, 'rgba(255,214,120,0)');
    grad.addColorStop(0.78, 'rgba(255,226,150,0.9)');
    grad.addColorStop(1, 'rgba(255,200,90,0)');
  } else {
    grad.addColorStop(0, 'rgba(255,252,236,1)');
    grad.addColorStop(0.3, 'rgba(255,222,140,0.75)');
    grad.addColorStop(1, 'rgba(255,190,80,0)');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * 「化龙之路」三维场景：金龙 + 龙门 + 云。
 * 只在画布进入视口、标签页可见时以 30fps 渲染；减少动态效果时动画直接跳到结果。
 */
export function createDragonScene(mount: HTMLElement, opts: DragonSceneOptions) {
  const { width, height } = opts;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.setClearColor(0x000000, 0);
  // 化形时新旧两条龙按龙门平面各画一半（门后旧形态、门前新形态）
  renderer.localClippingEnabled = true;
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

  // ---- 龙：按当前形态构建，各部位对应路径槽位 ----
  let stage = Math.min(5, Math.max(1, opts.stage));
  const slots: Partial<Record<PartId, number>> = {};
  opts.paths.forEach((p, i) => { const s = PATH_PARTS[p.id]; if (s) slots[s.part] = i; });
  /** 按形态建一条龙并摆到静止位置（以尾根为锚缩放） */
  const makeDragon = (st: number) => {
    const form = FORMS[st - 1];
    const d = createAscendingDragon(slots, { claws: form.claws, headBoost: form.headBoost, girth: form.girth });
    const tailPt = d.pointAt(0);
    d.root.scale.setScalar(form.scale);
    d.root.position.copy(tailPt).multiplyScalar(1 - form.scale);
    d.root.updateMatrixWorld();
    scene.add(d.root);
    return d;
  };
  let dragon: AscendingDragon = makeDragon(stage);
  const worldAt = (t: number) => dragon.root.localToWorld(dragon.pointAt(t));
  const head = dragon.root.localToWorld(dragon.headPoint());

  // ---- 龙门：按成年龙的位置摆放，不随形态移动；立在龙与观者之间，像一道画框 ----
  const fullHead = dragon.headPoint();
  const GATE_SCALE = 3.5, GATE_FRONT = 700;
  const gate = createDragonGate();
  gate.root.scale.setScalar(GATE_SCALE);
  const gateZ = fullHead.z + GATE_FRONT;
  const visHalf = (camera.position.z - gateZ) * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  gate.root.position.set(20, WORLD_CENTER_Y + visHalf - 40 - 305 * GATE_SCALE, gateZ);
  scene.add(gate.root);

  // ---- 云：柱脚云 + 龙身流云；其中四团是「云岛」（图论），随进度由墨转金 ----
  const cloudTex = cloudTexture();
  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, toneMapped: false });
  const islandMats: THREE.MeshBasicMaterial[] = [];
  const islands: THREE.Mesh[] = [];
  const cloud = (w: number, h: number, x: number, y: number, z: number, island = false) => {
    const mat = island ? new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, toneMapped: false }) : cloudMat;
    const p = new THREE.Mesh(cloudGeo, mat);
    p.scale.set(w, h, 1);
    p.position.set(x, y, z);
    if (island) { islandMats.push(mat); islands.push(p); } else p.raycast = () => {}; // 普通云不参与拾取
    scene.add(p);
  };
  [-178, -86, 86, 178].forEach(cx => cloud(Math.abs(cx) > 120 ? 520 : 380, 230,
    gate.root.position.x + (cx + Math.sign(cx) * 14) * GATE_SCALE, gate.root.position.y + 40, gate.root.position.z + 40));
  // 龙身流云：前后交替，龙在云里穿行；前四团在龙身前方，作云岛
  ([
    [0.2, 40, 140, 700, 200, true], [0.47, 120, 120, 640, 190, true], [0.33, -260, 160, 560, 200, true], [0.73, 240, 150, 520, 180, true],
    [0.06, -120, -260, 820, 260, false], [0.6, -200, -340, 900, 280, false],
  ] as const).forEach(([t, dx, dz, w, h, island]) => {
    const p0 = worldAt(t);
    cloud(w, h, p0.x + dx, p0.y - 30, p0.z + dz, island);
  });
  const graphSlot = slots.clouds ?? -1;

  // ---- 进度状态 ----
  let paths = opts.paths;
  let shownFills = paths.map(fillOf);
  let hoverSlot = -1;
  const INK = new THREE.Color('#e4ddd0'), GOLD = new THREE.Color('#fff0c8'), PLAIN = new THREE.Color('#ffffff');
  const applyVisibility = (d = dragon, st = stage) => {
    (Object.keys(d.parts) as PartId[]).forEach(part => {
      const v = partVisible(part, st, paths);
      d.parts[part].forEach(o => { o.visible = v; });
    });
  };
  const applyClouds = () => {
    const shown = graphSlot >= 0 && partVisible('clouds', stage, paths);
    const f = graphSlot >= 0 ? shownFills[graphSlot] : 0;
    islandMats.forEach((m, j) => {
      const c = !shown ? PLAIN : f >= (j + 1) / 4 - 1e-4 ? GOLD : INK;
      m.color.copy(c);
      if (shown && hoverSlot === graphSlot) m.color.lerp(GOLD, 0.5);
      // 未点亮的云岛只是淡淡一层虚影，点亮后成金云
      m.opacity = shown && c === INK ? 0.55 : 1;
    });
    islands.forEach(p => { p.userData.pickable = shown; });
  };
  const applyFills = (fills: number[], d = dragon) => {
    shownFills = fills;
    const view = paths.map((p, i) => ({ ...p, completed: fills[i] * p.total }));
    d.setProgress(fills, levelsPassed(view) >= 1);
    d.setCurrent(nextPathIndex(view));
    applyClouds();
  };
  const gemCount = (fills: number[]) => fills.filter(f => f >= 1).length;
  applyVisibility();
  applyFills(shownFills);
  gate.setGems(gemCount(shownFills));

  const focusPoint = opts.focus === 'gate'
    ? gate.root.position.clone().add(new THREE.Vector3(0, 200 * GATE_SCALE, 0))
    : opts.focus ? dragon.root.localToWorld(dragon.focus[opts.focus].clone()) : undefined;
  if (focusPoint) {
    camera.position.set(focusPoint.x, focusPoint.y, focusPoint.z + dist * 0.32 * FORMS[stage - 1].scale);
    camera.lookAt(focusPoint);
  }

  const project = (v: THREE.Vector3): ScreenPoint => {
    const p = v.clone().project(camera);
    return { x: (p.x + 1) / 2 * width, y: (1 - p.y) / 2 * height };
  };

  // ---- 指针：龙首转向；拾取部位 ----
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
  const shown = (o: THREE.Object3D | null): boolean => {
    for (let x = o; x; x = x.parent) if (!x.visible) return false;
    return true;
  };

  // ---- 动画：补播描金、嵌珠、跃龙门、新形态落位 ----
  type Anim = { start: number; dur: number; step: (k: number) => void; done: () => void };
  const anims: Anim[] = [];
  let clock = 0;
  let skipping = false;
  const run = (dur: number, step: (k: number) => void) => new Promise<void>(resolve => {
    if (motion.matches || skipping) { step(1); resolve(); return; }
    anims.push({ start: clock, dur, step, done: resolve });
  });
  let flash = 0;
  const gemBase = gate.gems.map(g => g.scale.clone());
  let flying = false;
  // 化形光：一团白金光 + 一圈外扩光环（叠加混合，不挡龙）
  const glowTex = glowTexture(false), ringTex = glowTexture(true);
  const burst = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0 }));
  const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0 }));
  burst.renderOrder = ring.renderOrder = 10;
  scene.add(burst, ring);
  // 化形金星：从龙身迸出、缓缓飘落
  const SPARKS = 140;
  const sparkPos = new Float32Array(SPARKS * 3), sparkVel = new Float32Array(SPARKS * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({ map: glowTex, size: 34, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, color: '#ffd88a' });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 11;
  scene.add(sparks);
  // 飞升光柱：从门洞直冲天顶
  const pillarTex = pillarTexture();
  const pillarMat = new THREE.MeshBasicMaterial({ map: pillarTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const pillar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), pillarMat);
  pillar.renderOrder = 8;
  pillar.raycast = () => {};
  {
    const gTop = WORLD_CENTER_Y + WORLD_HEIGHT;
    const base = gate.root.position.y + 20;
    pillar.scale.set(460, gTop - base, 1);
    pillar.position.set(gate.root.position.x, (gTop + base) / 2, gate.root.position.z - 60);
  }
  scene.add(pillar);
  // 龙门光幕：挂在明间门洞里，化形时亮起；龙从光里穿过即化为新形态
  const curtainTex = curtainTexture();
  const curtainMat = new THREE.MeshBasicMaterial({ map: curtainTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), curtainMat);
  curtain.renderOrder = 9;
  curtain.raycast = () => {};
  curtain.scale.set(2 * (86 - 9) * GATE_SCALE, 186 * GATE_SCALE, 1);
  curtain.position.set(gate.root.position.x, gate.root.position.y + 93 * GATE_SCALE, gate.root.position.z);
  scene.add(curtain);


  // 只在可见时渲染
  let visible = true;
  const io = new IntersectionObserver(entries => { visible = entries.some(e => e.isIntersecting); }, { rootMargin: '120px' });
  io.observe(mount);

  let frame = 0, last = 0;
  const render = () => renderer.render(scene, camera);
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (document.hidden || !visible) { last = 0; return; }
    if (now - last < 1000 / 30) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    clock += dt;
    last = now;
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i];
      const k = skipping ? 1 : Math.min(1, (clock - a.start) / a.dur);
      a.step(k);
      if (k >= 1) { anims.splice(i, 1); a.done(); }
    }
    flash = Math.max(0, flash - dt * 0.7);
    dragon.uniforms.uFlash.value = flash;
    dragon.uniforms.uSwim.value = motion.matches ? 0 : 1;
    dragon.syncMatrices(camera);
    dragon.update(motion.matches ? 0 : clock, flying ? null : lookTarget(), motion.matches ? 0 : dt);
    mount.dataset.headQuat = dragon.head.root.quaternion.toArray().map(v => v.toFixed(3)).join(',');
    render();
  };
  dragon.update(0);
  render();
  frame = requestAnimationFrame(tick);

  return {
    dragon,
    anchors: { head: project(head) },
    /** 进度变了（无动画）：显隐、点亮、云岛、宝珠一次到位 */
    setProgress: (next: GrowthPath[]) => {
      paths = next;
      applyVisibility();
      applyFills(next.map(fillOf));
      gate.setGems(gemCount(shownFills));
    },
    /** 补播描金：from → 当前进度，新点亮的件逐个亮起并闪一下 */
    playStroke: (from: number[]) => {
      const to = paths.map(fillOf);
      dragon.uniforms.uFrom.value.set(from.slice(0, 14));
      applyFills(from);
      const steps = Math.max(1, ...to.map((t, i) => Math.round((t - from[i]) * paths[i].total)));
      return run(Math.min(3.2, 0.5 + steps * 0.35), k => {
        applyFills(to.map((t, i) => from[i] + (t - from[i]) * k));
        flash = 1;
      }).then(() => { applyFills(to); });
    },
    /** 嵌珠：第 from+1 … to 颗依次弹入 */
    playGems: (from: number, to: number) => {
      gate.setGems(to);
      const n = to - from;
      return run(0.5 + n * 0.25, k => {
        for (let i = from; i < to; i++) {
          const local = Math.min(1, Math.max(0, (k * (0.5 + n * 0.25) - (i - from) * 0.25) / 0.5));
          const pop = local < 1 ? Math.sin(local * Math.PI) * 0.8 + local : 1;
          gate.gems[i].scale.copy(gemBase[i]).multiplyScalar(pop);
        }
      });
    },
    /** 跳过：正在播的动画直接到终点；之后的动画立即完成。返回动画全部结束 */
    fastForward: () => new Promise<void>(resolve => {
      skipping = true;
      const check = () => (anims.length ? requestAnimationFrame(check) : setTimeout(() => { skipping = false; resolve(); }, 0));
      check();
    }),
    /** 当前形态 */
    stage: () => stage,
    /** 直接换成某形态（无动画：取消勾选退回、跳过动画） */
    setForm: (next: number) => {
      if (next === stage) return;
      const d = makeDragon(next);
      scene.remove(dragon.root);
      dragon.dispose();
      dragon = d;
      stage = next;
      applyVisibility();
      applyFills(shownFills);
      dragon.setHover(hoverSlot);
    },
    /**
     * 跃龙门化形（飞升）：昂首起势 → 从门洞的金色光幕中穿过——穿过去的部分即化为新形态（门后旧、门前新，
     * 以龙门平面为界逐段化形）→ 门前盘旋 → 冲出画面上方 → 新形态从天而降，顺着自己的身形游回原位。
     * onEvolve 在龙首穿过光幕那一刻调用。
     */
    playEvolve: async (next: number, onEvolve?: () => void) => {
      const old = dragon;
      // 新形态先建好，与旧龙走同一条路；按龙门平面裁切：门后画旧形态、门前画新形态
      const fresh = makeDragon(next);
      applyVisibility(fresh, next);
      applyFills(shownFills, fresh);
      if (motion.matches || skipping) {
        scene.remove(old.root); old.dispose();
        dragon = fresh; stage = next;
        onEvolve?.();
        return;
      }
      const gz = gate.root.position.z, gx = gate.root.position.x;
      old.setClip('behind', gz);
      fresh.setClip('front', gz);
      const toWorldOf = (d: AscendingDragon) => (p: THREE.Vector3) => d.root.localToWorld(p);
      const from = spineSamples(t => spineFrame(old.curve, t), toWorldOf(old));
      const head = from[from.length - 1].p;
      // —— 第一段：昂首起势 → 从门洞的金色光幕中穿过（穿过去的部分即化为新形态）→ 门前盘旋 → 冲出画面上方 ——
      const ascend = [
        head.clone().add(new THREE.Vector3(60, 200, 60)),     // 昂首起势：顺着颈部向上探，不折回身上
        new THREE.Vector3(gx - 20, 380, gz - 260),            // 沉到门后、对准门洞
        new THREE.Vector3(gx + 10, 760, gz + 160),            // 向上穿过门洞的光幕：身体自上而下逐段化形
        new THREE.Vector3(gx + 260, 820, gz + 420),           // 门前盘旋：右
        new THREE.Vector3(gx + 250, 520, gz + 520),           //            右下
        new THREE.Vector3(gx + 20, 420, gz + 600),            //            下
        new THREE.Vector3(gx - 230, 560, gz + 560),           //            左
        new THREE.Vector3(gx - 200, 820, gz + 480),           //            左上
        new THREE.Vector3(gx + 40, 1900, gz + 420),           // 冲出画面上方
        new THREE.Vector3(gx + 80, 3800, gz + 300),
      ];
      const up = buildFlightPath(from, ascend);
      const [sLaunch, , , , , , , sRise, sOut] = up.controlS;
      const Lo = old.worldLength(), Ln = fresh.worldLength();
      // 龙首穿过龙门平面处的弧长
      let sCross = up.headS;
      while (sCross < up.length && up.frameAt(sCross).p.z < gz) sCross += 4;
      const crossAt = up.frameAt(sCross).p.clone();
      const keys: [number, number][] = [
        [0, up.headS], [0.8, sLaunch], [1.45, sCross - 80], [1.75, sCross + 60], [3.3, sCross + Ln + 60],
      ];
      const push = (time: number, sv: number) => keys.push([time, Math.max(sv, keys[keys.length - 1][1] + 250)]);
      push(4.4, sRise);
      push(5.1, sOut);
      push(5.5, keys[keys.length - 1][1] + Ln + 150);
      const upTime = monotoneTimeline(keys);
      const tUpEnd = keys[keys.length - 1][0];
      // —— 第二段：新形态从天而降，掠到尾根处，再顺着自己的 S 形身形游回原位（到位时身体恰好躺回静止身形） ——
      const to = spineSamples(t => spineFrame(fresh.curve, t), toWorldOf(fresh));
      const restTail = to[0].p;
      // 左右大幅摆荡着下降（不是直直栽下来）：身体斜着，龙首不必大幅扭转
      const descend = [
        new THREE.Vector3(gx + 380, 2700, 420),
        new THREE.Vector3(gx - 360, 1700, 440),
        new THREE.Vector3(gx + 330, 900, 420),
        new THREE.Vector3(gx - 360, restTail.y + 640, 380),
        new THREE.Vector3(restTail.x - 420, restTail.y + 140, restTail.z + 200),
      ];
      const down = buildFlightPath(null, descend, to);
      // 龙首到达尾根（开始顺着静止身形游上去）时的弧长：身形段约等于新形态身长
      const sTailIn = down.length - Ln;
      const downTime = monotoneTimeline([[0, Ln], [1.2, down.controlS[3]], [2.1, sTailIn + Ln * 0.35], [3.3, down.length]]);
      const toCam = new THREE.Vector3(0, 0, 1);
      const faceAlong = (path: typeof up, s0: number, toward = 0.45) => path.frameAt(s0).T.clone().addScaledVector(toCam, toward);
      flying = true;
      const both = [old, fresh];
      both.forEach(d => d.followPath(up.frameAt, up.headS));
      const tDownStart = tUpEnd + 0.05, T = tDownStart + 3.3;
      let headThrough = false, tHead = 0, tAllThrough = -1, sparkNext = 0;
      const pillarAt = (t: number) => THREE.MathUtils.smoothstep(t, tUpEnd - 0.9, tUpEnd - 0.5) * (1 - THREE.MathUtils.smoothstep(t, tUpEnd + 0.3, tUpEnd + 1.1));
      const emit = (n: number) => {
        for (let k = 0; k < n; k++) {
          const i = sparkNext++ % SPARKS;
          const a = Math.random() * Math.PI * 2, r = Math.random() * 120;
          sparkPos.set([crossAt.x + Math.cos(a) * r, crossAt.y + Math.sin(a) * r, gz + 10], i * 3);
          const v = new THREE.Vector3(Math.cos(a) * (60 + Math.random() * 240), Math.sin(a) * (60 + Math.random() * 240) + 80, 120 + Math.random() * 260);
          sparkVel.set([v.x, v.y, v.z], i * 3);
        }
      };
      await run(T, k => {
        const t = k * T;
        const pv = pillarAt(t);
        pillarMat.opacity = pv;
        gate.setGemGlow(pv * (1.2 + 0.8 * Math.sin(t * 14)));
        if (t <= tUpEnd) {
          const s0 = upTime(t);
          // 龙首一进光幕：化为新形态（门前已是新形态，门后仍是旧形态，随身体穿过逐段化形）
          if (!headThrough && s0 >= sCross) {
            headThrough = true; tHead = t;
            dragon = fresh; stage = next;
            onEvolve?.();
            burst.position.copy(crossAt); ring.position.copy(crossAt);
            emit(60);
          }
          // 旧龙整条穿过后退场，新龙不再裁切
          if (tAllThrough < 0 && s0 - Lo > sCross + 20) old.root.visible = false;
          if (tAllThrough < 0 && s0 - Ln > sCross + 20) { tAllThrough = t; fresh.setClip('none'); }
          const opts = { headForward: faceAlong(up, s0, 1.5), headWeight: THREE.MathUtils.smoothstep(t, 0.6, 1.6) };
          both.forEach(d => {
            d.followPath(up.frameAt, s0, opts);
            d.uniforms.uTime.value = clock;
            d.syncMatrices(camera);
          });
          // 光幕：龙临近时渐亮，身体穿行时最亮，尾巴穿过后散去
          const approach = THREE.MathUtils.smoothstep(s0, sCross - 900, sCross - 60);
          const after = tAllThrough < 0 ? 1 : 1 - Math.min(1, (t - tAllThrough) / 0.8);
          const glow = Math.min(approach, after) * (0.9 + 0.1 * Math.sin(t * 20));
          curtainMat.opacity = 0.85 * glow;
          both.forEach(d => d.setGateGlow(gz, glow));
          old.setCharge(THREE.MathUtils.smoothstep(s0, sCross - 700, sCross - 40));
          // 穿过后一道光带从头扫到尾，新形态定型
          fresh.setSweep(tAllThrough >= 0 && t - tAllThrough < 1.1 ? 1.05 - (t - tAllThrough) * 1.0 : -1);
          if (headThrough) {
            const e = Math.min(1, (t - tHead) / 1.1);
            burst.scale.setScalar(260 + 560 * Math.sin(Math.min(1, e * 1.6) * Math.PI / 2));
            (burst.material as THREE.SpriteMaterial).opacity = 0.8 * (e < 0.1 ? e / 0.1 : Math.max(0, 1 - (e - 0.1) / 0.9));
            ring.scale.setScalar(300 + 1400 * e);
            (ring.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - e) * 0.6;
            // 身体穿过光幕期间，穿门处不断迸出金星
            if (tAllThrough < 0) emit(4);
            const dtS = 1 / 30;
            for (let i = 0; i < SPARKS; i++) {
              sparkVel[i * 3 + 1] -= 150 * dtS;
              for (let a = 0; a < 3; a++) { sparkVel[i * 3 + a] *= 0.96; sparkPos[i * 3 + a] += sparkVel[i * 3 + a] * dtS; }
            }
            sparkGeo.attributes.position.needsUpdate = true;
            sparkMat.opacity = tAllThrough < 0 ? Math.min(1, (t - tHead) / 0.1) : Math.max(0, 1 - (t - tAllThrough) / 1.2);
          }
        } else if (t < tDownStart) {
          fresh.followPath(up.frameAt, up.length + Ln);   // 已在画外
        } else {
          // 降落时脸朝观者、龙首领着身体；进入尾根后顺着身形游上去，龙首渐渐回到静止朝向
          const s0 = downTime(t - tDownStart);
          const w = 1 - THREE.MathUtils.smoothstep(s0, sTailIn - 300, sTailIn + 200);
          fresh.followPath(down.frameAt, s0, { headForward: faceAlong(down, s0, 1.1), headWeight: w });
        }
      });
      // 跳过时动画直接到终点，可能还没走到穿门那一刻：在这里补上交接
      if (!headThrough) onEvolve?.();
      fresh.setClip('none'); fresh.setCharge(0); fresh.setSweep(-1); fresh.setGateGlow(gz, 0);
      sparkMat.opacity = 0; pillarMat.opacity = 0; curtainMat.opacity = 0; gate.setGemGlow(0);
      (burst.material as THREE.SpriteMaterial).opacity = 0;
      (ring.material as THREE.SpriteMaterial).opacity = 0;
      fresh.clearPath();
      scene.remove(old.root);
      old.dispose();
      dragon = fresh; stage = next;
      flying = false;
      dragon.setHover(hoverSlot);
    },
    /** 屏幕坐标下指到的部位；没指到返回 null */
    pick: (clientX: number, clientY: number): PickResult | null => {
      raycaster.setFromCamera(toNdc(clientX, clientY), camera);
      const targets: THREE.Object3D[] = [gate.plaqueMesh, dragon.root, ...islands.filter(p => p.userData.pickable)];
      const hits = raycaster.intersectObjects(targets, true).filter(h => shown(h.object));
      for (const h of hits) {
        if (h.object === gate.plaqueMesh) {
          const rect = renderer.domElement.getBoundingClientRect();
          const p = project(gate.root.localToWorld(gate.plaqueCenter.clone().add(new THREE.Vector3(0, -20, 0))));
          return { slot: PLAQUE_SLOT, x: rect.left + p.x, y: rect.top + p.y };
        }
        const slot = islands.includes(h.object as THREE.Mesh) ? graphSlot : dragon.slotOfHit(h);
        if (slot >= 0) {
          const rect = renderer.domElement.getBoundingClientRect();
          const p = project(h.point);
          return { slot, x: rect.left + p.x, y: rect.top + p.y };
        }
      }
      return null;
    },
    setHover: (slot: number) => { hoverSlot = slot; dragon.setHover(slot); applyClouds(); },
    /** 在龙门匾额上写飞升目标 */
    setGoal: (goal: GoalPlaque | null) => {
      if (!goal) { gate.setPlaque(); return; }
      if (!goal.imageSrc) { gate.setPlaque({ name: goal.name, text: goal.text }); return; }
      gate.setPlaque({ name: goal.name, text: goal.text });
      const img = new Image();
      img.onload = () => gate.setPlaque({ name: goal.name, image: img });
      img.src = goal.imageSrc;
    },
    /** 某路径对应部位在视口中的位置（部位不可见时返回 null） */
    slotPoint: (slot: number): ScreenPoint | null => {
      const entry = Object.entries(slots).find(([, v]) => v === slot);
      if (!entry) return null;
      const objs = entry[0] === 'clouds' ? islands : dragon.parts[entry[0] as PartId];
      const box = new THREE.Box3();
      objs.filter(o => shown(o)).forEach(o => box.expandByObject(o));
      if (box.isEmpty()) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      const p = project(box.getCenter(new THREE.Vector3()));
      return { x: rect.left + p.x, y: rect.top + p.y };
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      anims.splice(0).forEach(a => a.done());
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      gate.dispose();
      dragon.dispose();
      glowTex.dispose(); ringTex.dispose(); pillarTex.dispose(); curtainTex.dispose(); curtainMat.dispose(); curtain.geometry.dispose();
      sparkGeo.dispose(); sparkMat.dispose(); pillarMat.dispose(); pillar.geometry.dispose();
      (burst.material as THREE.SpriteMaterial).dispose();
      (ring.material as THREE.SpriteMaterial).dispose();
      cloudTex.dispose(); cloudMat.dispose(); cloudGeo.dispose();
      islandMats.forEach(m => m.dispose());
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

export type DragonScene = ReturnType<typeof createDragonScene>;
