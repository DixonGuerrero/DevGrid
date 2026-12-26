import { build365DaysArray } from './api';
import { parseLocalDate } from './stats';
import type { ContributionDay, GitHubState } from './types';

const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MONTHS_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

export interface CalendarDom {
  monthsRow: HTMLElement;
  contributionsGrid: HTMLElement;
  graphScrollWrapper: HTMLElement;
  totalContributionsText: HTMLElement;
  tooltip: HTMLElement;
  tooltipText: HTMLElement;
  tooltipArrow: HTMLElement | null;
}

let activeCellEl: HTMLElement | null = null;
let focusedCellEl: HTMLElement | null = null;
const boundGrids = new WeakSet<HTMLElement>();

export function formatShortDate(isoDate: string): string {
  const d = parseLocalDate(isoDate);
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

function formatTooltipText(count: number, isoDate: string): string {
  const d = parseLocalDate(isoDate);
  const dayNum = d.getDate();
  const monthName = MONTHS_LONG[d.getMonth()];
  const yearNum = d.getFullYear();

  const countLabel =
    count === 0
      ? 'Sin contribuciones'
      : `${count} ${count === 1 ? 'contribución' : 'contribuciones'}`;

  return `${countLabel} el ${dayNum} de ${monthName} de ${yearNum}`;
}

function showTooltip(dom: CalendarDom, cellEl: HTMLElement): void {
  const isoDate = cellEl.dataset.date;
  if (!isoDate) return;

  if (activeCellEl && activeCellEl !== cellEl) {
    activeCellEl.classList.remove('active-cell');
  }
  activeCellEl = cellEl;
  activeCellEl.classList.add('active-cell');

  const count = Number(cellEl.dataset.count) || 0;
  dom.tooltipText.textContent = formatTooltipText(count, isoDate);
  dom.tooltip.hidden = false;
  dom.tooltip.classList.remove('is-hidden', 'is-below');

  const rect = cellEl.getBoundingClientRect();
  const tooltipRect = dom.tooltip.getBoundingClientRect();
  const cellCenterX = rect.left + rect.width / 2;

  let left = cellCenterX - tooltipRect.width / 2;
  let top = rect.top - tooltipRect.height - 8;

  const margin = 8;
  if (left < margin) left = margin;
  if (left + tooltipRect.width > window.innerWidth - margin) {
    left = window.innerWidth - tooltipRect.width - margin;
  }

  if (top < margin) {
    top = rect.bottom + 8;
    dom.tooltip.classList.add('is-below');
  }

  dom.tooltip.style.left = `${left}px`;
  dom.tooltip.style.top = `${top}px`;

  if (dom.tooltipArrow) {
    const arrowX = Math.min(tooltipRect.width - 10, Math.max(10, cellCenterX - left));
    dom.tooltipArrow.style.left = `${arrowX}px`;
  }
}

export function hideTooltip(dom: Pick<CalendarDom, 'tooltip'>): void {
  dom.tooltip.classList.add('is-hidden');
  dom.tooltip.classList.remove('is-below');
  dom.tooltip.hidden = true;
  if (activeCellEl) {
    activeCellEl.classList.remove('active-cell');
    activeCellEl = null;
  }
}

function setRovingFocus(nextCell: HTMLElement): void {
  if (nextCell.classList.contains('is-empty')) return;
  if (focusedCellEl && focusedCellEl !== nextCell) {
    focusedCellEl.setAttribute('tabindex', '-1');
  }
  focusedCellEl = nextCell;
  focusedCellEl.setAttribute('tabindex', '0');
  focusedCellEl.focus();
}

export function initCalendarEvents(dom: CalendarDom): void {
  if (boundGrids.has(dom.contributionsGrid)) return;
  boundGrids.add(dom.contributionsGrid);

  const grid = dom.contributionsGrid;

  grid.addEventListener('mouseover', (e) => {
    const target = e.target as Element | null;
    const cell = target?.closest<HTMLElement>('.contrib-cell[data-date]');
    if (!cell || !grid.contains(cell)) return;
    showTooltip(dom, cell);
  });

  grid.addEventListener('mouseout', (e) => {
    const target = e.target as Element | null;
    const fromCell = target?.closest('.contrib-cell[data-date]');
    if (!fromCell) return;
    const related = e.relatedTarget as Element | null;
    const toCell = related?.closest?.('.contrib-cell[data-date]') ?? null;
    if (!toCell || !grid.contains(toCell)) {
      hideTooltip(dom);
    }
  });

  grid.addEventListener('focusin', (e) => {
    const target = e.target as Element | null;
    const cell = target?.closest<HTMLElement>('.contrib-cell[data-date]');
    if (!cell || !grid.contains(cell)) return;
    if (focusedCellEl && focusedCellEl !== cell) {
      focusedCellEl.setAttribute('tabindex', '-1');
    }
    focusedCellEl = cell;
    cell.setAttribute('tabindex', '0');
    showTooltip(dom, cell);
  });

  grid.addEventListener('focusout', (e) => {
    const related = e.relatedTarget as Node | null;
    if (!related || !grid.contains(related)) {
      hideTooltip(dom);
    }
  });

  grid.addEventListener(
    'touchstart',
    (e) => {
      const target = e.target as Element | null;
      const cell = target?.closest<HTMLElement>('.contrib-cell[data-date]');
      if (!cell || !grid.contains(cell)) return;
      e.stopPropagation();
      showTooltip(dom, cell);
    },
    { passive: true }
  );

  grid.addEventListener('keydown', (e) => {
    const target = e.target as Element | null;
    const cell = target?.closest<HTMLElement>('.contrib-cell[data-date]');
    if (!cell || !grid.contains(cell)) return;

    const children = grid.children;
    const currentIndex = Number(cell.dataset.gridIndex);
    if (Number.isNaN(currentIndex)) return;

    let step = 0;
    if (e.key === 'ArrowRight') step = 7;
    else if (e.key === 'ArrowLeft') step = -7;
    else if (e.key === 'ArrowDown') step = 1;
    else if (e.key === 'ArrowUp') step = -1;
    else if (e.key === 'Home') {
      e.preventDefault();
      const firstValid = grid.querySelector<HTMLElement>('.contrib-cell[data-date]');
      if (firstValid) setRovingFocus(firstValid);
      return;
    } else if (e.key === 'End') {
      e.preventDefault();
      const allValid = grid.querySelectorAll<HTMLElement>('.contrib-cell[data-date]');
      if (allValid.length > 0) setRovingFocus(allValid[allValid.length - 1]);
      return;
    } else if (e.key === 'Escape') {
      hideTooltip(dom);
      return;
    } else {
      return;
    }

    e.preventDefault();
    let targetIndex = currentIndex + step;
    while (targetIndex >= 0 && targetIndex < children.length) {
      const candidate = children[targetIndex] as HTMLElement | undefined;
      if (candidate?.dataset?.date) {
        setRovingFocus(candidate);
        return;
      }
      targetIndex += step > 0 ? 1 : -1;
    }
  });
}

function renderMonthLabels(dom: CalendarDom, paddedCells: (ContributionDay | null)[]): void {
  const totalWeeks = Math.ceil(paddedCells.length / 7);
  const colStep = 14; // 11px celda + 3px gap
  dom.monthsRow.style.width = `${totalWeeks * colStep}px`;
  dom.monthsRow.innerHTML = '';

  let lastMonth = -1;
  let lastLabelCol = -4;

  for (let week = 0; week < totalWeeks; week++) {
    let firstValidDay: ContributionDay | null = null;
    for (let d = 0; d < 7; d++) {
      const candidate = paddedCells[week * 7 + d];
      if (candidate) {
        firstValidDay = candidate;
        break;
      }
    }
    if (!firstValidDay) continue;

    const dateObj = parseLocalDate(firstValidDay.date);
    const month = dateObj.getMonth();

    if (month !== lastMonth && week - lastLabelCol >= 3) {
      const label = document.createElement('span');
      label.textContent = MONTHS_SHORT[month];
      label.className = 'dg-month-label';
      label.style.left = `${week * colStep}px`;
      dom.monthsRow.appendChild(label);

      lastMonth = month;
      lastLabelCol = week;
    }
  }
}

export function renderCalendarSkeleton(dom: CalendarDom, username: string): void {
  hideTooltip(dom);
  focusedCellEl = null;

  dom.totalContributionsText.textContent = `Consultando actividad de ${username}...`;

  const fragment = document.createDocumentFragment();
  for (let i = 0; i < 371; i++) {
    const cell = document.createElement('div');
    cell.className = 'contrib-cell level-0 skeleton-cell';
    cell.style.animationDelay = `${(i % 53) * 14}ms`;
    fragment.appendChild(cell);
  }
  dom.contributionsGrid.innerHTML = '';
  dom.contributionsGrid.appendChild(fragment);
}

export function renderCalendar(
  dom: CalendarDom,
  state: Pick<GitHubState, 'source' | 'year'>,
  contributions: readonly ContributionDay[],
  totalCount: number
): void {
  if (!contributions || contributions.length === 0) {
    renderEmptyCalendar(dom, state);
    return;
  }

  hideTooltip(dom);
  focusedCellEl = null;

  const sorted = [...contributions].sort((a, b) => a.date.localeCompare(b.date));
  const firstDate = parseLocalDate(sorted[0].date);
  const startDayOfWeek = firstDate.getDay();

  const paddedCells: (ContributionDay | null)[] = [];
  for (let i = 0; i < startDayOfWeek; i++) {
    paddedCells.push(null);
  }
  sorted.forEach((item) => paddedCells.push(item));

  const lastValidIndex = paddedCells.length - 1;
  const gridFragment = document.createDocumentFragment();

  paddedCells.forEach((day, idx) => {
    const cell = document.createElement('div');
    if (!day) {
      cell.className = 'contrib-cell is-empty';
      cell.setAttribute('aria-hidden', 'true');
    } else {
      const lvl = Math.min(4, Math.max(0, Number(day.level) || 0));
      cell.className = `contrib-cell level-${lvl}`;
      cell.dataset.date = day.date;
      cell.dataset.count = String(day.count);
      cell.dataset.gridIndex = String(idx);
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', formatTooltipText(day.count, day.date));
      cell.setAttribute('tabindex', idx === lastValidIndex ? '0' : '-1');
      if (idx === lastValidIndex) {
        focusedCellEl = cell;
      }
    }
    gridFragment.appendChild(cell);
  });

  dom.contributionsGrid.innerHTML = '';
  dom.contributionsGrid.appendChild(gridFragment);

  renderMonthLabels(dom, paddedCells);

  const formattedTotal = totalCount.toLocaleString('es-ES');
  const word = totalCount === 1 ? 'contribución' : 'contribuciones';
  if (state.source === 'fallback') {
    dom.totalContributionsText.textContent = `${formattedTotal} ${word} recientes (últimos 90 días)`;
  } else {
    const periodLabel = state.year === 'last' ? 'en el último año' : `en ${state.year}`;
    dom.totalContributionsText.textContent = `${formattedTotal} ${word} ${periodLabel}`;
  }

  requestAnimationFrame(() => {
    dom.graphScrollWrapper.scrollLeft = dom.graphScrollWrapper.scrollWidth;
  });
}

export function renderEmptyCalendar(
  dom: CalendarDom,
  state: Pick<GitHubState, 'source' | 'year'>
): void {
  const emptyDays = build365DaysArray({});
  renderCalendar(dom, state, emptyDays, 0);
}
