import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LearningPath } from '../../data/learningPaths';
import { createDragonScene, DragonScene, GoalPlaque, PLAQUE_SLOT, SCENE_ASPECT, ScreenPoint } from './dragonScene';
import { DragonBackdrop, DragonSea } from './DragonBackdrop';
import { fillOf, growthEvents, GrowthPath, stageOf, STAGE_NAMES } from './dragonGrowth';
import './DragonSample.css';
import './DragonRoadmap.css';

export interface RoadmapPath {
  path: LearningPath;
  total: number;
  completed: number;
}

interface Props {
  paths: RoadmapPath[];
  currentLang: string;
  onOpen: (pathId: string) => void;
  /** 从路径详情返回时，滚到该部位并显示其名 */
  focusPathId?: string;
  /** 记住「上次看到的进度」用的键；样张用另一个，互不干扰 */
  storageKey?: string;
  /** 审查用特写（样张） */
  reviewFocus?: string | null;
  /** 飞升目标：写在龙门匾额上 */
  goal?: GoalPlaque;
  /** 悬停匾额时錾出的目标详情 */
  goalLabel?: string;
  /** 点匾额：修改飞升目标 */
  onGoalClick?: () => void;
}

type Seen = Record<string, number>;

const loadSeen = (key: string): Seen | null => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) as Seen : null;
  } catch {
    return null;
  }
};
const saveSeen = (key: string, paths: GrowthPath[]) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(Object.fromEntries(paths.map(p => [p.id, p.completed]))));
  } catch {
    // 无痕模式等写不进去：下次只是不补播，不影响使用
  }
};

interface Label { slot: number; x: number; y: number }

/**
 * 化龙之路总览：整条龙就是全部学习路径。
 * - 每条路径是龙身一个部位，每做一题描金一件；路径做完，部位活起来、龙门嵌一颗宝珠
 * - 每通过一个大关，跃龙门化为下一形态（蛟 → 三爪 → 四爪 → 五爪 → 五爪金龙，点睛）
 * - 回到总览时把上次以来的成长补播一遍；点击可跳过
 * - 悬停部位：整件描金，部位上錾出路径名；点击进入。触屏先点选再点进入
 * - 键盘/读屏：画布外一组按钮，与各部位一一对应
 */
