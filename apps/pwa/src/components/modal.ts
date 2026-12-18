import { closeHistoryLayer, openHistoryLayer } from '../router';

// ── Modal (v2 Harmonized with Focus Trap, ESC & History Layer) ────────────────

export interface ModalOptions {
  title: string;
  content: HTMLElement | string;
  confirmText?: string;
  cancelText?: string;
  onConfirm?: () => void | Promise<void>;
  onCancel?: () => void;
  danger?: boolean;
  center?: boolean;
  /** CSS class(es) to add directly to the overlay element at creation time */
  overlayClass?: string;
  /** CSS class(es) to add directly to the modal element at creation time */
  modalClass?: string;
  /** Whether to auto-focus the first focusable element inside the modal (default: true). */
  autoFocus?: boolean;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let activeOverlay: HTMLElement | null = null;
let activeHistoryLayerId: string | null = null;
let activeKeyHandler: ((event: KeyboardEvent) => void) | null = null;
let activeResizeCleanup: (() => void) | null = null;
let previousFocusedEl: HTMLElement | null = null;

function isAndroidWrapperEnv(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('android-wrapper')) {
    return true;
  }
  return typeof navigator !== 'undefined' && /LoveCheckAndroidWrapper/i.test(navigator.userAgent);
}

function readRootCssPx(name: string): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
    const parsed = Number.parseFloat(raw || '0');
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function resolveModalViewport(): { width: number; height: number; statusBar: number; navBar: number } {
  const vvW = window.visualViewport?.width ?? 0;
  const vvH = window.visualViewport?.height ?? 0;
  const width = Math.max(240, Math.round(Math.max(vvW, window.innerWidth || 0, document.documentElement.clientWidth || 0)));
  const height = Math.max(360, Math.round(Math.max(vvH, window.innerHeight || 0, document.documentElement.clientHeight || 0)));
  return {
    width,
    height,
    statusBar: readRootCssPx('--android-status-bar'),
    navBar: readRootCssPx('--android-nav-bar'),
  };
}

function applyAndroidSafeModalBounds(overlay: HTMLElement, modal: HTMLElement): void {
  const isDetailModal = modal.classList.contains('modal-checkin-detail');
  if (isDetailModal) {
    modal.style.setProperty('height', 'auto', 'important');
    modal.style.setProperty('min-height', '0px', 'important');
    modal.style.setProperty('max-height', 'none', 'important');
    modal.style.setProperty('overflow-y', 'visible', 'important');
    return;
  }

  const { width: viewportWidth, height: viewportHeight, statusBar, navBar } = resolveModalViewport();
  const topPadding = Math.max(16, Math.round(statusBar + 8));
  const bottomPadding = Math.max(16, Math.round(navBar + 8));
  const usableHeight = Math.max(240, viewportHeight - topPadding - bottomPadding);

  // Explicit inline pixel bounds override Android WebView's injected
  // `max-height: calc(100vh - 48px)` important rule which collapses centered modals
  // on affected Chromium WebViews (leaving only the modal title visible).
  modal.style.setProperty('display', 'block', 'important');
  modal.style.setProperty('box-sizing', 'border-box', 'important');
  modal.style.setProperty('height', 'auto', 'important');
  modal.style.setProperty('min-height', '0px', 'important');
  modal.style.setProperty('max-height', `${usableHeight}px`, 'important');
  modal.style.setProperty('overflow-x', 'hidden', 'important');
  modal.style.setProperty('overflow-y', 'auto', 'important');
  modal.style.setProperty('flex', '0 0 auto', 'important');

  if (isAndroidWrapperEnv()) {
    const sidePadding = 16;
    const capWidth = modal.classList.contains('c-ep-dialog') ? 380 : 440;
    const modalWidth = Math.max(180, Math.min(capWidth, viewportWidth - sidePadding * 2));

    overlay.style.setProperty('position', 'fixed', 'important');
    overlay.style.setProperty('top', '0px', 'important');
    overlay.style.setProperty('right', '0px', 'important');
    overlay.style.setProperty('bottom', '0px', 'important');
    overlay.style.setProperty('left', '0px', 'important');
    overlay.style.setProperty('width', 'auto', 'important');
    overlay.style.setProperty('height', 'auto', 'important');
    overlay.style.setProperty('min-height', '0px', 'important');
    overlay.style.setProperty('box-sizing', 'border-box', 'important');
    overlay.style.setProperty('padding', `${topPadding}px ${sidePadding}px ${bottomPadding}px`, 'important');

    modal.style.setProperty('width', `${modalWidth}px`, 'important');
    modal.style.setProperty('max-width', `${modalWidth}px`, 'important');
    modal.style.setProperty('animation', 'none', 'important');
    modal.style.setProperty('transform', 'none', 'important');
    modal.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
    modal.style.setProperty('backdrop-filter', 'none', 'important');
    void modal.offsetHeight;
  }
}

