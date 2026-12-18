/**
 * ui/liquid-glass-bridge — cầu nối React 19 cho GlassTabs (thấu kính kính lỏng WebGL2),
 * bê nguyên xi từ clik-shortener (thanh "Rút gọn · Link của tôi · Gia hạn 0đ").
 * Chỉ được import động từ ui/glass-tabs-enhance.ts.
 */
import '../../styles/liquid-glass-tw.css';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { GlassCard } from '@/components/liquid-glass/glass-card';
import { GlassTabs, type GlassTabOption } from '@/components/liquid-glass/glass-tabs';

// React 19 hoist <style href="liquid-glass"> (chứa `@layer components`) lên đầu <head>;
// nếu đứng trước khai báo thứ tự layer của app sẽ đảo cascade → luôn ghim thứ tự layer lên đầu.
const LAYER_ORDER_RULE = '@layer ui-sdk, theme, legacy, tokens, base, components, utilities;';
let layerOrderObserverStarted = false;

function ensureLayerOrderFirst(): void {
  if (typeof document === 'undefined' || !document.head) return;
  let el = document.getElementById('cil-layer-order') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'cil-layer-order';
    el.textContent = LAYER_ORDER_RULE;
    document.head.prepend(el);
  } else if (document.head.firstElementChild !== el) {
    let prev = el.previousElementSibling;
    while (prev) {
      if (prev.tagName === 'STYLE' || (prev.tagName === 'LINK' && prev.getAttribute('rel') === 'stylesheet')) {
        document.head.prepend(el);
        break;
      }
      prev = prev.previousElementSibling;
    }
  }
  if (!layerOrderObserverStarted && typeof MutationObserver !== 'undefined') {
    layerOrderObserverStarted = true;
    new MutationObserver(() => ensureLayerOrderFirst()).observe(document.head, { childList: true });
  }
}

ensureLayerOrderFirst();

const NARROW_QUERY = '(max-width: 359px)';

function subscribeNarrow(cb: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

function getNarrowSnapshot(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(NARROW_QUERY).matches;
}

export interface IslandHandle<P> {
  update: (next: P) => void;
  destroy: () => void;
}

/** Tự dọn React root (và view WebGL2) khi host rời khỏi DOM. */
function mountManagedRoot<P>(host: HTMLElement, initialProps: P, renderEl: (props: P) => ReactNode): IslandHandle<P> {
  host.classList.add('lg-island');
  const mountNode = document.createElement('div');
  mountNode.className = 'lg-react-mount';
  host.appendChild(mountNode);

  const root: Root = createRoot(mountNode);
  let destroyed = false;
  const draw = (props: P) => {
    if (!destroyed) root.render(renderEl(props));
  };
  draw(initialProps);

  let observer: MutationObserver | null = null;
  let disconnectTimer = 0;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    window.clearTimeout(disconnectTimer);
    observer?.disconnect();
    observer = null;
    queueMicrotask(() => {
      try {
        root.unmount();
      } catch {
        /* ignore */
      }
      mountNode.remove();
    });
  };

  if (typeof MutationObserver !== 'undefined' && document.body) {
    observer = new MutationObserver(() => {
      if (destroyed || mountNode.isConnected) return;
      window.clearTimeout(disconnectTimer);
      disconnectTimer = window.setTimeout(() => {
        if (!mountNode.isConnected) destroy();
      }, 400);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  return { update: draw, destroy };
}

export interface GlassTabsBridgeOptions {
  ariaLabel: string;
  items: readonly { value: string; label: string }[];
  value: string;
  fullWidth?: boolean;
  /** Đệm ngang hẹp hơn cho bộ chọn nằm chung hàng với thứ khác. */
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  onChange?: (value: string) => void;
}

function GlassTabsIsland({ ariaLabel, items, value, fullWidth, compact, size, onChange }: GlassTabsBridgeOptions) {
  const narrow = useSyncExternalStore(subscribeNarrow, getNarrowSnapshot, () => false);
  const [selected, setSelected] = useState<string>(value);

  useEffect(() => {
    setSelected(value);
  }, [value]);

  const options: GlassTabOption<string>[] = items.map((item) => ({ value: item.value, label: item.label }));

  return (
    <GlassTabs<string>
      aria-label={ariaLabel}
      size={size ?? (narrow && items.length >= 4 ? 'sm' : 'md')}
      value={selected}
      className={`${fullWidth ? 'w-full *:flex-1' : ''} ${compact ? '*:px-2' : ''}`.trim()}
      onValueChange={(next) => {
        setSelected(next);
        onChange?.(next);
      }}
      options={options}
    />
  );
}

export function mountGlassTabs(host: HTMLElement, options: GlassTabsBridgeOptions): IslandHandle<GlassTabsBridgeOptions> {
  return mountManagedRoot(host, options, (props) => <GlassTabsIsland {...props} />);
}

export interface GlassCardSurfaceOptions {
  /** Bo tròn theo kiểu viên thuốc hoặc thẻ nổi. */
  rounded?: 'pill' | 'card';
  /** Mức độ mờ kính (px), mặc định 4. */
  blur?: number;
  /** Mức độ phủ tint (0–1); để trống dùng mặc định 0.85 sáng / 0.62 tối của GlassCard. */
  tint?: number;
  /** Cập nhật nền liên tục mỗi khung hình nếu phía sau chuyển động. */
  live?: boolean;
}

function GlassCardSurfaceIsland({ rounded = 'card', blur = 4, tint, live = false }: GlassCardSurfaceOptions) {
  const radiusClass = rounded === 'pill' ? 'rounded-full' : 'rounded-[28px]';
  return (
    <GlassCard
      blur={blur}
      tint={tint}
      live={live}
      className={`${radiusClass} h-full w-full`}
      aria-hidden="true"
    />
  );
}

export function mountGlassCardSurface(
  host: HTMLElement,
  options: GlassCardSurfaceOptions = {},
): IslandHandle<GlassCardSurfaceOptions> {
  return mountManagedRoot(host, options, (props) => <GlassCardSurfaceIsland {...props} />);
}
