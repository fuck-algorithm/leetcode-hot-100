import * as THREE from 'three';

/**
 * 龙身配色：**暖金主调 + 深褐骨影 + 朱红鬃毛**，再用少量象牙、铜、玉青做点缀。
 *
 * 之前整条龙（皮肤/鳞/角/吻）几乎是同一个金黄，于是像一尊"上了单色底漆的泥模"。
 * 这一版把金色拆成完整的明度/色相阶梯：
 *   - 头冠/背脊：深琥珀（受光少）
 *   - 面颊/吻部：蜂蜜金（暖、亮）
 *   - 喉部/下颌：浅奶油金
 *   - 侧腹：赤铜色（只压暗偏红，不换青绿色相，避免变成"花蛇"）
 *   - 角：象牙骨色 → 深褐角尖
 *   - 鬃毛/龙须：深朱红 → 橙红发梢
 * 颜色不是随机噪声，而是按身体部位分区，因此读起来是"一条上了色的龙"。
 */
export const dragonPalette = (completed: boolean) => ({
  // ---- 皮肤：由深到浅四级 ----
  // 明度整体收一档、少一点荧光黄：原来的 #e8a83c/#d9983a 在强主光下会
  // 直接亮成奶油色（"油炸"感），这里换深一阶的赭金/琥珀，受光后才进亮部。
  skin: completed ? '#2d7a48' : '#9a560c',
  skinLight: completed ? '#79c07a' : '#d99a33',
  skinDeep: completed ? '#123f36' : '#542c06',
  skinMuzzle: completed ? '#8fcf8a' : '#c98a31',
  skinThroat: completed ? '#cfe0a0' : '#d2a054',
  // ---- 鳞片：高饱和金 + 更亮的受光色阶 ----
  scales: completed ? '#3aa15a' : '#cf860c',
  scalesLight: completed ? '#8edb8f' : '#f0b23c',
  scaleEdge: completed ? '#1c5537' : '#6a3c0a',
  highlight: completed ? '#a8e88a' : '#e8b552',
  belly: completed ? '#9cbd6a' : '#c8903c',
  bellyLight: completed ? '#cfe0a0' : '#e0bd7c',
  dark: completed ? '#0f352e' : '#3a2105',
  // 侧腹：只压暗/偏红一档，不换色相
  flank: completed ? '#1d6a5e' : '#8a4e0e',
  flankLight: completed ? '#4aa98c' : '#b47c2d',
  // ---- 鬃毛：深朱红 → 橙红发梢 ----
  mane: completed ? '#174f48' : '#8d1f22',
  maneLight: completed ? '#3f8a63' : '#c94a28',
  maneTip: completed ? '#8ed0a0' : '#e8863a',
  // ---- 背鳍/尾鳍：深琥珀 → 亮金 ----
  fin: completed ? '#1f6b5e' : '#9a6116',
  finTip: completed ? '#7fc79c' : '#ddb04c',
  // ---- 背脊火焰鬃：朱褐 → 橙 → 金梢 ----
  crest: completed ? '#245a45' : '#8e3d14',
  crestLight: completed ? '#4f9a74' : '#d0671e',
  crestTip: completed ? '#a7dca1' : '#f4c75e',
  // ---- 眼睛：暗金巩膜 + 琥珀虹膜 + 深褐眶环（不是纯黑玻璃珠） ----
  sclera: completed ? '#7f9e55' : '#c4913a',
  limbal: completed ? '#17342a' : '#26170b',
  // ---- 爪尖：深青铜根 → 象牙金梢 ----
  talon: completed ? '#22463a' : '#4a2e18',
  talonTip: completed ? '#d8e3b6' : '#e6d1a0',
  // ---- 角、牙、点睛 ----
  claw: '#302229',
  horn: completed ? '#e6ddb8' : '#e3d0a0',       // 象牙骨色
  hornBase: completed ? '#a8ae83' : '#c8a96c',   // 角根偏暖
  hornTip: completed ? '#33503f' : '#5a3a22',    // 角尖深褐
  tooth: '#f0e2c0',
  jade: completed ? '#2f6b46' : '#4f6f4a',       // 耳内/斑点上的玉青点缀
  jadeLight: completed ? '#8ac07d' : '#7d9a60',
  iris: completed ? '#ffd24a' : '#ffb31e',
  oral: '#1d1114',
  gum: '#a33038',
  tongue: completed ? '#b9c98f' : '#d97b7d',
  // ---- 鼻黏膜：湿润的浅肉色，鼻孔内壁不再是两个黑洞 ----
  mucosa: completed ? '#9aa98b' : '#eb9d8c',
  // ---- 云纹：象牙白偏暖，叠在肩背、颈部形成浮雕云肩 ----
  cloud: completed ? '#e6ecd2' : '#f4e6c0',
});

