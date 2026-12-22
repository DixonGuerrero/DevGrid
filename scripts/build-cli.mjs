import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

async function buildTests() {
  const cliDir = join(root, 'src', 'cli');
  const outDir = join(root, 'dist-test');
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const entries = readdirSync(cliDir)
    .filter((file) => file.endsWith('.test.ts'))
    .map((file) => join(cliDir, file));

  if (entries.length === 0) {
    console.log('No CLI test files found yet in src/cli/*.test.ts');
    return;
  }

  await build({
    entryPoints: entries,
    outdir: outDir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    define: { DEVGRID_VERSION: JSON.stringify(pkg.version) },
  });

  console.log(`Compiled ${entries.length} test file(s) → dist-test/`);
}

function copyLocalIcons() {
  const catalogPath = join(root, 'src', 'profile', 'catalog.ts');
  const catalogSrc = readFileSync(catalogPath, 'utf8');
  const iconPaths = [...new Set([...catalogSrc.matchAll(/deviconPath:\s*'([^']+)'/g)].map((m) => m[1]))];

  if (iconPaths.length === 0) {
    throw new Error('No deviconPath entries found in src/profile/catalog.ts');
  }

  const iconsSrcRoot = join(root, 'node_modules', 'devicon', 'icons');
  const iconsDistRoot = join(root, 'dist', 'icons');
  rmSync(iconsDistRoot, { recursive: true, force: true });

  for (const rel of iconPaths) {
    const src = join(iconsSrcRoot, rel);
    if (!existsSync(src)) {
      throw new Error(`Missing local devicon SVG: ${src}`);
    }
    const dest = join(iconsDistRoot, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
  }

  return iconPaths.length;
}

async function buildCli() {
  const distDir = join(root, 'dist');
  mkdirSync(distDir, { recursive: true });
  const outfile = join(distDir, 'cli.js');

  await build({
    entryPoints: [join(root, 'src', 'cli', 'main.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    minify: true,
    banner: { js: '#!/usr/bin/env node' },
    define: { DEVGRID_VERSION: JSON.stringify(pkg.version) },
  });

  chmodSync(outfile, 0o755);
  const iconCount = copyLocalIcons();
  console.log(`Built dist/cli.js + ${iconCount} local SVGs → dist/icons/`);
}

if (process.argv.includes('--test')) {
  await buildTests();
} else {
  await buildCli();
}
