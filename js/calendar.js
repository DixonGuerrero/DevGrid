/**
 * Renderizado de la cuadrícula de contribuciones, etiquetas de meses,
 * cálculo de rachas y tooltip interactivo.
 */
(function (global) {
  const DevGrid = (global.DevGrid = global.DevGrid || {});

  const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const MONTHS_LONG = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ];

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
   * Posiciona y muestra el tooltip flotante sobre la celda activa.
   */
  function showTooltip(dom, cellEl, day) {
    document.querySelectorAll('.active-cell').forEach((el) => el.classList.remove('active-cell'));
    cellEl.classList.add('active-cell');

    dom.tooltipText.textContent = formatTooltipText(day.count, day.date);
    dom.tooltip.classList.remove('hidden');

    const rect = cellEl.getBoundingClientRect();
    const tooltipRect = dom.tooltip.getBoundingClientRect();

    let left = rect.left + rect.width / 2 - tooltipRect.width / 2;
    let top = rect.top - tooltipRect.height - 8;

    const margin = 8;
    if (left < margin) left = margin;
    if (left + tooltipRect.width > window.innerWidth - margin) {
      left = window.innerWidth - tooltipRect.width - margin;
    }

    if (top < margin) {
      top = rect.bottom + 8;
    }

    dom.tooltip.style.left = `${left}px`;
    dom.tooltip.style.top = `${top}px`;
  }

  /**
   * Oculta el tooltip flotante.
   */
  function hideTooltip(dom) {
    dom.tooltip.classList.add('hidden');
    document.querySelectorAll('.active-cell').forEach((el) => el.classList.remove('active-cell'));
  }

  /**
   * Calcula la racha máxima de días consecutivos con al menos 1 contribución.
   */
  function calculateMaxStreak(sortedDays) {
    let maxStreak = 0;
    let currentStreak = 0;

    for (const day of sortedDays) {
      if (day.count > 0) {
        currentStreak++;
        if (currentStreak > maxStreak) maxStreak = currentStreak;
      } else {
        currentStreak = 0;
      }
    }

    return maxStreak;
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
        label.className = 'absolute top-0';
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
    dom.refreshIcon.classList.add('animate-spin');
    dom.totalContributionsText.textContent = `Consultando actividad de ${username}...`;
    dom.streakBadge.classList.add('hidden');
    dom.statusBanner.classList.add('hidden');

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

    const sorted = [...contributions].sort((a, b) => a.date.localeCompare(b.date));
    const firstDate = DevGrid.api.parseLocalDate(sorted[0].date);
    const startDayOfWeek = firstDate.getDay(); // 0 = Dom, 1 = Lun ... 6 = Sáb

    const paddedCells = [];
    for (let i = 0; i < startDayOfWeek; i++) {
      paddedCells.push(null);
    }
    sorted.forEach((item) => paddedCells.push(item));

    const gridFragment = document.createDocumentFragment();
    paddedCells.forEach((day) => {
      const cell = document.createElement('div');
      if (!day) {
        cell.className = 'contrib-cell is-empty';
      } else {
        const lvl = Math.min(4, Math.max(0, Number(day.level) || 0));
        cell.className = `contrib-cell level-${lvl}`;
        cell.dataset.date = day.date;
        cell.dataset.count = day.count;
        cell.setAttribute('aria-label', formatTooltipText(day.count, day.date));

        cell.addEventListener('mouseenter', (e) => showTooltip(dom, e.currentTarget, day));
        cell.addEventListener('mouseleave', () => hideTooltip(dom));
        cell.addEventListener(
          'touchstart',
          (e) => {
            e.stopPropagation();
            showTooltip(dom, e.currentTarget, day);
          },
          { passive: true }
        );
      }
      gridFragment.appendChild(cell);
    });

    dom.contributionsGrid.innerHTML = '';
    dom.contributionsGrid.appendChild(gridFragment);

    renderMonthLabels(dom, paddedCells);

    const periodLabel = state.year === 'last' ? 'en el último año' : `en ${state.year}`;
    const formattedTotal = totalCount.toLocaleString('es-ES');
    const word = totalCount === 1 ? 'contribución' : 'contribuciones';
    dom.totalContributionsText.textContent = `${formattedTotal} ${word} ${periodLabel}`;

    const maxStreak = calculateMaxStreak(sorted);
    dom.maxStreakValue.textContent = `${maxStreak} ${maxStreak === 1 ? 'día' : 'días'}`;
    dom.streakBadge.classList.remove('hidden');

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
    renderSkeleton,
    renderCalendar,
    renderEmptyCalendar,
    hideTooltip
  };
})(window);
