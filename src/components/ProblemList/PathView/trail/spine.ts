/**
 * 从贝塞尔路径采样，生成龙身的"体表"几何。
 *
 * 龙身本质是一条描边很粗的曲线，直接看就是一根软管。要让它像一条龙，
 * 必须在曲线两侧铺上有朝向的细节：
 *   - 覆瓦鳞片（横跨体宽、隔排错开，层层压住）
 *   - 背鳍（沿背侧边缘排开的叶状鳍，串成起伏的鳍脊）
 *   - 腹侧分节、脊背受光
 *
 * 这些细节的公共难点是**朝向**：pattern 是轴对齐的、dasharray 只能画圆点，
 * 都做不到"每一片都垂直于当地切线"。所以必须沿路径微分、算切线与法线。
 *
 * 路径形态是 `M x y` 加若干 `C c1 c2 p` 段（Catmull-Rom 转出的三次贝塞尔），
 * 这里按贝塞尔公式逐段细分采样。
 */

/** 沿路径的采样点 + 当地切法线 */
export interface EdgeSample {
  p: Pt;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
}

/** 龙身鳞片：一片鳞 = 一段「]」形的弧，横跨龙身、向下游鼓起 */
export interface BodyScale {
  /** 鳞片轮廓（闭合多边形） */
  d: string;
  /** 鳞脊受光线（沿鳞片中线的一道高光） */
  hi: string;
  index: number;
}

/** 脊鳍：贴在龙身背侧边缘的一片叶状鳍 */
export interface DorsalFin {
  d: string;
  /** 受光边（鳍脊高光） */
  edge: string;
  index: number;
}

export interface Pt {
  x: number;
  y: number;
}

interface Cubic {
  p0: Pt;
  c1: Pt;
  c2: Pt;
  p3: Pt;
}

const NUM = '-?\\d+(?:\\.\\d+)?';
const PATH_RE = new RegExp(
  `([MLC])\\s*(${NUM})[ ,]+(${NUM})(?:[ ,]+(${NUM})[ ,]+(${NUM})(?:[ ,]+(${NUM})[ ,]+(${NUM}))?)?`,
  'g'
);

/** 把路径拆成有序的贝塞尔段 */
const parseSegments = (d: string): Cubic[] => {
  const segs: Cubic[] = [];
  let cur: Pt | null = null;
  let m: RegExpExecArray | null;
  PATH_RE.lastIndex = 0;
  while ((m = PATH_RE.exec(d))) {
    const cmd = m[1];
    const nums = m.slice(2).filter(v => v !== undefined).map(Number);
    if (cmd === 'M') {
      cur = { x: nums[0], y: nums[1] };
    } else if (cmd === 'L') {
      if (!cur) continue;
      const next = { x: nums[0], y: nums[1] };
      // 直线段用退化贝塞尔表示（控制点落在端点上）
      segs.push({ p0: cur, c1: cur, c2: next, p3: next });
      cur = next;
    } else if (cmd === 'C' && cur && nums.length >= 6) {
      const c1 = { x: nums[0], y: nums[1] };
      const c2 = { x: nums[2], y: nums[3] };
      const p3 = { x: nums[4], y: nums[5] };
      segs.push({ p0: cur, c1, c2, p3 });
      cur = p3;
    }
  }
  return segs;
};

/** 三次贝塞尔求值 */
const bezier = (seg: Cubic, t: number): Pt => {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const dd = t * t * t;
  return {
    x: a * seg.p0.x + b * seg.c1.x + c * seg.c2.x + dd * seg.p3.x,
    y: a * seg.p0.y + b * seg.c1.y + c * seg.c2.y + dd * seg.p3.y,
  };
};

/** 按固定步长重采样整条路径 */
export const samplePathPoints = (d: string, step: number): Pt[] => {
  const segs = parseSegments(d);
  if (!segs.length) return [];
  // 单段细分步数：按控制点包围盒估算长度，保证采样密度大致均匀
  const out: Pt[] = [];
  for (const seg of segs) {
    const rough =
      Math.hypot(seg.c1.x - seg.p0.x, seg.c1.y - seg.p0.y) +
      Math.hypot(seg.c2.x - seg.c1.x, seg.c2.y - seg.c1.y) +
      Math.hypot(seg.p3.x - seg.c2.x, seg.p3.y - seg.c2.y);
    const steps = Math.max(2, Math.min(60, Math.ceil(rough / step)));
    for (let i = 0; i <= steps; i++) {
      // 段间接缝只保留一个点
      if (i === 0 && out.length) continue;
      out.push(bezier(seg, i / steps));
    }
  }
  return out;
};

