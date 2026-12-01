import * as THREE from 'three';
import { attentionTarget, bodyDisplacement, installBodyMotion } from './dragonMotion';

it('looks towards the pointer on both axes with anatomical angle limits', () => {
  const left = attentionTarget(-500, 0, 420), right = attentionTarget(500, 0, 420);
  expect(left.yaw).toBeLessThan(0);
  expect(left.eyeX).toBeLessThan(0);
  expect(right.yaw).toBeGreaterThan(0);
  expect(right.eyeX).toBeGreaterThan(0);
  expect(attentionTarget(0, -500, 420).pitch).toBeLessThan(0);
  expect(attentionTarget(0, -500, 420).eyeY).toBeGreaterThan(0);
  expect(attentionTarget(100000, 100000, 300)).toEqual({ yaw: 0.85, pitch: 0.25, eyeX: 0.045, eyeY: -0.035 });
});

it('swims between route anchors but pins every learning node and starts without a pop', () => {
  const anchors = [-100, -500, -900];
  for (const seconds of [0, 0.3, 1.5, 100]) {
    for (const y of anchors) expect(bodyDisplacement(y, seconds, anchors).length()).toBe(0);
  }
  expect(bodyDisplacement(-300, 0, anchors).length()).toBe(0);
  const first = bodyDisplacement(-300, 2, anchors);
  expect(first.length()).toBeGreaterThan(0.5);
  expect(first.length()).toBeLessThan(5.4);
  expect(bodyDisplacement(-300, 3, anchors).equals(first)).toBe(false);
});

it('animates existing shader uniforms without rebuilding skin or instance geometry', () => {
  const material = new THREE.MeshStandardMaterial();
  const update = installBodyMotion(material, [-100, -500]);
  const shader = {
    uniforms: {},
    vertexShader: '#include <defaultnormal_vertex>\n#include <project_vertex>',
    fragmentShader: '',
  } as unknown as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(shader.vertexShader).toContain('dragonWorld.xyz += dragonOffset');
  expect(shader.vertexShader).toContain('instanceMatrix * mvPosition');
  expect(shader.vertexShader).toContain('dragonNormalWorld.y -=');
  expect(shader.uniforms.dragonAnchors.value).toHaveLength(32);
  const time = shader.uniforms.dragonTime;
  update(2.4);
  expect(time.value).toBe(2.4);
  update(0);
  expect(time.value).toBe(0);
  expect(shader.uniforms.dragonTime).toBe(time);
  material.dispose();
});
