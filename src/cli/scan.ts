import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { promisify } from 'node:util';
import type { ContributionDay, ContributionsResponse } from '../github/types';
import type { DiscoveredRepo } from './discover';

const execFileAsync = promisify(execFile);

export const MAX_LINES_PER_COMMIT = 5_000;
const COMMIT_MARKER = '__C__';
const GIT_LOG_MAX_BUFFER = 64 * 1024 * 1024;

const LOCKFILES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  'cargo.lock',
  'poetry.lock',
  'composer.lock',
  'gemfile.lock',
  'pipfile.lock',
  'gradle.lockfile',
  'packages.lock.json',
]);

const NOISE_SEGMENTS = new Set([
  'node_modules',
  'dist',
  'dist-test',
  'build',
  'target',
  'vendor',
  '.next',
  '.nuxt',
  'coverage',
]);

const EXTENSION_TO_TECH: Record<string, string> = {
  '.java': 'Java',
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.mts': 'TypeScript',
  '.cts': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.py': 'Python',
  '.go': 'Go',
  '.rs': 'Rust',
  '.cs': 'C#',
  '.cpp': 'C++',
  '.cc': 'C++',
  '.cxx': 'C++',
  '.hpp': 'C++',
  '.hh': 'C++',
  '.c': 'C',
  '.h': 'C',
  '.php': 'PHP',
  '.rb': 'Ruby',
  '.kt': 'Kotlin',
  '.kts': 'Kotlin',
  '.swift': 'Swift',
  '.dart': 'Dart',
  '.sql': 'SQL',
  '.html': 'HTML5',
  '.htm': 'HTML5',
  '.css': 'CSS3',
  '.scss': 'Sass',
  '.sass': 'Sass',
  '.sh': 'Bash',
  '.bash': 'Bash',
  '.zsh': 'Bash',
  '.vue': 'Vue.js',
  '.svelte': 'Svelte',
  '.astro': 'Astro',
  '.tf': 'Terraform',
  '.tfvars': 'Terraform',
  '.graphql': 'GraphQL',
  '.gql': 'GraphQL',
  '.prisma': 'Prisma',
};

export interface ParsedFileChange {
  path: string;
  added: number;
  deleted: number;
  isBinary: boolean;
}

export interface ParsedCommit {
  hash: string;
  date: string; // YYYY-MM-DD
  email: string;
  files: ParsedFileChange[];
}

export interface ManifestSnapshot {
  packageDeps: Set<string>;
  hasPackageJson: boolean;
  pomOrGradle: string;
  hasPom: boolean;
  hasGradle: boolean;
  pythonDeps: string;
  hasDockerfile: boolean;
  hasWorkflows: boolean;
}

export interface TechSignal {
  name: string;
  commits: number;
  lines: number;
  activeMonths: Set<string>;
  repos: Set<string>;
  recentCommits: number;
}

export interface ScanResult {
  scannedRepoCount: number;
  activeRepoCount: number;
  totalCommits: number;
  firstCommitDate: string | null;
  activeMonthsCount?: number;
  yearFilter?: number;
  techSignals: Map<string, TechSignal>;
  activityByYear: Record<string, ContributionsResponse>;
}

export interface AggregateOptions {
  now?: Date;
  year?: number;
}

export interface ScanOptions {
  authors: readonly string[];
  now?: Date;
  year?: number;
  onProgress?: (index: number, total: number, repoName: string) => void;
}

const TOOLING_MANIFEST_TECHS = new Set([
  'Maven',
  'Gradle',
  'Vite',
  'Webpack',
  'Tailwind CSS',
  'Node.js',
  'Jest',
  'Vitest',
  'Playwright',
  'Cypress',
]);

