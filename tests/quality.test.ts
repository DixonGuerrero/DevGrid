import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';

import { initGitHubSection } from '../src/github/section';
import { initProfileModal } from '../src/profile/modal';
import { createScrollReveal } from '../src/shared/reveal';
import { mountStackSection } from '../src/skills/section';
import { SKILLS_DATA } from '../src/skills/skills.data';
import { installDomEnv, MiniElement } from './helpers/dom';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function extractCssVars(cssBlock: string): Set<string> {
  return new Set([...cssBlock.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
}

function assertValidProgressbars(root: MiniElement, contextLabel: string): void {
  const bars = root.querySelectorAll('[role="progressbar"]');
  assert.ok(bars.length > 0, `Se esperaban progressbars en ${contextLabel}`);
  for (const bar of bars) {
    assert.ok(bar.getAttribute('aria-label'), `Falta aria-label en progressbar (${contextLabel})`);
    assert.equal(bar.getAttribute('aria-valuemin'), '0');
    assert.equal(bar.getAttribute('aria-valuemax'), '100');
    const now = Number(bar.getAttribute('aria-valuenow'));
    assert.ok(Number.isFinite(now) && now >= 0 && now <= 100, `aria-valuenow inválido: ${now}`);
  }
}

describe('Calidad, accesibilidad y compilación del proyecto DevGrid', () => {
  describe('Accesibilidad (ARIA y HTML semántico)', () => {
    it('index.html cumple estándares de idioma, landmarks, tipos de botón y atributos ARIA', () => {
      const rawHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
      assert.match(rawHtml, /<html\s+lang="es"\s*>/);
      assert.match(rawHtml, /<meta\s+name="viewport"/);

      const env = installDomEnv();
      try {
        const root = env.document.createElement('div');
        root.innerHTML = rawHtml;

        const buttons = root.querySelectorAll('button');
        assert.ok(buttons.length >= 5);
        for (const btn of buttons) {
          const type = btn.getAttribute('type');
          assert.ok(
            type === 'button' || type === 'submit',
            `Todo <button> en index.html debe declarar type explícito (id="${btn.id}")`
          );
        }

        const dialog = root.querySelector('#profileModal');
        assert.ok(dialog);
        assert.equal(dialog.getAttribute('aria-labelledby'), 'profileModalTitle');
      } finally {
        env.cleanup();
      }
    });

    it('las secciones renderizadas (Stack, GitHub y Modal) exponen atributos ARIA completos', async () => {
      const env = installDomEnv({ reducedMotion: true });
      const prevFetch = globalThis.fetch;

      try {
        const tooltip = env.document.createElement('div');
        tooltip.id = 'floatingTooltip';
        const tooltipText = env.document.createElement('span');
        tooltipText.id = 'tooltipText';
        tooltip.appendChild(tooltipText);
        env.document.body.appendChild(tooltip);

        globalThis.fetch = (async () =>
          new Response(
            JSON.stringify({
              contributions: [{ date: '2026-05-10', count: 3, level: 2 }],
              total: { last: 3 },
            }),
            { status: 200 }
          )) as typeof fetch;

        const reveal = createScrollReveal({ immediate: true });

        // 1. Stack Section
        const stackEl = env.document.createElement('section');
        mountStackSection(stackEl as unknown as HTMLElement, reveal, SKILLS_DATA);
        assertValidProgressbars(stackEl, 'Stack Section');

        for (const img of stackEl.querySelectorAll('img')) {
          assert.ok(img.getAttribute('alt'), 'Toda imagen de tecnología debe tener atributo alt');
        }

        // 2. GitHub Section
        const ghEl = env.document.createElement('section');
        env.document.body.appendChild(ghEl);
        initGitHubSection(ghEl as unknown as HTMLElement, {
          initialUser: 'DixonGuerrero',
          initialYear: 'last',
          isEmbed: false,
          sectionParam: null,
          getThemeName: () => 'dark',
          onSyncUrl: () => {},
          showToast: () => {},
          reveal,
        });
        await new Promise((r) => setTimeout(r, 20));

        assertValidProgressbars(ghEl, 'GitHub Section');
        assert.equal(ghEl.querySelector('#contributionsGrid')?.getAttribute('role'), 'grid');
        for (const btn of ghEl.querySelectorAll('button')) {
          const type = btn.getAttribute('type');
          assert.ok(type === 'button' || type === 'submit', `Botón sin type en GitHub Section`);
        }

        // 3. Profile Modal
        const dialogEl = env.document.createElement('dialog');
        initProfileModal({
          dialog: dialogEl as unknown as HTMLDialogElement,
          getCurrentProfile: () => ({
            user: 'DixonGuerrero',
            subtitle: 'Dev',
            skills: [{ name: 'Java', level: 50 }],
          }),
          getProfileSource: () => 'default',
          hasSavedLocalProfile: () => false,
          getThemeName: () => 'dark',
          onApplyProfile: () => {},
          onResetToDemo: () => {},
          showToast: () => {},
        });

        assert.ok(
          dialogEl.querySelector('#profileModalTitle'),
          'El modal debe renderizar #profileModalTitle referenciado por aria-labelledby'
        );
        for (const btn of dialogEl.querySelectorAll('button')) {
          assert.equal(btn.getAttribute('type'), 'button');
        }
      } finally {
        globalThis.fetch = prevFetch;
        env.cleanup();
      }
    });
  });

  describe('Calidad de estilos CSS y paridad Dark / Light', () => {
    it('mantiene paridad exacta de tokens de tema entre :root (Dark) y .theme-light, además de reduced-motion', () => {
      const appCss = fs.readFileSync(path.join(ROOT_DIR, 'src/styles/app.css'), 'utf8');

      const rootBlock = appCss.match(/:root\s*\{([\s\S]*?)\n\}/);
      const lightBlock = appCss.match(/\.theme-light\s*\{([\s\S]*?)\n\}/);
      assert.ok(rootBlock && lightBlock, 'Deben existir los bloques :root y .theme-light en app.css');

      const rootVars = extractCssVars(rootBlock[1]);
      const lightVars = extractCssVars(lightBlock[1]);

      for (const lightVar of lightVars) {
        assert.ok(
          rootVars.has(lightVar),
          `Variable ${lightVar} definida en .theme-light no existe en :root`
        );
      }

      // Todas las variables de tema salvo --spectrum (compartida) deben tener su contraparte en .theme-light
      for (const darkVar of rootVars) {
        if (darkVar === '--spectrum') continue;
        assert.ok(
          lightVars.has(darkVar),
          `Variable de tema ${darkVar} definida en :root falta en .theme-light`
        );
      }

      assert.match(rootBlock[1], /color-scheme:\s*dark/);
      assert.match(lightBlock[1], /color-scheme:\s*light/);
      assert.match(appCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    });
  });

  describe('Higiene de TypeScript y build de producción (Vite)', () => {
    it('el código fuente en src/ mantiene tipado estricto sin any explícito, @ts-ignore ni console.log residuales', () => {
      const walk = (dir: string): string[] =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
          const full = path.join(dir, ent.name);
          return ent.isDirectory() ? walk(full) : full.endsWith('.ts') ? [full] : [];
        });

      const srcFiles = walk(path.join(ROOT_DIR, 'src'));
      assert.ok(srcFiles.length >= 18);

      for (const file of srcFiles) {
        const content = fs.readFileSync(file, 'utf8');
        const rel = path.relative(ROOT_DIR, file);
        assert.doesNotMatch(content, /@ts-ignore|@ts-expect-error/, `Supresión TS prohibida en ${rel}`);
        assert.doesNotMatch(content, /:\s*any\b|\bas\s+any\b/, `Uso de any explícito en ${rel}`);
        assert.doesNotMatch(content, /\bconsole\.log\s*\(/, `console.log residual en ${rel}`);
      }
    });

    it('pasa verificación estricta de tipos (tsc --noEmit) tanto en src como en tests', () => {
      const tscBin = path.join(ROOT_DIR, 'node_modules/.bin/tsc');
      execFileSync(tscBin, ['--noEmit'], { cwd: ROOT_DIR, stdio: 'pipe' });
      execFileSync(tscBin, ['--noEmit', '-p', 'tsconfig.test.json'], {
        cwd: ROOT_DIR,
        stdio: 'pipe',
      });
    });

    it('compila limpiamente el bundle estático de producción con Vite en memoria y rutas relativas', async () => {
      const result = await viteBuild({
        root: ROOT_DIR,
        logLevel: 'silent',
        build: { write: false },
      });

      const outputs = Array.isArray(result) ? result : [result];
      const files = outputs.flatMap((o) => ('output' in o ? o.output : []));

      const jsChunks = files.filter(
        (f): f is Extract<(typeof files)[number], { type: 'chunk' }> =>
          f.type === 'chunk' && f.fileName.endsWith('.js')
      );
      const cssAssets = files.filter((f) => f.type === 'asset' && f.fileName.endsWith('.css'));
      const fontAssets = files.filter((f) => f.type === 'asset' && f.fileName.endsWith('.woff2'));

      assert.ok(jsChunks.length >= 1, 'El build debe producir al menos un chunk JS principal');
      assert.ok(cssAssets.length >= 1, 'El build debe empaquetar la hoja de estilos CSS');
      assert.ok(fontAssets.length >= 2, 'El build debe incluir las fuentes Geist woff2');

      // Presupuesto saludable de tamaño (< 150 KB JS sin comprimir)
      const totalJsBytes = jsChunks.reduce((acc, c) => acc + Buffer.byteLength(c.code, 'utf8'), 0);
      assert.ok(
        totalJsBytes < 150 * 1024,
        `El bundle JS excede el presupuesto de 150 KB (${totalJsBytes} bytes)`
      );
    });
  });
});
