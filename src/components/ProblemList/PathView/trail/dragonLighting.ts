import * as THREE from 'three';

/** Neutral key preserves albedo. Fill deliberately weaker than key: no white clay. */
export const DRAGON_EXPOSURE = 1.0;

/**
 * 程序化"暖色摄影棚"环境贴图。
 *
 * 只有方向光时，金属度一高材质就发黑，金属度一低又像陶土。
 * 给场景一张暖色渐变 + 几个光斑的环境图后，金鳞才反射出"天空亮、
 * 地面暗、侧面有橙色轮廓光"的层次，读起来是金属而不是泥模。
 */
function buildEnvironment(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const R = 40;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(R, 32, 16),
    new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })
  );
  const pos = sky.geometry.getAttribute('position');
  const top = new THREE.Color('#fff3d8');
  const horizon = new THREE.Color('#c98a3c');
  const bottom = new THREE.Color('#241608');
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) / R + 1) / 2, 0, 1);
    const c = t > 0.5 ? horizon.clone().lerp(top, (t - 0.5) * 2) : bottom.clone().lerp(horizon, t * 2);
    colors.push(c.r, c.g, c.b);
  }
  sky.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(sky);
  const glow = (color: number, x: number, y: number, z: number, r: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8), new THREE.MeshBasicMaterial({ color }));
    m.position.set(x, y, z);
    scene.add(m);
  };
  glow(0xfff0c8, -14, 24, 18, 6);   // 暖主光
  glow(0xff8a3a, 16, 6, -20, 7);    // 橙色轮廓光
  glow(0x9fc0ff, 20, -6, 12, 8);    // 冷补光
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  scene.traverse(o => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mt = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mt)) mt.forEach(x => x.dispose());
    else mt?.dispose();
  });
  return target;
}

export function addDragonLighting(scene: THREE.Scene, renderer?: THREE.WebGLRenderer) {
  scene.add(new THREE.HemisphereLight(0xe9eff7, 0x513326, 1.0));
  const key = new THREE.DirectionalLight(0xffecd4, 2.7);
  key.position.set(-600, 900, 1200);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb8d1e7, 0.62);
  fill.position.set(650, -200, 650);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffad65, 1.25);
  rim.position.set(400, 500, -600);
  scene.add(rim);
  if (renderer) {
    const target = buildEnvironment(renderer);
    scene.environment = target.texture;
    scene.userData.dragonEnvTarget = target;
  }
}

/** 释放环境贴图的 render target（否则切换主题/卸载时泄漏显存）。 */
export function disposeDragonLighting(scene: THREE.Scene) {
  const target = scene.userData.dragonEnvTarget as THREE.WebGLRenderTarget | undefined;
  target?.dispose();
  delete scene.userData.dragonEnvTarget;
  scene.environment = null;
}
