import { formatDateISO } from './stats';
import type { ContributionDay, ContributionsResponse, UserProfile } from './types';

const CACHE_PREFIX = 'devgrid:v1:';
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos
const memoryCache = new Map<string, { ts: number; data: unknown }>();

export interface FetchOptions {
  signal?: AbortSignal;
  forceRefresh?: boolean;
}

export class GitHubApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

function getCached<T>(key: string): T | null {
  const fullKey = CACHE_PREFIX + key;
  const now = Date.now();

  try {
    const raw = globalThis.sessionStorage?.getItem(fullKey);
    if (raw) {
      const parsed = JSON.parse(raw) as { ts?: number; data?: T };
      if (parsed && typeof parsed.ts === 'number' && now - parsed.ts < CACHE_TTL_MS) {
        return parsed.data ?? null;
      }
      globalThis.sessionStorage?.removeItem(fullKey);
    }
  } catch {
    // sessionStorage puede fallar en iframes cross-origin con bloqueo de storage
  }

  const memEntry = memoryCache.get(fullKey);
  if (memEntry) {
    if (now - memEntry.ts < CACHE_TTL_MS) {
      return memEntry.data as T;
    }
    memoryCache.delete(fullKey);
  }

  return null;
}

function setCached(key: string, data: unknown): void {
  const fullKey = CACHE_PREFIX + key;
  const entry = { ts: Date.now(), data };
  memoryCache.set(fullKey, entry);

  try {
    globalThis.sessionStorage?.setItem(fullKey, JSON.stringify(entry));
  } catch {
    // Ignorar QuotaExceededError / SecurityError en iframes restringidos
  }
}

function getInitials(username: string): string {
  const clean = String(username || '').trim();
  if (!clean) return 'GH';

  const parts = clean
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter(Boolean);

  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function buildInitialsAvatarDataUri(username: string): string {
  const initials = getInitials(username).replace(/[^A-Z0-9]/g, '') || 'GH';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#141414"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" fill="#39d353" font-family="ui-monospace, monospace" font-size="30" font-weight="600">${initials}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function build365DaysArray(countsByDate: Record<string, number>): ContributionDay[] {
  const result: ContributionDay[] = [];
  const today = new Date();
  const values = Object.values(countsByDate);
  const maxVal = values.length > 0 ? Math.max(...values) : 1;

  for (let i = 364; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = formatDateISO(d);
    const count = countsByDate[iso] || 0;

    let level = 0;
    if (count > 0) {
      const ratio = count / maxVal;
      if (ratio <= 0.25) level = 1;
      else if (ratio <= 0.5) level = 2;
      else if (ratio <= 0.75) level = 3;
      else level = 4;
    }

    result.push({ date: iso, count, level });
  }
  return result;
}

export async function fetchAnnualContributions(
  username: string,
  year: string,
  options: FetchOptions = {}
): Promise<ContributionsResponse> {
  const { signal, forceRefresh = false } = options;
  const cacheKey = `contrib:${username.toLowerCase()}:${year}`;

  if (!forceRefresh) {
    const cached = getCached<ContributionsResponse>(cacheKey);
    if (cached) return cached;
  }

  const proxyUrl = `https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(username)}?y=${encodeURIComponent(year)}`;
  const response = await fetch(proxyUrl, { signal });

  if (!response.ok) {
    throw new GitHubApiError(`Error proxy (${response.status})`, response.status);
  }

  const data = (await response.json()) as {
    contributions?: ContributionDay[];
    total?: Record<string, number>;
  };

  if (!data || !Array.isArray(data.contributions) || data.contributions.length === 0) {
    throw new GitHubApiError('Sin datos en respuesta principal');
  }

  const total =
    data.total && typeof data.total[year] === 'number'
      ? data.total[year]
      : data.contributions.reduce((acc, item) => acc + (item.count || 0), 0);

  const result: ContributionsResponse = {
    contributions: data.contributions,
    total,
  };

  setCached(cacheKey, result);
  return result;
}

export async function fetchUserProfile(
  username: string,
  options: FetchOptions = {}
): Promise<UserProfile | null> {
  const { signal, forceRefresh = false } = options;
  const cacheKey = `profile:${username.toLowerCase()}`;

  if (!forceRefresh) {
    const cached = getCached<UserProfile>(cacheKey);
    if (cached) return cached;
  }

  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
    signal,
  });
  if (!res.ok) return null;

  const raw = (await res.json()) as UserProfile;
  const profile: UserProfile = {
    login: raw.login,
    name: raw.name,
    avatar_url: raw.avatar_url,
    public_repos: raw.public_repos,
    created_at: raw.created_at,
  };

  setCached(cacheKey, profile);
  return profile;
}

interface RawGitHubEvent {
  created_at?: string;
  type?: string;
  payload?: { commits?: unknown[] };
}

export async function fetchPublicEventsFallback(
  username: string,
  options: FetchOptions = {}
): Promise<ContributionsResponse> {
  const { signal, forceRefresh = false } = options;
  const cacheKey = `fallback:${username.toLowerCase()}`;

  if (!forceRefresh) {
    const cached = getCached<ContributionsResponse>(cacheKey);
    if (cached) return cached;
  }

  const [page1Res, page2Res] = await Promise.all([
    fetch(`https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100&page=1`, { signal }),
    fetch(`https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100&page=2`, { signal }),
  ]);

  if (page1Res.status === 404) {
    throw new GitHubApiError(`Usuario "${username}" no encontrado`, 404);
  }

  if (!page1Res.ok) {
    throw new GitHubApiError(`GitHub API HTTP ${page1Res.status}`, page1Res.status);
  }

  const events1 = (await page1Res.json()) as unknown;
  const events2 = page2Res.ok ? ((await page2Res.json()) as unknown) : [];
  const allEvents: RawGitHubEvent[] = [
    ...(Array.isArray(events1) ? events1 : []),
    ...(Array.isArray(events2) ? events2 : []),
  ];

  const countsByDate: Record<string, number> = {};
  for (const ev of allEvents) {
    if (!ev.created_at) continue;
    const dateStr = ev.created_at.slice(0, 10);
    let weight = 1;
    if (ev.type === 'PushEvent' && ev.payload && Array.isArray(ev.payload.commits)) {
      weight = Math.max(1, ev.payload.commits.length);
    }
    countsByDate[dateStr] = (countsByDate[dateStr] || 0) + weight;
  }

  const contributions = build365DaysArray(countsByDate);
  const total = contributions.reduce((sum, d) => sum + d.count, 0);
  const result: ContributionsResponse = { contributions, total };

  setCached(cacheKey, result);
  return result;
}
