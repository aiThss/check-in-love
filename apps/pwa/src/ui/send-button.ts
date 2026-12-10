/*
 * Lucian UX/UI Prompt #005 · MIT License (c) 2026 Seokwoooo
 * https://lucianlabs.dev/uxui-prompt/#005
 */

import '../styles/10-components/send-button.css';

const PLANE_INNER = `
  <path d="M1 3 27 12 10 13Z" fill="#ffffff"/>
  <path d="M10 13 27 12 6 22Z" fill="#ffe1ec"/>
  <path d="M10 13 27 12 12.5 17Z" fill="#ffb3ce"/>
`;

const FLYER_SVG = `<svg viewBox="0 0 28 24" aria-hidden="true">${PLANE_INNER}<path d="M1 3 27 12 10 13Z" fill="none" stroke="var(--accent-600)" stroke-width="0.8" stroke-linejoin="round"/><path d="M10 13 27 12 6 22Z" fill="none" stroke="var(--accent-600)" stroke-width="0.8" stroke-linejoin="round"/></svg>`;

const MAX_ACTIVE_ARCS = 3;

export interface EnhanceSendButtonOptions {
  /** Compact size for inline composers (Home / Memories) */
  size?: 'sm' | 'md';
  /** Element to shake on empty submission or send failure */
  shakeTarget?: HTMLElement | null;
  /** Launch the full curved flight arc overlay (enabled on main Chat page) */
  flightArc?: boolean;
}

export interface SendButtonController {
  startFly: () => void;
  succeed: () => void;
  fail: () => void;
  shake: () => void;
}

function isReducedMotionOrTest(): boolean {
  const env = (import.meta as unknown as { env?: { VITEST?: boolean; MODE?: string } }).env;
  if (env?.VITEST || env?.MODE === 'test') return true;
  if (typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'on') return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  }
  return false;
}

function triggerShake(target: HTMLElement | null | undefined): void {
  if (!target || isReducedMotionOrTest()) return;
  target.classList.remove('c-send-shake');
  void target.offsetWidth;
  target.classList.add('c-send-shake');
  window.setTimeout(() => target.classList.remove('c-send-shake'), 420);
}

function launchFlightArc(button: HTMLButtonElement): () => void {
  if (typeof document === 'undefined' || isReducedMotionOrTest()) return () => {};
  const rect = button.getBoundingClientRect();
  if (!rect.width || !rect.height) return () => {};

  const maskId = `c-send-m-${Math.random().toString(36).slice(2, 8)}`;
  const svgNS = 'http://www.w3.org/2000/svg';
  const sky = document.createElementNS(svgNS, 'svg');
  sky.setAttribute('class', 'c-send-sky');
  sky.setAttribute('preserveAspectRatio', 'none');
  sky.setAttribute('aria-hidden', 'true');

  const flyer = document.createElement('div');
  flyer.className = 'c-send-flyer';
  flyer.innerHTML = FLYER_SVG;

  // Mount first so sky's fixed containing-block matches button coords 1:1 on mobile/WebView
  document.body.append(sky, flyer);

  const skyRect = sky.getBoundingClientRect();
  const vw = skyRect.width || window.innerWidth || 390;
  const vh = skyRect.height || window.innerHeight || 844;
  const x = rect.left - skyRect.left + rect.width / 2;
  const y = rect.top - skyRect.top + rect.height / 2;

  // Initial tangent (+18, -6) matches the resting plane's -18deg nose angle seamlessly
  const d =
    `M${x} ${y} ` +
    `C${x + 18} ${y - 6} ${x + 14} ${y - 54} ${x - 24} ${y - 90} ` +
    `C${x - 72} ${y - 134} ${x - 116} ${y - 166} ${x - 86} ${y - 222} ` +
    `C${x - 62} ${y - 266} ${x - 12} ${y - 282} ${x + 34} ${y - 316}`;

  sky.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
  sky.innerHTML = `
    <defs>
      <mask id="${maskId}" maskUnits="userSpaceOnUse" x="-60" y="-120" width="${vw + 160}" height="${vh + 160}">
        <path class="c-send-sky__mask" d="${d}" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
      </mask>
    </defs>
    <path class="c-send-sky__trail" d="${d}" mask="url(#${maskId})"/>
  `;

  const dur = 760;
  const ease = 'cubic-bezier(0.32, 0.04, 0.28, 1)';
  const canPath = typeof window.CSS?.supports === 'function' && window.CSS.supports('offset-path', 'path("M0 0L1 1")');

  if (canPath && typeof flyer.animate === 'function') {
    flyer.style.offsetPath = `path("${d}")`;
    flyer.style.offsetRotate = 'auto';
    flyer.style.offsetAnchor = 'center';
    flyer.animate(
      [
        { offsetDistance: '0%', transform: 'scale(0.84)', opacity: 1 },
        { offsetDistance: '38%', transform: 'scale(1.12)', opacity: 1, offset: 0.38 },
        { offsetDistance: '82%', transform: 'scale(0.84)', opacity: 1, offset: 0.82 },
        { offsetDistance: '100%', transform: 'scale(0.58)', opacity: 0 },
      ],
      { duration: dur, easing: ease, fill: 'forwards' },
    );
  } else if (typeof flyer.animate === 'function') {
    flyer.animate(
      [
        { transform: `translate(${x - 12}px, ${y - 10.5}px) rotate(-18deg) scale(0.84)`, opacity: 1 },
        { transform: `translate(${x + 24}px, ${y - 220}px) rotate(-35deg) scale(0.62)`, opacity: 0 },
      ],
      { duration: dur, easing: ease, fill: 'forwards' },
    );
  }

  const maskPath = sky.querySelector<SVGPathElement>('.c-send-sky__mask');
  if (maskPath && typeof maskPath.animate === 'function') {
    maskPath.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
      duration: dur,
      easing: ease,
      fill: 'forwards',
    });
  }

  const trail = sky.querySelector<SVGPathElement>('.c-send-sky__trail');
  let fadeTimer: number | null = null;
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.clearTimeout(cleanupTimer);
    if (fadeTimer !== null) window.clearTimeout(fadeTimer);
    flyer.remove();
    sky.remove();
  };

  const cleanupTimer = window.setTimeout(() => {
    if (trail) trail.style.opacity = '0';
    flyer.remove();
    fadeTimer = window.setTimeout(cleanup, 360);
  }, dur + 40);

  return cleanup;
}

