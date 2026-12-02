import React, { useMemo } from 'react';
import { LearningPath } from '../data/learningPaths';
import AscensionNode from './AscensionNode';
import { OverviewCompletionStats, OverviewPathStats } from './OverviewPathNode';
import DragonRoadmap, { RoadmapPath } from './ascension/DragonRoadmap';
import './PathOverview.css';

interface PathOverviewProps {
  pathsWithProblems: Array<{
    path: LearningPath;
    problems: any[];
    stats: OverviewPathStats;
  }>;
  currentLang: string;
  onPathClick: (pathId: string) => void;
  getStatsForProblems: (problemIds: string[]) => OverviewCompletionStats;
  // 返回时需要滚动到的路径ID
  scrollToPathId?: string;
}

/**
 * 路径总览（化龙之路）：每条学习路径是龙身一个部位，做题逐件描金，
 * 每过一个大关跃一次龙门、多长一爪；飞升目标卡片在场景下方。
 */
const PathOverview: React.FC<PathOverviewProps> = ({
  pathsWithProblems,
  currentLang,
  onPathClick,
  getStatsForProblems,
  scrollToPathId,
}) => {
  const roadmap = useMemo<RoadmapPath[]>(
    () =>
      pathsWithProblems.map(item => {
        const done = getStatsForProblems(item.problems.map((p: any) => p.questionFrontendId));
        return { path: item.path, total: item.stats.total, completed: done.completed };
      }),
    [pathsWithProblems, getStatsForProblems]
  );

  const overall = useMemo(() => {
    const total = roadmap.reduce((s, p) => s + p.total, 0);
    const completed = roadmap.reduce((s, p) => s + p.completed, 0);
    return { total, completed, percentage: total ? (completed / total) * 100 : 0 };
  }, [roadmap]);

  return (
    <div className="path-overview-container">
      <div className="path-overview-header">
        <h2 className="path-overview-title">
          {currentLang === 'zh' ? '算法学习之旅' : 'Algorithm Learning Journey'}
        </h2>
        <p className="path-overview-subtitle">
          {currentLang === 'zh'
            ? '每做一题，金龙长一分；每过一关，跃一次龙门'
            : 'Every problem grows the dragon; every level, it leaps the gate'}
        </p>
      </div>

      <DragonRoadmap
        paths={roadmap}
        currentLang={currentLang}
        onOpen={onPathClick}
        focusPathId={scrollToPathId}
      />

      {roadmap.length > 0 && (
        <div className="path-overview-goal">
          <AscensionNode
            currentLang={currentLang}
            completionPercentage={overall.percentage}
            totalProblems={overall.total}
            completedProblems={overall.completed}
          />
        </div>
      )}
    </div>
  );
};

export default PathOverview;
