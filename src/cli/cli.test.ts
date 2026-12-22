import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { LocalActivityData, LocalDevGridPayload } from './types';

declare const DEVGRID_VERSION: string;

const candidateRoot = fileURLToPath(new URL('..', import.meta.url));
const root = existsSync(join(candidateRoot, 'package.json'))
  ? candidateRoot
  : resolve(candidateRoot, '..');

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  version: string;
  type?: string;
  bin?: Record<string, string>;
  files?: string[];
  engines?: Record<string, string>;
};

const cliPath = join(root, 'dist', 'cli.js');
const buildScriptPath = join(root, 'scripts', 'build-cli.mjs');

describe('Fase 1: infraestructura y build del CLI', () => {
  before(() => {
    execFileSync(process.execPath, [buildScriptPath], { cwd: root, stdio: 'pipe' });
  });

  it('expone la configuración de paquete CLI en package.json', () => {
    assert.equal(pkg.type, 'module');
    assert.equal(pkg.bin?.devgrid, 'dist/cli.js');
    assert.ok(pkg.files?.includes('dist'));
    assert.equal(pkg.engines?.node, '>=20');
  });

  it('genera dist/cli.js ejecutable con shebang e inyecta DEVGRID_VERSION', () => {
    assert.equal(DEVGRID_VERSION, pkg.version);
    assert.ok(existsSync(cliPath), 'dist/cli.js debe existir');

    const content = readFileSync(cliPath, 'utf8');
    assert.ok(content.startsWith('#!/usr/bin/env node\n'), 'debe empezar con shebang de Node');

    const { mode } = statSync(cliPath);
    assert.notEqual(mode & 0o111, 0, 'dist/cli.js debe tener permisos de ejecución');
  });

  it('copia todos los SVGs del catálogo a dist/icons/', () => {
    const catalogSrc = readFileSync(join(root, 'src', 'profile', 'catalog.ts'), 'utf8');
    const iconPaths = [...new Set([...catalogSrc.matchAll(/deviconPath:\s*'([^']+)'/g)].map((m) => m[1]))];

    assert.ok(iconPaths.length > 0, 'catalog.ts debe declarar deviconPath');

    for (const rel of iconPaths) {
      const iconFile = join(root, 'dist', 'icons', rel);
      assert.ok(existsSync(iconFile), `falta SVG copiado: dist/icons/${rel}`);
      const svg = readFileSync(iconFile, 'utf8');
      assert.match(svg, /<svg[\s>]/i, `archivo inválido como SVG: dist/icons/${rel}`);
    }
  });

  it('ejecuta el binario directamente y responde a --version, -v, --help y -h', () => {
    const expectedVersion = `devgrid v${pkg.version}`;

    const outLong = execFileSync(cliPath, ['--version'], { encoding: 'utf8' }).trim();
    assert.equal(outLong, expectedVersion);

    const outShort = execFileSync(cliPath, ['-v'], { encoding: 'utf8' }).trim();
    assert.equal(outShort, expectedVersion);

    const outHelp = execFileSync(cliPath, ['--help'], { encoding: 'utf8' });
    assert.ok(outHelp.includes(expectedVersion), `ayuda sin versión: ${outHelp}`);
    assert.match(outHelp, /--dir/);
    assert.match(outHelp, /--depth/);
    assert.match(outHelp, /--author/);
    assert.match(outHelp, /--year/);
    assert.match(outHelp, /--port/);
    assert.match(outHelp, /--no-open/);
    assert.match(outHelp, /--yes/);
    assert.match(outHelp, /--json/);

    const outShortHelp = execFileSync(cliPath, ['-h'], { encoding: 'utf8' });
    assert.equal(outShortHelp, outHelp);
  });

  it('ejecuta --json end-to-end sobre un workspace Git temporal con --dir, --depth y --author', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'devgrid-cli-e2e-'));
    const gitEnv: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
    };

    try {
      const repoDir = join(workspace, 'service-api');
      mkdirSync(join(repoDir, 'src'), { recursive: true });
      execFileSync('git', ['init', '-q'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['config', 'user.name', 'CLI Tester'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['config', 'user.email', 'tester@devgrid.local'], { cwd: repoDir, env: gitEnv });

      writeFileSync(join(repoDir, 'src', 'index.ts'), 'export const answer: number = 42;\n');
      execFileSync('git', ['add', '.'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['commit', '-q', '-m', 'feat: initial'], {
        cwd: repoDir,
        env: {
          ...gitEnv,
          GIT_AUTHOR_DATE: '2026-11-20T12:00:00Z',
          GIT_COMMITTER_DATE: '2026-11-20T12:00:00Z',
        },
      });

      // Repo fuera de depth=1 (no debe escanearse)
      const tooDeepRepo = join(workspace, 'nested', 'deep-repo');
      mkdirSync(tooDeepRepo, { recursive: true });
      execFileSync('git', ['init', '-q'], { cwd: tooDeepRepo, env: gitEnv });
      writeFileSync(join(tooDeepRepo, 'main.py'), 'print("deep")\n');
      execFileSync('git', ['add', '.'], { cwd: tooDeepRepo, env: gitEnv });
      execFileSync('git', ['commit', '-q', '-m', 'feat: deep'], {
        cwd: tooDeepRepo,
        env: {
          ...gitEnv,
          GIT_AUTHOR_NAME: 'CLI Tester',
          GIT_AUTHOR_EMAIL: 'tester@devgrid.local',
          GIT_COMMITTER_NAME: 'CLI Tester',
          GIT_COMMITTER_EMAIL: 'tester@devgrid.local',
          GIT_AUTHOR_DATE: '2026-11-21T12:00:00Z',
          GIT_COMMITTER_DATE: '2026-11-21T12:00:00Z',
        },
      });

      const raw = execFileSync(
        cliPath,
        ['--dir', workspace, '--depth', '1', '--author', 'tester@devgrid.local', '--json'],
        { encoding: 'utf8', env: gitEnv }
      );

      const payload = JSON.parse(raw) as LocalDevGridPayload;
      assert.equal(payload.mode, 'local-cli');
      assert.equal(payload.repoCount, 1);
      assert.equal(payload.yearFilter, new Date().getFullYear());
      assert.equal(payload.firstCommitDate, '2026-11-20');
      assert.ok(payload.profile.skills.some((s) => s.name === 'TypeScript'));
      assert.equal(payload.profile.skills.some((s) => s.name === 'Python'), false);
      assert.equal(payload.activityByYear['2026'].total, 1);
      assert.equal(payload.activityByYear.last.contributions.length, 365);

      const rawAll = execFileSync(
        cliPath,
        ['--dir', workspace, '--depth', '1', '--author', 'tester@devgrid.local', '--year', 'all', '--json'],
        { encoding: 'utf8', env: gitEnv }
      );
      const payloadAll = JSON.parse(rawAll) as LocalDevGridPayload;
      assert.equal(payloadAll.yearFilter, undefined);

      const rawYear2025 = execFileSync(
        cliPath,
        ['--dir', workspace, '--depth', '1', '--author', 'tester@devgrid.local', '--year', '2025', '--json'],
        { encoding: 'utf8', env: gitEnv }
      );
      const payload2025 = JSON.parse(rawYear2025) as LocalDevGridPayload;
      assert.equal(payload2025.activityByYear['2025'].total, 0);
      assert.equal(payload2025.profile.skills.length, 0);
      assert.match(payload2025.profile.subtitle, /· 2025$/);

      assert.throws(() => {
        execFileSync(cliPath, ['--dir', workspace, '--year', '26', '--json'], {
          env: gitEnv,
          stdio: 'pipe',
        });
      });
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it('valida los contratos LocalActivityData y LocalDevGridPayload', () => {
    const activity: LocalActivityData = {
      displayName: 'Dev Local',
      repoCount: 3,
      activityByYear: {
        '2026': {
          contributions: [{ date: '2026-01-15', count: 4, level: 2 }],
          total: 4,
        },
      },
    };

    const payload: LocalDevGridPayload = {
      mode: 'local-cli',
      generatedAt: '2026-12-22T00:00:00.000Z',
      repoCount: activity.repoCount,
      firstCommitDate: '2026-01-15',
      displayName: activity.displayName,
      profile: {
        user: 'devlocal',
        subtitle: 'Backend Engineer',
        skills: [{ name: 'TypeScript', level: 85 }],
      },
      activityByYear: activity.activityByYear,
    };

    assert.equal(payload.mode, 'local-cli');
    assert.equal(payload.activityByYear['2026'].total, 4);
    assert.equal(payload.profile.skills[0].name, 'TypeScript');
  });
});
