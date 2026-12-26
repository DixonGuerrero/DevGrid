import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildMonogramDataUri,
  extractUserProfileFromConfig,
  resolveProfileToSkillsConfig,
  resolveSkillItem,
} from '../src/profile/catalog';
import { decodeProfileParam, encodeProfileParam } from '../src/profile/codec';
import { parseProfileMarkdown, serializeProfileToMarkdown } from '../src/profile/parser';
import { AI_PROFILE_PROMPT } from '../src/profile/prompt';
import type { UserProfileData } from '../src/profile/types';
import { SPECTRUM_STOPS } from '../src/shared/blockGrid';
import { REGULARITY_TIERS } from '../src/github/stats';
import { SENIORITY_TIERS } from '../src/skills/seniority';
import { SKILLS_DATA } from '../src/skills/skills.data';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

describe('Integridad del proyecto DevGrid', () => {
  describe('SKILLS_DATA y assets locales', () => {
    it('mantiene una estructura válida, IDs únicos, colores hex e iconos resolubles', () => {
      assert.ok(SKILLS_DATA.handle.startsWith('@'), 'El handle por defecto debe iniciar con @');
      assert.ok(SKILLS_DATA.subtitle.trim().length > 0, 'El subtítulo no puede estar vacío');
      assert.ok(SKILLS_DATA.skills.length >= 6, 'Debe contener al menos 6 tecnologías base');

      const seenIds = new Set<string>();
      const seenNames = new Set<string>();

      for (const skill of SKILLS_DATA.skills) {
        assert.ok(skill.id && /^[a-z0-9-]+$/.test(skill.id), `ID inválido: ${skill.id}`);
        assert.ok(!seenIds.has(skill.id), `ID duplicado en SKILLS_DATA: ${skill.id}`);
        seenIds.add(skill.id);

        const normName = skill.name.trim().toLowerCase();
        assert.ok(!seenNames.has(normName), `Nombre duplicado en SKILLS_DATA: ${skill.name}`);
        seenNames.add(normName);

        assert.ok(
          Number.isInteger(skill.level) && skill.level >= 0 && skill.level <= 100,
          `Nivel fuera de rango [0, 100] en ${skill.name}: ${skill.level}`
        );
        assert.match(skill.color, HEX_COLOR_RE, `Color dark inválido en ${skill.name}`);
        if (skill.lightColor) {
          assert.match(skill.lightColor, HEX_COLOR_RE, `Color light inválido en ${skill.name}`);
        }

        assert.ok(
          skill.iconUrl.startsWith('file://') ||
            skill.iconUrl.startsWith('data:image/svg+xml;utf8,') ||
            skill.iconUrl.startsWith('/'),
          `iconUrl inesperado en ${skill.name}: ${skill.iconUrl}`
        );

        if (skill.iconUrl.startsWith('data:image/svg+xml;utf8,')) {
          const decodedSvg = decodeURIComponent(skill.iconUrl.split(',')[1] ?? '');
          assert.ok(decodedSvg.includes('<svg'), `Data URI SVG corrupto en ${skill.name}`);
        }
      }
    });

    it('provee iconos duales Dark/Light para AWS y MySQL con contraste adaptado', () => {
      const aws = SKILLS_DATA.skills.find((s) => s.id === 'aws');
      const mysql = SKILLS_DATA.skills.find((s) => s.id === 'mysql');

      assert.ok(aws && aws.lightIconUrl, 'AWS debe incluir lightIconUrl');
      assert.ok(mysql && mysql.lightIconUrl, 'MySQL debe incluir lightIconUrl');

      const awsDarkDecoded = decodeURIComponent(aws.iconUrl.split(',')[1] ?? '');
      assert.ok(
        !awsDarkDecoded.toLowerCase().includes('#252f3e'),
        'El icono Dark de AWS debe aclarar el trazo #252f3e para fondo #000000'
      );
    });
  });

  describe('Catálogo de tecnologías (TECH_CATALOG)', () => {
    it('sincroniza las 11 tecnologías locales con SKILLS_DATA conservando sus iconos empaquetados', () => {
      for (const baseSkill of SKILLS_DATA.skills) {
        const resolved = resolveSkillItem({ name: baseSkill.name, level: 77 });
        assert.equal(resolved.id, baseSkill.id);
        assert.equal(resolved.iconUrl, baseSkill.iconUrl);
        assert.equal(resolved.lightIconUrl, baseSkill.lightIconUrl);
        assert.equal(resolved.level, 77);
      }
    });

    it('no tiene colisiones de alias ni colores inválidos en el catálogo extendido', () => {
      const catalogSrc = fs.readFileSync(
        path.join(ROOT_DIR, 'src/profile/catalog.ts'),
        'utf8'
      );
      const arrayBlock = catalogSrc.match(
        /const TECH_CATALOG:\s*readonly TechCatalogEntry\[\]\s*=\s*\[([\s\S]*?)\];/
      );
      assert.ok(arrayBlock, 'No se pudo localizar TECH_CATALOG en catalog.ts');

      const entryRe =
        /\{\s*id:\s*'([^']+)',\s*name:\s*'([^']+)',\s*aliases:\s*\[([^\]]*)\],\s*color:\s*'([^']+)'(?:,\s*lightColor:\s*'([^']+)')?(?:,\s*deviconPath:\s*'([^']+)')?/g;

      const seenIds = new Set<string>();
      const seenKeys = new Map<string, string>();
      let count = 0;

      const norm = (s: string) =>
        s
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, ' ');

      let m: RegExpExecArray | null;
      while ((m = entryRe.exec(arrayBlock[1])) !== null) {
        count++;
        const [, id, name, aliasesRaw, color, lightColor, deviconPath] = m;

        assert.ok(!seenIds.has(id), `ID duplicado en TECH_CATALOG: ${id}`);
        seenIds.add(id);

        assert.match(color, HEX_COLOR_RE, `Color inválido en ${id}: ${color}`);
        if (lightColor) {
          assert.match(lightColor, HEX_COLOR_RE, `lightColor inválido en ${id}: ${lightColor}`);
        }
        if (deviconPath) {
          assert.match(
            deviconPath,
            /^[a-z0-9]+\/[a-z0-9-]+\.svg$/,
            `deviconPath mal formado en ${id}: ${deviconPath}`
          );
        }

        const aliases = [...aliasesRaw.matchAll(/'([^']+)'/g)].map((a) => a[1]);
        for (const key of new Set([norm(id), norm(name), ...aliases.map(norm)])) {
          const prevOwner = seenKeys.get(key);
          assert.ok(
            !prevOwner || prevOwner === id,
            `Colisión de clave/alias "${key}" entre "${prevOwner}" y "${id}"`
          );
          seenKeys.set(key, id);
        }
      }

      assert.ok(count >= 75, `TECH_CATALOG debe mantener >= 75 tecnologías (encontradas: ${count})`);
    });

    it('genera monogramas SVG válidos para tecnologías fuera del catálogo', () => {
      const uri = buildMonogramDataUri(' Elixir / Phoenix ', '#A855F7');
      assert.ok(uri.startsWith('data:image/svg+xml;utf8,'));
      const svg = decodeURIComponent(uri.slice('data:image/svg+xml;utf8,'.length));
      assert.ok(svg.includes('>EP</text>'));
      assert.ok(svg.includes('stroke="#A855F7"'));
    });
  });

  describe('Integridad de round-trip (Markdown y Base64URL)', () => {
    it('preserva intacto el perfil por defecto al serializar y re-parsear Markdown', () => {
      const extracted = extractUserProfileFromConfig(SKILLS_DATA);
      const md = serializeProfileToMarkdown(extracted);
      const parsed = parseProfileMarkdown(md);

      assert.equal(parsed.ok, true);
      if (parsed.ok) {
        assert.deepEqual(parsed.profile, extracted);
      }
    });

    it('preserva perfiles con tecnologías críticas (GitHub, T-SQL, C#, C++, docker-compose) en round-trip Markdown', () => {
      const trickyProfile: UserProfileData = {
        user: 'DixonGuerrero',
        subtitle: 'Backend & DevOps · C# / T-SQL / Cloud',
        overallTier: 'Semi Senior',
        skills: [
          { name: 'GitHub', level: 82 },
          { name: 'T-SQL', level: 68 },
          { name: 'C#', level: 74 },
          { name: 'C++', level: 55 },
          { name: 'docker-compose', level: 61 },
        ],
      };

      const md = serializeProfileToMarkdown(trickyProfile);
      const parsed = parseProfileMarkdown(md);

      assert.equal(parsed.ok, true);
      if (parsed.ok) {
        assert.equal(parsed.profile.user, 'DixonGuerrero');
        assert.equal(parsed.profile.overallTier, 'Semi Senior');
        assert.deepEqual(parsed.profile.skills, trickyProfile.skills);
      }
    });

    it('preserva caracteres Unicode (acentos, ñ, símbolos) en round-trip Base64URL (?p=)', () => {
      const unicodeProfile: UserProfileData = {
        user: 'dev-latam',
        subtitle: 'Diseño de Sistemas & Arquitectura en Producción · +5 años',
        overallTier: 'Senior',
        skills: [
          { name: 'C#', level: 90 },
          { name: 'Node.js', level: 88 },
          { name: 'PostgreSQL', level: 85 },
        ],
      };

      const encoded = encodeProfileParam(unicodeProfile);
      assert.match(encoded, /^[A-Za-z0-9_-]+$/, 'Debe ser Base64URL puro sin +, / ni =');

      const decoded = decodeProfileParam(encoded);
      assert.deepEqual(decoded, unicodeProfile);
    });

    it('el ejemplo incluido en AI_PROFILE_PROMPT es 100% parseable por parseProfileMarkdown', () => {
      const parsed = parseProfileMarkdown(AI_PROFILE_PROMPT);
      assert.equal(parsed.ok, true);
      if (parsed.ok) {
        assert.ok(parsed.profile.skills.length >= 5);
        const config = resolveProfileToSkillsConfig(parsed.profile);
        assert.equal(config.skills.length, parsed.profile.skills.length);
      }
    });
  });

  describe('Integridad de constantes, HTML y archivos de configuración', () => {
    it('mantiene escalas ordenadas en SPECTRUM_STOPS, SENIORITY_TIERS y REGULARITY_TIERS', () => {
      assert.equal(SPECTRUM_STOPS[0].pos, 0);
      assert.equal(SPECTRUM_STOPS[SPECTRUM_STOPS.length - 1].pos, 1);
      for (let i = 1; i < SPECTRUM_STOPS.length; i++) {
        assert.ok(SPECTRUM_STOPS[i].pos > SPECTRUM_STOPS[i - 1].pos);
      }

      assert.deepEqual(SENIORITY_TIERS, ['Junior', 'Mid', 'Semi Senior', 'Senior']);
      assert.deepEqual(
        REGULARITY_TIERS.map((t) => t.grade),
        ['D', 'C', 'B', 'A', 'S']
      );
      for (let i = 1; i < REGULARITY_TIERS.length; i++) {
        assert.ok(REGULARITY_TIERS[i].min > REGULARITY_TIERS[i - 1].min);
      }
    });

    it('verifica que index.html contenga todos los puntos de montaje requeridos por main.ts y secciones', () => {
      const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
      const requiredIds = [
        'currentYear',
        'profileModalBtn',
        'profileModalDot',
        'profileModalBtnLabel',
        'themeToggleBtn',
        'sunIcon',
        'moonIcon',
        'sharedProfileBanner',
        'sharedProfileText',
        'sharedCreateBtn',
        'sharedBackBtn',
        'stackSection',
        'githubSection',
        'footerYear',
        'footerHandle',
        'footerProfileBtn',
        'footerProfileBtnLabel',
        'floatingTooltip',
        'tooltipText',
        'tooltipArrow',
        'toastNotification',
        'toastMessage',
        'profileModal',
      ];

      for (const id of requiredIds) {
        assert.match(
          html,
          new RegExp(`id="${id}"`),
          `Falta el elemento #${id} en index.html`
        );
      }
    });

    it('verifica que existan los assets estáticos referenciados (favicon y fuentes Geist)', () => {
      assert.ok(fs.existsSync(path.join(ROOT_DIR, 'public/favicon.svg')));
      assert.ok(
        fs.existsSync(
          path.join(ROOT_DIR, 'node_modules/geist/dist/fonts/geist-pixel/GeistPixel-Square.woff2')
        ) ||
          fs.existsSync(
            path.join(ROOT_DIR, 'node_modules/geist/fonts/geist-pixel/GeistPixel-Square.woff2')
          ),
        'Fuente GeistPixel-Square.woff2 debe existir en node_modules/geist'
      );
      assert.ok(
        fs.existsSync(
          path.join(ROOT_DIR, 'node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2')
        ) ||
          fs.existsSync(
            path.join(ROOT_DIR, 'node_modules/geist/fonts/geist-sans/Geist-Variable.woff2')
          ),
        'Fuente Geist-Variable.woff2 debe existir en node_modules/geist'
      );
    });
  });
});
