import { initGitHubSection, type GitHubSectionController } from './github/section';
import type { ContributionsResponse } from './github/types';
import {
  extractUserProfileFromConfig,
  resolveProfileToSkillsConfig,
} from './profile/catalog';
import { decodeProfileParam, encodeProfileParam } from './profile/codec';
import { initProfileModal } from './profile/modal';
import { clearSavedProfile, loadSavedProfile, saveProfile } from './profile/storage';
import type { ProfileSource, UserProfileData } from './profile/types';
import { createScrollReveal, type RevealController } from './shared/reveal';
import { mountStackSection } from './skills/section';
import { SKILLS_DATA } from './skills/skills.data';

const THEME_STORAGE_KEY = 'devgrid:theme';
const DEFAULT_USER = 'DixonGuerrero';

type SectionMode = 'all' | 'stack' | 'github';

interface InjectedLocalPayload {
  mode: 'local-cli';
  generatedAt: string;
  repoCount: number;
  firstCommitDate: string | null;
  displayName: string;
  overallLevel?: number;
  yearFilter?: number;
  profile: UserProfileData;
  activityByYear: Record<string, ContributionsResponse>;
}

const DEFAULT_PROFILE: UserProfileData = extractUserProfileFromConfig(SKILLS_DATA);

let isLightMode = false;
let isEmbed = false;
let isLocalCli = false;
let sectionMode: SectionMode = 'all';
let currentUser = DEFAULT_USER;
let currentYear = 'last';
let activeProfile: UserProfileData = DEFAULT_PROFILE;
let profileSource: ProfileSource = 'default';
let sharedParamRaw: string | null = null;
let toastTimer: number | null = null;

function readInjectedLocalPayload(): InjectedLocalPayload | null {
  const el = document.getElementById('devgrid-local-data');
  const raw = el?.textContent?.trim();
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<InjectedLocalPayload>;
    if (
      parsed &&
      parsed.mode === 'local-cli' &&
      parsed.profile &&
      Array.isArray(parsed.profile.skills) &&
      parsed.activityByYear &&
      typeof parsed.activityByYear === 'object'
    ) {
      return {
        mode: 'local-cli',
        generatedAt: typeof parsed.generatedAt === 'string' ? parsed.generatedAt : '',
        repoCount: typeof parsed.repoCount === 'number' ? parsed.repoCount : 0,
        firstCommitDate:
          typeof parsed.firstCommitDate === 'string' ? parsed.firstCommitDate : null,
        displayName:
          typeof parsed.displayName === 'string' && parsed.displayName.trim()
            ? parsed.displayName.trim()
            : parsed.profile.user || 'Local',
        ...(typeof parsed.overallLevel === 'number'
          ? { overallLevel: parsed.overallLevel }
          : {}),
        ...(typeof parsed.yearFilter === 'number'
          ? { yearFilter: parsed.yearFilter }
          : {}),
        profile: parsed.profile,
        activityByYear: parsed.activityByYear,
      };
    }
  } catch {
    return null;
  }

  return null;
}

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

function resolveInitialTheme(urlTheme: string | null, useStorage = true): boolean {
  if (urlTheme === 'light') return true;
  if (urlTheme === 'dark') return false;

  if (useStorage) {
    const saved = getSavedTheme();
    if (saved === 'light') return true;
    if (saved === 'dark') return false;
  }

  return window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
}