/**
 * 生成沿路径的尖刺。
 *
 * @param d        路径
 * @param side     -1 = 朝上（左法线），1 = 朝下（右法线）
 * @param every    每隔多少个采样点放一根刺
 * @param height   刺长（px）
 * @param base     刺底宽度（px）
 */
/**
 * 沿路径按固定步长采样，并带出当地切线与法线。
 *
 * normalSide 决定法线朝哪一侧：中国龙的身体是一条连续的带子，
 * 背鳍只能长在**同一侧**才连贯（不能像之前那样逐点挑"更朝上"的法线，
 * 那样在竖向弯折处会来回翻面，鳍像一排乱插的刀片）。
 */
export const sampleEdge = (d: string, step: number, normalSide: -1 | 1): EdgeSample[] => {
  const pts = samplePathPoints(d, step);
  if (pts.length < 2) return [];

  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    return {
      p,
      tx,
      ty,
      nx: -ty * normalSide,
      ny: tx * normalSide,
    };
  });
};

/** 把采样点沿法线外推 offset 后串成一条平滑折线路径 */
export const offsetPolyline = (samples: EdgeSample[], offset: number): string => {
  const pts = samples.map(s => `${(s.p.x + s.nx * offset).toFixed(1)} ${(s.p.y + s.ny * offset).toFixed(1)}`);
  if (!pts.length) return '';
  return `M ${pts[0]} L ${pts.slice(1).join(' L ')}`;
};

/** 局部坐标（沿切向 t、沿法向 n）落到全局坐标 */
const local = (s: EdgeSample, along: number, across: number): Pt => ({
  x: s.p.x + s.tx * along + s.nx * across,
  y: s.p.y + s.ty * along + s.ny * across,
});

/**
 * 龙身鳞片。
 *
 * 一片鳞 = 覆瓦状的一枚「U」形鳞甲：上缘平、下缘鼓起，沿龙身横排，
 * 每排沿曲线推进、隔排错开半片。上层鳞片压住下层鳞片的上缘，
 * 于是整条龙身成了"层层压着"的鳞甲面，而不是一圈圈鱼鳞管。
 *
 * 刻度按龙身宽度反推：bodyWidth 是描边宽度（所以半宽是 bodyWidth/2），
 * 横向铺 max(3, round(bodyWidth / scaleW)) 片，保证粗细变化时鳞片不显得忽大忽小。
 */
export interface ScaleOptions {
  /** 龙身描边宽度（可见体宽） */
  bodyWidth: number;
  /** 采样步长（沿曲线，px） */
  step: number;
  normalSide: -1 | 1;
  /** 鳞片长（沿曲线，px） */
  length?: number;
  /** 鳞片横向间距（px） */
  scaleWidth?: number;
}

export const buildBodyScales = (d: string, options: ScaleOptions): BodyScale[] => {
  const { bodyWidth, step, normalSide, length: L = 11, scaleWidth: SW = 7.6 } = options;
  const samples = sampleEdge(d, step, normalSide);
  if (samples.length < 3) return [];

  const halfW = bodyWidth / 2;
  const cols = Math.max(3, Math.round(bodyWidth / SW));
  const a = halfW / cols;                    // 半片宽
  const span = 2 * a * 1.04;                 // 一片鳞横跨的宽度（略压住邻鳞）
  const out: BodyScale[] = [];
  let idx = 0;

  for (let row = 0; row < samples.length; row += 1) {
    const s = samples[row];
    // 隔排错开半片：鳞片像砌墙一样层层压住，而不是排成直列
    const stagger = row % 2 ? a : 0;
    // 每个 row **采样一次**，但每片鳞按 row 错半格，避免出现整齐直线
    for (let c = -1; c <= cols; c++) {
      const u = -halfW + a + c * (2 * a) + stagger;
      if (u - span * 0.62 < -halfW + 0.8 || u + span * 0.62 > halfW - 0.8) continue;

      // 一片鳞：上缘（朝上游）是平底，下缘（朝下游）是鼓出的弧——
      // 所以"压住"的方向很清楚，层层向下游压。
      const topL = local(s, -L * 0.5, u - span * 0.5);
      const topR = local(s, -L * 0.5, u + span * 0.5);
      const botL = local(s, L * 0.5, u - span * 0.5);
      const botR = local(s, L * 0.5, u + span * 0.5);
      const botM = local(s, L * 0.72, u);
      // 鳞脊：沿鳞片中线的受光带
      const ridgeHi = local(s, L * 0.2, u);

      out.push({
        index: idx++,
        // 只画**下缘弧**：覆瓦鳞的真实观感就是"每片压出的一道弧线"，
        // 四面都描边会变成砖墙。
        d:
          `M ${topL.x.toFixed(1)} ${topL.y.toFixed(1)} ` +
          `Q ${botL.x.toFixed(1)} ${botL.y.toFixed(1)} ${botM.x.toFixed(1)} ${botM.y.toFixed(1)} ` +
          `Q ${botR.x.toFixed(1)} ${botR.y.toFixed(1)} ${topR.x.toFixed(1)} ${topR.y.toFixed(1)}`,
        hi: `M ${(topL.x + topR.x) / 2} ${(topL.y + topR.y) / 2} Q ${ridgeHi.x} ${ridgeHi.y} ${botM.x} ${botM.y}`,
      });
    }
  }
  return out;
};

