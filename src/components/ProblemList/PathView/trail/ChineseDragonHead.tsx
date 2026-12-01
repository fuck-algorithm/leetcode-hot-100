import React, { useId } from 'react';

/**
 * 中国龙首（侧面像，矢量）
 *
 * 只画**一眼就能认出是龙**的四组特征，其余细节都为这四组服务：
 *   1. 鹿角 —— 从颅后扬起、明显分叉的粗骨角（不是树枝）
 *   2. 狮鬃 —— 颌后一片逆着风向后翻的火焰状鬃毛
 *   3. 怒目 —— 眉骨高高隆起并压住眼睛，眼小而斜、竖瞳
 *   4. 张口 —— 上下颌明显张开、吻端上翘、露出两根长獠牙 + 长须
 *
 * 骨相比例（取门神/九龙壁的经典侧像）：
 *   吻端短而宽、鼻梁高隆、额穹隆起、颧骨外扩、下颌沉重下垂
 *
 * 绘制顺序：颈 → 鬃 → 远角 → 近角 → 上颌 → 口腔 → 舌 → 下牙 → 下颌 → 上牙 → 上唇
 */
interface Props {
  width: number;
  height: number;
  completed: boolean;
}

const W = 440;
const H = 440;

interface Pt { x: number; y: number }

const bez3 = (p0: Pt, c1: Pt, c2: Pt, p3: Pt, t: number): Pt => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p3.y,
  };
};

/** 粗细渐变的带状笔触：角、须、鬃都用它 */
const taper = (p0: Pt, c1: Pt, c2: Pt, p3: Pt, w0: number, w1: number, steps = 18): string => {
  const L: string[] = [];
  const R: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = bez3(p0, c1, c2, p3, t);
    const q = bez3(p0, c1, c2, p3, Math.min(1, t + 0.02));
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const w = (w0 + (w1 - w0) * t) * 0.5;
    L.push(`${Math.round((p.x + nx * w) * 10) / 10} ${Math.round((p.y + ny * w) * 10) / 10}`);
    R.push(`${Math.round((p.x - nx * w) * 10) / 10} ${Math.round((p.y - ny * w) * 10) / 10}`);
  }
  return `M ${L.join(' L ')} L ${R.reverse().join(' L ')} Z`;
};

