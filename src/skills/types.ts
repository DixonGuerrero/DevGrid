export type SeniorityTier = 'Junior' | 'Mid' | 'Semi Senior' | 'Senior';

export interface SkillItem {
  id: string;
  name: string;
  /** Porcentaje de dominio entre 0 y 100 */
  level: number;
  /** Color vibrante oficial de la tecnología (#RRGGBB) */
  color: string;
  /** URL o Data URI del icono SVG oficial */
  iconUrl: string;
}

export interface SkillsConfig {
  handle: string;
  titlePrefix: string;
  titleAccent: string;
  subtitle: string;
  /** Opcional: fuerza el nivel general en lugar de calcular el promedio */
  manualOverall?: {
    tier?: SeniorityTier;
    level?: number;
  };
  skills: SkillItem[];
}
