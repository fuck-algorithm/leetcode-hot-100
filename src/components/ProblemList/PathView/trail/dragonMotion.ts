import * as THREE from 'three';

export interface DragonAttention { yaw: number; pitch: number; eyeX: number; eyeY: number }
export const restingAttention = (): DragonAttention => ({ yaw: 0.42, pitch: 0, eyeX: 0, eyeY: 0 });

/** Screen-space target, with independent fast eyes and slower cervical motion. */
export function attentionTarget(dx: number, dy: number, size: number): DragonAttention {
  const x = THREE.MathUtils.clamp(dx / Math.max(size * 0.85, 1), -1, 1);
  const y = THREE.MathUtils.clamp(-dy / Math.max(size * 0.85, 1), -1, 1);
  return { yaw: x * 0.85, pitch: -y * 0.25, eyeX: x * 0.045, eyeY: y * 0.035 };
}

/** Same deformation is applied in the vertex shaders and to the head socket on CPU.
 * Node anchors stay still; there is no accumulated mesh drift or geometry rebuild. */
export function bodyDisplacement(y: number, seconds: number, nodeYs: number[]) {
  let distance = 10000;
  for (const anchor of nodeYs) distance = Math.min(distance, Math.abs(y - anchor));
  const t = THREE.MathUtils.clamp(distance / 85, 0, 1);
  const envelope = t * t * (3 - 2 * t);
  const fade = Math.min(1, seconds * 0.7);
  return new THREE.Vector3(
    4.5 * envelope * Math.sin(y * 0.009 + seconds * 0.82) * fade,
    0,
    2.8 * envelope * Math.sin(y * 0.012 + seconds * 1.06) * fade
  );
}

/** Instanced scales, fins, toes and skin all use WORLD position, so joints match. */
export function installBodyMotion(material: THREE.MeshStandardMaterial, nodeYs: number[]) {
  const uniforms = {
    time: { value: 0 },
    anchors: { value: [...nodeYs.slice(0, 32), ...Array(Math.max(0, 32 - nodeYs.length)).fill(100000)] },
  };
  material.onBeforeCompile = shader => {
    shader.uniforms.dragonTime = uniforms.time;
    shader.uniforms.dragonAnchors = uniforms.anchors;
    shader.vertexShader = `uniform float dragonTime;
uniform float dragonAnchors[32];
vec3 dragonOffset(vec3 p) {
  float distanceToAnchor = 10000.0;
  for (int i = 0; i < 32; i++) distanceToAnchor = min(distanceToAnchor, abs(p.y - dragonAnchors[i]));
  float envelope = smoothstep(0.0, 85.0, distanceToAnchor);
  float fade = min(1.0, dragonTime * 0.7);
  return vec3(4.5 * envelope * sin(p.y * 0.009 + dragonTime * 0.82), 0.0,
    2.8 * envelope * sin(p.y * 0.012 + dragonTime * 1.06)) * fade;
}
${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 dragonWorld = modelMatrix * mvPosition;
dragonWorld.xyz += dragonOffset(dragonWorld.xyz);
mvPosition = viewMatrix * dragonWorld;
gl_Position = projectionMatrix * mvPosition;
`);
    // Tiny keratin roughness breaks the uniform plastic sheen, no image texture.
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
#include <roughnessmap_fragment>
float dragonGrain = sin(vViewPosition.x * 6.7) * sin(vViewPosition.y * 8.3 + vViewPosition.z * 4.1);
roughnessFactor = clamp(roughnessFactor + dragonGrain * 0.045, 0.18, 0.95);
`);
    // Smooth small-angle bending updates world normals too (not just silhouette).
    shader.vertexShader = shader.vertexShader.replace('#include <defaultnormal_vertex>', `
#include <defaultnormal_vertex>
vec4 dragonNPoint = vec4(position, 1.0);
#ifdef USE_INSTANCING
  dragonNPoint = instanceMatrix * dragonNPoint;
#endif
vec3 dragonNP = (modelMatrix * dragonNPoint).xyz;
vec3 dragonSlope = (dragonOffset(dragonNP + vec3(0.0, 0.5, 0.0)) - dragonOffset(dragonNP - vec3(0.0, 0.5, 0.0)));
vec3 dragonNormalWorld = inverseTransformDirection(transformedNormal, viewMatrix);
dragonNormalWorld.y -= dot(dragonSlope.xz, dragonNormalWorld.xz);
transformedNormal = (viewMatrix * vec4(normalize(dragonNormalWorld), 0.0)).xyz;
`);
  };
  material.customProgramCacheKey = () => 'anchored-dragon-motion-v1';
  return (seconds: number) => { uniforms.time.value = seconds; };
}
