import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildInitialsAvatarDataUri } from '../src/github/api';
import { initGitHubSection } from '../src/github/section';
import { buildMonogramDataUri, resolveProfileToSkillsConfig } from '../src/profile/catalog';
import { decodeProfileParam, encodeProfileParam } from '../src/profile/codec';
import { initProfileModal } from '../src/profile/modal';
import { parseProfileMarkdown, sanitizeGitHubHandle } from '../src/profile/parser';
import { clearSavedProfile, loadSavedProfile, saveProfile } from '../src/profile/storage';
import { escapeHtml } from '../src/shared/blockGrid';
import { createScrollReveal } from '../src/shared/reveal';
import { mountStackSection } from '../src/skills/section';
import type { SkillsConfig } from '../src/skills/types';
import { installDomEnv } from './helpers/dom';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function toBase64UrlRaw(str: string): string {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

describe('Seguridad del proyecto DevGrid', () => {
  describe('Escapado HTML y prevención de XSS', () => {
    it('escapeHtml neutraliza todos los caracteres peligrosos en contextos HTML y atributos', () => {
      const payload = `<script>alert("xss")</script><img src=x onerror='alert(1)&boom'>`;
      const escaped = escapeHtml(payload);

      assert.ok(!escaped.includes('<'));
      assert.ok(!escaped.includes('>'));
      assert.ok(!escaped.includes('"'));
      assert.ok(!escaped.includes("'"));
      assert.equal(
        escaped,
        '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&lt;img src=x onerror=&#39;alert(1)&amp;boom&#39;&gt;'
      );
    });

    it('buildMonogramDataUri y buildInitialsAvatarDataUri bloquean inyección SVG en nombres y colores', () => {
      const maliciousSvgUri = buildMonogramDataUri(
        '<script>alert(1)</script>',
        'red" onload="alert(1)'
      );
      const decodedSvg = decodeURIComponent(maliciousSvgUri.split(',')[1] ?? '');
      assert.ok(!decodedSvg.includes('<script'), 'No debe permitir tags <script> dentro del SVG');
      assert.ok(!decodedSvg.includes('onload='), 'No debe permitir atributos inyectados por color');
      assert.ok(decodedSvg.includes('stroke="#ffffff"'), 'Color inválido debe caer a #ffffff');

      const avatarUri = buildInitialsAvatarDataUri('"><svg/onload=alert(1)>');
      const decodedAvatar = decodeURIComponent(avatarUri.split(',')[1] ?? '');
      assert.ok(!decodedAvatar.includes('onload='));
      assert.ok(!decodedAvatar.includes('<svg/'));
    });

    it('mountStackSection neutraliza XSS en handle, subtítulo, nombres de tecnologías y colores CSS', () => {
      const env = installDomEnv({ reducedMotion: true });
      try {
        const container = env.document.createElement('section');
        const maliciousConfig: SkillsConfig = {
          handle: '@evil"><script>alert(1)</script>',
          titlePrefix: '<img src=x onerror=alert(2)>',
          titleAccent: 'Stack"><svg onload=alert(3)>',
          subtitle: 'Dev</p><script>alert(4)</script>',
          skills: [
            {
              id: 'xss',
              name: '<img src=x onerror=alert(5)>',
              level: 80,
              color: '#ff0000;background:url(javascript:alert(6))" onclick="alert(7)',
              lightColor: '"><script>alert(8)</script>',
              iconUrl: 'https://example.com/icon.svg" onerror="alert(9)',
              fallbackIconUrl: 'data:image/svg+xml," onload="alert(10)',
            },
          ],
        };

        mountStackSection(
          container as unknown as HTMLElement,
          createScrollReveal({ immediate: true }),
          maliciousConfig
        );

        const scripts = container.querySelectorAll('script');
        assert.equal(scripts.length, 0, 'Ningún <script> debe existir en el árbol DOM renderizado');

        const row = container.querySelector('.row');
        assert.ok(row);
        const styleAttr = row.getAttribute('style') ?? '';
        assert.equal(
          styleAttr,
          '--ramp-color-dark:#ffffff;--ramp-color-light:#ffffff',
          'Colores maliciosos deben normalizarse a #ffffff seguro'
        );

        const allElements = container.querySelectorAll('*');
        for (const el of allElements) {
          assert.equal(el.getAttribute('onclick'), null);
          assert.equal(el.getAttribute('onload'), null);
          assert.equal(el.getAttribute('onerror'), null);
        }
      } finally {
        env.cleanup();
      }
    });
  });

  describe('Sanitización de handles de GitHub y parámetros de red', () => {
    it('sanitizeGitHubHandle rechaza XSS, path traversal, protocolos y guiones inválidos', () => {
      const invalidInputs = [
        '<script>alert(1)</script>',
        '../../etc/passwd',
        'javascript:alert(1)',
        '-leading-hyphen',
        'trailing-hyphen-',
        'a'.repeat(40), // GitHub permite máx. 39 caracteres
        'user"onclick="alert(1)',
        '   ',
        '@',
      ];

      for (const bad of invalidInputs) {
        assert.equal(
          sanitizeGitHubHandle(bad),
          '',
          `Debió rechazar handle malicioso o inválido: ${bad}`
        );
      }
    });

    it('sanitizeGitHubHandle extrae limpiamente el usuario desde URLs de GitHub o menciones @', () => {
      assert.equal(sanitizeGitHubHandle('@DixonGuerrero'), 'DixonGuerrero');
      assert.equal(
        sanitizeGitHubHandle('https://github.com/DixonGuerrero?tab=repositories'),
        'DixonGuerrero'
      );
      assert.equal(
        sanitizeGitHubHandle('https://www.github.com/octo-cat/repo#readme'),
        'octo-cat'
      );
      assert.equal(sanitizeGitHubHandle('[DixonGuerrero](https://github.com/DixonGuerrero)'), 'DixonGuerrero');
    });

    it('initGitHubSection rechaza avatar_url con protocolo javascript: y escapa el snippet iframe embed', async () => {
      const env = installDomEnv({
        href: 'https://dixonguerrero.github.io/DevGrid/#" onload="alert(1)',
        reducedMotion: true,
      });
      const prevFetch = globalThis.fetch;

      try {
        // Configurar elementos globales esperados por initGitHubSection
        const tooltip = env.document.createElement('div');
        tooltip.id = 'floatingTooltip';
        const tooltipText = env.document.createElement('span');
        tooltipText.id = 'tooltipText';
        tooltip.appendChild(tooltipText);
        env.document.body.appendChild(tooltip);

        globalThis.fetch = (async (input: string | URL | Request) => {
          const url = String(input);
          if (url.includes('api.github.com/users/')) {
            return new Response(
              JSON.stringify({
                login: 'octocat',
                name: 'Octocat',
                avatar_url: 'javascript:alert(document.cookie)',
                public_repos: 5,
                created_at: '2020-01-01T00:00:00Z',
              }),
              { status: 200 }
            );
          }
          return new Response(
            JSON.stringify({
              contributions: [{ date: '2026-12-26', count: 2, level: 2 }],
              total: { last: 2 },
            }),
            { status: 200 }
          );
        }) as typeof fetch;

        const section = env.document.createElement('section');
        env.document.body.appendChild(section);

        initGitHubSection(section as unknown as HTMLElement, {
          initialUser: 'octocat"><script>alert(1)</script>',
          initialYear: 'last',
          isEmbed: false,
          sectionParam: null,
          getThemeName: () => 'dark',
          onSyncUrl: () => {},
          showToast: () => {},
          reveal: createScrollReveal({ immediate: true }),
        });

        await new Promise((r) => setTimeout(r, 20));

        const avatar = section.querySelector('#userAvatar');
        assert.ok(avatar);
        assert.ok(
          !avatar.src.toLowerCase().startsWith('javascript:'),
          'Nunca debe asignar un avatar_url con protocolo javascript:'
        );

        const copyEmbedBtn = section.querySelector('#copyEmbedBtn');
        assert.ok(copyEmbedBtn);
        copyEmbedBtn.click();
        await new Promise((r) => setTimeout(r, 10));

        assert.equal(env.clipboardWrites.length, 1);
        const snippet = env.clipboardWrites[0];
        assert.ok(!snippet.includes('<script>'), 'El snippet iframe no debe contener <script> sin escapar');
        assert.ok(!snippet.includes('onload="alert(1)"'), 'El hash de la URL no debe filtrarse al src del iframe');
        assert.ok(
          snippet.includes('src="https://dixonguerrero.github.io/DevGrid/?'),
          `El src del iframe debe limpiar el #hash antes de añadir ?params. Obtenido: ${snippet}`
        );
      } finally {
        globalThis.fetch = prevFetch;
        env.cleanup();
      }
    });
  });

  describe('Validación defensiva de entradas (?p=, Markdown, localStorage y archivos)', () => {
    it('decodeProfileParam rechaza payloads gigantes, caracteres no-Base64URL, JSON corrupto y prototype pollution', () => {
      assert.equal(decodeProfileParam(null), null);
      assert.equal(decodeProfileParam(''), null);
      assert.equal(decodeProfileParam('a'.repeat(3201)), null, 'Debe rechazar > 3200 chars');
      assert.equal(decodeProfileParam('abc+def/==='), null, 'Debe rechazar Base64 no-URL');
      assert.equal(decodeProfileParam('bnVsbA'), null, 'JSON "null" debe devolver null');
      assert.equal(decodeProfileParam(toBase64UrlRaw('12345')), null);
      assert.equal(decodeProfileParam(toBase64UrlRaw('{"k":[]}')), null, 'Sin skills válidas -> null');

      // Intento de prototype pollution + tier falso + niveles fuera de límite + handle XSS
      const maliciousPayload = toBase64UrlRaw(
        '{"__proto__":{"polluted":true},"u":"<svg/onload=alert(1)>","s":"   ","o":"Principal Hacker","k":[["Java",9999],["",-10],["Docker",-45],[123,"bad"]]}'
      );
      const decoded = decodeProfileParam(maliciousPayload);
      assert.equal(({} as Record<string, unknown>).polluted, undefined, 'No debe contaminar Object.prototype');
      assert.ok(decoded);
      assert.equal(decoded.user, '');
      assert.equal(decoded.subtitle, 'Software Developer');
      assert.equal(decoded.overallTier, undefined);
      assert.deepEqual(decoded.skills, [
        { name: 'Java', level: 100 },
        { name: 'Docker', level: 0 },
      ]);
    });

    it('encodeProfileParam y parseProfileMarkdown aplican límites máximos (20 skills, 40 chars nombre, 120 subtítulo)', () => {
      const manyLines = Array.from({ length: 35 }, (_, i) => `- Tech${i}_${'X'.repeat(60)}: ${i * 5}`);
      const md = `# DevGrid Profile\nsubtitle: ${'S'.repeat(250)}\n## Stack\n${manyLines.join('\n')}`;

      const parsed = parseProfileMarkdown(md);
      assert.equal(parsed.ok, true);
      if (parsed.ok) {
        assert.equal(parsed.profile.skills.length, 20);
        assert.equal(parsed.profile.subtitle.length, 120);
        for (const sk of parsed.profile.skills) {
          assert.ok(sk.name.length <= 40);
          assert.ok(sk.level >= 0 && sk.level <= 100);
        }

        const reDecoded = decodeProfileParam(encodeProfileParam(parsed.profile));
        assert.ok(reDecoded);
        assert.equal(reDecoded.skills.length, 20);
      }
    });

    it('storage maneja sin crashear JSON corrupto y bloqueos SecurityError de localStorage (iframes)', () => {
      const env = installDomEnv();
      try {
        env.localStorage.setItem('devgrid:profile:v1', '{corrupt-json');
        assert.equal(loadSavedProfile(), null);

        env.localStorage.setItem(
          'devgrid:profile:v1',
          JSON.stringify({
            user: 'https://evil.example/<script>',
            subtitle: 'Ok',
            overallTier: 'InvalidTier',
            skills: [{ name: 'Rust', level: 150 }],
          })
        );
        const sanitized = loadSavedProfile();
        assert.ok(sanitized);
        assert.equal(sanitized.user, '');
        assert.equal(sanitized.overallTier, undefined);
        assert.equal(sanitized.skills[0].level, 100);

        // Simular SecurityError en iframe sandboxed sin allow-same-origin
        env.localStorage.throwOnAccess = true;
        assert.equal(loadSavedProfile(), null);
        assert.equal(
          saveProfile({ user: 'octocat', subtitle: 'Dev', skills: [{ name: 'Go', level: 50 }] }),
          false
        );
        assert.doesNotThrow(() => clearSavedProfile());
      } finally {
        env.cleanup();
      }
    });

    it('initProfileModal bloquea archivos > 256 KB y limpia el #hash al generar enlaces compartibles', async () => {
      const env = installDomEnv({
        href: 'https://dixonguerrero.github.io/DevGrid/#stackSection',
      });
      try {
        const dialog = env.document.createElement('dialog');
        env.document.body.appendChild(dialog);
        const toasts: string[] = [];

        const modal = initProfileModal({
          dialog: dialog as unknown as HTMLDialogElement,
          getCurrentProfile: () => ({
            user: 'DixonGuerrero',
            subtitle: 'Backend Dev',
            skills: [{ name: 'Java', level: 50 }],
          }),
          getProfileSource: () => 'local',
          hasSavedLocalProfile: () => true,
          getThemeName: () => 'dark',
          onApplyProfile: () => {},
          onResetToDemo: () => {},
          showToast: (m) => toasts.push(m),
        });

        modal.open();

        // 1. Archivo mayor a 256 KB debe ser rechazado con toast
        const dropZone = dialog.querySelector('#pmDropZone');
        assert.ok(dropZone);
        const oversizedFile = new File([new Uint8Array(260 * 1024)], 'huge.md', {
          type: 'text/markdown',
        });
        const dropEv = new (await import('./helpers/dom')).FakeEvent('drop', {
          dataTransfer: { files: [oversizedFile] },
        });
        dropZone.dispatchEvent(dropEv);
        assert.ok(
          toasts.some((t) => t.includes('256 KB')),
          'Debe rechazar archivos mayores de 256 KB'
        );

        // 2. Enlace compartible no debe incluir #stackSection antes de ?p=
        const shareBtn = dialog.querySelector('#pmShareBtn');
        assert.ok(shareBtn);
        shareBtn.click();
        await new Promise((r) => setTimeout(r, 10));

        assert.equal(env.clipboardWrites.length, 1);
        const sharedUrl = new URL(env.clipboardWrites[0]);
        assert.equal(sharedUrl.hash, '');
        assert.ok(sharedUrl.searchParams.get('p'));
        assert.equal(sharedUrl.searchParams.get('user'), 'DixonGuerrero');
      } finally {
        env.cleanup();
      }
    });
  });

  describe('Seguridad estática en enlaces externos y código fuente', () => {
    it('todos los enlaces target="_blank" en index.html y plantillas incluyen rel="noopener noreferrer"', () => {
      const filesToScan = [
        path.join(ROOT_DIR, 'index.html'),
        path.join(ROOT_DIR, 'src/github/section.ts'),
      ];

      for (const file of filesToScan) {
        const content = fs.readFileSync(file, 'utf8');
        const targetBlanks = content.match(/<a\b[^>]*target="_blank"[^>]*>/g) ?? [];
        assert.ok(targetBlanks.length > 0, `Se esperaban enlaces externos en ${path.basename(file)}`);
        for (const tag of targetBlanks) {
          assert.match(
            tag,
            /rel="noopener noreferrer"/,
            `Enlace target="_blank" sin rel="noopener noreferrer" en ${path.basename(file)}: ${tag}`
          );
        }
      }
    });

    it('el código fuente en src/ no utiliza eval, new Function ni document.write', () => {
      const walk = (dir: string): string[] =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
          const full = path.join(dir, ent.name);
          return ent.isDirectory() ? walk(full) : full.endsWith('.ts') ? [full] : [];
        });

      for (const file of walk(path.join(ROOT_DIR, 'src'))) {
        const src = fs.readFileSync(file, 'utf8');
        assert.doesNotMatch(src, /\beval\s*\(/, `Uso prohibido de eval() en ${file}`);
        assert.doesNotMatch(src, /\bnew\s+Function\s*\(/, `Uso prohibido de new Function en ${file}`);
        assert.doesNotMatch(src, /\bdocument\.write\s*\(/, `Uso prohibido de document.write en ${file}`);
      }
    });
  });
});
