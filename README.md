# DevGrid

Suite de widgets web ligeros en **Vanilla TypeScript + Vite** (build 100% estático listo para GitHub Pages) con dos páginas:
1. **`index.html` — Calendario de contribuciones de GitHub**: soporte para tema oscuro/claro, años dinámicos por usuario, racha actual/máxima, caché local y modo `<iframe>` (`?embed=1`).
2. **`skills.html` — Tech Stack & Seniority (`yearin.ai` style)**: fondo `#000000`, tipografía oficial **Geist Pixel Square** + **Geist Variable**, barra general de seniority (`Junior · Mid · Semi Senior · Senior`) en degradado vibrante de espectro visible (azul → verde → naranja → violeta) y barras individuales con iconos SVG oficiales (`devicon`) y el color propio de cada tecnología.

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
├── index.html                # Widget de contribuciones de GitHub
├── skills.html               # Página de nivel general y barras por tecnología (estilo yearin.ai)
├── vite.config.ts            # Build multi-página con rutas relativas (base: './')
├── tsconfig.json             # Configuración estricta de TypeScript
├── css/
│   └── styles.css            # Estilos y variables Dark/Light del calendario
├── js/
│   ├── api.js                # Caché sessionStorage/memoria, AbortController y APIs de GitHub
│   ├── calendar.js           # Cuadrícula, delegación de eventos, teclado, rachas y tooltip
│   └── app.js                # Estado, años dinámicos, sincronización URL/tema y snippet embed
└── src/
    ├── home.ts               # Entrada Vite del widget de contribuciones
    └── skills/
        ├── fonts.css         # @font-face para Geist Pixel Square y Geist Variable
        ├── skills.css        # Tokens yearin.ai, barra de espectro visible y modo embed
        ├── types.ts          # Tipos de tecnologías y niveles de seniority
        ├── level.ts          # Cálculo de nivel general y contraste de colores sobre negro
        ├── skills.data.ts    # Configuración editable de tecnologías, % e iconos oficiales
        └── main.ts           # Renderizado accesible (role="progressbar") de skills.html
```

## Desarrollo local y despliegue en GitHub Pages

```bash
npm install
npm run dev      # Servidor de desarrollo en caliente (/, /skills.html)
npm run build    # Verifica tipos TypeScript y genera ./dist estático
npm run preview  # Previsualiza el build de producción
```

Para desplegar automáticamente en **GitHub Pages**:
1. Sube los cambios a la rama `main`.
2. En GitHub, ve a **Settings → Pages → Source** y selecciona **GitHub Actions** (el workflow `.github/workflows/deploy.yml` compila y publica `./dist`).
