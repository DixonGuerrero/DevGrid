import {
  OVERALL_GRID_ROWS,
  OVERALL_SLANT_SPAN,
  SKILL_GRID_ROWS,
  SKILL_SLANT_SPAN,
  animateNumber,
  clampPercentage,
  ensureVibrantOnBlack,
  escapeHtml,
  renderRampGrid,
  renderSpectrumGrid,
} from '../shared/blockGrid';
import type { RevealController } from '../shared/reveal';
import { SENIORITY_TIERS, resolveOverallSummary, resolveSeniorityTier } from './seniority';
import { SKILLS_DATA } from './skills.data';
import type { SkillItem, SkillsConfig } from './types';

function renderSkillIcon(skill: SkillItem, safeName: string): string {
  const fallbackAttr = skill.fallbackIconUrl
    ? ` data-fallback="${escapeHtml(skill.fallbackIconUrl)}"`
    : '';
  const invertClass = skill.invertOnDark ? ' logo-invert-dark' : '';

  if (skill.lightIconUrl) {
    return `
      <img class="logo logo-dark" src="${escapeHtml(skill.iconUrl)}"${fallbackAttr} alt="${safeName}" width="20" height="20" loading="lazy" />
      <img class="logo logo-light" src="${escapeHtml(skill.lightIconUrl)}"${fallbackAttr} alt="${safeName}" width="20" height="20" loading="lazy" />
    `;
  }
  return `<img class="logo${invertClass}" src="${escapeHtml(skill.iconUrl)}"${fallbackAttr} alt="${safeName}" width="20" height="20" loading="lazy" />`;
}

function renderSkillRow(skill: SkillItem): string {
  const pct = clampPercentage(skill.level);
  const metaLabel = skill.detail ?? resolveSeniorityTier(pct);
  const darkColor = ensureVibrantOnBlack(skill.color);
  const lightColor = skill.lightColor ?? skill.color;
  const safeName = escapeHtml(skill.name);

  return `
    <div class="row" data-reveal style="--ramp-color-dark:${darkColor};--ramp-color-light:${lightColor}">
      <span class="name">
        ${renderSkillIcon(skill, safeName)}
        <span class="tech-title">${safeName}</span>
        <small class="tech-tier">${escapeHtml(metaLabel)}</small>
      </span>
      <span class="v">${pct}%</span>
      <div
        class="spectrum-scroll row-grid-wrap"
        role="progressbar"
        aria-label="${safeName}: ${pct}% (${escapeHtml(metaLabel)})"
        aria-valuenow="${pct}"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="spectrum-grid skill-grid" style="--grid-rows:${SKILL_GRID_ROWS}" aria-hidden="true">
          ${renderRampGrid({
            pct,
            rows: SKILL_GRID_ROWS,
            slantSpan: SKILL_SLANT_SPAN,
            baseDelayMs: 40,
            colStepMs: 14,
          })}
        </div>
      </div>
    </div>
  `;
}

function buildStackMarkup(config: SkillsConfig): string {
  const overall = resolveOverallSummary(config);
  const sortedSkills = [...config.skills].sort((a, b) => b.level - a.level);

  const tiersMarkup = SENIORITY_TIERS.map((tier) => {
    const activeClass = tier === overall.tier ? ' is-active' : '';
    return `<span class="tier-item${activeClass}">${escapeHtml(tier)}</span>`;
  }).join('');

  return `
    <div class="hero" data-reveal>
      <h1>${escapeHtml(config.titlePrefix)} <span class="hero-accent">${escapeHtml(config.titleAccent)}</span></h1>
      <p class="hero-sub">${escapeHtml(config.handle)} &middot; ${escapeHtml(config.subtitle)}</p>
    </div>

    <div class="overall" id="stackOverallBlock" data-reveal aria-label="Nivel general">
      <div class="overall-head">
        <div>
          <span class="overall-eyebrow">Nivel general</span>
          <strong class="overall-tier">${escapeHtml(overall.tier)}</strong>
        </div>
        <span id="stackOverallScore" class="overall-score">${overall.level}%</span>
      </div>

      <div
        class="spectrum-scroll"
        role="progressbar"
        aria-label="Nivel general: ${escapeHtml(overall.tier)} (${overall.level}%)"
        aria-valuenow="${overall.level}"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="spectrum-grid" style="--grid-rows:${OVERALL_GRID_ROWS}" aria-hidden="true">
          ${renderSpectrumGrid({
            pct: overall.level,
            rows: OVERALL_GRID_ROWS,
            slantSpan: OVERALL_SLANT_SPAN,
            baseDelayMs: 60,
          })}
        </div>
      </div>

      <div class="tiers" aria-hidden="true">
        ${tiersMarkup}
      </div>
    </div>

    <div class="sec" aria-label="Conocimientos por tecnología">
      <h2 class="sec-head" data-reveal>
        <span>${escapeHtml(config.sectionTitle ?? 'Tecnologías')}</span>
        <em>${escapeHtml(config.sectionMeta ?? `${sortedSkills.length} tecnologías`)}</em>
      </h2>
      <div class="rows">
        ${sortedSkills.map(renderSkillRow).join('')}
      </div>
    </div>
  `;
}

export function mountStackSection(
  container: HTMLElement,
  reveal: RevealController,
  config: SkillsConfig = SKILLS_DATA
): void {
  const overall = resolveOverallSummary(config);
  container.innerHTML = buildStackMarkup(config);

  // Fallback seguro a monograma SVG si falla algún icono externo de CDN
  container.querySelectorAll<HTMLImageElement>('img.logo[data-fallback]').forEach((img) => {
    img.addEventListener('error', () => {
      const fb = img.dataset.fallback;
      if (!fb || img.src === fb) return;
      img.classList.remove('logo-invert-dark');
      img.src = fb;
    });
  });

  const overallBlock = container.querySelector<HTMLElement>('#stackOverallBlock');
  const overallScore = container.querySelector<HTMLElement>('#stackOverallScore');

  container.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
    if (el === overallBlock) {
      reveal.observe(el, () => {
        animateNumber(overallScore, overall.level, '%', 760);
      });
    } else {
      reveal.observe(el);
    }
  });
}
