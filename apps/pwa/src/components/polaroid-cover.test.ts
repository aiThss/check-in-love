// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { openPolaroidCoverModal } from './polaroid-cover';

describe('openPolaroidCoverModal', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps an opened memory in the square frame whatever the ratio of its photo', () => {
    const { close } = openPolaroidCoverModal({ imageUrl: '/portrait.jpg', title: 'Đà Lạt', forceScratch: false });
    const stage = document.querySelector<HTMLElement>('.polaroid-stage-view')!;
    const image = stage.querySelector<HTMLImageElement>('.polaroid-stage-photo')!;
    Object.defineProperties(image, { naturalWidth: { value: 900 }, naturalHeight: { value: 1600 } });

    image.dispatchEvent(new Event('load'));
    window.dispatchEvent(new Event('resize'));

    expect(stage.style.width + stage.style.height + stage.style.aspectRatio).toBe('');
    close();
  });

  it('renders the A+C morning mist & wax seal controls without any floating gesture hint and supports replay/quick-open/close', () => {
    localStorage.clear();
    let revealedCount = 0;
    const { close } = openPolaroidCoverModal({
      imageUrl: '/morning-coffee.jpg',
      title: 'Bạc xỉu sáng sớm',
      dateText: 'Thúy Hà · Ảnh đầu tiên hôm nay · 07:42',
      coverText: 'Chào buổi sáng anh yêu',
      forceScratch: true,
      onRevealed: () => {
        revealedCount += 1;
      },
    });

    const backdrop = document.querySelector<HTMLElement>('.polaroid-modal-backdrop')!;
    expect(backdrop).not.toBeNull();
    expect(backdrop.textContent).not.toContain('Chạm &');
    expect(backdrop.textContent).not.toContain('lau nhẹ');

    const morningChip = backdrop.querySelector<HTMLElement>('.polaroid-morning-chip');
    expect(morningChip?.textContent).toContain('Ảnh đầu ngày · 07:42');

    // In JSDOM canvas.getContext('2d') returns null so it gracefully reveals; verify quick controls & close button labels
    const buttons = Array.from(backdrop.querySelectorAll('button'));
    expect(buttons.every((b) => Boolean((b.textContent || '').trim() || b.getAttribute('aria-label')))).toBe(true);

    const closeBtn = backdrop.querySelector<HTMLButtonElement>('.polaroid-top-btn--icon')!;
    expect(closeBtn).not.toBeNull();
    closeBtn.click();
    expect(document.querySelector('.polaroid-modal-backdrop')).toBeNull();
    expect(revealedCount).toBe(0);
    close();
  });
});
