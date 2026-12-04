import { store, type AppState } from '../../store/index';
import {
  deriveAccentPalette,
  hexToRgbTuple,
  oklchToP3Css,
  parseAccentColor,
  relativeLuminanceFromHex,
  wcagContrastRatio,
  type AccentColorPalette,
  type DerivedAccentTheme,
} from './color-math';

export {
  clamp,
  deriveAccentPalette,
  hexToHsv,
  hsvToHex,
  isValidHexColor,
  oklchToHex,
  oklchToP3Css,
  parseAccentColor,
  parseHexColor,
  parseOklchColor,
  rgbToHslMeta,
  rgbToOklch,
  type AccentColorPalette,
  type DerivedAccentTheme,
  type OklchColor,
  type ParsedAccentColor,
} from './color-math';

export type UiThemePreference = AppState['theme'];
export type UiPresetAccentId =
  | 'cherry'
  | 'red-orange'
  | 'peach'
  | 'cream'
  | 'mint'
  | 'sky'
  | 'lavender'
  | 'rose-peach';
export type UiLegacyAccentId = 'rose' | 'coral' | 'violet' | 'teal' | 'sky' | 'amber';
export type UiAccentId = UiPresetAccentId | UiLegacyAccentId | 'custom';
export type UiReducedMotionPreference = 'system' | 'on' | 'off';

export const UI_THEME_STORAGE_KEY = 'lovecheck_ui_v2_theme';
export const UI_ACCENT_STORAGE_KEY = 'lovecheck_ui_v2_accent';
export const UI_ACCENT_CUSTOM_STORAGE_KEY = 'lovecheck_ui_v2_accent_custom';
export const UI_REDUCED_MOTION_STORAGE_KEY = 'lovecheck_ui_v2_reduced_motion';

export interface AccentPreset {
  id: Exclude<UiAccentId, 'custom'>;
  label: string;
  hue: number;
  swatchHex: string;
  swatchP3: string;
  textOnAccent: string;
  light: {
    solidBg: string;
    onSolid: string;
    inkOnPaper: string;
    paperBg: string;
  };
  dark: {
    solidBg: string;
    onSolid: string;
    inkOnPaper: string;
    paperBg: string;
  };
}

function createPreset(id: Exclude<UiAccentId, 'custom'>, label: string, swatchHex: string): AccentPreset {
  const derived = deriveAccentPalette(swatchHex);
  return {
    id,
    label,
    hue: derived.hue,
    swatchHex: derived.swatchHex,
    swatchP3: derived.swatchP3,
    textOnAccent: derived.textOnAccent,
    light: {
      solidBg: derived.light.solidBg,
      onSolid: derived.light.onSolid,
      inkOnPaper: derived.light.inkOnPaper,
      paperBg: '#fff8f4',
    },
    dark: {
      solidBg: derived.dark.solidBg,
      onSolid: derived.dark.onSolid,
      inkOnPaper: derived.dark.inkOnPaper,
      paperBg: '#262A3A',
    },
  };
}

/** 8 young, fresh quick-pick swatches shown in the v2 Accent Picker */
export const ACCENT_PRESETS: readonly AccentPreset[] = [
  createPreset('cherry', 'Hồng cherry', '#ff2e6c'),
  createPreset('red-orange', 'Đỏ cam', '#ff5733'),
  createPreset('peach', 'Cam đào', '#ff8c69'),
  createPreset('cream', 'Vàng kem', '#ffd86b'),
  createPreset('mint', 'Xanh bạc hà', '#2ed3a7'),
  createPreset('sky', 'Xanh trời', '#38a3ff'),
  createPreset('lavender', 'Tím lavender', '#a78bfa'),
  createPreset('rose-peach', 'Hồng đào', '#ff6b8b'),
] as const;

