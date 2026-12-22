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

## CLI local (`devgrid`) — Recap 100% offline

Además de la web estática, esta rama incluye un CLI local en `src/cli/` (**0 dependencias en runtime**, Node `>=20` y `git` en `PATH`) que analiza tus repositorios locales y sirve la UI de DevGrid en `127.0.0.1` con tus datos inyectados en memoria:

- **Privacidad estricta**: ningún dato sale del computador. Solo enlace a `127.0.0.1` (nunca `0.0.0.0`), token efímero por sesión (`?key=`), validación de `Host`/`Origin`/`Sec-Fetch-Site`, CSP 100% offline e iconos SVG locales en `dist/icons/`. El payload solo contiene tecnologías, conteos diarios, nombre para mostrar y número de repos (nunca nombres/rutas de repos, mensajes de commit ni correos).
- **Enfoque recap anual**: la barra superior (`Nivel general`) conserva el cálculo calibrado de seniority (frenado por antigüedad y meses activos reales), mientras que `Uso por tecnología` muestra la cuota real del período (`50%` commits + `50%` líneas, excluyendo `Git`) junto a `commits · repos` y `Actividad Git local.`.
- **Filtrado por año**: por defecto usa el año en curso (ej. `2026`), lista en el checklist solo los repos con commits del autor en ese año y oculta el selector redundante en la web. Usa `--year all` para abarcar los últimos 24 meses con selector de años.

```bash
# Construir y ejecutar localmente (abre el checklist interactivo y el navegador)
npm run cli -- --dir ~/Dev/Proyectos

# O directamente una vez compilado con npm run build:cli
node dist/cli.js --dir ~/Dev/Proyectos
node dist/cli.js --dir ~/Dev/Proyectos --year 2025
node dist/cli.js --dir ~/Dev/Proyectos --year all
node dist/cli.js --dir ~/Dev/Proyectos --author personal@mail.com --author trabajo@empresa.com --yes
node dist/cli.js --dir ~/Dev/Proyectos --json
```

> Cuando `@dixonguerrero/devgrid` se publique en npm, podrá ejecutarse directamente con `npx @dixonguerrero/devgrid`.

### Flags del CLI

| Flag | Descripción |
|---|---|
| `--dir <ruta>` | Directorio raíz donde buscar repos `.git` (por defecto: `cwd`) |
| `--depth <n>` | Profundidad máxima de búsqueda (por defecto: `3`) |
| `--author <email>` | Correo de autor adicional (repetible) |
| `--year <YYYY\|all>` | Filtra repos y análisis a un año (por defecto: año actual; `all` para últimos 24m) |
| `--port <n>` | Puerto local en `127.0.0.1` (por defecto: `7420`, con fallback automático) |
| `--no-open` | No abre el navegador automáticamente |
| `-y, --yes` | Selecciona todos los repos encontrados sin preguntar |
| `--json` | Imprime el JSON agregado por `stdout` y sale sin levantar servidor |
| `-v, --version` | Muestra la versión |
| `-h, --help` | Muestra la ayuda |

El servidor se cierra con `Ctrl+C` (`SIGINT`/`SIGTERM`) o automáticamente tras 1 hora sin peticiones.

## Estructura del proyecto

```text
DevGrid/
├── index.html                  # Página única unificada (#stack + #github)
├── vite.config.ts              # Build estático con rutas relativas (base: './')
├── tsconfig.json               # Configuración estricta de TypeScript (web)
├── tsconfig.cli.json           # Configuración estricta de TypeScript (CLI)
├── scripts/
│   └── build-cli.mjs           # Empaqueta dist/cli.js, copia 68 SVGs a dist/icons/ y compila tests
└── src/
    ├── main.ts                 # Bootstrap, tema Dark/Light, URL params y detección modo local
    ├── styles/
    │   ├── fonts.css           # @font-face para Geist Pixel Square y Geist Variable
    │   └── app.css             # Tokens Dark/Light, scroll reveal one-shot y layout
    ├── shared/
    │   ├── blockGrid.ts        # Grillas inclinadas (7x52, 3x52, 2x28) y animaciones numéricas
    │   └── reveal.ts           # IntersectionObserver one-shot (unobserve)
    ├── profile/
    │   ├── types.ts            # Tipos de perfiles portables (.md / ?p=)
    │   ├── prompt.ts           # Prompt calibrado para generar el .md con IA
    │   ├── parser.ts           # Parser tolerante de Markdown y serializador .md
    │   ├── catalog.ts          # Catálogo (+75 tecnologías) con Devicon CDN / iconos locales
    │   ├── codec.ts            # Codificador/decodificador Base64URL para ?p=
    │   ├── storage.ts          # Persistencia segura en localStorage
    │   └── modal.ts            # Modal nativo <dialog> (copiar prompt, pegar/subir .md, compartir)
    ├── skills/
    │   ├── types.ts            # Tipos de tecnologías y niveles de seniority
    │   ├── seniority.ts        # Cálculo automático de nivel general
    │   ├── skills.data.ts      # Configuración editable de tecnologías, % e iconos oficiales
    │   └── section.ts          # Renderizado de la sección #stack (seniority web / uso local)
    ├── github/
    │   ├── types.ts            # Tipos de contribuciones, regularidad, estadísticas y modo local
    │   ├── api.ts              # Proxy anual, fallback oficial 90d, caché y AbortController
    │   ├── stats.ts            # Cálculo puro de rachas, regularidad (S-D) y desglose semanal
    │   ├── calendar.ts         # Calendario 7x53, delegación de eventos, teclado y tooltip
    │   └── section.ts          # Controlador de #github, KPIs, regularidad y modo Git local
    └── cli/
        ├── types.ts            # Contrato LocalDevGridPayload
        ├── discover.ts         # Identidad Git y descubrimiento de repos (.git dir/archivo)
        ├── scan.ts             # Parser git log, evidencia por manifiesto, filtro --year y calendario
        ├── score.ts            # Techo de seniority calibrado y cuota real de uso por tecnología
        ├── server.ts           # Servidor HTTP 127.0.0.1, ?key=, CSP offline y apertura de navegador
        ├── ui.ts               # Aviso de privacidad, checklist interactivo y spinner con fallback
        ├── main.ts             # Entrypoint y flags del CLI
        └── *.test.ts           # Suite de pruebas con node --test
```

## Desarrollo local y despliegue en GitHub Pages

```bash
npm install
npm run dev        # Servidor de desarrollo en caliente (http://localhost:5173/)
npm run build      # Verifica tipos TypeScript y genera ./dist estático (GitHub Pages)
npm run typecheck  # Verifica tipos de la web y del CLI
npm run build:cli  # Compila la web, dist/cli.js y copia los iconos locales
npm run cli        # Ejecuta build:cli y arranca el CLI local
npm test           # Compila y ejecuta las pruebas del CLI con node --test
npm run preview    # Previsualiza el build de producción
```

Para desplegar automáticamente en **GitHub Pages**:
1. Sube los cambios a la rama `main`.
2. En GitHub, ve a **Settings → Pages → Source** y selecciona **GitHub Actions** (el workflow `.github/workflows/deploy.yml` compila y publica `./dist`).
