// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCamera, processCheckinPhoto } from './camera';

const photo = () => new File(['x'], 'IMG_1.png', { type: 'image/png' });

describe('processCheckinPhoto', () => {
  const close = vi.fn();
  const drawImage = vi.fn();
  let webp = true;

  beforeEach(() => {
    webp = true;
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 4000, height: 3000, close }));
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type) {
      const actual = type === 'image/webp' && !webp ? 'image/png' : type;
      done(new Blob([`${this.width}x${this.height}`], { type: actual }));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    drawImage.mockClear();
    close.mockClear();
  });

  const options = { aspectRatio: 1, maxSize: 1600, quality: 0.86, thumbSize: 480, thumbQuality: 0.78 };

  it('decodes the source once for both the photo and the thumbnail', async () => {
    const result = await processCheckinPhoto(photo(), options);

    expect(createImageBitmap).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    // Centre crop of the 4000x3000 source, then the thumbnail from the resized photo.
    expect(drawImage.mock.calls[0]!.slice(1)).toEqual([500, 0, 3000, 3000, 0, 0, 1600, 1600]);
    expect(drawImage.mock.calls[1]!.slice(1)).toEqual([0, 0, 1600, 1600, 0, 0, 480, 480]);
    expect(result.file.name).toBe('IMG_1.jpg');
    expect(result.file.type).toBe('image/jpeg');
    expect(result.thumb?.name).toBe('thumb.webp');
  });

  it('falls back to a JPEG thumbnail when the browser cannot write WebP', async () => {
    webp = false;
    const result = await processCheckinPhoto(photo(), options);
    expect(result.thumb?.name).toBe('thumb.jpg');
    expect(result.thumb?.type).toBe('image/jpeg');
  });
});

describe('native camera history entry', () => {
  const setFiles = (input: HTMLInputElement, files: File[]) =>
    Object.defineProperty(input, 'files', { configurable: true, value: files });
  const cameraInput = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;

  beforeEach(() => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:raw');
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome LoveCheckAndroidWrapper/0.0.7');
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    history.replaceState({ page: 'checkin' }, '');
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('removes its placeholder after a photo is taken, once a stray Back can no longer arrive', () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const onResult = vi.fn();
    openCamera(onResult);
    expect(history.state).toEqual({ cameraOpen: true });

    const input = cameraInput();
    setFiles(input, [photo()]);
    input.onchange!(new Event('change'));
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2000);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('never goes back from a page opened in the meantime', () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    openCamera(vi.fn());
    const input = cameraInput();
    setFiles(input, [photo()]);
    input.onchange!(new Event('change'));
    // The router copies unknown state keys into the entries it writes.
    history.pushState({ cameraOpen: true, page: 'home' }, '');

    vi.advanceTimersByTime(5000);
    expect(back).not.toHaveBeenCalled();
  });

  it('reuses the placeholder when another photo is taken right away', () => {
    vi.spyOn(history, 'back').mockImplementation(() => {});
    openCamera(vi.fn());
    const first = cameraInput();
    setFiles(first, [photo()]);
    first.onchange!(new Event('change'));

    const push = vi.spyOn(history, 'pushState');
    openCamera(vi.fn());
    expect(push).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(history.back).not.toHaveBeenCalled();
    cameraInput().oncancel!(new Event('cancel'));
    vi.advanceTimersByTime(0);
    expect(history.back).toHaveBeenCalledTimes(1);
  });
});
