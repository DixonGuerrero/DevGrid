declare const DEVGRID_VERSION: string;

const version = typeof DEVGRID_VERSION !== 'undefined' ? DEVGRID_VERSION : '0.0.0-dev';
const args = process.argv.slice(2);

if (args.includes('--version') || args.includes('-v')) {
  console.log(`devgrid v${version}`);
  process.exit(0);
}

console.log(`devgrid v${version} — CLI local en construcción (Fase 1 lista).`);