export function escapeGitAuthorRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeGitPath(rawPath: string): string {
  let clean = rawPath.trim();
  if (clean.startsWith('"') && clean.endsWith('"')) {
    clean = clean.slice(1, -1);
  }

  // Formato rename de git: dir/{old => new}/file.ts o old.ts => new.ts
  if (clean.includes(' => ')) {
    const braceResolved = clean.replace(/\{[^{}]* => ([^{}]*)\}/g, '$1');
    if (braceResolved !== clean) {
      clean = braceResolved.replace(/\/+/g, '/');
    } else {
      const parts = clean.split(' => ');
      clean = parts[parts.length - 1].trim();
    }
  }

  return clean.replace(/\\/g, '/');
}

export function isNoisePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const base = basename(normalized);

  if (LOCKFILES.has(base)) return true;
  if (base.endsWith('.map') || base.includes('.min.')) return true;

  const segments = normalized.split('/');
  for (let i = 0; i < segments.length - 1; i++) {
    if (NOISE_SEGMENTS.has(segments[i])) return true;
  }

  return false;
}

export function detectLanguageFromPath(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const base = basename(normalized);

  if (
    base === 'dockerfile' ||
    base.startsWith('dockerfile.') ||
    base === 'docker-compose.yml' ||
    base === 'docker-compose.yaml' ||
    base === 'compose.yml' ||
    base === 'compose.yaml'
  ) {
    return 'Docker';
  }

  if (
    normalized.includes('.github/workflows/') &&
    (base.endsWith('.yml') || base.endsWith('.yaml'))
  ) {
    return 'GitHub';
  }

  const ext = extname(base);
  return EXTENSION_TO_TECH[ext] ?? null;
}

export function parseGitLogOutput(raw: string): ParsedCommit[] {
  const commits: ParsedCommit[] = [];
  let current: ParsedCommit | null = null;

  for (const line of raw.split(/\r?\n/)) {
    if (!line) continue;

    if (line.startsWith(COMMIT_MARKER)) {
      const [hash, date, email = ''] = line.slice(COMMIT_MARKER.length).split('|');
      if (hash && /^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
        current = { hash, date, email: email.trim(), files: [] };
        commits.push(current);
      } else {
        current = null;
      }
      continue;
    }

    if (!current) continue;

    const firstTab = line.indexOf('\t');
    const secondTab = firstTab >= 0 ? line.indexOf('\t', firstTab + 1) : -1;
    if (firstTab < 0 || secondTab < 0) continue;

    const addedRaw = line.slice(0, firstTab).trim();
    const deletedRaw = line.slice(firstTab + 1, secondTab).trim();
    const pathRaw = line.slice(secondTab + 1);
    const path = normalizeGitPath(pathRaw);
    if (!path) continue;

    const isBinary = addedRaw === '-' || deletedRaw === '-';
    const added = isBinary ? 0 : Math.max(0, Number.parseInt(addedRaw, 10) || 0);
    const deleted = isBinary ? 0 : Math.max(0, Number.parseInt(deletedRaw, 10) || 0);

    current.files.push({ path, added, deleted, isBinary });
  }

  return commits;
}

