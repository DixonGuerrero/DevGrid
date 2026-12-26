import { escapeHtml } from '../shared/blockGrid';
import { resolveOverallSummary } from '../skills/seniority';
import { resolveProfileToSkillsConfig } from './catalog';
import { encodeProfileParam } from './codec';
import { parseProfileMarkdown, serializeProfileToMarkdown } from './parser';
import {
  PIXEL_BOLT,
  PIXEL_CHECK,
  PIXEL_CLOSE,
  PIXEL_COPY,
  PIXEL_DOWNLOAD,
  PIXEL_FILE,
  PIXEL_LINK,
  PIXEL_RESET,
  PIXEL_SPARKLE,
  PIXEL_UPLOAD,
} from '../shared/pixelIcons';
import { AI_PROFILE_PROMPT } from './prompt';
import type { ProfileSource, UserProfileData } from './types';

export interface ProfileModalOptions {
  dialog: HTMLDialogElement;
  getCurrentProfile: () => UserProfileData;
  getProfileSource: () => ProfileSource;
  hasSavedLocalProfile: () => boolean;
  getThemeName: () => 'light' | 'dark';
  onApplyProfile: (profile: UserProfileData) => void;
  onResetToDemo: () => void;
  showToast: (msg: string) => void;
}

export interface ProfileModalController {
  open: () => void;
  close: () => void;
}

function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

function downloadMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function buildModalMarkup(): string {
  return `
    <div class="pm-shell">
      <div class="pm-spectrum-bar" aria-hidden="true"></div>
      <header class="pm-header">
        <div class="pm-header-lead">
          <span class="pm-hero-icon">${PIXEL_SPARKLE}</span>
          <div>
            <h2 id="profileModalTitle" class="pm-title px">Tu perfil <span class="hero-accent">DevGrid.</span></h2>
            <p class="pm-sub">Genera tu .md con cualquier IA (ChatGPT, Claude, Gemini) y guárdalo en tu navegador.</p>
          </div>
        </div>
        <button id="pmCloseBtn" type="button" class="ui-btn ui-icon-btn pm-close-btn" aria-label="Cerrar ventana">${PIXEL_CLOSE}</button>
      </header>

      <div class="pm-body custom-scrollbar">
        <section class="pm-step pm-step-ai">
          <div class="pm-step-head">
            <span class="pm-step-num pm-step-num-cyan px">01</span>
            <div class="pm-step-text">
              <strong>Pídele el diagnóstico a tu IA</strong>
              <span>Copia el prompt calibrado y pégalo en tu chat habitual.</span>
            </div>
            <button id="pmCopyPromptBtn" type="button" class="ui-btn pm-btn-accent">
              <span id="pmCopyPromptIcon">${PIXEL_COPY}</span>
              <span id="pmCopyPromptLabel">Copiar prompt</span>
            </button>
          </div>

          <details class="pm-details">
            <summary><span class="pm-summary-caret px">&gt;</span> Ver prompt completo</summary>
            <pre class="pm-prompt-pre custom-scrollbar">${escapeHtml(AI_PROFILE_PROMPT)}</pre>
          </details>
        </section>

        <section class="pm-step pm-step-md">
          <div class="pm-step-head">
            <span class="pm-step-num pm-step-num-violet px">02</span>
            <div class="pm-step-text">
              <strong>Pega la respuesta o carga tu archivo .md</strong>
              <span>También puedes editar tu perfil guardado directamente aquí.</span>
            </div>
            <button id="pmUploadBtn" type="button" class="ui-btn pm-btn-ghost">
              ${PIXEL_UPLOAD}
              <span>Subir .md</span>
            </button>
            <input id="pmFileInput" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden />
          </div>

          <div id="pmDropZone" class="pm-dropzone">
            <textarea
              id="pmTextarea"
              class="pm-textarea custom-scrollbar"
              rows="7"
              spellcheck="false"
              placeholder="# DevGrid Profile&#10;user: tu_usuario_github&#10;subtitle: Backend Developer · Java, Spring Boot, SQL&#10;overall: auto&#10;&#10;## Stack&#10;- Java: 50&#10;- Spring Boot: 42&#10;- Docker: 24"
              aria-label="Contenido Markdown del perfil"
            ></textarea>
            <span class="pm-drop-hint">${PIXEL_FILE}<span>Arrastra un archivo .md aquí o pega el texto con Ctrl+V / Cmd+V</span></span>
          </div>

          <div id="pmPreview" class="pm-preview" aria-live="polite"></div>
        </section>
      </div>

      <footer class="pm-footer">
        <div class="pm-footer-left">
          <button id="pmShareBtn" type="button" class="ui-btn pm-btn-ghost">
            ${PIXEL_LINK}
            <span>Copiar link</span>
          </button>
          <button id="pmDownloadBtn" type="button" class="ui-btn pm-btn-ghost">
            ${PIXEL_DOWNLOAD}
            <span>Descargar .md</span>
          </button>
          <button id="pmResetBtn" type="button" class="ui-btn pm-btn-danger is-hidden" hidden>
            ${PIXEL_RESET}
            <span>Restaurar demo</span>
          </button>
        </div>
        <button id="pmApplyBtn" type="button" class="ui-btn pm-btn-save">
          ${PIXEL_BOLT}
          <span>Guardar y aplicar</span>
        </button>
      </footer>
    </div>
  `;
}

