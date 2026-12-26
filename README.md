# DevGrid

Dashboard web estático en **Vanilla TypeScript + Vite** (inspirado en la estética de `yearin.ai`) que unifica en una **sola página** tu perfil técnico y tu actividad real en GitHub con modo **Dark / Light**, animaciones de scroll de una sola vez y soporte `<iframe>` granular.

## Características

- **Single Page unificada (`index.html`)**:
  - **Sección `#stack` (Tech Stack & Seniority)**: tipografía oficial **Geist Pixel Square** + **Geist Variable**, barra general de **`7×52`** bloques con degradado de espectro visible (`azul → verde → naranja → violeta`) y borde inclinado (`/`), más barras individuales **`3×52`** con iconos oficiales (`devicon`) y degradado por tecnología.
  - **Sección `#github` (Actividad & Regularidad)**: carga los datos en segundo plano desde el arranque y los revela al hacer scroll **una sola vez**. Incluye:
    - **Calificación por regularidad (`S / A / B / C / D`)** calculada con días activos, consistencia semanal, racha máxima y racha actual, mostrada con una barra verde GitHub de **`7×52`** (misma altura que la barra de seniority).
    - **KPIs `3×2`** estilo `yearin.ai` (Contribuciones, Días activos, Semanas activas, Racha actual, Racha máxima y Día pico).
    - **Calendario interactivo `7×53`** con navegación por teclado (`Arrow*`, `Home`, `End`, `Escape`), tooltips flotantes, caché local de 15 min, cancelación con `AbortController` y fallback automático a la API oficial de GitHub Events (90 días).
    - **Actividad por día de la semana (`Lun–Dom`)** con mini barras inclinadas de bloques (`2×28`).
- **Perfiles públicos con IA (sin backend)**: cualquier desarrollador puede pulsar **"Crear el mío"** para copiar un prompt calibrado, pegarlo en ChatGPT / Claude / Gemini y cargar la respuesta `.md` (pegando texto o subiendo un archivo `.md`). Su perfil queda guardado en `localStorage`, se sincroniza automáticamente con su `@usuario` de GitHub, y puede compartirse o embeberse mediante un enlace compacto (`?p=...`).
- **Tema Dark (`#000000`) / Light (`#ffffff`)**: alternable al instante desde la cabecera con persistencia en `localStorage`, parámetro `?theme=` y detección de `prefers-color-scheme`. Los iconos y rampas de degradado se adaptan automáticamente mediante CSS `color-mix()`.
- **Modo Embed granular (`?embed=1`)**: permite embeber la página completa o una sola sección (`?section=stack` o `?section=github`).

## Parámetros por URL

- `?user=DixonGuerrero` — Usuario de GitHub a consultar.
- `?year=2025` — Período específico (`last` por defecto para los últimos 365 días, o cualquier año `YYYY`).
- `?theme=light` | `?theme=dark` — Fuerza el tema claro u oscuro.
- `?section=stack` | `?section=github` — Muestra solo una de las dos secciones.
- `?p=<base64url>` — Carga un perfil compartido o embebido sin sobrescribir el `localStorage` del visitante.
- `?embed=1` — Activa el modo compacto para `<iframe>` ocultando navegación y pie.

Ejemplo para embeber solo la sección de GitHub en modo oscuro:
```text
?user=DixonGuerrero&year=last&theme=dark&section=github&embed=1
```

## Estructura del proyecto

```text
DevGrid/
├── index.html                  # Página única unificada (#stack + #github)
├── public/
│   └── favicon.svg             # Favicon vectorial 9x9 con curva ascendente en espectro
├── vite.config.ts              # Build estático con rutas relativas (base: './')
├── tsconfig.json               # Configuración estricta de TypeScript (app)
├── tsconfig.test.json          # Configuración estricta de TypeScript (tests)
├── src/
│   ├── main.ts                 # Bootstrap, tema Dark/Light, URL params y orquestación
│   ├── styles/
│   │   ├── fonts.css           # @font-face para Geist Pixel Square y Geist Variable
│   │   └── app.css             # Tokens Dark/Light, scroll reveal one-shot y layout
│   ├── shared/
│   │   ├── blockGrid.ts        # Grillas inclinadas (7x52, 3x52, 2x28) y animaciones numéricas
│   │   ├── pixelIcons.ts       # Iconos pixel-art 24x24 y emblemas de regularidad
│   │   └── reveal.ts           # IntersectionObserver one-shot (unobserve)
│   ├── profile/
│   │   ├── types.ts            # Tipos de perfiles portables (.md / ?p=)
│   │   ├── prompt.ts           # Prompt calibrado para generar el .md con IA
│   │   ├── parser.ts           # Parser tolerante de Markdown y serializador .md
│   │   ├── catalog.ts          # Catálogo (+75 tecnologías) con Devicon CDN y monograma fallback
│   │   ├── codec.ts            # Codificador/decodificador Base64URL para ?p=
│   │   ├── storage.ts          # Persistencia segura en localStorage
│   │   └── modal.ts            # Modal nativo <dialog> (copiar prompt, pegar/subir .md, compartir)
│   ├── skills/
│   │   ├── types.ts            # Tipos de tecnologías y niveles de seniority
│   │   ├── seniority.ts        # Cálculo automático de nivel general
│   │   ├── skills.data.ts      # Configuración editable de tecnologías, % e iconos oficiales
│   │   └── section.ts          # Renderizado de la sección #stack
│   └── github/
│       ├── types.ts            # Tipos de contribuciones, regularidad y estadísticas
│       ├── api.ts              # Proxy anual, fallback oficial 90d, caché y AbortController
│       ├── stats.ts            # Cálculo puro de rachas, regularidad (S-D) y desglose semanal
│       ├── calendar.ts         # Calendario 7x53, delegación de eventos, teclado y tooltip
│       └── section.ts          # Controlador de #github, KPIs, regularidad y snippet embed
└── tests/
    ├── functionality.test.ts   # Pruebas funcionales del motor, API, stats y componentes UI
    ├── integrity.test.ts       # Integridad de catálogo, round-trips (.md / ?p=), HTML y assets
    ├── quality.test.ts         # Accesibilidad ARIA, paridad Dark/Light, higiene TS y build Vite
    └── security.test.ts        # Prevención XSS/SVG/CSS, sanitización y validación defensiva
```

## Desarrollo local y despliegue en GitHub Pages

```bash
npm install
npm run dev        # Servidor de desarrollo en caliente (http://localhost:5173/)
npm test           # Ejecuta la suite de pruebas (funcionalidad, integridad, calidad y seguridad)
npm run typecheck  # Verifica tipos TypeScript en src y tests
npm run build      # Verifica tipos TypeScript y genera ./dist estático
npm run preview    # Previsualiza el build de producción
```

Para desplegar automáticamente en **GitHub Pages**:
1. Sube los cambios a la rama `main`.
2. En GitHub, ve a **Settings → Pages → Source** y selecciona **GitHub Actions** (el workflow `.github/workflows/deploy.yml` ejecuta `npm test`, compila y publica `./dist`).