function readTextSafe(filePath: string): string {
  try {
    return readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

export function readManifestSnapshot(repoPath: string): ManifestSnapshot {
  const packageDeps = new Set<string>();
  const pkgPath = join(repoPath, 'package.json');
  const hasPackageJson = existsSync(pkgPath);

  if (hasPackageJson) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
      };
      for (const group of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies]) {
        if (!group || typeof group !== 'object') continue;
        for (const dep of Object.keys(group)) {
          packageDeps.add(dep.toLowerCase());
        }
      }
    } catch {
      // package.json inválido: se ignora sin detener el escaneo
    }
  }

  const pomPath = join(repoPath, 'pom.xml');
  const gradlePath = join(repoPath, 'build.gradle');
  const gradleKtsPath = join(repoPath, 'build.gradle.kts');
  const hasPom = existsSync(pomPath);
  const hasGradle = existsSync(gradlePath) || existsSync(gradleKtsPath);
  const pomOrGradle = [
    hasPom ? readTextSafe(pomPath) : '',
    existsSync(gradlePath) ? readTextSafe(gradlePath) : '',
    existsSync(gradleKtsPath) ? readTextSafe(gradleKtsPath) : '',
  ]
    .join('\n')
    .toLowerCase();

  const pythonDeps = [
    existsSync(join(repoPath, 'requirements.txt'))
      ? readTextSafe(join(repoPath, 'requirements.txt'))
      : '',
    existsSync(join(repoPath, 'pyproject.toml'))
      ? readTextSafe(join(repoPath, 'pyproject.toml'))
      : '',
  ]
    .join('\n')
    .toLowerCase();

  const hasDockerfile =
    existsSync(join(repoPath, 'Dockerfile')) ||
    existsSync(join(repoPath, 'docker-compose.yml')) ||
    existsSync(join(repoPath, 'docker-compose.yaml')) ||
    existsSync(join(repoPath, 'compose.yml')) ||
    existsSync(join(repoPath, 'compose.yaml'));

  const workflowsDir = join(repoPath, '.github', 'workflows');
  let hasWorkflows = false;
  if (existsSync(workflowsDir)) {
    try {
      hasWorkflows = statSync(workflowsDir).isDirectory();
    } catch {
      hasWorkflows = false;
    }
  }

  return {
    packageDeps,
    hasPackageJson,
    pomOrGradle,
    hasPom,
    hasGradle,
    pythonDeps,
    hasDockerfile,
    hasWorkflows,
  };
}

/**
 * Un manifiesto solo propone candidatos: la tecnología cuenta únicamente si el autor
 * tocó archivos que demuestran uso real en sus commits.
 */
