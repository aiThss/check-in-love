import '../../styles/liquid-glass-tw.css';

import { createDateInputController } from '@ui-sdk/react/date-input';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';

import {
  GlassAccordion,
  GlassAccordionClose,
  GlassAccordionContent,
  GlassAccordionItem,
  GlassAccordionList,
  GlassAccordionNext,
  GlassAccordionPrevious,
  GlassAccordionTrigger,
  type GlassAccordionVariant,
} from '@/components/liquid-glass/glass-accordion';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { GlassCounter } from '@/components/liquid-glass/glass-counter';
import { GlassDateReel } from '@/components/liquid-glass/glass-date-reel';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
  createDialogController,
} from '@/components/liquid-glass/glass-dialog';
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu';
import {
  GlassPopover,
  GlassPopoverClose,
  GlassPopoverContent,
  GlassPopoverDescription,
  GlassPopoverTitle,
  GlassPopoverTrigger,
} from '@/components/liquid-glass/glass-popover';
import {
  GlassSearch,
  type GlassSearchItem,
  type GlassSearchLayer,
} from '@/components/liquid-glass/glass-search';
import { GlassSelect, type GlassSelectOption } from '@/components/liquid-glass/glass-select';
import { GlassTabs, type GlassTabOption } from '@/components/liquid-glass/glass-tabs';
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { closeHistoryLayer, openHistoryLayer } from '../../router';
import { type IconName } from '../icons/icons';
import { AppIcon } from './app-icon';

// ── Shared Hooks & Root Lifecycle ────────────────────────────────────────────

// Bảo vệ thứ tự CSS Cascade Layers: React 19 <GlassStyles /> hoist <style href="liquid-glass">
// chứa `@layer components` lên đầu <head>, nếu đứng trước `@layer theme, legacy, ...` sẽ đảo
// ngược toàn bộ cascade (khiến legacy `padding: 0` đè toàn bộ components). Luôn ghim #cil-layer-order đầu tiên.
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
  } else {
    let prev = el.previousElementSibling;
    while (prev) {
      if (
        prev.tagName === 'STYLE' ||
        (prev.tagName === 'LINK' && prev.getAttribute('rel') === 'stylesheet')
      ) {
        document.head.prepend(el);
        break;
      }
      prev = prev.previousElementSibling;
    }
  }
  if (!layerOrderObserverStarted && typeof MutationObserver !== 'undefined') {
    layerOrderObserverStarted = true;
    const headObserver = new MutationObserver(() => ensureLayerOrderFirst());
    headObserver.observe(document.head, { childList: true });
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

function useNarrowViewport(): boolean {
  return useSyncExternalStore(subscribeNarrow, getNarrowSnapshot, () => false);
}

function readThemeName(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function readResolvedAccentRgb(): string {
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') return '#ff3b7f';
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--accent-500').trim();
  if (!raw || raw.startsWith('oklch')) {
    const fallback = getComputedStyle(document.documentElement).getPropertyValue('--accent-600').trim();
    return fallback && !fallback.startsWith('oklch') ? fallback : '#ff3b7f';
  }
  return raw;
}

function useDocumentThemeAndAccent(): { theme: 'light' | 'dark'; accent: string } {
  const [state, setState] = useState(() => ({
    theme: readThemeName(),
    accent: readResolvedAccentRgb(),
  }));

  useEffect(() => {
    const sync = () => {
      const nextTheme = readThemeName();
      const nextAccent = readResolvedAccentRgb();
      setState((prev) =>
        prev.theme === nextTheme && prev.accent === nextAccent
          ? prev
          : { theme: nextTheme, accent: nextAccent },
      );
    };
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-accent', 'style'],
    });
    return () => mo.disconnect();
  }, []);

  return state;
}

/** Gắn một DOM Node thuần vào bên trong React tree an toàn (cho Card / Dialog). */
function DomNodeSlot({ node, className }: { node: Node; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    host.replaceChildren(node);
    return () => {
      // Tháo node ngoại lai trước khi React unmount để không bao giờ văng NotFoundError removeChild
      if (node.parentNode === host) host.removeChild(node);
    };
  }, [node]);
  return <div ref={ref} className={`lg-native-slot ${className ?? ''}`} />;
}

export interface IslandHandle<P = void> {
  update: (next: P) => void;
  destroy: () => void;
}

