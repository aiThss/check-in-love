import '../styles/10-components/vn-icon.css';
import {
  getDishById,
  getLineIconById,
  getVenueById,
  type VnVenue,
} from '../data/vn-assets';
import { icon, type IconName, type IconSize } from './icons/icons';

export interface VnLineIconOptions {
  size?: number;
  className?: string;
  fallbackIcon?: IconName;
  label?: string;
}

export interface VnVenueInput {
  id: string;
  name: string;
}

export interface VnVenueChipOptions {
  /** Strictly clamped to 20-24px (never > 28px) per trademark identification rules. */
  size?: number;
  compact?: boolean;
  onRemove?: () => void;
  className?: string;
}

export interface VnDishArtOptions {
  variant?: 'icon' | 'seal';
  size?: number;
  className?: string;
  alt?: string;
  bounce?: boolean;
  fallbackIcon?: IconName;
}

const FALLBACK_VENUE_PALETTES: ReadonlyArray<readonly [string, string]> = [
  ['#7C2D36', '#FFFFFF'],
  ['#1E4D3B', '#FFFFFF'],
  ['#253B6E', '#FFFFFF'],
  ['#6B3A1E', '#FFFFFF'],
  ['#4A2C6B', '#FFFFFF'],
  ['#1F5662', '#FFFFFF'],
];

function nearestAppIconSize(px: number): IconSize {
  if (px <= 17) return 16;
  if (px <= 22) return 20;
  if (px <= 26) return 24;
  if (px <= 30) return 28;
  return 32;
}

/** Clamps venue logo tile strictly into 20..24px (never > 28px). */
export function clampVenueTileSize(size?: number, compact?: boolean): number {
  const raw = typeof size === 'number' && Number.isFinite(size) ? size : compact ? 20 : 22;
  return Math.min(24, Math.max(20, Math.round(raw)));
}

/** Derives a 1..4 char mark when a venue ID is unknown or missing from metadata. */
export function deriveVenueMark(name: string): string {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'Q';
  const parts = cleaned.split(/[^\p{L}\p{N}%!]+/u).filter(Boolean);
  if (parts.length === 0) return cleaned.slice(0, 2).toUpperCase();
  if (parts.length === 1) {
    return parts[0].slice(0, 4).toUpperCase();
  }
  return parts
    .slice(0, 3)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase()
    .slice(0, 4);
}

function pickFallbackPalette(seed: string): { background: string; foreground: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const [background, foreground] = FALLBACK_VENUE_PALETTES[hash % FALLBACK_VENUE_PALETTES.length];
  return { background, foreground };
}

function resolveVenueFallback(
  venue: VnVenueInput,
  meta: VnVenue | undefined,
): { mark: string; background: string; foreground: string } {
  if (meta) {
    const mark = (meta.mark || deriveVenueMark(venue.name || meta.name)).slice(0, 4);
    return {
      mark,
      background: meta.background || '#7C2D36',
      foreground: meta.foreground || '#FFFFFF',
    };
  }
  const palette = pickFallbackPalette(venue.id || venue.name || 'venue');
  return {
    mark: deriveVenueMark(venue.name || venue.id),
    background: palette.background,
    foreground: palette.foreground,
  };
}

/**
 * Renders a 24px Vietnamese province/landmark line icon using CSS `mask-image` + `currentColor`
 * so light mode, dark mode, and custom OkLCH accents tint it automatically.
 * Falls back cleanly to `icon(opts?.fallbackIcon ?? 'map')` when `iconId` is missing or unknown.
 */
export function createVnLineIcon(
  iconId: string | null | undefined,
  opts: VnLineIconOptions = {},
): HTMLSpanElement {
  const size = Math.max(12, Math.min(120, Math.round(opts.size ?? 24)));
  const line = getLineIconById(iconId);
  const el = document.createElement('span');

  const classes = ['c-vn-line-icon'];
  if (line) classes.push('c-vn-line-icon--masked');
  else classes.push('c-vn-line-icon--fallback');
  if (opts.className) classes.push(opts.className);
  el.className = classes.join(' ');
  el.style.setProperty('--vn-line-size', `${size}px`);

  if (line) {
    el.dataset.vnLineId = line.id;
    el.dataset.vnProvince = line.province;
    el.style.setProperty('--vn-line-mask', `url("${line.iconUrl}")`);
    if (opts.label) {
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', opts.label);
    } else {
      el.setAttribute('aria-hidden', 'true');
    }
    return el;
  }

  const fallbackName: IconName = opts.fallbackIcon ?? 'map';
  el.dataset.vnLineFallback = fallbackName;
  if (!opts.label) {
    el.setAttribute('aria-hidden', 'true');
  }
  el.appendChild(
    icon(fallbackName, {
      size: nearestAppIconSize(size),
      label: opts.label,
    }),
  );
  return el;
}

