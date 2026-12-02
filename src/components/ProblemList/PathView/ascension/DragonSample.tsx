import React, { useMemo, useState } from 'react';
import { learningPaths } from '../../data/learningPaths';
import DragonRoadmap, { RoadmapPath } from './DragonRoadmap';
import { sequentialCompleted } from './dragonGrowth';
import { goalPlaqueOf } from './goalPlaque';
import { DEFAULT_GOAL } from '../AscensionNode/types';
import './DragonSample.css';

/** 样张用的 14 条路径题数（与题库分类大致相当） */
const SAMPLE_COUNTS = [3, 4, 5, 9, 14, 15, 4, 8, 6, 5, 3, 4, 15, 5];
const SAMPLE_GOAL = goalPlaqueOf(DEFAULT_GOAL, true, null);

/**
 * 「化龙之路」样张：用进度滑块模拟做题，走与总览完全相同的组件与补播流程。
 * 路由 /#/dragon-sample?front=0.3&focus=grasp
 * 「上次看到的进度」单独存一份，不影响真实总览。
 */
const DragonSample: React.FC = () => {
  const query = new URLSearchParams(window.location.hash.split('?')[1] || '');
  const [front, setFront] = useState(() => {
    const q = query.get('front');
    return q === null ? 0.3 : Math.min(1, Math.max(0, Number(q)));
  });
  const paths: RoadmapPath[] = useMemo(() => {
    const done = sequentialCompleted(SAMPLE_COUNTS, front);
    return learningPaths.slice(0, SAMPLE_COUNTS.length).map((path, i) => ({ path, total: SAMPLE_COUNTS[i], completed: done[i] }));
  }, [front]);
  const totalAll = SAMPLE_COUNTS.reduce((a, b) => a + b, 0);
  const step = (n: number) => setFront(f => Math.min(1, Math.max(0, f + n / totalAll)));

  return (
    <div className="dragon-sample-page">
      <div className="dragon-sample-controls">
        <label htmlFor="ds-front">做题进度</label>
        <input id="ds-front" type="range" min={0} max={1} step={1 / totalAll} value={front}
          onChange={e => setFront(Number(e.target.value))} />
        <span className="dragon-sample-value">{Math.round(front * totalAll)}/{totalAll}</span>
        <button type="button" onClick={() => step(1)}>做一题</button>
        <button type="button" onClick={() => step(-1)}>取消一题</button>
        <button type="button" onClick={() => setFront(0)}>清零</button>
        <button type="button" onClick={() => setFront(1)}>全部完成</button>
      </div>
      <DragonRoadmap
        paths={paths}
        currentLang="zh"
        onOpen={() => {}}
        storageKey="dragon-sample-seen"
        reviewFocus={query.get('focus')}
        goal={SAMPLE_GOAL}
      />
    </div>
  );
};

export default DragonSample;
