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

export const SPECTRUM_STOPS: readonly { pos: number; rgb: readonly [number, number, number] }[] = [
  { pos: 0.0, rgb: [37, 99, 255] }, // #2563ff blue
  { pos: 0.18, rgb: [0, 229, 255] }, // #00e5ff cyan
  { pos: 0.36, rgb: [0, 230, 118] }, // #00e676 green
  { pos: 0.54, rgb: [255, 214, 0] }, // #ffd600 yellow
  { pos: 0.72, rgb: [255, 109, 0] }, // #ff6d00 orange
  { pos: 0.86, rgb: [255, 23, 68] }, // #ff1744 red/magenta
  { pos: 1.0, rgb: [168, 85, 247] }, // #a855f7 violet
];

/**
 * Interpola un color hex vibrante a lo largo del espectro visible (0 = azul, 1 = violeta).
 */
export function interpolateSpectrumColor(t: number): string {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));

  for (let i = 1; i < SPECTRUM_STOPS.length; i++) {
    const prev = SPECTRUM_STOPS[i - 1];
    const next = SPECTRUM_STOPS[i];
    if (clamped <= next.pos) {
      const localT = (clamped - prev.pos) / (next.pos - prev.pos);
      const r = Math.round(prev.rgb[0] + (next.rgb[0] - prev.rgb[0]) * localT);
      const g = Math.round(prev.rgb[1] + (next.rgb[1] - prev.rgb[1]) * localT);
      const b = Math.round(prev.rgb[2] + (next.rgb[2] - prev.rgb[2]) * localT);
      return (
        '#' +
        [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')
      );
    }
  }

  return '#a855f7';
}

/**
 * Genera un degradado de intensidad (oscuro -> color vibrante -> brillo sutil) para una tecnología.
 */
export function buildTechGradientColor(hex: string, t: number): string {
  const clean = ensureVibrantOnBlack(hex);
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const n = parseInt(clean.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;

  const peakPos = 0.82;
  let nextR: number;
  let nextG: number;
  let nextB: number;

  if (clamped <= peakPos) {
    const intensity = 0.3 + (clamped / peakPos) * 0.7;
    nextR = r * intensity;
    nextG = g * intensity;
    nextB = b * intensity;
  } else {
    const highlight = ((clamped - peakPos) / (1 - peakPos)) * 0.18;
    nextR = r + (255 - r) * highlight;
    nextG = g + (255 - g) * highlight;
    nextB = b + (255 - b) * highlight;
  }

  return (
    '#' +
    [nextR, nextG, nextB]
      .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Calcula cuántas columnas se llenan por fila para generar un borde inclinado ("/"),
 * manteniendo el promedio fiel al porcentaje.
 */
export function computeRowFilledCols(
  pct: number,
  rows: number,
  cols: number,
  slantSpan: number
): number[] {
  const clamped = clampPercentage(pct);
  if (clamped === 0) return Array(rows).fill(0);
  if (clamped === 100) return Array(rows).fill(cols);

  const base = (clamped / 100) * cols;
  if (rows <= 1) return [Math.round(base)];

  return Array.from({ length: rows }, (_, row) => {
    const offset = (0.5 - row / (rows - 1)) * slantSpan;
    return Math.min(cols, Math.max(0, Math.round(base + offset)));
  });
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
