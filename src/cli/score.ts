import type { RawProfileSkill } from '../profile/types';
import type { SeniorityTier } from '../skills/types';
import type { ScanResult, TechSignal } from './scan';
import type { LocalDevGridPayload } from './types';

const MAX_SKILLS = 14;
const MIN_LEVEL = 3;

// Referencias logarítmicas calibradas para evitar inflación por volumen bruto o commits aislados
const VOLUME_REF = 120 * 25 + 30_000;
const MONTHS_REF = 24;
const REPOS_REF = 8;
const RECENT_COMMITS_REF = 15;

function resolveOverallTier(level: number): SeniorityTier {
  if (level >= 85) return 'Senior';
  if (level >= 60) return 'Semi Senior';
  if (level >= 35) return 'Mid';
  return 'Junior';
}

export function inferExperienceCeiling(
  firstCommitDate: string | null,
  now = new Date(),
  activeMonthsCount?: number
): number {
  if (!firstCommitDate || !/^\d{4}-\d{2}-\d{2}$/.test(firstCommitDate)) {
    return 48;
  }

  const [y, m, d] = firstCommitDate.split('-').map(Number);
  const first = new Date(y, m - 1, d);
  const elapsedMs = now.getTime() - first.getTime();
  const years = elapsedMs / (365.25 * 24 * 60 * 60 * 1000);

  let dateCeiling = 95;
  if (years < 1) dateCeiling = 48;
  else if (years < 3) dateCeiling = 65;
  else if (years < 5) dateCeiling = 82;

  if (typeof activeMonthsCount !== 'number') {
    return dateCeiling;
  }

  // Frena techos inflados cuando el primer commit es antiguo pero hubo largos períodos sin actividad
  let activityCeiling = 95;
  if (activeMonthsCount < 6) activityCeiling = 50;
  else if (activeMonthsCount < 12) activityCeiling = 65;
  else if (activeMonthsCount < 24) activityCeiling = 82;

  return Math.min(dateCeiling, activityCeiling);
}

export function scoreTechnology(signal: TechSignal, ceiling: number): number {
  if (signal.commits <= 0) return 0;

  const volumeRaw = Math.min(
    1,
    Math.log1p(signal.commits * 25 + signal.lines) / Math.log1p(VOLUME_REF)
  );
  const volumeScore = Math.pow(volumeRaw, 1.35);
  const monthsScore = Math.min(
    1,
    Math.log1p(signal.activeMonths.size) / Math.log1p(MONTHS_REF)
  );
  const reposScore = Math.min(
    1,
    Math.log1p(signal.repos.size) / Math.log1p(REPOS_REF)
  );
  // Comparar contra un umbral fijo evita que 1 solo commit reciente sature el 100% de recencia
  const recencyScore = Math.min(1, signal.recentCommits / RECENT_COMMITS_REF);

  const composite =
    0.5 * volumeScore +
    0.25 * monthsScore +
    0.1 * reposScore +
    0.15 * recencyScore;

  const scaled = Math.round(MIN_LEVEL + composite * (ceiling - MIN_LEVEL));
  return Math.max(MIN_LEVEL, Math.min(98, scaled));
}

function formatUsageDetail(signal: TechSignal): string {
  const commitLabel = signal.commits === 1 ? '1 commit' : `${signal.commits} commits`;
  const repoLabel = signal.repos.size === 1 ? '1 repo' : `${signal.repos.size} repos`;
  return `${commitLabel} · ${repoLabel}`;
}

export function buildLocalPayload(
  scan: ScanResult,
  displayName: string,
  now = new Date()
): LocalDevGridPayload {
  const ceiling = inferExperienceCeiling(
    scan.firstCommitDate,
    now,
    scan.activeMonthsCount
  );

  // El nivel general conserva el cálculo calibrado de seniority sobre las señales activas
  const allSignals = [...scan.techSignals.values()].filter((s) => s.commits > 0);
  const scoredTop = allSignals
    .map((signal) => scoreTechnology(signal, ceiling))
    .filter((score) => score > 0)
    .sort((a, b) => b - a)
    .slice(0, MAX_SKILLS);
  const overallLevel =
    scoredTop.length > 0
      ? Math.round(scoredTop.reduce((acc, s) => acc + s, 0) / scoredTop.length)
      : 0;
  const overallTier = resolveOverallTier(overallLevel);

  // Las filas por tecnología muestran la cuota real de uso (50% commits + 50% líneas),
  // excluyendo Git porque abarca el 100% de los commits.
  const nonGitSignals = allSignals.filter((s) => s.name !== 'Git');
  const usagePool = nonGitSignals.length > 0 ? nonGitSignals : allSignals;
  const sumCommits = usagePool.reduce((acc, s) => acc + s.commits, 0);
  const sumLines = usagePool.reduce((acc, s) => acc + s.lines, 0);

  const rankedUsage = usagePool
    .map((signal) => {
      const commitShare = sumCommits > 0 ? signal.commits / sumCommits : 0;
      const lineShare = sumLines > 0 ? signal.lines / sumLines : commitShare;
      const rawShare = (0.5 * commitShare + 0.5 * lineShare) * 100;
      return {
        signal,
        rawShare,
        level: Math.max(1, Math.round(rawShare)),
      };
    })
    .sort((a, b) => {
      if (b.rawShare !== a.rawShare) return b.rawShare - a.rawShare;
      if (b.signal.commits !== a.signal.commits) return b.signal.commits - a.signal.commits;
      return a.signal.name.localeCompare(b.signal.name);
    })
    .slice(0, MAX_SKILLS);

  const skills: RawProfileSkill[] = rankedUsage.map(({ signal, level }) => ({
    name: signal.name,
    level,
    detail: formatUsageDetail(signal),
  }));

  const topNames = skills
    .filter((s) => s.name !== 'Git')
    .slice(0, 3)
    .map((s) => s.name);
  const repoCount = scan.activeRepoCount || scan.scannedRepoCount;
  const repoLabel = repoCount === 1 ? '1 repo local' : `${repoCount} repos locales`;
  const scopeSuffix = scan.yearFilter !== undefined ? ` · ${scan.yearFilter}` : '';
  const subtitle =
    topNames.length > 0
      ? `${topNames.join(', ')} · ${repoLabel}${scopeSuffix}`
      : `Análisis local · ${repoLabel}${scopeSuffix}`;

  return {
    mode: 'local-cli',
    generatedAt: now.toISOString(),
    repoCount,
    firstCommitDate: scan.firstCommitDate,
    displayName,
    overallLevel,
    ...(scan.yearFilter !== undefined ? { yearFilter: scan.yearFilter } : {}),
    profile: {
      user: displayName,
      subtitle,
      overallTier,
      skills,
    },
    activityByYear: scan.activityByYear,
  };
}
