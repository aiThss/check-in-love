// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createSwitch } from './forms';
import { createThemeSwitch } from './theme-switch';
import { enhanceSendButton } from './send-button';
import { enhanceDownloadButton } from './download-pill';

describe('Phase C interactive UI controls', () => {
  it('renders Heart Toggle Switch inside createSwitch with accessible state', () => {
    const onChange = vi.fn();
    const sw = createSwitch({ ariaLabel: 'Bớt hiệu ứng động', checked: false, onChange });
    expect(sw.element.getAttribute('role')).toBe('switch');
    expect(sw.element.getAttribute('aria-checked')).toBe('false');
    expect(sw.element.querySelector('.c-switch__thumb svg')).not.toBeNull();

    sw.element.click();
    expect(sw.element.getAttribute('aria-checked')).toBe('true');
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('toggles Sun/Moon theme switch cleanly and syncs aria attributes', () => {
    const onToggle = vi.fn();
    const ctrl = createThemeSwitch({ isDark: false, onToggle });
    expect(ctrl.element.getAttribute('role')).toBe('switch');
    expect(ctrl.element.getAttribute('aria-checked')).toBe('false');
    expect(ctrl.element.querySelector('svg[data-cil-icon="moon"]')).not.toBeNull();
    expect(ctrl.element.querySelector('svg[data-cil-icon="sun"]')).not.toBeNull();

    ctrl.element.click();
    expect(ctrl.element.classList.contains('is-dark')).toBe(true);
    expect(ctrl.element.getAttribute('aria-checked')).toBe('true');
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('transitions Send Button through flying -> done and reverts on fail', () => {
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    const ctrl = enhanceSendButton(btn, { size: 'md' });
    expect(btn.classList.contains('c-send-btn')).toBe(true);
    expect(btn.querySelector('.c-send-btn__plane')).not.toBeNull();

    ctrl.startFly();
    expect(btn.classList.contains('is-flying')).toBe(true);

    ctrl.succeed();
    expect(btn.classList.contains('is-flying')).toBe(false);
    expect(btn.classList.contains('is-done')).toBe(true);

    ctrl.startFly();
    ctrl.fail();
    expect(btn.classList.contains('is-flying')).toBe(false);
    expect(btn.classList.contains('is-done')).toBe(false);
    btn.remove();
  });

  it('Download Pill enters done state on success and never fakes success on error', async () => {
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    const ctrl = enhanceDownloadButton(btn, { label: 'Tải APK mới', doneLabel: 'Đã lưu' });

    await ctrl.run(async () => {});
    expect(btn.classList.contains('is-done')).toBe(true);
    expect(btn.classList.contains('is-running')).toBe(false);

    ctrl.reset();
    await expect(
      ctrl.run(async () => {
        throw new Error('network error');
      }),
    ).rejects.toThrow('network error');
    expect(btn.classList.contains('is-done')).toBe(false);
    expect(btn.classList.contains('is-running')).toBe(false);
    expect(btn.disabled).toBe(false);
    btn.remove();
  });
});
