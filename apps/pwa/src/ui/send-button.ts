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

  const vw = window.innerWidth || 390;
  const vh = window.innerHeight || 844;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;

  const d =
    `M${x} ${y} ` +
    `C${x - 28} ${y - 58} ${x - 135} ${y - 68} ${x - 135} ${y - 134} ` +
    `C${x - 135} ${y - 196} ${x - 66} ${y - 204} ${x - 56} ${y - 156} ` +
    `C${x - 48} ${y - 114} ${x - 116} ${y - 104} ${x - 112} ${y - 160} ` +
    `C${x - 108} ${y - 220} ${x - 12} ${y - 262} ${x + 84} ${y - 310}`;

  const maskId = `c-send-m-${Math.random().toString(36).slice(2, 8)}`;
  const svgNS = 'http://www.w3.org/2000/svg';
  const sky = document.createElementNS(svgNS, 'svg');
  sky.setAttribute('class', 'c-send-sky');
  sky.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
  sky.setAttribute('aria-hidden', 'true');
  sky.innerHTML = `
    <defs>
      <mask id="${maskId}" maskUnits="userSpaceOnUse" x="-60" y="-120" width="${vw + 160}" height="${vh + 160}">
        <path class="c-send-sky__mask" d="${d}" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
      </mask>
    </defs>
    <path class="c-send-sky__trail" d="${d}" mask="url(#${maskId})"/>
  `;

  const flyer = document.createElement('div');
  flyer.className = 'c-send-flyer';
  flyer.innerHTML = FLYER_SVG;

  document.body.append(sky, flyer);

  const dur = 1100;
  const ease = 'cubic-bezier(0.45, 0, 0.3, 1)';
  const canPath = typeof window.CSS?.supports === 'function' && window.CSS.supports('offset-path', 'path("M0 0L1 1")');

  if (canPath && typeof flyer.animate === 'function') {
    flyer.style.offsetPath = `path("${d}")`;
    flyer.style.offsetRotate = 'auto';
    flyer.animate(
      [
        { offsetDistance: '0%', transform: 'scale(0.75)' },
        { offsetDistance: '35%', transform: 'scale(1.2)', offset: 0.35 },
        { offsetDistance: '100%', transform: 'scale(0.68)' },
      ],
      { duration: dur, easing: ease, fill: 'forwards' },
    );
  } else if (typeof flyer.animate === 'function') {
    flyer.animate(
      [
        { transform: `translate(${x - 15}px, ${y - 13}px) scale(0.8)` },
        { transform: `translate(${x + 70}px, ${y - 260}px) rotate(-35deg) scale(0.68)`, opacity: 0 },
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
  const cleanupTimer = window.setTimeout(() => {
    if (trail) trail.style.opacity = '0';
    flyer.remove();
    window.setTimeout(() => sky.remove(), 420);
  }, dur + 60);

  return () => {
    window.clearTimeout(cleanupTimer);
    flyer.remove();
    sky.remove();
  };
}

export function enhanceSendButton(
  button: HTMLButtonElement,
  options: EnhanceSendButtonOptions = {},
): SendButtonController {
  button.classList.add('c-send-btn');
  if (options.size === 'sm') button.classList.add('c-send-btn--sm');

  button.innerHTML = `
    <svg class="c-send-btn__ring" viewBox="0 0 50 50" aria-hidden="true"><circle cx="25" cy="25" r="23"/></svg>
    <svg class="c-send-btn__plane" viewBox="0 0 28 24" aria-hidden="true">${PLANE_INNER}</svg>
    <svg class="c-send-btn__check" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5 8.3 14.5 16 6"/></svg>
  `;

  let flyStartedAt = 0;
  let doneTimer: number | null = null;
  let backTimer: number | null = null;
  let cancelArc: (() => void) | null = null;

  const clearTimers = (): void => {
    if (doneTimer !== null) {
      window.clearTimeout(doneTimer);
      doneTimer = null;
    }
    if (backTimer !== null) {
      window.clearTimeout(backTimer);
      backTimer = null;
    }
  };

  const startFly = (): void => {
    clearTimers();
    cancelArc?.();
    cancelArc = null;
    flyStartedAt = Date.now();
    button.classList.remove('is-done', 'is-back');
    button.classList.add('is-flying');
    if (options.flightArc) {
      cancelArc = launchFlightArc(button);
    }
  };

  const succeed = (): void => {
    clearTimers();
    if (isReducedMotionOrTest()) {
      button.classList.remove('is-flying', 'is-back');
      button.classList.add('is-done');
      backTimer = window.setTimeout(() => {
        button.classList.remove('is-done');
      }, 120);
      return;
    }

    const minFlyMs = options.flightArc ? 900 : 520;
    const elapsed = Date.now() - flyStartedAt;
    const wait = Math.max(0, minFlyMs - elapsed);

    doneTimer = window.setTimeout(() => {
      doneTimer = null;
      button.classList.remove('is-flying');
      button.classList.add('is-done');

      backTimer = window.setTimeout(() => {
        backTimer = null;
        if (!button.isConnected) return;
        button.classList.remove('is-done');
        button.classList.add('is-back');
        window.setTimeout(() => button.classList.remove('is-back'), 580);
      }, 650);
    }, wait);
  };

  const fail = (): void => {
    clearTimers();
    cancelArc?.();
    cancelArc = null;
    button.classList.remove('is-flying', 'is-done', 'is-back');
    triggerShake(options.shakeTarget ?? button.closest('form'));
  };

  const shake = (): void => {
    triggerShake(options.shakeTarget ?? button.closest('form'));
  };

  return { startFly, succeed, fail, shake };
}
