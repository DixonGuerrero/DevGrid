import { emitKeypressEvents, type Key } from 'node:readline';
import type { DiscoveredRepo } from './discover';

export const PRIVACY_NOTICE =
  '100% local · sin red ni telemetría · tus datos nunca salen de tu computador.';

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const MAX_VISIBLE_ROWS = 12;

export interface ChecklistState {
  cursor: number;
  selected: Set<number>;
  total: number;
}

export type ChecklistAction =
  | { type: 'continue'; state: ChecklistState }
  | { type: 'confirm'; state: ChecklistState }
  | { type: 'cancel' };

export function createChecklistState(total: number): ChecklistState {
  const selected = new Set<number>();
  for (let i = 0; i < total; i++) {
    selected.add(i);
  }
  return { cursor: 0, selected, total };
}

export function applyChecklistKey(
  state: ChecklistState,
  keyName: string | undefined,
  sequence?: string,
  ctrl = false
): ChecklistAction {
  if (state.total <= 0) {
    return { type: 'confirm', state };
  }

  if ((ctrl && keyName === 'c') || keyName === 'escape' || keyName === 'q') {
    return { type: 'cancel' };
  }

  if (keyName === 'return' || keyName === 'enter') {
    return { type: 'confirm', state };
  }

  if (keyName === 'up' || keyName === 'k') {
    return {
      type: 'continue',
      state: {
        ...state,
        cursor: (state.cursor - 1 + state.total) % state.total,
      },
    };
  }

  if (keyName === 'down' || keyName === 'j') {
    return {
      type: 'continue',
      state: {
        ...state,
        cursor: (state.cursor + 1) % state.total,
      },
    };
  }

  if (keyName === 'space' || sequence === ' ') {
    const nextSelected = new Set(state.selected);
    if (nextSelected.has(state.cursor)) {
      nextSelected.delete(state.cursor);
    } else {
      nextSelected.add(state.cursor);
    }
    return {
      type: 'continue',
      state: { ...state, selected: nextSelected },
    };
  }

  if (keyName === 'a') {
    const nextSelected = new Set<number>();
    if (state.selected.size < state.total) {
      for (let i = 0; i < state.total; i++) {
        nextSelected.add(i);
      }
    }
    return {
      type: 'continue',
      state: { ...state, selected: nextSelected },
    };
  }

  return { type: 'continue', state };
}

export function printPrivacyNotice(
  version: string,
  stream: Pick<NodeJS.WriteStream, 'write' | 'isTTY'> = process.stdout
): void {
  if (stream.isTTY) {
    stream.write(`\x1b[1mdevgrid v${version}\x1b[0m \x1b[2m— ${PRIVACY_NOTICE}\x1b[0m\n`);
  } else {
    stream.write(`devgrid v${version} — ${PRIVACY_NOTICE}\n`);
  }
}

export interface ChecklistOptions {
  yes?: boolean;
  title?: string;
  stdin?: NodeJS.ReadStream;
  stdout?: NodeJS.WriteStream;
  isTTY?: boolean;
}

