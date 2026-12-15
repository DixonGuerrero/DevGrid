/**
 * Controlador principal del widget DevGrid.
 * Gestiona estado, eventos de interfaz, tema, banners y generación de código embed.
 */
(function (global) {
  const DevGrid = (global.DevGrid = global.DevGrid || {});

  const state = {
    username: 'DixonGuerrero',
    year: 'last',
    isLightMode: false,
    contributions: [],
    total: 0,
    source: 'primary'
  };

  let dom = {};
  let toastTimer = null;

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
      streakBadge: document.getElementById('streakBadge'),
      maxStreakValue: document.getElementById('maxStreakValue'),
      tooltip: document.getElementById('floatingTooltip'),
      tooltipText: document.getElementById('tooltipText'),
      toast: document.getElementById('toastNotification'),
      toastMessage: document.getElementById('toastMessage')
    };
  }

  /**
   * Alterna entre modo oscuro (#0d1117) y modo claro.
   */
  function toggleTheme(forceLight) {
    state.isLightMode = typeof forceLight === 'boolean' ? forceLight : !state.isLightMode;
    document.body.classList.toggle('theme-light', state.isLightMode);
    dom.sunIcon.classList.toggle('hidden', state.isLightMode);
    dom.moonIcon.classList.toggle('hidden', !state.isLightMode);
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
      dom.dataSourceBadge.className =
        'hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#26a641]/15 text-[#39d353] border border-[#26a641]/30';
    } else {
      dom.dataSourceBadge.textContent = 'API Pública (90d)';
      dom.dataSourceBadge.className =
        'hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30';
    }
  }

  /**
   * Muestra un aviso informativo o de error dentro del widget.
   */
  function showBanner(message, type = 'info') {
    dom.statusBannerText.textContent = message;
    dom.statusBanner.classList.remove(
      'hidden',
      'bg-amber-500/10',
      'border-amber-500/30',
      'text-amber-300',
      'bg-red-500/10',
      'border-red-500/30',
      'text-red-300'
    );

    if (type === 'error') {
      dom.statusBanner.classList.add('bg-red-500/10', 'border-red-500/30', 'text-red-300');
    } else {
      dom.statusBanner.classList.add('bg-amber-500/10', 'border-amber-500/30', 'text-amber-300');
    }
  }

  /**
   * Muestra una notificación toast temporal.
   */
  function showToast(msg) {
    dom.toastMessage.textContent = msg;
    dom.toast.classList.remove('hidden');
    dom.toast.classList.add('flex');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.add('hidden');
      dom.toast.classList.remove('flex');
    }, 2800);
  }

  /**
   * Copia un fragmento HTML listo para embeber en portafolios o sitios web.
   */
  function copyEmbedSnippet() {
    const currentUrl = window.location.href.split('?')[0];
    const themeParam = state.isLightMode ? '&theme=light' : '';
    const embedCode = `<iframe src="${currentUrl}?user=${encodeURIComponent(state.username)}${themeParam}" width="100%" height="260" frameborder="0" style="border-radius: 12px; overflow: hidden;" title="Contribuciones de GitHub de ${state.username}"></iframe>`;

    if (navigator.clipboard && window.isSecureContext) {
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
  async function loadUserProfile(username) {
    try {
      const profile = await DevGrid.api.fetchUserProfile(username);
      if (!profile) return;

      if (profile.avatar_url) {
        dom.userAvatar.src = profile.avatar_url;
      }
      dom.displayName.textContent = profile.name || profile.login || username;
      const reposInfo =
        typeof profile.public_repos === 'number' ? ` · ${profile.public_repos} repos públicos` : '';
      dom.userHandleSub.textContent = `@${profile.login || username}${reposInfo}`;
    } catch (err) {
      // Silencioso: ya tenemos los valores por defecto configurados
    }
  }

  /**
   * Orquesta la obtención de datos desde la API principal y el fallback oficial.
   */
  async function loadGitHubActivity() {
    DevGrid.calendar.renderSkeleton(dom, state.username);
    updateProfileHeaderBasic(state.username);
    loadUserProfile(state.username);

    try {
      const { contributions, total } = await DevGrid.api.fetchAnnualContributions(
        state.username,
        state.year
      );

      state.source = 'primary';
      state.contributions = contributions;
      state.total = total;

      updateSourceBadge(true);
      DevGrid.calendar.renderCalendar(dom, state, state.contributions, state.total);
    } catch (primaryError) {
      console.warn('Fallo en API anual primaria, activando fallback oficial de GitHub Events:', primaryError);

      try {
        const { contributions, total } = await DevGrid.api.fetchPublicEventsFallback(state.username);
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
        if (fallbackError.status === 404) {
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
      dom.refreshIcon.classList.remove('animate-spin');
    }
  }

  /**
   * Registra los eventos de interfaz y tacto.
   */
  function bindEvents() {
    dom.userForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const newUsername = dom.usernameInput.value.trim();
      if (newUsername) {
        state.username = newUsername;
        loadGitHubActivity();
      }
    });

    dom.yearSelect.addEventListener('change', (e) => {
      state.year = e.target.value;
      loadGitHubActivity();
    });

    dom.refreshBtn.addEventListener('click', loadGitHubActivity);
    dom.themeToggleBtn.addEventListener('click', () => toggleTheme());
    dom.copyEmbedBtn.addEventListener('click', copyEmbedSnippet);
    dom.closeBannerBtn.addEventListener('click', () => dom.statusBanner.classList.add('hidden'));

    dom.graphScrollWrapper.addEventListener(
      'scroll',
      () => DevGrid.calendar.hideTooltip(dom),
      { passive: true }
    );
    document.addEventListener(
      'touchstart',
      (e) => {
        if (!e.target.classList.contains('contrib-cell')) {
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

    const params = new URLSearchParams(window.location.search);
    if (params.get('user')) {
      state.username = params.get('user').trim();
      dom.usernameInput.value = state.username;
    }
    if (params.get('theme') === 'light') {
      toggleTheme(true);
    }

    bindEvents();
    loadGitHubActivity();
  }

  window.addEventListener('DOMContentLoaded', init);
})(window);
