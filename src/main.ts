import { initGitHubSection } from './github/section';
import { createScrollReveal } from './shared/reveal';
import { mountStackSection } from './skills/section';
import { SKILLS_DATA } from './skills/skills.data';

const THEME_STORAGE_KEY = 'devgrid:theme';

type SectionMode = 'all' | 'stack' | 'github';

let isLightMode = false;
let isEmbed = false;
let sectionMode: SectionMode = 'all';
let currentUser = 'DixonGuerrero';
let currentYear = 'last';
let toastTimer: number | null = null;

function getSavedTheme(): string | null {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveTheme(themeName: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, themeName);
  } catch {
    // Ignorar SecurityError en iframes cross-origin
  }
}

function resolveInitialTheme(urlTheme: string | null): boolean {
  if (urlTheme === 'light') return true;
  if (urlTheme === 'dark') return false;

  const saved = getSavedTheme();
  if (saved === 'light') return true;
  if (saved === 'dark') return false;

  return window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
}

function syncUrlParams(): void {
  if (!window.history || typeof window.history.replaceState !== 'function') return;

  try {
    const url = new URL(window.location.href);

    if (sectionMode !== 'stack') {
      url.searchParams.set('user', currentUser);
      if (currentYear && currentYear !== 'last') {
        url.searchParams.set('year', currentYear);
      } else {
        url.searchParams.delete('year');
      }
    }

    url.searchParams.set('theme', isLightMode ? 'light' : 'dark');

    if (sectionMode !== 'all') {
      url.searchParams.set('section', sectionMode);
    } else {
      url.searchParams.delete('section');
    }

    if (isEmbed) {
      url.searchParams.set('embed', '1');
    }

    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignorar en entornos file:// restringidos
  }
}

function applyTheme(
  forceLight: boolean,
  options: { persist?: boolean; syncUrl?: boolean } = {}
): void {
  const { persist = true, syncUrl = true } = options;
  isLightMode = forceLight;

  document.body.classList.toggle('theme-light', isLightMode);

  const sunIcon = document.getElementById('sunIcon');
  const moonIcon = document.getElementById('moonIcon');
  const toggleBtn = document.getElementById('themeToggleBtn');

  sunIcon?.classList.toggle('is-hidden', isLightMode);
  moonIcon?.classList.toggle('is-hidden', !isLightMode);
  sunIcon?.toggleAttribute('hidden', isLightMode);
  moonIcon?.toggleAttribute('hidden', !isLightMode);
  toggleBtn?.setAttribute('aria-pressed', String(isLightMode));

  if (persist) {
    saveTheme(isLightMode ? 'light' : 'dark');
  }
  if (syncUrl) {
    syncUrlParams();
  }
}

function showToast(msg: string): void {
  const toast = document.getElementById('toastNotification');
  const toastMessage = document.getElementById('toastMessage');
  if (!toast || !toastMessage) return;

  toastMessage.textContent = msg;
  toast.hidden = false;
  toast.classList.remove('is-hidden');
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toast.classList.add('is-hidden');
    toast.hidden = true;
  }, 2800);
}

function resolveSectionMode(raw: string | null): SectionMode {
  if (raw === 'stack' || raw === 'skills') return 'stack';
  if (raw === 'github') return 'github';
  return 'all';
}

function init(): void {
  const params = new URLSearchParams(window.location.search);

  const urlUser = params.get('user');
  if (urlUser && urlUser.trim()) {
    currentUser = urlUser.trim();
  }

  const urlYear = params.get('year');
  if (urlYear && (urlYear === 'last' || /^\d{4}$/.test(urlYear))) {
    currentYear = urlYear;
  }

  sectionMode = resolveSectionMode(params.get('section'));

  const urlEmbed = params.get('embed');
  if (urlEmbed === '1' || urlEmbed === 'true') {
    isEmbed = true;
    document.body.classList.add('is-embed');
  }

  const yearEl = document.getElementById('currentYear');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  const footerHandle = document.getElementById('footerHandle');
  if (footerHandle) {
    footerHandle.textContent = SKILLS_DATA.handle;
  }

  // Tema inicial (URL -> localStorage -> prefers-color-scheme)
  const initialLight = resolveInitialTheme(params.get('theme'));
  applyTheme(initialLight, { persist: false, syncUrl: false });

  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    applyTheme(!isLightMode);
  });

  const reveal = createScrollReveal({ immediate: isEmbed });

  const stackSection = document.getElementById('stackSection');
  const githubSection = document.getElementById('githubSection');

  if (stackSection) {
    if (sectionMode === 'github') {
      stackSection.classList.add('is-hidden');
    } else {
      mountStackSection(stackSection, reveal, SKILLS_DATA);
    }
  }

  if (githubSection) {
    if (sectionMode === 'stack') {
      githubSection.classList.add('is-hidden');
    } else {
      initGitHubSection(githubSection, {
        initialUser: currentUser,
        initialYear: currentYear,
        isEmbed,
        sectionParam: sectionMode === 'all' ? null : sectionMode,
        getThemeName: () => (isLightMode ? 'light' : 'dark'),
        onSyncUrl: ({ user, year }) => {
          currentUser = user;
          currentYear = year;
          syncUrlParams();
        },
        showToast,
        reveal,
      });
    }
  }
}

init();