function syncUrlParams(): void {
  if (isLocalCli) return;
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

    if (profileSource === 'shared' && sharedParamRaw) {
      url.searchParams.set('p', sharedParamRaw);
    } else {
      url.searchParams.delete('p');
    }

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

function updateProfileUiChrome(): void {
  const profileBtnLabel = document.getElementById('profileModalBtnLabel');
  const profileBtnDot = document.getElementById('profileModalDot');
  const footerProfileBtnLabel = document.getElementById('footerProfileBtnLabel');
  const footerHandle = document.getElementById('footerHandle') as HTMLAnchorElement | null;
  const sharedBanner = document.getElementById('sharedProfileBanner');
  const sharedBannerText = document.getElementById('sharedProfileText');
  const sharedBackBtn = document.getElementById('sharedBackBtn');

  const btnText = profileSource === 'local' ? 'Mi perfil' : 'Crear el mío';
  if (profileBtnLabel) {
    profileBtnLabel.textContent = btnText;
  }
  if (footerProfileBtnLabel) {
    footerProfileBtnLabel.textContent = btnText;
  }
  if (profileBtnDot) {
    const showDot = profileSource === 'local';
    profileBtnDot.classList.toggle('is-hidden', !showDot);
    profileBtnDot.hidden = !showDot;
  }

  if (footerHandle) {
    if (activeProfile.user) {
      footerHandle.textContent = `@${activeProfile.user}`;
      footerHandle.href = `https://github.com/${encodeURIComponent(activeProfile.user)}`;
    } else {
      footerHandle.textContent = 'perfil local';
      footerHandle.href = '#stackSection';
    }
  }

  if (sharedBanner && sharedBannerText && sharedBackBtn) {
    const isShared = profileSource === 'shared' && !isEmbed;
    sharedBanner.classList.toggle('is-hidden', !isShared);
    sharedBanner.hidden = !isShared;
    if (isShared) {
      const label = activeProfile.user ? `@${activeProfile.user}` : 'un perfil compartido';
      sharedBannerText.textContent = `Viendo el perfil compartido de ${label}`;
      sharedBackBtn.textContent = loadSavedProfile() ? 'Volver a mi perfil' : 'Ver demo';
    }
  }
}

function applyLocalModeChrome(payload: InjectedLocalPayload): void {
  const repoLabel =
    payload.repoCount === 1 ? '1 repo' : `${payload.repoCount} repos`;
  const badgeText = `local · ${repoLabel}`;

  document.title = `DevGrid · Local (${payload.displayName})`;

  const localBadge = document.getElementById('localModeBadge');
  if (localBadge) {
    localBadge.textContent = badgeText;
    localBadge.hidden = false;
    localBadge.classList.remove('is-hidden');
  }

  const githubNavLink = document.getElementById('githubNavLink');
  if (githubNavLink) {
    githubNavLink.textContent = 'Git local';
  }

  for (const id of ['profileModalBtn', 'footerProfileBtn', 'sharedProfileBanner']) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('is-hidden');
      el.hidden = true;
    }
  }

  const footerHandle = document.getElementById('footerHandle') as HTMLAnchorElement | null;
  if (footerHandle) {
    footerHandle.textContent = badgeText;
    footerHandle.href = '#stackSection';
    footerHandle.removeAttribute('target');
    footerHandle.removeAttribute('rel');
  }

  const footTagline = document.querySelector<HTMLElement>('.foot-tagline');
  if (footTagline) {
    footTagline.textContent =
      '100% local · servido en localhost · tus datos nunca salieron de tu computador';
  }

  const footStack = document.querySelector<HTMLElement>('.foot-stack');
  if (footStack) {
    footStack.textContent = 'Geist Pixel · Devicon · Git local';
  }
}

