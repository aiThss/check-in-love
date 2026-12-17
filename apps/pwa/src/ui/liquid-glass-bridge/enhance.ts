/**
 * ui/liquid-glass-bridge/enhance.ts — Pure-TS progressive enhancers cho các màn hình.
 *
 * Nguyên tắc hiệu năng mobile thật (Android WebView / 3x DPR):
 * - File này KHÔNG import React / Tailwind / WebGL2 (0 KB cho Theme Puzzle).
 * - Các thẻ nội dung nằm trong trang cuộn dùng chế độ `'surface'` (kính CSS v3 siêu nhẹ,
 *   KHÔNG chạy dom-snapshot WebGL2 lúc cuộn → giữ trọn 60-120fps kể cả khi vuốt nhanh).
 * - Chế độ `'webgl'` chỉ dùng cho thẻ điểm nhấn gọn/tĩnh hoặc trang showcase, kèm
 *   IntersectionObserver tự giải phóng khi cuộn khuất màn hình.
 * - Các overlay theo thao tác (Dialog, DropdownMenu bấm giữ, Popover, Toaster, DateReel,
 *   Select) chỉ mount WebGL2 khi mở và unmount ngay khi đóng → 0% chi phí lúc cuộn.
 */

import { isLiquidGlassStyle, onUiStyleChange } from '../style-theme';
import { loadLiquidGlassBridge } from './island';
import type {
  GlassAccordionBridgeOptions,
  GlassDropdownBridgeOptions,
  GlassMenuItemOption,
  GlassPopoverBridgeOptions,
  GlassSearchBridgeOptions,
  GlassSelectBridgeOptions,
} from './index';

export interface UpgradeCardOptions {
  /** 'surface' (mặc định): kính CSS v3 không lag khi cuộn; 'webgl': WebGL2 thật kèm IntersectionObserver */
  mode?: 'surface' | 'webgl';
  className?: string;
  material?: 'clear' | 'tinted';
  live?: boolean;
  blur?: number;
  ariaLabel?: string;
}

/**
 * Nâng cấp thẻ nội dung khi ở Theme Liquid Glass:
 * - Mặc định dùng `.lg-content-card` (mượt 120fps trên mobile, giữ nguyên 100% bố cục & viền bên trong).
 * - Khi `mode: 'webgl'` dùng `<GlassCard>` WebGL2 thật và tự tháo khi rời viewport.
 */
export function upgradeGlassCard(cardEl: HTMLElement, options: UpgradeCardOptions = {}): void {
  const mode = options.mode ?? 'surface';
  if (mode === 'surface') {
    const syncSurface = (): void => {
      cardEl.classList.toggle('lg-content-card', isLiquidGlassStyle());
    };
    syncSurface();
    onUiStyleChange(() => {
      if (cardEl.isConnected) syncSurface();
    });
    return;
  }

  if (cardEl.dataset.lgCardManaged === '1') return;
  cardEl.dataset.lgCardManaged = '1';

  let innerWrap: HTMLDivElement | null = null;
  let slotHost: HTMLDivElement | null = null;
  let handle: { destroy: () => void } | null = null;
  let token = 0;

  const unmountWebgl = (): void => {
    handle?.destroy();
    handle = null;
    if (innerWrap) {
      while (innerWrap.firstChild) cardEl.appendChild(innerWrap.firstChild);
      innerWrap.remove();
      innerWrap = null;
    }
    slotHost?.remove();
    slotHost = null;
    cardEl.classList.remove('is-lg-card-host');
  };

  const sync = (): void => {
    const seq = ++token;
    if (!isLiquidGlassStyle()) {
      unmountWebgl();
      return;
    }

    void loadLiquidGlassBridge().then((lg) => {
      if (seq !== token || !isLiquidGlassStyle()) return;
      if (!innerWrap) {
        innerWrap = document.createElement('div');
        innerWrap.className = 'lg-card-inner';
        while (cardEl.firstChild) innerWrap.appendChild(cardEl.firstChild);
      }
      if (!slotHost) {
        slotHost = document.createElement('div');
        slotHost.className = 'lg-card-slot';
        cardEl.appendChild(slotHost);
      }
      cardEl.classList.add('is-lg-card-host');
      handle?.destroy();
      handle = lg.mountGlassCard(slotHost, {
        contentNode: innerWrap,
        className: options.className,
        material: options.material ?? 'clear',
        live: options.live ?? false,
        blur: options.blur ?? 3,
        ariaLabel: options.ariaLabel,
      });
    });
  };

  if (isLiquidGlassStyle()) sync();
  onUiStyleChange(() => {
    if (cardEl.isConnected) sync();
  });
}