/** Legacy 6 preset definitions kept valid so existing users never lose their saved accent */
export const LEGACY_ACCENT_PRESETS: readonly AccentPreset[] = [
  {
    id: 'rose',
    label: 'Hồng nguyên bản',
    hue: 339,
    swatchHex: '#ff3b7f',
    swatchP3: oklchToP3Css(0.648, 0.246, 354.5),
    textOnAccent: '#ffffff',
    light: { solidBg: '#d9205f', onSolid: '#ffffff', inkOnPaper: '#b4124b', paperBg: '#fff8f4' },
    dark: { solidBg: '#e0246a', onSolid: '#ffffff', inkOnPaper: '#ff8fb6', paperBg: '#262A3A' },
  },
  {
    id: 'coral',
    label: 'San hô ấm',
    hue: 16,
    swatchHex: '#ff6242',
    swatchP3: oklchToP3Css(0.684, 0.207, 32.5),
    textOnAccent: '#ffffff',
    light: { solidBg: '#c83717', onSolid: '#ffffff', inkOnPaper: '#9f270c', paperBg: '#fff8f4' },
    dark: { solidBg: '#d43d1c', onSolid: '#ffffff', inkOnPaper: '#ffab96', paperBg: '#262A3A' },
  },
  {
    id: 'violet',
    label: 'Tím chiều tà',
    hue: 262,
    swatchHex: '#8b5cf6',
    swatchP3: oklchToP3Css(0.606, 0.219, 292.7),
    textOnAccent: '#ffffff',
    light: { solidBg: '#6d35de', onSolid: '#ffffff', inkOnPaper: '#5521b5', paperBg: '#fff8f4' },
    dark: { solidBg: '#7640e6', onSolid: '#ffffff', inkOnPaper: '#cbb2ff', paperBg: '#262A3A' },
  },
  {
    id: 'teal',
    label: 'Ngọc lam dịu',
    hue: 172,
    swatchHex: '#14b8a6',
    swatchP3: oklchToP3Css(0.704, 0.123, 182.5),
    textOnAccent: '#ffffff',
    light: { solidBg: '#0c776b', onSolid: '#ffffff', inkOnPaper: '#085c53', paperBg: '#fff8f4' },
    dark: { solidBg: '#0d7f72', onSolid: '#ffffff', inkOnPaper: '#7cead9', paperBg: '#262A3A' },
  },
  ACCENT_PRESETS.find((p) => p.id === 'sky')!,
  {
    id: 'amber',
    label: 'Mật ong nắng',
    hue: 33,
    swatchHex: '#f59e0b',
    swatchP3: oklchToP3Css(0.769, 0.165, 70.1),
    textOnAccent: '#1f0f15',
    light: { solidBg: '#a85503', onSolid: '#ffffff', inkOnPaper: '#854000', paperBg: '#fff8f4' },
    dark: { solidBg: '#b45a04', onSolid: '#ffffff', inkOnPaper: '#fcd37d', paperBg: '#262A3A' },
  },
] as const;

const PRESET_MAP = new Map<string, AccentPreset>();
for (const p of LEGACY_ACCENT_PRESETS) PRESET_MAP.set(p.id, p);
for (const p of ACCENT_PRESETS) PRESET_MAP.set(p.id, p);

const CUSTOM_ACCENT_CSS_VARS = [
  '--accent-custom-h',
  '--accent-custom-s',
  '--accent-custom-500',
  '--accent-custom-500-p3',
  '--accent-custom-text-on-accent',
  '--accent-custom-light-solid-bg',
  '--accent-custom-light-solid-p3',
  '--accent-custom-light-on-solid',
  '--accent-custom-light-ink-on-paper',
  '--accent-custom-light-ink-p3',
  '--accent-custom-light-paper-bg',
  '--accent-custom-dark-solid-bg',
  '--accent-custom-dark-solid-p3',
  '--accent-custom-dark-on-solid',
  '--accent-custom-dark-ink-on-paper',
  '--accent-custom-dark-ink-p3',
  '--accent-custom-dark-paper-bg',
] as const;

export const THEME_CHROME_HEX = {
  light: '#f8e2e7',
  dark: '#07080D',
} as const;

export function isValidAccentId(value: string | null | undefined): value is UiAccentId {
  if (!value) return false;
  if (value === 'custom') return true;
  return PRESET_MAP.has(value);
}

export function getPresetById(id: string | null | undefined): AccentPreset | undefined {
  return id ? PRESET_MAP.get(id) : undefined;
}