/** Tự động dọn dẹp React root (và giải phóng WebGL2 view) khi host rời khỏi DOM. */
function mountManagedRoot<P>(
  host: HTMLElement,
  initialProps: P,
  renderEl: (props: P) => ReactNode,
): IslandHandle<P> {
  host.classList.add('lg-island');
  // Cấp 1 node con riêng biệt cho React sở hữu toàn phần — tránh caller gọi replaceChildren làm crash removeChild
  const mountNode = document.createElement('div');
  mountNode.className = 'lg-react-mount';
  mountNode.style.width = '100%';
  host.appendChild(mountNode);

  const root: Root = createRoot(mountNode);
  let destroyed = false;

  const draw = (props: P) => {
    if (destroyed) return;
    root.render(renderEl(props));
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
    try {
      root.unmount();
    } catch {
      /* fallback nếu đang trong pha render React */
      queueMicrotask(() => {
        try {
          root.unmount();
        } catch {
          /* ignore */
        }
      });
    }
    mountNode.remove();
  };

  if (typeof MutationObserver !== 'undefined' && document.body) {
    observer = new MutationObserver(() => {
      if (destroyed) return;
      if (!mountNode.isConnected) {
        window.clearTimeout(disconnectTimer);
        disconnectTimer = window.setTimeout(() => {
          if (!mountNode.isConnected) destroy();
        }, 400);
      }
    });
    queueMicrotask(() => {
      if (!destroyed && mountNode.isConnected && document.body) {
        observer?.observe(document.body, { childList: true, subtree: true });
      }
    });
  }

  return { update: draw, destroy };
}

// ── 1. GlassTabs & GlassCounter ──────────────────────────────────────────────

export interface GlassTabsBridgeOptions<T extends string = string> {
  ariaLabel: string;
  items: readonly { value: T; label: string; icon?: IconName }[];
  value: T;
  fullWidth?: boolean;
  size?: 'sm' | 'md' | 'lg';
  onChange?: (value: T) => void;
}

function GlassTabsIsland<T extends string>({
  ariaLabel,
  items,
  value,
  fullWidth,
  size,
  onChange,
}: GlassTabsBridgeOptions<T>) {
  const narrow = useNarrowViewport();
  const [selected, setSelected] = useState<T>(value);

  useEffect(() => {
    setSelected(value);
  }, [value]);

  const effectiveSize = size ?? (narrow && items.length >= 4 ? 'sm' : 'md');
  const options: GlassTabOption<T>[] = items.map((item) => ({
    value: item.value,
    label: item.label,
    icon: item.icon ? <AppIcon name={item.icon} size={16} /> : undefined,
  }));

  return (
    <GlassTabs<T>
      aria-label={ariaLabel}
      size={effectiveSize}
      value={selected}
      className={fullWidth ? 'w-full justify-between' : ''}
      onValueChange={(next) => {
        setSelected(next);
        onChange?.(next);
      }}
      options={[...options]}
    />
  );
}

export function mountGlassTabs<T extends string>(
  host: HTMLElement,
  options: GlassTabsBridgeOptions<T>,
): IslandHandle<GlassTabsBridgeOptions<T>> {
  return mountManagedRoot(host, options, (props) => <GlassTabsIsland {...props} />);
}

export interface GlassCounterBridgeOptions {
  value: number;
  locales?: string;
  className?: string;
}

export function mountGlassCounter(
  host: HTMLElement,
  options: GlassCounterBridgeOptions,
): IslandHandle<GlassCounterBridgeOptions> {
  return mountManagedRoot(host, options, (props) => (
    <GlassCounter
      value={props.value}
      locales={props.locales ?? 'vi-VN'}
      className={props.className}
    />
  ));
}

// ── 2. GlassCard (chỉ cho thẻ nổi bật ≤6 card/màn hình) ─────────────────────

export interface GlassCardBridgeOptions {
  contentNode: Node;
  className?: string;
  material?: 'clear' | 'tinted';
  live?: boolean;
  blur?: number;
  ariaLabel?: string;
}

export function mountGlassCard(
  host: HTMLElement,
  options: GlassCardBridgeOptions,
): IslandHandle<GlassCardBridgeOptions> {
  return mountManagedRoot(host, options, (props) => (
    <GlassCard
      material={props.material ?? 'clear'}
      live={props.live ?? false}
      blur={props.blur ?? 3}
      role={props.ariaLabel ? 'group' : undefined}
      aria-label={props.ariaLabel}
      className={`w-full rounded-[28px] ${props.className ?? ''}`}
    >
      <DomNodeSlot node={props.contentNode} className="w-full" />
    </GlassCard>
  ));
}

// ── 3. Switch (controls/Switch) ──────────────────────────────────────────────

export interface GlassSwitchBridgeOptions {
  ariaLabel: string;
  checked: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  onChange?: (checked: boolean) => void;
}

function GlassSwitchIsland({
  ariaLabel,
  checked,
  disabled,
  size = 'md',
  onChange,
}: GlassSwitchBridgeOptions) {
  const { theme, accent } = useDocumentThemeAndAccent();
  const [on, setOn] = useState(checked);

  useEffect(() => {
    setOn(checked);
  }, [checked]);

  return (
    <span className="inline-flex items-center px-2" title={ariaLabel}>
      <Switch
        label=""
        theme={theme}
        color={accent}
        size={size}
        checked={on}
        disabled={disabled}
        onChange={(next) => {
          setOn(next);
          onChange?.(next);
        }}
      />
    </span>
  );
}

