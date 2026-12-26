import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  GitHubApiError,
  build365DaysArray,
  fetchAnnualContributions,
  fetchPublicEventsFallback,
  fetchUserProfile,
} from '../src/github/api';
import {
  formatShortDate,
  initCalendarEvents,
  renderCalendar,
  renderEmptyCalendar,
  type CalendarDom,
} from '../src/github/calendar';
import { initGitHubSection } from '../src/github/section';
import {
  calculateRegularityScore,
  calculateStreaks,
  calculateWeekdayTotals,
  computeGitHubStats,
  findBusiestDay,
  formatDateISO,
  parseLocalDate,
  resolveRegularityGrade,
} from '../src/github/stats';
import type { ContributionDay } from '../src/github/types';
import { resolveProfileToSkillsConfig, resolveSkillItem } from '../src/profile/catalog';
import { initProfileModal } from '../src/profile/modal';
import { parseProfileMarkdown } from '../src/profile/parser';
import {
  MAIN_GRID_COLS,
  OVERALL_GRID_ROWS,
  OVERALL_SLANT_SPAN,
  SKILL_GRID_ROWS,
  SKILL_SLANT_SPAN,
  WEEKDAY_GRID_COLS,
  WEEKDAY_GRID_ROWS,
  WEEKDAY_SLANT_SPAN,
  animateNumber,
  clampPercentage,
  computeRampMix,
  computeRowFilledCols,
  ensureVibrantOnBlack,
  interpolateSpectrumColor,
  renderRampGrid,
  renderSpectrumGrid,
} from '../src/shared/blockGrid';
import { createScrollReveal } from '../src/shared/reveal';
import { mountStackSection } from '../src/skills/section';
import { resolveOverallSummary, resolveSeniorityTier } from '../src/skills/seniority';
import { FakeEvent, installDomEnv } from './helpers/dom';

function relativeLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

