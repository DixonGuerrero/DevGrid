import {
  REGULARITY_GRID_ROWS,
  REGULARITY_SLANT_SPAN,
  WEEKDAY_GRID_COLS,
  WEEKDAY_GRID_ROWS,
  WEEKDAY_SLANT_SPAN,
  animateNumber,
  escapeHtml,
  renderRampGrid,
} from '../shared/blockGrid';
import type { RevealController } from '../shared/reveal';
import {
  GitHubApiError,
  buildInitialsAvatarDataUri,
  fetchAnnualContributions,
  fetchPublicEventsFallback,
  fetchUserProfile,
} from './api';
import {
  formatShortDate,
  hideTooltip,
  initCalendarEvents,
  renderCalendar,
  renderCalendarSkeleton,
  renderEmptyCalendar,
  type CalendarDom,
} from './calendar';
import { REGULARITY_TIERS, computeGitHubStats } from './stats';
import type { GitHubState, GitHubStats } from './types';

const GITHUB_LAUNCH_YEAR = 2008;

export interface GitHubSectionOptions {
  initialUser: string;
  initialYear: string;
  isEmbed: boolean;
  sectionParam: string | null;
  getThemeName: () => 'light' | 'dark';
  getShareParam?: () => string | null;
  onSyncUrl: (patch: { user: string; year: string }) => void;
  showToast: (msg: string) => void;
  reveal: RevealController;
}

export interface GitHubSectionController {
  setUser: (username: string) => void;
  getState: () => GitHubState;
}

