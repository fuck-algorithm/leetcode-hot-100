import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CompanyLogoMap } from '../AscensionNode/CompanyLogos';
import { AscensionGoal, PRESET_COMPANIES } from '../AscensionNode/types';
import { GoalPlaque } from './dragonScene';

/** 飞升目标 → 龙门匾额内容：预置公司用其 SVG 标识，自定义用上传图或 emoji */
export function goalPlaqueOf(goal: AscensionGoal, zh: boolean, customLogoImage: string | null): GoalPlaque {
  const preset = goal.companyId ? PRESET_COMPANIES.find(c => c.id === goal.companyId) : undefined;
  if (preset) {
    const Logo = CompanyLogoMap[preset.id];
    const svg = Logo ? renderToStaticMarkup(<Logo size={128} />).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ') : null;
    return {
      name: zh ? preset.name : preset.nameEn,
      imageSrc: svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null,
      text: preset.logo,
    };
  }
  return {
    name: goal.customName || (zh ? '设置目标' : 'Set Goal'),
    imageSrc: customLogoImage,
    text: goal.customLogo || '🎯',
  };
}
