import type { RegularityGrade } from '../github/types';

/**
 * Librería unificada de iconos pixel-art de alta densidad (cuadrícula 24×24,
 * shape-rendering="crispEdges") diseñada para armonizar con Geist Pixel Square.
 */

export function renderNebulaIcon(idPrefix: string, size = 28): string {
  return `<svg class="px-icon nebula-icon" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
  <defs>
    <filter id="${idPrefix}Blur" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="2.1" />
    </filter>
    <radialGradient id="${idPrefix}Cyan" cx="42%" cy="42%" r="58%">
      <stop offset="0%" stop-color="#99f6e4" stop-opacity="0.95" />
      <stop offset="50%" stop-color="#2dd4bf" stop-opacity="0.78" />
      <stop offset="100%" stop-color="#0ea5e9" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="${idPrefix}Amber" cx="55%" cy="52%" r="56%">
      <stop offset="0%" stop-color="#fef3c7" stop-opacity="0.92" />
      <stop offset="48%" stop-color="#f59e0b" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#d97706" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="${idPrefix}Violet" cx="50%" cy="55%" r="55%">
      <stop offset="0%" stop-color="#d8b4fe" stop-opacity="0.85" />
      <stop offset="55%" stop-color="#a855f7" stop-opacity="0.58" />
      <stop offset="100%" stop-color="#6d28d9" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="${idPrefix}MaskGrad" cx="50%" cy="50%" r="48%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.9" />
      <stop offset="65%" stop-color="#ffffff" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
    </radialGradient>
    <pattern id="${idPrefix}Dots" width="3" height="3" patternUnits="userSpaceOnUse">
      <rect x="0.75" y="0.75" width="1.1" height="1.1" fill="#ffffff" fill-opacity="0.52" />
    </pattern>
    <mask id="${idPrefix}DotMask">
      <circle cx="16" cy="16" r="12" fill="url(#${idPrefix}MaskGrad)" />
    </mask>
  </defs>
  <g filter="url(#${idPrefix}Blur)">
    <ellipse cx="12.5" cy="14" rx="9.2" ry="7.6" fill="url(#${idPrefix}Cyan)" />
    <ellipse cx="19.5" cy="17.8" rx="8.4" ry="7.4" fill="url(#${idPrefix}Violet)" />
    <ellipse cx="17.2" cy="14.5" rx="7.2" ry="6.8" fill="url(#${idPrefix}Amber)" />
    <circle cx="15.5" cy="15.2" r="3.4" fill="#ffffff" fill-opacity="0.65" />
  </g>
  <rect x="4" y="4" width="24" height="24" fill="url(#${idPrefix}Dots)" mask="url(#${idPrefix}DotMask)" />
</svg>`;
}

export const PIXEL_SPARKLE = renderNebulaIcon('pmNebula', 30);

export const PIXEL_CLOSE = `<svg class="px-icon" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M4 4h3v3H4zM7 7h3v3H7zM10 10h4v4h-4zM14 14h3v3h-3zM17 17h3v3h-3zM17 4h3v3h-3zM14 7h3v3h-3zM7 14h3v3H7zM4 17h3v3H4z"/>
</svg>`;

export const PIXEL_COPY = `<svg class="px-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M8 3h12v14h-2V5H8zM4 7h12v14H4zm2 2v10h8V9z"/>
</svg>`;

export const PIXEL_CHECK = `<svg class="px-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M19 5h3v3h-3zM17 7h3v3h-3zM15 9h3v3h-3zM13 11h3v3h-3zM11 13h3v3h-3zM9 15h3v3H9zM7 13h3v3H7zM5 11h3v3H5zM3 9h3v3H3z"/>
</svg>`;

export const PIXEL_UPLOAD = `<svg class="px-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M11 3h2v2h-2zM9 5h6v2H9zM7 7h10v2H7zM5 9h4v2H5zM15 9h4v2h-4zM11 9h2v7h-2zM4 16h2v5H4zM18 16h2v5h-2zM4 19h16v2H4z"/>
</svg>`;

