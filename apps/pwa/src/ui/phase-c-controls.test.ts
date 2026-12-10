// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createSwitch } from './forms';
import { createThemeSwitch } from './theme-switch';
import { enhanceSendButton } from './send-button';
import { enhanceDownloadButton } from './download-pill';
import { iconMarkup } from './icons/icons';
import { initProfileCopyright } from '../utils/profile-copyright';
import { renderHomePolaroidDevelop } from '../pages/home';
import { renderMemoriesPolaroidSkeleton } from '../pages/memories';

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
    expect(ctrl.element.getAttribute('aria-pressed')).toBe('false');
    expect(ctrl.element.querySelector('svg[data-cil-icon="moon"]')).not.toBeNull();
    expect(ctrl.element.querySelector('svg[data-cil-icon="sun"]')).not.toBeNull();

    ctrl.element.click();
    expect(ctrl.element.classList.contains('is-dark')).toBe(true);
    expect(ctrl.element.getAttribute('aria-pressed')).toBe('true');
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('transitions Send Button through flying -> done, clips inner icons, and handles rapid startFly cleanly', () => {
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    const ctrl = enhanceSendButton(btn, { size: 'md', flightArc: true });
    expect(btn.classList.contains('c-send-btn')).toBe(true);
    expect(btn.classList.contains('c-send-btn--arc')).toBe(true);
    const clip = btn.querySelector('.c-send-btn__clip');
    expect(clip).not.toBeNull();
    expect(clip?.querySelector('.c-send-btn__plane')).not.toBeNull();
    expect(clip?.querySelector('.c-send-btn__check')).not.toBeNull();
    expect(btn.querySelector('.c-send-btn__ring circle')?.getAttribute('r')).toBe('23.5');

    ctrl.startFly();
    ctrl.startFly();
    expect(btn.classList.contains('is-flying')).toBe(true);
    expect(btn.disabled).toBe(false);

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

  it('uses thin-stroke paperclip for attach icon without legacy yellow oval', () => {
    const svg = iconMarkup('attach', { size: 20 });
    expect(svg).not.toContain('cil-enamel-gold');
    expect(svg).toContain('stroke-width="1.65"');
  });

  it('renders full-layout polaroid skeletons matching media + composer structure', () => {
    const homeSkel = renderHomePolaroidDevelop();
    expect(homeSkel.classList.contains('p-home-polaroid-wrap')).toBe(true);
    expect(homeSkel.querySelector('.p-home-polaroid__media')).not.toBeNull();
    expect(homeSkel.querySelector('.p-home-inline-composer')).not.toBeNull();

    const memSkel = renderMemoriesPolaroidSkeleton();
    const tiles = memSkel.querySelectorAll('.p-memory-tile.is-skeleton');
    expect(tiles.length).toBe(8);
    expect(tiles[0].querySelector('.p-memory-item')).not.toBeNull();
    expect(tiles[0].querySelector('.p-memory-social')).not.toBeNull();
  });

  it('mounts support@aiths.cloud mailto footer link on profile page', async () => {
    const page = document.createElement('div');
    page.className = 'profile-page';
    document.body.appendChild(page);
    initProfileCopyright();
    await new Promise((r) => window.requestAnimationFrame(r));
    const link = page.querySelector<HTMLAnchorElement>('a.footer-email');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('href')).toContain('mailto:support@aiths.cloud');
    expect(link?.textContent).toContain('support@aiths.cloud');
    page.remove();
  });
});
