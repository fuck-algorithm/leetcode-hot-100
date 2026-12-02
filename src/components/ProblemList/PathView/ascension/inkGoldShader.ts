import * as THREE from 'three';

/**
 * 「化龙之路」共享着色：
 * - 点亮：龙身每个部位属于一条学习路径（槽位 slot），部位里的每一件（一根背刺、一片腹甲……）
 *   带一个门槛 frac；该路径完成度 ≥ frac 时这一件描金，否则为宣纸底 + 墨线。
 *   槽位 0–13 为各路径，HEAD_SLOT 为龙首（通过第一大关后点亮），LIT_SLOT 恒亮。
 * - 下一步：当前路径里下一件待描的那一件，金色轮廓缓慢呼吸。
 * - 悬停：整个部位描金。
 * - 补播：完成度从 uFrom 推进到 uFill 时，新点亮的那些件闪一下（uFlash 衰减）。
 * - 游动：沿脊柱从尾向头的行波（世界坐标平移），按「运动 t」取相位。
 *
 * 所有材质共享同一组 uniform，改一次 value 全龙同时生效。
 */
export const SLOT_COUNT = 16;
export const HEAD_SLOT = 14;
export const LIT_SLOT = 15;

/** [槽位, 门槛 frac, 本部位一件的跨度 1/件数] */
export type PartRef = [number, number, number];

export interface InkUniforms {
  uFill: { value: Float32Array };
  uFrom: { value: Float32Array };
  uFlash: { value: number };
  uHover: { value: number };
  uCurrent: { value: number };
  uTime: { value: number };
  uSwim: { value: number };
  uPaper: { value: THREE.Color };
  uInk: { value: THREE.Color };
  uGlow: { value: THREE.Color };
  /** 沿飞行路径的脊柱变形：1 开启 */
  uDeform: { value: number };
  /** DEFORM_SAMPLES × 3 的浮点纹理：第 0 行平移，第 1 行旋转四元数，第 2 行静止脊柱点（均为龙根局部坐标） */
  uDeformTex: { value: THREE.DataTexture };
  uRoot: { value: THREE.Matrix4 };
  uRootInv: { value: THREE.Matrix4 };
  uViewInv: { value: THREE.Matrix4 };
  /** 各槽位部件的生长系数：1 为长成，0 缩回脊柱（化形时新部件从身上长出） */
  uGrow: { value: Float32Array };
  /** 整条龙的粗细倍数（化形时从旧形态的粗细长到新形态） */
  uThick: { value: number };
  /** 蓄力金光 0–1：全身泛金、轮廓发亮 */
  uCharge: { value: number };
  /** 沿脊柱流过的一道光带所在的 t；小于 -0.5 时关闭 */
  uSweep: { value: number };
}

/** 脊柱变形表沿 t 的采样数 */
export const DEFORM_SAMPLES = 256;

