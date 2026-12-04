/*
 * From Uiverse.io by nazar-gavrylyk - https://uiverse.io/nazar-gavrylyk/evil-dragon-24
 * MIT License, Copyright (c) nazar-gavrylyk (Nazar)
 */

import '../styles/10-components/download-pill.css';

const DOWNLOAD_ARROW_SVG = `
  <svg class="c-dl-pill__icon" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
    <path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 19V5m0 14-4-4m4 4 4-4"></path>
  </svg>
`;

const CHECK_SVG = `
  <svg class="c-dl-pill__check" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
    <path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" d="M5 12.5 9.5 17 19 7.5"></path>
  </svg>
`;

export interface DownloadPillOptions {
  label: string;
  doneLabel?: string;
  variant?: 'pill' | 'compact';
  autoResetMs?: number;
}

export interface DownloadPillController {
  run: (task: () => Promise<void> | void) => Promise<void>;
  setLabel: (label: string) => void;
  reset: () => void;
}

function isReducedOrTest(): boolean {
  const env = (import.meta as unknown as { env?: { VITEST?: boolean; MODE?: string } }).env;
  if (env?.VITEST || env?.MODE === 'test') return true;
  if (typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'on') return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  }
  return false;
}

export function enhanceDownloadButton(
  button: HTMLButtonElement,
  options: DownloadPillOptions,
): DownloadPillController {
  button.classList.add('c-dl-pill');
  if (options.variant === 'compact') {
    button.classList.add('c-dl-pill--compact');
  }

  button.innerHTML = `
    <span class="c-dl-pill__circle" aria-hidden="true">
      ${DOWNLOAD_ARROW_SVG}
      <span class="c-dl-pill__square"></span>
      ${CHECK_SVG}
    </span>
    <span class="c-dl-pill__title"></span>
    <span class="c-dl-pill__done"></span>
  `;

  const titleEl = button.querySelector<HTMLElement>('.c-dl-pill__title')!;
  const doneEl = button.querySelector<HTMLElement>('.c-dl-pill__done')!;
  titleEl.textContent = options.label;
  doneEl.textContent = options.doneLabel ?? 'Đã lưu';

  let running = false;
  let resetTimer: number | null = null;

  const clearResetTimer = (): void => {
    if (resetTimer !== null) {
      window.clearTimeout(resetTimer);
      resetTimer = null;
    }
  };

  const reset = (): void => {
    clearResetTimer();
    running = false;
    button.disabled = false;
    button.classList.remove('is-running', 'is-done');
  };

  const setLabel = (label: string): void => {
    titleEl.textContent = label;
    button.setAttribute('aria-label', label);
  };

  const run = async (task: () => Promise<void> | void): Promise<void> => {
    if (running) return;
    clearResetTimer();
    running = true;
    button.disabled = true;
    button.classList.remove('is-done');
    button.classList.add('is-running');

    const startedAt = Date.now();
    const minSpinMs = isReducedOrTest() ? 0 : 1550;

    try {
      await task();
      const remaining = Math.max(0, minSpinMs - (Date.now() - startedAt));
      if (remaining > 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, remaining));
      }
      if (!button.isConnected) return;
      button.classList.remove('is-running');
      button.classList.add('is-done');
      button.disabled = false;
      running = false;

      const autoResetMs = options.autoResetMs ?? 2400;
      if (autoResetMs > 0 && !isReducedOrTest()) {
        resetTimer = window.setTimeout(() => {
          resetTimer = null;
          button.classList.remove('is-done');
        }, autoResetMs);
      }
    } catch (error) {
      reset();
      throw error;
    }
  };

  return { run, setLabel, reset };
}