export function detectEvidencedTechs(
  manifest: ManifestSnapshot,
  touchedPaths: readonly string[]
): string[] {
  if (touchedPaths.length === 0) return [];

  const lower = touchedPaths.map((p) => p.replace(/\\/g, '/').toLowerCase());
  const anyMatch = (re: RegExp) => lower.some((p) => re.test(p));
  const hasDep = (...names: string[]) => names.some((n) => manifest.packageDeps.has(n));
  const hasDepPrefix = (prefix: string) => {
    for (const d of manifest.packageDeps) {
      if (d.startsWith(prefix)) return true;
    }
    return false;
  };

  const detected = new Set<string>();

  const touchedJsxTsx = anyMatch(/\.(jsx|tsx)$/);
  const touchedTsJs = anyMatch(/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/);
  const touchedVue = anyMatch(/\.vue$/);
  const touchedSvelte = anyMatch(/\.svelte$/);
  const touchedAstro = anyMatch(/\.astro$/);
  const touchedJava = anyMatch(/\.java$/);
  const touchedPy = anyMatch(/\.py$/);
  const touchedSqlOrDb = anyMatch(
    /(\.sql$|migrations?\/|schema\.prisma$|application\.(ya?ml|properties)$|docker-compose|compose\.ya?ml$)/
  );
  const touchedTests = anyMatch(/\.(test|spec)\.[a-z0-9]+$/);
  const touchedStylesOrMarkup = anyMatch(/\.(css|scss|sass|html|htm|jsx|tsx|vue|svelte|astro)$/);
  const touchedDocker = anyMatch(/(^|\/)(dockerfile(\.|$)|docker-compose\.ya?ml$|compose\.ya?ml$)/);

  // Frontend
  if (hasDep('react') && touchedJsxTsx) detected.add('React');
  if (hasDep('next') && (touchedJsxTsx || anyMatch(/(^|\/)(app|pages)\/|next\.config\./))) {
    detected.add('Next.js');
  }
  if (
    hasDep('@angular/core') &&
    anyMatch(/(\.component\.(ts|html)$|(^|\/)angular\.json$)/)
  ) {
    detected.add('Angular');
  }
  if (hasDep('vue') && touchedVue) detected.add('Vue.js');
  if (hasDep('nuxt') && (touchedVue || anyMatch(/(^|\/)nuxt\.config\./))) {
    detected.add('Nuxt');
  }
  if (hasDep('svelte') && touchedSvelte) detected.add('Svelte');
  if (hasDep('astro') && touchedAstro) detected.add('Astro');
  if (
    hasDep('tailwindcss') &&
    (anyMatch(/(^|\/)tailwind\.config\./) || touchedStylesOrMarkup)
  ) {
    detected.add('Tailwind CSS');
  }
  if (hasDep('vite') && (anyMatch(/(^|\/)vite\.config\./) || touchedTsJs)) {
    detected.add('Vite');
  }
  if (hasDep('webpack') && anyMatch(/(^|\/)webpack\.config\./)) {
    detected.add('Webpack');
  }

  // Backend JS/TS
  if (hasDep('@nestjs/core') && anyMatch(/\.ts$/)) detected.add('NestJS');
  if (hasDep('express') && touchedTsJs) detected.add('Express');
  if (
    (hasDep('express', '@nestjs/core', 'fastify', 'koa', '@types/node', 'prisma', '@prisma/client') ||
      anyMatch(/\.(mjs|cjs)$/)) &&
    touchedTsJs
  ) {
    detected.add('Node.js');
  }
  if (hasDep('prisma', '@prisma/client') && anyMatch(/(\.prisma$|(^|\/)prisma\/)/)) {
    detected.add('Prisma');
  }
  if (hasDep('graphql', '@apollo/server', '@apollo/client') && anyMatch(/\.(graphql|gql)$/)) {
    detected.add('GraphQL');
  }

  // Testing
  if (hasDep('jest') && (touchedTests || anyMatch(/(^|\/)jest\.config\./))) {
    detected.add('Jest');
  }
  if (hasDep('vitest') && (touchedTests || anyMatch(/(^|\/)vitest\.config\./))) {
    detected.add('Vitest');
  }
  if (
    hasDep('@playwright/test', 'playwright') &&
    (touchedTests || anyMatch(/(^|\/)playwright\.config\./))
  ) {
    detected.add('Playwright');
  }
  if (hasDep('cypress') && anyMatch(/(^|\/)cypress\/|\.cy\.[a-z0-9]+$/)) {
    detected.add('Cypress');
  }

  // Java / JVM
  if (
    manifest.pomOrGradle.includes('spring-boot') &&
    anyMatch(/(src\/main\/java\/|application\.(ya?ml|properties)$)/)
  ) {
    detected.add('Spring Boot');
  }
  if (manifest.hasPom && (anyMatch(/(^|\/)pom\.xml$/) || touchedJava)) {
    detected.add('Maven');
  }
  if (manifest.hasGradle && (anyMatch(/(^|\/)build\.gradle(\.kts)?$/) || touchedJava)) {
    detected.add('Gradle');
  }

  // Python frameworks
  if (/\bdjango\b/.test(manifest.pythonDeps) && touchedPy) detected.add('Django');
  if (/\bfastapi\b/.test(manifest.pythonDeps) && touchedPy) detected.add('FastAPI');
  if (/\bflask\b/.test(manifest.pythonDeps) && touchedPy) detected.add('Flask');

  // Bases de datos & Mensajería
  const hasPg =
    hasDep('pg', 'postgres', '@neondatabase/serverless') ||
    manifest.pomOrGradle.includes('postgresql') ||
    /(psycopg|asyncpg)/.test(manifest.pythonDeps);
  if (hasPg && touchedSqlOrDb) detected.add('PostgreSQL');

  const hasMysql =
    hasDep('mysql', 'mysql2', 'mariadb') ||
    /(mysql|mariadb)/.test(manifest.pomOrGradle) ||
    /(pymysql|mysqlclient)/.test(manifest.pythonDeps);
  if (hasMysql && touchedSqlOrDb) detected.add('MySQL');

  const hasSqlServer =
    hasDep('mssql', 'tedious') ||
    /(mssql-jdbc|sqlserver)/.test(manifest.pomOrGradle);
  if (hasSqlServer && touchedSqlOrDb) detected.add('SQL Server');

  const hasMongo =
    hasDep('mongodb', 'mongoose') ||
    manifest.pomOrGradle.includes('mongodb') ||
    manifest.pythonDeps.includes('pymongo');
  if (hasMongo && (touchedTsJs || touchedJava || touchedPy)) detected.add('MongoDB');

  const hasRedis =
    hasDep('redis', 'ioredis') ||
    manifest.pomOrGradle.includes('redis') ||
    /\bredis\b/.test(manifest.pythonDeps);
  if (hasRedis && (touchedTsJs || touchedJava || touchedPy || touchedDocker)) {
    detected.add('Redis');
  }

  const hasKafka =
    hasDep('kafkajs') ||
    manifest.pomOrGradle.includes('kafka') ||
    manifest.pythonDeps.includes('kafka');
  if (hasKafka && (touchedTsJs || touchedJava || touchedPy || touchedDocker)) {
    detected.add('Apache Kafka');
  }

  // Infra / Cloud
  if (manifest.hasDockerfile && touchedDocker) detected.add('Docker');
  if (manifest.hasWorkflows && anyMatch(/(^|\/)\.github\/workflows\/.+\.ya?ml$/)) {
    detected.add('GitHub');
  }
  if (anyMatch(/\.(tf|tfvars)$/)) detected.add('Terraform');

  const hasAws =
    hasDep('aws-sdk', 'serverless', 'aws-cdk-lib') ||
    hasDepPrefix('@aws-sdk/') ||
    manifest.pomOrGradle.includes('software.amazon.awssdk') ||
    /\bboto3\b/.test(manifest.pythonDeps);
  if (
    hasAws &&
    (anyMatch(/(serverless\.ya?ml$|template\.ya?ml$|cdk\.json$|\.tf$)/) ||
      touchedTsJs ||
      touchedJava ||
      touchedPy)
  ) {
    detected.add('AWS');
  }

  return [...detected];
}

function formatDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function assignQuartileLevels(
  days: ReadonlyArray<{ date: string; count: number }>
): ContributionDay[] {
  const positives = days
    .map((d) => d.count)
    .filter((c) => c > 0)
    .sort((a, b) => a - b);

  if (positives.length === 0) {
    return days.map((d) => ({ date: d.date, count: d.count, level: 0 }));
  }

  const quantile = (q: number) =>
    positives[Math.min(positives.length - 1, Math.floor((positives.length - 1) * q))];

  const q1 = quantile(0.25);
  const q2 = quantile(0.5);
  const q3 = quantile(0.75);

  return days.map(({ date, count }) => {
    if (count <= 0) return { date, count: 0, level: 0 };
    if (count <= q1) return { date, count, level: 1 };
    if (count <= q2) return { date, count, level: 2 };
    if (count <= q3) return { date, count, level: 3 };
    return { date, count, level: 4 };
  });
}

function buildDailySeries(
  start: Date,
  end: Date,
  dailyCounts: ReadonlyMap<string, number>
): ContributionsResponse {
  const rawDays: Array<{ date: string; count: number }> = [];
  let total = 0;

  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const limit = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  while (cursor <= limit) {
    const iso = formatDateLocal(cursor);
    const count = dailyCounts.get(iso) ?? 0;
    rawDays.push({ date: iso, count });
    total += count;
    cursor.setDate(cursor.getDate() + 1);
  }

  return {
    contributions: assignQuartileLevels(rawDays),
    total,
  };
}

