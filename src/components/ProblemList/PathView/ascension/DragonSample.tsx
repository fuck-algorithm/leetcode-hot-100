import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createAscendingDragon, AscendingDragon } from './ascendingDragonModel';
import { createDragonGate } from './dragonGate3D';
import './DragonSample.css';

/** 世界坐标里画面需要容纳的高度（尾在海中 → 龙门在顶） */
// 画面上缘多留给龙门：龙整体落在画面偏下，龙首在门洞中段、不顶到匾额
const WORLD_HEIGHT = 2650;
const WORLD_CENTER_Y = 430;
const FOV = 26;

interface Projected { x: number; y: number }

/**
 * 「点睛化龙」高保真样张：只验证整龙造型、三种点亮状态与水墨场景，
 * 含龙身游动与龙首追随鼠标，不含关卡交互。路由 /#/dragon-sample。
 */
const DragonSample: React.FC = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const dragonRef = useRef<AscendingDragon | null>(null);
  const [width, setWidth] = useState(0);
  const [front, setFront] = useState(() => {
    const q = new URLSearchParams(window.location.hash.split('?')[1] || '').get('front');
    return q === null ? 0.46 : Math.min(1.02, Math.max(0, Number(q)));
  });
  const [anchors, setAnchors] = useState<Record<string, Projected>>({});
  const height = Math.round(width * 1.9);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(900, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || width < 200) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch { return; }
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

    const dragon = createAscendingDragon(front);
    dragonRef.current = dragon;
    scene.add(dragon.root);
    // 审查特写：?focus=grasp|hind|head
    const focus = new URLSearchParams(window.location.hash.split('?')[1] || '').get('focus');
    if (focus && dragon.focus[focus]) {
      const p = dragon.focus[focus];
      camera.position.set(p.x, p.y, p.z + dist * 0.34);
      camera.lookAt(p);
    }

    const project = (v: THREE.Vector3): Projected => {
      const p = v.clone().project(camera);
      return { x: (p.x + 1) / 2 * width, y: (1 - p.y) / 2 * height };
    };
    const head = dragon.headPoint();
    // 龙门：立在龙与观者之间、离镜头更近的巨大牌坊，像一道画框。
    // 龙正从明间门洞里穿出、迎面飞向观者；外侧两柱伸出画面，额枋与屋顶压在画面顶部，
    // 内侧两柱的间距大于整条龙的左右展幅，不遮挡龙身。
    const GATE_SCALE = 3.5, GATE_FRONT = 700;
    const gate = createDragonGate();
    gate.root.scale.setScalar(GATE_SCALE);
    // 让主楼屋脊落在画面顶部之内：按龙门所在深度的可见高度反推门脚高度
    const gateZ = head.z + GATE_FRONT;
    const visHalf = (camera.position.z - gateZ) * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const gateTop = WORLD_CENTER_Y + visHalf - 40;
    gate.root.position.set(20, gateTop - 305 * GATE_SCALE, gateZ);
    scene.add(gate.root);
    // 柱脚没在两侧云团里（与龙门同一深度，只在两边，中间留空给龙）
    const cloudTex = (() => {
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
      // 四边羽化到全透明（逐像素椭圆衰减），不露矩形边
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
    })();
    const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, toneMapped: false });
    const cloudGeo = new THREE.PlaneGeometry(1, 1);
    const cloudSea = new THREE.Group();
    // 每根柱脚一团，紧贴柱础，不伸进中间门洞
    [-178, -86, 86, 178].forEach(cx => {
      const p = new THREE.Mesh(cloudGeo, cloudMat);
      p.scale.set(Math.abs(cx) > 120 ? 520 : 380, 230, 1);
      p.position.set(gate.root.position.x + (cx + Math.sign(cx) * 14) * GATE_SCALE, gate.root.position.y + 40, gate.root.position.z + 40);
      cloudSea.add(p);
    });
    scene.add(cloudSea);
    // 龙身流云：沿龙身前后交替放置的柔边云团——前面的挡住一段龙身，后面的衬在龙身后，
    // 龙才是「在云里穿行」，而不是贴在一张背景图上。避开龙首、四爪与龙珠。
    const flowClouds = new THREE.Group();
    ([
      [0.06, -120, -260, 820, 260], [0.2, 40, 140, 700, 200], [0.33, -260, -300, 760, 240],
      [0.47, 120, 120, 640, 190], [0.6, -200, -340, 900, 280], [0.73, 260, -220, 700, 220],
    ] as const).forEach(([t, dx, dz, w, h]) => {
      const p0 = dragon.pointAt(t);
      const c = new THREE.Mesh(cloudGeo, cloudMat);
      c.scale.set(w, h, 1);
      c.position.set(p0.x + dx, p0.y - 30, p0.z + dz);
      flowClouds.add(c);
    });
    scene.add(flowClouds);
    if (new URLSearchParams(window.location.hash.split('?')[1] || '').get('focus') === 'gate') {
      const p = gate.root.position.clone().add(new THREE.Vector3(0, 200 * GATE_SCALE, 0));
      camera.position.set(p.x, p.y, p.z + dist * 0.3);
      camera.lookAt(p);
    }
    const gateCenter = gate.root.position.clone().add(new THREE.Vector3(0, 120 * GATE_SCALE, 0));
    setAnchors({
      head: project(head),
      gate: project(gateCenter),
    });

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    // 鼠标 → 龙首前方一个平面上的世界坐标；龙首转向它，点睛后眼珠也跟随
    let pointer: { x: number; y: number } | null = null;
    const raycaster = new THREE.Raycaster();
    const lookPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(dragon.headPoint().z + 420));
    const look = new THREE.Vector3();
    const lookTarget = (): THREE.Vector3 | null => {
      if (!pointer || motion.matches) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2((pointer.x - rect.left) / rect.width * 2 - 1, -((pointer.y - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray.intersectPlane(lookPlane, look);
    };
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY }; };
    const onLeave = () => { pointer = null; };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    let frame = 0, last = 0, elapsed = 0;
    const render = () => renderer.render(scene, camera);
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (document.hidden) return;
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
    mount.dataset.ready = 'true';
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      gate.dispose();
      cloudTex.dispose(); cloudMat.dispose(); cloudGeo.dispose();
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      dragon.dispose();
      dragonRef.current = null;
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      delete mount.dataset.ready;
    };
    // front 由下方 effect 实时写入 uniform，不重建模型
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  useEffect(() => {
    if (dragonRef.current) dragonRef.current.uniforms.uFront.value = front;
  }, [front]);

  const mountains = useMemo(() => buildMountains(width, height), [width, height]);

  return (
    <div className="dragon-sample-page" ref={wrapRef}>
      <div className="dragon-sample-controls">
        <label htmlFor="ds-front">点亮进度</label>
        <input id="ds-front" type="range" min={0} max={1.02} step={0.005} value={front}
          onChange={e => setFront(Number(e.target.value))} />
        <span className="dragon-sample-value">{Math.round(Math.min(1, front) * 100)}%</span>
        <button type="button" onClick={() => setFront(0)}>全未解锁</button>
        <button type="button" onClick={() => setFront(0.46)}>进行中</button>
        <button type="button" onClick={() => setFront(1.02)}>全部完成</button>
      </div>
      {width > 0 && (
        <div className="dragon-sample-stage" style={{ width, height }}>
          <svg className="ds-layer ds-back" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            <defs>
              <linearGradient id="ds-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#f3d79c" />
                <stop offset="0.3" stopColor="#f6e6c4" />
                <stop offset="0.65" stopColor="#efe7d6" />
                <stop offset="1" stopColor="#e2e5dc" />
              </linearGradient>
              <radialGradient id="ds-sun" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#fff6d8" stopOpacity="1" />
                <stop offset="0.35" stopColor="#ffe3a0" stopOpacity="0.55" />
                <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
              </radialGradient>
              {mountains.map((l, i) => (
                <linearGradient key={i} id={`ds-mtn-${i}`} gradientUnits="userSpaceOnUse" x1="0" y1={l.top} x2="0" y2={l.base}>
                  <stop offset="0" stopColor={l.color} stopOpacity={l.alpha} />
                  <stop offset="0.5" stopColor={l.color} stopOpacity={l.alpha * 0.55} />
                  <stop offset="1" stopColor={l.color} stopOpacity="0" />
                </linearGradient>
              ))}
              <linearGradient id="ds-mistband" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#f6efe1" stopOpacity="0" />
                <stop offset="0.5" stopColor="#f7f1e4" stopOpacity="0.92" />
                <stop offset="1" stopColor="#f6efe1" stopOpacity="0" />
              </linearGradient>
              <filter id="ds-ink" x="-10%" y="-10%" width="120%" height="120%">
                <feTurbulence type="fractalNoise" baseFrequency="0.02 0.006" numOctaves="3" seed="4" />
                <feDisplacementMap in="SourceGraphic" scale="10" />
                <feGaussianBlur stdDeviation="0.8" />
              </filter>
            </defs>
            <rect width={width} height={height} fill="url(#ds-sky)" />
            {/* 天光从龙身后透出：龙从光里迎面飞来 */}
            {anchors.head && (
              <circle cx={anchors.head.x} cy={anchors.head.y - width * 0.05} r={width * 0.62} fill="url(#ds-sun)" />
            )}
            {/* 远山四层：由远到近渐深，山脚各自没入一层云海 */}
            {mountains.map((l, i) => (
              <g key={i}>
                <path d={l.d} fill={`url(#ds-mtn-${i})`} filter="url(#ds-ink)" />
                <rect x={-10} y={l.mistY - l.mistH / 2} width={width + 20} height={l.mistH} fill="url(#ds-mistband)" />
              </g>
            ))}
          </svg>
          <div className="ds-layer ds-canvas" ref={mountRef} />
          <svg className="ds-layer ds-front" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            <defs>
              <linearGradient id="ds-wave" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#eef2ec" />
                <stop offset="1" stopColor="#d9e2dc" />
              </linearGradient>
              <linearGradient id="ds-seamist" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#efe8da" stopOpacity="0" />
                <stop offset="1" stopColor="#e9ece4" stopOpacity="0.95" />
              </linearGradient>
            </defs>
            <Waves width={width} height={height} />
          </svg>
        </div>
      )}
    </div>
  );
};