function init(): void {
  const params = new URLSearchParams(window.location.search);
  const localPayload = readInjectedLocalPayload();
  isLocalCli = localPayload !== null;

  if (localPayload) {
    activeProfile = localPayload.profile;
    profileSource = 'local';
    sharedParamRaw = null;
    currentUser = localPayload.displayName;
  } else {
    // 1. Resolver fuente de perfil: ?p= compartido -> localStorage -> demo por defecto
    const rawShared = params.get('p');
    const decodedShared = decodeProfileParam(rawShared);
    const savedLocal = loadSavedProfile();

    if (decodedShared) {
      activeProfile = decodedShared;
      profileSource = 'shared';
      sharedParamRaw = rawShared;
    } else if (savedLocal) {
      activeProfile = savedLocal;
      profileSource = 'local';
    } else {
      activeProfile = DEFAULT_PROFILE;
      profileSource = 'default';
    }

    // 2. Resolver usuario de GitHub (?user explícito tiene prioridad, luego el del perfil activo)
    const urlUser = params.get('user');
    if (urlUser && urlUser.trim()) {
      currentUser = urlUser.trim();
    } else if (activeProfile.user) {
      currentUser = activeProfile.user;
    } else {
      currentUser = DEFAULT_USER;
    }
  }

  const urlYear = params.get('year');
  if (urlYear && (urlYear === 'last' || /^\d{4}$/.test(urlYear))) {
    currentYear = urlYear;
  }

  sectionMode = isLocalCli ? 'all' : resolveSectionMode(params.get('section'));

  const urlEmbed = params.get('embed');
  if (!isLocalCli && (urlEmbed === '1' || urlEmbed === 'true')) {
    isEmbed = true;
    document.body.classList.add('is-embed');
  }

  const yearStr = String(new Date().getFullYear());
  const yearEl = document.getElementById('currentYear');
  if (yearEl) {
    yearEl.textContent = yearStr;
  }
  const footerYearEl = document.getElementById('footerYear');
  if (footerYearEl) {
    footerYearEl.textContent = yearStr;
  }

  // Tema inicial (en local CLI ignora localStorage y no persiste ni muta la URL)
  const initialLight = resolveInitialTheme(params.get('theme'), !isLocalCli);
  applyTheme(initialLight, { persist: false, syncUrl: false });

  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    applyTheme(!isLightMode, { persist: !isLocalCli, syncUrl: !isLocalCli });
  });

  const reveal: RevealController = createScrollReveal({ immediate: isEmbed });
  const stackSection = document.getElementById('stackSection');
  const githubSection = document.getElementById('githubSection');
  let githubController: GitHubSectionController | null = null;

  const renderActiveStack = () => {
    if (!stackSection || sectionMode === 'github') return;
    if (localPayload) {
      const base = resolveProfileToSkillsConfig(activeProfile, {
        iconBaseUrl: './icons',
      });
      const count = base.skills.length;
      const scope = localPayload.yearFilter ?? 'últimos 24m';
      mountStackSection(stackSection, reveal, {
        ...base,
        titlePrefix: 'Recap',
        titleAccent: 'Stack.',
        sectionTitle: 'Uso por tecnología',
        sectionMeta: `${count} ${count === 1 ? 'tecnología' : 'tecnologías'} · ${scope}`,
        ...(typeof localPayload.overallLevel === 'number' ||
        localPayload.profile.overallTier
          ? {
              manualOverall: {
                ...(localPayload.profile.overallTier
                  ? { tier: localPayload.profile.overallTier }
                  : {}),
                ...(typeof localPayload.overallLevel === 'number'
                  ? { level: localPayload.overallLevel }
                  : {}),
              },
            }
          : {}),
      });
      return;
    }
    const config =
      profileSource === 'default'
        ? SKILLS_DATA
        : resolveProfileToSkillsConfig(activeProfile);
    mountStackSection(stackSection, reveal, config);
  };

  if (stackSection) {
    if (sectionMode === 'github') {
      stackSection.classList.add('is-hidden');
    } else {
      renderActiveStack();
    }
  }

  if (githubSection) {
    if (sectionMode === 'stack') {
      githubSection.classList.add('is-hidden');
    } else {
      githubController = initGitHubSection(githubSection, {
        initialUser: currentUser,
        initialYear: currentYear,
        isEmbed,
        sectionParam: sectionMode === 'all' ? null : sectionMode,
        ...(localPayload
          ? {
              localActivity: {
                displayName: localPayload.displayName,
                repoCount: localPayload.repoCount,
                ...(typeof localPayload.yearFilter === 'number'
                  ? { yearFilter: localPayload.yearFilter }
                  : {}),
                activityByYear: localPayload.activityByYear,
              },
            }
          : {}),
        getThemeName: () => (isLightMode ? 'light' : 'dark'),
        getShareParam: () =>
          isLocalCli || profileSource === 'default'
            ? null
            : encodeProfileParam(activeProfile),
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

  if (localPayload) {
    applyLocalModeChrome(localPayload);
    return;
  }

  updateProfileUiChrome();

  // Modal "Crear el mío / Mi perfil"
  const dialog = document.getElementById('profileModal') as HTMLDialogElement | null;
  if (dialog) {
    const modal = initProfileModal({
      dialog,
      getCurrentProfile: () => activeProfile,
      getProfileSource: () => profileSource,
      hasSavedLocalProfile: () => loadSavedProfile() !== null,
      getThemeName: () => (isLightMode ? 'light' : 'dark'),
      onApplyProfile: (nextProfile) => {
        saveProfile(nextProfile);
        activeProfile = nextProfile;
        profileSource = 'local';
        sharedParamRaw = null;

        renderActiveStack();

        if (nextProfile.user) {
          currentUser = nextProfile.user;
          githubController?.setUser(nextProfile.user);
        }

        updateProfileUiChrome();
        syncUrlParams();
        showToast('Perfil guardado en este navegador');
      },
      onResetToDemo: () => {
        clearSavedProfile();
        activeProfile = DEFAULT_PROFILE;
        profileSource = 'default';
        sharedParamRaw = null;
        currentUser = DEFAULT_USER;

        renderActiveStack();
        githubController?.setUser(DEFAULT_USER);
        updateProfileUiChrome();
        syncUrlParams();
        showToast('Perfil restaurado a la demo');
      },
      showToast,
    });

    document.getElementById('profileModalBtn')?.addEventListener('click', () => modal.open());
    document.getElementById('footerProfileBtn')?.addEventListener('click', () => modal.open());
    document.getElementById('sharedCreateBtn')?.addEventListener('click', () => modal.open());

    document.getElementById('sharedBackBtn')?.addEventListener('click', () => {
      const local = loadSavedProfile();
      sharedParamRaw = null;
      if (local) {
        activeProfile = local;
        profileSource = 'local';
        currentUser = local.user || DEFAULT_USER;
      } else {
        activeProfile = DEFAULT_PROFILE;
        profileSource = 'default';
        currentUser = DEFAULT_USER;
      }
      renderActiveStack();
      githubController?.setUser(currentUser);
      updateProfileUiChrome();
      syncUrlParams();
    });
  }
}

init();