const DragonRoadmap: React.FC<Props> = ({ paths, currentLang, onOpen, focusPathId, storageKey = 'dragon-roadmap-seen', reviewFocus, goal, goalLabel, onGoalClick }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DragonScene | null>(null);
  const [width, setWidth] = useState(0);
  const [head, setHead] = useState<ScreenPoint>();
  const [failed, setFailed] = useState(false);
  const [label, setLabel] = useState<Label | null>(null);
  const [selected, setSelected] = useState(-1);
  const [flash, setFlash] = useState<{ text: string; out: boolean } | null>(null);
  const [hint, setHint] = useState(false);
  const height = Math.round(width * SCENE_ASPECT);
  const zh = currentLang === 'zh';

  const growth: GrowthPath[] = useMemo(
    () => paths.map(p => ({ id: p.path.id, total: p.total, completed: p.completed })),
    [paths],
  );
  const growthKey = growth.map(p => `${p.id}:${p.completed}/${p.total}`).join(',');

  // 场景当前展示的进度与形态；与真实进度不同就补播
  const shownRef = useRef<GrowthPath[] | null>(null);
  if (shownRef.current === null && growth.length) {
    const seen = loadSeen(storageKey);
    // 第一次来（或存储不可用）：直接显示当前形态，不连播
    shownRef.current = seen
      ? growth.map(p => ({ ...p, completed: Math.min(p.completed, seen[p.id] ?? 0) }))
      : growth;
  }
  const [stage, setStage] = useState(() => stageOf(shownRef.current ?? growth));
  const introRef = useRef(false);
  const [sceneVersion, setSceneVersion] = useState(0);
  const busyRef = useRef(false);
  const landedRef = useRef(false);
  const skipRef = useRef<() => void>(() => {});

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(900, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 建场景：尺寸或形态变化时重建（形态决定几何：爪数、体型）
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || width < 200 || !shownRef.current?.length) return;
    let scene: DragonScene;
    try {
      scene = createDragonScene(mount, { width, height, paths: shownRef.current, stage, intro: introRef.current, focus: reviewFocus });
    } catch {
      setFailed(true);
      return;
    }
    introRef.current = false;
    sceneRef.current = scene;
    setHead(scene.anchors.head);
    mount.dataset.ready = 'true';
    mount.dataset.stage = String(stage);
    setSceneVersion(v => v + 1);
    return () => { scene.dispose(); sceneRef.current = null; delete mount.dataset.ready; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, stage]);

  // 补播：描金 → 嵌珠 → 逐级跃龙门（每级重建一次场景，本 effect 随之再跑）
  useEffect(() => {
    const scene = sceneRef.current;
    const mount = mountRef.current;
    if (!scene || !mount || !shownRef.current) return;
    let cancelled = false;
    const from = shownRef.current;
    const target = stageOf(growth);
    const finish = () => {
      shownRef.current = growth;
      saveSeen(storageKey, growth);
      busyRef.current = false;
      mount.dataset.growing = 'false';
    };
    skipRef.current = () => {
      cancelled = true;
      scene.setProgress(growth);
      setFlash(null);
      landedRef.current = false;
      finish();
      if (stage !== target) setStage(target);
    };
    if (target < stage) {
      // 取消勾选退回了上一形态：静默切换
      shownRef.current = growth;
      saveSeen(storageKey, growth);
      setStage(target);
      return () => { cancelled = true; };
    }
    const events = growthEvents(from, growth).filter(e => e.kind !== 'leap');
    // 跃门后的新形态已建好：金光散去，露出从门上落下的新形态
    if (landedRef.current) {
      setFlash(f => (f ? { ...f, out: true } : f));
      setTimeout(() => setFlash(null), 900);
    }
    (async () => {
      busyRef.current = true;
      mount.dataset.growing = 'true';
      scene.setProgress(growth);
      for (const e of events) {
        if (cancelled) return;
        if (e.kind === 'stroke') await scene.playStroke(e.from);
        if (e.kind === 'gem') await scene.playGems(e.from, e.to);
      }
      shownRef.current = growth;
      if (cancelled) return;
      if (target > stage) {
        // 刚跃门落位的新形态：先等它落稳再跃下一级
        if (landedRef.current) await new Promise(r => setTimeout(r, 1400));
        if (cancelled) return;
        await scene.playLeap();
        if (cancelled) return;
        const next = stage + 1;
        setFlash({ text: next === 5 ? (zh ? '点睛 · 五爪金龙' : 'Awakened') : `${zh ? '化为' : 'Became'} · ${STAGE_NAMES[next - 1]}`, out: false });
        // 金光铺满后再重建：新形态的几何在光后面生成
        await new Promise(r => setTimeout(r, 600));
        if (cancelled) return;
        introRef.current = true;
        landedRef.current = true;
        setStage(next);
        return;
      }
      landedRef.current = false;
      finish();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneVersion, growthKey]);

  // 匾额写上飞升目标
  const goalKey = goal ? `${goal.name}|${goal.imageSrc ?? ''}|${goal.text ?? ''}` : '';
  useEffect(() => {
    sceneRef.current?.setGoal(goal ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneVersion, goalKey]);

  // 一题没做的新人：龙身旁錾一行提示，几秒后淡去
  useEffect(() => {
    if (sceneVersion !== 1 || growth.some(p => p.completed > 0)) return;
    setHint(true);
    const t = setTimeout(() => setHint(false), 5000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneVersion]);

  const toLocal = useCallback((p: ScreenPoint) => {
    const r = stageRef.current?.getBoundingClientRect();
    return r ? { x: p.x - r.left, y: p.y - r.top } : p;
  }, []);

  const showSlot = useCallback((slot: number) => {
    const scene = sceneRef.current;
    scene?.setHover(slot);
    const pt = slot >= 0 ? scene?.slotPoint(slot) : null;
    setLabel(pt ? { slot, ...toLocal(pt) } : null);
  }, [toLocal]);

  // 从详情页返回：滚到该部位并显示其名
  useEffect(() => {
    if (!focusPathId || !sceneRef.current) return;
    const i = paths.findIndex(p => p.path.id === focusPathId);
    const pt = i >= 0 ? sceneRef.current.slotPoint(i) : null;
    if (!pt) return;
    window.scrollTo({ top: window.scrollY + pt.y - window.innerHeight / 2, behavior: 'auto' });
    setSelected(i);
    requestAnimationFrame(() => showSlot(i));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPathId, sceneVersion]);

  // 鼠标悬停拾取：按帧节流
  const pending = useRef<{ x: number; y: number } | null>(null);
  const raf = useRef(0);
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    pending.current = { x: e.clientX, y: e.clientY };
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const p = pending.current;
      const scene = sceneRef.current;
      if (!p || !scene) return;
      const hit = scene.pick(p.x, p.y);
      scene.setHover(hit ? hit.slot : -1);
      setLabel(hit ? { slot: hit.slot, ...toLocal(hit) } : null);
    });
  }, [toLocal]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const onPointerLeave = useCallback(() => {
    if (selected >= 0) showSlot(selected);
    else { sceneRef.current?.setHover(-1); setLabel(null); }
  }, [selected, showSlot]);

  const onClick = useCallback((e: React.MouseEvent) => {
    if (busyRef.current) { skipRef.current(); return; }
    const hit = sceneRef.current?.pick(e.clientX, e.clientY);
    if (!hit) { setSelected(-1); sceneRef.current?.setHover(-1); setLabel(null); return; }
    // 鼠标：点哪个部位进哪条路径；触屏：第一次点只选中（錾出名字），再点同一部位进入
    const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch' || !window.matchMedia('(hover: hover)').matches;
    if (touch && selected !== hit.slot) {
      setSelected(hit.slot);
      sceneRef.current?.setHover(hit.slot);
      setLabel({ slot: hit.slot, ...toLocal(hit) });
      return;
    }
    if (hit.slot === PLAQUE_SLOT) { onGoalClick?.(); return; }
    onOpen(paths[hit.slot].path.id);
  }, [onOpen, onGoalClick, paths, selected, toLocal]);

  const labelPath = label && label.slot >= 0 ? paths[label.slot] : null;
  const labelGoal = label?.slot === PLAQUE_SLOT && goalLabel ? goalLabel : null;
  const nextIndex = growth.findIndex(p => fillOf(p) < 1);
  const hintPath = nextIndex >= 0 ? paths[nextIndex] : null;
  const hintPoint = hint && hintPath && sceneRef.current ? sceneRef.current.slotPoint(nextIndex) : null;

  if (failed) {
    // 无 WebGL：退回简洁的路径列表，功能不受影响
    return (
      <ol className="dragon-roadmap-fallback">
        {paths.map(p => (
          <li key={p.path.id}>
            <button type="button" onClick={() => onOpen(p.path.id)}>
              <span>{zh ? p.path.name : p.path.nameEn}</span>
              <span>{p.completed}/{p.total}</span>
            </button>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div className="dragon-roadmap" ref={wrapRef}>
      {width > 0 && (
        <div
          ref={stageRef}
          className={`dragon-sample-stage dragon-roadmap-stage${label ? ' is-pointing' : ''}`}
          style={{ width, height }}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          onClick={onClick}
        >
          <DragonBackdrop width={width} height={height} head={head} />
          <div className="ds-layer ds-canvas" ref={mountRef} data-testid="dragon-canvas" />
          <DragonSea width={width} height={height} />
          {labelPath && label && (
            <div className="dragon-engrave" style={{ left: label.x, top: label.y }} aria-hidden="true">
              <span className="dragon-engrave-name">{zh ? labelPath.path.name : labelPath.path.nameEn}</span>
              <span className="dragon-engrave-count">{labelPath.completed}/{labelPath.total}</span>
            </div>
          )}
          {labelGoal && label && (
            <div className="dragon-engrave is-below" style={{ left: label.x, top: label.y }} aria-hidden="true">
              <span className="dragon-engrave-name is-small">{labelGoal}</span>
            </div>
          )}
          {hintPoint && hintPath && !label && (
            <div className="dragon-engrave is-hint" style={{ left: toLocal(hintPoint).x, top: toLocal(hintPoint).y }} aria-hidden="true">
              <span className="dragon-engrave-name">{zh ? `从「${hintPath.path.name}」点亮第一笔` : `Start with ${hintPath.path.nameEn}`}</span>
            </div>
          )}
          {flash && <div className={`dragon-leap-flash${flash.out ? ' is-out' : ''}`} aria-hidden="true"><span>{flash.text}</span></div>}
        </div>
      )}

      {/* 键盘与读屏：与各部位一一对应，聚焦即描金该部位并錾出名字 */}
      <ol className="dragon-roadmap-a11y">
        {paths.map((p, i) => (
          <li key={p.path.id}>
            <button
              type="button"
              onFocus={() => { setSelected(i); showSlot(i); }}
              onBlur={() => { setSelected(s => (s === i ? -1 : s)); sceneRef.current?.setHover(-1); setLabel(null); }}
              onClick={() => onOpen(p.path.id)}
            >
              {zh ? p.path.name : p.path.nameEn} {p.completed}/{p.total}
            </button>
          </li>
        ))}
      </ol>
      {goalLabel && onGoalClick && (
        <button type="button" className="dragon-roadmap-a11y" onClick={onGoalClick}>{goalLabel}</button>
      )}
      <p className="dragon-roadmap-a11y" role="status" aria-live="polite">
        {zh ? `当前形态：${STAGE_NAMES[stage - 1]}` : `Current form: ${STAGE_NAMES[stage - 1]}`}
      </p>
    </div>
  );
};

export default DragonRoadmap;
