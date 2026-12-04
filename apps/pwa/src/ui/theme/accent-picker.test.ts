// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../../store/index';
import { createAccentPicker } from '../color-picker';
import {
  ACCENT_PRESETS,
  LEGACY_ACCENT_PRESETS,
  UI_ACCENT_CUSTOM_STORAGE_KEY,
  UI_ACCENT_STORAGE_KEY,
  contrastRatio,
  deriveAccentPalette,
  getActiveAccentHex,
  getUiAccent,
  getUiCustomAccent,
  hsvToHex,
  initUiThemeEngine,
  isValidAccentId,
  isValidHexColor,
  parseAccentColor,
  parseHexColor,
  parseOklchColor,
  setUiAccent,
  setUiCustomAccent,
} from './index';

describe('Free Accent Colour Engine & Tactile Picker', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '<meta name="theme-color" content="#f8e2e7" />';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-accent');
    document.documentElement.removeAttribute('style');
    store.set({ theme: 'light' });
  });

  it('validates and parses hex (#rgb, #rrggbb) and oklch() inputs safely', () => {
    expect(parseHexColor('#FF2E6C')).toBe('#ff2e6c');
    expect(parseHexColor('  38a3ff ')).toBe('#38a3ff');
    expect(parseHexColor('#f38')).toBe('#ff3388');
    expect(parseHexColor('abc')).toBe('#aabbcc');
    expect(isValidHexColor('#ffd86b')).toBe(true);

    expect(parseHexColor('')).toBeNull();
    expect(parseHexColor('#12')).toBeNull();
    expect(parseHexColor('#12345')).toBeNull();
    expect(parseHexColor('#1234567')).toBeNull();
    expect(parseHexColor('#gggggg')).toBeNull();
    expect(parseHexColor('rgb(255, 0, 0)')).toBeNull();
    expect(isValidHexColor('not-a-hex')).toBe(false);

    const oklch1 = parseOklchColor('oklch(0.68 0.22 350)');
    expect(oklch1).not.toBeNull();
    expect(oklch1!.l).toBeCloseTo(0.68, 3);
    expect(oklch1!.c).toBeCloseTo(0.22, 3);
    expect(oklch1!.h).toBeCloseTo(350, 3);

    const oklchPct = parseOklchColor('oklch(75% 50% 0.5turn / 0.9)');
    expect(oklchPct).not.toBeNull();
    expect(oklchPct!.l).toBeCloseTo(0.75, 3);
    expect(oklchPct!.c).toBeCloseTo(0.2, 3);
    expect(oklchPct!.h).toBeCloseTo(180, 3);

    expect(parseOklchColor('oklch(-0.1 0.2 10)')).toBeNull();
    expect(parseOklchColor('oklch(1.2 0.2 10)')).toBeNull();
    expect(parseOklchColor('oklch(0.5 -0.1 10)')).toBeNull();
    expect(parseAccentColor('oklch(0.72 0.19 25deg)')?.hex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('guarantees WCAG AA (>= 4.5:1) across exhaustive colour grid, extremes, and oklch inputs', () => {
    const samples: string[] = [
      '#000000',
      '#ffffff',
      '#808080',
      '#fffef0',
      '#39ff14',
      '#ffff00',
      '#00ffff',
      '#ff00ff',
      '#0a0f1d',
      'oklch(0.65 0.29 12)',
      'oklch(0.92 0.16 95)',
      'oklch(0.22 0.14 275)',
    ];

    for (let h = 0; h < 360; h += 24) {
      for (const s of [0, 0.35, 0.75, 1]) {
        for (const v of [0.08, 0.3, 0.6, 0.85, 1]) {
          samples.push(hsvToHex(h, s, v));
        }
      }
    }

    for (const sample of samples) {
      const d = deriveAccentPalette(sample);
      expect(
        contrastRatio(d.light.onSolid, d.light.solidBg),
        `${sample} light solid contrast`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(d.light.inkOnPaper, d.light.paperBg),
        `${sample} light ink on derived paper`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(d.light.inkOnPaper, '#fff8f4'),
        `${sample} light ink on #fff8f4`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(d.light.inkOnPaper, '#f8e2e7'),
        `${sample} light ink on canvas #f8e2e7`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(d.dark.onSolid, d.dark.solidBg),
        `${sample} dark solid contrast`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(d.dark.inkOnPaper, d.dark.paperBg),
        `${sample} dark ink on derived paper`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(d.dark.inkOnPaper, '#3a2230'),
        `${sample} dark ink on #3a2230`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(d.dark.inkOnPaper, '#261824'),
        `${sample} dark ink on canvas #261824`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(d.swatchP3).toMatch(/^oklch\(/);
      expect(d.light.solidP3).toMatch(/^oklch\(/);
      expect(d.dark.solidP3).toMatch(/^oklch\(/);
    }
  });

  it('keeps all 6 legacy preset IDs valid while exposing 8 new fresh presets and persisting custom colours', () => {
    expect(ACCENT_PRESETS.map((p) => p.id)).toEqual([
      'cherry',
      'red-orange',
      'peach',
      'cream',
      'mint',
      'sky',
      'lavender',
      'rose-peach',
    ]);

    const legacyIds = ['rose', 'coral', 'violet', 'teal', 'sky', 'amber'] as const;
    for (const id of legacyIds) {
      expect(isValidAccentId(id)).toBe(true);
      setUiAccent(id);
      expect(getUiAccent()).toBe(id);
      expect(localStorage.getItem(UI_ACCENT_STORAGE_KEY)).toBe(id);
    }
    expect(LEGACY_ACCENT_PRESETS.length).toBe(6);

    // Custom colour sets data-accent="custom", persists lovecheck_ui_v2_accent_custom, and writes <html> CSS vars
    const derived = setUiCustomAccent('#ff6b8b');
    expect(derived).not.toBeNull();
    expect(getUiAccent()).toBe('custom');
    expect(getUiCustomAccent()).toBe('#ff6b8b');
    expect(getActiveAccentHex()).toBe('#ff6b8b');
    expect(localStorage.getItem(UI_ACCENT_STORAGE_KEY)).toBe('custom');
    expect(localStorage.getItem(UI_ACCENT_CUSTOM_STORAGE_KEY)).toBe('#ff6b8b');
    expect(document.documentElement.getAttribute('data-accent')).toBe('custom');
    expect(document.documentElement.style.getPropertyValue('--accent-custom-500')).toBe('#ff6b8b');
    expect(document.documentElement.style.getPropertyValue('--accent-custom-500-p3')).toContain('oklch(');
    expect(document.documentElement.style.getPropertyValue('--accent-custom-light-solid-bg')).toBe(
      derived!.light.solidBg,
    );
    expect(document.documentElement.style.getPropertyValue('--accent-custom-dark-ink-on-paper')).toBe(
      derived!.dark.inkOnPaper,
    );

    // Switching back to a preset removes inline custom CSS variables cleanly
    setUiAccent('mint');
    expect(getUiAccent()).toBe('mint');
    expect(document.documentElement.getAttribute('data-accent')).toBe('mint');
    expect(document.documentElement.style.getPropertyValue('--accent-custom-500')).toBe('');

    // Re-hydrating custom accent on startup works
    localStorage.setItem(UI_ACCENT_STORAGE_KEY, 'custom');
    localStorage.setItem(UI_ACCENT_CUSTOM_STORAGE_KEY, '#38a3ff');
    initUiThemeEngine();
    expect(getUiAccent()).toBe('custom');
    expect(document.documentElement.getAttribute('data-accent')).toBe('custom');
    expect(document.documentElement.style.getPropertyValue('--accent-custom-500')).toBe('#38a3ff');
  });

  it('keeps the free colour picker collapsed behind a toggle until tapped', () => {
    const picker = createAccentPicker();
    document.body.appendChild(picker.element);

    const toggle = picker.element.querySelector<HTMLButtonElement>('.c-accent-picker__toggle')!;
    const free = picker.element.querySelector<HTMLElement>('.c-accent-picker__free')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(free.id);
    expect(free.hasAttribute('inert')).toBe(true);
    expect(picker.element.classList.contains('is-free-open')).toBe(false);

    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(free.hasAttribute('inert')).toBe(false);
    expect(picker.element.classList.contains('is-free-open')).toBe(true);

    toggle.click();
    expect(free.hasAttribute('inert')).toBe(true);
  });

  it('renders accessible custom Accent Picker (pad, hue, hex, 8 swatches, zero native input[type=color])', () => {
    const onChange = vi.fn();
    const picker = createAccentPicker({ onChange });
    document.body.appendChild(picker.element);

    // No native browser color input
    expect(picker.element.querySelector('input[type="color"]')).toBeNull();

    // 8 quick-pick swatches with accessible labels
    const swatchBtns = picker.element.querySelectorAll<HTMLButtonElement>('.c-accent-picker__swatch');
    expect(swatchBtns.length).toBe(8);
    swatchBtns.forEach((btn) => {
      expect((btn.getAttribute('aria-label') || '').length).toBeGreaterThan(3);
    });

    // Click 'mint' swatch ("Xanh bạc hà")
    const mintBtn = picker.element.querySelector<HTMLButtonElement>('[data-accent-preset="mint"]')!;
    mintBtn.click();
    expect(getUiAccent()).toBe('mint');
    expect(mintBtn.getAttribute('aria-checked')).toBe('true');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accentId: 'mint',
        hex: '#2ed3a7',
        label: 'Xanh bạc hà',
        source: 'preset',
      }),
    );

    // Type a 6-digit hex code
    const hexInput = picker.element.querySelector<HTMLInputElement>('.c-accent-picker__hex-input')!;
    hexInput.value = 'ff4488';
    hexInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(getUiAccent()).toBe('custom');
    expect(getUiCustomAccent()).toBe('#ff4488');
    expect(mintBtn.getAttribute('aria-checked')).toBe('false');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accentId: 'custom',
        hex: '#ff4488',
        source: 'custom',
      }),
    );

    // Invalid hex marks aria-invalid during typing and restores cleanly on blur
    hexInput.value = 'zzzzzz';
    hexInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(hexInput.getAttribute('aria-invalid')).toBe('true');
    hexInput.dispatchEvent(new Event('blur'));
    expect(hexInput.getAttribute('aria-invalid')).toBe('false');
    expect(hexInput.value).toBe('FF4488');

    // Keyboard arrow navigation on Hue slider and Pad
    const hueSlider = picker.element.querySelector<HTMLElement>('.c-accent-picker__hue')!;
    hueSlider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    expect(getUiAccent()).toBe('custom');

    const pad = picker.element.querySelector<HTMLElement>('.c-accent-picker__pad')!;
    pad.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
    expect(onChange.mock.calls.length).toBeGreaterThanOrEqual(4);

    picker.destroy();
  });
});