function removeOverlay(
  overlay: HTMLElement,
  keyHandler: (event: KeyboardEvent) => void,
  resizeCleanup?: () => void,
): void {
  document.removeEventListener('keydown', keyHandler);
  resizeCleanup?.();
  overlay.remove();

  if (activeOverlay === overlay) {
    activeOverlay = null;
    activeHistoryLayerId = null;
    activeKeyHandler = null;
    activeResizeCleanup = null;
  }
  if (!activeOverlay) {
    document.body.style.overflow = '';
    previousFocusedEl?.focus?.({ preventScroll: true });
    previousFocusedEl = null;
  }
}

export function showModal(options: ModalOptions): void {
  previousFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const overlay = document.createElement('div');
  const overlayClasses = ['modal-overlay', 'c-modal-overlay-v2'];
  if (options.center) overlayClasses.push('modal-center');
  if (options.overlayClass) overlayClasses.push(...options.overlayClass.split(' '));
  overlay.className = overlayClasses.join(' ');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', options.title);

  const modal = document.createElement('div');
  const modalClasses = ['modal', 'c-modal-v2', 'animate-scale-in'];
  if (options.modalClass) modalClasses.push(...options.modalClass.split(' '));
  modal.className = modalClasses.join(' ');

  // Title
  const title = document.createElement('h2');
  title.className = 'modal-title';
  title.textContent = options.title;
  modal.appendChild(title);

  // Content
  if (typeof options.content === 'string') {
    const p = document.createElement('p');
    p.style.cssText = 'font-size:var(--text-base);color:var(--ink-2);line-height:var(--leading-normal);margin:0;';
    p.textContent = options.content;
    modal.appendChild(p);
  } else {
    modal.appendChild(options.content);
  }

  // Actions
  if (options.confirmText || options.cancelText) {
    const actions = document.createElement('div');
    actions.className = 'modal-actions';

    if (options.cancelText !== undefined || options.onConfirm) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn-ghost c-btn c-btn--ghost c-btn--sm';
      cancelBtn.textContent = options.cancelText ?? 'Hủy';
      cancelBtn.addEventListener('click', () => {
        options.onCancel?.();
        closeModal();
      });
      actions.appendChild(cancelBtn);
    }

    if (options.confirmText) {
      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = options.danger
        ? 'btn-primary c-btn c-btn--danger c-btn--sm'
        : 'btn-primary c-btn c-btn--primary c-btn--sm';
      confirmBtn.textContent = options.confirmText;
      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = `<span class="c-btn__spinner" aria-hidden="true"></span>`;
        try {
          await options.onConfirm?.();
          closeModal();
        } catch {
          confirmBtn.disabled = false;
          confirmBtn.textContent = options.confirmText!;
        }
      });
      actions.appendChild(confirmBtn);
    }

    modal.appendChild(actions);
  }

  overlay.appendChild(modal);

  // Close on backdrop click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      options.onCancel?.();
      closeModal();
    }
  });

  // Close on Escape + Accessible Focus Trap
  const keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      options.onCancel?.();
      closeModal();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = Array.from(modal.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  document.addEventListener('keydown', keyHandler);

  const syncModalBounds = (): void => applyAndroidSafeModalBounds(overlay, modal);
  const cleanupResize = (): void => {
    window.removeEventListener('resize', syncModalBounds);
    window.removeEventListener('orientationchange', syncModalBounds);
    window.visualViewport?.removeEventListener('resize', syncModalBounds);
  };

  const historyLayerId = openHistoryLayer((reason) => {
    if (reason === 'back') options.onCancel?.();
    removeOverlay(overlay, keyHandler, cleanupResize);
  });

  syncModalBounds();
  (document.getElementById('modal-root') ?? document.body).appendChild(overlay);
  window.addEventListener('resize', syncModalBounds, { passive: true });
  window.addEventListener('orientationchange', syncModalBounds, { passive: true });
  window.visualViewport?.addEventListener('resize', syncModalBounds, { passive: true });

  activeOverlay = overlay;
  activeHistoryLayerId = historyLayerId;
  activeKeyHandler = keyHandler;
  activeResizeCleanup = cleanupResize;

  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => {
    if (!overlay.isConnected) return;
    syncModalBounds();
    if (options.autoFocus !== false) {
      modal.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus({ preventScroll: true });
    }
  });
}

export function closeModal(): void {
  const overlay = activeOverlay;
  const historyLayerId = activeHistoryLayerId;
  const keyHandler = activeKeyHandler;
  const resizeCleanup = activeResizeCleanup;
  if (!overlay || !keyHandler) return;

  removeOverlay(overlay, keyHandler, resizeCleanup ?? undefined);
  if (historyLayerId) closeHistoryLayer(historyLayerId);
}
