# DevGrid

Widget web ligero que replica el calendario de contribuciones de GitHub con soporte para tema oscuro/claro, consulta por usuario y año, cálculo de racha máxima y código `<iframe>` listo para embeber.

## Características

- **Estética fiel a GitHub**: Modo oscuro (`#0d1117`) y modo claro alternables al instante.
- **Historial anual y respaldo automático**: Consulta el calendario completo de 365 días mediante `github-contributions-api.jogruber.de` y usa la API pública oficial de GitHub (`api.github.com/users/{user}/events/public`) como respaldo automático.
- **Parámetros por URL**: Personaliza el usuario y el tema directamente en la dirección:
  - `?user=DixonGuerrero`
  - `?user=octocat&theme=light`
- **Embed rápido**: Botón integrado para copiar el fragmento `<iframe>` listo para portafolios o sitios web.
- **Responsive y táctil**: Desplazamiento horizontal suave y tooltips interactivos en escritorio y móvil.

## Estructura del proyecto

```text
DevGrid/
├── index.html       # Estructura principal del widget
├── css/
│   └── styles.css   # Variables de tema (Dark/Light), cuadrícula y animaciones
├── js/
│   ├── api.js       # Consultas a APIs de contribuciones y perfil de GitHub
│   ├── calendar.js  # Renderizado de celdas, meses, rachas y tooltips
│   └── app.js       # Estado, eventos de interfaz, tema y snippet embed
├── .gitignore
└── README.md
```

## Uso local o en GitHub Pages

El proyecto es 100% estático (HTML, CSS y JS), por lo que funciona directamente en **GitHub Pages** sin pasos de compilación:

1. Sube el repositorio a GitHub.
2. Ve a **Settings → Pages**.
3. En **Source**, selecciona la rama `main` y la carpeta `/ (root)`.
4. Guarda los cambios y abre la URL generada por GitHub Pages.
