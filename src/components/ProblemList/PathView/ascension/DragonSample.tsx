import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createDragonScene, DragonScene, SCENE_ASPECT, ScreenPoint } from './dragonScene';
import { DragonBackdrop, DragonSea } from './DragonBackdrop';
import { segmentEdges, sequentialFills } from './dragonProgress';
import './DragonSample.css';

/** 样张用的 14 条路径题数（与题库分类大致相当），只决定分段长度。 */
const SAMPLE_COUNTS = [3, 4, 5, 9, 14, 15, 4, 8, 6, 5, 3, 4, 15, 5];

/**
 * 「点睛化龙」视觉样张：用一个进度滑块按顺序点亮各段，
 * 只验证造型、点亮状态与场景。路由 /#/dragon-sample?front=0.46&focus=gate
 */
const DragonSample: React.FC = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DragonScene | null>(null);
  const [width, setWidth] = useState(0);
  const query = new URLSearchParams(window.location.hash.split('?')[1] || '');
  const [front, setFront] = useState(() => {
    const q = query.get('front');
    return q === null ? 0.46 : Math.min(1.02, Math.max(0, Number(q)));
  });
  const [head, setHead] = useState<ScreenPoint>();
  const height = Math.round(width * SCENE_ASPECT);
  const edges = useMemo(() => segmentEdges(SAMPLE_COUNTS), []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(900, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || width < 200) return;
    let scene: DragonScene;
    try {
      scene = createDragonScene(mount, { width, height, edges, fills: sequentialFills(edges, front), focus: query.get('focus') });
    } catch { return; }
    sceneRef.current = scene;
    setHead(scene.anchors.head);
    mount.dataset.ready = 'true';
    return () => { scene.dispose(); sceneRef.current = null; delete mount.dataset.ready; };
    // front 由下方 effect 实时写入，不重建场景
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, edges]);

  useEffect(() => {
    sceneRef.current?.dragon.setProgress(sequentialFills(edges, front));
  }, [front, edges]);

  return (
    <div className="dragon-sample-page" ref={wrapRef}>
      <div className="dragon-sample-controls">
        <label htmlFor="ds-front">点亮进度</label>
        <input id="ds-front" type="range" min={0} max={1.02} step={0.005} value={front}
          onChange={e => setFront(Number(e.target.value))} />
        <span className="dragon-sample-value">{Math.round(Math.min(1, front) * 100)}%</span>
        <button type="button" onClick={() => setFront(0)}>全未解锁</button>
        <button type="button" onClick={() => setFront(0.46)}>进行中</button>
        <button type="button" onClick={() => setFront(1.02)}>全部完成</button>
      </div>
      {width > 0 && (
        <div className="dragon-sample-stage" style={{ width, height }}>
          <DragonBackdrop width={width} height={height} head={head} />
          <div className="ds-layer ds-canvas" ref={mountRef} />
          <DragonSea width={width} height={height} />
        </div>
      )}
    </div>
  );
};

export default DragonSample;
