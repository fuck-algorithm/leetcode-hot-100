import * as THREE from 'three';
import { createAscendingDragon } from './ascendingDragonModel';

describe('ascendingDragonModel flight', () => {
  test('flight hides the head-attached neck pieces; landing restores their original visibility instead of forcing them on', () => {
    const d = createAscendingDragon({}, {});
    const snapshot = () => {
      const m = new Map<string, boolean>();
      d.head.root.traverse(o => {
        if (o.name === 'neck-scales' || o.name === 'neck-fold' || o instanceof THREE.LineSegments) m.set(o.uuid, o.visible);
      });
      return m;
    };
    const before = snapshot();
    // 静止时本就有隐藏的件（龙首自带的颈鳞）：没有它这条测试测不出「落位后一律打开」的回归
    expect(Array.from(before.values()).some(v => !v)).toBe(true);
    expect(Array.from(before.values()).some(v => v)).toBe(true);
    const straightUp = (s: number) => ({
      p: new THREE.Vector3(0, s, 0), T: new THREE.Vector3(0, 1, 0), D: new THREE.Vector3(-1, 0, 0), L: new THREE.Vector3(0, 0, 1),
    });
    d.followPath(straightUp, 3000);
    expect(Array.from(snapshot().values()).every(v => !v)).toBe(true);
    expect(d.uniforms.uDeform.value).toBe(1);
    d.clearPath();
    expect(Array.from(snapshot().entries())).toEqual(Array.from(before.entries()));
    expect(d.uniforms.uDeform.value).toBe(0);
    d.dispose();
  });
});