/**
 * Renders a trademark-compliant small merchant venue badge:
 * - Logo tile strictly 20-24px (`clampVenueTileSize`), never > 28px, unaltered aspect.
 * - `<img alt="">` lazy-loading `/vn/brands/<id>.webp` next to prominent `venue.name`.
 * - Automatic `onerror` and unknown-ID fallback to a colored 1-4 char `mark` tile.
 */
export function createVnVenueChip(
  venue: VnVenueInput,
  opts: VnVenueChipOptions = {},
): HTMLSpanElement {
  const meta = getVenueById(venue.id);
  const tileSize = clampVenueTileSize(opts.size, opts.compact);
  const displayName = (venue.name || meta?.name || venue.id || 'Quán hẹn').trim();
  const fallback = resolveVenueFallback(venue, meta);

  const chip = document.createElement('span');
  const classes = ['c-vn-venue-chip'];
  if (opts.compact) classes.push('c-vn-venue-chip--compact');
  if (opts.className) classes.push(opts.className);
  chip.className = classes.join(' ');
  chip.dataset.venueId = venue.id;
  chip.style.setProperty('--vn-venue-tile', `${tileSize}px`);

  const tile = document.createElement('span');
  tile.className = 'c-vn-venue-chip__tile';
  tile.setAttribute('aria-hidden', 'true');

  const mountFallbackMark = () => {
    tile.classList.add('is-fallback');
    tile.dataset.vnFallbackMark = fallback.mark;
    tile.style.backgroundColor = fallback.background;
    tile.style.color = fallback.foreground;
    const markEl = document.createElement('span');
    markEl.className = 'c-vn-venue-chip__mark';
    markEl.textContent = fallback.mark;
    tile.replaceChildren(markEl);
  };

  if (meta) {
    tile.style.backgroundColor = meta.background || '#FFFFFF';
    const img = document.createElement('img');
    img.className = 'c-vn-venue-chip__logo';
    img.src = meta.logoUrl;
    img.alt = '';
    img.width = tileSize;
    img.height = tileSize;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', mountFallbackMark, { once: true });
    tile.appendChild(img);
  } else {
    mountFallbackMark();
  }

  const nameEl = document.createElement('span');
  nameEl.className = 'c-vn-venue-chip__name';
  nameEl.textContent = displayName;

  chip.append(tile, nameEl);

  if (opts.onRemove) {
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'c-vn-venue-chip__remove';
    removeBtn.setAttribute('aria-label', `Bỏ chọn quán ${displayName}`);
    removeBtn.appendChild(icon('close', { size: 16 }));
    removeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      opts.onRemove?.();
    });
    chip.appendChild(removeBtn);
  }

  return chip;
}

/**
 * Renders a Vietnamese dish illustration (`icon` or round `seal` stamp) with automatic fallback.
 */
export function createVnDishArt(
  dishId: string | null | undefined,
  opts: VnDishArtOptions = {},
): HTMLSpanElement {
  const size = Math.max(20, Math.min(200, Math.round(opts.size ?? 96)));
  const dish = getDishById(dishId);
  const variant = opts.variant ?? 'icon';

  const wrap = document.createElement('span');
  const classes = ['c-vn-dish-art'];
  if (opts.bounce) classes.push('c-vn-dish-art--bounce');
  if (opts.className) classes.push(opts.className);
  wrap.className = classes.join(' ');
  wrap.style.setProperty('--vn-dish-size', `${size}px`);

  const mountFallbackIcon = () => {
    wrap.dataset.vnDishFallback = opts.fallbackIcon ?? 'sparkle';
    wrap.replaceChildren(
      icon(opts.fallbackIcon ?? 'sparkle', {
        size: nearestAppIconSize(size),
        label: opts.alt || undefined,
      }),
    );
  };

  if (!dish) {
    mountFallbackIcon();
    return wrap;
  }

  wrap.dataset.vnDishId = dish.id;
  const img = document.createElement('img');
  img.className = 'c-vn-dish-art__img';
  img.src = variant === 'seal' ? dish.sealUrl : dish.iconUrl;
  img.alt = opts.alt ?? '';
  img.width = size;
  img.height = size;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', mountFallbackIcon, { once: true });
  wrap.appendChild(img);
  return wrap;
}