interface MountainLayer { d: string; color: string; alpha: number; mistY: number; mistH: number; top: number; base: number }

/**
 * 远山：四层喀斯特尖峰（窄而高、峰顶略圆），由远到近：更低、更深、更清晰。
 * 每层山脚压一条云海，读得出「山在云下、层层后退」。
 */
function buildMountains(w: number, h: number): MountainLayer[] {
  if (!w) return [];
  const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const layer = (top: number, amp: number, seed: number, count: number, color: string, alpha: number): MountainLayer => {
    const peaks = Array.from({ length: count }, (_, i) => ({
      c: -w * 0.05 + (w * 1.1) * ((i + 0.2 + rnd(seed + i) * 0.6) / count),
      hgt: amp * (0.35 + 0.65 * rnd(seed * 7 + i)),
      wid: w * (0.035 + 0.05 * rnd(seed * 3 + i)),
    }));
    const base = top + amp;
    let d = `M-10 ${base + amp * 0.6}`;
    for (let k = 0; k <= 160; k++) {
      const x = -10 + (w + 20) * k / 160;
      let y = 0;
      peaks.forEach(p => {
        const u = Math.abs(x - p.c) / p.wid;
        // 喀斯特峰：峰身陡、峰顶圆（钟形），不是锯齿三角
        if (u < 1) y = Math.max(y, p.hgt * Math.pow((Math.cos(Math.PI * u) + 1) / 2, 0.75));
      });
      d += ` L${x.toFixed(1)} ${(base - y).toFixed(1)}`;
    }
    d += ` L${w + 10} ${base + amp * 0.6}Z`;
    return { d, color, alpha, mistY: base + amp * 0.05, mistH: amp * 0.7, top: base - amp, base };
  };
  return [
    layer(h * 0.3, h * 0.12, 3, 9, '#8f9a9a', 0.32),
    layer(h * 0.43, h * 0.13, 11, 8, '#7d8582', 0.42),
    layer(h * 0.58, h * 0.14, 17, 7, '#6a6b64', 0.5),
    layer(h * 0.74, h * 0.15, 29, 6, '#55524a', 0.58),
  ];
}

