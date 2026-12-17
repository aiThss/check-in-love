// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isFullGlassTier } from './glass-lens';
import {
  UI_STYLE_STORAGE_KEY,
  applyUiStyle,
  getActiveUiStyle,
  getUiStylePreference,
  onUiStyleChange,
  resetWebGL2Cache,
  resolveUiStyle,
  setUiStylePreference,
} from './style-theme';

const PWA_SRC = path.resolve(__dirname, '..');

describe('Dual UI Style Theme (Puzzle vs Liquid Glass)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetWebGL2Cache();
    document.documentElement.removeAttribute('data-ui-style');
    document.documentElement.removeAttribute('data-glass');
  });

  it('auto: máy mạnh + WebGL2 → liquid-glass; máy mid/lite hoặc không có WebGL2 → puzzle', () => {
    expect(resolveUiStyle('auto', { tier: 'full', webgl2: true })).toBe('liquid-glass');
    expect(resolveUiStyle('auto', { tier: 'full', webgl2: false })).toBe('puzzle');
    expect(resolveUiStyle('auto', { tier: 'mid', webgl2: true })).toBe('puzzle');
    expect(resolveUiStyle('auto', { tier: 'lite', webgl2: true })).toBe('puzzle');
  });

  it('lựa chọn thủ công luôn thắng auto và lưu đúng khoá tiền tố lovecheck_ui_v2_', () => {
    expect(UI_STYLE_STORAGE_KEY).toBe('lovecheck_ui_v2_style');
    const spy = vi.fn();
    const unsub = onUiStyleChange(spy);

    expect(setUiStylePreference('liquid-glass')).toBe('liquid-glass');
    expect(localStorage.getItem(UI_STYLE_STORAGE_KEY)).toBe('liquid-glass');
    expect(document.documentElement.getAttribute('data-ui-style')).toBe('liquid-glass');
    expect(getActiveUiStyle()).toBe('liquid-glass');
    expect(spy).toHaveBeenCalledWith('liquid-glass');

    expect(setUiStylePreference('puzzle')).toBe('puzzle');
    expect(localStorage.getItem(UI_STYLE_STORAGE_KEY)).toBe('puzzle');
    expect(document.documentElement.getAttribute('data-ui-style')).toBe('puzzle');
    expect(spy).toHaveBeenCalledWith('puzzle');

    setUiStylePreference('auto');
    expect(localStorage.getItem(UI_STYLE_STORAGE_KEY)).toBeNull();
    expect(getUiStylePreference()).toBe('auto');
    unsub();
  });

  it('Theme Puzzle tắt SVG lens kể cả khi data-glass=full', () => {
    document.documentElement.setAttribute('data-glass', 'full');
    applyUiStyle('puzzle');
    expect(isFullGlassTier()).toBe(false);

    applyUiStyle('liquid-glass');
    expect(isFullGlassTier()).toBe(true);
  });

  it('có đủ 11 thành phần nguyên bản trong components/liquid-glass và CSS Puzzle tách biệt', () => {
    const kitDir = path.join(PWA_SRC, 'components/liquid-glass');
    const expectedFiles = [
      'glass-tabs.tsx',
      'glass-counter.tsx',
      'glass-card.tsx',
      'controls/Switch.tsx',
      'glass-select.tsx',
      'glass-dropdown-menu.tsx',
      'glass-popover.tsx',
      'glass-search.tsx',
      'glass-dialog.tsx',
      'glass-accordion.tsx',
      'glass-toast.tsx',
      'glass-date-reel.tsx',
    ];
    for (const rel of expectedFiles) {
      expect(fs.existsSync(path.join(kitDir, rel)), `missing ${rel}`).toBe(true);
    }

    const puzzleCss = fs.readFileSync(path.join(PWA_SRC, 'styles/10-components/puzzle-theme.css'), 'utf8');
    expect(puzzleCss).toContain(":root[data-ui-style='puzzle']");
    expect(puzzleCss).toContain('backdrop-filter: none;');

    const twCss = fs.readFileSync(path.join(PWA_SRC, 'styles/liquid-glass-tw.css'), 'utf8');
    expect(twCss).toContain('@custom-variant dark');
    expect(twCss).not.toMatch(/@import\s+["']tailwindcss(?:\/preflight(?:\.css)?)?["']/);
  });
});
