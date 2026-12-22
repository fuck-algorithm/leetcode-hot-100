import * as THREE from 'three';
import { createChineseDragonModel } from './chineseDragonModel';

const meshes = (root: THREE.Group) => {
  const result: THREE.Mesh[] = [];
  root.traverse(obj => { if (obj instanceof THREE.Mesh) result.push(obj); });
  return result;
};

describe('authored Chinese dragon head', () => {
  test.each([false, true])('builds finite, detailed geometry (completed=%s)', completed => {
    const model = createChineseDragonModel(completed);
    expect(model.root.getObjectByName('sculpted-skull')).toBeDefined();
    expect(model.root.getObjectByName('antler-near')).toBeDefined();
    expect(model.root.getObjectByName('antler-far')).toBeDefined();
    expect(model.root.getObjectByName('vertical-pupil')).toBeDefined();
    expect(meshes(model.root).length).toBeGreaterThan(120);
    const skull = model.root.getObjectByName('sculpted-skull') as THREE.Mesh;
    skull.geometry.computeBoundingBox();
    const extent = skull.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(extent.x).toBeGreaterThan(1.4);
    // 头长宽比必须接近 1.1~1.4：旧版 2.1 的细长头正是"鲸鱼/马脸"的来源，
    // 这里锁住"短而宽"的骨相，防止再退回长吻。
    expect(extent.z).toBeGreaterThan(1.9);
    expect(extent.z / extent.x).toBeLessThan(1.5);
    expect(skull.geometry.getAttribute('position').count).toBeGreaterThan(10000);
    const scales = model.root.getObjectByName('anatomical-scales') as THREE.InstancedMesh;
    // 鳞只长在颅顶与颊侧：整脸铺鳞会让远看变成豹皮，数量必须收敛。
    expect(scales.count).toBeGreaterThan(120);
    expect(model.root.getObjectByName('eye-far')).toBeDefined();
    expect(model.root.getObjectByName('corneal-shell')).toBeDefined();
    // Real volume: no 2D extrusion, no face texture, and no billboards.
    expect(skull.geometry.type).not.toBe('ExtrudeGeometry');
    expect((skull.material as THREE.MeshStandardMaterial).map).toBeNull();
    const edgeUse = new Map<string, number>();
    const triangles = skull.geometry.index!;
    for (let i = 0; i < triangles.count; i += 3) {
      const a = triangles.getX(i), b = triangles.getX(i + 1), c = triangles.getX(i + 2);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const key = u < v ? `${u}:${v}` : `${v}:${u}`;
        edgeUse.set(key, (edgeUse.get(key) || 0) + 1);
      }
    }
    expect(Array.from(edgeUse.values()).every(count => count === 2)).toBe(true);
    const scaleNormals = scales.geometry.getAttribute('normal');
    expect(scaleNormals.getZ(0)).toBeGreaterThan(0.5);
    for (const obj of meshes(model.root)) {
      const pos = obj.geometry.getAttribute('position');
      expect(Array.from(pos.array).every(Number.isFinite)).toBe(true);
      obj.geometry.computeBoundingSphere();
      expect(Number.isFinite(obj.geometry.boundingSphere!.radius)).toBe(true);
    }
    model.dispose();
  });

  test('waves tips without moving roots, reallocating geometry, or accumulating drift', () => {
    const model = createChineseDragonModel(false);
    const whisker = model.root.getObjectByName('whisker-near') as THREE.Mesh;
    const geometry = whisker.geometry;
    model.update(0);
    const positions = geometry.getAttribute('position');
    const start = Array.from(positions.array);
    model.update(1.2);
    const moved = Array.from(positions.array);
    // All eight vertices of the root ring stay anchored.
    expect(moved.slice(0, 24)).toEqual(start.slice(0, 24));
    expect(moved.slice(-24)).not.toEqual(start.slice(-24));
    expect(whisker.geometry).toBe(geometry);
    model.update(0);
    expect(Array.from(positions.array)).toEqual(start);
    model.dispose();
  });

  test('blinks briefly and restores the open eye', () => {
    const model = createChineseDragonModel(false);
    const eye = model.root.getObjectByName('eye')!;
    model.update(6.01);
    expect(eye.scale.y).toBeLessThan(0.1);
    model.update(6.2);
    expect(eye.scale.y).toBe(0.94);
    model.dispose();
  });

  test('disposes shared geometries and materials exactly once', () => {
    const model = createChineseDragonModel(false);
    const objects = meshes(model.root);
    const geometry = objects[0].geometry;
    const material = objects[0].material as THREE.Material;
    const disposeGeometry = jest.spyOn(geometry, 'dispose');
    const disposeMaterial = jest.spyOn(material, 'dispose');
    model.dispose();
    model.dispose();
    expect(disposeGeometry).toHaveBeenCalledTimes(1);
    expect(disposeMaterial).toHaveBeenCalledTimes(1);
  });
});