export function initProfileModal(options: ProfileModalOptions): ProfileModalController {
  const { dialog } = options;
  dialog.innerHTML = buildModalMarkup();

  const $ = <T extends HTMLElement>(id: string): T => dialog.querySelector(`#${id}`) as T;

  const closeBtn = $<HTMLButtonElement>('pmCloseBtn');
  const copyPromptBtn = $<HTMLButtonElement>('pmCopyPromptBtn');
  const copyPromptIcon = $<HTMLElement>('pmCopyPromptIcon');
  const copyPromptLabel = $<HTMLElement>('pmCopyPromptLabel');
  const uploadBtn = $<HTMLButtonElement>('pmUploadBtn');
  const fileInput = $<HTMLInputElement>('pmFileInput');
  const dropZone = $<HTMLElement>('pmDropZone');
  const textarea = $<HTMLTextAreaElement>('pmTextarea');
  const preview = $<HTMLElement>('pmPreview');
  const shareBtn = $<HTMLButtonElement>('pmShareBtn');
  const downloadBtn = $<HTMLButtonElement>('pmDownloadBtn');
  const resetBtn = $<HTMLButtonElement>('pmResetBtn');
  const applyBtn = $<HTMLButtonElement>('pmApplyBtn');

  let parsedProfile: UserProfileData | null = null;
  let promptBtnTimer: number | null = null;

  function renderPreview(): void {
    const raw = textarea.value.trim();
    if (!raw) {
      parsedProfile = null;
      applyBtn.disabled = true;
      shareBtn.disabled = true;
      downloadBtn.disabled = true;
      preview.className = 'pm-preview is-empty';
      preview.innerHTML = '<span>Esperando tu Markdown para previsualizar...</span>';
      return;
    }

    const res = parseProfileMarkdown(raw);
    if (!res.ok) {
      parsedProfile = null;
      applyBtn.disabled = true;
      shareBtn.disabled = true;
      downloadBtn.disabled = true;
      preview.className = 'pm-preview is-error';
      preview.innerHTML = `<span>${escapeHtml(res.error)}</span>`;
      return;
    }

    parsedProfile = res.profile;
    applyBtn.disabled = false;
    shareBtn.disabled = false;
    downloadBtn.disabled = false;

    const config = resolveProfileToSkillsConfig(res.profile);
    const overall = resolveOverallSummary(config);
    const userLabel = res.profile.user ? `@${res.profile.user}` : 'Sin usuario GitHub';

    const chips = config.skills
      .slice(0, 12)
      .map(
        (sk) =>
          `<span class="pm-chip"><i style="background:${escapeHtml(sk.color)}"></i>${escapeHtml(sk.name)} <b>${sk.level}%</b></span>`
      )
      .join('');

    preview.className = 'pm-preview is-valid';
    preview.innerHTML = `
      <div class="pm-preview-head">
        <span class="pm-preview-title">
          <span class="pm-preview-dot" aria-hidden="true"></span>
          <strong>${escapeHtml(userLabel)}</strong>
          <span class="pm-preview-tier px">${escapeHtml(overall.tier)} · ${overall.level}%</span>
        </span>
        <span class="pm-preview-count px">${config.skills.length} techs</span>
      </div>
      <div class="pm-chips">${chips}</div>
    `;
  }

  function loadFile(file: File): void {
    if (file.size > 256 * 1024) {
      options.showToast('El archivo es demasiado grande (máx. 256 KB)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        textarea.value = reader.result;
        renderPreview();
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function open(): void {
    const source = options.getProfileSource();
    const hasLocal = options.hasSavedLocalProfile();

    // Si ya tiene perfil guardado o está viendo uno compartido, precarga su .md para editar/actualizar;
    // si está en la demo por defecto, deja el campo vacío listo para pegar lo de la IA.
    if (source === 'local' || source === 'shared') {
      textarea.value = serializeProfileToMarkdown(options.getCurrentProfile());
    } else {
      textarea.value = '';
    }

    const showReset = hasLocal || source === 'shared';
    resetBtn.classList.toggle('is-hidden', !showReset);
    resetBtn.hidden = !showReset;

    renderPreview();
    if (!dialog.open) {
      dialog.showModal();
    }
  }

  function close(): void {
    if (dialog.open) {
      dialog.close();
    }
  }

  closeBtn.addEventListener('click', close);

  // Cerrar al hacer clic en el backdrop del <dialog>
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      close();
    }
  });

  copyPromptBtn.addEventListener('click', async () => {
    const ok = await copyText(AI_PROFILE_PROMPT);
    if (ok) {
      copyPromptIcon.innerHTML = PIXEL_CHECK;
      copyPromptLabel.textContent = '¡Copiado!';
      copyPromptBtn.classList.add('is-copied');
      options.showToast('Prompt copiado. Pégalo en ChatGPT, Claude o Gemini.');
      if (promptBtnTimer !== null) window.clearTimeout(promptBtnTimer);
      promptBtnTimer = window.setTimeout(() => {
        copyPromptIcon.innerHTML = PIXEL_COPY;
        copyPromptLabel.textContent = 'Copiar prompt';
        copyPromptBtn.classList.remove('is-copied');
      }, 2200);
    } else {
      options.showToast('No se pudo copiar automáticamente');
    }
  });

  uploadBtn.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) loadFile(file);
    fileInput.value = '';
  });

  textarea.addEventListener('input', renderPreview);

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('is-dragging');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('is-dragging');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('is-dragging');
    const file = e.dataTransfer?.files?.[0];
    if (file) loadFile(file);
  });

  applyBtn.addEventListener('click', () => {
    if (!parsedProfile) return;
    options.onApplyProfile(parsedProfile);
    close();
  });

  shareBtn.addEventListener('click', async () => {
    if (!parsedProfile) return;
    const baseUrl = window.location.href.split(/[?#]/)[0];
    const params = new URLSearchParams();
    params.set('p', encodeProfileParam(parsedProfile));
    if (parsedProfile.user) {
      params.set('user', parsedProfile.user);
    }
    params.set('theme', options.getThemeName());
    const shareUrl = `${baseUrl}?${params.toString()}`;

    const ok = await copyText(shareUrl);
    options.showToast(
      ok ? 'Enlace compartible copiado al portapapeles' : 'No se pudo copiar el enlace'
    );
  });

  downloadBtn.addEventListener('click', () => {
    if (!parsedProfile) return;
    const slug = (parsedProfile.user || 'profile').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    downloadMarkdown(`devgrid-${slug}.md`, serializeProfileToMarkdown(parsedProfile));
    options.showToast(`Archivo devgrid-${slug}.md descargado`);
  });

  resetBtn.addEventListener('click', () => {
    options.onResetToDemo();
    close();
  });

  return { open, close };
}