export async function promptRepoChecklist(
  repos: readonly DiscoveredRepo[],
  options: ChecklistOptions = {}
): Promise<DiscoveredRepo[] | null> {
  if (repos.length === 0) return [];

  const stdin = options.stdin ?? process.stdin;
  const stdout = options.stdout ?? process.stdout;
  const interactive =
    !options.yes &&
    (options.isTTY ?? Boolean(stdin.isTTY && stdout.isTTY && typeof stdin.setRawMode === 'function'));

  if (!interactive) {
    const label = repos.length === 1 ? '1 repositorio' : `${repos.length} repositorios`;
    stdout.write(`Seleccionados automáticamente: ${label}.\n`);
    return [...repos];
  }

  let state = createChecklistState(repos.length);
  let renderedLines = 0;

  const render = () => {
    if (renderedLines > 0) {
      stdout.write(`\x1b[${renderedLines}A\x1b[0J`);
    }

    const heading = options.title ?? 'Repositorios detectados';
    const lines: string[] = [
      `\x1b[1m${heading} (${state.selected.size}/${repos.length}):\x1b[0m`,
    ];

    const half = Math.floor(MAX_VISIBLE_ROWS / 2);
    let start = Math.max(0, state.cursor - half);
    const end = Math.min(repos.length, start + MAX_VISIBLE_ROWS);
    start = Math.max(0, end - MAX_VISIBLE_ROWS);

    if (start > 0) {
      lines.push(`\x1b[2m  ↑ ${start} más arriba\x1b[0m`);
    }

    for (let i = start; i < end; i++) {
      const repo = repos[i];
      const active = i === state.cursor;
      const checked = state.selected.has(i);
      const pointer = active ? '\x1b[36m❯\x1b[0m' : ' ';
      const box = checked ? '\x1b[32m[x]\x1b[0m' : '\x1b[2m[ ]\x1b[0m';
      const label = active ? `\x1b[1m${repo.relativePath}\x1b[0m` : repo.relativePath;
      lines.push(`${pointer} ${box} ${label}`);
    }

    if (end < repos.length) {
      lines.push(`\x1b[2m  ↓ ${repos.length - end} más abajo\x1b[0m`);
    }

    lines.push('\x1b[2m↑/↓ mover · Space marcar · a todos · Enter continuar · Ctrl+C salir\x1b[0m');

    stdout.write(`${lines.join('\n')}\n`);
    renderedLines = lines.length;
  };

  return new Promise<DiscoveredRepo[] | null>((resolvePromise) => {
    emitKeypressEvents(stdin);
    const prevRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdout.write('\x1b[?25l');
    render();

    const cleanup = (finalLine?: string) => {
      stdin.off('keypress', onKeypress);
      try {
        stdin.setRawMode(Boolean(prevRaw));
      } catch {
        // Ignorar si el stream ya cerró
      }
      stdin.pause();
      if (renderedLines > 0) {
        stdout.write(`\x1b[${renderedLines}A\x1b[0J`);
        renderedLines = 0;
      }
      stdout.write('\x1b[?25h');
      if (finalLine) {
        stdout.write(`${finalLine}\n`);
      }
    };

    const onKeypress = (str: string | undefined, key: Key | undefined) => {
      const action = applyChecklistKey(state, key?.name, str, Boolean(key?.ctrl));
      if (action.type === 'cancel') {
        cleanup();
        resolvePromise(null);
        return;
      }
      if (action.type === 'confirm') {
        const chosen = repos.filter((_, idx) => action.state.selected.has(idx));
        const label = chosen.length === 1 ? '1 repositorio' : `${chosen.length} repositorios`;
        cleanup(`\x1b[32m✓\x1b[0m Seleccionados: ${label}`);
        resolvePromise(chosen);
        return;
      }
      state = action.state;
      render();
    };

    stdin.on('keypress', onKeypress);
  });
}

export interface Spinner {
  update: (text: string) => void;
  succeed: (text: string) => void;
  stop: (text?: string) => void;
}

export function createSpinner(
  initialText: string,
  options: { stream?: Pick<NodeJS.WriteStream, 'write' | 'isTTY'>; isTTY?: boolean } = {}
): Spinner {
  const stream = options.stream ?? process.stdout;
  const isTTY = options.isTTY ?? Boolean(stream.isTTY);

  let text = initialText;
  let frameIndex = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let active = true;

  const draw = () => {
    if (!isTTY || !active) return;
    const frame = SPINNER_FRAMES[frameIndex % SPINNER_FRAMES.length];
    frameIndex++;
    stream.write(`\r\x1b[2K\x1b[36m${frame}\x1b[0m ${text}`);
  };

  if (isTTY) {
    draw();
    timer = setInterval(draw, 80);
    timer.unref();
  }

  const clear = () => {
    active = false;
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    if (isTTY) {
      stream.write('\r\x1b[2K');
    }
  };

  return {
    update(nextText: string) {
      text = nextText;
      if (isTTY && active) {
        draw();
      }
    },
    succeed(finalText: string) {
      clear();
      if (isTTY) {
        stream.write(`\x1b[32m✓\x1b[0m ${finalText}\n`);
      } else {
        stream.write(`${finalText}\n`);
      }
    },
    stop(finalText?: string) {
      clear();
      if (finalText) {
        stream.write(`${finalText}\n`);
      }
    },
  };
}