/** 海水江崖：层叠浪纹 + 礁石，龙尾自浪中起势。 */
const Waves: React.FC<{ width: number; height: number }> = ({ width, height }) => {
  const rows = 4, top = height - width * 0.09;
  const arcs: JSX.Element[] = [];
  for (let r = 0; r < rows; r++) {
    const y = top + r * (width * 0.026);
    const rad = width * 0.034;
    for (let x = -rad + (r % 2) * rad; x < width + rad; x += rad * 2) {
      arcs.push(<path key={`${r}-${x}`} d={`M${x - rad} ${y} A${rad} ${rad} 0 0 1 ${x + rad} ${y}`} fill="url(#ds-wave)" stroke="#7f9a97" strokeOpacity={0.55} strokeWidth={1.1} />);
      arcs.push(<path key={`i${r}-${x}`} d={`M${x - rad * 0.6} ${y} A${rad * 0.6} ${rad * 0.6} 0 0 1 ${x + rad * 0.6} ${y} M${x - rad * 0.25} ${y} A${rad * 0.25} ${rad * 0.25} 0 0 1 ${x + rad * 0.25} ${y}`} fill="none" stroke="#9cb3b0" strokeOpacity={0.5} strokeWidth={0.9} />);
    }
  }
  return (
    <g>
      {/* 海面上的雾，把浪与远山融在一起 */}
      <rect x={0} y={top - width * 0.08} width={width} height={width * 0.1} fill="url(#ds-seamist)" />
      {arcs}
      <rect x={0} y={top + rows * width * 0.026 - 2} width={width} height={height} fill="#e3e8e2" />
    </g>
  );
};

export default DragonSample;
