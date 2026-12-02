import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LearningPath } from '../../data/learningPaths';
import { createDragonScene, DragonScene, SCENE_ASPECT, ScreenPoint } from './dragonScene';
import { DragonBackdrop, DragonSea } from './DragonBackdrop';
import { currentSegment, segmentEdges } from './dragonProgress';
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
  /** 从路径详情返回时，滚动并高亮该段 */
  focusPathId?: string;
}

/**
 * 闯关总览：整条龙就是全部学习路径，从尾到头依次一段一条路径。
 * - 做完的题按比例点亮所在段；第一条没做完的路径呼吸发光（下一步）
 * - 悬停龙身某段：描金高亮 + 底部卷轴（路径名、进度、进入）；点击直接进入
 * - 触屏：点一下选中并弹出卷轴，再点「进入」
 * - 键盘/读屏：画布外一组按钮，与龙身各段一一对应
 * 场景里不放常驻文字。
 */
const DragonRoadmap: React.FC<Props> = ({ paths, currentLang, onOpen, focusPathId }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DragonScene | null>(null);
  const [width, setWidth] = useState(0);
  const [head, setHead] = useState<ScreenPoint>();
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState(-1);
  const [selected, setSelected] = useState(-1);
  const height = Math.round(width * SCENE_ASPECT);
  const zh = currentLang === 'zh';

  const countsKey = paths.map(p => p.total).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const edges = useMemo(() => segmentEdges(paths.map(p => p.total)), [countsKey]);
  const fills = useMemo(() => paths.map(p => (p.total ? p.completed / p.total : 0)), [paths]);
  const current = currentSegment(fills);
  const active = hover >= 0 ? hover : selected;
  const cardIndex = active >= 0 ? active : current;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(900, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || width < 200 || !paths.length) return;
    let scene: DragonScene;
    try {
      scene = createDragonScene(mount, { width, height, edges, fills });
    } catch {
      setFailed(true);
      return;
    }
    sceneRef.current = scene;
    setHead(scene.anchors.head);
    mount.dataset.ready = 'true';
    return () => { scene.dispose(); sceneRef.current = null; delete mount.dataset.ready; };
    // 进度由下方 effect 写入 uniform，不重建场景
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, edges]);

  useEffect(() => { sceneRef.current?.dragon.setProgress(fills); }, [fills, width]);
  useEffect(() => { sceneRef.current?.dragon.setHover(active); }, [active, width]);

  // 从详情页返回：滚到该段并选中
  useEffect(() => {
    if (!focusPathId || !sceneRef.current || !mountRef.current) return;
    const i = paths.findIndex(p => p.path.id === focusPathId);
    if (i < 0) return;
    const pt = sceneRef.current.segmentScreenPoint(i);
    const top = mountRef.current.getBoundingClientRect().top + window.scrollY + pt.y - window.innerHeight / 2;
    window.scrollTo({ top, behavior: 'auto' });
    setSelected(i);
  }, [focusPathId, paths, width]);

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
      if (!p || !sceneRef.current) return;
      setHover(sceneRef.current.pickSegment(p.x, p.y));
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const onClick = useCallback((e: React.MouseEvent) => {
    const seg = sceneRef.current?.pickSegment(e.clientX, e.clientY) ?? -1;
    if (seg < 0) { setSelected(-1); return; }
    // 鼠标：点哪段进哪段；触屏：第一次点只选中，卷轴里再点「进入」
    const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch' || !window.matchMedia('(hover: hover)').matches;
    if (touch && selected !== seg) { setSelected(seg); return; }
    onOpen(paths[seg].path.id);
  }, [onOpen, paths, selected]);

  const card = cardIndex >= 0 ? paths[cardIndex] : null;
  const cardPct = card && card.total ? Math.round(card.completed / card.total * 100) : 0;
  const cardLabel = card
    ? card.completed >= card.total ? (zh ? '复习' : 'Review')
      : card.completed > 0 ? (zh ? '继续' : 'Continue') : (zh ? '开始' : 'Start')
    : '';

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
          className={`dragon-sample-stage dragon-roadmap-stage${hover >= 0 ? ' is-pointing' : ''}`}
          style={{ width, height }}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(-1)}
          onClick={onClick}
        >
          <DragonBackdrop width={width} height={height} head={head} />
          <div className="ds-layer ds-canvas" ref={mountRef} data-testid="dragon-canvas" />
          <DragonSea width={width} height={height} />
        </div>
      )}

      {/* 键盘与读屏：与龙身各段一一对应，聚焦即高亮该段 */}
      <ol className="dragon-roadmap-a11y">
        {paths.map((p, i) => (
          <li key={p.path.id}>
            <button
              type="button"
              onFocus={() => setSelected(i)}
              onBlur={() => setSelected(s => (s === i ? -1 : s))}
              onClick={() => onOpen(p.path.id)}
            >
              {zh ? p.path.name : p.path.nameEn} {p.completed}/{p.total}
            </button>
          </li>
        ))}
      </ol>

      {/* 底部卷轴：悬停/选中的路径；无选择时显示「下一步」 */}
      {card && (
        <div className={`dragon-scroll${active >= 0 ? ' is-active' : ''}`} role="status" aria-live="polite">
          <div className="dragon-scroll-rod" aria-hidden="true" />
          <div className="dragon-scroll-body">
            <div className="dragon-scroll-text">
              <span className="dragon-scroll-kicker">
                {active >= 0 ? `${zh ? '第' : 'Path '}${cardIndex + 1}${zh ? ' 关' : ''}` : (zh ? '下一步' : 'Next')}
              </span>
              <span className="dragon-scroll-name">{zh ? card.path.name : card.path.nameEn}</span>
              <span className="dragon-scroll-count">{card.completed}/{card.total} {zh ? '题' : 'problems'}</span>
            </div>
            <div className="dragon-scroll-bar" aria-hidden="true"><i style={{ width: `${cardPct}%` }} /></div>
            <button type="button" className="dragon-scroll-go" onClick={() => onOpen(card.path.id)}>{cardLabel}</button>
          </div>
          <div className="dragon-scroll-rod" aria-hidden="true" />
        </div>
      )}
    </div>
  );
};

export default DragonRoadmap;
