import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { discoverRepos, isGitRepoDir, readGitIdentity } from './discover';
import {
  MAX_LINES_PER_COMMIT,
  aggregateRepoLogs,
  assignQuartileLevels,
  buildActivityByYear,
  detectEvidencedTechs,
  detectLanguageFromPath,
  escapeGitAuthorRegex,
  filterReposByYear,
  isNoisePath,
  normalizeGitPath,
  parseGitLogOutput,
  readManifestSnapshot,
  scanRepositories,
  type ManifestSnapshot,
} from './scan';
import { buildLocalPayload, inferExperienceCeiling, scoreTechnology } from './score';

const ISOLATED_GIT_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
};

function runGit(cwd: string, args: string[], env: NodeJS.ProcessEnv = {}): void {
  execFileSync('git', args, {
    cwd,
    env: { ...ISOLATED_GIT_ENV, ...env },
    stdio: 'pipe',
  });
}

function initGitRepo(dir: string, userName = 'Alice Dev', userEmail = 'alice@example.com'): void {
  mkdirSync(dir, { recursive: true });
  runGit(dir, ['init', '-q']);
  runGit(dir, ['config', 'user.name', userName]);
  runGit(dir, ['config', 'user.email', userEmail]);
}

function commitFile(
  repoDir: string,
  relPath: string,
  content: string,
  opts: { message: string; date: string; authorName?: string; authorEmail?: string }
): void {
  const fullPath = join(repoDir, relPath);
  mkdirSync(join(fullPath, '..'), { recursive: true });
  writeFileSync(fullPath, content);
  runGit(repoDir, ['add', relPath]);
  runGit(repoDir, ['commit', '-q', '-m', opts.message], {
    GIT_AUTHOR_DATE: `${opts.date}T12:00:00Z`,
    GIT_COMMITTER_DATE: `${opts.date}T12:00:00Z`,
    ...(opts.authorName ? { GIT_AUTHOR_NAME: opts.authorName, GIT_COMMITTER_NAME: opts.authorName } : {}),
    ...(opts.authorEmail ? { GIT_AUTHOR_EMAIL: opts.authorEmail, GIT_COMMITTER_EMAIL: opts.authorEmail } : {}),
  });
}

function emptyManifest(overrides: Partial<ManifestSnapshot> = {}): ManifestSnapshot {
  return {
    packageDeps: new Set<string>(),
    hasPackageJson: false,
    pomOrGradle: '',
    hasPom: false,
    hasGradle: false,
    pythonDeps: '',
    hasDockerfile: false,
    hasWorkflows: false,
    ...overrides,
  };
}

