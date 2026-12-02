import * as THREE from 'three';
import { buildFlightPath, monotoneTimeline, spineSamples } from './dragonFlight';
import { ASCENDING_SPINE, spineFrame } from './ascendingDragonModel';

describe('dragonFlight', () => {
  test('timeline passes through every key, never runs backwards, starts and ends at rest', () => {
    const keys: [number, number][] = [[0, 100], [0.9, 300], [1.5, 1400], [2, 1600], [3, 1700], [6, 5000]];
    const s = monotoneTimeline(keys);
    keys.forEach(([t, v]) => expect(s(t)).toBeCloseTo(v));
    let prev = -Infinity;
    for (let t = 0; t <= 6; t += 0.01) { const v = s(t); expect(v).toBeGreaterThanOrEqual(prev - 1e-9); prev = v; }
    expect(s(0.001) - s(0)).toBeLessThan(1);      // 起步速度为 0
    expect(s(6) - s(5.999)).toBeLessThan(1);      // 落位速度为 0
  });

  test('flight path starts on the old pose and ends on the new pose with matching frames', () => {
    const curve = new THREE.CatmullRomCurve3(ASCENDING_SPINE.map(p => new THREE.Vector3(...p)), false, 'centripetal');
    const from = spineSamples(t => spineFrame(curve, t), p => p);
    const to = spineSamples(t => spineFrame(curve, t), p => p.multiplyScalar(1.5));
    const path = buildFlightPath(from, [new THREE.Vector3(0, 1500, 600), new THREE.Vector3(900, -1500, 0)], to);
    // 起点龙首 = 旧龙龙首
    const h = path.frameAt(path.headS);
    expect(h.p.distanceTo(from[from.length - 1].p)).toBeLessThan(1e-6);
    // 终点 = 新龙龙首，标架一致（无扭转跳变）
    const e = path.frameAt(path.length);
    const last = to[to.length - 1];
    expect(e.p.distanceTo(last.p)).toBeLessThan(1e-6);
    expect(e.D.dot(last.D)).toBeGreaterThan(0.999);
    // 整条路径上没有绕身体轴的突然扭转（含两处接缝）：
    // 把前一处的背向平移到后一处（去掉随弯道转向的部分），剩下的才是扭转
    let maxTwist = 0;
    for (let s = path.headS; s < path.length - 1; s += 1) {
      const a = path.frameAt(s), b = path.frameAt(s + 1);
      const carried = a.D.clone().addScaledVector(b.T, -a.D.dot(b.T)).normalize();
      maxTwist = Math.max(maxTwist, carried.angleTo(b.D));
    }
    expect(maxTwist).toBeLessThan(0.03);
    // 控制点按顺序排在飞行段上
    expect(path.controlS[0]).toBeGreaterThan(path.headS);
    expect(path.controlS[1]).toBeGreaterThan(path.controlS[0]);
  });
});
