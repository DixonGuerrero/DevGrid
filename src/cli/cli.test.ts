import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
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

  it('ejecuta el binario directamente y responde a --version, -v y sin flags', () => {
    const expectedVersion = `devgrid v${pkg.version}`;

    const outLong = execFileSync(cliPath, ['--version'], { encoding: 'utf8' }).trim();
    assert.equal(outLong, expectedVersion);

    const outShort = execFileSync(cliPath, ['-v'], { encoding: 'utf8' }).trim();
    assert.equal(outShort, expectedVersion);

    const outDefault = execFileSync(cliPath, [], { encoding: 'utf8' }).trim();
    assert.ok(outDefault.includes(expectedVersion), `salida inesperada: ${outDefault}`);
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
