import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { discoverRepos, readGitIdentity } from './discover';
import { scanRepositories } from './scan';
import { buildLocalPayload } from './score';

declare const DEVGRID_VERSION: string;

const version = typeof DEVGRID_VERSION !== 'undefined' ? DEVGRID_VERSION : '0.0.0-dev';

function printHelp(): void {
  console.log(`devgrid v${version} — Analiza tu historial Git en local (100% offline)

Uso:
  devgrid [opciones]

Opciones:
  --dir <ruta>       Directorio raíz donde buscar repos .git (default: cwd)
  --depth <n>        Profundidad máxima de búsqueda (default: 3)
  --author <email>   Correo de autor adicional (repetible)
  --json             Imprime el JSON agregado por stdout y sale sin servidor
  -v, --version      Muestra la versión
  -h, --help         Muestra esta ayuda`);
}

async function run(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      dir: { type: 'string' },
      depth: { type: 'string' },
      author: { type: 'string', multiple: true },
      json: { type: 'boolean', default: false },
      version: { type: 'boolean', short: 'v', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: false,
  });

  if (values.version) {
    console.log(`devgrid v${version}`);
    return;
  }

  if (values.help) {
    printHelp();
    return;
  }

  if (!values.json) {
    console.log(`devgrid v${version} — Core local listo (usa --json para probar el escaneo; servidor local llega en Fase 3).`);
    return;
  }

  const targetDir = resolve(typeof values.dir === 'string' ? values.dir : process.cwd());
  const parsedDepth =
    typeof values.depth === 'string' ? Number.parseInt(values.depth, 10) : 3;
  const maxDepth = Number.isNaN(parsedDepth) ? 3 : Math.max(0, parsedDepth);
  const extraAuthors = Array.isArray(values.author)
    ? values.author.filter((a): a is string => typeof a === 'string')
    : [];

  const identity = await readGitIdentity(targetDir, extraAuthors);
  const repos = discoverRepos(targetDir, maxDepth);
  const scan = await scanRepositories(repos, { authors: identity.emails });
  const payload = buildLocalPayload(scan, identity.name);

  console.log(JSON.stringify(payload, null, 2));
}

run().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
