import React from 'react';

/**
 * 中国龙的爪（SVG，侧向）
 *
 * 造型分三块：**前臂** / **掌（楔形肉块）** / **四根弯曲的趾**，
 * 每根趾分三节（近节、中节、末节），末节前端长出深色钩爪。
 *
 * 上一版失败的原因：每一节都画成带粗描边的"独立胶囊"，关节又叠好几个
 * 圆球，零件互相穿插，看起来像一堆砖。这一版的核心做法：
 *   - 每根趾画成**一条连续的、宽度渐变的弯带**，只在整体外轮廓描边
 *   - 关节处**不放圆球**，改用一道短弧（骨节沟）
 *   - 爪是黑褐色的弯钩，从末节尖端延伸出去
 */
interface Props {
  x: number;
  y: number;
  dir: 1 | -1;
  /** 绝对旋转角（度）；给了就不受 dir 影响 */
  angle?: number;
  scale?: number;
  completed: boolean;
}

interface Pt { x: number; y: number }

const rad = (d: number) => (d * Math.PI) / 180;
const step = (a: Pt, deg: number, len: number): Pt => ({
  x: a.x + Math.cos(rad(deg)) * len,
  y: a.y + Math.sin(rad(deg)) * len,
});
const f = (n: number) => Math.round(n * 10) / 10;

/** 一条宽度渐变的弯带：两侧各偏移宽度的一半，拼成闭合路径 */
const limb = (pts: Pt[], w: number[], bulge = 0.1): string => {
  const n = pts.length;
  const side = (sign: 1 | -1): string[] => {
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const half = (w[i] / 2) * (i === 0 || i === n - 1 ? 1 : 1 + bulge);
      out.push(`${f(pts[i].x - (dy / len) * half * sign)} ${f(pts[i].y + (dx / len) * half * sign)}`);
    }
    return out;
  };
  const a = side(1);
  const b = side(-1).reverse();
  return `M ${a.join(' L ')} L ${b.join(' L ')} Z`;
};

/** 弯带内侧一条偏移线（用来画受光/暗面） */
const limbLine = (pts: Pt[], w: number[], ratio: number): string => {
  const n = pts.length;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const off = w[i] * ratio;
    out.push(`${f(pts[i].x - (dy / len) * off)} ${f(pts[i].y + (dx / len) * off)}`);
  }
  return `M ${out.join(' L ')}`;
};

/** 钩爪：从 root 沿 deg 伸出 len，同时向 +y 侧内勾 curl 度 */
const talon = (root: Pt, deg: number, len: number, halfW: number, curl: number) => {
  const a1 = deg + curl * 0.5;
  const mid = step(root, a1, len * 0.6);
  const tip = step(root, deg + curl, len);
  const side = (ang: number, w: number): Pt => ({
    x: root.x - Math.sin(rad(ang)) * w,
    y: root.y + Math.cos(rad(ang)) * w,
  });
  const oA = side(deg, halfW);
  const iA = side(deg, -halfW);
  const oB = side(a1, halfW * 0.6);
  const iB = side(a1, -halfW * 0.2);
  return {
    body:
      `M ${f(oA.x)} ${f(oA.y)} ` +
      `Q ${f(oB.x)} ${f(oB.y)} ${f(mid.x + halfW * 0.25)} ${f(mid.y)} ` +
      `Q ${f(mid.x)} ${f(mid.y + halfW * 0.25)} ${f(tip.x)} ${f(tip.y)} ` +
      `Q ${f(mid.x - halfW * 0.25)} ${f(mid.y - halfW * 0.15)} ${f(iB.x)} ${f(iB.y)} ` +
      `Q ${f(iA.x)} ${f(iA.y)} ${f(root.x)} ${f(root.y)} ` +
      `Q ${f(oA.x)} ${f(oA.y)} ${f(oA.x)} ${f(oA.y)} Z`,
    shine:
      `M ${f(oA.x * 0.6 + root.x * 0.4)} ${f(oA.y * 0.6 + root.y * 0.4)} ` +
      `Q ${f(oB.x * 0.8 + root.x * 0.2)} ${f(oB.y * 0.8 + root.y * 0.2)} ${f(mid.x + halfW * 0.25)} ${f(mid.y - halfW * 0.1)}`,
  };
};

interface ToeSpec {
  a0: number;
  a1: number;
  a2: number;
  a3: number;
  l1: number;
  l2: number;
  l3: number;
  w1: number;
  w2: number;
  w3: number;
  talL: number;
  talCurl: number;
  talW: number;
}

// 每趾都向内弯曲（angle 逐节递减/递增），这样四趾合拢成一个抓握弧
const TOES: ToeSpec[] = [
  { a0: -104, a1: -112, a2: -120, a3: -128, l1: 13, l2: 10, l3: 7, w1: 12, w2: 9.5, w3: 6.8, talL: 15, talCurl: 46, talW: 3.6 },
  { a0: -36, a1: -22, a2: -10, a3: 0, l1: 18, l2: 14, l3: 10, w1: 13.5, w2: 10.5, w3: 7.4, talL: 19, talCurl: 38, talW: 4.2 },
  { a0: 2, a1: 14, a2: 26, a3: 36, l1: 19, l2: 15, l3: 10, w1: 14, w2: 11, w3: 7.8, talL: 20, talCurl: 36, talW: 4.4 },
  { a0: 40, a1: 52, a2: 64, a3: 74, l1: 16, l2: 12, l3: 8, w1: 12.5, w2: 9.8, w3: 6.9, talL: 16, talCurl: 38, talW: 3.8 },
];

