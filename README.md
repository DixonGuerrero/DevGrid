# DevGrid

Widget web ligero y 100% estático (sin dependencias JS externas ni paso de compilación) que replica el calendario de contribuciones de GitHub con soporte para tema oscuro/claro, años dinámicos por usuario, racha actual y máxima, caché local y modo `<iframe>` limpio para embeber.

## Características

- **Sin dependencias en runtime**: HTML, CSS nativo con variables de tema y Vanilla JS, listo para carga instantánea en GitHub Pages.
- **Estética fiel a GitHub**: Modo oscuro (`#0d1117`) y modo claro (`#ffffff`) alternables al instante, con persistencia en `localStorage` y detección de `prefers-color-scheme`.
- **Historial anual dinámico y respaldo automático**:
  - Consulta el calendario completo mediante `github-contributions-api.jogruber.de` y usa la API pública oficial de GitHub (`api.github.com/users/{user}/events/public`) como respaldo automático.
  - Genera el selector de años dinámicamente según la fecha de creación de la cuenta de GitHub.
  - Incluye caché de 15 minutos en `sessionStorage` (con respaldo en memoria para iframes restringidos) y cancelación de peticiones concurrentes con `AbortController`.
- **Racha actual y racha máxima**: Muestra ambas estadísticas en el pie del widget con soporte responsivo en móvil y escritorio.
- **Accesible y táctil**: Delegación de eventos en la cuadrícula, navegación por teclado con flechas (`role="gridcell"` + roving `tabindex`) y tooltips interactivos adaptables en escritorio y móvil.
- **Modo Embed real (`?embed=1`)**: Botón integrado para copiar el fragmento `<iframe>` limpio (oculta buscador, recarga y botón embed manteniendo perfil, selector de año y cambio de tema).

## Parámetros por URL

Los cambios de usuario, año y tema se sincronizan automáticamente en la URL:

- `?user=DixonGuerrero` — Usuario de GitHub a consultar.
- `?year=2025` — Período específico (`last` por defecto para los últimos 365 días, o cualquier año `YYYY`).
- `?theme=light` | `?theme=dark` — Fuerza el tema claro u oscuro.
- `?embed=1` — Activa el modo compacto para `<iframe>` sin márgenes externos ni controles de edición.

Ejemplo completo:
```text
?user=DixonGuerrero&year=2025&theme=dark&embed=1
```

## Estructura del proyecto

```text
DevGrid/
├── index.html       # Estructura semántica del widget (sin Tailwind CDN)
├── css/
│   └── styles.css   # Variables de tema (Dark/Light), modo embed, cuadrícula y animaciones
├── js/
│   ├── api.js       # Caché sessionStorage/memoria, AbortController, avatar SVG y APIs
│   ├── calendar.js  # Cuadrícula, delegación de eventos, teclado, rachas y tooltip
│   └── app.js       # Estado, años dinámicos, sincronización URL/tema y snippet embed
├── .gitignore
└── README.md
```

## Uso local o en GitHub Pages

El proyecto es 100% estático (HTML, CSS y JS), por lo que funciona directamente en **GitHub Pages** sin pasos de compilación:

1. Sube el repositorio a GitHub.
2. Ve a **Settings → Pages**.
3. En **Source**, selecciona la rama `main` y la carpeta `/ (root)`.
4. Guarda los cambios y abre la URL generada por GitHub Pages.
