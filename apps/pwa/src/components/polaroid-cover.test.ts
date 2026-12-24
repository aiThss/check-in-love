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
});
