import { growthEvents, GrowthPath, levelsPassed, nextPathIndex, PATH_PARTS, partVisible, sequentialCompleted, stageOf } from './dragonGrowth';

const IDS = Object.keys(PATH_PARTS);
const TOTALS = [3, 4, 5, 9, 14, 15, 4, 8, 6, 5, 3, 4, 15, 5];
const make = (completed: number[]): GrowthPath[] => IDS.map((id, i) => ({ id, total: TOTALS[i], completed: completed[i] ?? 0 }));
const none = () => make([]);
const full = (upTo: number) => make(TOTALS.map((t, i) => (i < upTo ? t : 0)));

describe('dragonGrowth', () => {
  test('every learning path maps to a distinct dragon part, four big levels in learning order', () => {
    const parts = Object.values(PATH_PARTS).map(s => s.part);
    expect(new Set(parts).size).toBe(14);
    const levels = Object.values(PATH_PARTS).map(s => s.level);
    expect(levels).toEqual([...levels].sort());
    expect(new Set(levels)).toEqual(new Set([1, 2, 3, 4]));
  });

  test('stage advances only when every path in a big level is complete', () => {
    expect(stageOf(none())).toBe(1);
    expect(stageOf(full(3))).toBe(1);            // 第一关差一条
    expect(stageOf(full(4))).toBe(2);            // 第一关 4 条做完 → 三爪龙
    expect(stageOf(full(7))).toBe(3);
    expect(stageOf(full(11))).toBe(4);
    expect(stageOf(full(14))).toBe(5);           // 点睛
  });

  test('big levels pass out of order', () => {
    // 只做完第二关（链表、二叉树、图论），第一关一题没做
    const c = TOTALS.map((t, i) => (i >= 4 && i <= 6 ? t : 0));
    expect(levelsPassed(make(c))).toBe(1);
    expect(stageOf(make(c))).toBe(2);
  });

  test('parts of later levels stay hidden until reached, unless their path has progress; limbs grow at stage 2', () => {
    const p = none();
    expect(partVisible('tail', 1, p)).toBe(true);
    expect(partVisible('spikes', 1, p)).toBe(false);
    expect(partVisible('spikes', 2, p)).toBe(true);
    expect(partVisible('hindLimbs', 1, p)).toBe(false);
    expect(partVisible('hindLimbs', 2, p)).toBe(true);
    expect(partVisible('pearl', 3, p)).toBe(false);
    const withDp = make(TOTALS.map((_, i) => (IDS[i] === 'dynamic-programming' ? 1 : 0)));
    expect(partVisible('pearl', 1, withDp)).toBe(true);
  });

  test('next path is the first unfinished one in learning order', () => {
    expect(nextPathIndex(none())).toBe(0);
    expect(nextPathIndex(full(5))).toBe(5);
    expect(nextPathIndex(full(14))).toBe(-1);
  });

  test('growth events: strokes, then gems, then one leap per big level passed', () => {
    const ev = growthEvents(full(2), full(7));
    expect(ev.map(e => e.kind)).toEqual(['stroke', 'gem', 'leap', 'leap']);
    expect(ev[1]).toEqual({ kind: 'gem', from: 2, to: 7 });
    expect(ev.filter(e => e.kind === 'leap')).toEqual([{ kind: 'leap', toStage: 2 }, { kind: 'leap', toStage: 3 }]);
    const stroke = ev[0] as Extract<typeof ev[number], { kind: 'stroke' }>;
    expect(stroke.from[1]).toBe(1);
    expect(stroke.from[2]).toBe(0);
    expect(stroke.to[6]).toBe(1);
  });

  test('a single new problem yields only a stroke', () => {
    const before = make([1]);
    const after = make([2]);
    const ev = growthEvents(before, after);
    expect(ev).toHaveLength(1);
    expect(ev[0].kind).toBe('stroke');
  });

  test('un-completing problems replays nothing', () => {
    expect(growthEvents(full(7), full(3))).toEqual([]);
    expect(growthEvents(make([3]), make([1]))).toEqual([]);
  });

  test('sequentialCompleted fills paths in order by problem count', () => {
    expect(sequentialCompleted([3, 4, 5], 0)).toEqual([0, 0, 0]);
    expect(sequentialCompleted([3, 4, 5], 0.5)).toEqual([3, 3, 0]);
    expect(sequentialCompleted([3, 4, 5], 1)).toEqual([3, 4, 5]);
  });
});