describe('Funcionamiento del proyecto DevGrid', () => {
  describe('Motor de grillas inclinadas y colorimetría (blockGrid)', () => {
    it('clampPercentage normaliza rangos, redondea decimales y maneja NaN/Infinity', () => {
      assert.equal(clampPercentage(-15), 0);
      assert.equal(clampPercentage(0), 0);
      assert.equal(clampPercentage(42.6), 43);
      assert.equal(clampPercentage(42.4), 42);
      assert.equal(clampPercentage(180), 100);
      assert.equal(clampPercentage(Number.NaN), 0);
      assert.equal(clampPercentage(Number.POSITIVE_INFINITY), 0);
    });

    it('interpolateSpectrumColor interpola suavemente de azul (#2563ff) a violeta (#a855f7)', () => {
      assert.equal(interpolateSpectrumColor(0), '#2563ff');
      assert.equal(interpolateSpectrumColor(1), '#a855f7');
      assert.equal(interpolateSpectrumColor(-5), '#2563ff');
      assert.equal(interpolateSpectrumColor(9), '#a855f7');
      assert.match(interpolateSpectrumColor(0.5), /^#[0-9a-f]{6}$/);
    });

    it('ensureVibrantOnBlack aclara colores oscuros hasta garantizar luminancia >= 0.34', () => {
      const lifted = ensureVibrantOnBlack('#0a0f18');
      assert.match(lifted, /^#[0-9a-f]{6}$/);
      assert.ok(relativeLuminance(lifted) >= 0.34);

      assert.equal(ensureVibrantOnBlack('#f7df1e'), '#f7df1e');
      assert.equal(ensureVibrantOnBlack('invalid'), '#ffffff');
    });

    it('computeRampMix aplica mezcla progresiva y boost en el borde derecho (> 0.82)', () => {
      assert.deepEqual(computeRampMix(0), { mixPct: 30, edgeBoostPct: 0 });
      assert.deepEqual(computeRampMix(0.82), { mixPct: 100, edgeBoostPct: 0 });
      const peak = computeRampMix(1);
      assert.equal(peak.mixPct, 100);
      assert.equal(peak.edgeBoostPct, 18);
    });

    it('computeRowFilledCols mantiene bordes exactos (0%, 100%) e inclinación "/" monotónica', () => {
      assert.deepEqual(computeRowFilledCols(0, 7, 52, 3.5), [0, 0, 0, 0, 0, 0, 0]);
      assert.deepEqual(computeRowFilledCols(100, 7, 52, 3.5), [52, 52, 52, 52, 52, 52, 52]);

      const mid = computeRowFilledCols(50, 7, 52, 3.5);
      assert.equal(mid.length, 7);
      // En inclinación "/", la fila superior llena >= columnas que la fila inferior
      assert.ok(mid[0] > mid[6], `Esperado borde inclinado: ${mid.join(',')}`);
      for (let i = 1; i < mid.length; i++) {
        assert.ok(mid[i] <= mid[i - 1]);
      }
      const avg = mid.reduce((a, b) => a + b, 0) / (7 * 52);
      assert.ok(Math.abs(avg - 0.5) < 0.03, `Promedio debe aproximar 50% (obtenido: ${avg})`);
    });

    it('renderSpectrumGrid y renderRampGrid generan la cantidad exacta de celdas por dimensión', () => {
      const overallHtml = renderSpectrumGrid({
        pct: 48,
        rows: OVERALL_GRID_ROWS,
        slantSpan: OVERALL_SLANT_SPAN,
      });
      assert.equal(
        (overallHtml.match(/class="grid-cell/g) ?? []).length,
        OVERALL_GRID_ROWS * MAIN_GRID_COLS
      );

      const skillHtml = renderRampGrid({
        pct: 65,
        rows: SKILL_GRID_ROWS,
        slantSpan: SKILL_SLANT_SPAN,
      });
      assert.equal(
        (skillHtml.match(/class="grid-cell/g) ?? []).length,
        SKILL_GRID_ROWS * MAIN_GRID_COLS
      );

      const weekdayHtml = renderRampGrid({
        pct: 100,
        rows: WEEKDAY_GRID_ROWS,
        cols: WEEKDAY_GRID_COLS,
        slantSpan: WEEKDAY_SLANT_SPAN,
      });
      assert.equal(
        (weekdayHtml.match(/class="grid-cell is-filled/g) ?? []).length,
        WEEKDAY_GRID_ROWS * WEEKDAY_GRID_COLS
      );
    });

    it('animateNumber respeta prefers-reduced-motion y completa la animación hasta el valor final', () => {
      const envReduced = installDomEnv({ reducedMotion: true });
      try {
        const el = envReduced.document.createElement('span');
        animateNumber(el as unknown as HTMLElement, 73, '%');
        assert.equal(el.textContent, '73%');
      } finally {
        envReduced.cleanup();
      }

      const envAnimated = installDomEnv({ reducedMotion: false });
      try {
        const el = envAnimated.document.createElement('span');
        animateNumber(el as unknown as HTMLElement, 64, '%', 200);
        assert.equal(el.textContent, '64%');
      } finally {
        envAnimated.cleanup();
      }
    });
  });

  describe('Cálculo de Seniority (skills/seniority)', () => {
    it('clasifica exactamente todos los umbrales de seniority', () => {
      assert.equal(resolveSeniorityTier(0), 'Junior');
      assert.equal(resolveSeniorityTier(34), 'Junior');
      assert.equal(resolveSeniorityTier(35), 'Mid');
      assert.equal(resolveSeniorityTier(59), 'Mid');
      assert.equal(resolveSeniorityTier(60), 'Semi Senior');
      assert.equal(resolveSeniorityTier(84), 'Semi Senior');
      assert.equal(resolveSeniorityTier(85), 'Senior');
      assert.equal(resolveSeniorityTier(100), 'Senior');
    });

    it('calcula el promedio general redondeado y respeta overrides manuales', () => {
      assert.deepEqual(resolveOverallSummary({ skills: [] }), { level: 0, tier: 'Junior' });

      const auto = resolveOverallSummary({
        skills: [
          { id: 'a', name: 'A', level: 60, color: '#fff', iconUrl: 'x' },
          { id: 'b', name: 'B', level: 70, color: '#fff', iconUrl: 'x' },
        ],
      });
      assert.deepEqual(auto, { level: 65, tier: 'Semi Senior' });

      const manual = resolveOverallSummary({
        skills: [{ id: 'a', name: 'A', level: 30, color: '#fff', iconUrl: 'x' }],
        manualOverall: { tier: 'Mid', level: 45 },
      });
      assert.deepEqual(manual, { level: 45, tier: 'Mid' });
    });
  });

  describe('Parser de perfiles IA y resolución de catálogo (profile)', () => {
    it('extrae el bloque Markdown correcto ignorando texto conversacional y otros bloques de código', () => {
      const aiReply = `¡Claro! Aquí tienes un ejemplo previo:
\`\`\`json
{"ignore": true}
\`\`\`

Y aquí está tu diagnóstico calibrado:
\`\`\`markdown
# DevGrid Profile
usuario: @DixonGuerrero
rol: **Backend Engineer · Java & Cloud**
nivel: ssr

## Stack
- **Java**: 72%
* Spring Boot — 68
• Docker (54%)
1. AWS | 45
2) Node.js - 60
- Kotlin: 50/100 (Android)
- GitHub: 78
- T-SQL: 64
- java: 40
\`\`\`
Espero te sirva.`;

      const res = parseProfileMarkdown(aiReply);
      assert.equal(res.ok, true);
      if (res.ok) {
        assert.equal(res.profile.user, 'DixonGuerrero');
        assert.equal(res.profile.subtitle, 'Backend Engineer · Java & Cloud');
        assert.equal(res.profile.overallTier, 'Semi Senior');

        const byName = new Map(res.profile.skills.map((s) => [s.name, s.level]));
        assert.equal(byName.get('Java'), 72, 'Debe conservar el mayor nivel ante duplicados');
        assert.equal(byName.get('Spring Boot'), 68);
        assert.equal(byName.get('Docker'), 54);
        assert.equal(byName.get('AWS'), 45);
        assert.equal(byName.get('Node.js'), 60);
        assert.equal(byName.get('Kotlin'), 50);
        assert.equal(byName.get('GitHub'), 78);
        assert.equal(byName.get('T-SQL'), 64);
      }
    });

    it('devuelve errores claros cuando la entrada está vacía o sin tecnologías válidas', () => {
      const empty = parseProfileMarkdown('   ');
      assert.equal(empty.ok, false);

      const noSkills = parseProfileMarkdown('# DevGrid Profile\nuser: octocat\nsubtitle: Dev');
      assert.equal(noSkills.ok, false);
    });

    it('resuelve alias del catálogo (k8s, psql, t-sql, nextjs) y genera fallback determinista para desconocidas', () => {
      const k8s = resolveSkillItem({ name: 'k8s', level: 65 });
      assert.equal(k8s.id, 'kubernetes');
      assert.equal(k8s.name, 'Kubernetes');
      assert.ok(k8s.iconUrl.includes('kubernetes/kubernetes-original.svg'));

      const tsql = resolveSkillItem({ name: 'T-SQL', level: 55 });
      assert.equal(tsql.id, 'sql-server');
      assert.equal(tsql.name, 'SQL Server');

      const next = resolveSkillItem({ name: 'Next.js', level: 70 });
      assert.equal(next.invertOnDark, true);

      const unknownA = resolveSkillItem({ name: 'ZigLang', level: 30 });
      const unknownB = resolveSkillItem({ name: 'ZigLang', level: 80 });
      assert.equal(unknownA.color, unknownB.color, 'El color hash debe ser determinista');
      assert.ok(unknownA.iconUrl.startsWith('data:image/svg+xml;utf8,'));
    });
  });

  describe('Estadísticas, rachas y regularidad de GitHub (github/stats)', () => {
    it('parseLocalDate y formatDateISO preservan la fecha exacta sin desfase UTC', () => {
      const dates = ['2026-01-01', '2026-06-15', '2026-12-31'];
      for (const iso of dates) {
        assert.equal(formatDateISO(parseLocalDate(iso)), iso);
      }
    });

    it('resolveRegularityGrade asigna los grados D, C, B, A y S en sus fronteras exactas', () => {
      assert.equal(resolveRegularityGrade(0).grade, 'D');
      assert.equal(resolveRegularityGrade(29).grade, 'D');
      assert.equal(resolveRegularityGrade(30).grade, 'C');
      assert.equal(resolveRegularityGrade(49).grade, 'C');
      assert.equal(resolveRegularityGrade(50).grade, 'B');
      assert.equal(resolveRegularityGrade(69).grade, 'B');
      assert.equal(resolveRegularityGrade(70).grade, 'A');
      assert.equal(resolveRegularityGrade(84).grade, 'A');
      assert.equal(resolveRegularityGrade(85).grade, 'S');
      assert.equal(resolveRegularityGrade(100).grade, 'S');
    });

    it('calculateStreaks aplica regla de gracia cuando hoy aún tiene 0 pero ayer hubo actividad', () => {
      const today = parseLocalDate('2026-05-10');
      const days: ContributionDay[] = [
        { date: '2026-05-01', count: 3, level: 2 },
        { date: '2026-05-02', count: 1, level: 1 },
        { date: '2026-05-03', count: 4, level: 3 },
        { date: '2026-05-04', count: 2, level: 2 },
        { date: '2026-05-05', count: 0, level: 0 },
        { date: '2026-05-08', count: 5, level: 3 },
        { date: '2026-05-09', count: 2, level: 2 }, // ayer activo
        { date: '2026-05-10', count: 0, level: 0 }, // hoy aún sin push
      ];

      const streaks = calculateStreaks(days, { year: 'last', source: 'primary', today });
      assert.equal(streaks.maxStreak, 4);
      assert.equal(streaks.currentStreak, 2);
      assert.equal(streaks.showCurrentStreak, true);

      // En un año pasado cerrado (ej. 2024), no se muestra racha actual
      const closedStreaks = calculateStreaks(days, { year: '2024', source: 'primary', today });
      assert.equal(closedStreaks.showCurrentStreak, false);
      assert.equal(closedStreaks.currentStreak, 0);
    });

    it('calculateRegularityScore ignora días futuros, acota fallback a 90 días y premia actividad constante', () => {
      const today = parseLocalDate('2026-04-10');
      const activeWindow: ContributionDay[] = [];
      for (let i = 0; i < 120; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() - 100 + i); // incluye 19 días futuros (> today)
        activeWindow.push({
          date: formatDateISO(d),
          count: d <= today ? 4 : 0,
          level: d <= today ? 3 : 0,
        });
      }

      const streaks = calculateStreaks(activeWindow, { year: '2026', source: 'primary', today });
      const regPrimary = calculateRegularityScore(activeWindow, streaks, {
        year: '2026',
        source: 'primary',
        today,
      });
      assert.equal(regPrimary.totalElapsedDays, 101, 'Debe excluir los días futuros');
      assert.equal(regPrimary.grade, 'S');
      assert.equal(regPrimary.score, 100);

      const regFallback = calculateRegularityScore(activeWindow, streaks, {
        year: 'last',
        source: 'fallback',
        today,
      });
      assert.equal(regFallback.totalElapsedDays, 90, 'Fallback debe evaluar solo ventana de 90 días');
      assert.equal(regFallback.isFallbackWindow, true);
    });

    it('computeGitHubStats calcula día pico, distribución Lun-Dom y porcentaje de fin de semana', () => {
      const days: ContributionDay[] = [
        { date: '2026-05-04', count: 6, level: 3 }, // Lunes
        { date: '2026-05-09', count: 4, level: 2 }, // Sábado
        { date: '2026-05-10', count: 10, level: 4 }, // Domingo (pico)
      ];

      const busiest = findBusiestDay(days);
      assert.deepEqual(busiest, { date: '2026-05-10', count: 10 });

      const { weekdays, weekendSharePct } = calculateWeekdayTotals(days);
      assert.equal(weekdays.length, 7);
      assert.equal(weekdays[0].name, 'Lunes');
      assert.equal(weekdays[6].name, 'Domingo');
      assert.equal(weekdays[6].share, 1);
      assert.equal(weekendSharePct, 70); // (4 + 10) / 20 = 70%

      const full = computeGitHubStats(days, 20, {
        year: 'last',
        source: 'primary',
        today: parseLocalDate('2026-05-10'),
      });
      assert.equal(full.total, 20);
      assert.ok(Math.abs(full.avgPerActiveDay - 20 / 3) < 0.001);
    });
  });

  describe('Cliente API de GitHub, caché TTL y fallback (github/api)', () => {
    it('build365DaysArray construye 365 días ordenados y asigna niveles proporcionales 0..4', () => {
      const todayIso = formatDateISO(new Date());
      const arr = build365DaysArray({ [todayIso]: 12 });
      assert.equal(arr.length, 365);
      assert.equal(arr[364].date, todayIso);
      assert.equal(arr[364].count, 12);
      assert.equal(arr[364].level, 4);
      assert.equal(arr[0].level, 0);
    });

    it('fetchAnnualContributions utiliza caché de 15 min y forceRefresh fuerza recarga de red', async () => {
      const env = installDomEnv();
      const prevFetch = globalThis.fetch;
      let calls = 0;

      try {
        globalThis.fetch = (async () => {
          calls++;
          return new Response(
            JSON.stringify({
              contributions: [{ date: '2026-05-01', count: calls * 5, level: 2 }],
              total: { '2026': calls * 5 },
            }),
            { status: 200 }
          );
        }) as typeof fetch;

        const first = await fetchAnnualContributions('CacheTestUser', '2026');
        const second = await fetchAnnualContributions('CacheTestUser', '2026');
        assert.equal(calls, 1, 'Segunda lectura debe servirse desde caché');
        assert.equal(first.total, 5);
        assert.equal(second.total, 5);

        const forced = await fetchAnnualContributions('CacheTestUser', '2026', {
          forceRefresh: true,
        });
        assert.equal(calls, 2);
        assert.equal(forced.total, 10);
      } finally {
        globalThis.fetch = prevFetch;
        env.cleanup();
      }
    });

    it('fetchPublicEventsFallback pondera PushEvent por número de commits y propaga 404 como GitHubApiError', async () => {
      const env = installDomEnv();
      const prevFetch = globalThis.fetch;
      const todayIso = formatDateISO(new Date());

      try {
        globalThis.fetch = (async (input: string | URL | Request) => {
          const url = String(input);
          if (url.includes('missing-user-404')) {
            return new Response('Not Found', { status: 404 });
          }
          if (url.endsWith('&page=1')) {
            return new Response(
              JSON.stringify([
                {
                  type: 'PushEvent',
                  created_at: `${todayIso}T10:00:00Z`,
                  payload: { commits: [{}, {}, {}] },
                },
                {
                  type: 'IssuesEvent',
                  created_at: `${todayIso}T12:00:00Z`,
                },
              ]),
              { status: 200 }
            );
          }
          return new Response(JSON.stringify([]), { status: 200 });
        }) as typeof fetch;

        const res = await fetchPublicEventsFallback('EventsUser');
        assert.equal(res.total, 4);

        await assert.rejects(
          () => fetchPublicEventsFallback('missing-user-404', { forceRefresh: true }),
          (err: unknown) => err instanceof GitHubApiError && err.status === 404
        );
      } finally {
        globalThis.fetch = prevFetch;
        env.cleanup();
      }
    });

    it('fetchUserProfile devuelve el perfil limpio o null si la API responde error', async () => {
      const env = installDomEnv();
      const prevFetch = globalThis.fetch;
      try {
        globalThis.fetch = (async (input: string | URL | Request) => {
          if (String(input).includes('nobody')) return new Response('', { status: 404 });
          return new Response(
            JSON.stringify({
              login: 'DixonGuerrero',
              name: 'Dixon Guerrero',
              avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
              public_repos: 18,
              created_at: '2022-03-10T00:00:00Z',
              extra_ignored: 'secret',
            }),
            { status: 200 }
          );
        }) as typeof fetch;

        const profile = await fetchUserProfile('DixonGuerrero');
        assert.deepEqual(profile, {
          login: 'DixonGuerrero',
          name: 'Dixon Guerrero',
          avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
          public_repos: 18,
          created_at: '2022-03-10T00:00:00Z',
        });

        assert.equal(await fetchUserProfile('nobody'), null);
      } finally {
        globalThis.fetch = prevFetch;
        env.cleanup();
      }
    });
  });

  describe('Componentes UI: ScrollReveal, Stack, Calendario por teclado, Fallback y Modal', () => {
    it('createScrollReveal ejecuta el callback exactamente una sola vez por elemento', () => {
      const env = installDomEnv();
      try {
        const reveal = createScrollReveal({ immediate: true });
        const el = env.document.createElement('div');
        let fired = 0;

        reveal.observe(el as unknown as HTMLElement, () => {
          fired++;
        });
        reveal.observe(el as unknown as HTMLElement, () => {
          fired++;
        });

        assert.equal(fired, 1);
        assert.equal(el.classList.contains('is-revealed'), true);
      } finally {
        env.cleanup();
      }
    });

    it('mountStackSection ordena tecnologías de mayor a menor nivel y activa monograma fallback ante error de imagen', () => {
      const env = installDomEnv({ reducedMotion: true });
      try {
        const container = env.document.createElement('section');
        const config = resolveProfileToSkillsConfig({
          user: 'DixonGuerrero',
          subtitle: 'Backend Dev',
          skills: [
            { name: 'Python', level: 30 },
            { name: 'Rust', level: 85 },
            { name: 'Go', level: 60 },
          ],
        });

        mountStackSection(
          container as unknown as HTMLElement,
          createScrollReveal({ immediate: true }),
          config
        );

        const titles = container.querySelectorAll('.tech-title').map((n) => n.textContent);
        assert.deepEqual(titles, ['Rust', 'Go', 'Python']);

        const rustImg = container.querySelector('img.logo[data-fallback]');
        assert.ok(rustImg);
        assert.equal(rustImg.classList.contains('logo-invert-dark'), true);
        rustImg.dispatchEvent(new FakeEvent('error', { bubbles: false }));
        assert.ok(rustImg.src.startsWith('data:image/svg+xml;utf8,'));
        assert.equal(rustImg.classList.contains('logo-invert-dark'), false);
      } finally {
        env.cleanup();
      }
    });

    it('calendario soporta alineación semanal, roving tabindex, navegación por teclado y tooltips en español', () => {
      const env = installDomEnv();
      try {
        assert.equal(formatShortDate('2026-01-05'), 'Ene 5');

        const dom: CalendarDom = {
          monthsRow: env.document.createElement('div') as unknown as HTMLElement,
          contributionsGrid: env.document.createElement('div') as unknown as HTMLElement,
          graphScrollWrapper: env.document.createElement('div') as unknown as HTMLElement,
          totalContributionsText: env.document.createElement('em') as unknown as HTMLElement,
          tooltip: env.document.createElement('div') as unknown as HTMLElement,
          tooltipText: env.document.createElement('span') as unknown as HTMLElement,
          tooltipArrow: env.document.createElement('div') as unknown as HTMLElement,
        };

        initCalendarEvents(dom);

        // 2026-05-06 es Miércoles (getDay() = 3 -> 3 celdas vacías de padding)
        const sampleDays: ContributionDay[] = Array.from({ length: 10 }, (_, i) => ({
          date: `2026-05-${String(6 + i).padStart(2, '0')}`,
          count: i,
          level: Math.min(4, i),
        }));

        renderCalendar(dom, { source: 'primary', year: '2026' }, sampleDays, 45);

        const grid = dom.contributionsGrid as unknown as ReturnType<typeof env.document.createElement>;
        const emptyCells = grid.querySelectorAll('.is-empty');
        const validCells = grid.querySelectorAll('.contrib-cell[data-date]');

        assert.equal(emptyCells.length, 3);
        assert.equal(validCells.length, 10);
        assert.equal(
          validCells.filter((c) => c.getAttribute('tabindex') === '0').length,
          1,
          'Exactamente una celda debe tener tabindex="0" (roving tabindex)'
        );
        assert.equal(validCells[9].getAttribute('tabindex'), '0');
        assert.equal(
          validCells[1].getAttribute('aria-label'),
          '1 contribución el 7 de mayo de 2026'
        );

        // Tecla Home -> mueve foco y tabindex=0 a la primera celda válida y muestra tooltip
        validCells[9].dispatchEvent(new FakeEvent('keydown', { key: 'Home' }));
        assert.equal(validCells[0].getAttribute('tabindex'), '0');
        assert.equal(validCells[9].getAttribute('tabindex'), '-1');
        assert.equal(
          (dom.tooltipText as unknown as { textContent: string }).textContent,
          'Sin contribuciones el 6 de mayo de 2026'
        );

        // ArrowRight (+7 días) -> salta de 2026-05-06 a 2026-05-13 (índice válido 7)
        validCells[0].dispatchEvent(new FakeEvent('keydown', { key: 'ArrowRight' }));
        assert.equal(validCells[7].getAttribute('tabindex'), '0');

        // ArrowDown (+1 día) -> 2026-05-14 (índice válido 8)
        validCells[7].dispatchEvent(new FakeEvent('keydown', { key: 'ArrowDown' }));
        assert.equal(validCells[8].getAttribute('tabindex'), '0');

        // Escape -> oculta tooltip
        validCells[8].dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
        assert.equal((dom.tooltip as unknown as { hidden: boolean }).hidden, true);

        // Calendario vacío renderiza 365 días en 0
        renderEmptyCalendar(dom, { source: 'fallback', year: 'last' });
        assert.equal(grid.querySelectorAll('.contrib-cell[data-date]').length, 365);
      } finally {
        env.cleanup();
      }
    });

    it('initGitHubSection activa fallback automático de 90 días cuando falla el proxy primario', async () => {
      const env = installDomEnv({ reducedMotion: true });
      const prevFetch = globalThis.fetch;
      const todayIso = formatDateISO(new Date());

      try {
        const tooltip = env.document.createElement('div');
        tooltip.id = 'floatingTooltip';
        const tooltipText = env.document.createElement('span');
        tooltipText.id = 'tooltipText';
        tooltip.appendChild(tooltipText);
        env.document.body.appendChild(tooltip);

        globalThis.fetch = (async (input: string | URL | Request) => {
          const url = String(input);
          if (url.includes('jogruber.de')) {
            return new Response('Bad Gateway', { status: 502 });
          }
          if (url.includes('/events/public')) {
            return new Response(
              JSON.stringify([
                {
                  type: 'PushEvent',
                  created_at: `${todayIso}T09:00:00Z`,
                  payload: { commits: [{}, {}] },
                },
              ]),
              { status: 200 }
            );
          }
          return new Response(
            JSON.stringify({
              login: 'fallback-dev',
              name: 'Fallback Dev',
              avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4',
              public_repos: 9,
              created_at: '2021-01-01T00:00:00Z',
            }),
            { status: 200 }
          );
        }) as typeof fetch;

        const section = env.document.createElement('section');
        env.document.body.appendChild(section);

        const controller = initGitHubSection(section as unknown as HTMLElement, {
          initialUser: 'fallback-dev',
          initialYear: 'last',
          isEmbed: false,
          sectionParam: null,
          getThemeName: () => 'dark',
          onSyncUrl: () => {},
          showToast: () => {},
          reveal: createScrollReveal({ immediate: true }),
        });

        await new Promise((r) => setTimeout(r, 25));

        const state = controller.getState();
        assert.equal(state.source, 'fallback');
        assert.ok(state.total >= 2);
        assert.equal(section.querySelector('#dataSourceBadge')?.textContent, 'API Pública (90d)');
        assert.equal(section.querySelector('#statusBanner')?.classList.contains('is-hidden'), false);
      } finally {
        globalThis.fetch = prevFetch;
        env.cleanup();
      }
    });

    it('initProfileModal previsualiza Markdown en vivo, aplica el perfil y permite restaurar la demo', () => {
      const env = installDomEnv();
      try {
        const dialog = env.document.createElement('dialog');
        env.document.body.appendChild(dialog);

        let appliedUser = '';
        let resetCalled = false;

        const modal = initProfileModal({
          dialog: dialog as unknown as HTMLDialogElement,
          getCurrentProfile: () => ({
            user: 'DixonGuerrero',
            subtitle: 'Demo',
            skills: [{ name: 'Java', level: 50 }],
          }),
          getProfileSource: () => 'default',
          hasSavedLocalProfile: () => true,
          getThemeName: () => 'dark',
          onApplyProfile: (p) => {
            appliedUser = p.user;
          },
          onResetToDemo: () => {
            resetCalled = true;
          },
          showToast: () => {},
        });

        modal.open();
        assert.equal(dialog.open, true);

        const textarea = dialog.querySelector('#pmTextarea');
        const applyBtn = dialog.querySelector('#pmApplyBtn');
        const resetBtn = dialog.querySelector('#pmResetBtn');
        assert.ok(textarea && applyBtn && resetBtn);
        assert.equal(applyBtn.disabled, true, 'En modo demo inicial el botón guardar empieza deshabilitado');

        textarea.value = '# DevGrid Profile\nuser: nuevo-dev\nsubtitle: Fullstack\n## Stack\n- TypeScript: 80\n- React: 75';
        textarea.dispatchEvent(new FakeEvent('input'));

        assert.equal(applyBtn.disabled, false);
        assert.ok(dialog.querySelector('#pmPreview')?.classList.contains('is-valid'));

        applyBtn.click();
        assert.equal(appliedUser, 'nuevo-dev');
        assert.equal(dialog.open, false);

        modal.open();
        resetBtn.click();
        assert.equal(resetCalled, true);
      } finally {
        env.cleanup();
      }
    });
  });
});