export const DragonClaw: React.FC<Props> = ({ x, y, dir, angle, scale = 1, completed }) => {
  const cf = completed ? '#86d94b' : '#dcae2f';
  const cd = completed ? '#3f7f0e' : '#8a5c10';
  const edge = completed ? '#2b6208' : '#5b3c06';
  const tal1 = completed ? '#3a542c' : '#3d2a0b';
  const tal2 = completed ? '#8cb865' : '#8a6320';
  const hl = completed ? '#d4f7ab' : '#ffeaa4';

  const wrist: Pt = { x: 0, y: 0 };
  const palm: Pt = { x: 22, y: 4 };

  const palmD =
    `M ${wrist.x - 9} ${wrist.y - 8} ` +
    `C ${wrist.x + 1} -12 ${palm.x + 1} -11 ${palm.x + 9} -5 ` +
    `C ${palm.x + 14} 0 ${palm.x + 13} 9 ${palm.x + 8} 14 ` +
    `C ${palm.x + 1} 19 ${wrist.x - 3} 17 ${wrist.x - 9} 13 Z`;

  const toes = TOES.map((t, i) => {
    const p0 = step(palm, t.a0, 3.5);
    const p1 = step(p0, t.a1, t.l1);
    const p2 = step(p1, t.a2, t.l2);
    const p3 = step(p2, t.a3, t.l3);
    const tal = talon(p3, t.a3, t.talL, t.talW, t.talCurl);
    return { ...t, i, pts: [p0, p1, p2, p3], widths: [t.w1, t.w2, t.w3, t.w3 * 0.76], tal };
  });

  const rotate = angle !== undefined ? angle : dir * 16;
  const sx = angle !== undefined ? 1 : dir;

  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rotate}) scale(${sx * scale} ${scale})`}
      className={`dragon-claw${completed ? ' is-completed' : ''}`}
    >
      <ellipse cx={palm.x + 8} cy={palm.y + 28} rx={30} ry={9} className="dragon-claw-shadow" />

      {/* 前臂 */}
      <path
        d={limb([{ x: -34, y: -12 }, { x: -22, y: -8 }, { x: wrist.x - 8, y: -3 }, { x: wrist.x - 4, y: 2 }], [15, 14.5, 14, 13])}
        fill={cf}
      />
      <path d="M -36 -19 Q -20 -18 -8 -11" fill="none" stroke={edge} strokeWidth="1.6" opacity="0.45" strokeLinecap="round" />
      <path d="M -32 -14 Q -18 -12 -6 -6" fill="none" stroke={hl} strokeWidth="4" opacity="0.45" strokeLinecap="round" />
      {/* 前臂上的鳞：三道顺着臂的窄瓦（不是横向的沟） */}
      {[0, 1, 2].map(i => (
        <path
          key={`as-${i}`}
          d={`M ${-30 + i * 8} -16 Q ${-24 + i * 8} -12 ${-18 + i * 8} -7`}
          fill="none"
          stroke={cd}
          strokeWidth="1.4"
          opacity="0.4"
          strokeLinecap="round"
        />
      ))}

      {/* 掌 */}
      <path d={palmD} fill={cf} stroke={edge} strokeWidth="1.6" strokeOpacity="0.5" />
      <path
        d={`M ${wrist.x - 4} -10 C ${wrist.x + 6} -12 ${palm.x + 2} -10 ${palm.x + 10} -4 C ${palm.x + 4} -8 ${wrist.x + 2} -6 ${wrist.x - 4} -10 Z`}
        fill={hl}
        opacity="0.5"
      />
      <path
        d={`M ${palm.x + 12} 16 C ${palm.x + 4} 23 ${wrist.x - 2} 21 ${wrist.x - 8} 16 C ${palm.x} 19 ${palm.x + 8} 19 ${palm.x + 12} 16 Z`}
        fill={cd}
        opacity="0.6"
      />

      {/* 趾 */}
      {toes.map(t => (
        <g key={`toe-${t.i}`}>
          <path d={limb(t.pts, t.widths)} fill={cf} stroke={edge} strokeWidth="1.5" strokeOpacity="0.5" strokeLinejoin="round" />
          <path d={limbLine(t.pts, t.widths, -0.26)} fill="none" stroke={cd} strokeWidth={f(t.w3 * 0.32)} opacity="0.5" strokeLinecap="round" />
          <path d={limbLine(t.pts, t.widths, 0.22)} fill="none" stroke={hl} strokeWidth={f(t.w3 * 0.3)} opacity="0.55" strokeLinecap="round" />
          {/* 关节：只在趾腹侧一道很淡的短弧（不横穿趾背），像有肉的指节 */}
          {[1, 2].map(k => {
            const p = t.pts[k];
            const ang = k === 1 ? t.a1 : t.a2;
            const nx = -Math.sin(rad(ang));
            const ny = Math.cos(rad(ang));
            const w = (k === 1 ? t.widths[1] : t.widths[2]) * 0.85;
            return (
              <path
                key={`kn-${k}`}
                d={`M ${f(p.x + nx * w)} ${f(p.y + ny * w)} Q ${f(p.x + 1)} ${f(p.y + 1)} ${f(p.x + nx * 0.2)} ${f(p.y + ny * 0.2)}`}
                fill="none"
                stroke={edge}
                strokeWidth="1.6"
                opacity="0.22"
                strokeLinecap="round"
              />
            );
          })}
          {/* 指尖肉垫：把爪根埋进去（柔和小圆，不要深色大块） */}
          <ellipse cx={t.pts[3].x} cy={t.pts[3].y} rx={t.w3 * 0.5} ry={t.w3 * 0.44} fill={cd} opacity="0.45" />
          <path d={t.tal.body} fill={tal1} stroke={edge} strokeWidth="1.1" strokeOpacity="0.5" />
          <path d={t.tal.shine} fill="none" stroke={tal2} strokeWidth="2" opacity="0.75" strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
};

export default DragonClaw;
