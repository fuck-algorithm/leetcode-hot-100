import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ChineseDragonHead } from './ChineseDragonHead';
import { createChineseDragonModel } from './chineseDragonModel';

interface Props {
  width: number;
  height: number;
  completed: boolean;
}

/** A small independent WebGL viewport; the long SVG body never redraws with it. */
export const AnimatedChineseDragonHead: React.FC<Props> = ({ width, height, completed }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || width <= 0 || height <= 0) return;
    setReady(false);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      // The authored SVG remains visible when WebGL is unavailable.
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    // Perspective and a three-quarter view expose both the muzzle depth and far eye.
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 45);
    const target = new THREE.Vector3(0, 0.82, 0.38);
    const view = { yaw: 0.66, pitch: 0.12 };
    let desiredYaw = view.yaw;
    let desiredPitch = view.pitch;
    const cameraPosition = () => {
      camera.position.set(
        target.x + 9.6 * Math.sin(view.yaw) * Math.cos(view.pitch),
        target.y + 9.6 * Math.sin(view.pitch),
        target.z + 9.6 * Math.cos(view.yaw) * Math.cos(view.pitch)
      );
      camera.lookAt(target);
    };
    cameraPosition();
    scene.add(new THREE.HemisphereLight(0xdbe7f4, 0x57412a, 0.8));
    const key = new THREE.DirectionalLight(0xffe5be, 3.5);
    key.position.set(-3, 6, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -4;
    key.shadow.camera.right = 4;
    key.shadow.camera.top = 5;
    key.shadow.camera.bottom = -4;
    key.shadow.normalBias = 0.018;
    key.shadow.bias = -0.0001;
    key.shadow.radius = 3;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xb5cde8, 0.85);
    fill.position.set(5, 1, 4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffd39a, 3);
    rim.position.set(-2, 3, -4);
    scene.add(rim);
    const model = createChineseDragonModel(completed);
    scene.add(model.root);

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = !('IntersectionObserver' in window);
    let frame = 0;
    let elapsed = 0;
    let lastTime: number | null = null;
    let lost = false;
    let disposed = false;
    const draw = () => {
      if (disposed || lost) return;
      if (motion.matches) {
        view.yaw = 0.66;
        view.pitch = 0.12;
      } else {
        view.yaw += (desiredYaw - view.yaw) * 0.14;
        view.pitch += (desiredPitch - view.pitch) * 0.14;
      }
      cameraPosition();
      model.update(motion.matches ? 0 : elapsed);
      renderer.render(scene, camera);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = null;
    };
    const tick = (now: number) => {
      frame = 0;
      if (disposed || lost || !visible || document.hidden || motion.matches) return;
      // Cap at 30fps, and do not advance animation while the viewport is hidden.
      if (lastTime === null || now - lastTime >= 1000 / 30) {
        if (lastTime !== null) elapsed += Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;
        draw();
      }
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      stop();
      if (disposed || lost || !visible || document.hidden) return;
      draw();
      if (!motion.matches) frame = requestAnimationFrame(tick);
    };
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      sync();
    }, { rootMargin: '80px' }) : null;
    observer?.observe(mount);
    // Hover gives gentle parallax; dragging inspects the actual full-depth sculpture.
    let dragging = false;
    let dragX = 0;
    let startYaw = 0;
    const pointerDown = (event: PointerEvent) => {
      if (motion.matches) return;
      dragging = true;
      dragX = event.clientX;
      startYaw = desiredYaw;
      mount.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (motion.matches) return;
      if (dragging) {
        desiredYaw = Math.max(-1.1, Math.min(1.6, startYaw + (event.clientX - dragX) * 0.008));
      } else if (event.pointerType === 'mouse') {
        const rect = mount.getBoundingClientRect();
        desiredYaw = 0.66 + ((event.clientX - rect.left) / rect.width - 0.5) * 0.3;
        desiredPitch = 0.12 + ((event.clientY - rect.top) / rect.height - 0.5) * 0.12;
      }
    };
    const pointerUp = () => { dragging = false; };
    const pointerLeave = () => {
      if (!dragging) desiredPitch = 0.12;
    };
    mount.addEventListener('pointerdown', pointerDown);
    mount.addEventListener('pointermove', pointerMove);
    mount.addEventListener('pointerup', pointerUp);
    mount.addEventListener('pointercancel', pointerUp);
    mount.addEventListener('pointerleave', pointerLeave);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    const onLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      stop();
      setReady(false);
    };
    const onRestored = () => {
      lost = false;
      draw();
      setReady(true);
      sync();
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);
    draw();
    setReady(true);
    sync();

    return () => {
      disposed = true;
      stop();
      observer?.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      mount.removeEventListener('pointerdown', pointerDown);
      mount.removeEventListener('pointermove', pointerMove);
      mount.removeEventListener('pointerup', pointerUp);
      mount.removeEventListener('pointercancel', pointerUp);
      mount.removeEventListener('pointerleave', pointerLeave);
      model.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [width, height, completed]);

  return (
    <div className={`animated-cn-dragon${ready ? ' is-ready' : ''}`} style={{ width, height }} aria-hidden="true">
      <div className="animated-cn-dragon-fallback"><ChineseDragonHead width={width} height={height} completed={completed} /></div>
      <div className="dragon-head-3d" ref={mountRef} />
    </div>
  );
};