export function buildActivityByYear(
  dailyCounts: ReadonlyMap<string, number>,
  now = new Date()
): Record<string, ContributionsResponse> {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const rollingStart = new Date(today);
  rollingStart.setDate(rollingStart.getDate() - 364);

  const result: Record<string, ContributionsResponse> = {
    last: buildDailySeries(rollingStart, today, dailyCounts),
  };

  const years = new Set<number>();
  for (const [iso, count] of dailyCounts) {
    if (count <= 0) continue;
    const year = Number.parseInt(iso.slice(0, 4), 10);
    if (!Number.isNaN(year) && year >= 2005 && year <= today.getFullYear()) {
      years.add(year);
    }
  }

  if (years.size === 0) {
    years.add(today.getFullYear());
  }

  for (const year of [...years].sort((a, b) => b - a)) {
    const start = new Date(year, 0, 1);
    const end = new Date(year, 11, 31);
    result[String(year)] = buildDailySeries(start, end, dailyCounts);
  }

  return result;
}

function ensureSignal(map: Map<string, TechSignal>, name: string): TechSignal {
  let entry = map.get(name);
  if (!entry) {
    entry = {
      name,
      commits: 0,
      lines: 0,
      activeMonths: new Set<string>(),
      repos: new Set<string>(),
      recentCommits: 0,
    };
    map.set(name, entry);
  }
  return entry;
}

async function runGitLog(repoPath: string, authors: readonly string[]): Promise<string> {
  const args = [
    '-c',
    'log.showSignature=false',
    'log',
    '--extended-regexp',
    '--use-mailmap',
    '--no-merges',
    '--date=short',
    `--format=${COMMIT_MARKER}%H|%ad|%aE`,
    '--numstat',
  ];

  for (const author of authors) {
    const clean = author.trim();
    if (clean) {
      args.push(`--author=${escapeGitAuthorRegex(clean)}`);
    }
  }

  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: repoPath,
      encoding: 'utf8',
      maxBuffer: GIT_LOG_MAX_BUFFER,
      timeout: 30_000,
    });
    return stdout;
  } catch {
    // Repo vacío (sin commits todavía) o error de git puntual: se omite sin abortar
    return '';
  }
}

export interface RepoLogInput {
  repoId: string;
  commits: readonly ParsedCommit[];
  manifest: ManifestSnapshot;
}

/**
 * Núcleo puro de agregación: deduplica commits por hash, aplica tope de 5.000 líneas por commit,
 * descarta ruido/binarios y cruza manifiestos con archivos tocados por el autor.
 */
