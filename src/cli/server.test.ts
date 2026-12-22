import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  OFFLINE_CSP,
  injectLocalPayloadIntoHtml,
  resolveDefaultDistDir,
  serializeJsonForHtmlScript,
  startLocalServer,
} from './server';
import type { LocalDevGridPayload } from './types';

const candidateRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = existsSync(join(candidateRoot, 'package.json'))
  ? candidateRoot
  : resolve(candidateRoot, '..');

function makePayload(overrides: Partial<LocalDevGridPayload> = {}): LocalDevGridPayload {
  return {
    mode: 'local-cli',
    generatedAt: '2026-12-22T12:00:00.000Z',
    repoCount: 3,
    firstCommitDate: '2024-03-10',
    displayName: 'Dev Local',
    profile: {
      user: 'Dev Local',
      subtitle: 'TypeScript, Node.js · 3 repos locales',
      skills: [
        { name: 'TypeScript', level: 62 },
        { name: 'Node.js', level: 58 },
      ],
    },
    activityByYear: {
      '2026': {
        contributions: [{ date: '2026-12-22', count: 5, level: 4 }],
        total: 5,
      },
      last: {
        contributions: [{ date: '2026-12-22', count: 5, level: 4 }],
        total: 5,
      },
    },
    ...overrides,
  };
}

function createFixtureDist(): { root: string; distDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'devgrid-server-test-'));
  const distDir = join(root, 'dist');
  mkdirSync(join(distDir, 'assets'), { recursive: true });
  mkdirSync(join(distDir, 'icons', 'typescript'), { recursive: true });

  writeFileSync(join(root, 'secret.txt'), 'TOP_SECRET_OUTSIDE_DIST');
  writeFileSync(
    join(distDir, 'index.html'),
    '<!doctype html><html><body><script id="devgrid-local-data" type="application/json"></script><script type="module" src="./assets/app.js"></script></body></html>'
  );
  writeFileSync(join(distDir, 'assets', 'app.js'), 'console.log("ok");');
  writeFileSync(join(distDir, 'assets', 'app.css'), 'body{color:#fff}');
  writeFileSync(join(distDir, 'icons', 'typescript', 'typescript-original.svg'), '<svg></svg>');
  writeFileSync(join(distDir, 'cli.js'), '#!/usr/bin/env node\nconsole.log("private");');
  writeFileSync(join(distDir, 'notes.txt'), 'not allowed mime');

  return { root, distDir };
}

