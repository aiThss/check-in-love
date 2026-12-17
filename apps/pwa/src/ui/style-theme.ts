/**
 * ui/style-theme.ts — Dual UI Style Engine (`puzzle` vs `liquid-glass`).
 *
 * - `puzzle` (Giấy & Nét Mực cổ điển trước commit 833d46e):
 *     100% TypeScript + CSS thuần, tải 0 KB React/Tailwind/WebGL2, tối ưu pin & FPS.
 * - `liquid-glass` (Kính lỏng WebGL2 từ bilalgursen/liquid-glass):
 *     Lazy-load React 19 Islands + Tailwind v4 scoped + 11 thành phần nguyên bản.
 * - `auto` (mặc định): máy mạnh (`full` + WebGL2) → `liquid-glass`; máy tầm trung/yếu (`mid`/`lite`) → `puzzle`.
 * - Lưu lựa chọn trong localStorage `lovecheck_ui_v2_style` (đúng tiền tố tương thích v2).
 */

import { measureFps } from '../utils/fps-probe';
import { resolveGlassTier, type GlassTier } from './glass';

export type UiStylePreference = 'auto' | 'liquid-glass' | 'puzzle';
export type UiStyle = 'liquid-glass' | 'puzzle';

export const UI_STYLE_STORAGE_KEY = 'lovecheck_ui_v2_style';
export const UI_STYLE_CHANGE_EVENT = 'cil:ui-style-change';

const LAG_HINT_SESSION_KEY = 'lovecheck_ui_v2_lg_lag_hint';

let cachedWebGL2: boolean | null = null;

export function supportsWebGL2(): boolean {
  if (cachedWebGL2 !== null) return cachedWebGL2;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    cachedWebGL2 = Boolean(gl);
    if (gl && 'getExtension' in gl) {
      // Giải phóng context kiểm tra ngay lập tức để không chiếm slot WebGL
      (gl as WebGL2RenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    cachedWebGL2 = false;
  }
  return cachedWebGL2;
}

export function resetWebGL2Cache(): void {
  cachedWebGL2 = null;
}

export function getUiStylePreference(): UiStylePreference {
  try {
    const raw = localStorage.getItem(UI_STYLE_STORAGE_KEY);
    if (raw === 'auto' || raw === 'liquid-glass' || raw === 'puzzle') return raw;
  } catch {
    /* storage bị chặn → auto */
  }
  return 'auto';
}

export interface ResolveStyleOptions {
  tier?: GlassTier;
  webgl2?: boolean;
}

export function resolveUiStyle(
  pref: UiStylePreference = getUiStylePreference(),
  opts: ResolveStyleOptions = {},
): UiStyle {
  if (pref === 'liquid-glass' || pref === 'puzzle') return pref;
  const tier = opts.tier ?? resolveGlassTier();
  const webgl2 = opts.webgl2 ?? supportsWebGL2();
  return tier === 'full' && webgl2 ? 'liquid-glass' : 'puzzle';
}

export function getActiveUiStyle(): UiStyle {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-ui-style');
    if (attr === 'liquid-glass' || attr === 'puzzle') return attr;
  }
  return resolveUiStyle();
}

export function isLiquidGlassStyle(): boolean {
  return getActiveUiStyle() === 'liquid-glass';
}

export function applyUiStyle(style: UiStyle = resolveUiStyle()): void {
  if (typeof document === 'undefined') return;
  const prev = document.documentElement.getAttribute('data-ui-style');
  document.documentElement.setAttribute('data-ui-style', style);
  if (prev !== style) {
    window.dispatchEvent(new CustomEvent<UiStyle>(UI_STYLE_CHANGE_EVENT, { detail: style }));
  }
}

export function onUiStyleChange(listener: (style: UiStyle) => void): () => void {
  const handler = (event: Event): void => {
    const custom = event as CustomEvent<UiStyle>;
    listener(custom.detail ?? getActiveUiStyle());
  };
  window.addEventListener(UI_STYLE_CHANGE_EVENT, handler);
  return () => window.removeEventListener(UI_STYLE_CHANGE_EVENT, handler);
}

function scheduleManualLiquidGlassLagCheck(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (resolveGlassTier() === 'full') return;
  try {
    if (sessionStorage.getItem(LAG_HINT_SESSION_KEY) === '1') return;
  } catch {
    /* ignore */
  }

  window.setTimeout(async () => {
    if (document.hidden || getActiveUiStyle() !== 'liquid-glass') return;
    const report = await measureFps(1200);
    if (report.frames >= 10 && report.p95FrameMs > 28) {
      try {
        sessionStorage.setItem(LAG_HINT_SESSION_KEY, '1');
      } catch {
        /* ignore */
      }
      void import('../components/toast').then(({ showToast }) => {
        showToast('Hiệu ứng Liquid Glass hơi nặng trên máy này — bạn có thể đổi sang Puzzle trong Hồ sơ', 'info');
      });
    }
  }, 3500);
}

export function setUiStylePreference(pref: UiStylePreference): UiStyle {
  try {
    if (pref === 'auto') localStorage.removeItem(UI_STYLE_STORAGE_KEY);
    else localStorage.setItem(UI_STYLE_STORAGE_KEY, pref);
  } catch {
    /* bỏ qua */
  }
  const resolved = resolveUiStyle(pref);
  applyUiStyle(resolved);
  if (pref === 'liquid-glass') {
    scheduleManualLiquidGlassLagCheck();
  }
  return resolved;
}

let initialized = false;

export function initUiStyleTheme(): UiStyle {
  const resolved = resolveUiStyle();
  applyUiStyle(resolved);
  if (!initialized && typeof window !== 'undefined') {
    initialized = true;
    if (getUiStylePreference() === 'liquid-glass') {
      scheduleManualLiquidGlassLagCheck();
    }
  }
  return resolved;
}
