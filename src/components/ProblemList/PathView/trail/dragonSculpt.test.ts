import * as THREE from 'three';
import { ellipsoidDistance, sculptSurface } from './dragonSculpt';

it('sculpts a closed three-dimensional manifold with outward normals', () => {
  const field = (x: number, y: number, z: number) => ellipsoidDistance(x, y, z, 0, 0, 0, 0.8, 0.7, 1);
  const geometry = sculptSurface(field, new THREE.Vector3(-1.2, -1.2, -1.2), new THREE.Vector3(1.2, 1.2, 1.2), 20);
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const edges = new Map<string, number>();
  const index = geometry.index!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  expect(Array.from(edges.values()).every(count => count === 2)).toBe(true);
  for (let i = 0; i < p.count; i++) {
    expect(new THREE.Vector3().fromBufferAttribute(p, i).dot(new THREE.Vector3().fromBufferAttribute(n, i))).toBeGreaterThan(0);
  }
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  expect(size.x).toBeGreaterThan(1.5);
  expect(size.y).toBeGreaterThan(1.3);
  expect(size.z).toBeGreaterThan(1.9);
  geometry.dispose();
});