describe('Fase 2: discover.ts', () => {
  it('detecta repos normales (.git carpeta), worktrees/submódulos (.git archivo) e ignora node_modules', () => {
    const root = mkdtempSync(join(tmpdir(), 'devgrid-discover-'));
    try {
      mkdirSync(join(root, 'repo-normal', '.git'), { recursive: true });
      mkdirSync(join(root, 'nested', 'repo-worktree'), { recursive: true });
      writeFileSync(join(root, 'nested', 'repo-worktree', '.git'), 'gitdir: ../real/.git/worktrees/x\n');
      mkdirSync(join(root, 'node_modules', 'ignored-repo', '.git'), { recursive: true });
      mkdirSync(join(root, '.hidden', 'ignored-hidden', '.git'), { recursive: true });

      assert.equal(isGitRepoDir(join(root, 'repo-normal')), true);
      assert.equal(isGitRepoDir(join(root, 'nested', 'repo-worktree')), true);

      const found = discoverRepos(root, 3).map((r) => r.relativePath);
      assert.deepEqual(found, ['nested/repo-worktree', 'repo-normal']);

      // Ejecutar directamente dentro de un repo debe devolver ese mismo repo
      const selfFound = discoverRepos(join(root, 'repo-normal'), 3);
      assert.equal(selfFound.length, 1);
      assert.equal(selfFound[0].relativePath, '.');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('respeta maxDepth, ignora symlinks, no desciende dentro de un repo y tolera rutas inexistentes', () => {
    const root = mkdtempSync(join(tmpdir(), 'devgrid-depth-'));
    try {
      mkdirSync(join(root, 'lvl1', '.git'), { recursive: true });
      mkdirSync(join(root, 'lvl1', 'nested-inside-repo', '.git'), { recursive: true });
      mkdirSync(join(root, 'a', 'lvl2', '.git'), { recursive: true });
      mkdirSync(join(root, 'a', 'b', 'lvl3', '.git'), { recursive: true });
      symlinkSync(join(root, 'a'), join(root, 'link-a'));

      assert.deepEqual(discoverRepos(join(root, 'does-not-exist'), 3), []);
      assert.deepEqual(discoverRepos(root, 0), []);
      assert.deepEqual(
        discoverRepos(root, 1).map((r) => r.relativePath),
        ['lvl1']
      );
      assert.deepEqual(
        discoverRepos(root, 2).map((r) => r.relativePath),
        ['a/lvl2', 'lvl1']
      );
      assert.deepEqual(
        discoverRepos(root, 3).map((r) => r.relativePath),
        ['a/b/lvl3', 'a/lvl2', 'lvl1']
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('readGitIdentity lee git config local y deduplica extraAuthors sin distinguir mayúsculas', async () => {
    const root = mkdtempSync(join(tmpdir(), 'devgrid-id-'));
    try {
      initGitRepo(root, 'Dixon Local', 'dixon@work.dev');

      const identity = await readGitIdentity(root, [
        '  dixon+personal@home.dev  ',
        'DIXON@WORK.DEV',
        '',
        'dixon+personal@home.dev',
      ]);

      assert.equal(identity.name, 'Dixon Local');
      assert.deepEqual(identity.emails, ['dixon+personal@home.dev', 'DIXON@WORK.DEV']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('Fase 2: scan.ts (parser, filtros, evidencia y calendario)', () => {
  it('escapa caracteres regex en correos para --author', () => {
    assert.equal(escapeGitAuthorRegex('dixon+work.dev@example.com'), 'dixon\\+work\\.dev@example\\.com');
  });

  it('parsea git log --numstat, ignora binarios (-) y resuelve renames', () => {
    const raw = [
      '__C__abc111|2026-10-01|dev@work.com',
      '42\t8\tsrc/app.ts',
      '-\t-\tassets/logo.png',
      '10\t2\tsrc/{old => new}/utils.ts',
      '500\t0\tpackage-lock.json',
      '',
      '__C__def222|2026-10-02|dev@personal.com',
      '15\t5\told.py => main.py',
    ].join('\n');

    const commits = parseGitLogOutput(raw);
    assert.equal(commits.length, 2);
    assert.equal(commits[0].files.length, 4);
    assert.equal(commits[0].files[1].isBinary, true);
    assert.equal(commits[0].files[1].added, 0);
    assert.equal(commits[0].files[2].path, 'src/new/utils.ts');
    assert.equal(commits[1].files[0].path, 'main.py');

    assert.equal(isNoisePath('package-lock.json'), true);
    assert.equal(isNoisePath('dist/bundle.js'), true);
    assert.equal(isNoisePath('src/app.min.js'), true);
    assert.equal(isNoisePath('src/app.ts'), false);
  });

  it('deduplica commits por hash entre repos y aplica tope de 5.000 líneas por commit', () => {
    const now = new Date(2026, 11, 22);
    const hugeCommit = {
      hash: 'same-hash-1',
      date: '2026-11-10',
      email: 'dev@work.com',
      files: [
        { path: 'src/generated.ts', added: 40_000, deleted: 5_000, isBinary: false },
        { path: 'package-lock.json', added: 10_000, deleted: 0, isBinary: false },
        { path: 'img.png', added: 0, deleted: 0, isBinary: true },
      ],
    };

    const result = aggregateRepoLogs(
      [
        { repoId: 'r1', commits: [hugeCommit], manifest: emptyManifest() },
        { repoId: 'r2', commits: [hugeCommit], manifest: emptyManifest() }, // duplicado en fork/worktree
      ],
      now
    );

    assert.equal(result.totalCommits, 1);
    assert.equal(result.activeRepoCount, 1);
    const ts = result.techSignals.get('TypeScript');
    assert.ok(ts);
    assert.equal(ts.commits, 1);
    assert.equal(ts.lines, MAX_LINES_PER_COMMIT);
  });

  it('exige evidencia en archivos tocados para frameworks/BD de manifiestos', () => {
    const reactManifest = emptyManifest({
      hasPackageJson: true,
      packageDeps: new Set(['react', 'next', 'tailwindcss']),
    });

    // React en package.json pero solo se tocó README.md y script.py => NO cuenta React ni Next.js
    const noEvidence = detectEvidencedTechs(reactManifest, ['README.md', 'scripts/seed.py']);
    assert.equal(noEvidence.includes('React'), false);
    assert.equal(noEvidence.includes('Next.js'), false);

    // Con .tsx tocado => sí cuenta React y Next.js
    const withEvidence = detectEvidencedTechs(reactManifest, ['src/App.tsx']);
    assert.equal(withEvidence.includes('React'), true);
    assert.equal(withEvidence.includes('Next.js'), true);

    // Spring Boot + PostgreSQL solo cuentan con evidencia real
    const springManifest = emptyManifest({
      hasPom: true,
      pomOrGradle: '<artifactId>spring-boot-starter-web</artifactId><artifactId>postgresql</artifactId>',
    });
    assert.equal(
      detectEvidencedTechs(springManifest, ['README.md']).includes('Spring Boot'),
      false
    );
    const springEv = detectEvidencedTechs(springManifest, [
      'src/main/java/com/app/OrderService.java',
      'src/main/resources/application.yml',
    ]);
    assert.equal(springEv.includes('Spring Boot'), true);
    assert.equal(springEv.includes('PostgreSQL'), true);
  });

  it('construye calendario rolling de 365 días (last) + años detectados con niveles 0..4', () => {
    const now = new Date(2026, 11, 22);
    const counts = new Map<string, number>([
      ['2025-05-10', 2],
      ['2026-06-01', 1],
      ['2026-06-02', 4],
      ['2026-06-03', 8],
      ['2026-12-22', 12],
    ]);

    const activity = buildActivityByYear(counts, now);
    assert.equal(activity.last.contributions.length, 365);
    assert.equal(activity.last.total, 25);
    assert.equal(activity['2026'].total, 25);
    assert.equal(activity['2025'].total, 2);

    const maxDay = activity.last.contributions.find((d) => d.date === '2026-12-22');
    assert.equal(maxDay?.level, 4);
    const zeroDay = activity.last.contributions.find((d) => d.date === '2026-06-05');
    assert.equal(zeroDay?.level, 0);
  });

  it('detecta lenguajes/infra especiales, normaliza rutas con comillas y calcula cuartiles vacíos', () => {
    assert.equal(detectLanguageFromPath('Dockerfile'), 'Docker');
    assert.equal(detectLanguageFromPath('infra/docker-compose.yml'), 'Docker');
    assert.equal(detectLanguageFromPath('.github/workflows/ci.yaml'), 'GitHub');
    assert.equal(detectLanguageFromPath('README.md'), null);
    assert.equal(normalizeGitPath('"src\\sub\\file.ts"'), 'src/sub/file.ts');

    const emptyDays = assignQuartileLevels([
      { date: '2026-01-01', count: 0 },
      { date: '2026-01-02', count: 0 },
    ]);
    assert.deepEqual(emptyDays.map((d) => d.level), [0, 0]);

    const emptyActivity = buildActivityByYear(new Map(), new Date(2026, 11, 22));
    assert.equal(emptyActivity.last.contributions.length, 365);
    assert.equal(emptyActivity.last.total, 0);
    assert.equal(emptyActivity['2026'].total, 0);
  });

  it('escala proporcionalmente el tope de 5.000 líneas por commit y evita doble conteo de manifiestos', () => {
    const now = new Date(2026, 11, 22);
    const result = aggregateRepoLogs(
      [
        {
          repoId: 'r1',
          manifest: emptyManifest({ hasDockerfile: true }),
          commits: [
            {
              hash: 'cap-multi',
              date: '2026-11-01',
              email: 'dev@example.com',
              files: [
                { path: 'src/big.ts', added: 8_000, deleted: 0, isBinary: false },
                { path: 'scripts/big.py', added: 2_000, deleted: 0, isBinary: false },
                { path: 'Dockerfile', added: 20, deleted: 0, isBinary: false },
              ],
            },
          ],
        },
      ],
      now
    );

    const ts = result.techSignals.get('TypeScript');
    const py = result.techSignals.get('Python');
    const docker = result.techSignals.get('Docker');
    assert.ok(ts && py && docker);
    assert.ok(ts.lines > py.lines);
    assert.ok(ts.lines + py.lines + docker.lines <= MAX_LINES_PER_COMMIT + 2);
    // Docker ya se contó por archivo Dockerfile; detectEvidencedTechs no debe sumarlo otra vez
    assert.equal(docker.commits, 1);
  });

  it('prioriza la ventana de 24 meses para el stack y hace fallback al historial completo si todo es antiguo', () => {
    const now = new Date(2026, 11, 22);

    // Mixto: Python antiguo (>24m) + TypeScript reciente (<24m)
    const mixed = aggregateRepoLogs(
      [
        {
          repoId: 'r1',
          manifest: emptyManifest(),
          commits: [
            {
              hash: 'old-py',
              date: '2022-05-01',
              email: 'dev@example.com',
              files: [{ path: 'legacy.py', added: 200, deleted: 0, isBinary: false }],
            },
            {
              hash: 'new-ts',
              date: '2026-10-01',
              email: 'dev@example.com',
              files: [{ path: 'app.ts', added: 100, deleted: 0, isBinary: false }],
            },
          ],
        },
      ],
      now
    );
    assert.equal(mixed.firstCommitDate, '2022-05-01');
    assert.equal(mixed.totalCommits, 2);
    assert.equal(mixed.techSignals.has('TypeScript'), true);
    assert.equal(mixed.techSignals.has('Python'), false);

    // Solo commits antiguos (>24m): fallback para no dejar el stack vacío
    const legacyOnly = aggregateRepoLogs(
      [
        {
          repoId: 'r1',
          manifest: emptyManifest(),
          commits: [
            {
              hash: 'only-old',
              date: '2021-03-10',
              email: 'dev@example.com',
              files: [{ path: 'legacy.py', added: 150, deleted: 0, isBinary: false }],
            },
          ],
        },
      ],
      now
    );
    assert.equal(legacyOnly.techSignals.has('Python'), true);
  });

  it('filtra por año específico y diferencia pesos entre core y tooling de manifiestos', () => {
    const now = new Date(2026, 11, 22);
    const inputs = [
      {
        repoId: 'r1',
        manifest: emptyManifest({
          hasPom: true,
          pomOrGradle: '<artifactId>spring-boot-starter-web</artifactId>',
        }),
        commits: [
          {
            hash: 'c-2025',
            date: '2025-04-10',
            email: 'dev@example.com',
            files: [{ path: 'src/main/java/App.java', added: 200, deleted: 0, isBinary: false }],
          },
          {
            hash: 'c-2026-1',
            date: '2026-08-01',
            email: 'dev@example.com',
            files: [{ path: 'src/main/java/Service.java', added: 300, deleted: 20, isBinary: false }],
          },
          {
            hash: 'c-2026-2',
            date: '2026-09-01',
            email: 'dev@example.com',
            files: [{ path: 'src/main/java/Repo.java', added: 250, deleted: 10, isBinary: false }],
          },
        ],
      },
    ];

    const only2026 = aggregateRepoLogs(inputs, { now, year: 2026 });
    assert.equal(only2026.yearFilter, 2026);
    assert.equal(only2026.totalCommits, 2);
    assert.equal(only2026.firstCommitDate, '2026-08-01');
    assert.equal(only2026.activeMonthsCount, 2);
    assert.equal('2025' in only2026.activityByYear, false);
    assert.equal(only2026.activityByYear['2026'].total, 2);

    const spring = only2026.techSignals.get('Spring Boot');
    const maven = only2026.techSignals.get('Maven');
    assert.ok(spring && maven);
    assert.ok(spring.commits > maven.commits || spring.lines > maven.lines);

    const payload = buildLocalPayload(only2026, 'Dixon', now);
    assert.match(payload.profile.subtitle, /· 2026$/);

    const emptyYear = aggregateRepoLogs(inputs, { now, year: 2022 });
    assert.equal(emptyYear.totalCommits, 0);
    assert.equal(emptyYear.activityByYear['2022'].total, 0);
  });

  it('readManifestSnapshot lee manifiestos reales y tolera package.json corrupto', () => {
    const root = mkdtempSync(join(tmpdir(), 'devgrid-manifest-'));
    try {
      const validRepo = join(root, 'valid');
      mkdirSync(join(validRepo, '.github', 'workflows'), { recursive: true });
      writeFileSync(
        join(validRepo, 'package.json'),
        JSON.stringify({ dependencies: { React: '^19.0.0' }, devDependencies: { vitest: '^3.0.0' } })
      );
      writeFileSync(join(validRepo, 'pom.xml'), '<artifactId>spring-boot-starter</artifactId>');
      writeFileSync(join(validRepo, 'requirements.txt'), 'fastapi==0.115.0\n');
      writeFileSync(join(validRepo, 'Dockerfile'), 'FROM node:20\n');

      const snap = readManifestSnapshot(validRepo);
      assert.equal(snap.hasPackageJson, true);
      assert.equal(snap.packageDeps.has('react'), true);
      assert.equal(snap.packageDeps.has('vitest'), true);
      assert.equal(snap.hasPom, true);
      assert.equal(snap.hasDockerfile, true);
      assert.equal(snap.hasWorkflows, true);
      assert.ok(snap.pythonDeps.includes('fastapi'));

      const brokenRepo = join(root, 'broken');
      mkdirSync(brokenRepo, { recursive: true });
      writeFileSync(join(brokenRepo, 'package.json'), '{ invalid json');
      const brokenSnap = readManifestSnapshot(brokenRepo);
      assert.equal(brokenSnap.hasPackageJson, true);
      assert.equal(brokenSnap.packageDeps.size, 0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('Fase 2: integración con repos Git reales (scanRepositories)', () => {
  it('escanea repos reales, filtra por múltiples autores, omite merges y tolera repos vacíos', async () => {
    const root = mkdtempSync(join(tmpdir(), 'devgrid-git-int-'));
    try {
      const repo1 = join(root, 'web-app');
      initGitRepo(repo1, 'Alice', 'alice+work@example.com');
      const pkgJson = JSON.stringify({
        dependencies: { react: '^19.0.0' },
        devDependencies: { vite: '^6.0.0' },
      });
      commitFile(repo1, 'package.json', pkgJson, {
        message: 'chore: init',
        date: '2026-09-10',
        authorEmail: 'alice+work@example.com',
      });
      commitFile(repo1, 'src/App.tsx', 'export function App() {\n  return <div>Hello</div>;\n}\n', {
        message: 'feat: app component',
        date: '2026-10-15',
        authorEmail: 'alice+work@example.com',
      });
      // Commit de otro autor (no debe contar)
      commitFile(repo1, 'src/Other.rs', 'fn main() { println!("hi"); }\n', {
        message: 'feat: rust by bob',
        date: '2026-10-16',
        authorName: 'Bob',
        authorEmail: 'bob@other.com',
      });
      // Rama + merge commit (--no-merges debe excluir el merge pero conservar el commit de Alice)
      runGit(repo1, ['checkout', '-q', '-b', 'feature']);
      commitFile(repo1, 'src/utils.ts', 'export const sum = (a: number, b: number) => a + b;\n', {
        message: 'feat: utils',
        date: '2026-11-05',
        authorEmail: 'alice@personal.dev',
      });
      runGit(repo1, ['checkout', '-q', '-']);
      runGit(repo1, ['merge', '-q', '--no-ff', 'feature', '-m', 'merge feature'], {
        GIT_AUTHOR_DATE: '2026-11-06T12:00:00Z',
        GIT_COMMITTER_DATE: '2026-11-06T12:00:00Z',
      });

      // Repo vacío sin commits (no debe romper el escaneo)
      const emptyRepo = join(root, 'empty-repo');
      initGitRepo(emptyRepo, 'Alice', 'alice+work@example.com');

      const discovered = discoverRepos(root, 2);
      assert.equal(discovered.length, 2);

      const progress: Array<[number, number, string]> = [];
      const scan = await scanRepositories(discovered, {
        authors: ['alice+work@example.com', 'alice@personal.dev'],
        now: new Date(2026, 11, 22),
        onProgress: (index, total, name) => progress.push([index, total, name]),
      });

      assert.equal(scan.scannedRepoCount, 2);
      assert.equal(scan.activeRepoCount, 1);
      // 3 commits de Alice (package.json + App.tsx + utils.ts); ni Bob ni el merge commit cuentan
      assert.equal(scan.totalCommits, 3);
      assert.equal(scan.firstCommitDate, '2026-09-10');
      assert.equal(scan.techSignals.has('TypeScript'), true);
      assert.equal(scan.techSignals.has('React'), true);
      assert.equal(scan.techSignals.has('Vite'), true);
      assert.equal(scan.techSignals.has('Rust'), false);
      assert.equal(progress.length, 2);
      assert.deepEqual(progress[0].slice(0, 2), [1, 2]);
      assert.deepEqual(progress[1].slice(0, 2), [2, 2]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('filterReposByYear conserva solo los repos con commits del autor en el año indicado', async () => {
    const root = mkdtempSync(join(tmpdir(), 'devgrid-filter-year-'));
    try {
      const repo2026 = join(root, 'repo-2026');
      initGitRepo(repo2026, 'Alice', 'alice@example.com');
      commitFile(repo2026, 'index.ts', 'export const y = 2026;\n', {
        message: 'feat: 2026',
        date: '2026-05-10',
        authorEmail: 'alice@example.com',
      });

      const repo2025 = join(root, 'repo-2025');
      initGitRepo(repo2025, 'Alice', 'alice@example.com');
      commitFile(repo2025, 'old.ts', 'export const y = 2025;\n', {
        message: 'feat: 2025',
        date: '2025-12-30',
        authorEmail: 'alice@example.com',
      });

      const emptyRepo = join(root, 'repo-empty');
      initGitRepo(emptyRepo, 'Alice', 'alice@example.com');

      const all = discoverRepos(root, 2);
      assert.equal(all.length, 3);

      const only2026 = await filterReposByYear(all, ['alice@example.com'], 2026);
      assert.deepEqual(only2026.map((r) => r.name), ['repo-2026']);

      const only2025 = await filterReposByYear(all, ['alice@example.com'], 2025);
      assert.deepEqual(only2025.map((r) => r.name), ['repo-2025']);

      const only2024 = await filterReposByYear(all, ['alice@example.com'], 2024);
      assert.deepEqual(only2024, []);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('Fase 2: score.ts (calibración por experiencia y escala logarítmica)', () => {
  it('infiere techos de experiencia realistas desde firstCommitDate', () => {
    const now = new Date(2026, 11, 22);
    assert.equal(inferExperienceCeiling(null, now), 48);
    assert.equal(inferExperienceCeiling('2026-06-01', now), 48); // < 1 año
    assert.equal(inferExperienceCeiling('2025-01-10', now), 65); // 1–2 años
    assert.equal(inferExperienceCeiling('2023-03-01', now), 82); // 3–4 años
    assert.equal(inferExperienceCeiling('2020-01-01', now), 95); // 5+ años
  });

  it('respeta el techo y diferencia volumen/constancia sin inflar juniors', () => {
    const baseSignal = {
      name: 'TypeScript',
      commits: 80,
      lines: 20_000,
      activeMonths: new Set(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']),
      repos: new Set(['r1', 'r2', 'r3']),
      recentCommits: 20,
    };

    const juniorScore = scoreTechnology(baseSignal, 48);
    const seniorScore = scoreTechnology(baseSignal, 95);

    assert.ok(juniorScore <= 48 && juniorScore >= 30, `score junior fuera de rango: ${juniorScore}`);
    assert.ok(seniorScore > juniorScore && seniorScore <= 95);
  });

  it('genera un LocalDevGridPayload limpio y ordenado por nivel', () => {
    const now = new Date(2026, 11, 22);
    const scan = aggregateRepoLogs(
      [
        {
          repoId: 'r1',
          manifest: emptyManifest({ hasPackageJson: true, packageDeps: new Set(['vite']) }),
          commits: [
            {
              hash: 'c1',
              date: '2025-06-15',
              email: 'dixon@example.com',
              files: [
                { path: 'src/main.ts', added: 300, deleted: 40, isBinary: false },
                { path: 'src/style.css', added: 100, deleted: 10, isBinary: false },
              ],
            },
            {
              hash: 'c2',
              date: '2026-12-10',
              email: 'dixon@example.com',
              files: [{ path: 'src/main.ts', added: 500, deleted: 80, isBinary: false }],
            },
          ],
        },
      ],
      now
    );

    const payload = buildLocalPayload(scan, 'Dixon Guerrero', now);
    assert.equal(payload.mode, 'local-cli');
    assert.equal(payload.displayName, 'Dixon Guerrero');
    assert.equal(payload.firstCommitDate, '2025-06-15');
    assert.ok(typeof payload.overallLevel === 'number' && payload.overallLevel > 0);
    assert.ok(payload.profile.overallTier);
    assert.ok(payload.profile.skills.length >= 2);
    assert.ok(payload.profile.skills.some((s) => s.name === 'TypeScript'));
    assert.equal(payload.profile.skills.some((s) => s.name === 'Git'), false);
    assert.ok(payload.profile.skills.every((s) => typeof s.detail === 'string' && /commit/.test(s.detail)));
    const shareSum = payload.profile.skills.reduce((acc, s) => acc + s.level, 0);
    assert.ok(shareSum >= 98 && shareSum <= 102, `suma de cuota fuera de rango: ${shareSum}`);
    for (let i = 1; i < payload.profile.skills.length; i++) {
      assert.ok(payload.profile.skills[i - 1].level >= payload.profile.skills[i].level);
    }
  });

  it('limita el resultado a 14 skills, devuelve 0 sin commits y formatea subtítulos singular/plural/vacío', () => {
    const now = new Date(2026, 11, 22);
    assert.equal(inferExperienceCeiling('not-a-date', now), 48);
    // Primer commit antiguo (2023 -> 82), pero pocos meses activos reales (<6 -> 50, 6..11 -> 65)
    assert.equal(inferExperienceCeiling('2023-03-01', now, 4), 50);
    assert.equal(inferExperienceCeiling('2023-03-01', now, 6), 65);
    assert.equal(inferExperienceCeiling('2020-01-01', now, 28), 95);
    assert.equal(inferExperienceCeiling('2026-06-01', now, 24), 48); // nunca supera el techo por fecha
    assert.equal(
      scoreTechnology(
        {
          name: 'Rust',
          commits: 0,
          lines: 0,
          activeMonths: new Set(),
          repos: new Set(),
          recentCommits: 0,
        },
        95
      ),
      0
    );

    // 1 commit reciente con techo alto no debe dispararse a nivel Mid (>= 35)
    const singleCommitScore = scoreTechnology(
      {
        name: 'GitHub',
        commits: 1,
        lines: 40,
        activeMonths: new Set(['2026-12']),
        repos: new Set(['r1']),
        recentCommits: 1,
      },
      82
    );
    assert.ok(singleCommitScore <= 25, `1 commit reciente demasiado inflado: ${singleCommitScore}`);

    const manySignals = new Map(
      Array.from({ length: 18 }, (_, idx) => [
        `Tech${idx}`,
        {
          name: `Tech${idx}`,
          commits: 20 - idx,
          lines: (20 - idx) * 100,
          activeMonths: new Set(['2026-10']),
          repos: new Set(['r1', 'r2']),
          recentCommits: 5,
        },
      ])
    );

    const fullPayload = buildLocalPayload(
      {
        scannedRepoCount: 2,
        activeRepoCount: 2,
        totalCommits: 50,
        firstCommitDate: '2024-01-01',
        techSignals: manySignals,
        activityByYear: buildActivityByYear(new Map(), now),
      },
      'Dixon',
      now
    );

    assert.equal(fullPayload.profile.skills.length, 14);
    assert.match(fullPayload.profile.subtitle, /· 2 repos locales$/);

    const gitOnlyPayload = buildLocalPayload(
      {
        scannedRepoCount: 1,
        activeRepoCount: 1,
        totalCommits: 1,
        firstCommitDate: '2026-12-01',
        techSignals: new Map([
          [
            'Git',
            {
              name: 'Git',
              commits: 1,
              lines: 10,
              activeMonths: new Set(['2026-12']),
              repos: new Set(['r1']),
              recentCommits: 1,
            },
          ],
        ]),
        activityByYear: buildActivityByYear(new Map(), now),
      },
      'Dixon',
      now
    );

    assert.equal(gitOnlyPayload.profile.subtitle, 'Análisis local · 1 repo local');
  });
});
