// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const startGlassSkin = vi.fn();

async function loadSkin(glassModule: () => { startGlassSkin: () => void } = () => ({ startGlassSkin })) {
  vi.resetModules();
  vi.doMock('./glass-skin', glassModule);
  return import('./skin');
}

describe('ui/theme/skin', () => {
  beforeEach(() => {
    localStorage.clear();
    startGlassSkin.mockClear();
    document.documentElement.removeAttribute('data-skin');
  });

  it('keeps the classic look by default without loading the glass chunk', async () => {
    const load = vi.fn(() => ({ startGlassSkin }));
    const { applyUiSkin, getUiSkin, isGlassSkinActive } = await loadSkin(load);
    expect(getUiSkin()).toBe('classic');
    await expect(applyUiSkin()).resolves.toBe(true);
    expect(load).not.toHaveBeenCalled();
    expect(isGlassSkinActive()).toBe(false);
  });

  it('saves the choice under the UI v2 prefix and switches both ways', async () => {
    const { setUiSkin, getUiSkin, isGlassSkinActive, UI_SKIN_STORAGE_KEY } = await loadSkin();
    expect(UI_SKIN_STORAGE_KEY.startsWith('lovecheck_ui_v2_')).toBe(true);
    await expect(setUiSkin('glass')).resolves.toBe(true);
    expect(localStorage.getItem(UI_SKIN_STORAGE_KEY)).toBe('glass');
    expect(isGlassSkinActive()).toBe(true);
    expect(startGlassSkin).toHaveBeenCalledTimes(1);

    await setUiSkin('classic');
    expect(getUiSkin()).toBe('classic');
    expect(isGlassSkinActive()).toBe(false);
  });

  it('treats an unknown stored value as classic', async () => {
    const { getUiSkin, UI_SKIN_STORAGE_KEY } = await loadSkin();
    localStorage.setItem(UI_SKIN_STORAGE_KEY, 'neon');
    expect(getUiSkin()).toBe('classic');
  });

  it('stays classic when the user switches back while the styles are loading', async () => {
    const { setUiSkin, isGlassSkinActive } = await loadSkin();
    const loading = setUiSkin('glass');
    await setUiSkin('classic');
    await expect(loading).resolves.toBe(true);
    expect(isGlassSkinActive()).toBe(false);
    expect(startGlassSkin).not.toHaveBeenCalled();
  });

  it('reports failure and stays classic when the styles cannot be loaded', async () => {
    const { setUiSkin, isGlassSkinActive } = await loadSkin(() => {
      throw new Error('offline');
    });
    await expect(setUiSkin('glass')).resolves.toBe(false);
    expect(isGlassSkinActive()).toBe(false);
  });

  it('orders Home sections as Recap -> Countdown -> Journey -> Partner Stage -> CTAs -> Recent and renders Memories album chips as Liquid Glass pills only in glass skin', () => {
    const skinsDir = path.resolve(__dirname, '../../styles/30-skins');
    const glassBase = fs.readFileSync(path.join(skinsDir, 'glass-base.css'), 'utf8');
    const glassPages = fs.readFileSync(path.join(skinsDir, 'glass-pages.css'), 'utf8');

    const readOrder = (selectorPattern: RegExp): number => {
      const match = glassPages.match(selectorPattern);
      expect(match, `Missing order rule for ${selectorPattern}`).not.toBeNull();
      return Number(match![1]);
    };

    const recapOrder = readOrder(/:root\[data-skin='glass'\]\s+\.p-home-recap-slot\s*\{[^}]*\border:\s*(\d+)/);
    const cdOrder = readOrder(/:root\[data-skin='glass'\]\s+\.p-home-cd-slot\s*\{[^}]*\border:\s*(\d+)/);
    const journeyOrder = readOrder(/:root\[data-skin='glass'\]\s+(?:\.p-home-journey|:is\([^)]*\.p-home-journey[^)]*\))\s*\{[^}]*\border:\s*(\d+)/);
    const stageOrder = readOrder(/:root\[data-skin='glass'\]\s+\.p-home-stage\s*\{[^}]*\border:\s*(\d+)/);
    const ctaOrder = readOrder(/:root\[data-skin='glass'\]\s+\.p-home-hero__cta-row\s*\{[^}]*\border:\s*(\d+)/);
    const defaultOrder = readOrder(/:root\[data-skin='glass'\]\s+\.p-home\s*>\s*\*\s*\{[^}]*\border:\s*(\d+)/);

    expect(recapOrder).toBeLessThan(cdOrder);
    expect(cdOrder).toBeLessThan(journeyOrder);
    expect(journeyOrder).toBeLessThan(stageOrder);
    expect(stageOrder).toBeLessThan(ctaOrder);
    expect(ctaOrder).toBeLessThan(defaultOrder);

    // Every CSS rule header in glass-pages.css is strictly scoped to :root[data-skin='glass']
    const stripped = glassPages.replace(/\/\*[\s\S]*?\*\//g, '');
    const ruleHeaders = [...stripped.matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{/g)].map((m) =>
      m[1]!.replace(/\s+/g, ' ').trim(),
    );
    expect(ruleHeaders.length).toBeGreaterThan(20);
    expect(ruleHeaders.filter((sel) => !sel.startsWith(":root[data-skin='glass']"))).toEqual([]);

    // Memories album chips use Liquid Glass pill shape, not 78x78 square cover tiles
    expect(glassBase).toContain('.p-album-chip');
    expect(glassPages).toMatch(/:root\[data-skin='glass'\]\s+\.p-album-chip\s*\{[^}]*border-radius:\s*var\(--radius-pill\)/);
    expect(glassPages).toMatch(/:root\[data-skin='glass'\]\s+\.p-album-chip__thumb\s*\{[^}]*border-radius:\s*50%/);
    expect(glassPages).not.toContain('width: 78px');
    expect(glassPages).not.toContain('height: 78px');
  });
});
