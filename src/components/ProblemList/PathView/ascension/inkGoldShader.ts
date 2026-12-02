import * as THREE from 'three';

/**
 * 「点睛化龙」共享着色：
 * - 点亮状态：龙身分 14 段（每条学习路径一段），每段从段首按完成度点亮为金色，
 *   其余为宣纸底 + 墨线；正在推进的段交界处有流光；悬停段描金，下一步段呼吸发光。
 * - 游动：沿脊柱从尾向头传递的行波，按「运动 t」整体平移顶点（世界坐标）。
 *   身体、鳞片、腹甲、背鳍逐顶点取 t；四肢、毛束、龙首整体取一个 t，因此与所接的躯干同步移动。
 *
 * 所有材质共享同一组 uniform，改一次 value 全龙同时生效。
 */
export interface InkUniforms {
  uSegEdge: { value: Float32Array };
  uSegFill: { value: Float32Array };
  uHover: { value: number };
  uCurrent: { value: number };
  uBand: { value: number };
  uTime: { value: number };
  uSwim: { value: number };
  uPaper: { value: THREE.Color };
  uInk: { value: THREE.Color };
  uGlow: { value: THREE.Color };
}

/** 着色器里固定 14 段；路径少于 14 条时，多出的段长度为 0、视为已完成。 */
export const padEdges = (edges: number[]) => Float32Array.from({ length: 15 }, (_, i) => edges[Math.min(i, edges.length - 1)]);
export const padFills = (fills: number[]) => Float32Array.from({ length: 14 }, (_, i) => (i < fills.length ? fills[i] : 1));

export function createInkUniforms(edges: number[], fills: number[]): InkUniforms {
  return {
    uSegEdge: { value: padEdges(edges) },
    uSegFill: { value: padFills(fills) },
    uHover: { value: -1 },
    uCurrent: { value: -1 },
    uBand: { value: 0.022 },
    uTime: { value: 0 },
    uSwim: { value: 1 },
    // 输出已在 sRGB 空间（注入点位于色调映射之后），直接用页面纸色。
    uPaper: { value: new THREE.Color(0xf1e8d6) },
    uInk: { value: new THREE.Color(0x2a221c) },
    uGlow: { value: new THREE.Color(0xffc24a) },
  };
}

/** 与着色器内 swimOffset 一致的 CPU 版本（世界单位）。 */
export function swimOffset(t: number, seconds: number, amount = 1, out = new THREE.Vector3()) {
  const amp = amount * (16 - 7 * t);
  const phase = seconds * 1.5 - t * 8.5;
  return out.set(amp * Math.sin(phase), amp * 0.18 * Math.sin(phase * 0.5 + 1.3), amp * 0.7 * Math.cos(phase));
}

export interface InkOptions {
  /** 整个物体的点亮位置；缺省时读几何属性 aSpineT */
  objT?: number;
  /** 整个物体的游动位置；缺省时同 objT / aSpineT；负数表示不随身体游动 */
  moveT?: number;
  /** 几何体另有 aMoveT 属性（实例鳞片：点亮带随机抖动，游动不能抖动） */
  moveAttr?: boolean;
}

export function applyInkGold(material: THREE.Material, uniforms: InkUniforms, opts: InkOptions = {}) {
  const attrMode = opts.objT === undefined;
  const objUniform = { value: opts.objT ?? 0 };
  const moveUniform = { value: opts.moveT ?? opts.objT ?? 0 };
  const moveExpr = opts.moveAttr ? 'aMoveT' : opts.moveT !== undefined ? 'uMoveT' : attrMode ? 'aSpineT' : 'uMoveT';
  material.onBeforeCompile = (shader: any) => {
    Object.assign(shader.uniforms, uniforms, { uObjT: objUniform, uMoveT: moveUniform });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying float vSpineT;
uniform float uTime;
uniform float uSwim;
uniform float uMoveT;
${attrMode ? 'attribute float aSpineT;' : 'uniform float uObjT;'}
${opts.moveAttr ? 'attribute float aMoveT;' : ''}
vec3 swimOffset(float t, float s) {
  float amp = uSwim * (16.0 - 7.0 * t);
  float phase = s * 1.5 - t * 8.5;
  return vec3(amp * sin(phase), amp * 0.18 * sin(phase * 0.5 + 1.3), amp * 0.7 * cos(phase));
}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vSpineT = ${attrMode ? 'aSpineT' : 'uObjT'};`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  float mt = ${moveExpr};
  if (mt >= 0.0) {
    mvPosition.xyz += (viewMatrix * vec4(swimOffset(mt, uTime), 0.0)).xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vSpineT;
uniform float uSegEdge[15];
uniform float uSegFill[14];
uniform float uHover;
uniform float uCurrent;
uniform float uBand;
uniform float uTime;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uGlow;`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
{
  // 找到所在段，得到本段点亮到的位置
  float seg = 13.0, start = uSegEdge[13], len = uSegEdge[14] - uSegEdge[13], fill = uSegFill[13];
  for (int i = 0; i < 14; i++) {
    // 末端 t=1（龙首）归最后一条真实路径，而不是补齐用的空段
    if (vSpineT < uSegEdge[i + 1] || uSegEdge[i + 1] >= 0.9999) { seg = float(i); start = uSegEdge[i]; len = uSegEdge[i + 1] - uSegEdge[i]; fill = uSegFill[i]; break; }
  }
  float front = start + fill * len;
  float locked = fill >= 1.0 ? 0.0 : smoothstep(front, front + 0.004, vSpineT);
  vec3 nrm = normalize(normal);
  float ndv = abs(dot(nrm, normalize(vViewPosition)));
  float edge = 1.0 - smoothstep(0.16, 0.5, ndv);
  float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  vec3 wash = mix(uPaper, uPaper * 0.86, clamp(1.0 - lum * 1.4, 0.0, 1.0) * 0.45);
  vec3 inkLook = mix(wash, uInk, edge * 0.9);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, inkLook, locked);
  // 流光：只在已点亮一侧的细带里，沿脊柱向前流动，不再是一团火。
  float d = front - vSpineT;
  float band = (fill > 0.0 && fill < 1.0) ? step(0.0, d) * (1.0 - smoothstep(0.0, uBand, d)) : 0.0;
  float flow = 0.5 + 0.5 * sin(uTime * 4.0 + vSpineT * 420.0);
  gl_FragColor.rgb += uGlow * band * (0.18 + 0.32 * flow) * (0.4 + 0.6 * edge);
  // 悬停段：轮廓描金；下一步段：缓慢呼吸的金色轮廓光
  float isHover = 1.0 - step(0.5, abs(seg - uHover));
  float isCurrent = 1.0 - step(0.5, abs(seg - uCurrent));
  gl_FragColor.rgb += uGlow * isHover * (0.12 + 0.5 * edge);
  gl_FragColor.rgb += uGlow * isCurrent * (1.0 - isHover) * (0.5 + 0.5 * sin(uTime * 2.4)) * 0.35 * edge;
}`);
  };
  material.customProgramCacheKey = () => `ink-gold-${attrMode ? 'attr' : 'uniform'}-${moveExpr}`;
  material.needsUpdate = true;
  return { objT: objUniform, moveT: moveUniform };
}
