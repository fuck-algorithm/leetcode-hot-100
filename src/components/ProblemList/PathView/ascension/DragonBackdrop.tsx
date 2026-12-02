import React, { useMemo } from 'react';
import { ScreenPoint } from './dragonScene';

/**
 * 场景的 2D 层：画布之后是天光与四层水墨远山，画布之前只有底部的海水江崖。
 * 其余一切（龙、龙门、云）都在三维场景里，前后遮挡关系才正确。
 */
export const DragonBackdrop: React.FC<{ width: number; height: number; head?: ScreenPoint }> = ({ width, height, head }) => {
  const mountains = useMemo(() => buildMountains(width, height), [width, height]);
  return (
    <svg className="ds-layer ds-back" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <linearGradient id="ds-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3d79c" />
          <stop offset="0.3" stopColor="#f6e6c4" />
          <stop offset="0.65" stopColor="#efe7d6" />
          <stop offset="1" stopColor="#e2e5dc" />
        </linearGradient>
        <radialGradient id="ds-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff6d8" stopOpacity="1" />
          <stop offset="0.35" stopColor="#ffe3a0" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
        {mountains.map((l, i) => (
          <linearGradient key={i} id={`ds-mtn-${i}`} gradientUnits="userSpaceOnUse" x1="0" y1={l.top} x2="0" y2={l.base}>
            <stop offset="0" stopColor={l.color} stopOpacity={l.alpha} />
            <stop offset="0.5" stopColor={l.color} stopOpacity={l.alpha * 0.55} />
            <stop offset="1" stopColor={l.color} stopOpacity="0" />
          </linearGradient>
        ))}
        <linearGradient id="ds-mistband" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6efe1" stopOpacity="0" />
          <stop offset="0.5" stopColor="#f7f1e4" stopOpacity="0.92" />
          <stop offset="1" stopColor="#f6efe1" stopOpacity="0" />
        </linearGradient>
        <filter id="ds-ink" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.006" numOctaves="3" seed="4" />
          <feDisplacementMap in="SourceGraphic" scale="10" />
          <feGaussianBlur stdDeviation="0.8" />
        </filter>
      </defs>
      <rect width={width} height={height} fill="url(#ds-sky)" />
      {/* 天光从龙身后透出：龙从光里迎面飞来 */}
      {head && (
        <circle cx={head.x} cy={head.y - width * 0.05} r={width * 0.62} fill="url(#ds-sun)" />
      )}
      {/* 远山四层：由远到近渐深，山脚各自没入一层云海 */}
      {mountains.map((l, i) => (
        <g key={i}>
          <path d={l.d} fill={`url(#ds-mtn-${i})`} filter="url(#ds-ink)" />
          <rect x={-10} y={l.mistY - l.mistH / 2} width={width + 20} height={l.mistH} fill="url(#ds-mistband)" />
        </g>
      ))}
    </svg>
  );
};

export const DragonSea: React.FC<{ width: number; height: number }> = ({ width, height }) => (
  <svg className="ds-layer ds-front" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
    <defs>
      <linearGradient id="ds-wave" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#eef2ec" />
        <stop offset="1" stopColor="#d9e2dc" />
      </linearGradient>
      <linearGradient id="ds-seamist" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#efe8da" stopOpacity="0" />
        <stop offset="1" stopColor="#e9ece4" stopOpacity="0.95" />
      </linearGradient>
    </defs>
    <Waves width={width} height={height} />
  </svg>
);

interface MountainLayer { d: string; color: string; alpha: number; mistY: number; mistH: number; top: number; base: number }

/**
 * 远山：四层喀斯特尖峰（窄而高、峰顶略圆），由远到近：更低、更深、更清晰。
 * 每层山脚压一条云海，读得出「山在云下、层层后退」。
 */
function buildMountains(w: number, h: number): MountainLayer[] {
  if (!w) return [];
  const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const layer = (top: number, amp: number, seed: number, count: number, color: string, alpha: number): MountainLayer => {
    const peaks = Array.from({ length: count }, (_, i) => ({
      c: -w * 0.05 + (w * 1.1) * ((i + 0.2 + rnd(seed + i) * 0.6) / count),
      hgt: amp * (0.35 + 0.65 * rnd(seed * 7 + i)),
      wid: w * (0.035 + 0.05 * rnd(seed * 3 + i)),
    }));
    const base = top + amp;
    let d = `M-10 ${base + amp * 0.6}`;
    for (let k = 0; k <= 160; k++) {
      const x = -10 + (w + 20) * k / 160;
      let y = 0;
      peaks.forEach(p => {
        const u = Math.abs(x - p.c) / p.wid;
        // 喀斯特峰：峰身陡、峰顶圆（钟形），不是锯齿三角
        if (u < 1) y = Math.max(y, p.hgt * Math.pow((Math.cos(Math.PI * u) + 1) / 2, 0.75));
      });
      d += ` L${x.toFixed(1)} ${(base - y).toFixed(1)}`;
    }
    d += ` L${w + 10} ${base + amp * 0.6}Z`;
    return { d, color, alpha, mistY: base + amp * 0.05, mistH: amp * 0.7, top: base - amp, base };
  };
  return [
    layer(h * 0.3, h * 0.12, 3, 9, '#8f9a9a', 0.32),
    layer(h * 0.43, h * 0.13, 11, 8, '#7d8582', 0.42),
    layer(h * 0.58, h * 0.14, 17, 7, '#6a6b64', 0.5),
    layer(h * 0.74, h * 0.15, 29, 6, '#55524a', 0.58),
  ];
}

/** 海水江崖：层叠浪纹 + 礁石，龙尾自浪中起势。 */
const Waves: React.FC<{ width: number; height: number }> = ({ width, height }) => {
  // 浪只占画面最底一窄条：尾尖是第一条路径，必须露在浪上
  const rows = 3, top = height - width * 0.055;
  const arcs: JSX.Element[] = [];
  for (let r = 0; r < rows; r++) {
    const y = top + r * (width * 0.026);
    const rad = width * 0.034;
    for (let x = -rad + (r % 2) * rad; x < width + rad; x += rad * 2) {
      arcs.push(<path key={`${r}-${x}`} d={`M${x - rad} ${y} A${rad} ${rad} 0 0 1 ${x + rad} ${y}`} fill="url(#ds-wave)" stroke="#7f9a97" strokeOpacity={0.55} strokeWidth={1.1} />);
      arcs.push(<path key={`i${r}-${x}`} d={`M${x - rad * 0.6} ${y} A${rad * 0.6} ${rad * 0.6} 0 0 1 ${x + rad * 0.6} ${y} M${x - rad * 0.25} ${y} A${rad * 0.25} ${rad * 0.25} 0 0 1 ${x + rad * 0.25} ${y}`} fill="none" stroke="#9cb3b0" strokeOpacity={0.5} strokeWidth={0.9} />);
    }
  }
  return (
    <g>
      {/* 海面上的雾，把浪与远山融在一起 */}
      <rect x={0} y={top - width * 0.08} width={width} height={width * 0.1} fill="url(#ds-seamist)" />
      {arcs}
      <rect x={0} y={top + rows * width * 0.026 - 2} width={width} height={height} fill="#e3e8e2" />
    </g>
  );
};

