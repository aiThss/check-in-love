// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearQueryCache, fetchQuery } from '../api/query-cache';
import { closeModal, showModal } from '../components/modal';
import { createThemeToggleButton } from '../components/theme-toggle';
import {
  inferTransitionKind,
  initSwrBar,
  runViewTransition,
  setUiReducedMotion,
  startSwrActivity,
  triggerHaptic,
} from './index';

describe('App Shell v2 (P2 — Haptics, View Transitions, SWR Bar, Modal Focus Trap)', () => {
  beforeEach(() => {
    document.head.innerHTML = '<meta name="theme-color" content="#f8e2e7" />';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-reduced-motion');
    document.documentElement.removeAttribute('data-vt-kind');
    localStorage.clear();
    clearQueryCache();
  });

  it('triggers navigator.vibrate only when reduced motion is not active', () => {
    const vibrate = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });

    setUiReducedMotion('off');
    expect(triggerHaptic('select')).toBe(true);
    expect(vibrate).toHaveBeenCalledWith(10);

    vibrate.mockClear();
    setUiReducedMotion('on');
    expect(triggerHaptic('confirm')).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('infers transition kind and uses startViewTransition with safe fallback', async () => {
    expect(inferTransitionKind('/app/home', '/app/memories')).toBe('tab');
    expect(inferTransitionKind('/app/home', '/app/checkin')).toBe('forward');
    expect(inferTransitionKind('/app/checkin', '/app/home')).toBe('back');
    expect(inferTransitionKind('/app/home', '/app/home')).toBe('none');

    setUiReducedMotion('off');
    let swapped = false;
    runViewTransition(() => {
      swapped = true;
    }, 'tab');
    expect(swapped).toBe(true);

    let resolveFinished!: () => void;
    const finished = new Promise<void>((r) => {
      resolveFinished = r;
    });
    const startVT = vi.fn((cb: () => void) => {
      cb();
      return { finished };
    });
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: startVT });

    let ranInVT = false;
    runViewTransition(() => {
      ranInVT = true;
      expect(document.documentElement.getAttribute('data-vt-kind')).toBe('forward');
    }, 'forward');
    expect(ranInVT).toBe(true);
    expect(startVT).toHaveBeenCalledTimes(1);

    resolveFinished();
    await finished;
    await Promise.resolve();
    expect(document.documentElement.getAttribute('data-vt-kind')).toBeNull();
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  it('lights up the non-blocking SWR top bar during background query revalidation', async () => {
    const bar = initSwrBar(document)!;
    expect(bar.classList.contains('is-active')).toBe(false);

    const stopManual = startSwrActivity();
    expect(bar.classList.contains('is-active')).toBe(true);
    stopManual();
    expect(bar.classList.contains('is-active')).toBe(false);

    // Seed initial query cache
    await fetchQuery('home:test', async () => 'v1', { staleTime: 0 });
    expect(bar.classList.contains('is-active')).toBe(false);

    // Background revalidation (existing data is present -> SWR bar activates!)
    let finishReval!: (v: string) => void;
    const revalPromise = fetchQuery(
      'home:test',
      () => new Promise<string>((r) => { finishReval = r; }),
      { force: true },
    );
    expect(bar.classList.contains('is-active')).toBe(true);
    finishReval('v2');
    await revalPromise;
    expect(bar.classList.contains('is-active')).toBe(false);
  });

  it('renders bespoke SVG theme toggle and traps Tab focus inside global showModal', () => {
    const toggle = createThemeToggleButton();
    document.body.appendChild(toggle);
    expect(toggle.querySelector('svg[data-cil-icon="moon"]')).not.toBeNull();
    toggle.click();
    expect(toggle.querySelector('svg[data-cil-icon="sun"]')).not.toBeNull();

    showModal({
      title: 'Xác nhận đăng xuất',
      content: 'Bạn muốn đăng xuất khỏi thiết bị này?',
      confirmText: 'Đăng xuất',
      cancelText: 'Ở lại',
      danger: true,
    });

    const buttons = document.querySelectorAll<HTMLButtonElement>('.modal .modal-actions button');
    expect(buttons.length).toBe(2);
    buttons[1].focus();
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabEvent);
    expect(document.activeElement).toBe(buttons[0]);
    closeModal();
  });

  it('applies Android-safe explicit pixel max-height bounds to showModal to prevent WebView vh collapse', () => {
    document.documentElement.classList.add('android-wrapper');
    try {
      showModal({
        title: 'Chỉnh sửa thông tin',
        content: 'Nội dung biểu mẫu chỉnh sửa',
        confirmText: 'Lưu thay đổi',
        cancelText: 'Huỷ',
        center: true,
      });

      const modal = document.querySelector<HTMLElement>('.modal.c-modal-v2')!;
      expect(modal).not.toBeNull();
      expect(modal.style.getPropertyPriority('max-height')).toBe('important');
      expect(modal.style.getPropertyValue('max-height')).toMatch(/^\d+px$/);
      expect(modal.style.getPropertyValue('height')).toBe('auto');
      expect(modal.style.getPropertyValue('animation')).toBe('none');
      expect(modal.style.getPropertyValue('backdrop-filter')).toBe('none');
      closeModal();

      // Detail modal preserves overlay scrolling (max-height: none)
      showModal({
        title: '',
        content: 'Chi tiết khoảnh khắc',
        overlayClass: 'modal-checkin-detail-overlay',
        modalClass: 'modal-checkin-detail',
      });
      const detailModal = document.querySelector<HTMLElement>('.modal.modal-checkin-detail')!;
      expect(detailModal.style.getPropertyValue('max-height')).toBe('none');
      closeModal();
    } finally {
      document.documentElement.classList.remove('android-wrapper');
    }
  });
});
