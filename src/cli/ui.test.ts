import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { DiscoveredRepo } from './discover';
import {
  PRIVACY_NOTICE,
  applyChecklistKey,
  createChecklistState,
  createSpinner,
  printPrivacyNotice,
  promptRepoChecklist,
} from './ui';

const candidateRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = existsSync(join(candidateRoot, 'package.json'))
  ? candidateRoot
  : resolve(candidateRoot, '..');
const cliPath = join(repoRoot, 'dist', 'cli.js');

function createMemoryStream(isTTY = false) {
  let output = '';
  return {
    isTTY,
    write(chunk: string) {
      output += chunk;
      return true;
    },
    get text() {
      return output;
    },
  };
}

function createFakeTtyStdin(prevRaw = false) {
  const stream = new PassThrough() as PassThrough & {
    isTTY: boolean;
    isRaw: boolean;
    setRawMode: (mode: boolean) => typeof stream;
    rawCalls: boolean[];
    paused: boolean;
  };
  stream.isTTY = true;
  stream.isRaw = prevRaw;
  stream.rawCalls = [];
  stream.paused = false;
  stream.setRawMode = (mode: boolean) => {
    stream.rawCalls.push(mode);
    stream.isRaw = mode;
    return stream;
  };
  const origPause = stream.pause.bind(stream);
  stream.pause = () => {
    stream.paused = true;
    return origPause();
  };
  return stream;
}

