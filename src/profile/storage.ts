import { clampPercentage } from '../shared/blockGrid';
import type { SeniorityTier } from '../skills/types';
import { sanitizeGitHubHandle } from './parser';
import type { RawProfileSkill, UserProfileData } from './types';

const PROFILE_STORAGE_KEY = 'devgrid:profile:v1';
const VALID_TIERS = new Set<SeniorityTier>(['Junior', 'Mid', 'Semi Senior', 'Senior']);

export function loadSavedProfile(): UserProfileData | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<UserProfileData>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.skills)) {
      return null;
    }

    const skills: RawProfileSkill[] = parsed.skills
      .filter(
        (s): s is RawProfileSkill =>
          Boolean(s) && typeof s.name === 'string' && typeof s.level === 'number' && s.name.trim().length > 0
      )
      .slice(0, 20)
      .map((s) => ({ name: s.name.trim().slice(0, 40), level: clampPercentage(s.level) }));

    if (skills.length === 0) return null;

    const user = typeof parsed.user === 'string' ? sanitizeGitHubHandle(parsed.user) : '';
    const subtitle =
      typeof parsed.subtitle === 'string' && parsed.subtitle.trim()
        ? parsed.subtitle.trim().slice(0, 120)
        : 'Software Developer';
    const overallTier =
      typeof parsed.overallTier === 'string' && VALID_TIERS.has(parsed.overallTier as SeniorityTier)
        ? (parsed.overallTier as SeniorityTier)
        : undefined;

    return {
      user,
      subtitle,
      ...(overallTier ? { overallTier } : {}),
      skills,
    };
  } catch {
    return null;
  }
}

export function saveProfile(profile: UserProfileData): boolean {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedProfile(): void {
  try {
    window.localStorage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // Ignorar SecurityError en iframes restringidos
  }
}
