import { execFile } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-test',
  'build',
  'target',
  'vendor',
  'venv',
  '.venv',
  '.cache',
  '.git',
  '.next',
  '.nuxt',
  'coverage',
  'Library',
  'Applications',
]);

export interface GitIdentity {
  name: string;
  emails: string[];
}

export interface DiscoveredRepo {
  name: string;
  path: string;
  relativePath: string;
}

async function readGitConfigValue(key: string, cwd: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', ['config', key], {
      cwd,
      encoding: 'utf8',
      timeout: 5_000,
    });
    return stdout.trim();
  } catch {
    return '';
  }
}

export async function readGitIdentity(
  cwd: string,
  extraAuthors: readonly string[] = []
): Promise<GitIdentity> {
  const [configName, configEmail] = await Promise.all([
    readGitConfigValue('user.name', cwd),
    readGitConfigValue('user.email', cwd),
  ]);

  const seen = new Set<string>();
  const emails: string[] = [];

  for (const raw of [...extraAuthors, configEmail]) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    emails.push(clean);
  }

  let fallbackName = 'Developer';
  try {
    fallbackName = userInfo().username || fallbackName;
  } catch {
    // Ignorar en entornos sin passwd entry
  }

  const name = configName || (emails[0]?.split('@')[0] ?? '') || fallbackName;
  return { name, emails };
}

/**
 * Detecta tanto repos normales (.git directorio) como worktrees y submódulos (.git archivo).
 */
export function isGitRepoDir(dirPath: string): boolean {
  const gitMarker = join(dirPath, '.git');
  if (!existsSync(gitMarker)) return false;
  try {
    const st = statSync(gitMarker);
    return st.isDirectory() || st.isFile();
  } catch {
    return false;
  }
}

export function discoverRepos(rootDir: string, maxDepth = 3): DiscoveredRepo[] {
  const absRoot = resolve(rootDir);
  if (!existsSync(absRoot)) return [];

  const found: DiscoveredRepo[] = [];
  const depthLimit = Math.max(0, Math.floor(maxDepth));

  function walk(dir: string, depth: number): void {
    if (isGitRepoDir(dir)) {
      const rel = relative(absRoot, dir) || '.';
      found.push({
        name: basename(dir),
        path: dir,
        relativePath: rel,
      });
      return;
    }

    if (depth >= depthLimit) return;

    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name), depth + 1);
    }
  }

  walk(absRoot, 0);
  return found.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}
