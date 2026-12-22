import type { SeniorityTier, SkillItem, SkillsConfig } from './types';

export const SENIORITY_TIERS: readonly SeniorityTier[] = [
  'Junior',
  'Mid',
  'Semi Senior',
  'Senior',
];

export function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/**
 * Clasifica un porcentaje (0-100) en su tramo de seniority.
 */
export function resolveSeniorityTier(level: number): SeniorityTier {
  const pct = clampPercentage(level);
  if (pct >= 85) return 'Senior';
  if (pct >= 60) return 'Semi Senior';
  if (pct >= 35) return 'Mid';
  return 'Junior';
}

/**
 * Calcula el resumen general por promedio de tecnologías o aplica el override manual.
 */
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

/**
 * Garantiza contraste vibrante sobre fondo #000000 (inspirado en logos.ts de yearin.ai).
 */
export function ensureVibrantOnBlack(hex: string): string {
  const clean = hex.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(clean)) return '#ffffff';

  const n = parseInt(clean.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;

  const luminance = () => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  while (luminance() < 0.34) {
    r += (255 - r) * 0.15;
    g += (255 - g) * 0.15;
    b += (255 - b) * 0.15;
  }

  return (
    '#' +
    [r, g, b]
      .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
      .join('')
  );
}