export function mountGlassSwitch(
  host: HTMLElement,
  options: GlassSwitchBridgeOptions,
): IslandHandle<GlassSwitchBridgeOptions> {
  return mountManagedRoot(host, options, (props) => <GlassSwitchIsland {...props} />);
}

// ── 4. GlassSelect ───────────────────────────────────────────────────────────

export interface GlassSelectBridgeOptions {
  label: string;
  placeholder?: string;
  options: readonly GlassSelectOption[];
  value: string | null;
  disabled?: boolean;
  className?: string;
  onChange?: (value: string) => void;
}

function GlassSelectIsland({
  label,
  placeholder,
  options,
  value,
  disabled,
  className = 'w-full',
  onChange,
}: GlassSelectBridgeOptions) {
  const [val, setVal] = useState<string | null>(value);

  useEffect(() => {
    setVal(value);
  }, [value]);

  return (
    <GlassSelect
      tempo="quick"
      label={label}
      placeholder={placeholder ?? 'Chọn một mục'}
      options={[...options]}
      value={val}
      disabled={disabled}
      className={className}
      onValueChange={(next) => {
        setVal(next);
        if (next !== null) onChange?.(next);
      }}
    />
  );
}

export function mountGlassSelect(
  host: HTMLElement,
  options: GlassSelectBridgeOptions,
): IslandHandle<GlassSelectBridgeOptions> {
  return mountManagedRoot(host, options, (props) => <GlassSelectIsland {...props} />);
}

// ── 5. GlassDropdownMenu (bấm thường & bấm giữ chọn option) ──────────────────

export interface GlassMenuItemOption {
  label: string;
  icon?: IconName;
  destructive?: boolean;
  separatorBefore?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface GlassDropdownBridgeOptions {
  triggerLabel: string;
  triggerIcon?: IconName;
  triggerClassName?: string;
  over?: 'center' | 'edge';
  items: readonly GlassMenuItemOption[];
}

export function mountGlassDropdownMenu(
  host: HTMLElement,
  options: GlassDropdownBridgeOptions,
): IslandHandle<GlassDropdownBridgeOptions> {
  return mountManagedRoot(host, options, (props) => (
    <GlassDropdownMenu over={props.over ?? 'center'} tempo="quick">
      <GlassDropdownMenuTrigger className={props.triggerClassName ?? 'h-10 px-4 text-sm'}>
        {props.triggerIcon && <AppIcon name={props.triggerIcon} size={16} />}
        <span>{props.triggerLabel}</span>
        <AppIcon name="chevron-down" size={16} className="opacity-65" />
      </GlassDropdownMenuTrigger>
      <GlassDropdownMenuContent>
        {props.items.map((item, idx) => (
          <div key={`${item.label}-${idx}`}>
            {item.separatorBefore && <GlassDropdownMenuSeparator />}
            <GlassDropdownMenuItem
              destructive={item.destructive}
              disabled={item.disabled}
              onSelect={item.onSelect}
            >
              {item.icon && <AppIcon name={item.icon} size={16} />}
              <span>{item.label}</span>
            </GlassDropdownMenuItem>
          </div>
        ))}
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>
  ));
}

/** Mở GlassDropdownMenu nổi tại vị trí của một phần tử (dùng cho bấm giữ tin nhắn Chat). */
export function openGlassContextMenuAt(
  anchorRect: { left: number; top: number; width: number; height: number },
  title: string,
  items: readonly GlassMenuItemOption[],
  onClose?: () => void,
): () => void {
  const host = document.createElement('div');
  host.className = 'lg-island';
  host.style.cssText = `position:fixed;left:${Math.round(anchorRect.left)}px;top:${Math.round(anchorRect.top)}px;width:${Math.max(40, Math.round(anchorRect.width))}px;height:${Math.max(36, Math.round(anchorRect.height))}px;z-index:2600;pointer-events:none;`;
  document.body.appendChild(host);

  let closed = false;
  let historyId: string | null = null;
  let root: Root | null = null;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    const layer = historyId;
    historyId = null;
    if (layer) closeHistoryLayer(layer);
    window.setTimeout(() => {
      try {
        root?.unmount();
      } catch {
        /* ignore */
      }
      host.remove();
    }, 260);
    onClose?.();
  };

  function ContextMenuIsland() {
    const [open, setOpen] = useState(true);
    return (
      <GlassDropdownMenu
        over="center"
        tempo="quick"
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) cleanup();
        }}
      >
        <GlassDropdownMenuTrigger className="pointer-events-none h-full w-full opacity-0">
          {title}
        </GlassDropdownMenuTrigger>
        <GlassDropdownMenuContent>
          {items.map((item, idx) => (
            <div key={`${item.label}-${idx}`}>
              {item.separatorBefore && <GlassDropdownMenuSeparator />}
              <GlassDropdownMenuItem
                destructive={item.destructive}
                disabled={item.disabled}
                onSelect={() => {
                  setOpen(false);
                  item.onSelect();
                  cleanup();
                }}
              >
                {item.icon && <AppIcon name={item.icon} size={16} />}
                <span>{item.label}</span>
              </GlassDropdownMenuItem>
            </div>
          ))}
        </GlassDropdownMenuContent>
      </GlassDropdownMenu>
    );
  }

  historyId = openHistoryLayer(() => {
    historyId = null;
    cleanup();
  });

  root = createRoot(host);
  root.render(<ContextMenuIsland />);
  return cleanup;
}

