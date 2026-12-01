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
    expect(eye.scale.y).toBe(1);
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
