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

  const curve = new THREE.CatmullRomCurve3(ASCENDING_SPINE.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const from = spineSamples(t => spineFrame(curve, t), p => p);
  // 与跃门同类的路线：低头、穿门、盘旋、上冲出画
  const flight = [
    new THREE.Vector3(-40, 480, 40), new THREE.Vector3(-20, 520, 400), new THREE.Vector3(20, 700, 900),
    new THREE.Vector3(280, 640, 1480), new THREE.Vector3(350, 950, 1560), new THREE.Vector3(40, 1150, 1640),
    new THREE.Vector3(-270, 950, 1600), new THREE.Vector3(-140, 700, 1540), new THREE.Vector3(80, 920, 1480),
    new THREE.Vector3(140, 1900, 1280),
  ];

  test('path starts exactly on the resting dragon and keeps its spine in front', () => {
    const path = buildFlightPath(from, flight);
    const h = path.frameAt(path.headS);
    const last = from[from.length - 1];
    expect(h.p.distanceTo(last.p)).toBeLessThan(1e-6);
    expect(h.D.dot(last.D)).toBeGreaterThan(0.999);
    // 身体其余部分（龙首之后）就是静止身形本身
    const mid = path.frameAt(path.headS * 0.5);
    expect(mid.p.distanceTo(from[200].p)).toBeLessThan(path.headS / 400 + 1e-6);
    // 控制点按顺序排在飞行段上
    for (let i = 1; i < path.controlS.length; i++) expect(path.controlS[i]).toBeGreaterThan(path.controlS[i - 1]);
    expect(path.controlS[0]).toBeGreaterThan(path.headS);
  });

  test('no sudden roll of the body anywhere along the flight, including the joint with the rest pose', () => {
    const path = buildFlightPath(from, flight);
    // 把前一处的背向平移到后一处（去掉随弯道转向的部分），剩下的才是绕身体轴的扭转
    let maxTwist = 0;
    for (let s = path.headS - 200; s < path.length - 1; s += 0.5) {
      const a = path.frameAt(s), b = path.frameAt(s + 0.5);
      const carried = a.D.clone().addScaledVector(b.T, -a.D.dot(b.T)).normalize();
      maxTwist = Math.max(maxTwist, carried.angleTo(b.D));
    }
    expect(maxTwist).toBeLessThan(0.03);
  });

  test('the dragon never rolls upside down, and its back is in the picture plane almost everywhere', () => {
    const path = buildFlightPath(from, flight);
    let checked = 0, inPlane = 0;
    for (let s = path.headS + 50; s < path.length; s += 10) {
      const f = path.frameAt(s);
      if (Math.hypot(f.T.x, f.T.y) < 0.5) continue;  // 迎面/背面飞行时不讨论画面内方向
      const S = new THREE.Vector3(-f.T.y, f.T.x, 0).normalize();
      const c = f.D.dot(S);
      expect(c).toBeGreaterThan(0);                    // 从不翻转
      if (c > 0.9) inPlane++;
      checked++;
    }
    expect(checked).toBeGreaterThan(50);
    expect(inPlane / checked).toBeGreaterThan(0.85);   // 只在刚出迎面段时短暂回正
  });

  test('a landing path ends exactly on the new resting body, so the dragon needs no settling', () => {
    const to = spineSamples(t => spineFrame(curve, t), p => p.multiplyScalar(1.2));
    const path = buildFlightPath(null, [new THREE.Vector3(0, 2700, 420), new THREE.Vector3(-300, 1300, 430), new THREE.Vector3(-500, -600, 300)], to);
    const bodyLen = curve.getLength() * 1.2;
    // 龙首在终点时，身体每一处都落在静止身形上
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const f = path.frameAt(path.length - (1 - t) * bodyLen);
      const rest = to[Math.round(t * (to.length - 1))];
      expect(f.p.distanceTo(rest.p)).toBeLessThan(bodyLen * 0.004);
      expect(f.D.dot(rest.D)).toBeGreaterThan(0.995);
    }
    // 接入身形处没有突然扭转
    let maxTwist = 0;
    for (let s = 0; s < path.length - 1; s += 0.5) {
      const a = path.frameAt(s), b = path.frameAt(s + 0.5);
      const carried = a.D.clone().addScaledVector(b.T, -a.D.dot(b.T)).normalize();
      maxTwist = Math.max(maxTwist, carried.angleTo(b.D));
    }
    expect(maxTwist).toBeLessThan(0.03);
  });

  test('a path with no resting body starts at its first control point', () => {
    const path = buildFlightPath(null, [new THREE.Vector3(0, 3000, 400), new THREE.Vector3(-100, 1500, 420), new THREE.Vector3(0, 600, 300)]);
    expect(path.headS).toBe(0);
    expect(path.frameAt(0).p.distanceTo(new THREE.Vector3(0, 3000, 400))).toBeLessThan(1e-6);
    expect(path.frameAt(path.length).p.distanceTo(new THREE.Vector3(0, 600, 300))).toBeLessThan(1e-6);
  });
});