// ── 6. GlassPopover ──────────────────────────────────────────────────────────

export interface GlassPopoverAction {
  label: string;
  icon?: IconName;
  variant?: 'quiet' | 'solid';
  onSelect: () => void;
}

export interface GlassPopoverBridgeOptions {
  triggerLabel: string;
  triggerAriaLabel?: string;
  triggerIcon?: IconName;
  triggerClassName?: string;
  title: string;
  description?: string;
  actions: readonly GlassPopoverAction[];
  from?: 'top' | 'bottom';
  over?: 'center' | 'edge';
}

export function mountGlassPopover(
  host: HTMLElement,
  options: GlassPopoverBridgeOptions,
): IslandHandle<GlassPopoverBridgeOptions> {
  return mountManagedRoot(host, options, (props) => (
    <GlassPopover from={props.from ?? 'bottom'} tempo="quick">
      <GlassPopoverTrigger
        aria-label={props.triggerAriaLabel ?? props.triggerLabel}
        className={props.triggerClassName ?? 'h-10 px-3.5 text-sm'}
      >
        {props.triggerIcon && <AppIcon name={props.triggerIcon} size={16} />}
        {props.triggerLabel ? <span>{props.triggerLabel}</span> : null}
      </GlassPopoverTrigger>
      <GlassPopoverContent over={props.over ?? 'center'}>
        <GlassPopoverTitle>{props.title}</GlassPopoverTitle>
        {props.description ? (
          <GlassPopoverDescription>{props.description}</GlassPopoverDescription>
        ) : null}
        <div className="flex flex-col gap-1.5">
          {props.actions.map((act, idx) => (
            <GlassPopoverClose
              key={`${act.label}-${idx}`}
              variant={act.variant ?? 'quiet'}
              className="justify-start px-4"
              onClick={act.onSelect}
            >
              {act.icon && <AppIcon name={act.icon} size={16} />}
              <span>{act.label}</span>
            </GlassPopoverClose>
          ))}
        </div>
      </GlassPopoverContent>
    </GlassPopover>
  ));
}

// ── 7. GlassSearch (popup dài ra đa tầng) ────────────────────────────────────

export interface GlassSearchBridgeLayer {
  value: string;
  label: string;
  icon?: IconName;
  items?: readonly GlassSearchItem[];
  search?: (query: string, signal: AbortSignal) => Promise<GlassSearchItem[]>;
}

export interface GlassSearchBridgeOptions {
  label: string;
  placeholder?: string;
  layers: readonly GlassSearchBridgeLayer[];
  limit?: number;
  className?: string;
  onAction: (item: GlassSearchItem, layerValue: string) => void;
}

export function mountGlassSearch(
  host: HTMLElement,
  options: GlassSearchBridgeOptions,
): IslandHandle<GlassSearchBridgeOptions> {
  return mountManagedRoot(host, options, (props) => {
    const mappedLayers: GlassSearchLayer[] = props.layers.map((layer) => ({
      value: layer.value,
      label: layer.label,
      icon: layer.icon ? <AppIcon name={layer.icon} size={16} /> : undefined,
      items: layer.items ? [...layer.items] : undefined,
      search: layer.search,
    }));
    return (
      <GlassSearch
        label={props.label}
        placeholder={props.placeholder ?? 'Tìm kiếm...'}
        layers={mappedLayers}
        limit={props.limit ?? 5}
        className={props.className ?? 'w-full'}
        onAction={(item, layer) => props.onAction(item, layer.value)}
      />
    );
  });
}

// ── 8. GlassDialog (cho showModal / openDialog) ──────────────────────────────

export interface GlassDialogBridgeOptions {
  title: string;
  content: Node | string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  alert?: boolean;
  onConfirm?: () => void | Promise<void>;
  onCancel?: () => void;
}

let activeDialogClose: (() => void) | null = null;

export function closeActiveGlassDialog(): boolean {
  if (!activeDialogClose) return false;
  const fn = activeDialogClose;
  activeDialogClose = null;
  fn();
  return true;
}