export function getUiCustomAccent(): string | null {
  try {
    const raw = localStorage.getItem(UI_ACCENT_CUSTOM_STORAGE_KEY);
    const parsed = parseAccentColor(raw);
    if (parsed) return parsed.hex;
  } catch {}
  return null;
}

export function getUiAccent(): UiAccentId {
  try {
    const raw = localStorage.getItem(UI_ACCENT_STORAGE_KEY);
    if (raw === 'custom') {
      return getUiCustomAccent() ? 'custom' : 'rose';
    }
    if (isValidAccentId(raw)) return raw;
  } catch {}
  return 'rose';
}

function clearCustomAccentCssVars(root: HTMLElement): void {
  for (const prop of CUSTOM_ACCENT_CSS_VARS) {
    root.style.removeProperty(prop);
  }
}

function applyCustomAccentCssVars(root: HTMLElement, derived: DerivedAccentTheme): void {
  const s = root.style;
  s.setProperty('--accent-custom-h', String(derived.hue));
  s.setProperty('--accent-custom-s', `${derived.saturation}%`);
  s.setProperty('--accent-custom-500', derived.swatchHex);
  s.setProperty('--accent-custom-500-p3', derived.swatchP3);
  s.setProperty('--accent-custom-text-on-accent', derived.textOnAccent);

  s.setProperty('--accent-custom-light-solid-bg', derived.light.solidBg);
  s.setProperty('--accent-custom-light-solid-p3', derived.light.solidP3);
  s.setProperty('--accent-custom-light-on-solid', derived.light.onSolid);
  s.setProperty('--accent-custom-light-ink-on-paper', derived.light.inkOnPaper);
  s.setProperty('--accent-custom-light-ink-p3', derived.light.inkP3);
  s.setProperty('--accent-custom-light-paper-bg', derived.light.paperBg);

  s.setProperty('--accent-custom-dark-solid-bg', derived.dark.solidBg);
  s.setProperty('--accent-custom-dark-solid-p3', derived.dark.solidP3);
  s.setProperty('--accent-custom-dark-on-solid', derived.dark.onSolid);
  s.setProperty('--accent-custom-dark-ink-on-paper', derived.dark.inkOnPaper);
  s.setProperty('--accent-custom-dark-ink-p3', derived.dark.inkP3);
  s.setProperty('--accent-custom-dark-paper-bg', derived.dark.paperBg);
}

export function setUiCustomAccent(colorInput: string): DerivedAccentTheme | null {
  const parsed = parseAccentColor(colorInput);
  if (!parsed) return null;

  const derived = deriveAccentPalette(colorInput);
  try {
    localStorage.setItem(UI_ACCENT_CUSTOM_STORAGE_KEY, derived.swatchHex);
    localStorage.setItem(UI_ACCENT_STORAGE_KEY, 'custom');
  } catch {}

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    applyCustomAccentCssVars(root, derived);
    root.setAttribute('data-accent', 'custom');
  }
  return derived;
}

export function setUiAccent(accent: UiAccentId | string): void {
  if (accent === 'custom') {
    let rawCustom: string | null = null;
    try {
      rawCustom = localStorage.getItem(UI_ACCENT_CUSTOM_STORAGE_KEY);
    } catch {}
    if (rawCustom && setUiCustomAccent(rawCustom)) return;
    setUiAccent('rose');
    return;
  }

  if (!PRESET_MAP.has(accent) && parseAccentColor(accent)) {
    setUiCustomAccent(accent);
    return;
  }

  const safeAccent = PRESET_MAP.has(accent) ? (accent as Exclude<UiAccentId, 'custom'>) : 'rose';
  try {
    localStorage.setItem(UI_ACCENT_STORAGE_KEY, safeAccent);
  } catch {}
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    clearCustomAccentCssVars(root);
    if (safeAccent === 'rose') {
      root.removeAttribute('data-accent');
    } else {
      root.setAttribute('data-accent', safeAccent);
    }
  }
}

export function getActiveAccentHex(): string {
  const active = getUiAccent();
  if (active === 'custom') {
    return getUiCustomAccent() ?? '#ff3b7f';
  }
  return PRESET_MAP.get(active)?.swatchHex ?? '#ff3b7f';
}

