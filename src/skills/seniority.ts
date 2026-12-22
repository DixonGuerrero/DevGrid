import { clampPercentage } from '../shared/blockGrid';
import type { SeniorityTier, SkillItem, SkillsConfig } from './types';

export const SENIORITY_TIERS: readonly SeniorityTier[] = [
  'Junior',
  'Mid',
  'Semi Senior',
  'Senior',
];

export function resolveSeniorityTier(level: number): SeniorityTier {
  const pct = clampPercentage(level);
  if (pct >= 85) return 'Senior';
  if (pct >= 60) return 'Semi Senior';
  if (pct >= 35) return 'Mid';
  return 'Junior';
}

export function resolveOverallSummary(
  config: Pick<SkillsConfig, 'skills' | 'manualOverall'>
): { level: number; tier: SeniorityTier } {
  const items: SkillItem[] = config.skills;
  const computedAvg =
    items.length > 0
      ? items.reduce((acc, item) => acc + clampPercentage(item.level), 0) / items.length
      : 0;

  const finalLevel = clampPercentage(
    typeof config.manualOverall?.level === 'number'
      ? config.manualOverall.level
      : computedAvg
  );

  const finalTier = config.manualOverall?.tier ?? resolveSeniorityTier(finalLevel);
  return { level: finalLevel, tier: finalTier };
}