export const PIXEL_LINK = `<svg class="px-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M4 8h7v2H4zM2 10h2v4H2zM4 14h7v2H4zM13 8h7v2h-7zM20 10h2v4h-2zM13 14h7v2h-7zM8 11h8v2H8z"/>
</svg>`;

export const PIXEL_DOWNLOAD = `<svg class="px-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M11 3h2v8h-2zM5 10h4v2H5zM15 10h4v2h-4zM7 12h10v2H7zM9 14h6v2H9zM11 16h2v1h-2zM4 16h2v5H4zM18 16h2v5h-2zM4 19h16v2H4z"/>
</svg>`;

export const PIXEL_RESET = `<svg class="px-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M6 4h2v2H6zM4 6h4v2H4zM6 8h2v2H6zM8 5h8v2H8zM16 7h2v2h-2zM18 9h2v6h-2zM16 15h2v2h-2zM8 17h8v2H8zM6 15h2v2H6zM4 13h2v2H4z"/>
</svg>`;

export const PIXEL_BOLT = `<svg class="px-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M12 2h4v2h-4zM10 4h4v2h-4zM8 6h5v2H8zM6 8h5v2H6zM5 10h14v2H5zM5 12h12v2H5zM11 14h5v2h-5zM10 16h5v2h-5zM9 18h4v2H9zM8 20h3v2H8z"/>
</svg>`;

export const PIXEL_FILE = `<svg class="px-icon" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M5 2h10v2H7v16h10V9h2v13H5zM15 2h2v2h-2zM15 4h4v2h-4zM15 6h4v3h-4zM9 11h6v2H9zM9 15h6v2H9z"/>
</svg>`;

export const PIXEL_SEARCH = `<svg class="px-icon" width="15" height="15" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M7 3h6v2H7zM5 5h2v2H5zM13 5h2v2h-2zM3 7h2v6H3zM15 7h2v6h-2zM5 13h2v2H5zM13 13h2v2h-2zM7 15h6v2H7zM15 15h2v2h-2zM17 17h2v2h-2zM19 19h2v2h-2z"/>
</svg>`;

export const PIXEL_CHEVRON_DOWN = `<svg class="px-icon" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M4 8h3v2H4zM6 10h3v2H6zM8 12h3v2H8zM10 14h4v2h-4zM13 12h3v2h-3zM15 10h3v2h-3zM17 8h3v2h-3z"/>
</svg>`;

export const PIXEL_REFRESH = `<svg class="px-icon" width="15" height="15" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M8 4h8v2H8zM6 6h2v2H6zM4 8h2v4H4zM16 6h2v2h-2zM18 4h2v6h-2zM14 8h4v2h-4zM18 12h2v4h-2zM16 16h2v2h-2zM8 18h8v2H8zM6 16h2v2H6zM4 14h2v6H4zM6 14h4v2H6z"/>
</svg>`;

export const PIXEL_CODE = `<svg class="px-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
  <path d="M6 7h2v2H6zM4 9h2v2H4zM2 11h2v2H2zM4 13h2v2H4zM6 15h2v2H6zM16 7h2v2h-2zM18 9h2v2h-2zM20 11h2v2h-2zM18 13h2v2h-2zM16 15h2v2h-2zM13 5h2v3h-2zM12 8h2v3h-2zM11 11h2v3h-2zM10 14h2v3h-2zM9 17h2v2H9z"/>
</svg>`;

/**
 * Iconos pixel-art de alta densidad (24×24) para los 5 niveles de regularidad:
 * D = Brote (Calentando)
 * C = Pulso de actividad (Esporádico)
 * B = Rayo eléctrico (Buen ritmo)
 * A = Llama vibrante (Constante)
 * S = Corona real (Imparable)
 */