export function aggregateRepoLogs(
  repoInputs: readonly RepoLogInput[],
  nowOrOptions: Date | AggregateOptions = new Date()
): ScanResult {
  const now = nowOrOptions instanceof Date ? nowOrOptions : (nowOrOptions.now ?? new Date());
  const yearFilter = nowOrOptions instanceof Date ? undefined : nowOrOptions.year;
  const yearStart = yearFilter !== undefined ? `${yearFilter}-01-01` : null;
  const yearEnd = yearFilter !== undefined ? `${yearFilter}-12-31` : null;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cutoff24mDate = new Date(today);
  cutoff24mDate.setMonth(cutoff24mDate.getMonth() - 24);
  const cutoff24m = formatDateLocal(cutoff24mDate);

  const cutoff6mDate = new Date(today);
  cutoff6mDate.setMonth(cutoff6mDate.getMonth() - 6);
  const cutoff6m = formatDateLocal(cutoff6mDate);

  const seenHashes = new Set<string>();
  const dailyCounts = new Map<string, number>();
  const allActiveMonths = new Set<string>();
  let firstCommitDate: string | null = null;
  let totalCommits = 0;
  let activeRepoCount = 0;

  interface RetainedRepo {
    repoId: string;
    manifest: ManifestSnapshot;
    commits: ParsedCommit[];
  }

  const retainedRepos: RetainedRepo[] = [];

  for (const input of repoInputs) {
    const uniqueRepoCommits: ParsedCommit[] = [];

    for (const commit of input.commits) {
      if (yearStart && yearEnd && (commit.date < yearStart || commit.date > yearEnd)) {
        continue;
      }
      if (seenHashes.has(commit.hash)) continue;
      seenHashes.add(commit.hash);
      uniqueRepoCommits.push(commit);

      totalCommits++;
      allActiveMonths.add(commit.date.slice(0, 7));
      dailyCounts.set(commit.date, (dailyCounts.get(commit.date) ?? 0) + 1);
      if (!firstCommitDate || commit.date < firstCommitDate) {
        firstCommitDate = commit.date;
      }
    }

    if (uniqueRepoCommits.length > 0) {
      activeRepoCount++;
      retainedRepos.push({
        repoId: input.repoId,
        manifest: input.manifest,
        commits: uniqueRepoCommits,
      });
    }
  }

  // Con --year se analizan todos los commits de ese año;
  // sin filtro se prioriza la ventana de 24 meses (con fallback al historial completo si todo es antiguo).
  const hasRecentWindow =
    yearFilter === undefined &&
    retainedRepos.some((r) => r.commits.some((c) => c.date >= cutoff24m));
  const stackWindowStart =
    yearFilter !== undefined ? yearStart! : hasRecentWindow ? cutoff24m : '0000-01-01';

  const techSignals = new Map<string, TechSignal>();

  for (const repo of retainedRepos) {
    const windowCommits = repo.commits.filter((c) => c.date >= stackWindowStart);
    if (windowCommits.length === 0) continue;

    const repoTouchedPaths: string[] = [];
    const repoActiveMonths = new Set<string>();
    let repoRecentCommits = 0;
    let repoCappedLinesTotal = 0;

    for (const commit of windowCommits) {
      const month = commit.date.slice(0, 7);
      const isRecent = commit.date >= cutoff6m;
      repoActiveMonths.add(month);
      if (isRecent) repoRecentCommits++;

      // Acumular líneas válidas del commit por lenguaje y aplicar tope de 5.000 líneas por commit
      const rawLangLines = new Map<string, number>();
      let commitRawTotal = 0;

      for (const file of commit.files) {
        if (file.isBinary || isNoisePath(file.path)) continue;
        repoTouchedPaths.push(file.path);

        const tech = detectLanguageFromPath(file.path);
        if (!tech) continue;

        const fileLines = file.added + file.deleted;
        rawLangLines.set(tech, (rawLangLines.get(tech) ?? 0) + fileLines);
        commitRawTotal += fileLines;
      }

      const scale =
        commitRawTotal > MAX_LINES_PER_COMMIT
          ? MAX_LINES_PER_COMMIT / commitRawTotal
          : 1;
      const cappedCommitTotal = Math.min(commitRawTotal, MAX_LINES_PER_COMMIT);
      repoCappedLinesTotal += cappedCommitTotal;

      for (const [tech, rawLines] of rawLangLines) {
        const sig = ensureSignal(techSignals, tech);
        sig.commits++;
        sig.lines += Math.round(rawLines * scale);
        sig.activeMonths.add(month);
        sig.repos.add(repo.repoId);
        if (isRecent) sig.recentCommits++;
      }

      // Git se registra automáticamente con cada commit del autor
      const gitSig = ensureSignal(techSignals, 'Git');
      gitSig.commits++;
      gitSig.lines += cappedCommitTotal;
      gitSig.activeMonths.add(month);
      gitSig.repos.add(repo.repoId);
      if (isRecent) gitSig.recentCommits++;
    }

    // Frameworks / BD / infra: solo si hay evidencia real en los archivos tocados del repo.
    // Herramientas/tooling (Maven, Vite, Node.js, Tailwind, etc.) reciben menor peso que el core.
    const evidenced = detectEvidencedTechs(repo.manifest, repoTouchedPaths);
    for (const tech of evidenced) {
      // Evitar doble conteo si ya fue contabilizada por extensión directa en este repo
      if (techSignals.get(tech)?.repos.has(repo.repoId)) {
        continue;
      }
      const isTooling = TOOLING_MANIFEST_TECHS.has(tech);
      const commitWeight = isTooling ? 0.25 : 0.5;
      const lineWeight = isTooling ? 0.15 : 0.35;
      const sig = ensureSignal(techSignals, tech);
      sig.commits += Math.max(1, Math.round(windowCommits.length * commitWeight));
      sig.lines += Math.round(repoCappedLinesTotal * lineWeight);
      for (const m of repoActiveMonths) sig.activeMonths.add(m);
      sig.repos.add(repo.repoId);
      sig.recentCommits += Math.round(repoRecentCommits * commitWeight);
    }
  }

  const activityByYear = buildActivityByYear(dailyCounts, today);
  if (yearFilter !== undefined) {
    const yearKey = String(yearFilter);
    if (!(yearKey in activityByYear)) {
      const start = new Date(yearFilter, 0, 1);
      const end = new Date(yearFilter, 11, 31);
      const emptyYearDays: Array<{ date: string; count: number }> = [];
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        emptyYearDays.push({ date: formatDateLocal(d), count: 0 });
      }
      activityByYear[yearKey] = {
        contributions: assignQuartileLevels(emptyYearDays),
        total: 0,
      };
    }
  }

  return {
    scannedRepoCount: repoInputs.length,
    activeRepoCount,
    totalCommits,
    firstCommitDate,
    activeMonthsCount: allActiveMonths.size,
    ...(yearFilter !== undefined ? { yearFilter } : {}),
    techSignals,
    activityByYear,
  };
}

