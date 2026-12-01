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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const aspect = width / height;
    const halfHeight = 2.38;
    const camera = new THREE.OrthographicCamera(-halfHeight * aspect, halfHeight * aspect, halfHeight, -halfHeight, 0.1, 40);
    camera.position.set(-0.15, 0.48, 12);
    camera.lookAt(-0.15, 0.48, 0);
    scene.add(new THREE.HemisphereLight(0xfff4db, 0x4a3024, 1.7));
    const key = new THREE.DirectionalLight(0xffe7ba, 3.1);
    key.position.set(-3, 5, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xc4defa, 1.25);
    fill.position.set(4, 1, 4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffc365, 2.5);
    rim.position.set(2, 3, -3);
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
      model.dispose();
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
