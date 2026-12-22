export type RevealCallback = (el: HTMLElement) => void;

export interface RevealController {
  observe: (el: HTMLElement, onReveal?: RevealCallback) => void;
  observeAll: (root?: ParentNode) => void;
}

/**
 * Revela cada bloque [data-reveal] exactamente una vez al entrar al viewport.
 * Nunca se revierte ni se repite al volver a subir o bajar.
 */
export function createScrollReveal(options: { immediate?: boolean } = {}): RevealController {
  const callbacks = new WeakMap<HTMLElement, RevealCallback>();
  const immediate =
    Boolean(options.immediate) ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    typeof IntersectionObserver === 'undefined';

  const revealNow = (el: HTMLElement) => {
    if (el.classList.contains('is-revealed')) return;
    el.classList.add('is-revealed');
    const cb = callbacks.get(el);
    if (cb) {
      callbacks.delete(el);
      cb(el);
    }
  };

  if (immediate) {
    return {
      observe(el, onReveal) {
        if (onReveal) callbacks.set(el, onReveal);
        revealNow(el);
      },
      observeAll(root = document) {
        root.querySelectorAll<HTMLElement>('[data-reveal]').forEach(revealNow);
      },
    };
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        observer.unobserve(el);
        revealNow(el);
      }
    },
    {
      threshold: 0.08,
      rootMargin: '0px 0px -36px 0px',
    }
  );

  const observe = (el: HTMLElement, onReveal?: RevealCallback) => {
    if (el.classList.contains('is-revealed')) {
      onReveal?.(el);
      return;
    }
    if (onReveal) {
      callbacks.set(el, onReveal);
    }
    observer.observe(el);
  };

  const observeAll = (root: ParentNode = document) => {
    root.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => observe(el));
  };

  return { observe, observeAll };
}
