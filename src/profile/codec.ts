import { clampPercentage } from '../shared/blockGrid';
import type { SeniorityTier } from '../skills/types';
import { sanitizeGitHubHandle } from './parser';
import type { RawProfileSkill, UserProfileData } from './types';

interface CompactPayload {
  u?: string;
  s: string;
  o?: SeniorityTier;
  k: [string, number][];
}

const VALID_TIERS = new Set<SeniorityTier>(['Junior', 'Mid', 'Semi Senior', 'Senior']);
const MAX_PARAM_LENGTH = 3200;
const MAX_SKILLS = 20;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Codifica un perfil en un parámetro compacto Base64URL (?p=...) para compartir o embeber sin backend.
 */
export function encodeProfileParam(profile: UserProfileData): string {
  const payload: CompactPayload = {
    ...(profile.user ? { u: profile.user } : {}),
    s: profile.subtitle.slice(0, 120),
    ...(profile.overallTier ? { o: profile.overallTier } : {}),
    k: profile.skills.slice(0, MAX_SKILLS).map((sk) => [sk.name.slice(0, 40), clampPercentage(sk.level)]),
  };

  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

/**
 * Decodifica y valida defensivamente el parámetro ?p=...; devuelve null si es inválido.
 */
export function decodeProfileParam(encoded: string | null | undefined): UserProfileData | null {
  if (!encoded || encoded.length > MAX_PARAM_LENGTH) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;

  try {
    const bytes = base64UrlToBytes(encoded);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<CompactPayload>;

    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.k)) {
      return null;
    }

    const skills: RawProfileSkill[] = [];
    for (const entry of parsed.k.slice(0, MAX_SKILLS)) {
      if (!Array.isArray(entry) || entry.length < 2) continue;
      const [rawName, rawLevel] = entry;
      if (typeof rawName !== 'string' || typeof rawLevel !== 'number') continue;
      const name = rawName.trim().slice(0, 40);
      if (!name) continue;
      skills.push({ name, level: clampPercentage(rawLevel) });
    }

    if (skills.length === 0) return null;

    const user = typeof parsed.u === 'string' ? sanitizeGitHubHandle(parsed.u) : '';
    const subtitle =
      typeof parsed.s === 'string' && parsed.s.trim()
        ? parsed.s.trim().slice(0, 120)
        : 'Software Developer';
    const overallTier =
      typeof parsed.o === 'string' && VALID_TIERS.has(parsed.o as SeniorityTier)
        ? (parsed.o as SeniorityTier)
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
