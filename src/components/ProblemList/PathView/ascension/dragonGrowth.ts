/**
 * 化龙之路：纯逻辑（无 three.js），便于单测。
 *
 * - 14 条学习路径分四个大关；每条路径对应龙身一个部位，每做一题点亮其中一件。
 * - 形态 stage 1–5：蛟 → 三爪龙 → 四爪龙 → 五爪龙 → 五爪金龙（点睛）。
 *   stage = 1 + 已通过的大关数（大关内全部路径做完即通过，不要求顺序）。
 * - 回到总览时，把上次看到的进度与当前进度对比，得到要补播的成长事件。
 */

export type PartId =
  | 'tail' | 'whiskers' | 'body' | 'belly'
  | 'spikes' | 'antlers' | 'clouds'
  | 'mane' | 'elbow' | 'hindLimbs' | 'crown'
  | 'graspLimb' | 'pearl' | 'farLimb';

export interface PartSpec { part: PartId; level: 1 | 2 | 3 | 4 }

/** 路径 → 部位与所属大关（按学习顺序） */
export const PATH_PARTS: Record<string, PartSpec> = {
  'hash': { part: 'tail', level: 1 },                 // 尾鳍三叶：起点
  'two-pointers': { part: 'whiskers', level: 1 },     // 龙须成对
  'sliding-window': { part: 'body', level: 1 },       // 身上鳞环一段段推进
  'array': { part: 'belly', level: 1 },               // 腹甲规整排列
  'linked-list': { part: 'spikes', level: 2 },        // 背刺一节连一节
  'binary-tree': { part: 'antlers', level: 2 },       // 鹿角分叉
  'graph': { part: 'clouds', level: 2 },              // 云岛
  'backtracking': { part: 'mane', level: 3 },         // 颈鬃向后回卷
  'binary-search': { part: 'elbow', level: 3 },       // 肘毛一分为二
  'stack': { part: 'hindLimbs', level: 3 },           // 后腿甲层层叠压
  'heap': { part: 'crown', level: 3 },                // 「堆顶」冠刺
  'greedy': { part: 'graspLimb', level: 4 },          // 擒珠之爪：抓住眼前最优
  'dynamic-programming': { part: 'pearl', level: 4 }, // 龙珠层层累积
  'techniques': { part: 'farLimb', level: 4 },        // 另一只爪
};

export const STAGE_NAMES = ['蛟', '三爪龙', '四爪龙', '五爪龙', '五爪金龙'] as const;
export const LEVEL_NAMES = ['入门', '结构', '搜索', '精通'] as const;

/** 四肢是「通过第一关」的奖励：从三爪龙起就长出来（可能还是墨色，等对应路径来描金）。 */
const LIMB_PARTS: PartId[] = ['hindLimbs', 'graspLimb', 'farLimb', 'elbow'];

export interface GrowthPath { id: string; total: number; completed: number }

export const fillOf = (p: GrowthPath) => (p.total > 0 ? Math.min(1, p.completed / p.total) : 1);

/** 已通过的大关数（只看实际存在的路径；某关一条路径都没有视为已通过） */
export function levelsPassed(paths: GrowthPath[]): number {
  let n = 0;
  for (const level of [1, 2, 3, 4] as const) {
    const inLevel = paths.filter(p => PATH_PARTS[p.id]?.level === level);
    if (inLevel.every(p => fillOf(p) >= 1)) n++;
  }
  return n;
}

export function stageOf(paths: GrowthPath[]): number {
  return 1 + levelsPassed(paths);
}

/** 形态参数：体型（以尾根为锚缩放，越长越接近龙门）、爪数、幼体头大身圆 */
export const FORMS = [
  { scale: 0.5, claws: 3, headBoost: 1.35, girth: 1.55 },  // 蛟（四肢只在有进度时提前露出，按三爪）
  { scale: 0.64, claws: 3, headBoost: 1.2, girth: 1.3 },   // 三爪龙
  { scale: 0.8, claws: 4, headBoost: 1.1, girth: 1.12 },   // 四爪龙
  { scale: 0.92, claws: 5, headBoost: 1, girth: 1 },       // 五爪龙
  { scale: 1, claws: 5, headBoost: 1, girth: 1 },          // 五爪金龙
] as const;

/**
 * 部位是否显示：属于当前及之前大关的部位显示；四肢从三爪龙起显示；
 * 乱序做题时，后面大关的部位只要有进度也提前长出来（每做一题都看得见）。
 */
export function partVisible(part: PartId, stage: number, paths: GrowthPath[]): boolean {
  const entry = Object.entries(PATH_PARTS).find(([, s]) => s.part === part);
  const level = entry ? entry[1].level : 1;
  if (level <= stage) return true;
  if (LIMB_PARTS.includes(part) && stage >= 2) return true;
  const path = entry && paths.find(p => p.id === entry[0]);
  return !!path && path.completed > 0;
}

/** 下一步：按学习顺序第一条没做完的路径的下标；全部完成为 -1 */
export function nextPathIndex(paths: GrowthPath[]): number {
  return paths.findIndex(p => fillOf(p) < 1);
}

export type GrowthEvent =
  /** 若干题新完成：对应部位逐件描金 */
  | { kind: 'stroke'; from: number[]; to: number[] }
  /** 若干路径新完成：龙门嵌珠 */
  | { kind: 'gem'; from: number; to: number }
  /** 通过一个大关：跃龙门，变成下一形态 */
  | { kind: 'leap'; toStage: number };

/**
 * 上次看到的进度 → 当前进度要补播的事件。
 * 只补播增长；减少（取消勾选）静默生效，不放反向动画。
 * 顺序：先描金，再嵌珠，最后逐级跃龙门（每次只升一级）。
 */
export function growthEvents(seen: GrowthPath[], now: GrowthPath[]): GrowthEvent[] {
  const seenFill = (id: string) => {
    const p = seen.find(s => s.id === id);
    return p ? fillOf(p) : 0;
  };
  const from = now.map(p => Math.min(seenFill(p.id), fillOf(p)));
  const to = now.map(fillOf);
  const events: GrowthEvent[] = [];
  if (to.some((t, i) => t > from[i] + 1e-6)) events.push({ kind: 'stroke', from, to });
  const gemsFrom = from.filter(f => f >= 1).length;
  const gemsTo = to.filter(f => f >= 1).length;
  if (gemsTo > gemsFrom) events.push({ kind: 'gem', from: gemsFrom, to: gemsTo });
  const stageFrom = stageOf(now.map((p, i) => ({ ...p, completed: from[i] * p.total })));
  for (let s = stageFrom + 1; s <= stageOf(now); s++) events.push({ kind: 'leap', toStage: s });
  return events;
}

/** 样张用：按学习顺序推进 front（0–1，按题数加权）得到每条路径完成度 */
export function sequentialCompleted(totals: number[], front: number): number[] {
  const all = totals.reduce((a, b) => a + b, 0);
  let left = Math.round(Math.max(0, Math.min(1, front)) * all);
  return totals.map(t => { const c = Math.min(t, left); left -= c; return c; });
}
