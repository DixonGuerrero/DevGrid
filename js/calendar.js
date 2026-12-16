/**
 * Renderizado de la cuadrícula de contribuciones, etiquetas de meses,
 * cálculo de rachas (actual y máxima), delegación de eventos y navegación por teclado.
 */
(function (global) {
  const DevGrid = (global.DevGrid = global.DevGrid || {});

  const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const MONTHS_LONG = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ];

  let activeCellEl = null;
  let focusedCellEl = null;
  let gridEventsBound = false;

  /**
   * Formatea el texto del tooltip en español.
   * Ej: "4 contribuciones el 14 de diciembre de 2026"
   */
  function formatTooltipText(count, isoDate) {
    const d = DevGrid.api.parseLocalDate(isoDate);
    const dayNum = d.getDate();
    const monthName = MONTHS_LONG[d.getMonth()];
    const yearNum = d.getFullYear();

    const countLabel =
      count === 0
        ? 'Sin contribuciones'
        : `${count} ${count === 1 ? 'contribución' : 'contribuciones'}`;

    return `${countLabel} el ${dayNum} de ${monthName} de ${yearNum}`;
  }

  /**
   * Posiciona y muestra el tooltip flotante sobre la celda activa,
   * adaptando la flecha arriba/abajo y su desplazamiento horizontal.
   */
  function showTooltip(dom, cellEl) {
    if (!cellEl || !cellEl.dataset.date) return;

    if (activeCellEl && activeCellEl !== cellEl) {
      activeCellEl.classList.remove('active-cell');
    }
    activeCellEl = cellEl;
    activeCellEl.classList.add('active-cell');

    const count = Number(cellEl.dataset.count) || 0;
    const isoDate = cellEl.dataset.date;

    dom.tooltipText.textContent = formatTooltipText(count, isoDate);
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

  /**
   * Oculta el tooltip flotante y limpia el estado de la celda activa.
   */
  function hideTooltip(dom) {
    dom.tooltip.classList.add('is-hidden');
    dom.tooltip.classList.remove('is-below');
    if (activeCellEl) {
      activeCellEl.classList.remove('active-cell');
      activeCellEl = null;
    }
  }

  /**
   * Actualiza el roving tabindex para que Tab entre y salga de la cuadrícula en un solo paso.
   */
  function setRovingFocus(nextCell) {
    if (!nextCell || nextCell.classList.contains('is-empty')) return;
    if (focusedCellEl && focusedCellEl !== nextCell) {
      focusedCellEl.setAttribute('tabindex', '-1');
    }
    focusedCellEl = nextCell;
    focusedCellEl.setAttribute('tabindex', '0');
    focusedCellEl.focus();
  }

  /**
   * Registra los listeners delegados una sola vez sobre #contributionsGrid.
   */
  function initGridEvents(dom) {
    if (gridEventsBound || !dom.contributionsGrid) return;
    gridEventsBound = true;

    const grid = dom.contributionsGrid;

    grid.addEventListener('mouseover', (e) => {
      const cell = e.target.closest('.contrib-cell[data-date]');
      if (!cell || !grid.contains(cell)) return;
      showTooltip(dom, cell);
    });

    grid.addEventListener('mouseout', (e) => {
      const fromCell = e.target.closest('.contrib-cell[data-date]');
      if (!fromCell) return;
      const toCell = e.relatedTarget && e.relatedTarget.closest
        ? e.relatedTarget.closest('.contrib-cell[data-date]')
        : null;
      if (!toCell || !grid.contains(toCell)) {
        hideTooltip(dom);
      }
    });

    grid.addEventListener('focusin', (e) => {
      const cell = e.target.closest('.contrib-cell[data-date]');
      if (!cell || !grid.contains(cell)) return;
      if (focusedCellEl && focusedCellEl !== cell) {
        focusedCellEl.setAttribute('tabindex', '-1');
      }
      focusedCellEl = cell;
      cell.setAttribute('tabindex', '0');
      showTooltip(dom, cell);
    });

    grid.addEventListener('focusout', (e) => {
      if (!grid.contains(e.relatedTarget)) {
        hideTooltip(dom);
      }
    });

    grid.addEventListener(
      'touchstart',
      (e) => {
        const cell = e.target.closest('.contrib-cell[data-date]');
        if (!cell || !grid.contains(cell)) return;
        e.stopPropagation();
        showTooltip(dom, cell);
      },
      { passive: true }
    );

    grid.addEventListener('keydown', (e) => {
      const cell = e.target.closest('.contrib-cell[data-date]');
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
        const firstValid = grid.querySelector('.contrib-cell[data-date]');
        if (firstValid) setRovingFocus(firstValid);
        return;
      } else if (e.key === 'End') {
        e.preventDefault();
        const allValid = grid.querySelectorAll('.contrib-cell[data-date]');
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
        const candidate = children[targetIndex];
        if (candidate && candidate.dataset && candidate.dataset.date) {
          setRovingFocus(candidate);
          return;
        }
        targetIndex += step > 0 ? 1 : -1;
      }
    });
  }

  /**
   * Calcula la racha máxima y la racha actual (si aplica al período consultado).
   */
  function calculateStreaks(sortedDays, state) {
    let maxStreak = 0;
    let runningStreak = 0;
    const countByDate = new Map();

    for (const day of sortedDays) {
      const count = Number(day.count) || 0;
      countByDate.set(day.date, count);

      if (count > 0) {
        runningStreak++;
        if (runningStreak > maxStreak) maxStreak = runningStreak;
      } else {
        runningStreak = 0;
      }
    }

    const currentYearStr = String(new Date().getFullYear());
    const showCurrentStreak =
      state.source === 'fallback' ||
      state.year === 'last' ||
      state.year === currentYearStr;

    let currentStreak = 0;
    if (showCurrentStreak && sortedDays.length > 0) {
      const cursor = new Date();
      const todayIso = DevGrid.api.formatDateISO(cursor);

      if ((countByDate.get(todayIso) || 0) === 0) {
        cursor.setDate(cursor.getDate() - 1);
      }

      while (true) {
        const iso = DevGrid.api.formatDateISO(cursor);
        if ((countByDate.get(iso) || 0) > 0) {
          currentStreak++;
          cursor.setDate(cursor.getDate() - 1);
        } else {
          break;
        }
      }
    }

    return { maxStreak, currentStreak, showCurrentStreak };
  }

  /**
   * Renderiza las etiquetas de los meses sobre las columnas correspondientes.
   */
  function renderMonthLabels(dom, paddedCells) {
    const totalWeeks = Math.ceil(paddedCells.length / 7);
    const colStep = 14; // 11px de celda + 3px de gap
    dom.monthsRow.style.width = `${totalWeeks * colStep}px`;
    dom.monthsRow.innerHTML = '';

    let lastMonth = -1;
    let lastLabelCol = -4;

    for (let week = 0; week < totalWeeks; week++) {
      let firstValidDay = null;
      for (let d = 0; d < 7; d++) {
        const candidate = paddedCells[week * 7 + d];
        if (candidate) {
          firstValidDay = candidate;
          break;
        }
      }
      if (!firstValidDay) continue;

      const dateObj = DevGrid.api.parseLocalDate(firstValidDay.date);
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

  /**
   * Muestra estado de carga con celdas skeleton.
   */
  function renderSkeleton(dom, username) {
    hideTooltip(dom);
    focusedCellEl = null;

    dom.refreshIcon.classList.add('is-spinning');
    dom.totalContributionsText.textContent = `Consultando actividad de ${username}...`;
    dom.streakBadge.classList.add('is-hidden');
    if (dom.currentStreakBadge) {
      dom.currentStreakBadge.classList.add('is-hidden');
    }
    dom.statusBanner.classList.add('is-hidden');

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 371; i++) {
      const cell = document.createElement('div');
      cell.className = 'contrib-cell level-0 skeleton-cell';
      cell.style.animationDelay = `${(i % 53) * 15}ms`;
      fragment.appendChild(cell);
    }
    dom.contributionsGrid.innerHTML = '';
    dom.contributionsGrid.appendChild(fragment);
  }

  /**
   * Renderiza la cuadrícula exacta de 7 filas x ~53 columnas, etiquetas de meses y estadísticas.
   */
  function renderCalendar(dom, state, contributions, totalCount) {
    if (!contributions || contributions.length === 0) {
      renderEmptyCalendar(dom, state);
      return;
    }

    hideTooltip(dom);
    focusedCellEl = null;

    const sorted = [...contributions].sort((a, b) => a.date.localeCompare(b.date));
    const firstDate = DevGrid.api.parseLocalDate(sorted[0].date);
    const startDayOfWeek = firstDate.getDay(); // 0 = Dom, 1 = Lun ... 6 = Sáb

    const paddedCells = [];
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
        cell.dataset.count = day.count;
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

    const { maxStreak, currentStreak, showCurrentStreak } = calculateStreaks(sorted, state);

    dom.maxStreakValue.textContent = `${maxStreak} ${maxStreak === 1 ? 'día' : 'días'}`;
    dom.streakBadge.classList.remove('is-hidden');

    if (dom.currentStreakBadge && dom.currentStreakValue) {
      if (showCurrentStreak) {
        dom.currentStreakValue.textContent = `${currentStreak} ${currentStreak === 1 ? 'día' : 'días'}`;
        dom.currentStreakBadge.classList.remove('is-hidden');
      } else {
        dom.currentStreakBadge.classList.add('is-hidden');
      }
    }

    requestAnimationFrame(() => {
      dom.graphScrollWrapper.scrollLeft = dom.graphScrollWrapper.scrollWidth;
    });
  }

  /**
   * Renderiza una cuadrícula vacía si no hay datos disponibles.
   */
  function renderEmptyCalendar(dom, state) {
    const emptyDays = DevGrid.api.build365DaysArray({});
    renderCalendar(dom, state, emptyDays, 0);
  }

  DevGrid.calendar = {
    initGridEvents,
    renderSkeleton,
    renderCalendar,
    renderEmptyCalendar,
    hideTooltip
  };
})(window);
