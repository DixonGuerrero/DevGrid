import type { RawProfileSkill } from '../profile/types';
import type { ScanResult, TechSignal } from './scan';
import type { LocalDevGridPayload } from './types';

const MAX_SKILLS = 14;
const MIN_LEVEL = 10;

// Referencias logarítmicas calibradas para evitar inflación por volumen bruto
const VOLUME_REF = 120 * 25 + 30_000;
const MONTHS_REF = 18;
const REPOS_REF = 6;
const RECENT_COMMITS_REF = 15;

export function inferExperienceCeiling(
  firstCommitDate: string | null,
  now = new Date()
): number {
  if (!firstCommitDate || !/^\d{4}-\d{2}-\d{2}$/.test(firstCommitDate)) {
    return 48;
  }

  const [y, m, d] = firstCommitDate.split('-').map(Number);
  const first = new Date(y, m - 1, d);
  const elapsedMs = now.getTime() - first.getTime();
  const years = elapsedMs / (365.25 * 24 * 60 * 60 * 1000);

  if (years < 1) return 48;
  if (years < 3) return 65;
  if (years < 5) return 82;
  return 95;
}

export function scoreTechnology(signal: TechSignal, ceiling: number): number {
  if (signal.commits <= 0) return 0;

  const volumeScore = Math.min(
    1,
    Math.log1p(signal.commits * 25 + signal.lines) / Math.log1p(VOLUME_REF)
  );
  const monthsScore = Math.min(
    1,
    Math.log1p(signal.activeMonths.size) / Math.log1p(MONTHS_REF)
  );
  const reposScore = Math.min(
    1,
    Math.log1p(signal.repos.size) / Math.log1p(REPOS_REF)
  );
  const recencyTarget = Math.max(1, Math.min(signal.commits, RECENT_COMMITS_REF));
  const recencyScore = Math.min(1, signal.recentCommits / recencyTarget);

  const composite =
    0.4 * volumeScore +
    0.3 * monthsScore +
    0.15 * reposScore +
    0.15 * recencyScore;

  const scaled = Math.round(MIN_LEVEL + composite * (ceiling - MIN_LEVEL));
  return Math.max(5, Math.min(98, scaled));
}

export function buildLocalPayload(
  scan: ScanResult,
  displayName: string,
  now = new Date()
): LocalDevGridPayload {
  const ceiling = inferExperienceCeiling(scan.firstCommitDate, now);

  const ranked = [...scan.techSignals.values()]
    .map((signal) => ({
      signal,
      level: scoreTechnology(signal, ceiling),
    }))
    .filter((entry) => entry.level > 0)
    .sort((a, b) => {
      if (b.level !== a.level) return b.level - a.level;
      if (b.signal.commits !== a.signal.commits) return b.signal.commits - a.signal.commits;
      return a.signal.name.localeCompare(b.signal.name);
    })
    .slice(0, MAX_SKILLS);

  const skills: RawProfileSkill[] = ranked.map(({ signal, level }) => ({
    name: signal.name,
    level,
  }));

  const topNames = skills
    .filter((s) => s.name !== 'Git')
    .slice(0, 3)
    .map((s) => s.name);
  const repoCount = scan.activeRepoCount || scan.scannedRepoCount;
  const repoLabel = repoCount === 1 ? '1 repo local' : `${repoCount} repos locales`;
  const subtitle =
    topNames.length > 0
      ? `${topNames.join(', ')} · ${repoLabel}`
      : `Análisis local · ${repoLabel}`;

  return {
    mode: 'local-cli',
    generatedAt: now.toISOString(),
    repoCount,
    firstCommitDate: scan.firstCommitDate,
    displayName,
    profile: {
      user: displayName,
      subtitle,
      skills,
    },
    activityByYear: scan.activityByYear,
  };
}
