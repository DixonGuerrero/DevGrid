import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LocalDevGridPayload } from './types';

export const DEFAULT_PORT = 7420;
export const DEFAULT_IDLE_TIMEOUT_MS = 60 * 60 * 1000;

export const OFFLINE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

const LOCAL_DATA_SCRIPT_RE =
  /<script\b[^>]*\bid=(?:"devgrid-local-data"|'devgrid-local-data'|devgrid-local-data)[^>]*>\s*<\/script>/i;

const FORBIDDEN_RAW_PATH_RE = /(?:\.\.|\\|%2e|%2f|%5c|\0)/i;

export interface LocalServerOptions {
  payload: LocalDevGridPayload;
  port?: number;
  distDir?: string;
  token?: string;
  idleTimeoutMs?: number;
  onIdleClose?: () => void;
}

export interface LocalServerHandle {
  server: Server;
  host: '127.0.0.1';
  port: number;
  token: string;
  url: string;
  close: () => Promise<void>;
}

export function serializeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function injectLocalPayloadIntoHtml(
  htmlTemplate: string,
  payload: LocalDevGridPayload
): string {
  if (!LOCAL_DATA_SCRIPT_RE.test(htmlTemplate)) {
    throw new Error('No se encontró el placeholder #devgrid-local-data en dist/index.html');
  }
  const safeJson = serializeJsonForHtmlScript(payload);
  return htmlTemplate.replace(
    LOCAL_DATA_SCRIPT_RE,
    () => `<script id="devgrid-local-data" type="application/json">${safeJson}</script>`
  );
}

export function resolveDefaultDistDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  if (existsSync(join(here, 'index.html'))) {
    return here;
  }
  return resolve(here, '..', 'dist');
}

function isValidSessionKey(candidate: string | null, expected: string): boolean {
  if (!candidate) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function applySecurityHeaders(res: ServerResponse, isPrivateHtml = false): void {
  res.setHeader('Content-Security-Policy', OFFLINE_CSP);
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (isPrivateHtml) {
    res.setHeader('Cache-Control', 'no-store');
  }
}

function sendText(
  res: ServerResponse,
  statusCode: number,
  body: string,
  headOnly = false
): void {
  applySecurityHeaders(res, true);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(headOnly ? undefined : body);
}

function isAllowedRequestHeaders(req: IncomingMessage, port: number): boolean {
  const expectedHost = `127.0.0.1:${port}`;
  const host = req.headers.host?.trim().toLowerCase();
  if (!host || host !== expectedHost) {
    return false;
  }

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim().toLowerCase() !== `http://${expectedHost}`) {
    return false;
  }

  const fetchSite = req.headers['sec-fetch-site'];
  if (typeof fetchSite === 'string') {
    const normalized = fetchSite.trim().toLowerCase();
    if (normalized !== 'none' && normalized !== 'same-origin') {
      return false;
    }
  }

  return true;
}

function resolveStaticAsset(
  rawPath: string,
  realDistDir: string
): { filePath: string; contentType: string } | null {
  if (!rawPath || FORBIDDEN_RAW_PATH_RE.test(rawPath)) {
    return null;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    return null;
  }

  const segments = decoded.split('/').filter((seg) => seg.length > 0);
  if (segments.length === 0 || segments.some((seg) => seg === '.' || seg === '..')) {
    return null;
  }

  const relPath = segments.join('/');
  if (relPath === 'cli.js' || relPath === 'index.html') {
    return null;
  }

  const ext = extname(relPath).toLowerCase();
  const contentType = MIME_TYPES[ext];
  if (!contentType) {
    return null;
  }

  const candidatePath = resolve(realDistDir, relPath);
  if (!candidatePath.startsWith(`${realDistDir}${sep}`)) {
    return null;
  }

  if (!existsSync(candidatePath)) {
    return null;
  }

  let realTarget: string;
  try {
    realTarget = realpathSync(candidatePath);
  } catch {
    return null;
  }

  if (!realTarget.startsWith(`${realDistDir}${sep}`)) {
    return null;
  }

  try {
    if (!statSync(realTarget).isFile()) {
      return null;
    }
  } catch {
    return null;
  }

  return { filePath: realTarget, contentType };
}

function listenOnPort(server: Server, port: number): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.off('listening', onListening);
      rejectPort(err);
    };
    const onListening = () => {
      server.off('error', onError);
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        rejectPort(new Error('No se pudo determinar el puerto local'));
        return;
      }
      resolvePort(addr.port);
    };

    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