export const ChineseDragonHead: React.FC<Props> = ({ width, height, completed }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  const s0 = completed ? '#efffda' : '#fff8d4';
  const s1 = completed ? '#cbf394' : '#fbe292';
  const s2 = completed ? '#92e250' : '#e6b33b';
  const s3 = completed ? '#57ac1c' : '#b47c19';
  const s4 = completed ? '#306e0a' : '#7a5210';
  const ink = completed ? '#1b3e02' : '#432904';
  const hL = '#ffe9b0';
  const hM = '#dcbc7a';
  const hD = '#9a6c1e';
  const hInk = '#67502a';
  const mouthDeep = '#1a0302';
  const gum = '#8a302c';
  const tongue = '#c15056';
  const tooth = '#fffbea';
  const eyeHi = completed ? '#d6ffa2' : '#ffdf7d';
  const eyeMid = completed ? '#84e02f' : '#e1a11b';
  const eyeDk = completed ? '#2f6b07' : '#774a05';
  const sclera = '#efdcaf';

  // ---------------- 骨点 ----------------
  const eye = { x: 232, y: 164 };

  // 上半脸轮廓：吻端(96,258) → 鼻梁(118,214) → 凹额(150,182) → 额穹(190,132)
  // → 颅顶(250,116) → 颅后(296,128) → 颧(318,164) → 颌角(320,214) → 上唇线(312,240)
  // → (250,252) → (170,262) → 上唇端(112,262) → (98,254) → 吻端
  // 颅骨不是圆的：额穹隆起后**向前下方斜切**到鼻梁，
  // 颧骨外扩、颌角后收，到上唇线再折回。这样才是"长脸"而不是"球脸"。
  const upper =
    'M 92 268 ' +
    'C 96 250 104 232 116 216 ' +
    'C 126 202 136 190 146 178 ' +
    'C 154 168 160 156 164 142 ' +
    'C 170 120 182 100 202 88 ' +
    'C 224 76 252 78 274 90 ' +
    'C 300 104 314 128 322 154 ' +
    'C 328 178 330 200 327 216 ' +
    'C 325 230 321 238 316 244 ' +
    'C 286 250 248 262 208 270 ' +
    'C 172 276 138 278 116 276 ' +
    'C 104 275 94 272 92 268 Z';

  // 下颌：颌角(318,232) → 颊(314,276) → 下颌缘(282,318) → 下巴尖(196,344)
  // → 前缘(150,326) → 下唇(124,296) → 口内(180,276) → (260,262) → 颌角
  // 下颌：咽喉角(318,286) → 颊(316,330) → 下颌缘(292,360) → 下巴尖(198,382)
  // → 前缘(146,346) → 下唇(122,314) → 口内上缘(190,318) → (270,300) → 咽喉角
  // 关键：内缘比上唇线低 40~60px，口腔才能真的张开（之前内缘紧贴上唇，
  // 嘴被夹成一条细缝，整张脸看起来"闭嘴圆脸"）。
  // 下颌是一个"楔"：上缘（内缘）贴着口腔，下缘向前收成一个下巴尖，
  // 然后沿前缘折回下唇。这样才有骨骼感，不会变成圆鼓鼓的肉球。
  const lower =
    'M 318 286 ' +
    'C 320 318 314 344 296 362 ' +
    'C 276 380 246 388 214 388 ' +
    'C 190 388 170 380 158 366 ' +
    'C 148 352 146 336 150 322 ' +
    'C 158 310 176 306 200 306 ' +
    'C 240 306 284 298 318 286 Z';

  // 口腔（上下颌之间的空腔）
  const mouth =
    'M 100 266 C 150 272 208 260 256 248 C 296 240 316 240 318 286 ' +
    'C 302 302 276 310 240 314 C 200 320 158 318 132 318 ' +
    'C 118 302 108 284 100 266 Z';

  // 颈：从颅后向右上方伸出的躯干
  // 颈：从颅后向斜上方**一直伸出画框**的一截宽颈（与页面里的龙身连起来）。
  // 之前只画一条到画框边的小管，在页面里像一根细旗杆；现在宽度 80px，
  // 并且一直通到 y<0 的画框外，看起来真的是"从上面连下来的躯干"。
  const neck =
    'M 262 116 C 268 92 278 70 292 50 C 304 32 316 18 328 6 ' +
    'L 342 -16 L 370 -16 C 358 6 344 30 332 54 C 320 78 312 100 306 124 ' +
    'L 264 122 Z';

  // 鬃：头后**三大片**鬃毛（宽底、末端分叉），彼此叠压成一撮。
  // 之前是若干细长尖条，远看像插了干草；大块才读作"鬃"。
  const mane: Array<{ d: string; e: string }> = [
    // 右后：最大的一片，从颌后向右上展开
    { d: 'M 312 108 C 336 96 356 76 368 48 C 372 64 370 78 364 88 C 376 86 384 94 386 106 C 370 106 352 118 336 132 Z', e: 'M 314 106 C 338 94 356 76 366 52' },
    // 右后第二片，更低
    { d: 'M 314 150 C 336 150 358 142 374 126 C 370 140 362 152 350 160 C 360 164 366 172 364 182 C 348 174 330 172 316 174 Z', e: 'M 316 148 C 338 148 358 142 372 128' },
    // 左后一片（较小，只露一点）
    { d: 'M 228 106 C 214 92 204 74 200 52 C 210 68 220 78 228 84 C 224 92 224 100 226 104 Z', e: 'M 229 103 C 216 90 206 73 202 54' },
  ];

  // 角：两根粗壮主枝，从颅顶两侧向上、向内合抱，末端略尖
  // 龙角：短、粗、向外张开并向上弯（鹿角骨），末端收成尖。
  // 之前做成细长竖条，像两根天线；短粗 + 外张才有"骨角"的重量。
  const hornNear: Array<{ p0: Pt; c1: Pt; c2: Pt; p3: Pt; w0: number; w1: number }> = [
    { p0: { x: 248, y: 108 }, c1: { x: 222, y: 96 }, c2: { x: 200, y: 70 }, p3: { x: 190, y: 40 }, w0: 30, w1: 10 },
  ];
  const hornFar: Array<{ p0: Pt; c1: Pt; c2: Pt; p3: Pt; w0: number; w1: number }> = [
    { p0: { x: 276, y: 112 }, c1: { x: 300, y: 98 }, c2: { x: 318, y: 74 }, p3: { x: 324, y: 44 }, w0: 30, w1: 10 },
  ];

  return (
    <svg
      className="cn-dragon-head"
      viewBox={`0 0 ${W} ${H}`}
      width={width}
      height={height}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={`${uid}-face`} cx="32%" cy="18%" r="92%">
          <stop offset="0%" stopColor={s0} />
          <stop offset="28%" stopColor={s1} />
          <stop offset="62%" stopColor={s2} />
          <stop offset="85%" stopColor={s3} />
          <stop offset="100%" stopColor={s4} />
        </radialGradient>
        <linearGradient id={`${uid}-lower`} x1="0.2" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor={s2} />
          <stop offset="40%" stopColor={s3} />
          <stop offset="100%" stopColor={s4} />
        </linearGradient>
        <linearGradient id={`${uid}-neck`} x1="0.2" y1="1" x2="0.6" y2="0">
          <stop offset="0%" stopColor={s4} />
          <stop offset="55%" stopColor={s3} />
          <stop offset="100%" stopColor={s2} />
        </linearGradient>
        <linearGradient id={`${uid}-horn`} x1="0" y1="1" x2="0.45" y2="0">
          <stop offset="0%" stopColor={hD} />
          <stop offset="30%" stopColor={hM} />
          <stop offset="64%" stopColor={hL} />
          <stop offset="100%" stopColor={hM} />
        </linearGradient>
        <linearGradient id={`${uid}-mane`} x1="0" y1="0.4" x2="1" y2="0">
          <stop offset="0%" stopColor={completed ? '#a6f064' : '#fde79b'} />
          <stop offset="45%" stopColor={completed ? '#5fc320' : '#dba423'} />
          <stop offset="100%" stopColor={completed ? '#2a6506' : '#794d08'} />
        </linearGradient>
        <linearGradient id={`${uid}-mane2`} x1="0" y1="0.4" x2="1" y2="0">
          <stop offset="0%" stopColor={completed ? '#e6ffc9' : '#ffefb4'} />
          <stop offset="100%" stopColor={completed ? '#a4ed62' : '#f6d982'} />
        </linearGradient>
        <radialGradient id={`${uid}-mouth`} cx="28%" cy="26%" r="96%">
          <stop offset="0%" stopColor={mouthDeep} />
          <stop offset="64%" stopColor="#3a0a07" />
          <stop offset="100%" stopColor={gum} />
        </radialGradient>
        <radialGradient id={`${uid}-eye`} cx="36%" cy="30%" r="72%">
          <stop offset="0%" stopColor={eyeHi} />
          <stop offset="44%" stopColor={eyeMid} />
          <stop offset="88%" stopColor={eyeDk} />
          <stop offset="100%" stopColor="#2f1c00" />
        </radialGradient>
        <filter id={`${uid}-soft`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="3.6" />
        </filter>
        <filter id={`${uid}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
        <clipPath id={`${uid}-upper-clip`}><path d={upper} /></clipPath>
        <clipPath id={`${uid}-lower-clip`}><path d={lower} /></clipPath>
        <clipPath id={`${uid}-neck-clip`}><path d={neck} /></clipPath>
      </defs>

      <ellipse cx="222" cy="372" rx="116" ry="20" fill={s4} opacity="0.13" filter={`url(#${uid}-blur)`} />

      <g transform="rotate(-6 240 226)">
        {/* ============ 颈 ============ */}
        <g clipPath={`url(#${uid}-neck-clip)`} opacity="0.98">
          <path d={neck} fill={`url(#${uid}-neck)`} />
          {[0, 1, 2].map(row =>
            [0, 1, 2].map(col => {
              const cx = 282 + col * 18 + (row % 2 ? 9 : 0) + row * 4;
              const cy = 34 + row * 24;
              return (
                <path key={`ns-${row}-${col}`} d={`M ${cx - 8} ${cy} a 8 6 0 0 1 16 0`}
                  fill="none" stroke={s4} strokeWidth="1.2" opacity="0.32" strokeLinecap="round" />
              );
            })
          )}
          {/* 颈的柱面感：左侧宽受光、右侧压暗，中间留一条脊 */}
          <path d="M 274 108 C 280 86 290 64 302 46" fill="none" stroke={s0} strokeWidth="14" opacity="0.3" filter={`url(#${uid}-soft)`} />
          <path d="M 326 30 C 334 14 340 2 346 -10" fill="none" stroke={s0} strokeWidth="10" opacity="0.24" filter={`url(#${uid}-soft)`} />
          <path d="M 300 108 C 306 82 316 56 328 34" fill="none" stroke={ink} strokeWidth="12" opacity="0.18" filter={`url(#${uid}-soft)`} />
        </g>

        {/* ============ 鬃 ============ */}
        {/* 鬃的底衬：两小团贴着颈侧 */}
        <ellipse cx="222" cy="128" rx="30" ry="26" fill={s4} opacity="0.2" filter={`url(#${uid}-soft)`} />
        <ellipse cx="330" cy="150" rx="30" ry="26" fill={s4} opacity="0.2" filter={`url(#${uid}-soft)`} />
        {mane.map((m, i) => (
          <path key={`m-${i}`} d={m.d} fill={`url(#${uid}-mane)`} opacity="0.9"
            stroke={s4} strokeWidth="0.7" strokeOpacity="0.3" strokeLinejoin="round" />
        ))}
        {/* 鬃内部的一道很淡的受光（不是细线，是一块柔光） */}
        {mane.map((m, i) => (
          <path key={`me-${i}`} d={m.e} fill="none" stroke={s0}
            strokeWidth={5} opacity={0.16} strokeLinecap="round" filter={`url(#${uid}-soft)`} />
        ))}

        {/* ============ 角（远枝先画） ============ */}
        {hornFar.map((h, i) => (
          <path key={`hf-${i}`} d={taper(h.p0, h.c1, h.c2, h.p3, h.w0, h.w1, 14)}
            fill={`url(#${uid}-horn)`} opacity="0.65"
            stroke={hInk} strokeWidth="0.8" strokeOpacity="0.3" />
        ))}
        <ellipse cx="228" cy="106" rx="11" ry="6" fill={s4} opacity="0.5" />

        {hornNear.map((h, i) => (
          <path key={`hn-${i}`} d={taper(h.p0, h.c1, h.c2, h.p3, h.w0, h.w1, 16)}
            fill={`url(#${uid}-horn)`} stroke={hInk} strokeWidth="0.9" strokeOpacity="0.4" />
        ))}
        {/* 角棱：明暗两条线，让锥体转起来 */}
        <path d={taper({ x: 246, y: 106 }, { x: 220, y: 94 }, { x: 200, y: 68 }, { x: 192, y: 42 }, 4.2, 1.6, 14)}
          fill={hD} opacity="0.4" />
        <path d={taper({ x: 250, y: 110 }, { x: 226, y: 98 }, { x: 206, y: 74 }, { x: 196, y: 48 }, 2.6, 1.2, 14)}
          fill={hL} opacity="0.75" />
        <path d={taper({ x: 278, y: 110 }, { x: 300, y: 96 }, { x: 316, y: 74 }, { x: 322, y: 46 }, 3.6, 1.4, 14)}
          fill={hD} opacity="0.3" />
        {/* 角的根环 */}
        <ellipse cx="236" cy="110" rx="17" ry="8" fill={s4} opacity="0.5" />
        <ellipse cx="286" cy="116" rx="16" ry="8" fill={s4} opacity="0.4" />

        {/* ============ 上颌 ============ */}
        <path d={upper} fill={`url(#${uid}-face)`} stroke={ink} strokeWidth="1.4" strokeOpacity="0.26" />

        <g clipPath={`url(#${uid}-upper-clip)`}>
          <ellipse cx="246" cy="128" rx="74" ry="28" fill={s0} opacity="0.22" filter={`url(#${uid}-soft)`} />
          <ellipse cx="306" cy="196" rx="44" ry="54" fill={s4} opacity="0.26" filter={`url(#${uid}-soft)`} />
          <ellipse cx="128" cy="212" rx="44" ry="30" fill={s0} opacity="0.16" filter={`url(#${uid}-soft)`} />
          {/* 额脊凹槽 */}
          <path d="M 196 130 C 186 152 170 172 152 190" fill="none" stroke={s4} strokeWidth="12" opacity="0.13" filter={`url(#${uid}-soft)`} />
          {/* 额鳞 */}
          {[0, 1, 2].map(row =>
            [0, 1, 2, 3, 4, 5].map(col => {
              const cx = 176 + col * 22 + (row % 2 ? 11 : 0);
              const cy = 116 + row * 15 + col * 1.2;
              return (
                <path key={`fs-${row}-${col}`} d={`M ${cx - 9} ${cy} a 9 7 0 0 1 18 0`}
                  fill="none" stroke={s4} strokeWidth="1.2" opacity={0.28 - row * 0.07} strokeLinecap="round" />
              );
            })
          )}
          {/* 颊鳞 */}
          {[0, 1, 2, 3].map(row =>
            [0, 1, 2, 3].map(col => {
              const cx = 268 + col * 18 + (row % 2 ? 9 : 0);
              const cy = 170 + row * 17;
              return (
                <path key={`cs-${row}-${col}`} d={`M ${cx - 8} ${cy} a 8 6 0 0 1 16 0`}
                  fill="none" stroke={s4} strokeWidth="1.2" opacity={0.3 - row * 0.06} strokeLinecap="round" />
              );
            })
          )}
          {/* 吻鳞 */}
          {[0, 1, 2].map(row =>
            [0, 1, 2, 3].map(col => {
              const cx = 118 + col * 17 + (row % 2 ? 8 : 0);
              const cy = 204 + row * 13;
              return (
                <path key={`sn-${row}-${col}`} d={`M ${cx - 7} ${cy} a 7 5 0 0 1 14 0`}
                  fill="none" stroke={s4} strokeWidth="1" opacity={0.18 - row * 0.05} strokeLinecap="round" />
              );
            })
          )}
        </g>

        {/* ============ 眉弓（厚骨棱 + 眉焰） ============ */}
        <path
          d="M 162 178 C 178 150 204 128 238 120 C 274 112 304 126 318 152
             C 296 132 262 124 234 132 C 206 140 178 158 168 186 Z"
          fill={completed ? '#2b6606' : '#5f3b07'}
          opacity="0.94"
        />
        <path d="M 168 180 C 184 154 208 134 238 126" fill="none" stroke={s0} strokeWidth="2.4" opacity="0.55" />
        {[0, 1, 2].map(i => (
          <path key={`bt-${i}`}
            d={taper({ x: 308, y: 140 + i * 9 }, { x: 334, y: 120 + i * 10 }, { x: 352, y: 100 + i * 11 }, { x: 364, y: 74 + i * 11 }, 9 - i * 2, 1, 12)}
            fill={`url(#${uid}-mane)`} opacity={0.72 - i * 0.16} />
        ))}

        {/* ============ 眼 ============ */}
        <ellipse cx={eye.x + 2} cy={eye.y + 4} rx="19" ry="13" fill={ink} opacity="0.1" filter={`url(#${uid}-soft)`} />
        <ellipse cx={eye.x} cy={eye.y} rx="19" ry="14" fill={sclera} stroke={ink} strokeWidth="1.6" strokeOpacity="0.5" />
        <ellipse cx={eye.x - 1} cy={eye.y} rx="13" ry="12.5" fill={`url(#${uid}-eye)`} />
        <path d={`M ${eye.x - 8} ${eye.y - 5} C ${eye.x - 4} ${eye.y - 11} ${eye.x + 5} ${eye.y - 10} ${eye.x + 8} ${eye.y - 3}`}
          fill="none" stroke={eyeHi} strokeWidth="1.9" opacity="0.8" />
        {/* 竖瞳 */}
        <path d={`M ${eye.x - 1} ${eye.y - 9} C ${eye.x + 2} ${eye.y - 3.2} ${eye.x + 2} ${eye.y + 3.2} ${eye.x - 1} ${eye.y + 9}
               C ${eye.x - 4.2} ${eye.y + 3.2} ${eye.x - 4.2} ${eye.y - 3.2} ${eye.x - 1} ${eye.y - 9} Z`} fill="#090602" />
        <ellipse cx={eye.x - 6} cy={eye.y - 5} rx="4.6" ry="3" fill="#fffdf2" opacity="0.95" transform={`rotate(-18 ${eye.x - 6} ${eye.y - 5})`} />
        <circle cx={eye.x + 5} cy={eye.y + 4} r="1.5" fill="#fffdf2" opacity="0.4" />
        {/* 上眼睑：厚重下压，内眼角低、外眼角挑 */}
        <path d={`M ${eye.x - 19} ${eye.y + 4} C ${eye.x - 9} ${eye.y - 10} ${eye.x + 7} ${eye.y - 15} ${eye.x + 19} ${eye.y - 6}
               C ${eye.x + 21} ${eye.y - 2} ${eye.x + 21} ${eye.y} ${eye.x + 20} ${eye.y + 1}
               C ${eye.x + 5} ${eye.y - 8} ${eye.x - 8} ${eye.y - 8} ${eye.x - 18} ${eye.y + 6} Z`}
          fill={s3} opacity="0.96" />
        <path d={`M ${eye.x - 14} ${eye.y + 3} C ${eye.x - 6} ${eye.y - 6} ${eye.x + 6} ${eye.y - 9} ${eye.x + 14} ${eye.y - 4}`}
          fill="none" stroke={s0} strokeWidth="1.4" opacity="0.5" />
        <path d={`M ${eye.x - 11} ${eye.y + 9} C ${eye.x - 3} ${eye.y + 14} ${eye.x + 5} ${eye.y + 13} ${eye.x + 12} ${eye.y + 6}`}
          fill="none" stroke={s1} strokeWidth="1.8" opacity="0.6" />

        {/* ============ 颊 / 咬肌 ============ */}
        <path d="M 274 186 C 294 186 310 200 316 218 C 320 236 314 250 302 254
               C 288 256 278 244 274 230 C 268 212 266 198 274 186 Z"
          fill={s3} opacity="0.5" filter={`url(#${uid}-soft)`} />
        <path d="M 280 192 C 296 194 308 206 312 220" fill="none" stroke={s0} strokeWidth="2" opacity="0.32" />
        <path d="M 278 238 C 288 244 298 244 304 240" fill="none" stroke={s4} strokeWidth="1.6" opacity="0.28" />

        {/* ============ 吻端：鼻梁 + 外翻上唇 + 鼻孔 ============ */}
        <path d="M 162 182 C 142 200 120 224 100 250 L 122 262 C 142 240 164 218 184 198 Z"
          fill={`url(#${uid}-face)`} opacity="0.55" />
        <path d="M 164 190 C 144 208 122 230 106 250" fill="none" stroke={s0} strokeWidth="2.4" opacity="0.4" filter={`url(#${uid}-soft)`} />
        <path d="M 180 198 C 162 214 146 230 132 248" fill="none" stroke={s4} strokeWidth="2.2" opacity="0.14" filter={`url(#${uid}-soft)`} />
        {/* 鼻端：短、上翘、向外翻 */}
        <path d="M 92 268 C 88 254 92 238 100 228 C 108 218 120 216 128 222 C 137 229 140 242 136 254
             C 130 266 114 270 102 266 Z"
          fill={`url(#${uid}-face)`} stroke={ink} strokeWidth="1.1" strokeOpacity="0.24" />
        <path d="M 96 232 C 106 224 118 226 126 234" fill="none" stroke={s0} strokeWidth="3.2" opacity="0.6" />
        {/* 鼻孔：逗号形，向斜下卷 */}
        <path d="M 112 246 C 104 250 103 258 110 261 C 117 263 122 258 120 252"
          fill="none" stroke={ink} strokeWidth="4.2" opacity="0.9" strokeLinecap="round" />
        <path d="M 113 244 C 108 248 108 255 113 258" fill="none" stroke={gum} strokeWidth="1.3" opacity="0.42" />
        {/* 鼻褶 */}
        {[0, 1].map(i => (
          <path key={`nr-${i}`} d={`M ${118 + i * 6} ${238 - i * 10} Q ${132 + i * 8} ${234 - i * 10} ${144 + i * 10} ${239 - i * 8}`}
            fill="none" stroke={s4} strokeWidth="1.3" opacity={0.22 - i * 0.06} />
        ))}
        {/* 吻端肉垫：鼻下方一层暗垫 */}
        <ellipse cx="114" cy="258" rx="22" ry="9" fill={s3} opacity="0.35" />
        {/* 外翻上唇：沿上唇线的一卷，是龙吻最标志的地方 */}
        <path d="M 100 266 C 96 274 106 280 122 280 C 144 280 166 278 184 274
                 C 172 284 152 290 130 290 C 112 290 98 282 100 266 Z"
          fill={s3} opacity="0.9" />
        <path d="M 104 268 C 112 276 126 278 142 277" fill="none" stroke={s0} strokeWidth="1.8" opacity="0.45" />
        {/* 吻侧肉褶 */}
        {[0, 1].map(i => (
          <path key={`fold-${i}`} d={`M ${130 + i * 5} 266 C ${162 + i * 5} 262 ${198 + i * 5} 256 ${224 + i * 4} 254`}
            fill="none" stroke={s4} strokeWidth="1.6" opacity={0.24 - i * 0.08} />
        ))}

        {/* ============ 口腔 ============ */}
        <path d={mouth} fill={`url(#${uid}-mouth)`} />
        {/* 牙床：口腔上缘一条深色的肉色条，牙从这里长出来 */}
        <path d="M 100 266 C 148 272 204 262 252 250 C 292 242 314 240 318 286
                 C 312 272 296 264 268 266 C 224 268 168 274 130 280
                 C 114 282 104 274 100 266 Z"
          fill={gum} opacity="0.75" />
        {/* 舌 */}
        <path d="M 146 300 C 186 324 240 322 284 300 C 252 336 178 330 146 300 Z" fill={tongue} />
        <path d="M 168 306 C 200 322 240 322 264 310" fill="none" stroke="#e27373" strokeWidth="1.4" opacity="0.5" />

        {/* ============ 下颌 ============ */}
        <path d={lower} fill={`url(#${uid}-lower)`} stroke={ink} strokeWidth="1.2" strokeOpacity="0.28" />
        {/* 下颌的骨感：下巴外侧一块明显的暗面（让它不是圆滚滚的肉球） */}
        <path d="M 318 296 C 314 344 298 376 274 394 C 246 414 210 420 186 412 C 212 402 246 388 274 366 C 296 346 310 320 318 296 Z"
          fill={s4} opacity="0.5" />
        {/* 下巴尖的阴影：把下颌前端压出体积 */}
        <ellipse cx="236" cy="392" rx="52" ry="22" fill={s4} opacity="0.35" filter={`url(#${uid}-soft)`} />
        {/* 下颌线：沿下巴下缘的一条亮棱 */}
        <path d="M 136 366 C 156 392 190 406 222 408 C 252 409 280 400 300 384"
          fill="none" stroke={s0} strokeWidth="2.4" opacity="0.32" />
        <g clipPath={`url(#${uid}-lower-clip)`}>
          <ellipse cx="214" cy="384" rx="90" ry="18" fill={s4} opacity="0.3" filter={`url(#${uid}-soft)`} />
          <path d="M 316 292 C 308 336 288 366 258 384 C 232 400 204 402 184 400" fill="none" stroke={s0} strokeWidth="2" opacity="0.26" />
          {[0, 1].map(row =>
            [0, 1, 2, 3, 4].map(col => {
              const cx = 150 + col * 34 + (row % 2 ? 17 : 0);
              const cy = 346 + row * 14;
              return (
                <path key={`js-${row}-${col}`} d={`M ${cx - 13} ${cy} a 13 9 0 0 1 26 0`}
                  fill="none" stroke={s4} strokeWidth="1.2" opacity={0.24 - row * 0.1} strokeLinecap="round" />
              );
            })
          )}
          {[0, 1, 2].map(i => (
            <path key={`jw-${i}`} d={`M ${170 + i * 36} 372 C ${186 + i * 36} 380 ${202 + i * 36} 382 ${214 + i * 36} 378`}
              fill="none" stroke={s4} strokeWidth="1.5" opacity={0.24 - i * 0.05} />
          ))}
        </g>

        {/* ============ 下牙 ============ */}
        {[0, 1, 2, 3].map(i => (
          <path key={`lt-${i}`}
            d={`M ${186 + i * 30} ${322 - i * 3} C ${183 + i * 30} ${313 - i * 3} ${185 + i * 30} ${305 - i * 3} ${189 + i * 30} ${299 - i * 3}
               C ${194 + i * 30} ${307 - i * 3} ${197 + i * 30} ${315 - i * 3} ${197 + i * 30} ${322 - i * 3} Z`}
            fill={tooth} opacity={0.93 - i * 0.06} />
        ))}

        {/* ============ 上牙 ============ */}
        {[0, 1, 2, 3, 4].map(i => (
          <path key={`ut-${i}`}
            d={`M ${160 + i * 30} ${268 - i * 3} C ${158 + i * 30} ${278 - i * 3} ${160 + i * 30} ${287 - i * 3} ${163 + i * 30} ${293 - i * 3}
               C ${166 + i * 30} ${285 - i * 3} ${168 + i * 30} ${277 - i * 3} ${170 + i * 30} ${268 - i * 3} Z`}
            fill={tooth} opacity={0.95 - i * 0.04} />
        ))}
        {/* 最前一根长獠牙：从吻端垂下，越过上唇 */}
        <path d="M 120 268 C 116 286 116 306 121 318 C 128 306 133 286 135 268 Z" fill={tooth} />
        <path d="M 122 272 C 119 292 119 310 122 320" fill="none" stroke="#e8dfbf" strokeWidth="1.2" opacity="0.6" />

        {/* ============ 上唇（压住牙根） ============ */}
        <path d="M 100 266 C 138 272 182 268 220 262 C 266 254 306 250 318 286
                 C 310 272 292 264 262 262 C 222 264 176 270 136 272 C 116 274 104 270 100 266 Z"
          fill={s3} opacity="0.95" />
        <path d="M 106 268 C 144 272 184 268 220 262" fill="none" stroke={s0} strokeWidth="1.8" opacity="0.45" />

        {/* ============ 颌关节 ============ */}
        <path d="M 300 282 C 316 286 324 300 322 318 C 316 334 304 336 294 330 Z" fill={s3} opacity="0.65" />

        {/* ============ 颊鳍（颌后向下的几片小鳍，与鬃呼应） ============ */}
        {[0, 1, 2].map(i => (
          <path key={`cf-${i}`}
            d={taper({ x: 312, y: 318 + i * 12 }, { x: 328, y: 328 + i * 12 }, { x: 340, y: 342 + i * 12 }, { x: 346, y: 358 + i * 12 }, 9 - i * 1.6, 1.2, 10)}
            fill={`url(#${uid}-mane)`} opacity={0.68 - i * 0.16} />
        ))}

        {/* ============ 龙须 ============ */}
        <ellipse cx="132" cy="276" rx="8" ry="6" fill={s3} opacity="0.9" />
        <ellipse cx="130" cy="274" rx="4.4" ry="3" fill={s1} opacity="0.55" />
        <path d={taper({ x: 130, y: 274 }, { x: 76, y: 260 }, { x: 28, y: 278 }, { x: 4, y: 326 }, 9.5, 1.8, 22)}
          fill={`url(#${uid}-horn)`} />
        <path d={taper({ x: 132, y: 284 }, { x: 88, y: 298 }, { x: 54, y: 326 }, { x: 32, y: 362 }, 6.5, 1.2, 18)}
          fill={`url(#${uid}-horn)`} opacity="0.8" />
        <path d="M 126 270 C 78 256 32 274 8 318" fill="none" stroke={s0} strokeWidth="1.3" opacity="0.45" />

        {/* ============ 颌下垂须 ============ */}
        {[0, 1].map(i => (
          <path key={`beard-${i}`}
            d={taper({ x: 190 + i * 24, y: 392 }, { x: 176 + i * 24, y: 414 }, { x: 172 + i * 24, y: 438 }, { x: 180 + i * 24, y: 456 }, 11 - i * 2, 1.6, 14)}
            fill={`url(#${uid}-mane)`} opacity={0.78 - i * 0.16} />
        ))}

        {/* ============ 轮廓光 ============ */}
        <path d="M 272 94 C 298 106 314 128 322 154 C 327 176 329 196 326 220"
          fill="none" stroke={s0} strokeWidth="2.6" opacity="0.28" />
        <path d="M 204 94 C 224 84 250 84 272 94" fill="none" stroke={s0} strokeWidth="2.6" opacity="0.34" />
      </g>
    </svg>
  );
};

export default ChineseDragonHead;
