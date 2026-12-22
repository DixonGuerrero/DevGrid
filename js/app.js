/**
 * Controlador principal del widget DevGrid.
 * Gestiona estado, concurrencia (AbortController), años dinámicos,
 * sincronización con URL/tema, modo embed (?embed=1) y eventos de interfaz.
 */
(function (global) {
  const DevGrid = (global.DevGrid = global.DevGrid || {});

  const THEME_STORAGE_KEY = 'devgrid:theme';
  const GITHUB_LAUNCH_YEAR = 2008;

  const state = {
    username: 'DixonGuerrero',
    year: 'last',
    isLightMode: false,
    isEmbed: false,
    contributions: [],
    total: 0,
    source: 'primary'
  };

  let dom = {};
  let toastTimer = null;
  let activeAbortController = null;

  function cacheDom() {
    dom = {
      userForm: document.getElementById('userForm'),
      usernameInput: document.getElementById('usernameInput'),
      yearSelect: document.getElementById('yearSelect'),
      refreshBtn: document.getElementById('refreshBtn'),
      refreshIcon: document.getElementById('refreshIcon'),
      themeToggleBtn: document.getElementById('themeToggleBtn'),
      sunIcon: document.getElementById('sunIcon'),
      moonIcon: document.getElementById('moonIcon'),
      copyEmbedBtn: document.getElementById('copyEmbedBtn'),
      userAvatar: document.getElementById('userAvatar'),
      displayName: document.getElementById('displayName'),
      userHandleSub: document.getElementById('userHandleSub'),
      profileLinkAvatar: document.getElementById('profileLinkAvatar'),
      profileLinkName: document.getElementById('profileLinkName'),
      dataSourceBadge: document.getElementById('dataSourceBadge'),
      statusBanner: document.getElementById('statusBanner'),
      statusBannerText: document.getElementById('statusBannerText'),
      closeBannerBtn: document.getElementById('closeBannerBtn'),
      monthsRow: document.getElementById('monthsRow'),
      contributionsGrid: document.getElementById('contributionsGrid'),
      graphScrollWrapper: document.getElementById('graphScrollWrapper'),
      totalContributionsText: document.getElementById('totalContributionsText'),
      currentStreakBadge: document.getElementById('currentStreakBadge'),
      currentStreakValue: document.getElementById('currentStreakValue'),
      streakBadge: document.getElementById('streakBadge'),
      maxStreakValue: document.getElementById('maxStreakValue'),
      tooltip: document.getElementById('floatingTooltip'),
      tooltipText: document.getElementById('tooltipText'),
      tooltipArrow: document.getElementById('tooltipArrow'),
      toast: document.getElementById('toastNotification'),
      toastMessage: document.getElementById('toastMessage')
    };
  }

  /**
   * Lee y guarda preferencias en localStorage de forma segura (resiste iframes restringidos).
   */
  function getSavedTheme() {
    try {
      return global.localStorage.getItem(THEME_STORAGE_KEY);
    } catch (err) {
      return null;
    }
  }

  function saveTheme(themeName) {
    try {
      global.localStorage.setItem(THEME_STORAGE_KEY, themeName);
    } catch (err) {
      // Ignorar SecurityError en iframes cross-origin
    }
  }

  /**
   * Determina el tema inicial: ?theme -> localStorage -> prefers-color-scheme.
   */
  function resolveInitialTheme(urlTheme) {
    if (urlTheme === 'light') return true;
    if (urlTheme === 'dark') return false;

    const saved = getSavedTheme();
    if (saved === 'light') return true;
    if (saved === 'dark') return false;

    if (global.matchMedia && global.matchMedia('(prefers-color-scheme: light)').matches) {
      return true;
    }
    return false;
  }

  /**
   * Alterna entre modo oscuro (#0d1117) y modo claro.
   */
  function toggleTheme(forceLight, options = {}) {
    const { persist = true, syncUrl = true } = options;
    state.isLightMode = typeof forceLight === 'boolean' ? forceLight : !state.isLightMode;
    document.body.classList.toggle('theme-light', state.isLightMode);
    dom.sunIcon.classList.toggle('is-hidden', state.isLightMode);
    dom.moonIcon.classList.toggle('is-hidden', !state.isLightMode);

    if (persist) {
      saveTheme(state.isLightMode ? 'light' : 'dark');
    }
    if (syncUrl) {
      syncUrlParams();
    }
  }

  /**
   * Sincroniza ?user, ?year, ?theme (y ?embed si aplica) en la barra de direcciones.
   */
  function syncUrlParams() {
    if (!global.history || typeof global.history.replaceState !== 'function') return;

    try {
      const url = new URL(global.location.href);
      url.searchParams.set('user', state.username);

      if (state.year && state.year !== 'last') {
        url.searchParams.set('year', state.year);
      } else {
        url.searchParams.delete('year');
      }

      url.searchParams.set('theme', state.isLightMode ? 'light' : 'dark');

      if (state.isEmbed) {
        url.searchParams.set('embed', '1');
      }

      global.history.replaceState(null, '', url.toString());
    } catch (err) {
      // Ignorar si se abre vía file:// en navegadores que restrinjan replaceState
    }
  }

  /**
   * Puebla dinámicamente el selector de años desde el año actual hasta el inicio de la cuenta.
   */
  function populateYearSelect(createdAtIso) {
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

    // Si state.year vino por URL y es válido pero anterior al rango inicial por defecto, incluirlo
    const selectedYearNum = Number(state.year);
    const hasSelected =
      state.year === 'last' ||
      (!Number.isNaN(selectedYearNum) && selectedYearNum <= currentYear && selectedYearNum >= startYear);

    if (!hasSelected && !createdAtIso && !Number.isNaN(selectedYearNum) && selectedYearNum >= GITHUB_LAUNCH_YEAR && selectedYearNum <= currentYear) {
      const extraOpt = document.createElement('option');
      extraOpt.value = String(selectedYearNum);
      extraOpt.textContent = String(selectedYearNum);
      fragment.appendChild(extraOpt);
    }

    dom.yearSelect.innerHTML = '';
    dom.yearSelect.appendChild(fragment);

    if (hasSelected || (!createdAtIso && !Number.isNaN(selectedYearNum) && selectedYearNum >= GITHUB_LAUNCH_YEAR && selectedYearNum <= currentYear)) {
      dom.yearSelect.value = state.year;
    } else {
      state.year = 'last';
      dom.yearSelect.value = 'last';
      syncUrlParams();
    }
  }

  /**
   * Actualiza los enlaces y textos iniciales de la cabecera.
   */
  function updateProfileHeaderBasic(username) {
    const url = `https://github.com/${encodeURIComponent(username)}`;
    dom.profileLinkAvatar.href = url;
    dom.profileLinkName.href = url;
    dom.displayName.textContent = username;
    dom.userHandleSub.textContent = `@${username} · Actividad de código`;
    dom.userAvatar.src = `https://github.com/${encodeURIComponent(username)}.png`;
  }

  /**
   * Actualiza la insignia de origen de datos.
   */
  function updateSourceBadge(isAnnual) {
    if (isAnnual) {
      dom.dataSourceBadge.textContent = 'Historial anual';
      dom.dataSourceBadge.classList.remove('is-fallback');
    } else {
      dom.dataSourceBadge.textContent = 'API Pública (90d)';
      dom.dataSourceBadge.classList.add('is-fallback');
    }
  }

  /**
   * Muestra un aviso informativo o de error dentro del widget.
   */
  function showBanner(message, type = 'info') {
    dom.statusBannerText.textContent = message;
    dom.statusBanner.classList.remove('is-hidden', 'is-error');
    if (type === 'error') {
      dom.statusBanner.classList.add('is-error');
    }
  }

  /**
   * Muestra una notificación toast temporal.
   */
  function showToast(msg) {
    dom.toastMessage.textContent = msg;
    dom.toast.classList.remove('is-hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.add('is-hidden');
    }, 2800);
  }

  /**
   * Copia un fragmento HTML <iframe> listo para embeber con ?embed=1, usuario, año y tema.
   */
  function copyEmbedSnippet() {
    const baseUrl = global.location.href.split('?')[0];
    const params = new URLSearchParams();
    params.set('user', state.username);
    if (state.year && state.year !== 'last') {
      params.set('year', state.year);
    }
    params.set('theme', state.isLightMode ? 'light' : 'dark');
    params.set('embed', '1');

    const safeTitleUser = state.username.replace(/"/g, '&quot;');
    const embedCode = `<iframe src="${baseUrl}?${params.toString()}" width="100%" height="220" frameborder="0" style="border-radius: 12px; overflow: hidden;" title="Contribuciones de GitHub de ${safeTitleUser}"></iframe>`;

    if (navigator.clipboard && global.isSecureContext) {
      navigator.clipboard
        .writeText(embedCode)
        .then(() => showToast(`Código embed para @${state.username} copiado`))
        .catch(() => fallbackCopyText(embedCode));
      return;
    }

    fallbackCopyText(embedCode);
  }

  function fallbackCopyText(text) {
    const tempTextarea = document.createElement('textarea');
    tempTextarea.value = text;
    tempTextarea.style.position = 'fixed';
    tempTextarea.style.opacity = '0';
    document.body.appendChild(tempTextarea);
    tempTextarea.select();

    try {
      document.execCommand('copy');
      showToast(`Código embed para @${state.username} copiado`);
    } catch (err) {
      showToast('No se pudo copiar automáticamente');
    } finally {
      document.body.removeChild(tempTextarea);
    }
  }

  /**
   * Carga el perfil del usuario en paralelo sin bloquear la gráfica.
   */
  async function loadUserProfile(username, options = {}) {
    try {
      const profile = await DevGrid.api.fetchUserProfile(username, options);
      if (!profile || (options.signal && options.signal.aborted)) return;

      if (profile.avatar_url) {
        dom.userAvatar.src = profile.avatar_url;
      }
      dom.displayName.textContent = profile.name || profile.login || username;
      const reposInfo =
        typeof profile.public_repos === 'number' ? ` · ${profile.public_repos} repos públicos` : '';
      dom.userHandleSub.textContent = `@${profile.login || username}${reposInfo}`;

      if (profile.created_at) {
        populateYearSelect(profile.created_at);
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      // Silencioso: ya tenemos los valores por defecto configurados
    }
  }

  /**
   * Orquesta la obtención de datos desde la API principal y el fallback oficial,
   * abortando peticiones anteriores en vuelo para evitar condiciones de carrera.
   */
  async function loadGitHubActivity(options = {}) {
    const { forceRefresh = false } = options;

    if (activeAbortController) {
      activeAbortController.abort();
    }
    const controller = new AbortController();
    activeAbortController = controller;
    const reqOptions = { signal: controller.signal, forceRefresh };

    DevGrid.calendar.renderSkeleton(dom, state.username);
    updateProfileHeaderBasic(state.username);
    loadUserProfile(state.username, reqOptions);

    try {
      const { contributions, total } = await DevGrid.api.fetchAnnualContributions(
        state.username,
        state.year,
        reqOptions
      );

      if (controller.signal.aborted) return;

      state.source = 'primary';
      state.contributions = contributions;
      state.total = total;

      updateSourceBadge(true);
      DevGrid.calendar.renderCalendar(dom, state, state.contributions, state.total);
    } catch (primaryError) {
      if (controller.signal.aborted || (primaryError && primaryError.name === 'AbortError')) {
        return;
      }

      console.warn('Fallo en API anual primaria, activando fallback oficial de GitHub Events:', primaryError);

      try {
        const { contributions, total } = await DevGrid.api.fetchPublicEventsFallback(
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
        DevGrid.calendar.renderCalendar(dom, state, contributions, total);
      } catch (fallbackError) {
        if (controller.signal.aborted || (fallbackError && fallbackError.name === 'AbortError')) {
          return;
        }

        state.source = 'fallback';
        if (fallbackError && fallbackError.status === 404) {
          showBanner(`No se encontró el usuario "${state.username}" en GitHub.`, 'error');
        } else {
          console.error('Error en fallback de GitHub API:', fallbackError);
          showBanner(
            'No se pudo conectar con la API de GitHub en este momento (límite de peticiones alcanzado).',
            'error'
          );
        }
        DevGrid.calendar.renderEmptyCalendar(dom, state);
      }
    } finally {
      if (activeAbortController === controller) {
        dom.refreshIcon.classList.remove('is-spinning');
      }
    }
  }

  /**
   * Registra los eventos de interfaz, avatar resiliente, cuadrícula y tacto.
   */
  function bindEvents() {
    DevGrid.calendar.initGridEvents(dom);

    dom.userAvatar.addEventListener('error', () => {
      if (dom.userAvatar.src.startsWith('data:image/svg+xml')) return;
      dom.userAvatar.src = DevGrid.api.buildInitialsAvatarDataUri(state.username);
    });

    dom.userForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const newUsername = dom.usernameInput.value.trim();
      if (newUsername) {
        state.username = newUsername;
        syncUrlParams();
        loadGitHubActivity();
      }
    });

    dom.yearSelect.addEventListener('change', (e) => {
      state.year = e.target.value;
      syncUrlParams();
      loadGitHubActivity();
    });

    dom.refreshBtn.addEventListener('click', () => {
      loadGitHubActivity({ forceRefresh: true });
    });

    dom.themeToggleBtn.addEventListener('click', () => toggleTheme());
    dom.copyEmbedBtn.addEventListener('click', copyEmbedSnippet);
    dom.closeBannerBtn.addEventListener('click', () => dom.statusBanner.classList.add('is-hidden'));

    dom.graphScrollWrapper.addEventListener(
      'scroll',
      () => DevGrid.calendar.hideTooltip(dom),
      { passive: true }
    );

    document.addEventListener(
      'touchstart',
      (e) => {
        if (!e.target || !e.target.classList || !e.target.classList.contains('contrib-cell')) {
          DevGrid.calendar.hideTooltip(dom);
        }
      },
      { passive: true }
    );
  }

  /**
   * Inicializa el widget al cargar la página.
   */
  function init() {
    cacheDom();

    const params = new URLSearchParams(global.location.search);

    const urlUser = params.get('user');
    if (urlUser && urlUser.trim()) {
      state.username = urlUser.trim();
      dom.usernameInput.value = state.username;
    }

    const urlYear = params.get('year');
    if (urlYear && (urlYear === 'last' || /^\d{4}$/.test(urlYear))) {
      state.year = urlYear;
    }

    const urlEmbed = params.get('embed');
    if (urlEmbed === '1' || urlEmbed === 'true') {
      state.isEmbed = true;
      document.body.classList.add('is-embed');
    }

    populateYearSelect();

    const urlTheme = params.get('theme');
    const initialLight = resolveInitialTheme(urlTheme);
    toggleTheme(initialLight, { persist: false, syncUrl: false });

    bindEvents();
    loadGitHubActivity();
  }

  if (document.readyState === 'loading') {
    global.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
