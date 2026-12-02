/**
 * 龙身分段：14 条学习路径按学习顺序从尾（t=0）排到头（t=1），
 * 每段长度按题数开平方分配，且不短于平均段长的 70%——题多的路径更显眼，题少的也不至于短到点不中。
 * 每段各自记录完成度，段内从段首开始按比例点亮（不同路径可以乱序完成）。
 */
export const SEGMENT_COUNT = 14;

/** 返回 count+1 个边界，首为 0、末为 1。 */
export function segmentEdges(problemCounts: number[]): number[] {
  const raw = problemCounts.map(c => Math.sqrt(Math.max(1, c)));
  // 每段至少为平均长度的 70%：题少的路径（常落在最细的尾梢）也看得清、点得中
  const floor = 0.7 * raw.reduce((a, b) => a + b, 0) / raw.length;
  const w = raw.map(x => Math.max(floor, x));
  const total = w.reduce((a, b) => a + b, 0);
  const edges = [0];
  let acc = 0;
  w.forEach(x => { acc += x; edges.push(acc / total); });
  edges[edges.length - 1] = 1;
  return edges;
}

/** 脊柱参数 t 落在哪一段（边界属于后一段；t=1 属于最后一段）。 */
export function segmentAt(edges: number[], t: number): number {
  const n = edges.length - 1;
  for (let i = 0; i < n; i++) if (t < edges[i + 1]) return i;
  return n - 1;
}

/** t 处是否已点亮：所在段从段首起点亮了 fill 比例。 */
export function isLitAt(edges: number[], fills: number[], t: number): boolean {
  const i = segmentAt(edges, t);
  const threshold = edges[i] + fills[i] * (edges[i + 1] - edges[i]);
  return fills[i] >= 1 || t < threshold;
}

/** 第一条没做完的路径（下一步），全部完成返回 -1。 */
export function currentSegment(fills: number[]): number {
  return fills.findIndex(f => f < 1);
}

/** 样张用：单一进度值按顺序推进到各段。 */
export function sequentialFills(edges: number[], front: number): number[] {
  return edges.slice(0, -1).map((e, i) => {
    const len = edges[i + 1] - e;
    return Math.min(1, Math.max(0, (front - e) / len));
  });
}