export function enhanceSendButton(
  button: HTMLButtonElement,
  options: EnhanceSendButtonOptions = {},
): SendButtonController {
  button.classList.add('c-send-btn');
  if (options.size === 'sm') button.classList.add('c-send-btn--sm');
  if (options.flightArc) button.classList.add('c-send-btn--arc');

  button.innerHTML = `
    <svg class="c-send-btn__ring" viewBox="0 0 50 50" aria-hidden="true"><circle cx="25" cy="25" r="23.5"/></svg>
    <span class="c-send-btn__clip" aria-hidden="true">
      <svg class="c-send-btn__plane" viewBox="0 0 28 24" aria-hidden="true">${PLANE_INNER}</svg>
      <svg class="c-send-btn__check" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5 8.3 14.5 16 6"/></svg>
    </span>
  `;

  let flyStartedAt = 0;
  let doneTimer: number | null = null;
  let backTimer: number | null = null;
  let settleTimer: number | null = null;
  const activeArcs: Array<() => void> = [];

  const clearTimers = (): void => {
    if (doneTimer !== null) {
      window.clearTimeout(doneTimer);
      doneTimer = null;
    }
    if (backTimer !== null) {
      window.clearTimeout(backTimer);
      backTimer = null;
    }
    if (settleTimer !== null) {
      window.clearTimeout(settleTimer);
      settleTimer = null;
    }
  };

  const cancelAllArcs = (): void => {
    while (activeArcs.length > 0) {
      activeArcs.shift()?.();
    }
  };

  const startFly = (): void => {
    clearTimers();
    flyStartedAt = Date.now();
    const wasFlying = button.classList.contains('is-flying');
    button.classList.remove('is-done', 'is-back', 'is-flying');
    if (wasFlying && !isReducedMotionOrTest()) {
      void button.offsetWidth;
    }
    button.classList.add('is-flying');
    if (options.flightArc) {
      while (activeArcs.length >= MAX_ACTIVE_ARCS) {
        activeArcs.shift()?.();
      }
      const cancel = launchFlightArc(button);
      activeArcs.push(cancel);
      window.setTimeout(() => {
        const idx = activeArcs.indexOf(cancel);
        if (idx >= 0) activeArcs.splice(idx, 1);
      }, 1_200);
    }
  };

  const succeed = (): void => {
    clearTimers();
    if (isReducedMotionOrTest()) {
      button.classList.remove('is-flying', 'is-back');
      button.classList.add('is-done');
      backTimer = window.setTimeout(() => {
        backTimer = null;
        button.classList.remove('is-done');
      }, 120);
      return;
    }

    const minFlyMs = options.flightArc ? 420 : 300;
    const elapsed = Date.now() - flyStartedAt;
    const wait = Math.max(0, minFlyMs - elapsed);

    doneTimer = window.setTimeout(() => {
      doneTimer = null;
      if (!button.isConnected) return;
      button.classList.remove('is-flying');
      button.classList.add('is-done');

      backTimer = window.setTimeout(() => {
        backTimer = null;
        if (!button.isConnected) return;
        button.classList.remove('is-done');
        button.classList.add('is-back');
        settleTimer = window.setTimeout(() => {
          settleTimer = null;
          button.classList.remove('is-back');
        }, 360);
      }, 360);
    }, wait);
  };

  const fail = (): void => {
    clearTimers();
    cancelAllArcs();
    button.classList.remove('is-flying', 'is-done', 'is-back');
    triggerShake(options.shakeTarget ?? button.closest('form'));
  };

  const shake = (): void => {
    triggerShake(options.shakeTarget ?? button.closest('form'));
  };

  return { startFly, succeed, fail, shake };
}
