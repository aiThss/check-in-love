/**
 * ui/theme/skin.ts — kiểu giao diện: 'classic' (mặc định) hoặc 'glass' (Liquid Glass).
 *
 * Độc lập với sáng/tối và màu nhấn. CSS + JS của 'glass' nằm trong một chunk riêng, chỉ tải khi
 * người dùng chọn, nên bản mặc định không nặng thêm. Nếu chunk không tải được thì giữ 'classic'.
 */
import { logger } from '../../utils/logger';

export type UiSkin = 'classic' | 'glass';

export const UI_SKIN_STORAGE_KEY = 'lovecheck_ui_v2_skin';

export function getUiSkin(): UiSkin {
  try {
    return localStorage.getItem(UI_SKIN_STORAGE_KEY) === 'glass' ? 'glass' : 'classic';
  } catch {
    return 'classic';
  }
}

/** True once the glass styles are loaded and on screen, not merely chosen. */
export function isGlassSkinActive(): boolean {
  return document.documentElement.getAttribute('data-skin') === 'glass';
}

/** Puts the saved skin on <html>. Resolves to false when the glass styles could not be loaded. */
export async function applyUiSkin(): Promise<boolean> {
  const root = document.documentElement;
  if (getUiSkin() === 'classic') {
    root.removeAttribute('data-skin');
    return true;
  }
  try {
    const { startGlassSkin } = await import('./glass-skin');
    // The user may have switched back while the styles were loading.
    if (getUiSkin() !== 'glass') return true;
    root.setAttribute('data-skin', 'glass');
    startGlassSkin();
    return true;
  } catch (error) {
    logger.warn('Failed to load the Liquid Glass skin', error);
    return false;
  }
}

export function setUiSkin(skin: UiSkin): Promise<boolean> {
  try {
    localStorage.setItem(UI_SKIN_STORAGE_KEY, skin);
  } catch {}
  return applyUiSkin();
}
