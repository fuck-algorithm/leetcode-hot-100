import * as THREE from 'three';

/**
 * 龙门：三间四柱三楼牌坊，与金龙同处一个三维场景、同一套光照。
 * 朱漆圆柱 + 金箍；梁枋施旋子彩画；檐下一排斗拱；黛绿琉璃瓦带瓦垄与瓦当；
 * 金色正脊两端卷草吻兽；明间蓝底金框匾额（日后刻目标公司）。
 * 局部原点在明间地面中心，+Y 向上，正面朝 +Z（朝观者）。
 */

/** 旋子彩画：两端箍头、中段枋心，青绿相间、金线勾边。 */
function paintedBeamTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 96;
  const g = c.getContext('2d')!;
  const teal = '#1f5d57', blue = '#1d3f6e', gold = '#d6ab4a', dark = '#14223a';
  g.fillStyle = teal; g.fillRect(0, 0, 1024, 96);
  // 上下金线
  g.fillStyle = gold; g.fillRect(0, 4, 1024, 5); g.fillRect(0, 87, 1024, 5);
  // 两端箍头
  for (const x0 of [0, 1024 - 90]) {
    g.fillStyle = blue; g.fillRect(x0 + 10, 12, 70, 72);
    g.strokeStyle = gold; g.lineWidth = 4; g.strokeRect(x0 + 10, 12, 70, 72);
    g.strokeRect(x0 + 24, 12, 42, 72);
  }
  // 找头：旋花（同心圆花瓣）
  for (const cx of [190, 1024 - 190]) {
    for (let r = 34; r > 6; r -= 9) {
      g.beginPath(); g.arc(cx, 48, r, 0, Math.PI * 2);
      g.fillStyle = r % 2 ? blue : teal; g.fill();
      g.strokeStyle = gold; g.lineWidth = 2.5; g.stroke();
    }
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      g.beginPath(); g.arc(cx + Math.cos(a) * 26, 48 + Math.sin(a) * 26, 7, 0, Math.PI * 2);
      g.fillStyle = gold; g.fill();
    }
  }
  // 枋心：中段长条，尖头，深蓝底金框，内饰卷云
  g.beginPath();
  g.moveTo(300, 48); g.lineTo(340, 14); g.lineTo(684, 14); g.lineTo(724, 48); g.lineTo(684, 82); g.lineTo(340, 82); g.closePath();
  g.fillStyle = dark; g.fill();
  g.strokeStyle = gold; g.lineWidth = 5; g.stroke();
  g.strokeStyle = gold; g.lineWidth = 2.5;
  for (let k = 0; k < 6; k++) {
    const x = 380 + k * 52;
    g.beginPath(); g.arc(x, 48, 12, Math.PI * 0.2, Math.PI * 1.7); g.stroke();
    g.beginPath(); g.arc(x + 14, 44, 6, Math.PI, Math.PI * 2.6); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 匾额上的目标：公司标识（图片或文字）+ 名称 */
export interface PlaqueContent {
  name: string;
  /** 已加载的标识图片（预置公司 SVG 或自定义上传图） */
  image?: CanvasImageSource | null;
  /** 没有图片时的文字/emoji 标识 */
  text?: string;
}

/** 匾额：蓝底，双重金框，四角回纹；左侧象牙圆章放目标公司标识，右侧金字公司名。 */
function plaqueCanvas() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 288;
  const g = c.getContext('2d')!;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const draw = (content?: PlaqueContent) => {
    g.clearRect(0, 0, 512, 288);
    const grd = g.createLinearGradient(0, 0, 0, 288);
    grd.addColorStop(0, '#22476f'); grd.addColorStop(1, '#162f4d');
    g.fillStyle = grd; g.fillRect(0, 0, 512, 288);
    g.strokeStyle = '#e0b85a';
    g.lineWidth = 14; g.strokeRect(7, 7, 498, 274);
    g.lineWidth = 3; g.strokeRect(30, 30, 452, 228);
    for (const [x, y, sx, sy] of [[30, 30, 1, 1], [482, 30, -1, 1], [30, 258, 1, -1], [482, 258, -1, -1]]) {
      g.beginPath();
      g.moveTo(x, y + sy * 34); g.lineTo(x + sx * 20, y + sy * 34); g.lineTo(x + sx * 20, y + sy * 14);
      g.lineTo(x + sx * 34, y + sy * 14); g.lineTo(x + sx * 34, y);
      g.stroke();
    }
    if (content) {
      // 象牙圆章 + 金圈
      const cx = 140, cy = 144, r = 74;
      g.fillStyle = '#f6ecd2';
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.lineWidth = 6; g.strokeStyle = '#e0b85a'; g.stroke();
      if (content.image) {
        const s = r * 1.25;
        g.drawImage(content.image, cx - s / 2, cy - s / 2, s, s);
      } else if (content.text) {
        g.fillStyle = '#22476f';
        g.font = `bold ${content.text.length > 2 ? 40 : 64}px "PingFang SC", "Noto Sans SC", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(content.text, cx, cy + 4);
      }
      // 金字公司名：按宽度自适应字号
      const name = content.name;
      let size = 76;
      g.font = `900 ${size}px "Songti SC", "Noto Serif SC", serif`;
      while (g.measureText(name).width > 230 && size > 28) { size -= 4; g.font = `900 ${size}px "Songti SC", "Noto Serif SC", serif`; }
      const tx = 345, ty = 148;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#5a3b0a';
      g.fillText(name, tx + 2, ty + 3);
      const gold = g.createLinearGradient(0, ty - size / 2, 0, ty + size / 2);
      gold.addColorStop(0, '#fff1c2'); gold.addColorStop(0.55, '#e8b44a'); gold.addColorStop(1, '#b97a1a');
      g.fillStyle = gold;
      g.fillText(name, tx, ty);
    }
    t.needsUpdate = true;
  };
  draw();
  return { texture: t, draw };
}

export function createDragonGate() {
  const root = new THREE.Group();
  root.name = 'dragon-gate';
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const textures: THREE.Texture[] = [];
  const m = (p: THREE.MeshPhysicalMaterialParameters) => { const x = new THREE.MeshPhysicalMaterial(p); materials.push(x); return x; };
  const beamTex = paintedBeamTexture(); textures.push(beamTex);
  const plaqueArt = plaqueCanvas(); const plaqueTex = plaqueArt.texture; textures.push(plaqueTex);
  const lacquer = m({ color: '#7a170d', roughness: 0.4, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.25 });
  const painted = m({ map: beamTex, roughness: 0.55, metalness: 0.05 });
  const tile = m({ color: '#24413b', roughness: 0.32, metalness: 0.25, clearcoat: 0.6, side: THREE.DoubleSide });
  const tileEnd = m({ color: '#2d5048', roughness: 0.3, metalness: 0.3, clearcoat: 0.6 });
  const gold = m({ color: '#c9973a', roughness: 0.26, metalness: 0.85, clearcoat: 0.4 });
  const bracketTeal = m({ color: '#2a6a62', roughness: 0.5, metalness: 0.1 });
  const bracketBlue = m({ color: '#24497a', roughness: 0.5, metalness: 0.1 });
  const plaque = m({ map: plaqueTex, roughness: 0.35, metalness: 0.15, clearcoat: 0.6 });

  const add = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z = 0) => {
    geometries.push(g);
    const o = new THREE.Mesh(g, mat);
    o.position.set(x, y, z);
    root.add(o);
    return o;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    geometries.push(g);
    const o = new THREE.Mesh(g, mat);
    o.position.set(x, y, z);
    root.add(o);
    return o;
  };
  /** 梁枋：正反两面施彩画，其余面为朱漆。BoxGeometry 面序 +x −x +y −y +z −z。 */
  const beam = (w: number, h: number, d: number, x: number, y: number) =>
    box(w, h, d, [lacquer, lacquer, lacquer, lacquer, painted, painted], x, y);

  /** 歇山屋面：四坡曲面、四角起翘、顺坡瓦垄，带厚度；檐口一排瓦当，正脊两端卷草吻。 */
  const roof = (halfW: number, halfD: number, rise: number, x: number, y: number) => {
    const NX = 96, NZ = 18, pos: number[] = [], idx: number[] = [];
    const surf = (u: number, v: number, lift: number) => {
      const ax = Math.abs(u), az = Math.abs(v);
      const slope = Math.max(ax * 0.35, az);
      let h = rise * (1 - Math.pow(slope, 0.8));
      h += rise * 0.55 * Math.pow(ax, 6) * (0.4 + 0.6 * az);
      if (lift === 0) h += rise * 0.028 * Math.abs(Math.sin(u * halfW / 3.4)) * (1 - ax * 0.5); // 瓦垄
      return [u * halfW * (1 + 0.06 * az), h + lift, v * halfD];
    };
    for (const lift of [0, -rise * 0.12]) {
      for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) pos.push(...surf(-1 + 2 * i / NX, -1 + 2 * j / NZ, lift));
    }
    const L = (NX + 1) * (NZ + 1);
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const a = i * (NZ + 1) + j, b = a + NZ + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
      idx.push(L + a, L + b, L + a + 1, L + b, L + b + 1, L + a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(g, tile, x, y);
    // 檐口瓦当：沿前檐一排小圆盘
    const disc = new THREE.CylinderGeometry(1.7, 1.7, 1.2, 12);
    disc.rotateX(Math.PI / 2);
    geometries.push(disc);
    const n = Math.floor(halfW * 2 / 6.8);
    const ends = new THREE.InstancedMesh(disc, tileEnd, n);
    const mm = new THREE.Matrix4();
    for (let k = 0; k < n; k++) {
      const u = -0.96 + (k / (n - 1)) * 1.92;
      const [px, py, pz] = surf(u, 1, 0);
      mm.makeTranslation(x + px, y + py - 0.8, pz + 0.6);
      ends.setMatrixAt(k, mm);
    }
    root.add(ends);
    // 正脊
    // 正脊压在屋面上（底部嵌进瓦面），仰视时不会和屋面之间透出天空
    box(halfW * 1.1, rise * 0.3, halfD * 0.5, tileEnd, x, y + rise * 0.9);
    box(halfW * 1.12, rise * 0.12, halfD * 0.52, gold, x, y + rise * 1.08);
    // 两端卷草吻：一段向内卷的金色弧
    for (const s of [-1, 1]) {
      // 吻兽坐在正脊端头上：弧的下端接脊，向内卷起
      const r = rise * 0.13;
      const curl = new THREE.TorusGeometry(r, rise * 0.05, 8, 20, Math.PI * 1.3);
      const o = add(curl, gold, x + s * halfW * 0.5, y + rise * 1.14 + r * 0.55);
      o.rotation.z = s > 0 ? -0.2 : Math.PI + 0.2;
      o.scale.x = s;
    }
  };

  /** 檐下斗拱：一排「斗—栱—斗」的小构件，青绿相间。 */
  const brackets = (x0: number, x1: number, y: number) => {
    const n = Math.max(3, Math.round((x1 - x0) / 15));
    const dou = new THREE.BoxGeometry(5, 4, 6);
    const gong = new THREE.BoxGeometry(13, 2.6, 5);
    geometries.push(dou, gong);
    const lower = new THREE.InstancedMesh(dou, gold, n);
    const arm = new THREE.InstancedMesh(gong, bracketTeal, n);
    const upper = new THREE.InstancedMesh(dou, bracketBlue, n * 2);
    const mm = new THREE.Matrix4();
    for (let k = 0; k < n; k++) {
      const x = x0 + (k + 0.5) * (x1 - x0) / n;
      lower.setMatrixAt(k, mm.makeTranslation(x, y + 2, 4));
      arm.setMatrixAt(k, mm.makeTranslation(x, y + 5.3, 4));
      upper.setMatrixAt(k * 2, mm.makeTranslation(x - 4.5, y + 8.5, 4));
      upper.setMatrixAt(k * 2 + 1, mm.makeTranslation(x + 4.5, y + 8.5, 4));
    }
    root.add(lower, arm, upper);
  };

  /** 雀替：柱与额枋交角处的弧形托木，金边朱底。 */
  const queti = (x: number, y: number, dir: 1 | -1) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.lineTo(22, 0);
    shape.quadraticCurveTo(14, -3, 9, -9);
    shape.quadraticCurveTo(4, -14, 0, -20);
    shape.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: true, bevelSize: 0.8, bevelThickness: 0.8, bevelSegments: 2 });
    g.translate(0, 0, -2.5);
    const o = add(g, gold, x, y);
    o.scale.x = dir;
  };

  // 四柱：朱漆圆柱，柱头金箍
  const cols = [-178, -86, 86, 178];
  cols.forEach(cx => {
    const h = Math.abs(cx) > 120 ? 190 : 240;
    add(new THREE.CylinderGeometry(9, 9.4, h, 28), lacquer, cx, h / 2);
    add(new THREE.CylinderGeometry(10, 10, 4, 28), gold, cx, h - 34);
    add(new THREE.CylinderGeometry(10, 10, 2, 28), gold, cx, h - 40);
  });

  // 明间：小额枋（彩画）—由额垫板—大额枋（彩画）—平板枋—斗拱—主楼
  beam(196, 12, 14, 0, 192);
  box(196, 6, 10, lacquer, 0, 201);
  beam(196, 18, 16, 0, 213);
  box(204, 5, 20, gold, 0, 224.5);
  brackets(-96, 96, 227);
  box(206, 6, 24, lacquer, 0, 242);
  roof(124, 34, 44, 0, 248);
  // 匾额：挂在小额枋下
  const plaqueMesh = box(64, 40, 4, plaque, 0, 165, 9);
  plaqueMesh.name = 'goal-plaque';
  box(68, 44, 3, gold, 0, 165, 7);
  // 雀替
  queti(-86 + 9, 186, 1); queti(86 - 9, 186, -1);

  // 次间
  for (const s of [-1, 1]) {
    const cx = s * 132;
    beam(96, 10, 12, cx, 150);
    beam(96, 14, 14, cx, 166);
    box(100, 4, 16, gold, cx, 175);
    brackets(cx - 46, cx + 46, 177);
    box(102, 5, 20, lacquer, cx, 190);
    roof(60, 28, 30, cx, 194);
    queti(s * (178 - 9), 145, s > 0 ? -1 : 1);
  }
  // 额垫板上一排 14 个宝珠槽：每条路径完成嵌一颗，集齐龙门开启
  const gemOn = m({ color: '#ffd77a', roughness: 0.12, metalness: 0.3, clearcoat: 1, emissive: new THREE.Color('#ffae2e'), emissiveIntensity: 0.9 });
  const gemOff = m({ color: '#3a2a1c', roughness: 0.7, metalness: 0.2 });
  const gemGeo = new THREE.SphereGeometry(3.2, 20, 14);
  const ringGeo = new THREE.TorusGeometry(3.8, 0.8, 8, 20);
  const gems = Array.from({ length: 14 }, (_, i) => {
    // 两侧次楼屋面会遮住门楣两端，宝珠只排在明间可见的一段
    const x = -63 + i * (126 / 13);
    add(ringGeo, gold, x, 201, 5.4);
    return add(gemGeo, gemOff, x, 201, 5);
  });
  root.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = false; o.receiveShadow = false; } });

  return {
    root,
    /** 匾额中心（局部坐标），日后放目标公司标识。 */
    plaqueCenter: new THREE.Vector3(0, 165, 12),
    /** 匾额网格（拾取：点匾额修改飞升目标） */
    plaqueMesh,
    /** 在匾额上写目标公司；不传则为空匾 */
    setPlaque: plaqueArt.draw,
    /** 全部完成：匾额泛金光 */
    setPlaqueGlow: (on: boolean) => { plaque.emissive.set(on ? '#ffb53a' : '#000000'); plaque.emissiveIntensity = on ? 0.08 : 0; },
    /** 已集齐的宝珠数 */
    setGems: (n: number) => gems.forEach((g, i) => { g.material = i < n ? gemOn : gemOff; }),
    /** 宝珠网格（嵌珠动画用） */
    gems,
    /** 已嵌宝珠的额外亮度（飞升时依次闪烁） */
    setGemGlow: (v: number) => { gemOn.emissiveIntensity = 0.9 + v; },
    dispose: () => {
      root.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
      geometries.forEach(g => g.dispose());
      materials.forEach(x => x.dispose());
      textures.forEach(t => t.dispose());
    },
  };
}
