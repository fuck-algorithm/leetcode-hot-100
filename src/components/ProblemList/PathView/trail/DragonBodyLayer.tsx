import React from 'react';

import { buildBodyScales, buildDorsalFins, buildDorsalRibbon, sampleEdge, offsetPolyline } from './spine';

/**
 * 龙身（悬在路面之上的一层"体表"）。
 *
 * 路面本身是龙身的"底子"（由 RaisedRoad 画出粗细有变的鳞纹描边），
 * 这一层负责把一根软管变成一条有解剖感的龙：
 *
 *   1. 背鳍   —— 沿背侧边缘排开的一片片叶鳍，串起来就是起伏的鳍脊
 *   2. 腹甲   —— 沿腹侧边缘的横向分节线（像蛇腹的鳞板）
 *   3. 鳞甲   —— 沿曲线铺满的覆瓦状鳞片，层层压下，龙身因此有了表面起伏
 *   4. 脊光   —— 背侧边缘一道窄窄的受光，让圆柱体看起来是圆的
 *
 * 关键点：所有部件都用**同一个法线方向**（normalSide）。
 * 之前逐点挑"更朝上"的法线，竖向弯折处法线来回翻面，
 * 鳍与刺于是忽左忽右，看起来像一根插满牙签的棍子。
 */
interface Props {
  /** 每段路径 */
  d: string;
  /** 可见体宽（RaisedRoad 的 strokeWidth） */
  bodyWidth: number;
  /** 段序号：决定背鳍长在哪一侧（左右交替，像身体自然扭转） */
  segmentIndex: number;
  completed: boolean;
  /** 是否画爪子 */
  withClaws?: boolean;
}

/** 每段用一侧当背部；相邻段交替，连续看过去鳍脊是一条会换手的龙背 */
export const dorsalSideOf = (segmentIndex: number): -1 | 1 =>
  segmentIndex % 2 === 0 ? -1 : 1;

export const DragonBodyLayer: React.FC<Props> = ({ d, bodyWidth, segmentIndex, completed }) => {
  const side = dorsalSideOf(segmentIndex);

  const detail = React.useMemo(() => {
    if (!d) return null;
    // 鳞片长度：沿曲线的"一行"，步长必须等于鳞长（之前步长只有 4px，
    // 一行行挤成砖墙）。
    const scaleLen = Math.max(12, bodyWidth * 0.78);
    // 步长略小于鳞长：相邻两行压住彼此的上缘，才有"覆瓦"的层次，
    // 又不会密到变成砖墙。
    const step = scaleLen * 0.55;
    return {
      scales: buildBodyScales(d, {
        bodyWidth,
        step,
        normalSide: side,
        length: scaleLen,
        scaleWidth: Math.max(8.5, bodyWidth * 0.55),
      }),
      // 背鳍：一整条连续的波浪鳍膜（不是一片片尖齿）
      fin: buildDorsalRibbon(d, {
        bodyWidth,
        step: Math.max(2.4, bodyWidth / 6),
        normalSide: side,
        height: Math.max(12, bodyWidth * 0.62),
      }),
      // 腹侧分节线：走腹侧边缘，每 9px 一段，沿光的反方向
      belly: buildDorsalFins(d, {
        bodyWidth,
        step,
        normalSide: (side * -1) as -1 | 1,
        every: Math.max(9, bodyWidth * 0.5),
        height: 1.2,
      }),
      // 背脊受光：沿背侧边缘内收 1px 的一条线
      ridge: offsetPolyline(sampleEdge(d, step, side), bodyWidth * 0.34),
    };
  }, [d, bodyWidth, side]);

  if (!detail) return null;

  return (
    <g className={`dragon-body${completed ? ' is-completed' : ''}`} aria-hidden="true">
      {/* 1. 背鳍：一条连续的波浪鳍膜 + 外缘受光 */}
      {detail.fin && (
        <g className="dragon-fins">
          <path className="dragon-fin" d={detail.fin.d} />
          <path className="dragon-fin-edge" d={detail.fin.edge} />
        </g>
      )}

      {/* 2. 腹侧分节：细横线，贴腹侧边缘 */}
      <g className="dragon-belly">
        {detail.belly.map(s => (
          <path key={`belly-${s.index}`} className="dragon-belly-seg" d={s.d} />
        ))}
      </g>

      {/* 3. 鳞甲：一片压一片的覆瓦鳞（填充 + 鳞脊高光） */}
      <g className="dragon-scales">
        {detail.scales.map(s => (
          <path key={`sc-${s.index}`} className="dragon-scale" d={s.d} />
        ))}
        {detail.scales.map(s => (
          <path key={`sh-${s.index}`} className="dragon-scale-hi" d={s.hi} />
        ))}
      </g>

      {/* 4. 脊光：背侧一道窄窄的受光，做出圆柱体的明暗交界 */}
      <path className="dragon-ridge-light" d={detail.ridge} />
    </g>
  );
};

export default DragonBodyLayer;