function buildSectionMarkup(username: string): string {
  const safeUser = escapeHtml(username);
  const profileUrl = `https://github.com/${encodeURIComponent(username)}`;

  const tiersMarkup = REGULARITY_TIERS.map(
    (t) => `<span class="tier-item" data-grade="${t.grade}">${t.grade} &middot; ${escapeHtml(t.label)}</span>`
  ).join('');

  return `
    <header class="gh-head" data-reveal>
      <div class="gh-title-group">
        <h2>Actividad <span class="gh-accent">GitHub.</span></h2>
        <div class="gh-profile-inline">
          <a id="profileLinkAvatar" href="${profileUrl}" target="_blank" rel="noopener noreferrer" class="gh-avatar-link">
            <img id="userAvatar" src="https://github.com/${encodeURIComponent(username)}.png" alt="Avatar de GitHub" class="gh-avatar" width="28" height="28" />
          </a>
          <a id="profileLinkName" href="${profileUrl}" target="_blank" rel="noopener noreferrer" class="gh-profile-name">
            <span id="displayName">${safeUser}</span>
          </a>
          <span id="userHandleSub" class="gh-profile-sub">@${safeUser}</span>
          <span id="dataSourceBadge" class="gh-source-badge">Historial anual</span>
        </div>
      </div>

      <div class="gh-controls">
        <form id="userForm" class="gh-search-form" data-hide-in-embed>
          <span class="gh-at-prefix">@</span>
          <input
            id="usernameInput"
            type="text"
            value="${safeUser}"
            placeholder="usuario..."
            aria-label="Usuario de GitHub"
            class="gh-search-input"
          />
          <button type="submit" title="Consultar usuario" aria-label="Consultar usuario" class="gh-search-submit">
            <svg class="ui-icon-sm" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z"/>
            </svg>
          </button>
        </form>

        <div class="gh-select-wrapper">
          <select id="yearSelect" aria-label="Seleccionar período" class="gh-year-select">
            <option value="last" selected>Último año</option>
          </select>
          <svg class="gh-select-chevron" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6"/>
          </svg>
        </div>

        <button id="refreshBtn" type="button" title="Recargar datos" aria-label="Recargar datos" class="ui-btn ui-icon-btn" data-hide-in-embed>
          <svg id="refreshIcon" class="ui-icon-sm" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
          </svg>
        </button>

        <button id="copyEmbedBtn" type="button" title="Copiar código HTML para embeber" aria-label="Copiar código HTML para embeber" class="ui-btn ui-pill-btn" data-hide-in-embed>
          <svg class="ui-icon-sm" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/>
          </svg>
          <span class="ui-btn-label">Embed</span>
        </button>
      </div>
    </header>

    <div id="statusBanner" class="gh-banner is-hidden" role="status" aria-live="polite">
      <span id="statusBannerText"></span>
      <button id="closeBannerBtn" type="button" class="gh-banner-close" aria-label="Cerrar aviso">&times;</button>
    </div>

    <div id="ghRegularityBlock" class="overall gh-regularity" data-reveal aria-label="Calificación por regularidad de contribuciones">
      <div class="overall-head">
        <div>
          <span class="overall-eyebrow">Regularidad de contribuciones</span>
          <strong id="ghRegularityLabel" class="overall-tier">Calculando…</strong>
        </div>
        <span id="ghRegularityScore" class="overall-score gh-score">--%</span>
      </div>

      <div
        id="ghRegularityProgress"
        class="spectrum-scroll"
        role="progressbar"
        aria-label="Regularidad de contribuciones"
        aria-valuenow="0"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div id="ghRegularityGrid" class="spectrum-grid gh-grid" style="--grid-rows:${REGULARITY_GRID_ROWS};--ramp-color:var(--gh-bar)" aria-hidden="true">
          ${renderRampGrid({ pct: 0, rows: REGULARITY_GRID_ROWS, slantSpan: REGULARITY_SLANT_SPAN, baseDelayMs: 40 })}
        </div>
      </div>

      <div id="ghRegularityTiers" class="tiers tiers-5" aria-hidden="true">
        ${tiersMarkup}
      </div>
      <p id="ghRegularityNote" class="gh-reg-note is-hidden"></p>
    </div>

    <div id="ghKpis" class="kpis" data-reveal aria-label="Estadísticas de GitHub">
      <div class="kpi"><span>Contribuciones</span><b id="kpiTotal">—</b><small id="kpiTotalSub">cargando...</small></div>
      <div class="kpi"><span>Días activos</span><b id="kpiActiveDays">—</b><small id="kpiActiveDaysSub">&nbsp;</small></div>
      <div class="kpi"><span>Semanas activas</span><b id="kpiActiveWeeks">—</b><small id="kpiActiveWeeksSub">&nbsp;</small></div>
      <div class="kpi"><span>Racha actual</span><b id="kpiCurrentStreak">—</b><small id="kpiCurrentStreakSub">&nbsp;</small></div>
      <div class="kpi"><span>Racha máxima</span><b id="kpiMaxStreak">—</b><small id="kpiMaxStreakSub">&nbsp;</small></div>
      <div class="kpi"><span>Día pico</span><b id="kpiBusiest">—</b><small id="kpiBusiestSub">&nbsp;</small></div>
    </div>

    <div class="gh-calendar-sec" data-reveal>
      <div class="sec-head">
        <span>Actividad diaria</span>
        <em id="totalContributionsText">Consultando actividad de ${safeUser}...</em>
      </div>

      <div id="graphScrollWrapper" class="dg-scroll-wrapper custom-scrollbar">
        <div class="dg-graph-inner">
          <div class="dg-months-container">
            <div id="monthsRow" class="dg-months-row"></div>
          </div>

          <div class="dg-grid-row">
            <div class="dg-weekdays" aria-hidden="true">
              <span class="dg-weekday-hidden">Dom</span>
              <span>Lun</span>
              <span class="dg-weekday-hidden">Mar</span>
              <span>Mié</span>
              <span class="dg-weekday-hidden">Jue</span>
              <span>Vie</span>
              <span class="dg-weekday-hidden">Sáb</span>
            </div>

            <div id="contributionsGrid" class="contrib-grid" role="grid" aria-label="Calendario de contribuciones de GitHub"></div>
          </div>
        </div>
      </div>

      <div class="gh-legend-row">
        <span id="ghCalendarHint" class="gh-legend-hint">Usa las flechas del teclado o pasa el cursor sobre cada día</span>
        <div class="dg-legend">
          <span class="dg-legend-label">Menos</span>
          <span class="dg-legend-swatch level-0" title="0 contribuciones"></span>
          <span class="dg-legend-swatch level-1" title="Actividad baja"></span>
          <span class="dg-legend-swatch level-2" title="Actividad media"></span>
          <span class="dg-legend-swatch level-3" title="Actividad alta"></span>
          <span class="dg-legend-swatch level-4" title="Actividad muy alta"></span>
          <span class="dg-legend-label">Más</span>
        </div>
      </div>
    </div>

    <div id="ghWeekdaysBlock" class="sec gh-weekdays-sec" data-reveal>
      <h3 class="sec-head">
        <span>Día de la semana</span>
        <em id="ghWeekendShare">—</em>
      </h3>
      <div id="ghWeekdaysRows" class="rows weekday-rows"></div>
    </div>
  `;
}

