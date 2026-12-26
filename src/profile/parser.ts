import { clampPercentage } from '../shared/blockGrid';
import type { SeniorityTier } from '../skills/types';
import type { ParseResult, RawProfileSkill, UserProfileData } from './types';

const MAX_SKILLS = 20;
const MAX_SUBTITLE_LENGTH = 120;
const MAX_SKILL_NAME_LENGTH = 40;
const GITHUB_USER_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

const META_KEYS = new Set([
  'user',
  'username',
  'usuario',
  'handle',
  'subtitle',
  'role',
  'rol',
  'bio',
  'summary',
  'overall',
  'level',
  'nivel',
  'seniority',
]);

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9+#.]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function stripInlineMarkdown(value: string): string {
  return value
    .replace(/[`*_~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

export function sanitizeGitHubHandle(raw: string): string {
  const cleaned = stripInlineMarkdown(raw)
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    .replace(/^@+/, '')
    .split(/[/?#\s]/)[0]
    .trim();

  if (!cleaned || !GITHUB_USER_RE.test(cleaned)) return '';
  return cleaned;
}

function parseOverallTier(raw: string): SeniorityTier | undefined {
  const clean = stripInlineMarkdown(raw).toLowerCase();
  if (!clean || clean === 'auto' || clean === 'automatico' || clean === 'automático') {
    return undefined;
  }
  if (clean.includes('semi') || clean.includes('ssr')) return 'Semi Senior';
  if (clean.includes('senior') || clean === 'sr') return 'Senior';
  if (clean.includes('mid') || clean.includes('middle')) return 'Mid';
  if (clean.includes('junior') || clean === 'jr') return 'Junior';
  return undefined;
}

/**
 * Extrae el contenido de un bloque ```markdown ... ``` si existe;
 * si hay varios bloques, elige el primero que parezca contener un perfil DevGrid.
 */
function unwrapCodeFences(input: string): string {
  const fenceRe = /```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)```/g;
  const blocks: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(input)) !== null) {
    blocks.push(match[1]);
  }

  if (blocks.length === 0) return input;

  const best = blocks.find((b) => /##\s*(?:tech\s+)?stack|^\s*[-*•]\s+.+\d+/im.test(b));
  return best ?? blocks[0];
}

function parseSkillLine(line: string): RawProfileSkill | null {
  // Limpia viñetas (-, *, •) o listas numeradas (1., 2))
  const withoutBullet = line.replace(/^\s*(?:[-*•]+|\d+[.)])\s+/, '').trim();
  if (!withoutBullet) return null;

  const cleaned = stripInlineMarkdown(withoutBullet);

  // Soporta: "Java: 50%", "Spring Boot — 42", "Docker (24%)", "AWS | 15", "Node.js - 60", "T-SQL: 60"
  const match =
    cleaned.match(/^([^:|—–]+?)\s*(?::|\||—|–|\s+-\s+)\s*(\d{1,3})\s*%?(?:\s*\/\s*100)?(?:\s*\(.*\))?\s*$/) ??
    cleaned.match(/^([^()]+?)\s*\(\s*(\d{1,3})\s*%?\s*\)\s*$/);

  if (!match) return null;

  const name = match[1].trim().slice(0, MAX_SKILL_NAME_LENGTH);
  const level = clampPercentage(Number(match[2]));

  if (!name || META_KEYS.has(name.toLowerCase())) return null;
  return { name, level };
}

/**
 * Parsea un bloque Markdown generado por IA (tolerante a saludos, negritas y variaciones).
 */
export function parseProfileMarkdown(input: string): ParseResult {
  const raw = String(input || '').trim();
  if (!raw) {
    return { ok: false, error: 'Pega el texto Markdown generado por tu IA o sube un archivo .md.' };
  }

  const body = unwrapCodeFences(raw);
  const lines = body.split(/\r?\n/);

  let user = '';
  let subtitle = '';
  let overallTier: SeniorityTier | undefined;
  let inStackSection = false;

  const seen = new Map<string, RawProfileSkill>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^[-=_]{3,}$/.test(line)) continue;
    if (line.startsWith('#')) {
      if (/^#{1,6}\s*(?:tech\s+)?stack\b/i.test(line)) {
        inStackSection = true;
      }
      continue;
    }

    // 1. Metadatos tipo "key: value" fuera de ## Stack
    if (!inStackSection) {
      const metaCandidate = stripInlineMarkdown(line.replace(/^[-*•]\s+/, ''));
      const metaMatch = metaCandidate.match(/^([a-zA-ZáéíóúñÁÉÍÓÚÑ]+)\s*:\s*(.+)$/);
      if (metaMatch) {
        const key = metaMatch[1].toLowerCase();
        const val = metaMatch[2].trim();
        const isSkillScore = /^\d{1,3}\s*%?(?:\s*\/\s*100)?(?:\s*\(.*\))?$/.test(val);

        if (
          key === 'user' ||
          key === 'username' ||
          key === 'usuario' ||
          key === 'handle' ||
          (key === 'github' && !isSkillScore)
        ) {
          const handle = sanitizeGitHubHandle(val);
          if (handle) user = handle;
          continue;
        }
        if (key === 'subtitle' || key === 'role' || key === 'rol' || key === 'bio' || key === 'summary') {
          const cleanSub = stripInlineMarkdown(val).slice(0, MAX_SUBTITLE_LENGTH);
          if (cleanSub) subtitle = cleanSub;
          continue;
        }
        if (key === 'overall' || key === 'level' || key === 'nivel' || key === 'seniority') {
          overallTier = parseOverallTier(val);
          continue;
        }
      }
    }

    // 2. Línea de tecnología (con viñeta o "Tech: 50")
    const skill = parseSkillLine(line);
    if (skill) {
      const key = normalizeKey(skill.name);
      if (!key) continue;
      const existing = seen.get(key);
      if (!existing || skill.level > existing.level) {
        seen.set(key, skill);
      }
    }
  }

  const skills = [...seen.values()].slice(0, MAX_SKILLS);
  if (skills.length === 0) {
    return {
      ok: false,
      error: 'No encontré tecnologías válidas. Usa el formato "- Java: 50" debajo de "## Stack".',
    };
  }

  return {
    ok: true,
    profile: {
      user,
      subtitle: subtitle || 'Software Developer',
      ...(overallTier ? { overallTier } : {}),
      skills,
    },
  };
}

/**
 * Serializa un perfil a Markdown limpio para edición, descarga (.md) o respaldo.
 */
export function serializeProfileToMarkdown(profile: UserProfileData): string {
  const lines: string[] = ['# DevGrid Profile'];
  if (profile.user) {
    lines.push(`user: ${profile.user}`);
  }
  lines.push(`subtitle: ${profile.subtitle}`);
  lines.push(`overall: ${profile.overallTier ?? 'auto'}`);
  lines.push('');
  lines.push('## Stack');
  for (const skill of profile.skills) {
    lines.push(`- ${skill.name}: ${clampPercentage(skill.level)}`);
  }
  return lines.join('\n');
}
