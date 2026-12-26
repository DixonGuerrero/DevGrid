export class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  public throwOnAccess = false;

  get length(): number {
    if (this.throwOnAccess) throw new Error('SecurityError: storage blocked');
    return this.store.size;
  }

  clear(): void {
    if (this.throwOnAccess) throw new Error('SecurityError: storage blocked');
    this.store.clear();
  }

  getItem(key: string): string | null {
    if (this.throwOnAccess) throw new Error('SecurityError: storage blocked');
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  key(index: number): string | null {
    if (this.throwOnAccess) throw new Error('SecurityError: storage blocked');
    return [...this.store.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    if (this.throwOnAccess) throw new Error('SecurityError: storage blocked');
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.throwOnAccess) throw new Error('SecurityError: storage blocked');
    this.store.set(key, String(value));
  }
}

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function decodeEntities(raw: string): string {
  return raw
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&middot;/g, '·')
    .replace(/&nbsp;/g, '\u00a0')
    .replace(/&times;/g, '×')
    .replace(/&#10;/g, '\n')
    .replace(/&amp;/g, '&');
}

function encodeAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function camelToKebab(key: string): string {
  return key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function kebabToCamel(key: string): string {
  return key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

export interface FakeEventInit {
  bubbles?: boolean;
  key?: string;
  relatedTarget?: MiniElement | null;
  dataTransfer?: { files: File[] };
}

export class FakeEvent {
  readonly type: string;
  readonly bubbles: boolean;
  key: string;
  target: MiniElement | null = null;
  currentTarget: MiniElement | null = null;
  relatedTarget: MiniElement | null;
  dataTransfer?: { files: File[] };
  defaultPrevented = false;
  propagationStopped = false;

  constructor(type: string, init: FakeEventInit = {}) {
    this.type = type;
    this.bubbles = init.bubbles ?? true;
    this.key = init.key ?? '';
    this.relatedTarget = init.relatedTarget ?? null;
    this.dataTransfer = init.dataTransfer;
  }

  preventDefault(): void {
    this.defaultPrevented = true;
  }

  stopPropagation(): void {
    this.propagationStopped = true;
  }
}

type Listener = (ev: FakeEvent) => void;

export class MiniFragment {
  readonly isFragment = true;
  children: MiniElement[] = [];

  appendChild(child: MiniElement): MiniElement {
    this.children.push(child);
    return child;
  }
}

export class MiniElement {
  readonly tagName: string;
  parentElement: MiniElement | null = null;
  children: MiniElement[] = [];
  private attrs = new Map<string, string>();
  private listeners = new Map<string, Set<Listener>>();
  private rawText = '';
  style: Record<string, string> = {};
  disabled = false;
  value = '';
  open = false;
  scrollLeft = 0;
  scrollWidth = 742;
  files: File[] | null = null;
  readonly dataset: Record<string, string | undefined>;
  readonly classList: {
    add: (...tokens: string[]) => void;
    remove: (...tokens: string[]) => void;
    toggle: (token: string, force?: boolean) => boolean;
    contains: (token: string) => boolean;
  };

  constructor(tagName: string, readonly ownerDoc?: MiniDocument) {
    this.tagName = tagName.toUpperCase();

    this.dataset = new Proxy({} as Record<string, string | undefined>, {
      get: (_, prop: string) => {
        const attr = `data-${camelToKebab(prop)}`;
        return this.attrs.has(attr) ? this.attrs.get(attr) : undefined;
      },
      set: (_, prop: string, val: string | undefined) => {
        const attr = `data-${camelToKebab(prop)}`;
        if (val === undefined) this.attrs.delete(attr);
        else this.attrs.set(attr, String(val));
        return true;
      },
      deleteProperty: (_, prop: string) => {
        this.attrs.delete(`data-${camelToKebab(prop)}`);
        return true;
      },
      ownKeys: () =>
        [...this.attrs.keys()]
          .filter((k) => k.startsWith('data-'))
          .map((k) => kebabToCamel(k.slice(5))),
      getOwnPropertyDescriptor: (_, prop: string) => {
        const attr = `data-${camelToKebab(prop)}`;
        if (!this.attrs.has(attr)) return undefined;
        return { enumerable: true, configurable: true, value: this.attrs.get(attr) };
      },
    });

    const getSet = (): Set<string> =>
      new Set((this.attrs.get('class') ?? '').split(/\s+/).filter(Boolean));
    const writeSet = (s: Set<string>): void => {
      this.attrs.set('class', [...s].join(' '));
    };

    this.classList = {
      add: (...tokens) => {
        const s = getSet();
        for (const t of tokens) if (t) s.add(t);
        writeSet(s);
      },
      remove: (...tokens) => {
        const s = getSet();
        for (const t of tokens) s.delete(t);
        writeSet(s);
      },
      toggle: (token, force) => {
        const s = getSet();
        const shouldHave = force !== undefined ? force : !s.has(token);
        if (shouldHave) s.add(token);
        else s.delete(token);
        writeSet(s);
        return shouldHave;
      },
      contains: (token) => getSet().has(token),
    };
  }

  get id(): string {
    return this.attrs.get('id') ?? '';
  }
  set id(v: string) {
    this.attrs.set('id', v);
  }

  get className(): string {
    return this.attrs.get('class') ?? '';
  }
  set className(v: string) {
    this.attrs.set('class', v);
  }

  get hidden(): boolean {
    return this.attrs.has('hidden');
  }
  set hidden(v: boolean) {
    if (v) this.attrs.set('hidden', '');
    else this.attrs.delete('hidden');
  }

  get src(): string {
    return this.attrs.get('src') ?? '';
  }
  set src(v: string) {
    this.attrs.set('src', v);
  }

  get href(): string {
    return this.attrs.get('href') ?? '';
  }
  set href(v: string) {
    this.attrs.set('href', v);
  }

  setAttribute(name: string, val: string): void {
    const key = name.toLowerCase();
    this.attrs.set(key, String(val));
    if (key === 'value' && !this.value) this.value = String(val);
    if (key === 'disabled') this.disabled = true;
  }

  getAttribute(name: string): string | null {
    const key = name.toLowerCase();
    return this.attrs.has(key) ? this.attrs.get(key)! : null;
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name.toLowerCase());
  }

  removeAttribute(name: string): void {
    const key = name.toLowerCase();
    this.attrs.delete(key);
    if (key === 'disabled') this.disabled = false;
  }

  toggleAttribute(name: string, force?: boolean): boolean {
    const has = this.hasAttribute(name);
    const next = force !== undefined ? force : !has;
    if (next) this.setAttribute(name, '');
    else this.removeAttribute(name);
    return next;
  }

  get textContent(): string {
    if (this.tagName === '#TEXT') return this.rawText;
    if (this.children.length === 0) return this.rawText;
    return this.rawText + this.children.map((c) => c.textContent).join('');
  }
  set textContent(v: string) {
    this.children = [];
    this.rawText = String(v ?? '');
  }

  get innerHTML(): string {
    if (this.children.length === 0) return encodeAttr(this.rawText);
    return this.children.map((c) => c.outerHTML).join('');
  }
  set innerHTML(html: string) {
    this.children = [];
    this.rawText = '';
    if (!html) return;
    parseHtmlInto(this, html);
  }

  get outerHTML(): string {
    if (this.tagName === '#TEXT') return encodeAttr(this.rawText);
    const tag = this.tagName.toLowerCase();
    const attrStr = [...this.attrs.entries()]
      .map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${encodeAttr(v)}"`))
      .join('');
    if (VOID_TAGS.has(tag)) return `<${tag}${attrStr} />`;
    return `<${tag}${attrStr}>${this.innerHTML}</${tag}>`;
  }

  appendChild(node: MiniElement | MiniFragment): MiniElement {
    if ('isFragment' in node) {
      for (const child of node.children) {
        child.parentElement = this;
        this.children.push(child);
      }
      node.children = [];
      return this;
    }
    if (node.parentElement) {
      node.parentElement.children = node.parentElement.children.filter((c) => c !== node);
    }
    node.parentElement = this;
    this.children.push(node);
    return node;
  }

  removeChild(node: MiniElement): MiniElement {
    this.children = this.children.filter((c) => c !== node);
    node.parentElement = null;
    return node;
  }

  remove(): void {
    if (this.parentElement) {
      this.parentElement.removeChild(this);
    }
  }

  contains(other: MiniElement | null): boolean {
    let cur: MiniElement | null = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  matches(selector: string): boolean {
    return selector.split(',').some((part) => matchesSingleSelector(this, part.trim()));
  }

  closest(selector: string): MiniElement | null {
    let cur: MiniElement | null = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelector(selector: string): MiniElement | null {
    for (const child of this.children) {
      if (child.tagName === '#TEXT') continue;
      if (child.matches(selector)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }

  querySelectorAll(selector: string): MiniElement[] {
    const out: MiniElement[] = [];
    const visit = (el: MiniElement) => {
      for (const child of el.children) {
        if (child.tagName === '#TEXT') continue;
        if (child.matches(selector)) out.push(child);
        visit(child);
      }
    };
    visit(this);
    return out;
  }

  addEventListener(type: string, fn: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  dispatchEvent(event: FakeEvent): boolean {
    if (!event.target) event.target = this;
    let cur: MiniElement | null = this;
    while (cur) {
      event.currentTarget = cur;
      const set = cur.listeners.get(event.type);
      if (set) {
        for (const fn of set) fn(event);
      }
      if (!event.bubbles || event.propagationStopped) break;
      cur = cur.parentElement;
    }
    return !event.defaultPrevented;
  }

  focus(): void {
    if (this.ownerDoc) this.ownerDoc.activeElement = this;
    this.dispatchEvent(new FakeEvent('focusin', { bubbles: true }));
  }

  click(): void {
    this.dispatchEvent(new FakeEvent('click', { bubbles: true }));
  }

  select(): void {}

  showModal(): void {
    this.open = true;
  }

  close(): void {
    this.open = false;
  }

  getBoundingClientRect() {
    return { left: 100, top: 100, right: 112, bottom: 112, width: 12, height: 12 };
  }
}

function matchesSingleSelector(el: MiniElement, sel: string): boolean {
  if (!sel) return false;
  // Supports compound selectors like: img.logo[data-fallback], .contrib-cell[data-date], #id, tag.cls
  let rest = sel;

  const attrMatches = [...rest.matchAll(/\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g)];
  for (const m of attrMatches) {
    const attrName = m[1].toLowerCase();
    const expected = m[2];
    if (!el.hasAttribute(attrName)) return false;
    if (expected !== undefined && el.getAttribute(attrName) !== expected) return false;
  }
  rest = rest.replace(/\[[^\]]+\]/g, '');

  const idMatch = rest.match(/#([a-zA-Z0-9_-]+)/);
  if (idMatch && el.id !== idMatch[1]) return false;
  rest = rest.replace(/#[a-zA-Z0-9_-]+/g, '');

  const classes = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
  for (const cls of classes) {
    if (!el.classList.contains(cls)) return false;
  }
  rest = rest.replace(/\.[a-zA-Z0-9_-]+/g, '').trim();

  if (rest && rest !== '*' && el.tagName !== rest.toUpperCase()) return false;
  return true;
}

function parseHtmlInto(root: MiniElement, html: string): void {
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '');
  const tokenRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[a-zA-Z_:][a-zA-Z0-9_.:-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>|([^<]+)/g;
  const stack: MiniElement[] = [root];
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(cleaned)) !== null) {
    const full = m[0];
    const tag = m[1];
    const attrChunk = m[2] ?? '';
    const textChunk = m[3];

    const current = stack[stack.length - 1];
    if (textChunk !== undefined) {
      if (textChunk.trim() || current.children.length === 0) {
        const txt = new MiniElement('#text', root.ownerDoc);
        txt.textContent = decodeEntities(textChunk);
        current.appendChild(txt);
      }
      continue;
    }

    if (full.startsWith('</')) {
      const upper = tag.toUpperCase();
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tagName === upper) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const el = new MiniElement(tag, root.ownerDoc);
    const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(attrChunk)) !== null) {
      const aName = am[1];
      const rawVal = am[2] ?? am[3] ?? am[4] ?? '';
      el.setAttribute(aName, decodeEntities(rawVal));
    }

    current.appendChild(el);
    const selfClosing = full.endsWith('/>') || VOID_TAGS.has(tag.toLowerCase());
    if (!selfClosing) {
      stack.push(el);
    }
  }
}

export class MiniDocument {
  readonly body: MiniElement;
  activeElement: MiniElement | null = null;
  private listeners = new Map<string, Set<Listener>>();

  constructor() {
    this.body = new MiniElement('body', this);
  }

  createElement(tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createDocumentFragment(): MiniFragment {
    return new MiniFragment();
  }

  getElementById(id: string): MiniElement | null {
    return this.body.querySelector(`#${id}`);
  }

  querySelector(selector: string): MiniElement | null {
    return this.body.querySelector(selector);
  }

  querySelectorAll(selector: string): MiniElement[] {
    return this.body.querySelectorAll(selector);
  }

  addEventListener(type: string, fn: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  execCommand(): boolean {
    return true;
  }
}

export interface DomTestEnv {
  document: MiniDocument;
  localStorage: MemoryStorage;
  sessionStorage: MemoryStorage;
  clipboardWrites: string[];
  setHref: (href: string) => void;
  cleanup: () => void;
}

export function installDomEnv(options: {
  href?: string;
  reducedMotion?: boolean;
  prefersLight?: boolean;
} = {}): DomTestEnv {
  const doc = new MiniDocument();
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const clipboardWrites: string[] = [];
  let currentHref = options.href ?? 'https://dixonguerrero.github.io/DevGrid/';

  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const prevLocal = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const prevSession = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevRaf = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
  const prevIO = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');

  const matchMedia = (query: string) => ({
    matches:
      (query.includes('prefers-reduced-motion') && Boolean(options.reducedMotion)) ||
      (query.includes('prefers-color-scheme: light') && Boolean(options.prefersLight)),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  });

  const win = {
    document: doc,
    localStorage,
    sessionStorage,
    innerWidth: 1280,
    innerHeight: 800,
    isSecureContext: true,
    get location() {
      const u = new URL(currentHref);
      return {
        href: u.toString(),
        search: u.search,
        hash: u.hash,
        origin: u.origin,
        pathname: u.pathname,
      };
    },
    history: {
      replaceState(_data: unknown, _unused: string, url?: string | URL | null) {
        if (url) currentHref = new URL(String(url), currentHref).toString();
      },
    },
    matchMedia,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };

  const nav = {
    clipboard: {
      async writeText(text: string) {
        clipboardWrites.push(text);
      },
    },
  };

  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'localStorage', {
    value: localStorage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: sessionStorage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: nav,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    value: (cb: (now: number) => void) => {
      cb(performance.now() + 1000);
      return 1;
    },
    configurable: true,
    writable: true,
  });
  delete (globalThis as Record<string, unknown>).IntersectionObserver;

  const restoreProp = (key: string, desc: PropertyDescriptor | undefined) => {
    if (desc) Object.defineProperty(globalThis, key, desc);
    else delete (globalThis as Record<string, unknown>)[key];
  };

  return {
    document: doc,
    localStorage,
    sessionStorage,
    clipboardWrites,
    setHref(href: string) {
      currentHref = href;
    },
    cleanup() {
      restoreProp('window', prevWindow);
      restoreProp('document', prevDocument);
      restoreProp('localStorage', prevLocal);
      restoreProp('sessionStorage', prevSession);
      restoreProp('navigator', prevNavigator);
      restoreProp('requestAnimationFrame', prevRaf);
      restoreProp('IntersectionObserver', prevIO);
    },
  };
}