export async function startLocalServer(
  options: LocalServerOptions
): Promise<LocalServerHandle> {
  const distDir = resolve(options.distDir ?? resolveDefaultDistDir());
  const indexPath = join(distDir, 'index.html');
  if (!existsSync(indexPath)) {
    throw new Error(`No se encontró ${indexPath}. Ejecuta "npm run build:cli" primero.`);
  }

  const realDistDir = realpathSync(distDir);
  const htmlTemplate = readFileSync(indexPath, 'utf8');
  const injectedHtml = injectLocalPayloadIntoHtml(htmlTemplate, options.payload);
  const injectedHtmlBuffer = Buffer.from(injectedHtml, 'utf8');

  const token = options.token ?? randomBytes(24).toString('base64url');
  const idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  const preferredPort = options.port ?? DEFAULT_PORT;

  let boundPort = 0;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const server = createServer((req, res) => {
    resetIdleTimer();

    const method = (req.method ?? 'GET').toUpperCase();
    const headOnly = method === 'HEAD';
    if (method !== 'GET' && method !== 'HEAD') {
      sendText(res, 405, 'Method Not Allowed', headOnly);
      return;
    }

    if (!isAllowedRequestHeaders(req, boundPort)) {
      sendText(res, 403, 'Forbidden', headOnly);
      return;
    }

    const rawUrl = req.url ?? '/';
    const queryIdx = rawUrl.indexOf('?');
    const rawPath = queryIdx >= 0 ? rawUrl.slice(0, queryIdx) : rawUrl;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl, `http://127.0.0.1:${boundPort}`);
    } catch {
      sendText(res, 400, 'Bad Request', headOnly);
      return;
    }

    if (rawPath === '/' || rawPath === '/index.html') {
      const providedKey = parsedUrl.searchParams.get('key');
      if (!isValidSessionKey(providedKey, token)) {
        sendText(res, 403, 'Forbidden: invalid or missing session key', headOnly);
        return;
      }

      applySecurityHeaders(res, true);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Length', String(injectedHtmlBuffer.byteLength));
      res.end(headOnly ? undefined : injectedHtmlBuffer);
      return;
    }

    const asset = resolveStaticAsset(rawPath, realDistDir);
    if (!asset) {
      sendText(res, 404, 'Not Found', headOnly);
      return;
    }

    try {
      const data = readFileSync(asset.filePath);
      applySecurityHeaders(res, false);
      res.statusCode = 200;
      res.setHeader('Content-Type', asset.contentType);
      res.setHeader('Content-Length', String(data.byteLength));
      res.setHeader('Cache-Control', 'no-cache');
      res.end(headOnly ? undefined : data);
    } catch {
      sendText(res, 404, 'Not Found', headOnly);
    }
  });

  const resetIdleTimer = () => {
    clearIdleTimer();
    if (idleTimeoutMs <= 0) return;
    idleTimer = setTimeout(() => {
      server.close(() => {
        options.onIdleClose?.();
      });
      server.closeAllConnections();
    }, idleTimeoutMs);
    idleTimer.unref();
  };

  server.on('close', clearIdleTimer);

  const candidatePorts =
    preferredPort === 0
      ? [0]
      : [preferredPort, preferredPort + 1, preferredPort + 2, preferredPort + 3, 0];

  let lastError: unknown;
  for (const candidate of candidatePorts) {
    try {
      boundPort = await listenOnPort(server, candidate);
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      lastError = err;
      if (code !== 'EADDRINUSE') {
        throw err;
      }
    }
  }

  if (boundPort === 0) {
    throw lastError instanceof Error
      ? lastError
      : new Error('No se pudo iniciar el servidor local en 127.0.0.1');
  }

  resetIdleTimer();

  const url = `http://127.0.0.1:${boundPort}/?key=${token}`;

  const close = () =>
    new Promise<void>((resolveClose) => {
      clearIdleTimer();
      if (!server.listening) {
        resolveClose();
        return;
      }
      server.close(() => resolveClose());
      server.closeAllConnections();
    });

  return {
    server,
    host: '127.0.0.1',
    port: boundPort,
    token,
    url,
    close,
  };
}

export function openBrowser(url: string): void {
  let command: string;
  let args: string[];

  if (process.platform === 'darwin') {
    command = 'open';
    args = [url];
  } else if (process.platform === 'win32') {
    command = 'cmd';
    args = ['/c', 'start', '', url];
  } else {
    command = 'xdg-open';
    args = [url];
  }

  try {
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', () => {
      // Ignorar si no hay comando de navegador en entornos headless
    });
    child.unref();
  } catch {
    // Ignorar error de apertura; la URL se muestra en terminal
  }
}