export function openGlassDialog(options: GlassDialogBridgeOptions): { close: () => void } {
  closeActiveGlassDialog();

  const host = document.createElement('div');
  host.className = 'lg-island';
  (document.getElementById('modal-root') ?? document.body).appendChild(host);

  const controller = createDialogController();
  let closed = false;
  let historyId: string | null = null;
  let root: Root | null = null;

  const teardown = () => {
    if (closed) return;
    closed = true;
    if (activeDialogClose === close) activeDialogClose = null;
    const layer = historyId;
    historyId = null;
    if (layer) closeHistoryLayer(layer);
    window.setTimeout(() => {
      try {
        root?.unmount();
      } catch {
        /* ignore */
      }
      host.remove();
    }, 320);
  };

  const close = () => {
    if (closed) return;
    controller.close();
    teardown();
  };

  function DialogIsland() {
    const [busy, setBusy] = useState(false);

    useEffect(() => {
      void controller.open();
    }, []);

    const handleConfirm = async () => {
      if (busy) return;
      setBusy(true);
      try {
        await options.onConfirm?.();
        close();
      } catch {
        setBusy(false);
      }
    };

    const hasFooter = Boolean(options.confirmText || options.cancelText !== undefined || options.onConfirm);

    return (
      <GlassDialog
        controller={controller}
        onOpenChange={(next) => {
          if (!next && !closed) {
            options.onCancel?.();
            teardown();
          }
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>{options.title}</GlassDialogTitle>
          {typeof options.content === 'string' ? (
            <GlassDialogDescription>{options.content}</GlassDialogDescription>
          ) : (
            <DomNodeSlot
              node={options.content}
              className="min-h-0 max-h-[62vh] overflow-y-auto px-0.5 py-1 text-left"
            />
          )}
          {hasFooter && (
            <GlassDialogFooter>
              {(options.cancelText !== undefined || options.onConfirm) && (
                <GlassDialogClose
                  onClick={() => {
                    options.onCancel?.();
                    teardown();
                  }}
                >
                  {options.cancelText ?? 'Hủy'}
                </GlassDialogClose>
              )}
              {options.confirmText && (
                <GlassButton
                  size="md"
                  material="tinted"
                  disabled={busy}
                  className={
                    options.danger
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#d9205f] text-white'
                  }
                  onClick={() => void handleConfirm()}
                >
                  {busy ? 'Đang xử lý...' : options.confirmText}
                </GlassButton>
              )}
            </GlassDialogFooter>
          )}
        </GlassDialogContent>
      </GlassDialog>
    );
  }

  historyId = openHistoryLayer((reason) => {
    historyId = null;
    if (reason === 'back') options.onCancel?.();
    controller.close();
    teardown();
  });

  activeDialogClose = close;
  root = createRoot(host);
  root.render(<DialogIsland />);

  return { close };
}

// ── 9. GlassAccordion ────────────────────────────────────────────────────────

export interface GlassAccordionBridgeItem {
  value: string;
  title: string;
  contentText?: string;
  contentNode?: Node;
}

export interface GlassAccordionBridgeOptions {
  ariaLabel: string;
  variant?: GlassAccordionVariant;
  items: readonly GlassAccordionBridgeItem[];
  defaultOpen?: string[];
  showNavControls?: boolean;
  className?: string;
}

export function mountGlassAccordion(
  host: HTMLElement,
  options: GlassAccordionBridgeOptions,
): IslandHandle<GlassAccordionBridgeOptions> {
  return mountManagedRoot(host, options, (props) => {
    const variant = props.variant ?? 'tiles';
    if (variant === 'tiles') {
      return (
        <GlassAccordion
          variant="tiles"
          collapsible
          defaultValue={props.defaultOpen}
          className={`w-full ${props.className ?? ''}`}
        >
          {props.items.map((item) => (
            <GlassAccordionItem key={item.value} value={item.value}>
              <GlassAccordionTrigger>{item.title}</GlassAccordionTrigger>
              <GlassAccordionContent>
                {item.contentNode ? (
                  <DomNodeSlot node={item.contentNode} />
                ) : (
                  <p className="m-0 text-sm leading-relaxed">{item.contentText}</p>
                )}
              </GlassAccordionContent>
            </GlassAccordionItem>
          ))}
        </GlassAccordion>
      );
    }

    return (
      <GlassAccordion
        variant="pills"
        defaultValue={props.defaultOpen}
        className={`relative flex w-full items-center gap-3 ${props.className ?? ''}`}
      >
        {props.showNavControls !== false && (
          <div className="flex flex-col gap-3">
            <GlassAccordionPrevious aria-label="Mục trước" />
            <GlassAccordionNext aria-label="Mục tiếp" />
          </div>
        )}
        <GlassAccordionList aria-label={props.ariaLabel} className="flex-1">
          {props.items.map((item) => (
            <GlassAccordionItem key={item.value} value={item.value}>
              <GlassAccordionTrigger>{item.title}</GlassAccordionTrigger>
              <GlassAccordionContent>
                {item.contentNode ? (
                  <DomNodeSlot node={item.contentNode} />
                ) : (
                  <p className="m-0 text-sm leading-relaxed">{item.contentText}</p>
                )}
              </GlassAccordionContent>
            </GlassAccordionItem>
          ))}
        </GlassAccordionList>
        {props.showNavControls !== false && (
          <GlassAccordionClose aria-label="Đóng mục" className="absolute end-2 top-2" />
        )}
      </GlassAccordion>
    );
  });
}

// ── 10. GlassToaster (global singleton) ──────────────────────────────────────

let toasterRoot: Root | null = null;
let toasterHost: HTMLElement | null = null;

export function ensureGlassToaster(): void {
  if (toasterHost && document.body.contains(toasterHost)) return;
  toasterHost = document.createElement('div');
  toasterHost.id = 'cil-glass-toaster-root';
  toasterHost.className = 'lg-island';
  (document.getElementById('toast-root') ?? document.body).appendChild(toasterHost);
  toasterRoot = createRoot(toasterHost);
  toasterRoot.render(
    <GlassToaster
      title="Thông báo"
      gather={false}
      side="top"
      align="center"
      maxVisible={3}
      labels={{
        less: 'Thu gọn',
        clear: 'Xoá hết',
      }}
    />,
  );
}

export function pushGlassToast(
  message: string,
  type: 'success' | 'error' | 'info' | 'loading' | 'loading-spark' = 'info',
  description?: string,
  action?: { label: string; onClick: () => void },
): void {
  ensureGlassToaster();
  const opts = {
    description,
    action: action ? { label: action.label, onClick: action.onClick } : undefined,
  };
  if (type === 'success') toast.success(message, opts);
  else if (type === 'error') toast.error(message, opts);
  else if (type === 'loading' || type === 'loading-spark') toast.loading(message, opts);
  else toast.info(message, opts);
}

// ── 11. GlassDateReel (thay thế openDateWheel khi ở Theme Liquid Glass) ──────

export interface GlassDateReelBridgeOptions {
  ariaLabel: string;
  value?: string;
  min?: string;
  max?: string;
  mode?: 'date' | 'datetime' | 'time';
  locale?: string;
  showQuickToday?: boolean;
  onChange?: (isoValue: string) => void;
  onConfirm?: (isoValue: string) => void;
  onCancel?: () => void;
}

function toTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function GlassDateReelIsland({
  ariaLabel,
  value,
  min,
  max,
  mode = 'date',
  locale = 'vi-VN',
  showQuickToday = true,
  onChange,
  onConfirm,
  onCancel,
}: GlassDateReelBridgeOptions) {
  const [controller] = useState(createDateInputController);
  const initial = value || toTodayIso();
  const [current, setCurrent] = useState<string>(initial);

  useEffect(() => {
    if (value && value !== current) {
      setCurrent(value);
      controller.setValue(value);
    }
  }, [value]);

  const formatted = (() => {
    const m = current.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return current;
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (Number.isNaN(dt.getTime())) return current;
    return dt.toLocaleDateString('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  })();

  return (
    <div className="flex w-full flex-col items-center gap-4 py-2">
      <GlassDateReel
        aria-label={ariaLabel}
        mode={mode}
        locale={locale}
        controller={controller}
        defaultValue={initial}
        min={min}
        max={max}
        onValueChange={(next) => {
          if (!next) return;
          const iso = mode === 'date' ? next.slice(0, 10) : next;
          setCurrent(iso);
          onChange?.(iso);
        }}
      />
      <p aria-live="polite" className="m-0 text-sm font-medium text-neutral-600 tabular-nums dark:text-neutral-300">
        {formatted}
      </p>
      {(showQuickToday || onConfirm || onCancel) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {showQuickToday && (
            <GlassButton
              size="sm"
              onClick={() => {
                const today = toTodayIso();
                controller.setValue(today);
                setCurrent(today);
                onChange?.(today);
              }}
            >
              Hôm nay
            </GlassButton>
          )}
          {onCancel && (
            <GlassButton size="sm" onClick={onCancel}>
              Hủy
            </GlassButton>
          )}
          {onConfirm && (
            <GlassButton
              size="sm"
              material="tinted"
              className="bg-[#d9205f] text-white"
              onClick={() => onConfirm(current)}
            >
              Xong
            </GlassButton>
          )}
        </div>
      )}
    </div>
  );
}

export function mountGlassDateReel(
  host: HTMLElement,
  options: GlassDateReelBridgeOptions,
): IslandHandle<GlassDateReelBridgeOptions> {
  return mountManagedRoot(host, options, (props) => <GlassDateReelIsland {...props} />);
}

export function openGlassDateReelDialog(options: {
  title: string;
  value?: string;
  min?: string;
  max?: string;
  onConfirm: (isoDate: string) => void;
  onCancel?: () => void;
}): { close: () => void } {
  const slot = document.createElement('div');
  slot.className = 'w-full';
  let dialogHandle: { close: () => void } | null = null;
  const reelHandle = mountGlassDateReel(slot, {
    ariaLabel: options.title,
    value: options.value,
    min: options.min,
    max: options.max,
    mode: 'date',
    showQuickToday: true,
    onConfirm: (iso) => {
      options.onConfirm(iso);
      dialogHandle?.close();
    },
    onCancel: () => {
      options.onCancel?.();
      dialogHandle?.close();
    },
  });

  dialogHandle = openGlassDialog({
    title: options.title,
    content: slot,
    onCancel: () => {
      reelHandle.destroy();
      options.onCancel?.();
    },
  });

  return {
    close: () => {
      reelHandle.destroy();
      dialogHandle?.close();
    },
  };
}

// ── 12. Full Interactive Showcase (cho trang /preview/ui — chia nhóm tối ưu mobile) ──

function LiquidGlassShowcasePanel() {
  const [group, setGroup] = useState<'controls' | 'menus' | 'dialogs'>('controls');
  const [range, setRange] = useState<'day' | 'week' | 'month' | 'year'>('week');
  const [notifOn, setNotifOn] = useState(true);
  const [speed, setSpeed] = useState<string | null>('express');
  const [remindAt, setRemindAt] = useState<string | null>(null);
  const [searchPicked, setSearchPicked] = useState<string | null>(null);
  const [boardName, setBoardName] = useState('Kỷ niệm hai đứa');
  const [reelVal, setReelVal] = useState<string | null>(toTodayIso());
  const counts = { day: 12, week: 84, month: 365, year: 1095 };

  const searchLayers: GlassSearchLayer[] = [
    {
      value: 'memories',
      label: 'Khoảnh khắc',
      icon: <AppIcon name="memories" size={16} />,
      items: [
        { value: 'dalat', label: 'Hoàng hôn Đà Lạt', description: 'Kỷ niệm' },
        { value: 'coffee', label: 'Cà phê sáng cuối tuần', description: 'Kỷ niệm' },
        { value: 'beach', label: 'Đi biển Nha Trang', description: 'Kỷ niệm' },
      ],
    },
    {
      value: 'albums',
      label: 'Album',
      icon: <AppIcon name="gallery" size={16} />,
      items: [
        { value: 'trip-2026', label: 'Chuyến đi 2026', description: '24 ảnh' },
        { value: 'food', label: 'Món ngon hai đứa', description: '18 ảnh' },
      ],
    },
  ];

  // Chỉ mount 1 nhóm (2-3 WebGL surface) cùng lúc để mobile 390px mượt 60fps & không tràn ngang
  return (
    <div className="flex w-full max-w-full flex-col gap-5 py-1">
      <div className="flex justify-center">
        <GlassTabs
          aria-label="Nhóm demo Liquid Glass"
          size="sm"
          value={group}
          onValueChange={setGroup}
          options={[
            { value: 'controls', label: 'Cơ bản' },
            { value: 'menus', label: 'Menu & Tìm' },
            { value: 'dialogs', label: 'Hộp thoại' },
          ]}
        />
      </div>

      {group === 'controls' && (
        <div className="flex w-full flex-col items-center gap-5">
          <div className="text-center">
            <p className="m-0 text-4xl font-semibold tracking-tight tabular-nums">
              <GlassCounter value={counts[range]} locales="vi-VN" />
              <span className="ml-1.5 text-base font-medium opacity-60">ngày</span>
            </p>
          </div>
          <GlassTabs
            aria-label="Khoảng thời gian demo"
            size="sm"
            value={range}
            onValueChange={setRange}
            options={[
              { value: 'day', label: 'Ngày' },
              { value: 'week', label: 'Tuần' },
              { value: 'month', label: 'Tháng' },
              { value: 'year', label: 'Năm' },
            ]}
          />
          <GlassCard className="flex w-full items-center justify-between p-4">
            <div>
              <p className="m-0 text-xs font-semibold opacity-65">GlassCard (WebGL2)</p>
              <p className="m-0 mt-1 text-lg font-bold">Bên nhau {counts[range]} ngày</p>
            </div>
            <AppIcon name="heart" size={24} variant="filled" />
          </GlassCard>
          <div className="flex w-full items-center justify-between rounded-2xl bg-white/70 px-5 py-3 dark:bg-white/10">
            <Switch
              label="Thông báo"
              description="Nhắc check-in mỗi ngày"
              checked={notifOn}
              onChange={setNotifOn}
              theme={readThemeName()}
              color={readResolvedAccentRgb()}
            />
          </div>
        </div>
      )}

      {group === 'menus' && (
        <div className="flex w-full flex-col gap-4">
          <GlassSelect
            tempo="quick"
            label="Chế độ xem"
            placeholder="Chọn chế độ"
            value={speed}
            onValueChange={setSpeed}
            className="w-full"
            options={[
              { value: 'standard', label: 'Mặc định' },
              { value: 'express', label: 'Nổi bật' },
              { value: 'compact', label: 'Thu gọn' },
            ]}
          />
          <div className="flex flex-wrap items-center gap-3">
            <GlassDropdownMenu over="center" tempo="quick">
              <GlassDropdownMenuTrigger className="h-10 px-4 text-sm">
                <span>Tùy chọn</span>
                <AppIcon name="chevron-down" size={16} className="opacity-65" />
              </GlassDropdownMenuTrigger>
              <GlassDropdownMenuContent>
                <GlassDropdownMenuItem onSelect={() => pushGlassToast('Đã chọn Đổi tên', 'info')}>
                  <AppIcon name="edit" size={16} /> Đổi tên
                </GlassDropdownMenuItem>
                <GlassDropdownMenuItem onSelect={() => pushGlassToast('Đã sao chép', 'success')}>
                  <AppIcon name="copy" size={16} /> Sao chép
                </GlassDropdownMenuItem>
                <GlassDropdownMenuSeparator />
                <GlassDropdownMenuItem destructive onSelect={() => pushGlassToast('Đã xóa mẫu thử', 'error')}>
                  <AppIcon name="delete" size={16} /> Xoá
                </GlassDropdownMenuItem>
              </GlassDropdownMenuContent>
            </GlassDropdownMenu>

            <GlassPopover tempo="quick">
              <GlassPopoverTrigger className="h-10 px-4 text-sm">
                <AppIcon name="bell" size={16} />
                <span>{remindAt ?? 'Nhắc mình'}</span>
              </GlassPopoverTrigger>
              <GlassPopoverContent>
                <GlassPopoverTitle>Nhắc check-in</GlassPopoverTitle>
                <GlassPopoverDescription>Gửi một lời nhắc nhẹ rồi để hai bạn tự nhiên.</GlassPopoverDescription>
                <div className="flex flex-col gap-1.5">
                  {['Sau 1 giờ', 'Tối nay 20:00', 'Sáng mai 09:00'].map((lbl) => (
                    <GlassPopoverClose
                      key={lbl}
                      className="justify-start px-4"
                      onClick={() => setRemindAt(lbl)}
                    >
                      {lbl}
                    </GlassPopoverClose>
                  ))}
                </div>
              </GlassPopoverContent>
            </GlassPopover>
          </div>

          <GlassSearch
            label="Tìm kỷ niệm"
            placeholder={searchPicked ? `Đã mở: ${searchPicked}` : 'Tìm khoảnh khắc, album...'}
            layers={searchLayers}
            limit={3}
            className="w-full"
            onAction={(item) => setSearchPicked(item.label)}
          />
        </div>
      )}

      {group === 'dialogs' && (
        <div className="flex w-full flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <GlassButton
              size="md"
              icon={<AppIcon name="edit" size={16} />}
              iconPosition="start"
              onClick={() => {
                const input = document.createElement('input');
                input.value = boardName;
                input.className = 'c-input';
                input.setAttribute('aria-label', 'Tên album');
                openGlassDialog({
                  title: 'Đổi tên album',
                  content: input,
                  cancelText: 'Hủy',
                  confirmText: 'Lưu',
                  onConfirm: () => {
                    if (input.value.trim()) setBoardName(input.value.trim());
                    pushGlassToast('Đã đổi tên album', 'success');
                  },
                });
              }}
            >
              {boardName}
            </GlassButton>

            <GlassButton
              size="md"
              icon={<AppIcon name="bell" size={16} />}
              iconPosition="start"
              onClick={() => pushGlassToast('Đã lưu khoảnh khắc mới', 'success', 'Vừa xong · Check IN Love')}
            >
              Thử Toast
            </GlassButton>
          </div>

          <GlassAccordion variant="tiles" collapsible className="w-full">
            <GlassAccordionItem value="puzzle">
              <GlassAccordionTrigger>Theme Puzzle (Giấy & Nét Mực)</GlassAccordionTrigger>
              <GlassAccordionContent>
                <p className="m-0 text-sm">Siêu nhẹ, 0 KB React/WebGL2, tối ưu pin và FPS cho mọi máy Android.</p>
              </GlassAccordionContent>
            </GlassAccordionItem>
            <GlassAccordionItem value="liquid">
              <GlassAccordionTrigger>Theme Liquid Glass (WebGL2)</GlassAccordionTrigger>
              <GlassAccordionContent>
                <p className="m-0 text-sm">Khúc xạ thật bằng shader WebGL2 nguyên bản từ bilalgursen/liquid-glass.</p>
              </GlassAccordionContent>
            </GlassAccordionItem>
          </GlassAccordion>

          <div className="flex w-full flex-col items-center gap-2">
            <GlassDateReel
              aria-label="Chọn ngày kỷ niệm mẫu"
              mode="date"
              locale="vi-VN"
              defaultValue={reelVal}
              onValueChange={(v) => setReelVal(v)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function mountLiquidGlassShowcase(host: HTMLElement): IslandHandle<void> {
  return mountManagedRoot<void>(host, undefined, () => <LiquidGlassShowcasePanel />);
}
