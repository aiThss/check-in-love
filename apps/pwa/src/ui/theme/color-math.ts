export interface OklchColor {
  /** Perceptual lightness in [0, 1] */
  l: number;
  /** Chroma >= 0 (typically 0..0.37) */
  c: number;
  /** Hue angle in [0, 360) */
  h: number;
}

export interface ParsedAccentColor {
  hex: string;
  oklch: OklchColor;
}

export interface AccentColorPalette {
  solidBg: string;
  solidP3: string;
  onSolid: string;
  inkOnPaper: string;
  inkP3: string;
  paperBg: string;
}

export interface DerivedAccentTheme {
  swatchHex: string;
  swatchP3: string;
  hue: number;
  saturation: number;
  textOnAccent: string;
  oklch: OklchColor;
  light: AccentColorPalette;
  dark: AccentColorPalette;
}

const HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const OKLCH_RE = /^oklch\(\s*([^\s,/]+)\s+([^\s,/]+)\s+([^\s,/)]+)(?:\s*\/\s*[^\s)]+)?\s*\)$/i;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parseHexColor(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const match = HEX_RE.exec(input.trim());
  if (!match) return null;
  const raw = match[1].toLowerCase();
  if (raw.length === 3) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`;
  }
  return `#${raw}`;
}

export function isValidHexColor(input: string | null | undefined): boolean {
  return parseHexColor(input) !== null;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const normalized = parseHexColor(hex);
  if (!normalized) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ];
}

