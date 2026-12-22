export type SeniorityTier = 'Junior' | 'Mid' | 'Semi Senior' | 'Senior';

export interface SkillItem {
  id: string;
  name: string;
  /** Porcentaje de dominio entre 0 y 100 */
  level: number;
  /** Color vibrante oficial de la tecnología en Dark Mode (#RRGGBB) */
  color: string;
  /** Color opcional adaptado para contraste en Light Mode (#RRGGBB) */
  lightColor?: string;
  /** URL o Data URI del icono SVG oficial (Dark Mode / por defecto) */
  iconUrl: string;
  /** Icono opcional para Light Mode cuando el SVG en Dark fue aclarado (ej. AWS) */
  lightIconUrl?: string;
  /** Invierte logos monocromáticos negros (ej. Next.js, Rust, Express) en Dark Mode */
  invertOnDark?: boolean;
  /** Monograma SVG de respaldo si falla la carga de un icono externo */
  fallbackIconUrl?: string;
  /** Etiqueta de detalle opcional que reemplaza el tier (ej. '37 commits · 3 repos') */
  detail?: string;
}

export interface SkillsConfig {
  handle: string;
  titlePrefix: string;
  titleAccent: string;
  subtitle: string;
  /** Título opcional de la lista de tecnologías */
  sectionTitle?: string;
  /** Meta opcional a la derecha del título de la lista */
  sectionMeta?: string;
  /** Opcional: fuerza el nivel general en lugar de calcular el promedio */
  manualOverall?: {
    tier?: SeniorityTier;
    level?: number;
  };
  skills: SkillItem[];
}