/**
 * 龙身背鳍：沿背侧边缘排开的一片片叶鳍。
 *
 * 之前用三角尖刺（"糖葫芦上的刺"），既不连贯也像荆棘。
 * 叶鳍是薄薄一片、顺着曲线倾斜向后，相邻两片互相搭着，
 * 连起来就是一条波浪形的鳍脊——像真龙背上的鳍膜。
 */
export interface FinOptions {
  bodyWidth: number;
  step: number;
  normalSide: -1 | 1;
  /** 每片鳍沿曲线的间距 */
  every?: number;
  /** 鳍高（px） */
  height?: number;
  /** 比例系数：越靠近龙头越大 */
  girth?: number;
}

export const buildDorsalFins = (d: string, options: FinOptions): DorsalFin[] => {
  const { bodyWidth, step, normalSide, every = 13, height = 11, girth = 1 } = options;
  const samples = sampleEdge(d, step, normalSide);
  if (samples.length < 4) return [];

  const halfW = bodyWidth / 2;
  const out: DorsalFin[] = [];
  let acc = 0;
  let nextAt = every * 0.5;
  let idx = 0;

  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    acc += Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y);
    if (acc < nextAt) continue;
    nextAt += every;
    idx++;

    // 相邻采样点的中点作为鳍根
    const mx = (a.p.x + b.p.x) / 2;
    const my = (a.p.y + b.p.y) / 2;
    const dx = b.p.x - a.p.x;
    const dy = b.p.y - a.p.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const nx = -ty * normalSide;
    const ny = tx * normalSide;

    // 起伏：长短交替，避免一排鳍像梳齿；指数用无理数错开，不会出现周期
    const vary = 0.7 + ((idx * 7) % 5) * 0.11;
    const h = height * vary * girth;
    // 鳍根比间距略宽，相邻两片互相搭接成一条鳍膜；
    // 但也不能宽到每片都孤零零地"长出"一个圆瓣。
    const rootHalf = every * 0.5;
    const rootAcross = halfW - 1.0;

    const at = (along: number, across: number) => ({
      x: mx + tx * along + nx * across,
      y: my + ty * along + ny * across,
    });

    // 每片鳍 = 「一齿」：从根部沿背线走到鳍尖（向后上方），再沿背线回到下一片起点。
    // 连续采样时相邻两片共享起点，拼起来就是一条带锯齿尖的鳍膜。
    // 之前用圆头贝塞尔，鳍与鳍之间糊成一条边；改用尖齿才有"鳍"的轮廓。
    // 一齿 = 根部两点 + 一个朝背侧（垂直背线）的尖。
    // 齿的**前缘近乎竖直**、后缘斜着贴回背线——每个齿都是一面小帆，
    // 整排连起来是锯齿状鳍膜。若要"朝上游斜"，尖就沿切线偏 -tx。
    const r0 = at(-rootHalf, rootAcross);
    const r1 = at(rootHalf, rootAcross);
    // 齿尖：主要朝法线（背侧），略带一点上游偏移
    const tip = at(-rootHalf * 0.35, halfW + h);
    const cFront = at(-rootHalf * 0.62, halfW + h * 0.45);
    const cBack = at(rootHalf * 0.15, halfW + h * 0.62);

    out.push({
      index: idx,
      d:
        `M ${r0.x.toFixed(1)} ${r0.y.toFixed(1)} ` +
        `Q ${cFront.x.toFixed(1)} ${cFront.y.toFixed(1)} ${tip.x.toFixed(1)} ${tip.y.toFixed(1)} ` +
        `Q ${cBack.x.toFixed(1)} ${cBack.y.toFixed(1)} ${r1.x.toFixed(1)} ${r1.y.toFixed(1)} Z`,
      edge: `M ${tip.x.toFixed(1)} ${tip.y.toFixed(1)} Q ${cFront.x.toFixed(1)} ${cFront.y.toFixed(
        1
      )} ${((r0.x + r1.x) / 2).toFixed(1)} ${((r0.y + r1.y) / 2).toFixed(1)}`,
    });
  }
  return out;
};

