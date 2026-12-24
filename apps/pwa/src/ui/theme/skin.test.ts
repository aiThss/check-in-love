// @vitest-environment jsdom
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
});
