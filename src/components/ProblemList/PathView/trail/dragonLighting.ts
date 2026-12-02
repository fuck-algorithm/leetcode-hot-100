import * as THREE from 'three';

/** Neutral key preserves albedo. Fill deliberately weaker than key: no white clay. */
export const DRAGON_EXPOSURE = 1.0;
export function addDragonLighting(scene: THREE.Scene) {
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
}