describe('Fase 4: ui.ts (checklist, spinner y fallback sin TTY)', () => {
  it('navega con ↑/↓, alterna con Space, selecciona/deselecciona todos con a, confirma y cancela', () => {
    let state = createChecklistState(3);
    assert.equal(state.cursor, 0);
    assert.deepEqual([...state.selected], [0, 1, 2]);

    // Arriba desde 0 envuelve al último elemento
    let res = applyChecklistKey(state, 'up');
    assert.equal(res.type, 'continue');
    state = res.state;
    assert.equal(state.cursor, 2);

    // Space desmarca el elemento actual (2)
    res = applyChecklistKey(state, 'space', ' ');
    assert.equal(res.type, 'continue');
    state = res.state;
    assert.deepEqual([...state.selected], [0, 1]);

    // 'a' cuando no están todos seleccionados selecciona todos
    res = applyChecklistKey(state, 'a');
    assert.equal(res.type, 'continue');
    state = res.state;
    assert.deepEqual([...state.selected], [0, 1, 2]);

    // 'a' cuando están todos seleccionados desmarca todos
    res = applyChecklistKey(state, 'a');
    assert.equal(res.type, 'continue');
    state = res.state;
    assert.equal(state.selected.size, 0);

    // Abajo envuelve a 0 y Space marca 0
    res = applyChecklistKey(state, 'down');
    assert.equal(res.type, 'continue');
    state = res.state;
    assert.equal(state.cursor, 0);

    res = applyChecklistKey(state, 'space', ' ');
    assert.equal(res.type, 'continue');
    state = res.state;
    assert.deepEqual([...state.selected], [0]);

    // Enter confirma con el estado actual
    const confirmed = applyChecklistKey(state, 'return');
    assert.equal(confirmed.type, 'confirm');
    assert.deepEqual([...confirmed.state.selected], [0]);

    // Ctrl+C o q cancelan
    assert.equal(applyChecklistKey(state, 'c', undefined, true).type, 'cancel');
    assert.equal(applyChecklistKey(state, 'q').type, 'cancel');
    assert.equal(applyChecklistKey(state, 'escape').type, 'cancel');

    // Aliases vim (j/k), enter, sequence=' ', tecla desconocida y lista vacía
    const downJ = applyChecklistKey(state, 'j');
    assert.equal(downJ.type, 'continue');
    assert.equal(downJ.state.cursor, 1);

    const upK = applyChecklistKey(downJ.state, 'k');
    assert.equal(upK.type, 'continue');
    assert.equal(upK.state.cursor, 0);

    const spaceSeqOnly = applyChecklistKey(state, undefined, ' ');
    assert.equal(spaceSeqOnly.type, 'continue');
    assert.equal(spaceSeqOnly.state.selected.size, 0);

    const enterRes = applyChecklistKey(spaceSeqOnly.state, 'enter');
    assert.equal(enterRes.type, 'confirm');

    const ignored = applyChecklistKey(state, 'x');
    assert.equal(ignored.type, 'continue');
    assert.deepEqual(ignored.state, state);

    assert.equal(applyChecklistKey(createChecklistState(0), 'down').type, 'confirm');
  });

  it('selecciona todo automáticamente en modo --yes o sin TTY y escribe texto plano sin ANSI', async () => {
    const repos: DiscoveredRepo[] = [
      { name: 'alpha', path: '/tmp/alpha', relativePath: 'alpha' },
      { name: 'beta', path: '/tmp/beta', relativePath: 'work/beta' },
    ];

    const outPlain = createMemoryStream(false);
    printPrivacyNotice('1.1.0', outPlain);
    assert.ok(outPlain.text.includes(PRIVACY_NOTICE));
    assert.equal(outPlain.text.includes('\x1b['), false);

    const outTty = createMemoryStream(true);
    printPrivacyNotice('1.1.0', outTty);
    assert.ok(outTty.text.includes(PRIVACY_NOTICE));
    assert.ok(outTty.text.includes('\x1b[1m'));

    // Lista vacía no escribe nada
    const outEmpty = createMemoryStream(false);
    const emptyChosen = await promptRepoChecklist([], {
      stdout: outEmpty as unknown as NodeJS.WriteStream,
    });
    assert.deepEqual(emptyChosen, []);
    assert.equal(outEmpty.text, '');

    // Singular sin TTY
    const outSingle = createMemoryStream(false);
    const singleChosen = await promptRepoChecklist([repos[0]], {
      stdin: createMemoryStream(false) as unknown as NodeJS.ReadStream,
      stdout: outSingle as unknown as NodeJS.WriteStream,
      isTTY: false,
    });
    assert.equal(singleChosen?.length, 1);
    assert.match(outSingle.text, /1 repositorio\./);

    // Plural con --yes
    const outChecklist = createMemoryStream(false);
    const chosen = await promptRepoChecklist(repos, {
      yes: true,
      stdout: outChecklist as unknown as NodeJS.WriteStream,
      isTTY: true,
    });
    assert.equal(chosen?.length, 2);
    assert.match(outChecklist.text, /2 repositorios\./);

    const outSpinner = createMemoryStream(false);
    const spinner = createSpinner('Iniciando...', { stream: outSpinner, isTTY: false });
    spinner.update('repo 1/2');
    spinner.succeed('Listo');
    assert.equal(outSpinner.text, 'Listo\n');
    assert.equal(outSpinner.text.includes('\x1b['), false);

    const outSpinnerStop = createMemoryStream(false);
    const spinnerStop = createSpinner('Trabajando...', { stream: outSpinnerStop, isTTY: false });
    spinnerStop.stop('Detenido');
    assert.equal(outSpinnerStop.text, 'Detenido\n');
  });

  it('interactúa en modo TTY real (navegación, ventana > 12 repos, confirmar y cancelar)', async () => {
    const manyRepos: DiscoveredRepo[] = Array.from({ length: 15 }, (_, i) => ({
      name: `repo-${i}`,
      path: `/tmp/repo-${i}`,
      relativePath: `repo-${i}`,
    }));

    // 1. Navegar hacia abajo (>12 filas para activar paginación), desmarcar repo-0 y confirmar
    const stdin = createFakeTtyStdin(false);
    const stdout = createMemoryStream(true);
    const pending = promptRepoChecklist(manyRepos, {
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WriteStream,
      isTTY: true,
    });

    stdin.emit('keypress', ' ', { name: 'space' }); // desmarca repo-0
    for (let i = 0; i < 10; i++) {
      stdin.emit('keypress', '', { name: 'down' });
    }
    stdin.emit('keypress', '\r', { name: 'return' });

    const selected = await pending;
    assert.equal(selected?.length, 14);
    assert.equal(selected?.some((r) => r.name === 'repo-0'), false);
    assert.deepEqual(stdin.rawCalls, [true, false]);
    assert.equal(stdin.paused, true);
    assert.ok(stdout.text.includes('\x1b[?25l'));
    assert.ok(stdout.text.includes('\x1b[?25h'));
    assert.match(stdout.text, /más abajo/);
    assert.match(stdout.text, /más arriba/);
    assert.match(stdout.text, /Seleccionados: 14 repositorios/);

    // 2. Cancelar con Ctrl+C restaura raw mode previo (true) y devuelve null
    const stdinCancel = createFakeTtyStdin(true);
    const stdoutCancel = createMemoryStream(true);
    const pendingCancel = promptRepoChecklist(manyRepos.slice(0, 2), {
      stdin: stdinCancel as unknown as NodeJS.ReadStream,
      stdout: stdoutCancel as unknown as NodeJS.WriteStream,
      isTTY: true,
    });
    stdinCancel.emit('keypress', '\x03', { name: 'c', ctrl: true });

    assert.equal(await pendingCancel, null);
    assert.deepEqual(stdinCancel.rawCalls, [true, true]);
    assert.equal(stdinCancel.paused, true);
    assert.ok(stdoutCancel.text.includes('\x1b[?25h'));

    // 3. Desmarcar todos con 'a' y confirmar devuelve []
    const stdinNone = createFakeTtyStdin(false);
    const stdoutNone = createMemoryStream(true);
    const pendingNone = promptRepoChecklist(manyRepos.slice(0, 2), {
      stdin: stdinNone as unknown as NodeJS.ReadStream,
      stdout: stdoutNone as unknown as NodeJS.WriteStream,
      isTTY: true,
    });
    stdinNone.emit('keypress', 'a', { name: 'a' });
    stdinNone.emit('keypress', '\r', { name: 'return' });
    assert.deepEqual(await pendingNone, []);
    assert.match(stdoutNone.text, /Seleccionados: 0 repositorios/);
  });

  it('spinner en modo TTY escribe frames ANSI, actualiza, finaliza y se detiene limpio', () => {
    const out = createMemoryStream(true);
    const spinner = createSpinner('Iniciando', { stream: out, isTTY: true });
    assert.match(out.text, /Iniciando/);
    assert.ok(out.text.includes('\x1b[36m'));

    spinner.update('repo 1/2');
    assert.match(out.text, /repo 1\/2/);

    spinner.succeed('Hecho');
    assert.match(out.text, /\x1b\[32m✓\x1b\[0m Hecho\n$/);

    const lenAfterSucceed = out.text.length;
    spinner.update('no debe dibujarse');
    assert.equal(out.text.length, lenAfterSucceed);

    const outStop = createMemoryStream(true);
    const spinner2 = createSpinner('Escaneando', { stream: outStop, isTTY: true });
    spinner2.stop();
    assert.ok(outStop.text.endsWith('\r\x1b[2K'));
  });
});

describe('Fase 4: integración CLI (privacidad, --yes, vacío y --json)', () => {
  it('muestra aviso de privacidad y sale con 0 si no hay repos Git', () => {
    const emptyDir = mkdtempSync(join(tmpdir(), 'devgrid-empty-ui-'));
    try {
      const out = execFileSync(cliPath, ['--dir', emptyDir, '--no-open'], {
        encoding: 'utf8',
      });
      assert.ok(out.includes(PRIVACY_NOTICE));
      assert.ok(out.includes(`No se encontraron repositorios Git en ${emptyDir}.`));
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('--json ignora --port inválido porque no levanta servidor', () => {
    const emptyDir = mkdtempSync(join(tmpdir(), 'devgrid-json-port-'));
    try {
      const raw = execFileSync(cliPath, ['--dir', emptyDir, '--port', 'invalid', '--json'], {
        encoding: 'utf8',
      });
      const payload = JSON.parse(raw) as { mode: string; repoCount: number };
      assert.equal(payload.mode, 'local-cli');
      assert.equal(payload.repoCount, 0);
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('flujo con -y y --no-open imprime aviso, selección automática y resumen antes de servir', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'devgrid-ui-e2e-'));
    const gitEnv: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
    };

    try {
      const repoDir = join(workspace, 'app');
      mkdirSync(join(repoDir, 'src'), { recursive: true });
      execFileSync('git', ['init', '-q'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['config', 'user.name', 'UI Tester'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['config', 'user.email', 'ui@devgrid.local'], { cwd: repoDir, env: gitEnv });
      writeFileSync(join(repoDir, 'src', 'index.ts'), 'export const ui = true;\n');
      execFileSync('git', ['add', '.'], { cwd: repoDir, env: gitEnv });
      execFileSync('git', ['commit', '-q', '-m', 'feat: ui'], {
        cwd: repoDir,
        env: {
          ...gitEnv,
          GIT_AUTHOR_DATE: '2026-11-22T12:00:00Z',
          GIT_COMMITTER_DATE: '2026-11-22T12:00:00Z',
        },
      });

      const child = spawn(
        process.execPath,
        [cliPath, '--dir', workspace, '--author', 'ui@devgrid.local', '-y', '--port', '0', '--no-open'],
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

      try {
        await new Promise<void>((resolveReady, rejectReady) => {
          const timeout = setTimeout(() => {
            rejectReady(new Error(`Timeout esperando CLI. stdout=${stdout} stderr=${stderr}`));
          }, 5_000);
          const onData = () => {
            if (stdout.includes('Abierto en: http://127.0.0.1:')) {
              clearTimeout(timeout);
              child.stdout.off('data', onData);
              child.off('exit', onExit);
              resolveReady();
            }
          };
          const onExit = (code: number | null) => {
            clearTimeout(timeout);
            rejectReady(new Error(`CLI salió antes (code=${code}). stderr=${stderr}`));
          };
          child.stdout.on('data', onData);
          child.once('exit', onExit);
        });

        assert.ok(stdout.includes(PRIVACY_NOTICE));
        assert.match(stdout, /Seleccionados automáticamente: 1 repositorio\./);
        assert.match(stdout, /Análisis local listo \(1 repo analizado, 1 commits\)\./);
      } finally {
        if (child.exitCode === null) {
          const code = await new Promise<number | null>((resolveExit) => {
            const killTimer = setTimeout(() => child.kill('SIGKILL'), 2_000);
            child.once('exit', (exitCode) => {
              clearTimeout(killTimer);
              resolveExit(exitCode);
            });
            child.kill('SIGTERM');
          });
          assert.equal(code, 0);
        }
      }
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});