/** Nâng cấp con số (chuỗi ngày, số ngày yêu, đếm ngược) sang trống số `<GlassCounter>`. */
export function upgradeGlassCounter(el: HTMLElement, value: number, suffix = ''): void {
  const safeVal = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  let handle: { update: (next: { value: number; locales?: string }) => void; destroy: () => void } | null = null;
  let numHost: HTMLSpanElement | null = null;
  let token = 0;

  const renderPlain = () => {
    el.textContent = `${safeVal.toLocaleString('vi-VN')}${suffix}`;
  };

  const sync = (): void => {
    const seq = ++token;
    if (!isLiquidGlassStyle()) {
      handle?.destroy();
      handle = null;
      numHost?.remove();
      numHost = null;
      renderPlain();
      return;
    }
    void loadLiquidGlassBridge().then((lg) => {
      if (seq !== token || !isLiquidGlassStyle()) return;
      handle?.destroy();
      handle = null;
      numHost = document.createElement('span');
      numHost.className = 'inline-flex items-baseline';
      el.replaceChildren(numHost);
      if (suffix) {
        const suffixSpan = document.createElement('span');
        suffixSpan.textContent = suffix;
        el.appendChild(suffixSpan);
      }
      handle = lg.mountGlassCounter(numHost, { value: safeVal, locales: 'vi-VN' });
    });
  };

  renderPlain();
  if (isLiquidGlassStyle()) sync();
  onUiStyleChange(() => {
    if (el.isConnected) sync();
  });
}

/** Chỉ chạy callback mount khi phần tử vào khung nhìn (tránh khởi tạo WebGL2 ngoài màn hình). */
function whenVisible(el: HTMLElement, onVisible: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onVisible();
    return () => {};
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        onVisible();
      }
    },
    { rootMargin: '120px 0px' },
  );
  io.observe(el);
  return () => io.disconnect();
}

/** Gắn `<GlassSelect>` khi ở Liquid Glass (ẩn fallback bên trong host). */
export function enhanceGlassSelect(
  host: HTMLElement,
  fallbackEl: HTMLElement,
  options: GlassSelectBridgeOptions,
): void {
  let slot: HTMLDivElement | null = null;
  let handle: { destroy: () => void } | null = null;
  let token = 0;

  const sync = (): void => {
    const seq = ++token;
    if (!isLiquidGlassStyle()) {
      handle?.destroy();
      handle = null;
      slot?.remove();
      slot = null;
      fallbackEl.hidden = false;
      return;
    }
    void loadLiquidGlassBridge().then((lg) => {
      if (seq !== token || !isLiquidGlassStyle()) return;
      handle?.destroy();
      if (!slot) {
        slot = document.createElement('div');
        slot.className = 'lg-select-slot';
        host.appendChild(slot);
      }
      fallbackEl.hidden = true;
      handle = lg.mountGlassSelect(slot, options);
    });
  };

  if (isLiquidGlassStyle()) sync();
  onUiStyleChange(() => {
    if (host.isConnected) sync();
  });
}

/** Gắn `<GlassSearch>` (kèm popup dài ra đa tầng) thay cho thanh tìm kiếm thuần khi ở Liquid Glass. */
export function enhanceGlassSearch(
  host: HTMLElement,
  fallbackEl: HTMLElement,
  getOptions: () => GlassSearchBridgeOptions,
): { refresh: () => void } {
  let slot: HTMLDivElement | null = null;
  let handle: { update: (next: GlassSearchBridgeOptions) => void; destroy: () => void } | null = null;
  let token = 0;

  const sync = (): void => {
    const seq = ++token;
    if (!isLiquidGlassStyle()) {
      handle?.destroy();
      handle = null;
      slot?.remove();
      slot = null;
      fallbackEl.hidden = false;
      return;
    }
    void loadLiquidGlassBridge().then((lg) => {
      if (seq !== token || !isLiquidGlassStyle()) return;
      if (!slot) {
        slot = document.createElement('div');
        slot.className = 'lg-search-slot';
        host.appendChild(slot);
      }
      fallbackEl.hidden = true;
      const opts = getOptions();
      if (handle) handle.update(opts);
      else handle = lg.mountGlassSearch(slot, opts);
    });
  };

  if (isLiquidGlassStyle()) sync();
  onUiStyleChange(() => {
    if (host.isConnected) sync();
  });

  return {
    refresh: () => {
      if (isLiquidGlassStyle() && handle) handle.update(getOptions());
    },
  };
}