export function rgbTupleToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function relativeLuminanceFromHex(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function wcagContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminanceFromHex(foregroundHex);
  const l2 = relativeLuminanceFromHex(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function srgbChannelToLinear(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function linearToSrgbByte(linear: number): number {
  const c = clamp(linear, 0, 1);
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return clamp(Math.round(s * 255), 0, 255);
}

export function rgbToOklch(r255: number, g255: number, b255: number): OklchColor {
  const r = srgbChannelToLinear(r255);
  const g = srgbChannelToLinear(g255);
  const b = srgbChannelToLinear(b255);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const lRoot = Math.cbrt(l);
  const mRoot = Math.cbrt(m);
  const sRoot = Math.cbrt(s);

  const L = clamp(0.2104542553 * lRoot + 0.7936177850 * mRoot - 0.0040720468 * sRoot, 0, 1);
  const a = 1.9779984951 * lRoot - 2.4285922050 * mRoot + 0.4505937099 * sRoot;
  const bLab = 0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.8086757660 * sRoot;

  const C = Math.hypot(a, bLab);
  const H = C < 1e-5 ? 0 : ((Math.atan2(bLab, a) * 180) / Math.PI + 360) % 360;
  return { l: L, c: C, h: H };
}

function oklchToLmsCubed(l: number, c: number, h: number): [number, number, number] {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const bLab = c * Math.sin(rad);

  const lRoot = l + 0.3963377774 * a + 0.2158037573 * bLab;
  const mRoot = l - 0.1055613458 * a - 0.0638541728 * bLab;
  const sRoot = l - 0.0894841775 * a - 1.2914855480 * bLab;

  return [lRoot * lRoot * lRoot, mRoot * mRoot * mRoot, sRoot * sRoot * sRoot];
}

function oklchToLinearSrgb(l: number, c: number, h: number): [number, number, number] {
  const [lc, mc, sc] = oklchToLmsCubed(l, c, h);
  return [
    +4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
    -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
    -0.0041960863 * lc - 0.7034186147 * mc + 1.7076147010 * sc,
  ];
}

function oklchToLinearP3(l: number, c: number, h: number): [number, number, number] {
  const [lc, mc, sc] = oklchToLmsCubed(l, c, h);
  return [
    +3.1277710057 * lc - 2.2571369586 * mc + 0.1293659529 * sc,
    -1.0910090462 * lc + 2.4133319958 * mc - 0.3223229496 * sc,
    -0.0260108152 * lc - 0.5080406564 * mc + 1.5340514716 * sc,
  ];
}

function inUnitGamut([r, g, b]: [number, number, number]): boolean {
  const eps = 1e-4;
  return r >= -eps && r <= 1 + eps && g >= -eps && g <= 1 + eps && b >= -eps && b <= 1 + eps;
}

function maxGamutChroma(
  l: number,
  h: number,
  toLinear: (lVal: number, cVal: number, hVal: number) => [number, number, number],
  upper = 0.4,
): number {
  if (l <= 0.001 || l >= 0.999) return 0;
  let lo = 0;
  let hi = upper;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    if (inUnitGamut(toLinear(l, mid, h))) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function oklchToHex(l: number, c: number, h: number): string {
  const safeL = clamp(l, 0, 1);
  if (safeL <= 0.0005) return '#000000';
  if (safeL >= 0.9995) return '#ffffff';
  const safeC = Math.max(0, c);
  let rgb = oklchToLinearSrgb(safeL, safeC, h);
  if (!inUnitGamut(rgb)) {
    const fittedC = maxGamutChroma(safeL, h, oklchToLinearSrgb, safeC);
    rgb = oklchToLinearSrgb(safeL, fittedC, h);
  }
  return rgbTupleToHex(linearToSrgbByte(rgb[0]), linearToSrgbByte(rgb[1]), linearToSrgbByte(rgb[2]));
}

export function oklchToP3Css(l: number, baseChroma: number, h: number): string {
  const safeL = clamp(l, 0, 1);
  const safeH = ((h % 360) + 360) % 360;
  if (baseChroma < 0.015 || safeL <= 0.01 || safeL >= 0.99) {
    return `oklch(${safeL.toFixed(4)} ${Math.max(0, baseChroma).toFixed(4)} ${safeH.toFixed(2)})`;
  }
  const srgbMax = maxGamutChroma(safeL, safeH, oklchToLinearSrgb, 0.38);
  const p3Max = maxGamutChroma(safeL, safeH, oklchToLinearP3, 0.42);
  const vividness = srgbMax > 1e-4 ? clamp(baseChroma / srgbMax, 0, 1.25) : 0;
  const boosted = vividness > 0.45 ? baseChroma * (1 + 0.22 * Math.min(1, vividness)) : baseChroma;
  const finalC = Math.min(p3Max, Math.max(baseChroma, boosted));
  return `oklch(${safeL.toFixed(4)} ${finalC.toFixed(4)} ${safeH.toFixed(2)})`;
}

export function parseOklchColor(input: string | null | undefined): OklchColor | null {
  if (typeof input !== 'string') return null;
  const match = OKLCH_RE.exec(input.trim());
  if (!match) return null;

  const [, lRaw, cRaw, hRaw] = match;
  const lNum = lRaw.endsWith('%') ? parseFloat(lRaw.slice(0, -1)) / 100 : parseFloat(lRaw);
  const cNum = cRaw.endsWith('%') ? (parseFloat(cRaw.slice(0, -1)) / 100) * 0.4 : parseFloat(cRaw);

  let hNum: number;
  const hLower = hRaw.toLowerCase();
  if (hLower.endsWith('turn')) hNum = parseFloat(hLower.slice(0, -4)) * 360;
  else if (hLower.endsWith('rad')) hNum = (parseFloat(hLower.slice(0, -3)) * 180) / Math.PI;
  else if (hLower.endsWith('grad')) hNum = parseFloat(hLower.slice(0, -4)) * 0.9;
  else if (hLower.endsWith('deg')) hNum = parseFloat(hLower.slice(0, -3));
  else hNum = parseFloat(hLower);

  if (!Number.isFinite(lNum) || !Number.isFinite(cNum) || !Number.isFinite(hNum)) return null;
  if (lNum < 0 || lNum > 1 || cNum < 0 || cNum > 0.5) return null;

  return {
    l: lNum,
    c: cNum,
    h: ((hNum % 360) + 360) % 360,
  };
}

export function parseAccentColor(input: string | null | undefined): ParsedAccentColor | null {
  const hex = parseHexColor(input);
  if (hex) {
    const [r, g, b] = hexToRgbTuple(hex);
    return { hex, oklch: rgbToOklch(r, g, b) };
  }
  const oklch = parseOklchColor(input);
  if (oklch) {
    return { hex: oklchToHex(oklch.l, oklch.c, oklch.h), oklch };
  }
  return null;
}

export function rgbToHslMeta(hex: string): { hue: number; saturation: number } {
  const [r255, g255, b255] = hexToRgbTuple(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) * 0.5;
  if (d < 1e-5) return { hue: 0, saturation: 0 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { hue: Math.round(h) % 360, saturation: Math.round(clamp(s, 0, 1) * 100) };
}

export function hexToHsv(hex: string, fallbackHue = 0): { h: number; s: number; v: number } {
  const [r255, g255, b255] = hexToRgbTuple(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const v = max;
  const s = max === 0 ? 0 : d / max;
  if (d < 1e-5) return { h: fallbackHue, s: 0, v };
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h: ((h % 360) + 360) % 360, s, v };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 1);
  const val = clamp(v, 0, 1);
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  let r: number;
  let g: number;
  let b: number;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbTupleToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function adjustHueForDarkYellow(h: number, l: number, c: number): number {
  if (c > 0.04 && h >= 82 && h <= 116 && l < 0.78) {
    const shift = 18 * clamp((0.78 - l) / 0.34, 0, 1);
    return (h - shift + 360) % 360;
  }
  return h;
}

function darkenUntilContrast(
  startL: number,
  c: number,
  h: number,
  againstBgs: string[],
  minRatio: number,
): { hex: string; l: number } {
  const passes = (candHex: string) => againstBgs.every((bg) => wcagContrastRatio(candHex, bg) >= minRatio);
  const initialHex = oklchToHex(startL, c, adjustHueForDarkYellow(h, startL, c));
  if (passes(initialHex)) return { hex: initialHex, l: startL };

  let lo = 0;
  let hi = startL;
  let bestHex = '#000000';
  let bestL = 0;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) * 0.5;
    const candHex = oklchToHex(mid, c, adjustHueForDarkYellow(h, mid, c));
    if (passes(candHex)) {
      bestHex = candHex;
      bestL = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return { hex: bestHex, l: bestL };
}

function lightenUntilContrast(
  startL: number,
  c: number,
  h: number,
  againstBgs: string[],
  minRatio: number,
): { hex: string; l: number } {
  const passes = (candHex: string) => againstBgs.every((bg) => wcagContrastRatio(candHex, bg) >= minRatio);
  const initialHex = oklchToHex(startL, c, h);
  if (passes(initialHex)) return { hex: initialHex, l: startL };

  let lo = startL;
  let hi = 1;
  let bestHex = '#ffffff';
  let bestL = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) * 0.5;
    const candHex = oklchToHex(mid, c, h);
    if (passes(candHex)) {
      bestHex = candHex;
      bestL = mid;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return { hex: bestHex, l: bestL };
}

export function deriveAccentPalette(input: string): DerivedAccentTheme {
  const parsed = parseAccentColor(input);
  if (!parsed) {
    throw new Error(`Invalid accent color: ${input}`);
  }

  const { hex: swatchHex, oklch } = parsed;
  const { l, c, h } = oklch;
  const { hue, saturation } = rgbToHslMeta(swatchHex);
  const swatchP3 = oklchToP3Css(l, c, h);

  // Contrast-checked foreground for elements backed directly by --accent-500
  const textOnAccent =
    wcagContrastRatio('#1f0f15', swatchHex) >= 4.5 && relativeLuminanceFromHex(swatchHex) > 0.34
      ? '#1f0f15'
      : '#ffffff';

  // Subtle editorial paper backgrounds harmonized with user hue (or neutral Obsidian Graphite)
  const lightPaperBg = c < 0.015 ? '#fff8f4' : oklchToHex(0.982, Math.min(c * 0.08, 0.012), h);
  const darkPaperBg = c < 0.015 ? '#212127' : oklchToHex(0.255, Math.min(c * 0.09, 0.018), h);

  // Light solid button: keep rich chroma, ensure >= 4.65:1 with #ffffff AND readable on paper
  const lightSolidChroma = c < 0.018 ? c : Math.max(c, Math.min(0.16, c * 1.15));
  const lightSolidStartL = clamp(l, 0.24, 0.58);
  const lightSolid = darkenUntilContrast(lightSolidStartL, lightSolidChroma, h, ['#ffffff'], 4.68);
  const lightSolidHue = adjustHueForDarkYellow(h, lightSolid.l, lightSolidChroma);

  // Light ink on paper & pastel pink canvas (#f8e2e7)
  const lightInkChroma = c < 0.018 ? c : Math.max(c * 0.95, Math.min(0.14, c));
  const lightInkStartL = Math.min(l, 0.48);
  const lightInk = darkenUntilContrast(
    lightInkStartL,
    lightInkChroma,
    h,
    [lightPaperBg, '#fff8f4', '#f8e2e7'],
    4.6,
  );
  const lightInkHue = adjustHueForDarkYellow(h, lightInk.l, lightInkChroma);

  // Dark solid button: bright pastel colours keep their sunny fill with #1f0f15 ink;
  // medium/deep colours use crisp #ffffff ink with lifted minimum lightness on dark plum
  let darkOnSolid: '#1f0f15' | '#ffffff';
  let darkSolid: { hex: string; l: number };
  const darkSolidChroma = c < 0.018 ? c : Math.max(c, 0.12);
  if (l >= 0.72) {
    darkOnSolid = '#1f0f15';
    const targetL = clamp(l, 0.74, 0.9);
    darkSolid = lightenUntilContrast(targetL, c, h, ['#1f0f15', darkPaperBg, '#0F0F12'], 4.65);
  } else {
    darkOnSolid = '#ffffff';
    const targetL = Math.max(l, 0.48);
    darkSolid = darkenUntilContrast(targetL, darkSolidChroma, h, ['#ffffff'], 4.65);
  }
  const darkSolidHue = darkOnSolid === '#ffffff' ? adjustHueForDarkYellow(h, darkSolid.l, darkSolidChroma) : h;

  // Dark ink on Obsidian Graphite paper (#212127) & canvas (#0F0F12)
  const darkInkChroma = c < 0.018 ? c : Math.min(Math.max(c * 0.82, 0.09), 0.16);
  const darkInkStartL = clamp(Math.max(l, 0.78), 0.74, 0.9);
  const darkInk = lightenUntilContrast(
    darkInkStartL,
    darkInkChroma,
    h,
    [darkPaperBg, '#212127', '#0F0F12'],
    4.6,
  );

  return {
    swatchHex,
    swatchP3,
    hue,
    saturation,
    textOnAccent,
    oklch,
    light: {
      solidBg: lightSolid.hex,
      solidP3: oklchToP3Css(lightSolid.l, lightSolidChroma, lightSolidHue),
      onSolid: '#ffffff',
      inkOnPaper: lightInk.hex,
      inkP3: oklchToP3Css(lightInk.l, lightInkChroma, lightInkHue),
      paperBg: lightPaperBg,
    },
    dark: {
      solidBg: darkSolid.hex,
      solidP3: oklchToP3Css(darkSolid.l, darkOnSolid === '#1f0f15' ? c : darkSolidChroma, darkSolidHue),
      onSolid: darkOnSolid,
      inkOnPaper: darkInk.hex,
      inkP3: oklchToP3Css(darkInk.l, darkInkChroma, h),
      paperBg: darkPaperBg,
    },
  };
}
