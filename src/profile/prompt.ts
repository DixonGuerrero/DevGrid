export const AI_PROFILE_PROMPT = `Actúa como un tech lead senior evaluando mi perfil técnico para DevGrid.

Usa todo lo que sabes de mí (nuestras conversaciones previas, proyectos, código, CV o preguntas que te he hecho).
Si NO conoces mi usuario de GitHub o mi stack principal, hazme primero máximo 2 preguntas breves antes de generar el resultado.

REGLAS ESTRICTAS DE CALIBRACIÓN (sé crítico, realista y NO infles niveles):
- 0 a 34 (Junior): aprendiendo, proyectos personales o ~0–1 año de experiencia.
- 35 a 59 (Mid): experiencia real en producción resolviendo tareas con autonomía.
- 60 a 84 (Semi Senior): diseña arquitectura sólida, depura producción compleja y mentorea.
- 85 a 100 (Senior): años liderando sistemas a escala y dominio profundo del ecosistema.
- Incluye entre 6 y 12 tecnologías reales (lenguajes, frameworks, bases de datos, cloud/DevOps).
- Usa nombres oficiales estándar (ej: Java, Spring Boot, TypeScript, React, Python, PostgreSQL, Docker, AWS, Git).

Cuando tengas la información, responde ÚNICAMENTE con un bloque Markdown siguiendo EXACTAMENTE este formato:

\`\`\`markdown
# DevGrid Profile
user: mi_usuario_github
subtitle: Rol principal · breve resumen técnico (máx. 90 caracteres)
overall: auto

## Stack
- Java: 50
- Spring Boot: 42
- PostgreSQL: 44
- Docker: 24
- Git: 46
\`\`\``;
