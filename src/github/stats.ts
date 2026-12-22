import { clampPercentage } from '../shared/blockGrid';
import type {
  BusiestDay,
  ContributionDay,
  DataSource,
  GitHubStats,
  RegularityGrade,
  RegularityResult,
  StreakStats,
  WeekdayStat,
} from './types';

export interface StatsOptions {
  year: string;
  source: DataSource;
  today?: Date;
}

export const REGULARITY_TIERS: readonly { grade: RegularityGrade; label: string; min: number }[] = [
  { grade: 'D', label: 'Calentando', min: 0 },
  { grade: 'C', label: 'Esporádico', min: 30 },
  { grade: 'B', label: 'Buen ritmo', min: 50 },
  { grade: 'A', label: 'Constante', min: 70 },
  { grade: 'S', label: 'Imparable', min: 85 },
];

const WEEKDAY_NAMES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const; // Lun -> Dom

/**
 * Convierte 'YYYY-MM-DD' a Date en hora local sin desfase UTC.
 */
export function parseLocalDate(isoStr: string): Date {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Formatea un Date a 'YYYY-MM-DD' en hora local.
 */
export function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveRegularityGrade(score: number): { grade: RegularityGrade; label: string } {
  const pct = clampPercentage(score);
  if (pct >= 85) return { grade: 'S', label: 'Imparable' };
  if (pct >= 70) return { grade: 'A', label: 'Constante' };
  if (pct >= 50) return { grade: 'B', label: 'Buen ritmo' };
  if (pct >= 30) return { grade: 'C', label: 'Esporádico' };
  return { grade: 'D', label: 'Calentando' };
}

/**
 * Calcula la racha máxima y la racha actual (si el período incluye hoy).
 */
export function calculateStreaks(
  sortedDays: readonly ContributionDay[],
  options: StatsOptions
): StreakStats {
  const today = options.today ?? new Date();
  let maxStreak = 0;
  let runningStreak = 0;
  const countByDate = new Map<string, number>();

  for (const day of sortedDays) {
    const count = Number(day.count) || 0;
    countByDate.set(day.date, count);

    if (count > 0) {
      runningStreak++;
      if (runningStreak > maxStreak) maxStreak = runningStreak;
    } else {
      runningStreak = 0;
    }
  }

  const currentYearStr = String(today.getFullYear());
  const showCurrentStreak =
    options.source === 'fallback' ||
    options.year === 'last' ||
    options.year === currentYearStr;

  let currentStreak = 0;
  if (showCurrentStreak && sortedDays.length > 0) {
    const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const todayIso = formatDateISO(cursor);

    if ((countByDate.get(todayIso) || 0) === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }

    while (true) {
      const iso = formatDateISO(cursor);
      if ((countByDate.get(iso) || 0) > 0) {
        currentStreak++;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }
  }

  return { maxStreak, currentStreak, showCurrentStreak };
}

/**
 * Calcula la calificación de regularidad (0-100 y grado S/A/B/C/D).
 */
export function calculateRegularityScore(
  sortedDays: readonly ContributionDay[],
  streaks: StreakStats,
  options: StatsOptions
): RegularityResult {
  const today = options.today ?? new Date();
  const todayIso = formatDateISO(today);

  let elapsedDays = sortedDays.filter((d) => d.date <= todayIso);
  if (options.source === 'fallback' && elapsedDays.length > 90) {
    elapsedDays = elapsedDays.slice(-90);
  }

  const totalElapsedDays = Math.max(1, elapsedDays.length);
  let activeDays = 0;
  let totalInWindow = 0;

  // Agrupamos por semana (domingo de inicio) para medir consistencia semanal
  const weekActivity = new Map<string, number>();
  for (const day of elapsedDays) {
    const count = Number(day.count) || 0;
    totalInWindow += count;
    if (count > 0) activeDays++;

    const dt = parseLocalDate(day.date);
    const weekStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - dt.getDay());
    const weekKey = formatDateISO(weekStart);
    weekActivity.set(weekKey, (weekActivity.get(weekKey) || 0) + count);
  }

  const totalWeeks = Math.max(1, weekActivity.size);
  let activeWeeks = 0;
  for (const weekTotal of weekActivity.values()) {
    if (weekTotal > 0) activeWeeks++;
  }

  const activeDaysRatio = activeDays / totalElapsedDays;
  const weeklyConsistency = activeWeeks / totalWeeks;

  let score = 0;
  if (totalInWindow > 0 && activeDays > 0) {
    // 70% de días activos (~5 días/semana) otorga el 100% del componente de frecuencia
    const freqNorm = Math.min(1, activeDaysRatio / 0.7);
    const weekNorm = Math.min(1, weeklyConsistency);
    const maxStreakNorm = Math.min(1, streaks.maxStreak / 30);
    const curStreakNorm = Math.min(1, streaks.currentStreak / 7);

    const raw = streaks.showCurrentStreak
      ? freqNorm * 40 + weekNorm * 30 + maxStreakNorm * 20 + curStreakNorm * 10
      : freqNorm * 45 + weekNorm * 35 + maxStreakNorm * 20;

    score = clampPercentage(raw);
  }

  const { grade, label } = resolveRegularityGrade(score);

  return {
    score,
    grade,
    label,
    activeDays,
    totalElapsedDays: elapsedDays.length,
    activeDaysPct: clampPercentage(activeDaysRatio * 100),
    activeWeeks,
    totalWeeks: weekActivity.size,
    weeklyConsistencyPct: clampPercentage(weeklyConsistency * 100),
    isFallbackWindow: options.source === 'fallback',
  };
}

export function findBusiestDay(sortedDays: readonly ContributionDay[]): BusiestDay | null {
  let best: BusiestDay | null = null;
  for (const day of sortedDays) {
    const count = Number(day.count) || 0;
    if (count > 0 && (!best || count > best.count)) {
      best = { date: day.date, count };
    }
  }
  return best;
}

export function calculateWeekdayTotals(
  sortedDays: readonly ContributionDay[]
): { weekdays: WeekdayStat[]; weekendSharePct: number } {
  const totals = [0, 0, 0, 0, 0, 0, 0];
  let sumAll = 0;

  for (const day of sortedDays) {
    const count = Number(day.count) || 0;
    if (count <= 0) continue;
    const dow = parseLocalDate(day.date).getDay();
    totals[dow] += count;
    sumAll += count;
  }

  const maxDay = Math.max(...totals, 1);
  const weekdays: WeekdayStat[] = WEEKDAY_ORDER.map((dow) => ({
    dayIndex: dow,
    name: WEEKDAY_NAMES[dow],
    count: totals[dow],
    share: totals[dow] / maxDay,
  }));

  const weekendTotal = totals[0] + totals[6];
  const weekendSharePct = sumAll > 0 ? clampPercentage((weekendTotal / sumAll) * 100) : 0;

  return { weekdays, weekendSharePct };
}

export function computeGitHubStats(
  contributions: readonly ContributionDay[],
  total: number,
  options: StatsOptions
): GitHubStats {
  const sorted = [...contributions].sort((a, b) => a.date.localeCompare(b.date));
  const streaks = calculateStreaks(sorted, options);
  const regularity = calculateRegularityScore(sorted, streaks, options);
  const busiestDay = findBusiestDay(sorted);
  const { weekdays, weekendSharePct } = calculateWeekdayTotals(sorted);
  const avgPerActiveDay = regularity.activeDays > 0 ? total / regularity.activeDays : 0;

  return {
    total,
    avgPerActiveDay,
    streaks,
    regularity,
    busiestDay,
    weekdays,
    weekendSharePct,
  };
}