export function createInkUniforms(): InkUniforms {
  const fill = new Float32Array(SLOT_COUNT);
  fill[LIT_SLOT] = 1;
  return {
    uFill: { value: fill },
    uFrom: { value: fill.slice() },
    uFlash: { value: 0 },
    uHover: { value: -1 },
    uCurrent: { value: -1 },
    uTime: { value: 0 },
    uSwim: { value: 1 },
    // 输出已在 sRGB 空间（注入点位于色调映射之后），直接用页面纸色。
    uPaper: { value: new THREE.Color(0xf1e8d6) },
    uInk: { value: new THREE.Color(0x2a221c) },
    uGlow: { value: new THREE.Color(0xffc24a) },
    uDeform: { value: 0 },
    uDeformTex: { value: (() => {
      const t = new THREE.DataTexture(new Float32Array(DEFORM_SAMPLES * 3 * 4), DEFORM_SAMPLES, 3, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      return t;
    })() },
    uRoot: { value: new THREE.Matrix4() },
    uRootInv: { value: new THREE.Matrix4() },
    uViewInv: { value: new THREE.Matrix4() },
    uGrow: { value: new Float32Array(SLOT_COUNT).fill(1) },
    uThick: { value: 1 },
    uCharge: { value: 0 },
    uSweep: { value: -1 },
  };
}

/** 与着色器内 swimOffset 一致的 CPU 版本（世界单位）。 */
export function swimOffset(t: number, seconds: number, amount = 1, out = new THREE.Vector3()) {
  const amp = amount * (16 - 7 * t);
  const phase = seconds * 1.5 - t * 8.5;
  return out.set(amp * Math.sin(phase), amp * 0.18 * Math.sin(phase * 0.5 + 1.3), amp * 0.7 * Math.cos(phase));
}

export interface InkOptions {
  /** 游动相位：常数 t；'attr' 读几何属性 aSpineT；负数不随身体游动 */
  move: number | 'attr';
  /** 点亮归属：常数；'attr' 读几何属性 aPart（vec3，顶点或实例） */
  part: PartRef | 'attr';
}

export function applyInkGold(material: THREE.Material, uniforms: InkUniforms, opts: InkOptions) {
  const moveAttr = opts.move === 'attr';
  const partAttr = opts.part === 'attr';
  const moveUniform = { value: moveAttr ? 0 : (opts.move as number) };
  const partUniform = { value: new THREE.Vector3(...(partAttr ? [LIT_SLOT, 0, 1] : (opts.part as PartRef))) };
  material.onBeforeCompile = (shader: any) => {
    Object.assign(shader.uniforms, uniforms, { uMoveT: moveUniform, uPart: partUniform });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vPart;
uniform float uTime;
uniform float uSwim;
uniform float uDeform;
uniform sampler2D uDeformTex;
uniform mat4 uRoot;
uniform mat4 uRootInv;
uniform mat4 uViewInv;
uniform float uGrow[${SLOT_COUNT}];
uniform float uThick;
varying float vBodyT;
${moveAttr ? 'attribute float aSpineT;' : 'uniform float uMoveT;'}
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
// 按 t 线性插值两个相邻采样（texelFetch，不依赖浮点纹理过滤）
void deformAt(float t, out vec3 tr, out vec4 q, out vec3 rest) {
  float x = clamp(t, 0.0, 1.0) * ${DEFORM_SAMPLES - 1}.0;
  int i0 = int(floor(x));
  int i1 = min(i0 + 1, ${DEFORM_SAMPLES - 1});
  float f = x - float(i0);
  tr = mix(texelFetch(uDeformTex, ivec2(i0, 0), 0).xyz, texelFetch(uDeformTex, ivec2(i1, 0), 0).xyz, f);
  vec4 qa = texelFetch(uDeformTex, ivec2(i0, 1), 0), qb = texelFetch(uDeformTex, ivec2(i1, 1), 0);
  if (dot(qa, qb) < 0.0) qb = -qb;
  q = normalize(mix(qa, qb, f));
  rest = mix(texelFetch(uDeformTex, ivec2(i0, 2), 0).xyz, texelFetch(uDeformTex, ivec2(i1, 2), 0).xyz, f);
}
${partAttr ? 'attribute vec3 aPart;' : 'uniform vec3 uPart;'}
vec3 swimOffset(float t, float s) {
  float amp = uSwim * (16.0 - 7.0 * t);
  float phase = s * 1.5 - t * 8.5;
  return vec3(amp * sin(phase), amp * 0.18 * sin(phase * 0.5 + 1.3), amp * 0.7 * cos(phase));
}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vPart = ${partAttr ? 'aPart' : 'uPart'};`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  float mt = ${moveAttr ? 'aSpineT' : 'uMoveT'};
  // 生长：新部件从所接的脊柱点长出；沿飞行路径变形：每个点按其脊柱位置 t 取该处的刚体变换（龙根局部坐标）
  float grow = uGrow[int(vPart.x + 0.5)] * uThick;
  vBodyT = mt;
  if ((uDeform > 0.5 || abs(grow - 1.0) > 0.001) && mt >= 0.0) {
    vec3 tr; vec4 q; vec3 rest;
    deformAt(mt, tr, q, rest);
    vec3 local = (uRootInv * (uViewInv * mvPosition)).xyz;
    local = rest + (local - rest) * grow;
    if (uDeform > 0.5) {
      local = qrot(q, local) + tr;
      #ifndef FLAT_SHADED
      vec3 nl = normalize(mat3(uRootInv) * (mat3(uViewInv) * vNormal));
      vNormal = normalize(mat3(viewMatrix) * (mat3(uRoot) * qrot(q, nl)));
      #endif
    }
    mvPosition = viewMatrix * (uRoot * vec4(local, 1.0));
  }
  if (mt >= 0.0) mvPosition.xyz += (viewMatrix * vec4(swimOffset(mt, uTime), 0.0)).xyz;
  gl_Position = projectionMatrix * mvPosition;
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vPart;
varying float vBodyT;
uniform float uCharge;
uniform float uSweep;
uniform float uFill[${SLOT_COUNT}];
uniform float uFrom[${SLOT_COUNT}];
uniform float uFlash;
uniform float uHover;
uniform float uCurrent;
uniform float uTime;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uGlow;`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
{
  int slot = int(vPart.x + 0.5);
  float frac = vPart.y, span = vPart.z;
  float fill = uFill[slot];
  float lit = step(frac - 0.0005, fill);
  vec3 nrm = normalize(normal);
  float ndv = abs(dot(nrm, normalize(vViewPosition)));
  float edge = 1.0 - smoothstep(0.16, 0.5, ndv);
  float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  vec3 wash = mix(uPaper, uPaper * 0.86, clamp(1.0 - lum * 1.4, 0.0, 1.0) * 0.45);
  vec3 inkLook = mix(wash, uInk, edge * 0.9);
  // 一件对应多题时，下一件按已做的比例先描上一层淡金：每做一题都看得见变化
  float partial = (1.0 - lit) * clamp((fill - (frac - span)) / span, 0.0, 1.0);
  gl_FragColor.rgb = mix(inkLook, gl_FragColor.rgb, max(lit, partial * 0.6));
  float isSlot = float(slot);
  float isHover = 1.0 - step(0.5, abs(isSlot - uHover));
  float isCurrent = 1.0 - step(0.5, abs(isSlot - uCurrent));
  // 下一件：当前路径里紧挨着已点亮部分的那一件，金色轮廓呼吸
  float isNext = isCurrent * (1.0 - lit) * step(frac - span - 0.0005, fill);
  // 刚点亮：补播时新描金的那几件闪一下
  float isNew = lit * step(uFrom[slot] + 0.0005, frac);
  gl_FragColor.rgb += uGlow * isHover * (0.12 + 0.5 * edge);
  gl_FragColor.rgb += uGlow * isNext * (1.0 - isHover) * (0.45 + 0.55 * sin(uTime * 2.6)) * (0.25 + 0.6 * edge);
  gl_FragColor.rgb += uGlow * isNew * uFlash * (0.5 + 0.8 * edge);
  // 化形：蓄力时全身泛金、沿身体流动的微光；化形后一道光带从头扫到尾
  float shimmer = 0.5 + 0.5 * sin(vBodyT * 60.0 - uTime * 9.0);
  gl_FragColor.rgb += uGlow * uCharge * (0.22 + 0.55 * edge + 0.25 * shimmer);
  float sweep = uSweep > -0.5 ? exp(-pow((vBodyT - uSweep) / 0.045, 2.0)) : 0.0;
  gl_FragColor.rgb += vec3(1.0, 0.93, 0.7) * sweep * (0.55 + 0.7 * edge);
}`);
  };
  material.customProgramCacheKey = () => `ink-gold-${moveAttr ? 'ma' : 'mu'}-${partAttr ? 'pa' : 'pu'}`;
  material.needsUpdate = true;
  return { move: moveUniform, part: partUniform };
}

/** 生成按「件」分组的 PartRef：第 j 件（0 起）共 m 件 */
export const partRef = (slot: number, j: number, m: number): PartRef => [slot, (j + 1) / m, 1 / m];