/** Gắn `<GlassAccordion>` khi ở Liquid Glass (lazy theo IntersectionObserver). */
export function enhanceGlassAccordion(
  host: HTMLElement,
  fallbackEl: HTMLElement,
  options: GlassAccordionBridgeOptions,
): void {
  let slot: HTMLDivElement | null = null;
  let handle: { destroy: () => void } | null = null;
  let stopVis: (() => void) | null = null;
  let token = 0;

  const sync = (): void => {
    const seq = ++token;
    stopVis?.();
    stopVis = null;
    if (!isLiquidGlassStyle()) {
      handle?.destroy();
      handle = null;
      slot?.remove();
      slot = null;
      fallbackEl.hidden = false;
      return;
    }
    stopVis = whenVisible(host, () => {
      if (seq !== token || !isLiquidGlassStyle()) return;
      void loadLiquidGlassBridge().then((lg) => {
        if (seq !== token || !isLiquidGlassStyle()) return;
        handle?.destroy();
        if (!slot) {
          slot = document.createElement('div');
          slot.className = 'lg-accordion-slot';
          host.appendChild(slot);
        }
        fallbackEl.hidden = true;
        handle = lg.mountGlassAccordion(slot, options);
      });
    });
  };

  if (isLiquidGlassStyle()) sync();
  onUiStyleChange(() => {
    if (host.isConnected) sync();
  });
}

/** Gắn `<GlassPopover>` khi ở Liquid Glass (ẩn nút fallback). */
export function enhanceGlassPopover(
  host: HTMLElement,
  fallbackEl: HTMLElement,
  options: GlassPopoverBridgeOptions,
): void {
  let slot: HTMLSpanElement | null = null;
  let handle: { destroy: () => void } | null = null;
  let token = 0;

  const sync = (): void => {
    const seq = ++token;
    if (!isLiquidGlassStyle()) {
      handle?.destroy();
      handle = null;
      slot?.remove();
      slot = null;
      fallbackEl.hidden = false;
      return;
    }
    void loadLiquidGlassBridge().then((lg) => {
      if (seq !== token || !isLiquidGlassStyle()) return;
      handle?.destroy();
      if (!slot) {
        slot = document.createElement('span');
        slot.className = 'lg-popover-slot';
        host.appendChild(slot);
      }
      fallbackEl.hidden = true;
      handle = lg.mountGlassPopover(slot, options);
    });
  };

  if (isLiquidGlassStyle()) sync();
  onUiStyleChange(() => {
    if (host.isConnected) sync();
  });
}

/** Gắn `<GlassDropdownMenu>` khi ở Liquid Glass (ẩn trigger fallback). */
export function enhanceGlassDropdownMenu(
  host: HTMLElement,
  fallbackEl: HTMLElement,
  options: GlassDropdownBridgeOptions,
): void {
  let slot: HTMLSpanElement | null = null;
  let handle: { destroy: () => void } | null = null;
  let token = 0;

  const sync = (): void => {
    const seq = ++token;
    if (!isLiquidGlassStyle()) {
      handle?.destroy();
      handle = null;
      slot?.remove();
      slot = null;
      fallbackEl.hidden = false;
      return;
    }
    void loadLiquidGlassBridge().then((lg) => {
      if (seq !== token || !isLiquidGlassStyle()) return;
      handle?.destroy();
      if (!slot) {
        slot = document.createElement('span');
        slot.className = 'lg-dropdown-slot';
        host.appendChild(slot);
      }
      fallbackEl.hidden = true;
      handle = lg.mountGlassDropdownMenu(slot, options);
    });
  };

  if (isLiquidGlassStyle()) sync();
  onUiStyleChange(() => {
    if (host.isConnected) sync();
  });
}

/** Mở GlassDropdownMenu ngữ cảnh tại vị trí chạm/bấm giữ (ví dụ bong bóng Chat). */
export function openGlassLongPressMenu(
  anchorEl: HTMLElement | null,
  title: string,
  items: readonly GlassMenuItemOption[],
  onClose?: () => void,
): { close: () => void } {
  let closer: (() => void) | null = null;
  let closedEarly = false;
  const rect = anchorEl?.getBoundingClientRect() ?? {
    left: Math.round(window.innerWidth / 2 - 80),
    top: Math.round(window.innerHeight / 2 - 20),
    width: 160,
    height: 40,
  };
  void loadLiquidGlassBridge().then((lg) => {
    if (closedEarly) return;
    closer = lg.openGlassContextMenuAt(rect, title, items, onClose);
  });
  return {
    close: () => {
      closedEarly = true;
      closer?.();
    },
  };
}
