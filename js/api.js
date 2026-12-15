/**
 * Capa de datos de DevGrid.
 * Consulta la API pública de contribuciones anuales y ofrece respaldo
 * mediante la API REST oficial de eventos públicos de GitHub.
 */
(function (global) {
  const DevGrid = (global.DevGrid = global.DevGrid || {});

  /**
   * Convierte 'YYYY-MM-DD' a objeto Date en hora local sin desfase UTC.
   */
  function parseLocalDate(isoStr) {
    const [y, m, d] = isoStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  /**
   * Formatea un objeto Date a 'YYYY-MM-DD'.
   */
  function formatDateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /**
   * Construye un array ordenado de 365 días con niveles calculados del 0 al 4.
   */
  function build365DaysArray(countsByDate) {
    const result = [];
    const today = new Date();
    const values = Object.values(countsByDate);
    const maxVal = values.length > 0 ? Math.max(...values) : 1;

    for (let i = 364; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = formatDateISO(d);
      const count = countsByDate[iso] || 0;

      let level = 0;
      if (count > 0) {
        const ratio = count / maxVal;
        if (ratio <= 0.25) level = 1;
        else if (ratio <= 0.5) level = 2;
        else if (ratio <= 0.75) level = 3;
        else level = 4;
      }

      result.push({ date: iso, count, level });
    }
    return result;
  }

  /**
   * Consulta el historial anual completo desde el proxy público de contribuciones.
   */
  async function fetchAnnualContributions(username, year) {
    const proxyUrl = `https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(username)}?y=${encodeURIComponent(year)}`;
    const response = await fetch(proxyUrl);

    if (!response.ok) {
      throw new Error(`Error proxy (${response.status})`);
    }

    const data = await response.json();
    if (!data || !Array.isArray(data.contributions) || data.contributions.length === 0) {
      throw new Error('Sin datos en respuesta principal');
    }

    const total =
      data.total && typeof data.total[year] === 'number'
        ? data.total[year]
        : data.contributions.reduce((acc, item) => acc + (item.count || 0), 0);

    return {
      contributions: data.contributions,
      total
    };
  }

  /**
   * Consulta información básica del usuario en la API pública oficial de GitHub.
   */
  async function fetchUserProfile(username) {
    const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`);
    if (!res.ok) return null;
    return res.json();
  }

  /**
   * Fallback oficial: consulta eventos públicos recientes en la API de GitHub
   * y construye una cuadrícula de 365 días.
   */
  async function fetchPublicEventsFallback(username) {
    const [page1Res, page2Res] = await Promise.all([
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100&page=1`),
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100&page=2`)
    ]);

    if (page1Res.status === 404) {
      const notFoundError = new Error(`Usuario "${username}" no encontrado`);
      notFoundError.status = 404;
      throw notFoundError;
    }

    if (!page1Res.ok) {
      throw new Error(`GitHub API HTTP ${page1Res.status}`);
    }

    const events1 = await page1Res.json();
    const events2 = page2Res.ok ? await page2Res.json() : [];
    const allEvents = [
      ...(Array.isArray(events1) ? events1 : []),
      ...(Array.isArray(events2) ? events2 : [])
    ];

    const countsByDate = {};
    allEvents.forEach((ev) => {
      if (!ev.created_at) return;
      const dateStr = ev.created_at.slice(0, 10);
      let weight = 1;
      if (ev.type === 'PushEvent' && ev.payload && Array.isArray(ev.payload.commits)) {
        weight = Math.max(1, ev.payload.commits.length);
      }
      countsByDate[dateStr] = (countsByDate[dateStr] || 0) + weight;
    });

    const contributions = build365DaysArray(countsByDate);
    const total = contributions.reduce((sum, d) => sum + d.count, 0);

    return { contributions, total };
  }

  DevGrid.api = {
    parseLocalDate,
    formatDateISO,
    build365DaysArray,
    fetchAnnualContributions,
    fetchUserProfile,
    fetchPublicEventsFallback
  };
})(window);
