import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { discoverRepos, readGitIdentity } from './discover';
import { scanRepositories } from './scan';
import { buildLocalPayload } from './score';
import { DEFAULT_PORT, openBrowser, startLocalServer } from './server';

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
  --port <n>         Puerto local en 127.0.0.1 (default: ${DEFAULT_PORT})
  --no-open          No abrir el navegador automáticamente
  --json             Imprime el JSON agregado por stdout y sale sin servidor
  -v, --version      Muestra la versión
  -h, --help         Muestra esta ayuda`);
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PORT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(`Puerto inválido: "${raw}". Debe ser un entero entre 0 y 65535.`);
  }
  return parsed;
}

async function run(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      dir: { type: 'string' },
      depth: { type: 'string' },
      author: { type: 'string', multiple: true },
      port: { type: 'string' },
      'no-open': { type: 'boolean', default: false },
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

  if (values.json) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  const port = parsePort(typeof values.port === 'string' ? values.port : undefined);
  const handle = await startLocalServer({
    payload,
    port,
    onIdleClose: () => {
      console.log('Servidor local cerrado por inactividad.');
    },
  });

  const repoLabel =
    payload.repoCount === 1 ? '1 repo analizado' : `${payload.repoCount} repos analizados`;
  console.log(`devgrid v${version} — 100% local (${repoLabel})`);
  console.log(`Abierto en: ${handle.url}`);
  console.log('Pulsa Ctrl+C para detener el servidor.');

  if (!values['no-open']) {
    openBrowser(handle.url);
  }

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void handle.close().then(() => {
      process.exit(0);
    });
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

run().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
