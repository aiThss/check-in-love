/**
 * ui/glass-tabs-enhance.ts — thay một nhóm nút chọn option có sẵn bằng GlassTabs
 * (thấu kính kính lỏng trượt, bê nguyên xi từ clik-shortener).
 *
 * Nút gốc vẫn nằm trong DOM (ẩn đi) và vẫn giữ toàn bộ logic của trang: chọn trên kính
 * → gọi `.click()` lên nút gốc; nút gốc đổi trạng thái → kính cập nhật theo.
 * React/WebGL2 chỉ được tải lười ở lần đầu cần dùng.
 */
import type { GlassCardSurfaceOptions, GlassTabsBridgeOptions, IslandHandle } from './liquid-glass-bridge';

type Bridge = typeof import('./liquid-glass-bridge');

let bridgePromise: Promise<Bridge> | null = null;

function loadBridge(): Promise<Bridge> {
  bridgePromise ??= import('./liquid-glass-bridge');
  return bridgePromise;
}

export interface GlassTabsEnhanceOptions {
  /** Kính trải hết chiều ngang, các ô chia đều. */
  full?: boolean;
  /** Đệm ngang hẹp (bộ chọn nằm chung hàng). */
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

function isSelected(el: HTMLElement): boolean {
  return (
    el.classList.contains('active') ||
    el.classList.contains('is-active') ||
    el.getAttribute('aria-selected') === 'true' ||
    el.getAttribute('aria-pressed') === 'true'
  );
}

export function enhanceWithGlassTabs(
  group: HTMLElement,
  itemSelector: string,
  options: GlassTabsEnhanceOptions = {},
): void {
  if (typeof window === 'undefined' || group.dataset.lgTabs || import.meta.env?.MODE === 'test') return;
  group.dataset.lgTabs = 'pending';

  const items = (): HTMLElement[] =>
    Array.from(group.querySelectorAll<HTMLElement>(itemSelector)).filter((el) => !el.closest('.lg-tabs-slot'));

  const read = () => {
    const list = items();
    return {
      count: list.length,
      labels: list.map((el) => (el.getAttribute('data-glass-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim()),
      index: Math.max(0, list.findIndex(isSelected)),
    };
  };

  const start = (lg: Bridge, tries = 0): void => {
    if (!group.isConnected) {
      if (tries < 120) requestAnimationFrame(() => start(lg, tries + 1));
      else delete group.dataset.lgTabs;
      return;
    }
    let state = read();
    if (state.count < 2) {
      delete group.dataset.lgTabs;
      return;
    }

    const build = (): GlassTabsBridgeOptions => ({
      ariaLabel: group.getAttribute('aria-label') ?? 'Lựa chọn',
      items: state.labels.map((label, i) => ({ value: String(i), label })),
      value: String(state.index),
      fullWidth: Boolean(options.full),
      compact: Boolean(options.compact),
      size: options.size,
      onChange: (next) => {
        const target = items()[Number(next)];
        if (target && !isSelected(target)) target.click();
      },
    });

    const slot = document.createElement('div');
    slot.className = 'lg-tabs-slot';
    group.appendChild(slot);
    const handle = lg.mountGlassTabs(slot, build());
    group.classList.add('lg-tabs-host');
    if (!options.full) group.classList.add('lg-tabs-inline');
    group.dataset.lgTabs = 'on';

    const observer = new MutationObserver(() => {
      if (!slot.isConnected) {
        observer.disconnect();
        return;
      }
      const next = read();
      if (next.index !== state.index || next.labels.join('\u0000') !== state.labels.join('\u0000')) {
        state = next;
        handle.update(build());
      }
    });
    for (const el of items()) {
      observer.observe(el, {
        attributes: true,
        attributeFilter: ['class', 'aria-selected', 'aria-pressed'],
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
  };

  void loadBridge()
    .then((lg) => start(lg))
    .catch(() => {
      delete group.dataset.lgTabs;
    });
}

export interface GlassCardEnhanceOptions extends GlassCardSurfaceOptions {
  /** Chờ animation trượt hoàn tất trước khi chụp nền WebGL2 (ms). */
  delayMs?: number;
}

export interface GlassCardEnhanceHandle {
  remeasure: () => void;
  destroy: () => void;
}

/**
 * Gắn nền kính lỏng WebGL2 (`GlassCard`) phía sau một khung DOM thuần (như board bấm giữ tin nhắn).
 * Trước khi WebGL2 sẵn sàng (hoặc trong môi trường test / không có WebGL2), CSS kính mờ vẫn hiển thị ngay.
 */
export function enhanceWithGlassCard(
  host: HTMLElement,
  options: GlassCardEnhanceOptions = {},
): GlassCardEnhanceHandle {
  const noop: GlassCardEnhanceHandle = { remeasure: () => {}, destroy: () => {} };
  if (typeof window === 'undefined' || import.meta.env?.MODE === 'test') return noop;

  let disposed = false;
  let timer: number | null = null;
  let handle: IslandHandle<GlassCardSurfaceOptions> | null = null;
  let backdropEl: HTMLDivElement | null = null;
  let readyObserver: MutationObserver | null = null;

  const triggerMeasure = (): void => {
    const glassHost = backdropEl?.querySelector<HTMLElement>('[data-glass-host]');
    if (glassHost) {
      glassHost.dispatchEvent(new Event('glass-measure'));
    }
  };

  const syncReadyClass = (): void => {
    const ready = Boolean(backdropEl?.querySelector('[data-glass-host][data-glass-ready]'));
    host.classList.toggle('has-lg-card-ready', ready);
  };

  const mountNow = (lg: Bridge): void => {
    if (disposed || !host.isConnected) return;
    backdropEl = document.createElement('div');
    backdropEl.className = 'lg-card-backdrop';
    backdropEl.setAttribute('aria-hidden', 'true');
    host.prepend(backdropEl);
    handle = lg.mountGlassCardSurface(backdropEl, {
      rounded: options.rounded ?? 'card',
      blur: options.blur ?? 4,
      tint: options.tint,
      live: options.live ?? false,
    });
    if (typeof MutationObserver !== 'undefined') {
      readyObserver = new MutationObserver(() => syncReadyClass());
      readyObserver.observe(backdropEl, {
        attributes: true,
        attributeFilter: ['data-glass-ready'],
        subtree: true,
      });
    }
    syncReadyClass();
  };

  const delayMs = options.delayMs ?? 0;
  void loadBridge()
    .then((lg) => {
      if (disposed) return;
      if (delayMs > 0) {
        timer = window.setTimeout(() => {
          timer = null;
          mountNow(lg);
        }, delayMs);
      } else {
        mountNow(lg);
      }
    })
    .catch(() => {
      // Giữ lớp kính mờ CSS mặc định nếu chunk không tải được
    });

  return {
    remeasure: () => {
      if (disposed) return;
      requestAnimationFrame(() => {
        if (!disposed) triggerMeasure();
      });
    },
    destroy: () => {
      disposed = true;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      readyObserver?.disconnect();
      readyObserver = null;
      host.classList.remove('has-lg-card-ready');
      handle?.destroy();
      handle = null;
      backdropEl?.remove();
      backdropEl = null;
    },
  };
}
