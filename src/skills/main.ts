import './fonts.css';
import './skills.css';

import {
  SENIORITY_TIERS,
  buildTechGradientColor,
  clampPercentage,
  computeRowFilledCols,
  ensureVibrantOnBlack,
  interpolateSpectrumColor,
  resolveOverallSummary,
  resolveSeniorityTier,
} from './level';
import { SKILLS_DATA } from './skills.data';
import type { SkillItem, SkillsConfig } from './types';

const OVERALL_GRID_ROWS = 8;
const OVERALL_SLANT_SPAN = 4;
const SKILL_GRID_ROWS = 3;
const SKILL_SLANT_SPAN = 2;
const GRID_COLS = 52;

function renderBlockGrid(
  pct: number,
  rows: number,
  slantSpan: number,
  baseDelayMs: number,
  colorForCell: (col: number, rowLastCol: number) => string
): string {
  const rowCounts = computeRowFilledCols(pct, rows, GRID_COLS, slantSpan);

  const cells: string[] = [];
  for (let col = 0; col < GRID_COLS; col++) {
    for (let row = 0; row < rows; row++) {
      const filledInRow = rowCounts[row];
      if (col < filledInRow) {
        const rowLastCol = filledInRow - 1;
        const cellColor = colorForCell(col, rowLastCol);
        const edgeClass = col === rowLastCol ? ' is-edge' : '';
        const delayMs = baseDelayMs + col * 18 + row * 24;
        cells.push(
          `<span class="grid-cell is-filled${edgeClass}" style="--cell-color:${cellColor};--delay:${delayMs}ms"></span>`
        );
      } else {
        cells.push('<span class="grid-cell"></span>');
      }
    }
  }

  return cells.join('');
}

function renderOverallGrid(pct: number): string {
  return renderBlockGrid(pct, OVERALL_GRID_ROWS, OVERALL_SLANT_SPAN, 120, (col, rowLastCol) => {
    const t = rowLastCol > 0 ? col / rowLastCol : 1;
    return interpolateSpectrumColor(t);
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSkillRow(skill: SkillItem, index: number): string {
  const pct = clampPercentage(skill.level);
  const tier = resolveSeniorityTier(pct);
  const barColor = ensureVibrantOnBlack(skill.color);
  const safeName = escapeHtml(skill.name);
  const rowDelayMs = 180 + index * 45;

  return `
    <div class="row" style="--row-delay:${rowDelayMs}ms">
      <span class="name">
        <img class="logo" src="${escapeHtml(skill.iconUrl)}" alt="${safeName}" width="20" height="20" loading="lazy" />
        <span class="tech-title">${safeName}</span>
        <small class="tech-tier">${escapeHtml(tier)}</small>
      </span>
      <span class="v">${pct}%</span>
      <div
        class="spectrum-scroll row-grid-wrap"
        role="progressbar"
        aria-label="${safeName}: ${pct}% (${escapeHtml(tier)})"
        aria-valuenow="${pct}"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="spectrum-grid" style="--grid-rows:${SKILL_GRID_ROWS}" aria-hidden="true">
          ${renderBlockGrid(pct, SKILL_GRID_ROWS, SKILL_SLANT_SPAN, rowDelayMs + 40, (col, rowLastCol) => {
            const t = rowLastCol > 0 ? col / rowLastCol : 1;
            return buildTechGradientColor(barColor, t);
          })}
        </div>
      </div>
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
        ${sortedSkills.map((skill, index) => renderSkillRow(skill, index)).join('')}
      </div>
    </section>
  `;
}

function animateOverallScore(target: number): void {
  const scoreEl = document.querySelector<HTMLElement>('.overall-score');
  if (!scoreEl || target <= 0) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const durationMs = 760;
  const startTime = performance.now();

  const tick = (now: number) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    scoreEl.textContent = `${Math.round(eased * target)}%`;
    if (progress < 1) {
      requestAnimationFrame(tick);
    }
  };

  scoreEl.textContent = '0%';
  requestAnimationFrame(tick);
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
    const overall = resolveOverallSummary(SKILLS_DATA);
    app.innerHTML = renderSkillsPage(SKILLS_DATA);
    animateOverallScore(overall.level);
  }
}

init();