/**
 * 背鳍：**一条连续的波浪鳍膜**。
 *
 * 用户明确说过龙身不要"好多突刺"。独立尖齿（无论朝向）都会读成锯条或荆棘。
 * 所以这里改成**一整条**闭合路径：沿背侧边缘出发，高度按正弦起伏，
 * 再沿背线回来。鳍与鳍之间没有断口，只有起伏——像真龙背上那层薄鳍。
 */
export interface FinRibbon {
  /** 整条鳍膜的闭合路径 */
  d: string;
  /** 鳍脊受光边（沿鳍膜外缘的一条弧） */
  edge: string;
}

export const buildDorsalRibbon = (d: string, options: FinOptions): FinRibbon | null => {
  const { bodyWidth, step, normalSide, height = 9, girth = 1 } = options;
  const samples = sampleEdge(d, step, normalSide);
  if (samples.length < 6) return null;

  const halfW = bodyWidth / 2;
  const waveLen = Math.max(20, bodyWidth * 1.0);   // 一个起伏的弧长
  const H = height * girth;

  // 沿曲线累计弧长，用于正弦相位
  let acc = 0;
  const outer: string[] = [];
  const inner: string[] = [];
  for (let i = 0; i < samples.length; i++) {
    const smp = samples[i];
    if (i > 0) {
      const prev = samples[i - 1];
      acc += Math.hypot(smp.p.x - prev.p.x, smp.p.y - prev.p.y);
    }
    // 端部 12% 渐隐到 0：鳍不会在头尾突然截断
    const t = samples.length > 1 ? i / (samples.length - 1) : 0;
    const fade = Math.min(1, t / 0.12, (1 - t) / 0.12);
    // 每个起伏是 1 个正弦半波（只取上半波，永远高于背线）
    const ph = (acc / waveLen) * Math.PI * 2;
    const rise = Math.abs(Math.sin(ph));   // 0..1..0，像一波一波的鳍
    // 起伏从 0.18 到 1：峰与谷之间有明显高低差，鳍膜才是"一波一波"的
    const h = H * (0.18 + 0.82 * rise) * Math.max(0, fade);

    // 内缘贴住背线（比体表外沿内收 1px），外缘只比它高出 h——
    // 鳍膜必须**窄**：占满半个身体就成了"披风"，看不出是背鳍。
    const ix = smp.p.x + smp.nx * (halfW - 1.0);
    const iy = smp.p.y + smp.ny * (halfW - 1.0);
    const ox = smp.p.x + smp.nx * (halfW - 1.0 + h);
    const oy = smp.p.y + smp.ny * (halfW - 1.0 + h);
    outer.push(`${ox.toFixed(1)} ${oy.toFixed(1)}`);
    inner.push(`${ix.toFixed(1)} ${iy.toFixed(1)}`);
  }
  // 闭合：外缘用平滑样条串起来（不能直接 L，否则正弦的峰就是尖齿），
  // 再沿内缘回到起点。这样整条鳍膜的轮廓是一条圆滑的波浪。
  const smooth = (pts: string[]): string => {
    if (pts.length < 3) return `M ${pts.join(' L ')}`;
    const out: string[] = [`M ${pts[0]}`];
    for (let i = 1; i < pts.length - 1; i++) {
      const [bx, by] = pts[i].split(' ').map(Number);
      const [cx, cy] = pts[i + 1].split(' ').map(Number);
      out.push(`Q ${bx} ${by} ${((bx + cx) / 2).toFixed(1)} ${((by + cy) / 2).toFixed(1)}`);
    }
    out.push(`L ${pts[pts.length - 1]}`);
    return out.join(' ');
  };
  const ribbon = `${smooth(outer)} L ${inner.slice().reverse().join(' L ')} Z`;
  const edge = smooth(outer);
  return { d: ribbon, edge };
};
