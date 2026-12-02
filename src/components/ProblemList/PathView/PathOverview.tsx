import React, { useMemo } from 'react';
import { LearningPath } from '../data/learningPaths';
import { OverviewCompletionStats, OverviewPathStats } from './OverviewPathNode';
import DragonRoadmap, { RoadmapPath } from './ascension/DragonRoadmap';
import { goalPlaqueOf } from './ascension/goalPlaque';
import GoalEditor from './AscensionNode/GoalEditor';
import { useAscensionGoal } from './AscensionNode/useAscensionGoal';
import './AscensionNode/styles.css';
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
 * 每过一个大关跃一次龙门、多长一爪；飞升目标（目标公司）写在龙门匾额上，点匾额修改。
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

  const overall = useMemo(() => ({
    total: roadmap.reduce((sum, p) => sum + p.total, 0),
    completed: roadmap.reduce((sum, p) => sum + p.completed, 0),
  }), [roadmap]);

  const { goal, editingGoal, setEditingGoal, isEditing, customLogoImage, startEditing, cancelEdit, saveGoal } = useAscensionGoal();
  const zh = currentLang === 'zh';
  const plaque = useMemo(() => goalPlaqueOf(goal, zh, customLogoImage), [goal, customLogoImage, zh]);
  const goalLabel = zh
    ? `飞升目标 · ${plaque.name}${goal.salary ? ` · 💰${goal.salary}` : ''} · ${overall.completed}/${overall.total} 题 · 点击修改`
    : `Goal · ${plaque.name}${goal.salary ? ` · 💰${goal.salary}` : ''} · ${overall.completed}/${overall.total} · click to edit`;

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
        goal={plaque}
        goalLabel={goalLabel}
        onGoalClick={startEditing}
      />

      {isEditing && (
        <GoalEditor
          currentLang={currentLang}
          editingGoal={editingGoal}
          setEditingGoal={setEditingGoal}
          onSave={saveGoal}
          onCancel={cancelEdit}
        />
      )}
    </div>
  );
};

export default PathOverview;
