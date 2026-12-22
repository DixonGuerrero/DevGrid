import './fonts.css';
import './skills.css';

import {
  SENIORITY_TIERS,
  clampPercentage,
  ensureVibrantOnBlack,
  interpolateSpectrumColor,
  resolveOverallSummary,
  resolveSeniorityTier,
} from './level';
import { SKILLS_DATA } from './skills.data';
import type { SkillItem, SkillsConfig } from './types';

const GRID_ROWS = 8;
const GRID_COLS = 52;

function renderOverallGrid(pct: number): string {
  const totalBlocks = GRID_ROWS * GRID_COLS;
  const filledBlocks = Math.round((clampPercentage(pct) / 100) * totalBlocks);
  const lastFilledCol = filledBlocks > 0 ? Math.floor((filledBlocks - 1) / GRID_ROWS) : 0;

  const cells: string[] = [];
  for (let col = 0; col < GRID_COLS; col++) {
    const t = lastFilledCol > 0 ? col / lastFilledCol : 1;
    const colColor = interpolateSpectrumColor(t);

    for (let row = 0; row < GRID_ROWS; row++) {
      const index = col * GRID_ROWS + row;
      const isFilled = index < filledBlocks;
      if (isFilled) {
        cells.push(
          `<span class="grid-cell is-filled" style="--cell-color:${colColor};--col:${col}"></span>`
        );
      } else {
        cells.push('<span class="grid-cell"></span>');
      }
    }
  }

  return cells.join('');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSkillRow(skill: SkillItem): string {
  const pct = clampPercentage(skill.level);
  const tier = resolveSeniorityTier(pct);
  const barColor = ensureVibrantOnBlack(skill.color);
  const safeName = escapeHtml(skill.name);

  return `
    <div class="row">
      <span class="name">
        <img class="logo" src="${escapeHtml(skill.iconUrl)}" alt="${safeName}" width="20" height="20" loading="lazy" />
        <span class="tech-title">${safeName}</span>
        <small class="tech-tier">${escapeHtml(tier)}</small>
      </span>
      <span class="v">${pct}%</span>
      <span
        class="track"
        role="progressbar"
        aria-label="${safeName}: ${pct}% (${escapeHtml(tier)})"
        aria-valuenow="${pct}"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <i class="track-fill" style="--target-width:${pct}%;--tech-color:${barColor}"></i>
      </span>
    </div>
  `;
}

function renderSkillsPage(config: SkillsConfig): string {
  const overall = resolveOverallSummary(config);
  const sortedSkills = [...config.skills].sort((a, b) => b.level - a.level);

  const tiersMarkup = SENIORITY_TIERS.map((tier) => {
    const activeClass = tier === overall.tier ? ' is-active' : '';
    return `<span class="tier-item${activeClass}">${escapeHtml(tier)}</span>`;
  }).join('');

  return `
    <section class="hero">
      <h1>${escapeHtml(config.titlePrefix)} <span class="hero-accent">${escapeHtml(config.titleAccent)}</span></h1>
      <p class="hero-sub">${escapeHtml(config.handle)} &middot; ${escapeHtml(config.subtitle)}</p>
    </section>

    <section class="overall" aria-label="Nivel general">
      <div class="overall-head">
        <div>
          <span class="overall-eyebrow">Nivel general</span>
          <strong class="overall-tier">${escapeHtml(overall.tier)}</strong>
        </div>
        <span class="overall-score">${overall.level}%</span>
      </div>

      <div
        class="spectrum-scroll"
        role="progressbar"
        aria-label="Nivel general: ${escapeHtml(overall.tier)} (${overall.level}%)"
        aria-valuenow="${overall.level}"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="spectrum-grid" aria-hidden="true">
          ${renderOverallGrid(overall.level)}
        </div>
      </div>

      <div class="tiers" aria-hidden="true">
        ${tiersMarkup}
      </div>
    </section>

    <section class="sec" aria-label="Conocimientos por tecnología">
      <h2 class="sec-head">
        <span>Tecnologías</span>
        <em>${sortedSkills.length} tecnologías</em>
      </h2>
      <div class="rows">
        ${sortedSkills.map(renderSkillRow).join('')}
      </div>
    </section>
  `;
}

function init(): void {
  const params = new URLSearchParams(window.location.search);
  const embed = params.get('embed');
  if (embed === '1' || embed === 'true') {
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

  const app = document.getElementById('skillsApp');
  if (app) {
    app.innerHTML = renderSkillsPage(SKILLS_DATA);
  }
}

init();
