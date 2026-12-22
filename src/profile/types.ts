import type { SeniorityTier } from '../skills/types';

export interface RawProfileSkill {
  name: string;
  level: number;
}

export interface UserProfileData {
  /** Usuario de GitHub sin '@' (opcional si el usuario no indicó uno) */
  user: string;
  /** Subtítulo / rol corto del perfil */
  subtitle: string;
  /** Nivel general opcional ('Junior' | 'Mid' | 'Semi Senior' | 'Senior'); omitir para cálculo automático */
  overallTier?: SeniorityTier;
  /** Lista de tecnologías con su nivel 0-100 */
  skills: RawProfileSkill[];
}

export type ProfileSource = 'default' | 'local' | 'shared';

export type ParseResult =
  | { ok: true; profile: UserProfileData }
  | { ok: false; error: string };
