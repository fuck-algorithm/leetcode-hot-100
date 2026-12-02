import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createAscendingDragon } from './ascendingDragonModel';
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
  /** 跃龙门后新形态从门上落回原位 */
  intro?: boolean;
  /** 审查用特写：grasp | hind | head | gate */
  focus?: string | null;
}

export interface PickResult { slot: number; x: number; y: number }

/** 拾取到龙门匾额（飞升目标）时的槽位 */
export const PLAQUE_SLOT = -2;

/** 匾额上的飞升目标：图片地址（SVG data URL 或上传图）或文字标识 */
export interface GoalPlaque { name: string; imageSrc?: string | null; text?: string }

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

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
  const stage = Math.min(5, Math.max(1, opts.stage));
  const form = FORMS[stage - 1];
  const slots: Partial<Record<PartId, number>> = {};
  opts.paths.forEach((p, i) => { const s = PATH_PARTS[p.id]; if (s) slots[s.part] = i; });
  const dragon = createAscendingDragon(slots, { claws: form.claws, headBoost: form.headBoost, girth: form.girth });
  scene.add(dragon.root);
  const tail = dragon.pointAt(0);
  const restPos = tail.clone().multiplyScalar(1 - form.scale);
  dragon.root.scale.setScalar(form.scale);
  dragon.root.position.copy(restPos);
  dragon.root.updateMatrixWorld();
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
  const applyVisibility = () => {
    (Object.keys(dragon.parts) as PartId[]).forEach(part => {
      const v = partVisible(part, stage, paths);
      dragon.parts[part].forEach(o => { o.visible = v; });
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
  const applyFills = (fills: number[]) => {
    shownFills = fills;
    const view = paths.map((p, i) => ({ ...p, completed: fills[i] * p.total }));
    dragon.setProgress(fills, levelsPassed(view) >= 1);
    dragon.setCurrent(nextPathIndex(view));
    gate.setPlaqueGlow(fills.length > 0 && fills.every(f => f >= 1));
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
    camera.position.set(focusPoint.x, focusPoint.y, focusPoint.z + dist * 0.32 * form.scale);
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
  const run = (dur: number, step: (k: number) => void) => new Promise<void>(resolve => {
    if (motion.matches) { step(1); resolve(); return; }
    anims.push({ start: clock, dur, step, done: resolve });
  });
  let flash = 0;
  const gemBase = gate.gems.map(g => g.scale.clone());
  if (opts.intro && !motion.matches) {
    dragon.root.position.copy(restPos).add(new THREE.Vector3(0, 380, 260));
    run(1.1, k => { dragon.root.position.copy(restPos).add(new THREE.Vector3(0, 380 * (1 - ease(k)), 260 * (1 - ease(k)))); });
  }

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
      const k = Math.min(1, (clock - a.start) / a.dur);
      a.step(k);
      if (k >= 1) { anims.splice(i, 1); a.done(); }
    }
    flash = Math.max(0, flash - dt * 0.7);
    dragon.uniforms.uFlash.value = flash;
    dragon.uniforms.uSwim.value = motion.matches ? 0 : 1;
    dragon.update(motion.matches ? 0 : clock, lookTarget(), motion.matches ? 0 : dt);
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
    /** 跃龙门：沉海蓄力 → 一跃穿门冲向观者。返回的 Promise 在冲到门前（该换形态、起闪光）时完成 */
    playLeap: () => run(1.7, k => {
      const dip = k < 0.35 ? Math.sin(k / 0.35 * Math.PI / 2) : 1 - ease((k - 0.35) / 0.65);
      const rise = k < 0.35 ? 0 : ease((k - 0.35) / 0.65);
      dragon.root.position.copy(restPos).add(new THREE.Vector3(0, -160 * dip + 1300 * rise, 1700 * rise));
      dragon.root.scale.setScalar(form.scale * (1 + 0.5 * rise));
    }),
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
