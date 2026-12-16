/**
 * Capa de datos de DevGrid.
 * Consulta la API pública de contribuciones anuales con caché en sessionStorage
 * (respaldo en memoria), soporte de AbortController y fallback a eventos públicos de GitHub.
 */
(function (global) {
  const DevGrid = (global.DevGrid = global.DevGrid || {});

  const CACHE_PREFIX = 'devgrid:v1:';
  const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos
  const memoryCache = new Map();

  /**
   * Lee una entrada válida de sessionStorage o del Map en memoria.
   */
  function getCached(key) {
    const fullKey = CACHE_PREFIX + key;
    const now = Date.now();

    try {
      const raw = global.sessionStorage.getItem(fullKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.ts === 'number' && now - parsed.ts < CACHE_TTL_MS) {
          return parsed.data;
        }
        global.sessionStorage.removeItem(fullKey);
      }
    } catch (err) {
      // sessionStorage puede fallar en iframes cross-origin con bloqueo de storage
    }

    const memEntry = memoryCache.get(fullKey);
    if (memEntry) {
      if (now - memEntry.ts < CACHE_TTL_MS) {
        return memEntry.data;
      }
      memoryCache.delete(fullKey);
    }

    return null;
  }

  /**
   * Guarda una entrada con marca de tiempo en sessionStorage y en memoria.
   */
  function setCached(key, data) {
    const fullKey = CACHE_PREFIX + key;
    const entry = { ts: Date.now(), data };
    memoryCache.set(fullKey, entry);

    try {
      global.sessionStorage.setItem(fullKey, JSON.stringify(entry));
    } catch (err) {
      // Ignorar QuotaExceededError / SecurityError en iframes restringidos
    }
  }

  /**
   * Extrae 1 o 2 iniciales legibles de un nombre de usuario de GitHub.
   */
  function getInitials(username) {
    const clean = String(username || '').trim();
    if (!clean) return 'GH';

    // Separar por guiones, guiones bajos, espacios o cambios camelCase
    const parts = clean
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(/[\s_-]+/)
      .filter(Boolean);

    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  /**
   * Genera un avatar SVG local en data URI con las iniciales del usuario.
   */
  function buildInitialsAvatarDataUri(username) {
    const initials = getInitials(username).replace(/[^A-Z0-9]/g, '') || 'GH';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#161b22"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" fill="#39d353" font-family="Inter, -apple-system, BlinkMacSystemFont, sans-serif" font-size="30" font-weight="600">${initials}</text></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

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
  async function fetchAnnualContributions(username, year, options = {}) {
    const { signal, forceRefresh = false } = options;
    const cacheKey = `contrib:${username.toLowerCase()}:${year}`;

    if (!forceRefresh) {
      const cached = getCached(cacheKey);
      if (cached) return cached;
    }

    const proxyUrl = `https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(username)}?y=${encodeURIComponent(year)}`;
    const response = await fetch(proxyUrl, { signal });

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

    const result = {
      contributions: data.contributions,
      total
    };

    setCached(cacheKey, result);
    return result;
  }

  /**
   * Consulta información básica del usuario en la API pública oficial de GitHub.
   */
  async function fetchUserProfile(username, options = {}) {
    const { signal, forceRefresh = false } = options;
    const cacheKey = `profile:${username.toLowerCase()}`;

    if (!forceRefresh) {
      const cached = getCached(cacheKey);
      if (cached) return cached;
    }

    const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, { signal });
    if (!res.ok) return null;

    const raw = await res.json();
    const profile = {
      login: raw.login,
      name: raw.name,
      avatar_url: raw.avatar_url,
      public_repos: raw.public_repos,
      created_at: raw.created_at
    };

    setCached(cacheKey, profile);
    return profile;
  }

  /**
   * Fallback oficial: consulta eventos públicos recientes en la API de GitHub
   * y construye una cuadrícula de 365 días.
   */
  async function fetchPublicEventsFallback(username, options = {}) {
    const { signal, forceRefresh = false } = options;
    const cacheKey = `fallback:${username.toLowerCase()}`;

    if (!forceRefresh) {
      const cached = getCached(cacheKey);
      if (cached) return cached;
    }

    const [page1Res, page2Res] = await Promise.all([
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100&page=1`, { signal }),
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100&page=2`, { signal })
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
    const result = { contributions, total };

    setCached(cacheKey, result);
    return result;
  }

  DevGrid.api = {
    parseLocalDate,
    formatDateISO,
    build365DaysArray,
    buildInitialsAvatarDataUri,
    fetchAnnualContributions,
    fetchUserProfile,
    fetchPublicEventsFallback
  };
})(window);