const smooth = (x: number, min: number, max: number) => {
  const t = THREE.MathUtils.clamp((x - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * 皮肤分区配色。坐标是龙头局部坐标（+Z 朝吻端，+Y 朝头顶）。
 * 用部位权重而不是纯随机色斑，保证颜色读得懂：冠深、颊暖、吻亮、喉白。
 */
export function dragonSkinPigment(completed: boolean, x: number, y: number, z: number) {
  const p = dragonPalette(completed);
  const c = new THREE.Color(p.skin);
  // 冠部/后脑：深琥珀
  const crown = smooth(y, 0.45, 1.45) * smooth(z, 1.0, -0.6);
  c.lerp(new THREE.Color(p.skinDeep), crown * 0.62);
  // 喉部/下颌底面：浅奶油金
  const throat = smooth(y, 0.1, -0.5);
  c.lerp(new THREE.Color(p.skinThroat), throat * 0.45);
  // 吻部前端：蜂蜜金（最受光、最暖）
  const muzzle = smooth(z, 1.05, 1.9) * smooth(y, -0.25, 0.3);
  c.lerp(new THREE.Color(p.skinMuzzle), muzzle * 0.5);
  // 面颊：亮金里带一点赤铜，避免整张脸一个色
  const cheek = smooth(Math.abs(x), 0.35, 0.95) * smooth(y, -0.2, 0.55) * smooth(z, 1.2, 0.0);
  c.lerp(new THREE.Color(p.skinLight), cheek * 0.18);
  c.lerp(new THREE.Color(p.flankLight), cheek * 0.22);
  // 细碎斑驳：两层正弦错频，给皮肤一点天然色差（很轻，避免花斑）
  const mottle = Math.sin(x * 5.3 + Math.sin(z * 4.1)) * Math.sin(y * 7.9 + z * 3.3);
  c.offsetHSL(mottle * 0.006, mottle * 0.03, mottle * 0.028);
  // 眼窝周围：赤铜色晕染 + 深色眶缘，让眼睛"嵌"进去。
  // 中心必须落在眼窝开口（z≈0.42）而不是眼球球心后面（z≈0.66），
  // 否则暗环画在脸上、眼睛反而浮在亮面里。
  // 暗环不能太宽太深：一圈宽黑晕在大眼近景里读成"熊猫眼"，
  // 只保留眼窝最深处的一小圈，外侧交给眼睑自身的阴影。
  for (const s of [-1, 1]) {
    const eye = Math.hypot(x - s * 0.66, y - 0.66, z - 0.42);
    const ring = smooth(eye, 0.42, 0.22);
    if (ring > 0) c.lerp(new THREE.Color(p.flank), ring * 0.3);
    const socket = smooth(eye, 0.26, 0.1);
    if (socket > 0) c.lerp(new THREE.Color(p.dark), socket * 0.4);
    // 鼻孔沿：一点暗红
    const nose = Math.hypot(x - s * 0.34, y - 0.19, z - 1.86);
    const noseRing = smooth(nose, 0.2, 0.06);
    if (noseRing > 0) c.lerp(new THREE.Color(p.mane), noseRing * 0.3);
    // 颊窝：眼下方、颧骨后侧一块凹面，压暗后颊部不再是鼓胀的肉球
    const cheek = Math.hypot(x - s * 0.86, y - 0.08, z * 0.55 - 0.32);
    const hollow = smooth(cheek, 0.34, 0.1);
    if (hollow > 0) c.lerp(new THREE.Color(p.skinDeep), hollow * 0.34);
  }
  // 颌底/喉前的结构性阴影：没有实时阴影时靠顶点色把下颌压进脖子，
  // 否则整张脸被主光摊平成一枚发亮的"面饼"。
  const underJaw = smooth(y, -0.12, -0.42) * smooth(z, 1.5, 0.7);
  if (underJaw > 0) c.lerp(new THREE.Color(p.skinDeep), underJaw * 0.3);
  return c;
}

/**
 * 龙身皮肤沿截面配色。toward ∈ [0,1] 表示从背脊(0)到腹部(1)的位置，
 * along 是沿身长的归一化参数。背脊再压一道"棘背纹"，让蛇一样的光滑身子有结构。
 * 底色必须是白色材质 + vertexColors。
 */
export function dragonBodySkinPigment(completed: boolean, toward: number, along: number, flankAmount: number) {
  const p = dragonPalette(completed);
  // 背脊只用"暗金"而不是近黑深褐：鳞片之间露出的底肤如果太黑，
  // 一深一浅的横纹就排成脊椎骨/肋骨。
  const dorsal = new THREE.Color(p.scales).lerp(new THREE.Color(p.skinDeep), 0.45);
  const belly = new THREE.Color(p.skinLight);
  const flank = new THREE.Color(p.flank);
  const c = dorsal.clone().lerp(belly, 0.18 + toward * 0.7);
  c.lerp(flank, flankAmount * 0.18);
  // 背脊正中一道很轻的纵向压痕（对应脊骨），不压成深沟
  const ridge = Math.pow(Math.max(0, 1 - toward * 3.2), 1.6);
  c.lerp(new THREE.Color(p.dark), ridge * 0.16);
  // 沿身长缓慢的鳞区块明暗（不是条纹，是各段受光不同）
  c.multiplyScalar(0.94 + 0.06 * Math.sin(along * 18.5 + toward * 3.2));
  return c;
}

/**
 * 龙身鳞片配色：**连续色带**，不是逐片随机。
 *
 * 上一版每片鳞随机取色（还掺玉青/朱红），远看就成了"骨节上一排黑眼睛"——
 * 一串高反差斑点在蛇形身体上，视觉上直接读成蜈蚣/脊椎骨。
 * 龙身鳞的差异应该只在明度上微振，色相沿体表连续过渡：
 * 背脊深琥珀 → 侧腹赤铜 → 腹面浅金。
 */
export function dragonBodyScalePigment(completed: boolean, toward: number, seed: number, along = 1) {
  const p = dragonPalette(completed);
  // toward: 0 = 背脊, 1 = 腹面
  const t = THREE.MathUtils.clamp(toward, 0, 1);
  // 鳞缝底下的皮肤：之前背脊把 skinDeep 直接压到腹面上，鳞与鳞之间的
  // 缝隙是一条条深褐沟——远看就是"脊椎骨/蜈蚣节"。现在缝底色统一抬到
  // 暗金一档，最深只比鳞片暗一点点，读成"鳞片叠在金色底皮上"。
  const seam = new THREE.Color(p.scales).lerp(new THREE.Color(p.skinDeep), 0.5);
  const base = seam.clone().lerp(new THREE.Color(p.flank), 0.12 + (1 - t) * 0.18);
  base.lerp(new THREE.Color(p.scalesLight), 0.12 + 0.28 * t);
  // 靠近尾梢（along 小）整体提亮、向奶油金偏：尾段鳞甲比躯干浅一档，
  // 整条龙从尾到颈有自然的明度渐变，不是同一条色带铺到底。
  const tip = Math.pow(Math.max(0, 1 - along), 2.2);
  if (tip > 0) base.lerp(new THREE.Color(p.bellyLight), tip * 0.3);
  // 背脊中线一排脊鳞再压一档暗金并偏暖，让背脊有"中轴"
  const ridge = Math.pow(Math.max(0, 1 - t * 6), 2);
  if (ridge > 0) base.lerp(new THREE.Color(p.crest), ridge * 0.22);
  // 只做很轻的明度呼吸，避免高频斑点
  base.multiplyScalar(0.94 + 0.06 * Math.sin(seed * 1.7 + seed * 0.13));
  return base;
}

/** 连续径向配色：同一色相内的明度微变，侧腹略深一档。材质底色必须是白色。 */
export function dragonScalePigment(completed: boolean, flankWeight: number, seed: number) {
  const p = dragonPalette(completed);
  const weight = THREE.MathUtils.clamp(flankWeight, 0, 1);
  const variation = 0.5 + 0.5 * Math.sin(seed * 2.39996);
  const variation2 = 0.5 + 0.5 * Math.sin(seed * 1.117 + 1.7);
  const base = new THREE.Color(p.scales).lerp(new THREE.Color(p.scalesLight), 0.1 + variation * 0.5);
  // 侧腹/冠部只**压暗偏红一档**，不换色相：换色相就成了花纹蛇
  base.lerp(new THREE.Color(p.flank), weight * (0.4 + variation2 * 0.24));
  base.lerp(new THREE.Color(p.skinDeep), weight * 0.24);
  // 少量鳞片带一点玉青包浆、个别鳞片偏赤金，形成金/铜/玉的碎色而不成条纹。
  // 玉青/赤金的权重比之前再提一档：头部近看才有"金甲上嵌玉、嵌赤铜"的层次。
  if (variation2 > 0.72) base.lerp(new THREE.Color(p.jade), 0.26);
  else if (variation2 < 0.14) base.lerp(new THREE.Color(p.mane), 0.14);
  // 高光鳞：极少数鳞片边缘浮出一点亮金，打破整片同色的平淡
  if (variation > 0.93 && weight < 0.5) base.lerp(new THREE.Color(p.highlight), 0.18);
  // 每片鳞的色相轻微游移（琥珀 ↔ 橄榄金），比纯明度变化更像真鳞
  base.offsetHSL((variation2 - 0.5) * 0.032, 0, 0);
  return base.multiplyScalar(0.84 + variation * 0.28);
}

/**
 * 单枚鳞片的顶点色：中心亮、边缘暗，叠在实例色上就形成"中间受光、
 * 边缘压暗"的浮雕感，而不是一片同色的塑料瓦。
 * 返回的是乘数色，材质底色必须为白。
 */
export function dragonScaleVertexColor(completed: boolean, ring: number) {
  const p = dragonPalette(completed);
  // ring: 0 = 鳞心, 1..3 = 由内到外的环
  const edge = THREE.MathUtils.clamp(ring / 3, 0, 1);
  const c = new THREE.Color('#ffffff');
  // 鳞缘压暗要**克制**：之前 0.14 + edge*0.52 到最外圈会压掉近一半亮度，
  // 一片片叠起来后整体读成深褐铠甲、缝隙全黑，远看像蜈蚣节。
  // 现在只压 0.5 档：鳞心亮、鳞缘略收，仍能看出瓦片边界，但不成黑缝。
  c.lerp(new THREE.Color(p.scaleEdge), 0.06 + edge * 0.3);
  c.multiplyScalar(1.01 - edge * 0.06);
  return c;
}
