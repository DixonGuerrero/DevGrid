export const OVERALL_GRID_ROWS = 7;
export const OVERALL_SLANT_SPAN = 3.5;
export const REGULARITY_GRID_ROWS = 7;
export const REGULARITY_SLANT_SPAN = 3.5;
export const SKILL_GRID_ROWS = 3;
export const SKILL_SLANT_SPAN = 2;
export const WEEKDAY_GRID_ROWS = 2;
export const WEEKDAY_GRID_COLS = 28;
export const WEEKDAY_SLANT_SPAN = 1;
export const MAIN_GRID_COLS = 52;

export const SPECTRUM_STOPS: readonly { pos: number; rgb: readonly [number, number, number] }[] = [
  { pos: 0.0, rgb: [37, 99, 255] }, // #2563ff blue
  { pos: 0.18, rgb: [0, 229, 255] }, // #00e5ff cyan
  { pos: 0.36, rgb: [0, 230, 118] }, // #00e676 green
  { pos: 0.54, rgb: [255, 214, 0] }, // #ffd600 yellow
  { pos: 0.72, rgb: [255, 109, 0] }, // #ff6d00 orange
  { pos: 0.86, rgb: [255, 23, 68] }, // #ff1744 red/magenta
  { pos: 1.0, rgb: [168, 85, 247] }, // #a855f7 violet
];

export function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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
      return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
    }
  }

  return '#a855f7';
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

/**
 * Calcula los porcentajes de mezcla (intensidad y brillo final) para una rampa
 * adaptable a tema Dark y Light mediante CSS color-mix().
 */
export function computeRampMix(t: number): { mixPct: number; edgeBoostPct: number } {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const peakPos = 0.82;

  if (clamped <= peakPos) {
    const mixPct = Math.round(30 + (clamped / peakPos) * 70);
    return { mixPct, edgeBoostPct: 0 };
  }

  const edgeBoostPct = Math.round(((clamped - peakPos) / (1 - peakPos)) * 18);
  return { mixPct: 100, edgeBoostPct };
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

export interface SpectrumGridOptions {
  pct: number;
  rows: number;
  cols?: number;
  slantSpan: number;
  baseDelayMs?: number;
}

/**
 * Renderiza una grilla de bloques inclinada con el espectro visible (azul -> violeta).
 */
export function renderSpectrumGrid(options: SpectrumGridOptions): string {
  const { pct, rows, cols = MAIN_GRID_COLS, slantSpan, baseDelayMs = 60 } = options;
  const rowCounts = computeRowFilledCols(pct, rows, cols, slantSpan);

  const cells: string[] = [];
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) {
      const filledInRow = rowCounts[row];
      if (col < filledInRow) {
        const rowLastCol = filledInRow - 1;
        const t = rowLastCol > 0 ? col / rowLastCol : 1;
        const color = interpolateSpectrumColor(t);
        const edgeClass = col === rowLastCol ? ' is-edge' : '';
        const delayMs = baseDelayMs + col * 16 + row * 22;
        cells.push(
          `<span class="grid-cell is-filled is-spectrum${edgeClass}" style="--cell-color:${color};--delay:${delayMs}ms"></span>`
        );
      } else {
        cells.push('<span class="grid-cell"></span>');
      }
    }
  }

  return cells.join('');
}

export interface RampGridOptions {
  pct: number;
  rows: number;
  cols?: number;
  slantSpan: number;
  baseDelayMs?: number;
  colStepMs?: number;
}

/**
 * Renderiza una grilla de bloques inclinada usando variables CSS de rampa (--ramp-color)
 * para adaptarse instantáneamente a Dark y Light mode.
 */
export function renderRampGrid(options: RampGridOptions): string {
  const {
    pct,
    rows,
    cols = MAIN_GRID_COLS,
    slantSpan,
    baseDelayMs = 40,
    colStepMs = 15,
  } = options;
  const rowCounts = computeRowFilledCols(pct, rows, cols, slantSpan);

  const cells: string[] = [];
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) {
      const filledInRow = rowCounts[row];
      if (col < filledInRow) {
        const rowLastCol = filledInRow - 1;
        const effectiveSpan = Math.max(rowLastCol, 5);
        const t = rowLastCol > 0 ? 1 - (rowLastCol - col) / effectiveSpan : 1;
        const { mixPct, edgeBoostPct } = computeRampMix(t);
        const edgeClass = col === rowLastCol ? ' is-edge' : '';
        const delayMs = baseDelayMs + col * colStepMs + row * 22;
        cells.push(
          `<span class="grid-cell is-filled is-ramp${edgeClass}" style="--mix:${mixPct}%;--boost:${edgeBoostPct}%;--delay:${delayMs}ms"></span>`
        );
      } else {
        cells.push('<span class="grid-cell"></span>');
      }
    }
  }

  return cells.join('');
}

/**
 * Anima un número entero desde 0 hasta target respetando prefers-reduced-motion.
 */
export function animateNumber(
  el: HTMLElement | null,
  target: number,
  suffix = '%',
  durationMs = 740
): void {
  if (!el) return;
  const cleanTarget = Math.max(0, Math.round(target));

  if (
    cleanTarget <= 0 ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    el.textContent = `${cleanTarget}${suffix}`;
    return;
  }

  const startTime = performance.now();
  el.textContent = `0${suffix}`;

  const tick = (now: number) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = `${Math.round(eased * cleanTarget)}${suffix}`;
    if (progress < 1) {
      requestAnimationFrame(tick);
    }
  };

  requestAnimationFrame(tick);
}