async function repoHasCommitsInYear(
  repoPath: string,
  authors: readonly string[],
  year: number
): Promise<boolean> {
  const args = [
    '-c',
    'log.showSignature=false',
    'log',
    '--extended-regexp',
    '--use-mailmap',
    '--no-merges',
    '--date=short',
    '--format=%ad',
    `--since=${year - 1}-12-30T00:00:00Z`,
    `--until=${year + 1}-01-02T23:59:59Z`,
  ];

  for (const author of authors) {
    const clean = author.trim();
    if (clean) {
      args.push(`--author=${escapeGitAuthorRegex(clean)}`);
    }
  }

  const start = `${year}-01-01`;
  const end = `${year}-12-31`;

  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: repoPath,
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
      timeout: 15_000,
    });
    return stdout
      .split('\n')
      .some((line) => {
        const d = line.trim();
        return d.length === 10 && d >= start && d <= end;
      });
  } catch {
    return false;
  }
}

export async function filterReposByYear(
  repos: readonly DiscoveredRepo[],
  authors: readonly string[],
  year: number
): Promise<DiscoveredRepo[]> {
  const matches = await Promise.all(
    repos.map(async (repo) => ((await repoHasCommitsInYear(repo.path, authors, year)) ? repo : null))
  );
  return matches.filter((repo): repo is DiscoveredRepo => repo !== null);
}

export async function scanRepositories(
  repos: readonly DiscoveredRepo[],
  options: ScanOptions
): Promise<ScanResult> {
  const inputs: RepoLogInput[] = [];

  for (let i = 0; i < repos.length; i++) {
    const repo = repos[i];
    options.onProgress?.(i + 1, repos.length, repo.name);

    const [rawLog, manifest] = await Promise.all([
      runGitLog(repo.path, options.authors),
      Promise.resolve(readManifestSnapshot(repo.path)),
    ]);

    inputs.push({
      repoId: `repo-${i}`,
      commits: parseGitLogOutput(rawLog),
      manifest,
    });
  }

  return aggregateRepoLogs(inputs, { now: options.now, year: options.year });
}
