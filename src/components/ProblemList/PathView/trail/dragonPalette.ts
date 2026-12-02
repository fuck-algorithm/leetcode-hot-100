import * as THREE from 'three';

/**
 * 龙身配色：**单一暖金色系为主，只有鬃毛是朱红**。
 *
 * 之前侧腹是孔雀青（#167e7a）、背鳍是朱红（#a12624），
 * 结果在页面上读作"青条纹的蛇 + 两条红丝带"，完全不像一条龙。
 * 中国龙的经典配色是：金/琥珀底 + 深褐阴影 + 红色鬃毛，其余全部降饱和。
 */
export const dragonPalette = (completed: boolean) => ({
  skin: completed ? '#2d7a48' : '#b37417',
  scales: completed ? '#3aa15a' : '#dda01f',
  highlight: completed ? '#7fc87a' : '#f0c65a',
  belly: completed ? '#9cbd6a' : '#d9a24a',
  dark: completed ? '#123f36' : '#5e3410',
  // 侧腹：暖金的一个深色档（不再是孔雀青），用来做鳞片的疏密变化
  flank: completed ? '#1d6a5e' : '#a36b1a',
  flankLight: completed ? '#4aa98c' : '#c88f3a',
  // 鬃毛：朱红（这是唯一允许的强色，跟金色是经典搭配）
  mane: completed ? '#174f48' : '#8d1f22',
  maneLight: completed ? '#60a476' : '#c94a28',
  // 背鳍：深琥珀，不是朱红；太红会被读成"红丝带"
  fin: completed ? '#1f6b5e' : '#9a6116',
  finTip: completed ? '#6cb790' : '#d9a84a',
  claw: '#302229',
  horn: '#d6ad65',
  hornTip: '#62412e',
});

/** 连续径向配色：同一色相内的明度微变，侧腹略深一档。材质底色必须是白色。 */
export function dragonScalePigment(completed: boolean, flankWeight: number, seed: number) {
  const p = dragonPalette(completed);
  const weight = THREE.MathUtils.clamp(flankWeight, 0, 1);
  const variation = 0.5 + 0.5 * Math.sin(seed * 2.39996);
  const base = new THREE.Color(p.scales).lerp(new THREE.Color(p.highlight), variation * 0.22);
  // 侧腹只**压暗一档**，不换色相：换色相就成了花纹蛇
  base.lerp(new THREE.Color(p.flank), weight * 0.55);
  return base.multiplyScalar(0.9 + variation * 0.13);
}