const REGULARITY_TIER_INNER: Record<RegularityGrade, string> = {
  // Brote pixel-art detallado (hojas simétricas con luz + tallo + tierra)
  D: `
    <path fill="#1a7f37" d="M11 11h2v9h-2zM4 8h5v4H4zM15 6h5v4h-5z"/>
    <path fill="#39d353" d="M3 6h6v2H3zM4 8h6v2H4zM6 10h5v2H6zM14 4h6v2h-6zM13 6h6v2h-6zM13 8h5v2h-5z"/>
    <path fill="#7ee787" d="M4 6h4v1H4zM15 4h4v1h-4zM14 6h3v1h-3z"/>
    <path fill="#00e5ff" d="M17 4h2v2h-2zM4 6h2v2H4z"/>
    <path fill="#6e7681" d="M6 19h12v2H6z"/>
    <path fill="#8b949e" d="M8 18h8v1H8z"/>
  `,
  // Pulso / señal ECG vibrante (actividad intermitente)
  C: `
    <path fill="#ff6d00" d="M2 13h5v2H2zM7 14h2v3H7zM9 6h2v10H9zM11 9h2v11h-2zM13 15h2v5h-2zM15 10h2v7h-2zM17 13h5v2h-5z"/>
    <path fill="#ff9900" d="M2 12h5v2H2zM7 13h2v3H7zM9 5h2v9H9zM11 8h2v10h-2zM13 14h2v5h-2zM15 9h2v6h-2zM17 12h5v2h-5z"/>
    <path fill="#ffd600" d="M9 4h2v4H9zM15 8h2v3h-2zM2 12h3v1H2zM19 12h3v1h-3z"/>
    <path fill="#ffffff" d="M9 4h2v2H9z"/>
  `,
  // Rayo eléctrico de alta resolución (buen ritmo)
  B: `
    <path fill="#00e5ff" d="M12 2h6v2h-6zM10 4h6v2h-6zM8 6h6v2H8zM6 8h6v2H6z"/>
    <path fill="#39d353" d="M4 10h16v2H4zM4 12h14v2H4zM10 14h7v2h-7zM9 16h6v2H9zM8 18h5v2H8zM7 20h4v2H7z"/>
    <path fill="#7ee787" d="M7 10h9v2H7zM11 14h4v2h-4z"/>
    <path fill="#ffffff" d="M11 4h3v2h-3zM9 8h4v2H9zM8 10h5v2H8z"/>
  `,
  // Llama pixel-art de 4 capas (constante)
  A: `
    <path fill="#ff1744" d="M11 2h2v2h-2zM10 4h4v2h-4zM8 6h7v2H8zM7 8h9v2H7zM5 10h13v3H5zM4 13h16v5H4zM6 18h12v2H6zM8 20h8v2H8z"/>
    <path fill="#ff6d00" d="M11 4h2v3h-2zM9 7h6v3H9zM7 10h10v3H7zM6 13h12v4H6zM7 17h10v2H7zM9 19h6v2H9z"/>
    <path fill="#ffd600" d="M10 9h4v3h-4zM8 12h8v5H8zM9 17h6v2H9z"/>
    <path fill="#ffffff" d="M10 14h4v4h-4zM11 12h2v2h-2z"/>
  `,
  // Corona real con joyas de espectro (imparable)
  S: `
    <path fill="#ff8f00" d="M3 8h2v10H3zM19 8h2v10h-2zM4 17h16v3H4z"/>
    <path fill="#ffd600" d="M3 7h3v10H3zM18 7h3v10h-3zM10 5h4v12h-4zM6 11h4v6H6zM14 11h4v6h-4zM4 15h16v3H4z"/>
    <path fill="#fff176" d="M4 8h1v7H4zM11 6h2v7h-2zM19 8h1v7h-1z"/>
    <path fill="#00e5ff" d="M3 5h2v2H3zM19 5h2v2h-2z"/>
    <path fill="#a855f7" d="M11 3h2v2h-2zM7 13h2v2H7zM15 13h2v2h-2z"/>
    <path fill="#ff1744" d="M11 12h2v3h-2z"/>
  `,
};

export function renderRegularityTierIcon(grade: RegularityGrade, size = 18): string {
  return `<svg class="px-icon tier-px-icon" width="${size}" height="${size}" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">${REGULARITY_TIER_INNER[grade]}</svg>`;
}
