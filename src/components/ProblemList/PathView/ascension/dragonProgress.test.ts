import { currentSegment, isLitAt, segmentAt, segmentEdges, sequentialFills } from './dragonProgress';

describe('dragonProgress', () => {
  const counts = [4, 16, 1, 9];
  const edges = segmentEdges(counts);

  test('edges span 0→1, lengths ∝ sqrt(problem count), none shorter than 70% of the mean', () => {
    expect(edges).toHaveLength(5);
    expect(edges[0]).toBe(0);
    expect(edges[4]).toBe(1);
    const lens = edges.slice(1).map((e, i) => e - edges[i]);
    // sqrt: 2, 4, 1, 3（均值 2.5，下限 1.75）→ 2, 4, 1.75, 3，合计 10.75
    expect(lens[0]).toBeCloseTo(2 / 10.75);
    expect(lens[1]).toBeCloseTo(4 / 10.75);
    expect(lens[2]).toBeCloseTo(1.75 / 10.75);
    expect(lens[3]).toBeCloseTo(3 / 10.75);
  });

  test('a path with zero problems still gets a pickable segment', () => {
    const e = segmentEdges([0, 4]);
    expect(e[1]).toBeGreaterThan(0.2);
  });

  test('segmentAt maps spine t to the owning path, boundaries go to the later one, head goes to the last', () => {
    expect(segmentAt(edges, 0)).toBe(0);
    expect(segmentAt(edges, edges[1] - 1e-6)).toBe(0);
    expect(segmentAt(edges, edges[1])).toBe(1);
    expect(segmentAt(edges, (edges[2] + edges[3]) / 2)).toBe(2);
    expect(segmentAt(edges, 1)).toBe(3);
  });

  test('each segment lights from its own start, independent of the others (out-of-order progress)', () => {
    // 只做完了第 3 条路径的一半，前两条一题未做
    const fills = [0, 0, 0.5, 0];
    const at = (seg: number, f: number) => edges[seg] + f * (edges[seg + 1] - edges[seg]);
    expect(isLitAt(edges, fills, at(0, 0.5))).toBe(false);
    expect(isLitAt(edges, fills, at(2, 0.25))).toBe(true);   // 第 3 段前半
    expect(isLitAt(edges, fills, at(2, 0.75))).toBe(false);  // 第 3 段后半
    expect(isLitAt(edges, fills, at(3, 0.5))).toBe(false);
  });

  test('a completed segment is lit all the way to its end, including the head at t=1', () => {
    expect(isLitAt(edges, [0, 0, 0, 1], 1)).toBe(true);
    expect(isLitAt(edges, [1, 1, 1, 0.99], 1)).toBe(false);
  });

  test('current segment is the first unfinished path; -1 when all done', () => {
    expect(currentSegment([1, 0.5, 0, 0])).toBe(1);
    expect(currentSegment([1, 1, 0, 1])).toBe(2);
    expect(currentSegment([1, 1, 1, 1])).toBe(-1);
  });

  test('sequentialFills advances one segment at a time', () => {
    expect(sequentialFills(edges, 0)).toEqual([0, 0, 0, 0]);
    const mid = sequentialFills(edges, (edges[1] + edges[2]) / 2);
    expect(mid[0]).toBe(1);
    expect(mid[1]).toBeCloseTo(0.5);
    expect(mid[2]).toBe(0);
    expect(sequentialFills(edges, 1)).toEqual([1, 1, 1, 1]);
  });
});
