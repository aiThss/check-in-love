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
  _host: HTMLElement,
  _options: GlassCardEnhanceOptions = {},
): GlassCardEnhanceHandle {
  // Disabled WebGL2 GlassCard refraction/pop-up for performance; crisp CSS frosted fallback stays active.
  return { remeasure: () => {}, destroy: () => {} };
}
