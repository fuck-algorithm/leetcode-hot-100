import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import TrailConnectors, { TrailConnection } from './TrailConnectors';
import { ChineseDragonHead } from './ChineseDragonHead';
import { createWholeDragonModel } from './wholeDragonModel';

interface Props {
  width: number;
  height: number;
  connections: TrailConnection[];
  head: { x: number; y: number; size: number };
  completed: boolean;
}

/** One renderer, one scene, a viewport-sized moving window over the entire dragon.
 * Never allocates a 7000px render target or one WebGL context per body segment. */
export const WholeDragon3D: React.FC<Props> = ({ width, height, connections, head, completed }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !connections.length) return;
    setReady(false);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch { return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(0, width, 0, -1, 0.1, 5000);
    camera.position.z = 2000;
    scene.add(new THREE.HemisphereLight(0xfff1dc, 0x65432d, 1.45));
    const key = new THREE.DirectionalLight(0xffe5b2, 3.3);
    key.position.set(-600, 900, 1200);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xc3dbff, 1.1);
    fill.position.set(650, -200, 650);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffa849, 1.7);
    rim.position.set(400, 500, -600);
    scene.add(rim);
    const model = createWholeDragonModel({ width, paths: connections.map(c => c.d), head }, completed);
    scene.add(model.root);
    mount.dataset.claws = JSON.stringify(model.legs.map(leg => ({ x: leg.position.x, y: -leg.position.y })));
    mount.dataset.bodyScales = String((model.root.getObjectByName('body-geometric-scales') as THREE.InstancedMesh).count);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, elapsed = 0, lastTime: number | null = null;
    let disposed = false, lost = false, headVisible = false;
    let yaw = 0.62, desiredYaw = 0.62;
    let viewportHeight = 0;
    let lastOffset = -1;
    let dragging = false, dragX = 0, startYaw = yaw;
    const stop = () => { cancelAnimationFrame(frame); frame = 0; lastTime = null; };
    const draw = () => {
      if (disposed || lost || document.hidden) return;
      const rect = mount.getBoundingClientRect();
      const offset = Math.max(0, Math.min(height, -rect.top - 80));
      const viewHeight = Math.min(height - offset, window.innerHeight + 160);
      const onScreen = rect.bottom > 0 && rect.top < window.innerHeight && viewHeight > 0;
      if (!onScreen) { headVisible = false; return; }
      if (viewportHeight !== viewHeight) {
        viewportHeight = viewHeight;
        renderer.setSize(width, viewHeight);
      }
      lastOffset = offset;
      renderer.domElement.style.top = `${offset}px`;
      renderer.domElement.style.width = `${width}px`;
      renderer.domElement.style.height = `${viewHeight}px`;
      camera.top = -offset;
      camera.bottom = -(offset + viewHeight);
      camera.updateProjectionMatrix();
      headVisible = head.y + head.size * 0.55 > offset && head.y - head.size * 0.65 < offset + viewHeight;
      yaw = motion.matches ? 0.62 : yaw + (desiredYaw - yaw) * 0.16;
      model.update(motion.matches ? 0 : elapsed, yaw);
      renderer.render(scene, camera);
    };
    const tick = (now: number) => {
      frame = 0;
      if (disposed || lost || document.hidden || motion.matches) return;
      if (lastTime === null || now - lastTime >= 1000 / 30) {
        if (lastTime !== null) elapsed += Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;
        draw();
      }
      if (headVisible) frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      stop();
      draw();
      if (!disposed && !lost && !document.hidden && !motion.matches && headVisible) frame = requestAnimationFrame(tick);
    };
    // Body is static: scrolling schedules one draw, animation runs only near head.
    const scroll = () => {
      const offset = Math.max(0, Math.min(height, -mount.getBoundingClientRect().top - 80));
      if (!dragging && Math.abs(offset - lastOffset) < 0.5) return;
      if (!frame && !document.hidden && !lost) frame = requestAnimationFrame(() => { frame = 0; sync(); });
    };
    const lostContext = (event: Event) => { event.preventDefault(); lost = true; stop(); setReady(false); };
    const restoredContext = () => { lost = false; sync(); setReady(true); };
    const pointerDown = (event: PointerEvent) => {
      if (motion.matches) return;
      dragging = true;
      dragX = event.clientX;
      startYaw = desiredYaw;
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (motion.matches || !dragging) return;
      desiredYaw = Math.max(-0.9, Math.min(1.5, startYaw + (event.clientX - dragX) * 0.007));
      scroll();
    };
    const pointerUp = () => { dragging = false; };
    const hit = mount.querySelector('.whole-dragon-head-hit')!;
    hit.addEventListener('pointerdown', pointerDown as EventListener);
    hit.addEventListener('pointermove', pointerMove as EventListener);
    hit.addEventListener('pointerup', pointerUp);
    hit.addEventListener('pointercancel', pointerUp);
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('resize', sync);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    renderer.domElement.addEventListener('webglcontextlost', lostContext);
    renderer.domElement.addEventListener('webglcontextrestored', restoredContext);
    sync();
    setReady(true);
    return () => {
      disposed = true;
      stop();
      hit.removeEventListener('pointerdown', pointerDown as EventListener);
      hit.removeEventListener('pointermove', pointerMove as EventListener);
      hit.removeEventListener('pointerup', pointerUp);
      hit.removeEventListener('pointercancel', pointerUp);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', sync);
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
      renderer.domElement.removeEventListener('webglcontextlost', lostContext);
      renderer.domElement.removeEventListener('webglcontextrestored', restoredContext);
      model.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [width, height, connections, head, completed]);
  return (
    <div className={`whole-dragon-3d${ready ? ' is-ready' : ''}`} ref={mountRef} style={{ width, height }} data-renderer="unified-3d">
      <div className="whole-dragon-fallback" aria-hidden="true">
        <TrailConnectors className="path-overview-svg" width={width} height={height} connections={connections} variant="raised" claws completed={completed} />
        <div style={{ position: 'absolute', left: head.x - head.size / 2, top: head.y - head.size * 0.55 }}>
          <ChineseDragonHead width={head.size} height={head.size} completed={completed} />
        </div>
      </div>
      <div className="whole-dragon-head-hit" role="img" aria-label="3D 中国龙，可横向拖拽查看龙首" style={{ left: head.x - head.size / 2, top: head.y - head.size * 0.6, width: head.size, height: head.size * 1.25 }} />
    </div>
  );
};