export function initGitHubSection(
  container: HTMLElement,
  options: GitHubSectionOptions
): GitHubSectionController {
  const state: GitHubState = {
    username: options.initialUser,
    year: options.initialYear,
    source: 'primary',
    contributions: [],
    total: 0,
  };

  container.innerHTML = buildSectionMarkup(state.username);

  const $ = <T extends HTMLElement>(id: string): T =>
    container.querySelector(`#${id}`) as T;

  const userForm = $<HTMLFormElement>('userForm');
  const usernameInput = $<HTMLInputElement>('usernameInput');
  const yearSelect = $<HTMLSelectElement>('yearSelect');
  const refreshBtn = $<HTMLButtonElement>('refreshBtn');
  const refreshIcon = $<HTMLElement>('refreshIcon');
  const copyEmbedBtn = $<HTMLButtonElement>('copyEmbedBtn');
  const userAvatar = $<HTMLImageElement>('userAvatar');
  const displayName = $<HTMLElement>('displayName');
  const userHandleSub = $<HTMLElement>('userHandleSub');
  const profileLinkAvatar = $<HTMLAnchorElement>('profileLinkAvatar');
  const profileLinkName = $<HTMLAnchorElement>('profileLinkName');
  const dataSourceBadge = $<HTMLElement>('dataSourceBadge');
  const statusBanner = $<HTMLElement>('statusBanner');
  const statusBannerText = $<HTMLElement>('statusBannerText');
  const closeBannerBtn = $<HTMLButtonElement>('closeBannerBtn');

  const regularityBlock = $<HTMLElement>('ghRegularityBlock');
  const regularityLabel = $<HTMLElement>('ghRegularityLabel');
  const regularityScore = $<HTMLElement>('ghRegularityScore');
  const regularityProgress = $<HTMLElement>('ghRegularityProgress');
  const regularityGrid = $<HTMLElement>('ghRegularityGrid');
  const regularityTiers = $<HTMLElement>('ghRegularityTiers');
  const regularityNote = $<HTMLElement>('ghRegularityNote');

  const kpiTotal = $<HTMLElement>('kpiTotal');
  const kpiTotalSub = $<HTMLElement>('kpiTotalSub');
  const kpiActiveDays = $<HTMLElement>('kpiActiveDays');
  const kpiActiveDaysSub = $<HTMLElement>('kpiActiveDaysSub');
  const kpiActiveWeeks = $<HTMLElement>('kpiActiveWeeks');
  const kpiActiveWeeksSub = $<HTMLElement>('kpiActiveWeeksSub');
  const kpiCurrentStreak = $<HTMLElement>('kpiCurrentStreak');
  const kpiCurrentStreakSub = $<HTMLElement>('kpiCurrentStreakSub');
  const kpiMaxStreak = $<HTMLElement>('kpiMaxStreak');
  const kpiMaxStreakSub = $<HTMLElement>('kpiMaxStreakSub');
  const kpiBusiest = $<HTMLElement>('kpiBusiest');
  const kpiBusiestSub = $<HTMLElement>('kpiBusiestSub');

  const weekdaysBlock = $<HTMLElement>('ghWeekdaysBlock');
  const weekendShareEl = $<HTMLElement>('ghWeekendShare');
  const weekdaysRows = $<HTMLElement>('ghWeekdaysRows');

  const calendarDom: CalendarDom = {
    monthsRow: $<HTMLElement>('monthsRow'),
    contributionsGrid: $<HTMLElement>('contributionsGrid'),
    graphScrollWrapper: $<HTMLElement>('graphScrollWrapper'),
    totalContributionsText: $<HTMLElement>('totalContributionsText'),
    tooltip: document.getElementById('floatingTooltip') as HTMLElement,
    tooltipText: document.getElementById('tooltipText') as HTMLElement,
    tooltipArrow: document.getElementById('tooltipArrow'),
  };

  let activeAbortController: AbortController | null = null;
  let pendingScoreToAnimate: number | null = null;
  let scoreAnimatedForReveal = false;

  // Registrar los bloques reveal (el de regularidad dispara el contador al mostrarse)
  container.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
    if (el === regularityBlock) {
      options.reveal.observe(el, () => {
        if (pendingScoreToAnimate !== null && !scoreAnimatedForReveal) {
          scoreAnimatedForReveal = true;
          animateNumber(regularityScore, pendingScoreToAnimate, '%', 780);
        }
      });
    } else {
      options.reveal.observe(el);
    }
  });

  function populateYearSelect(createdAtIso?: string): void {
    const currentYear = new Date().getFullYear();
    let startYear = currentYear - 4;

    if (createdAtIso) {
      const parsedYear = new Date(createdAtIso).getFullYear();
      if (!Number.isNaN(parsedYear)) {
        startYear = Math.min(currentYear, Math.max(GITHUB_LAUNCH_YEAR, parsedYear));
      }
    }

    const fragment = document.createDocumentFragment();
    const lastOption = document.createElement('option');
    lastOption.value = 'last';
    lastOption.textContent = 'Último año';
    fragment.appendChild(lastOption);

    for (let y = currentYear; y >= startYear; y--) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      fragment.appendChild(opt);
    }

    const selectedYearNum = Number(state.year);
    const hasSelected =
      state.year === 'last' ||
      (!Number.isNaN(selectedYearNum) && selectedYearNum <= currentYear && selectedYearNum >= startYear);

    if (
      !hasSelected &&
      !createdAtIso &&
      !Number.isNaN(selectedYearNum) &&
      selectedYearNum >= GITHUB_LAUNCH_YEAR &&
      selectedYearNum <= currentYear
    ) {
      const extraOpt = document.createElement('option');
      extraOpt.value = String(selectedYearNum);
      extraOpt.textContent = String(selectedYearNum);
      fragment.appendChild(extraOpt);
    }

    yearSelect.innerHTML = '';
    yearSelect.appendChild(fragment);

    if (
      hasSelected ||
      (!createdAtIso &&
        !Number.isNaN(selectedYearNum) &&
        selectedYearNum >= GITHUB_LAUNCH_YEAR &&
        selectedYearNum <= currentYear)
    ) {
      yearSelect.value = state.year;
    } else {
      state.year = 'last';
      yearSelect.value = 'last';
      options.onSyncUrl({ user: state.username, year: state.year });
    }
  }

  function updateProfileHeaderBasic(username: string): void {
    const url = `https://github.com/${encodeURIComponent(username)}`;
    profileLinkAvatar.href = url;
    profileLinkName.href = url;
    displayName.textContent = username;
    userHandleSub.textContent = `@${username}`;
    userAvatar.src = `https://github.com/${encodeURIComponent(username)}.png`;
  }

  function updateSourceBadge(isAnnual: boolean): void {
    if (isAnnual) {
      dataSourceBadge.textContent = 'Historial anual';
      dataSourceBadge.classList.remove('is-fallback');
    } else {
      dataSourceBadge.textContent = 'API Pública (90d)';
      dataSourceBadge.classList.add('is-fallback');
    }
  }

  function showBanner(message: string, type: 'info' | 'error' = 'info'): void {
    statusBannerText.textContent = message;
    statusBanner.classList.remove('is-hidden', 'is-error');
    if (type === 'error') {
      statusBanner.classList.add('is-error');
    }
  }

  function renderStats(stats: GitHubStats): void {
    const { regularity, streaks, busiestDay, weekdays, weekendSharePct } = stats;

    // 1. Barra de Regularidad (7x52 verde GitHub inclinada)
    regularityLabel.textContent = `${regularity.grade} · ${regularity.label}`;
    regularityProgress.setAttribute(
      'aria-label',
      `Regularidad: ${regularity.grade} ${regularity.label} (${regularity.score}%)`
    );
    regularityProgress.setAttribute('aria-valuenow', String(regularity.score));

    regularityGrid.innerHTML = renderRampGrid({
      pct: regularity.score,
      rows: REGULARITY_GRID_ROWS,
      slantSpan: REGULARITY_SLANT_SPAN,
      baseDelayMs: 60,
    });

    regularityTiers.querySelectorAll<HTMLElement>('.tier-item').forEach((item) => {
      item.classList.toggle('is-active', item.dataset.grade === regularity.grade);
    });

    if (regularity.isFallbackWindow) {
      regularityNote.textContent = 'Calculado sobre la ventana reciente de 90 días (API pública de eventos).';
      regularityNote.classList.remove('is-hidden');
    } else {
      regularityNote.classList.add('is-hidden');
    }

    pendingScoreToAnimate = regularity.score;
    if (regularityBlock.classList.contains('is-revealed')) {
      scoreAnimatedForReveal = true;
      animateNumber(regularityScore, regularity.score, '%', 780);
    } else {
      regularityScore.textContent = `${regularity.score}%`;
    }

    // 2. KPIs (3x2 estilo yearin.ai)
    kpiTotal.textContent = stats.total.toLocaleString('es-ES');
    kpiTotalSub.textContent =
      regularity.activeDays > 0
        ? `${stats.avgPerActiveDay.toFixed(1)} por día activo`
        : 'sin actividad registrada';

    kpiActiveDays.textContent = String(regularity.activeDays);
    kpiActiveDaysSub.textContent = `de ${regularity.totalElapsedDays} días (${regularity.activeDaysPct}%)`;

    kpiActiveWeeks.textContent = `${regularity.activeWeeks}/${regularity.totalWeeks}`;
    kpiActiveWeeksSub.textContent = `${regularity.weeklyConsistencyPct}% de consistencia`;

    if (streaks.showCurrentStreak) {
      kpiCurrentStreak.textContent = `${streaks.currentStreak}d`;
      kpiCurrentStreakSub.textContent =
        streaks.currentStreak > 0 ? 'en curso hoy' : 'sin racha activa';
    } else {
      kpiCurrentStreak.textContent = '—';
      kpiCurrentStreakSub.textContent = `período cerrado (${state.year})`;
    }

    kpiMaxStreak.textContent = `${streaks.maxStreak}d`;
    kpiMaxStreakSub.textContent =
      streaks.maxStreak === 1 ? '1 día consecutivo' : `${streaks.maxStreak} días consecutivos`;

    if (busiestDay) {
      kpiBusiest.textContent = formatShortDate(busiestDay.date);
      kpiBusiestSub.textContent = `${busiestDay.count} ${busiestDay.count === 1 ? 'contribución' : 'contribuciones'}`;
    } else {
      kpiBusiest.textContent = '—';
      kpiBusiestSub.textContent = 'sin pico registrado';
    }

    // 3. Desglose por día de la semana (Lun-Dom) con mini barras inclinadas de bloques (2x28)
    weekendShareEl.textContent = `${weekendSharePct}% en fines de semana`;
    weekdaysRows.innerHTML = weekdays
      .map((day, idx) => {
        const pct = Math.round(day.share * 100);
        const gridHtml = renderRampGrid({
          pct,
          rows: WEEKDAY_GRID_ROWS,
          cols: WEEKDAY_GRID_COLS,
          slantSpan: WEEKDAY_SLANT_SPAN,
          baseDelayMs: 40 + idx * 35,
          colStepMs: 14,
        });
        const isLead = day.share >= 0.999 && day.count > 0;
        return `
          <div class="weekday-row${isLead ? ' is-lead' : ''}">
            <span class="weekday-name">${escapeHtml(day.name)}</span>
            <div
              class="weekday-bar-wrap"
              role="progressbar"
              aria-label="${escapeHtml(day.name)}: ${day.count} contribuciones"
              aria-valuenow="${pct}"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <div
                class="spectrum-grid weekday-grid"
                style="--grid-rows:${WEEKDAY_GRID_ROWS};--ramp-color:var(--gh-bar)"
                aria-hidden="true"
              >
                ${gridHtml}
              </div>
            </div>
            <span class="v weekday-val">${day.count.toLocaleString('es-ES')}</span>
          </div>
        `;
      })
      .join('');

    // Reasegurar que si ya estaba revelado, mantenga el estado limpio
    if (weekdaysBlock.classList.contains('is-revealed')) {
      weekdaysBlock.classList.add('is-revealed');
    }
  }

  async function loadUserProfile(username: string, signal: AbortSignal, forceRefresh: boolean): Promise<void> {
    try {
      const profile = await fetchUserProfile(username, { signal, forceRefresh });
      if (!profile || signal.aborted) return;

      if (profile.avatar_url) {
        userAvatar.src = profile.avatar_url;
      }
      displayName.textContent = profile.name || profile.login || username;
      const reposInfo =
        typeof profile.public_repos === 'number' ? ` · ${profile.public_repos} repos públicos` : '';
      userHandleSub.textContent = `@${profile.login || username}${reposInfo}`;

      if (profile.created_at) {
        populateYearSelect(profile.created_at);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    }
  }

  async function loadGitHubActivity(forceRefresh = false): Promise<void> {
    if (activeAbortController) {
      activeAbortController.abort();
    }
    const controller = new AbortController();
    activeAbortController = controller;
    const reqOptions = { signal: controller.signal, forceRefresh };

    refreshIcon.classList.add('is-spinning');
    statusBanner.classList.add('is-hidden');
    renderCalendarSkeleton(calendarDom, state.username);
    updateProfileHeaderBasic(state.username);
    void loadUserProfile(state.username, controller.signal, forceRefresh);

    try {
      const { contributions, total } = await fetchAnnualContributions(
        state.username,
        state.year,
        reqOptions
      );

      if (controller.signal.aborted) return;

      state.source = 'primary';
      state.contributions = contributions;
      state.total = total;

      updateSourceBadge(true);
      renderCalendar(calendarDom, state, contributions, total);
      renderStats(computeGitHubStats(contributions, total, { year: state.year, source: 'primary' }));
    } catch (primaryError) {
      if (controller.signal.aborted || (primaryError as Error)?.name === 'AbortError') {
        return;
      }

      try {
        const { contributions, total } = await fetchPublicEventsFallback(
          state.username,
          reqOptions
        );

        if (controller.signal.aborted) return;

        state.source = 'fallback';
        state.contributions = contributions;
        state.total = total;

        updateSourceBadge(false);
        showBanner(
          'Mostrando actividad reciente desde la API oficial de eventos públicos de GitHub (últimos 90 días).',
          'info'
        );
        renderCalendar(calendarDom, state, contributions, total);
        renderStats(computeGitHubStats(contributions, total, { year: state.year, source: 'fallback' }));
      } catch (fallbackError) {
        if (controller.signal.aborted || (fallbackError as Error)?.name === 'AbortError') {
          return;
        }

        state.source = 'fallback';
        if (fallbackError instanceof GitHubApiError && fallbackError.status === 404) {
          showBanner(`No se encontró el usuario "${state.username}" en GitHub.`, 'error');
        } else {
          showBanner(
            'No se pudo conectar con la API de GitHub en este momento (límite de peticiones alcanzado).',
            'error'
          );
        }
        renderEmptyCalendar(calendarDom, state);
        renderStats(computeGitHubStats([], 0, { year: state.year, source: 'fallback' }));
      }
    } finally {
      if (activeAbortController === controller) {
        refreshIcon.classList.remove('is-spinning');
      }
    }
  }

  function copyEmbedSnippet(): void {
    const baseUrl = window.location.href.split('?')[0];
    const params = new URLSearchParams();
    params.set('user', state.username);
    if (state.year && state.year !== 'last') {
      params.set('year', state.year);
    }
    params.set('theme', options.getThemeName());

    const shareParam = options.getShareParam?.();
    if (shareParam && options.sectionParam !== 'github') {
      params.set('p', shareParam);
    }
    if (options.sectionParam) {
      params.set('section', options.sectionParam);
    } else if (!shareParam) {
      params.set('section', 'github');
    }
    params.set('embed', '1');

    const safeTitleUser = state.username.replace(/"/g, '&quot;');
    const embedCode = `<iframe src="${baseUrl}?${params.toString()}" width="100%" height="680" frameborder="0" style="border-radius: 12px; overflow: hidden;" title="Actividad y regularidad en GitHub de ${safeTitleUser}"></iframe>`;

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard
        .writeText(embedCode)
        .then(() => options.showToast(`Código embed para @${state.username} copiado`))
        .catch(() => fallbackCopy(embedCode));
      return;
    }

    fallbackCopy(embedCode);
  }

  function fallbackCopy(text: string): void {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      options.showToast(`Código embed para @${state.username} copiado`);
    } catch {
      options.showToast('No se pudo copiar automáticamente');
    } finally {
      document.body.removeChild(textarea);
    }
  }

  // Eventos de interacción
  initCalendarEvents(calendarDom);

  userAvatar.addEventListener('error', () => {
    if (userAvatar.src.startsWith('data:image/svg+xml')) return;
    userAvatar.src = buildInitialsAvatarDataUri(state.username);
  });

  userForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const nextUser = usernameInput.value.trim();
    if (nextUser) {
      state.username = nextUser;
      options.onSyncUrl({ user: state.username, year: state.year });
      void loadGitHubActivity();
    }
  });

  yearSelect.addEventListener('change', (e) => {
    state.year = (e.target as HTMLSelectElement).value;
    options.onSyncUrl({ user: state.username, year: state.year });
    void loadGitHubActivity();
  });

  refreshBtn.addEventListener('click', () => {
    void loadGitHubActivity(true);
  });

  copyEmbedBtn.addEventListener('click', copyEmbedSnippet);
  closeBannerBtn.addEventListener('click', () => statusBanner.classList.add('is-hidden'));

  calendarDom.graphScrollWrapper.addEventListener('scroll', () => hideTooltip(calendarDom), {
    passive: true,
  });

  document.addEventListener(
    'touchstart',
    (e) => {
      const target = e.target as Element | null;
      if (!target?.classList?.contains('contrib-cell')) {
        hideTooltip(calendarDom);
      }
    },
    { passive: true }
  );

  // Inicialización y carga inmediata en segundo plano
  populateYearSelect();
  void loadGitHubActivity();

  return {
    setUser(username: string) {
      const clean = username.trim();
      if (!clean || clean === state.username) return;
      state.username = clean;
      usernameInput.value = clean;
      options.onSyncUrl({ user: state.username, year: state.year });
      void loadGitHubActivity();
    },
    getState() {
      return { ...state };
    },
  };
}