export function getActiveAccentPalette(): {
  id: UiAccentId;
  label: string;
  swatchHex: string;
  light: AccentColorPalette | AccentPreset['light'];
  dark: AccentColorPalette | AccentPreset['dark'];
} {
  const active = getUiAccent();
  if (active === 'custom') {
    const customHex = getUiCustomAccent() ?? '#ff3b7f';
    const derived = deriveAccentPalette(customHex);
    return {
      id: 'custom',
      label: 'Màu tự chọn',
      swatchHex: derived.swatchHex,
      light: derived.light,
      dark: derived.dark,
    };
  }
  const preset = PRESET_MAP.get(active) ?? PRESET_MAP.get('rose')!;
  return {
    id: preset.id,
    label: preset.label,
    swatchHex: preset.swatchHex,
    light: preset.light,
    dark: preset.dark,
  };
}

export function getUiReducedMotion(): UiReducedMotionPreference {
  try {
    const raw = localStorage.getItem(UI_REDUCED_MOTION_STORAGE_KEY);
    if (raw === 'on' || raw === 'off' || raw === 'system') return raw;
  } catch {}
  return 'system';
}

export function setUiReducedMotion(pref: UiReducedMotionPreference): void {
  try {
    localStorage.setItem(UI_REDUCED_MOTION_STORAGE_KEY, pref);
  } catch {}
  applyReducedMotionAttribute(pref);
}

export function isReducedMotionActive(): boolean {
  const pref = getUiReducedMotion();
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark), (prefers-reduced-motion: reduce)').media !== ''
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function applyReducedMotionAttribute(pref: UiReducedMotionPreference): void {
  if (typeof document === 'undefined') return;
  if (pref === 'on' || pref === 'off') {
    document.documentElement.setAttribute('data-reduced-motion', pref);
  } else {
    document.documentElement.removeAttribute('data-reduced-motion');
  }
}

export function getResolvedTheme(pref: UiThemePreference = store.get().theme): 'light' | 'dark' {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  const prefersDark = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark)').matches;
  return prefersDark ? 'dark' : 'light';
}

export function syncThemeColorMeta(resolved: 'light' | 'dark' = getResolvedTheme()): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = THEME_CHROME_HEX[resolved];
}

export function setUiTheme(theme: UiThemePreference): void {
  try {
    localStorage.setItem(UI_THEME_STORAGE_KEY, theme);
  } catch {}
  store.set({ theme });
  syncThemeColorMeta(getResolvedTheme(theme));
}

let initialized = false;

export function initUiThemeEngine(): void {
  if (typeof document === 'undefined') return;

  // Hydrate stored v2 theme if present while keeping legacy store in sync
  try {
    const v2Theme = localStorage.getItem(UI_THEME_STORAGE_KEY);
    if ((v2Theme === 'light' || v2Theme === 'dark' || v2Theme === 'system') && v2Theme !== store.get().theme) {
      store.set({ theme: v2Theme });
    } else {
      localStorage.setItem(UI_THEME_STORAGE_KEY, store.get().theme);
    }
  } catch {}

  setUiAccent(getUiAccent());
  applyReducedMotionAttribute(getUiReducedMotion());
  syncThemeColorMeta(getResolvedTheme(store.get().theme));

  if (initialized) return;
  initialized = true;

  store.subscribe((next, prev) => {
    if (next.theme !== prev.theme) {
      try {
        localStorage.setItem(UI_THEME_STORAGE_KEY, next.theme);
      } catch {}
      syncThemeColorMeta(getResolvedTheme(next.theme));
    }
  });

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (store.get().theme === 'system') {
        syncThemeColorMeta(getResolvedTheme('system'));
      }
    });
  }
}

// ── WCAG 2.1 Luminance & Contrast Verification Utilities ────────────────────

export function hexToRgb(hex: string): [number, number, number] {
  return hexToRgbTuple(hex);
}

export function relativeLuminance(hex: string): number {
  return relativeLuminanceFromHex(hex);
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  return wcagContrastRatio(foregroundHex, backgroundHex);
}

export function meetsWcagAA(foregroundHex: string, backgroundHex: string, largeText = false): boolean {
  return contrastRatio(foregroundHex, backgroundHex) >= (largeText ? 3.0 : 4.5);
}