function sendRawRequest(opts: {
  port: number;
  path: string;
  method?: string;
  headers?: Record<string, string>;
}): Promise<{ statusCode: number; headers: IncomingHttpHeaders; body: string }> {
  return new Promise((resolveReq, rejectReq) => {
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port: opts.port,
        path: opts.path,
        method: opts.method ?? 'GET',
        headers: opts.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolveReq({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', rejectReq);
    req.end();
  });
}

describe('Fase 3: server.ts (inyección segura y servidor 127.0.0.1)', () => {
  it('escapa caracteres peligrosos (<, >, &, U+2028, U+2029) y patrones $& al inyectar JSON', () => {
    const trickyName = '</script><img src=x onerror=alert(1)> & $& \u2028\u2029';
    const payload = makePayload({ displayName: trickyName });
    const serialized = serializeJsonForHtmlScript(payload);

    assert.equal(serialized.includes('</script>'), false);
    assert.equal(serialized.includes('<'), false);
    assert.equal(serialized.includes('>'), false);
    assert.equal(serialized.includes('&'), false);
    assert.equal(serialized.includes('\u2028'), false);
    assert.equal(serialized.includes('\u2029'), false);

    const html = injectLocalPayloadIntoHtml(
      '<html><body><script id="devgrid-local-data" type="application/json"></script></body></html>',
      payload
    );

    const match = html.match(
      /<script id="devgrid-local-data" type="application\/json">([\s\S]*?)<\/script>/
    );
    assert.ok(match, 'debe contener el bloque script con datos inyectados');
    const parsed = JSON.parse(match[1]) as LocalDevGridPayload;
    assert.equal(parsed.displayName, trickyName);

    // Acepta comillas simples y sin comillas, y falla si falta el placeholder
    for (const tpl of [
      "<html><script id='devgrid-local-data' type='application/json'></script></html>",
      '<html><script id=devgrid-local-data type=application/json></script></html>',
    ]) {
      assert.match(injectLocalPayloadIntoHtml(tpl, payload), /"mode":"local-cli"/);
    }
    assert.throws(
      () => injectLocalPayloadIntoHtml('<html><body></body></html>', payload),
      /devgrid-local-data/
    );

    // Valida el dist/index.html real generado por Vite
    const realIndexPath = join(repoRoot, 'dist', 'index.html');
    assert.ok(existsSync(realIndexPath), 'dist/index.html debe existir');
    const realHtml = readFileSync(realIndexPath, 'utf8');
    const injectedReal = injectLocalPayloadIntoHtml(realHtml, payload);
    assert.match(injectedReal, /<script id="devgrid-local-data" type="application\/json">/);
    assert.equal(resolveDefaultDistDir(), join(repoRoot, 'dist'));
  });

  it('valida ?key=, cabeceras CSP/seguridad, anti DNS-rebinding, cross-site y path traversal', async () => {
    const { root, distDir } = createFixtureDist();
    const handle = await startLocalServer({
      payload: makePayload(),
      distDir,
      port: 0,
      idleTimeoutMs: 60_000,
    });

    try {
      assert.equal(handle.host, '127.0.0.1');
      assert.ok(handle.port > 0);
      assert.equal(handle.url, `http://127.0.0.1:${handle.port}/?key=${handle.token}`);

      // Sin ?key= -> 403
      const noKey = await sendRawRequest({ port: handle.port, path: '/' });
      assert.equal(noKey.statusCode, 403);
      assert.equal(noKey.headers['content-security-policy'], OFFLINE_CSP);

      // Con ?key= incorrecta -> 403
      const wrongKey = await sendRawRequest({ port: handle.port, path: '/?key=wrong-token' });
      assert.equal(wrongKey.statusCode, 403);

      // /index.html sin ?key= -> 403
      const indexNoKey = await sendRawRequest({ port: handle.port, path: '/index.html' });
      assert.equal(indexNoKey.statusCode, 403);

      // Con ?key= válida -> 200 + cabeceras de seguridad + JSON inyectado
      const okHtml = await sendRawRequest({
        port: handle.port,
        path: `/?key=${handle.token}`,
      });
      assert.equal(okHtml.statusCode, 200);
      assert.equal(okHtml.headers['content-security-policy'], OFFLINE_CSP);
      assert.equal(okHtml.headers['referrer-policy'], 'no-referrer');
      assert.equal(okHtml.headers['x-content-type-options'], 'nosniff');
      assert.equal(okHtml.headers['cache-control'], 'no-store');
      assert.match(okHtml.body, /"mode":"local-cli"/);

      // Anti DNS-rebinding (Host inválido) -> 403
      const badHost = await sendRawRequest({
        port: handle.port,
        path: `/?key=${handle.token}`,
        headers: { Host: `evil.example:${handle.port}` },
      });
      assert.equal(badHost.statusCode, 403);

      // Origin externo -> 403
      const badOrigin = await sendRawRequest({
        port: handle.port,
        path: '/assets/app.js',
        headers: { Origin: 'https://evil.example' },
      });
      assert.equal(badOrigin.statusCode, 403);

      // Sec-Fetch-Site: cross-site -> 403
      const crossSite = await sendRawRequest({
        port: handle.port,
        path: '/assets/app.js',
        headers: { 'Sec-Fetch-Site': 'cross-site' },
      });
      assert.equal(crossSite.statusCode, 403);

      // Método POST no permitido -> 405
      const postRes = await sendRawRequest({
        port: handle.port,
        path: `/?key=${handle.token}`,
        method: 'POST',
      });
      assert.equal(postRes.statusCode, 405);

      // Estáticos permitidos (.js, .css, .svg) -> 200 con MIME correcto y CSP
      const jsRes = await sendRawRequest({
        port: handle.port,
        path: '/assets/app.js',
        headers: { 'Sec-Fetch-Site': 'same-origin' },
      });
      assert.equal(jsRes.statusCode, 200);
      assert.match(String(jsRes.headers['content-type']), /application\/javascript/);
      assert.equal(jsRes.headers['content-security-policy'], OFFLINE_CSP);

      const svgRes = await sendRawRequest({
        port: handle.port,
        path: '/icons/typescript/typescript-original.svg',
      });
      assert.equal(svgRes.statusCode, 200);
      assert.equal(svgRes.headers['content-type'], 'image/svg+xml');

      // Path traversal, symlink escape, encoding inválido y archivos no permitidos -> 404
      symlinkSync(join(root, 'secret.txt'), join(distDir, 'assets', 'leak.css'));
      for (const badPath of [
        '/../secret.txt',
        '/..%2fsecret.txt',
        '/%5csecret.txt',
        '/%00.css',
        '/%E0%A4%A.css',
        '/icons/../../secret.txt',
        '/assets/leak.css',
        '/assets',
        '/cli.js',
        '/notes.txt',
      ]) {
        const res = await sendRawRequest({ port: handle.port, path: badPath });
        assert.equal(res.statusCode, 404, `se esperaba 404 para ${badPath}`);
      }

      // HEAD responde cabeceras sin cuerpo
      const headOk = await sendRawRequest({
        port: handle.port,
        path: `/?key=${handle.token}`,
        method: 'HEAD',
      });
      assert.equal(headOk.statusCode, 200);
      assert.equal(headOk.body, '');
      assert.ok(Number(headOk.headers['content-length']) > 0);

      const headForbidden = await sendRawRequest({
        port: handle.port,
        path: '/',
        method: 'HEAD',
      });
      assert.equal(headForbidden.statusCode, 403);
      assert.equal(headForbidden.body, '');

      // Origin y Sec-Fetch-Site válidos funcionan; puerto distinto o Host sin puerto -> 403
      const validOrigin = await sendRawRequest({
        port: handle.port,
        path: '/assets/app.css?v=1',
        headers: {
          Origin: `http://127.0.0.1:${handle.port}`,
          'Sec-Fetch-Site': 'none',
        },
      });
      assert.equal(validOrigin.statusCode, 200);
      assert.match(String(validOrigin.headers['content-type']), /text\/css/);
      assert.equal(validOrigin.headers['cache-control'], 'no-cache');

      const wrongOriginPort = await sendRawRequest({
        port: handle.port,
        path: '/assets/app.css',
        headers: { Origin: `http://127.0.0.1:${handle.port + 1}` },
      });
      assert.equal(wrongOriginPort.statusCode, 403);

      const hostWithoutPort = await sendRawRequest({
        port: handle.port,
        path: `/?key=${handle.token}`,
        headers: { Host: '127.0.0.1' },
      });
      assert.equal(hostWithoutPort.statusCode, 403);

      // Falta dist/index.html -> error claro
      await assert.rejects(
        () => startLocalServer({ payload: makePayload(), distDir: join(root, 'missing'), port: 0 }),
        /index\.html/
      );
    } finally {
      await handle.close();
      await handle.close(); // idempotente
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('salta al siguiente puerto disponible si el preferido está ocupado y se cierra por inactividad', async () => {
    const { root, distDir } = createFixtureDist();
    const first = await startLocalServer({
      payload: makePayload(),
      distDir,
      port: 0,
      idleTimeoutMs: 60_000,
    });

    let idleClosed = false;
    const second = await startLocalServer({
      payload: makePayload(),
      distDir,
      port: first.port,
      idleTimeoutMs: 80,
      onIdleClose: () => {
        idleClosed = true;
      },
    });

    try {
      assert.notEqual(second.port, first.port);
      assert.equal(second.port, first.port + 1);

      await new Promise((r) => setTimeout(r, 180));
      assert.equal(idleClosed, true);
      assert.equal(second.server.listening, false);
    } finally {
      await first.close();
      await second.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('reinicia el temporizador de inactividad cuando llegan peticiones', async () => {
    const { root, distDir } = createFixtureDist();
    let idleClosed = false;
    const handle = await startLocalServer({
      payload: makePayload(),
      distDir,
      port: 0,
      idleTimeoutMs: 140,
      onIdleClose: () => {
        idleClosed = true;
      },
    });

    try {
      await new Promise((r) => setTimeout(r, 90));
      const ping = await sendRawRequest({ port: handle.port, path: '/assets/app.js' });
      assert.equal(ping.statusCode, 200);

      await new Promise((r) => setTimeout(r, 90));
      assert.equal(idleClosed, false);

      await new Promise((r) => setTimeout(r, 120));
      assert.equal(idleClosed, true);
    } finally {
      await handle.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('CLI end-to-end: rechaza --port inválido y sirve la app real en 127.0.0.1 con --no-open hasta SIGTERM', async () => {
    const cliPath = join(repoRoot, 'dist', 'cli.js');
    const workspace = mkdtempSync(join(tmpdir(), 'devgrid-cli-srv-'));
    const gitEnv: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
    };

    try {
      const repoDir = join(workspace, 'demo-app');
      mkdirSync(join(repoDir, 'src'), { recursive: true });
      execFileSync('git', ['init', '-q'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['config', 'user.name', 'Server Tester'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['config', 'user.email', 'srv@devgrid.local'], { cwd: repoDir, env: gitEnv });
      writeFileSync(join(repoDir, 'src', 'app.ts'), 'export const ok = true;\n');
      execFileSync('git', ['add', '.'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['commit', '-q', '-m', 'feat: init'], {
        cwd: repoDir,
        env: {
          ...gitEnv,
          GIT_AUTHOR_DATE: '2026-11-22T12:00:00Z',
          GIT_COMMITTER_DATE: '2026-11-22T12:00:00Z',
        },
      });

      // Puerto inválido -> exit code != 0
      for (const badPort of ['abc', '70000', '-1']) {
        assert.throws(() => {
          execFileSync(cliPath, ['--dir', workspace, '--port', badPort, '--no-open'], {
            env: gitEnv,
            stdio: 'pipe',
          });
        });
      }

      // Arranque real con --port 0 --no-open
      const child = spawn(
        process.execPath,
        [cliPath, '--dir', workspace, '--author', 'srv@devgrid.local', '--port', '0', '--no-open'],
        { env: gitEnv, stdio: ['ignore', 'pipe', 'pipe'] }
      );

      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      const url = await new Promise<string>((resolveUrl, rejectUrl) => {
        const timeout = setTimeout(() => {
          child.kill('SIGKILL');
          rejectUrl(new Error(`Timeout esperando URL del CLI. stdout=${stdout} stderr=${stderr}`));
        }, 5_000);

        const onData = () => {
          const match = stdout.match(/Abierto en:\s+(http:\/\/127\.0\.0\.1:(\d+)\/\?key=([A-Za-z0-9_-]+))/);
          if (match) {
            clearTimeout(timeout);
            child.stdout.off('data', onData);
            child.off('exit', onEarlyExit);
            resolveUrl(match[1]);
          }
        };
        const onEarlyExit = (code: number | null) => {
          clearTimeout(timeout);
          rejectUrl(new Error(`CLI salió antes de tiempo (code=${code}). stderr=${stderr}`));
        };

        child.stdout.on('data', onData);
        child.once('exit', onEarlyExit);
      });

      try {
        const parsedUrl = new URL(url);
        const port = Number(parsedUrl.port);
        const key = parsedUrl.searchParams.get('key');
        assert.ok(port > 0 && key);

        const noKey = await sendRawRequest({ port, path: '/' });
        assert.equal(noKey.statusCode, 403);

        const okRes = await sendRawRequest({ port, path: `/?key=${key}` });
        assert.equal(okRes.statusCode, 200);
        assert.equal(okRes.headers['content-security-policy'], OFFLINE_CSP);

        const dataMatch = okRes.body.match(
          /<script id="devgrid-local-data" type="application\/json">([\s\S]*?)<\/script>/
        );
        assert.ok(dataMatch, 'HTML real debe incluir #devgrid-local-data');
        const payload = JSON.parse(dataMatch[1]) as LocalDevGridPayload;
        assert.equal(payload.mode, 'local-cli');
        assert.equal(payload.repoCount, 1);
        assert.equal(payload.displayName, 'srv');
        assert.ok(payload.profile.skills.some((s) => s.name === 'TypeScript'));

        const iconRes = await sendRawRequest({
          port,
          path: '/icons/python/python-original.svg',
        });
        assert.equal(iconRes.statusCode, 200);
        assert.equal(iconRes.headers['content-type'], 'image/svg+xml');
      } finally {
        if (child.exitCode === null) {
          const exitCode = await new Promise<number | null>((resolveExit) => {
            const killTimer = setTimeout(() => child.kill('SIGKILL'), 2_000);
            child.once('exit', (code) => {
              clearTimeout(killTimer);
              resolveExit(code);
            });
            child.kill('SIGTERM');
          });
          assert.equal(exitCode, 0);
        }
      }
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});
