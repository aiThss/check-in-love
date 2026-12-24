// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { navigate } from '../router';

vi.mock('../router', () => ({
  navigate: vi.fn(),
  invalidateRoutes: vi.fn(),
}));

vi.mock('../store/index', () => ({
  store: {
    get: () => ({
      user: { id: 'me', name: 'Me' },
      couple: { streak: 5 },
    }),
    isAuthenticated: () => true,
    set: vi.fn(),
  },
}));

vi.mock('../api/checkins', () => ({
  createCheckin: vi.fn(),
}));

vi.mock('../components/toast', () => ({
  showToast: vi.fn(),
}));

vi.mock('../components/camera', () => ({
  openCamera: vi.fn(),
  openGallery: vi.fn(),
  processImage: vi.fn(),
  processCheckinPhoto: vi.fn(),
  revokePreviewUrl: vi.fn(),
}));

const sentCheckin = {
  checkIn: {
    id: 'ci-photo',
    userId: 'me',
    coupleId: 'c1',
    type: 'photo' as const,
    reactions: [],
    replies: [],
    ownerName: 'Me',
    isOwn: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  streak: 6,
};

function photoResult(name: string) {
  return {
    file: new File([name], `${name}.jpg`, { type: 'image/jpeg' }),
    preview: `blob:${name}-small`,
    thumb: new File([name], 'thumb.webp', { type: 'image/webp' }),
  };
}

/** Opens the check-in page; `pick` plays the part of the camera returning a photo. */
async function openPhotoCheckin() {
  const camera = await import('../components/camera');
  const { createCheckin } = await import('../api/checkins');
  const { renderCheckinPage } = await import('./checkin');
  const page = renderCheckinPage();
  document.body.appendChild(page);
  const pick = (name: string) => {
    page.querySelector<HTMLButtonElement>('#camera-photo, #retake-photo')!.click();
    vi.mocked(camera.openCamera).mock.lastCall![0]({
      file: new File([name], `${name}.jpg`, { type: 'image/jpeg' }),
      preview: `blob:${name}-original`,
    });
  };
  return {
    page,
    pick,
    process: vi.mocked(camera.processCheckinPhoto),
    revoke: vi.mocked(camera.revokePreviewUrl),
    create: vi.mocked(createCheckin),
    send: () => page.querySelector<HTMLButtonElement>('.p-checkin-submit')!.click(),
    shown: () => page.querySelector<HTMLImageElement>('.photo-composer-image')?.getAttribute('src') ?? null,
  };
}

const sentFileName = (body: unknown) => ((body as FormData).get('file') as File).name;

describe('Check-in photo flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('shows the photo before processing ends, then swaps in the lighter copy', async () => {
    const { pick, process, shown, revoke } = await openPhotoCheckin();
    let finish!: (value: ReturnType<typeof photoResult>) => void;
    process.mockReturnValue(new Promise((resolve) => { finish = resolve; }));

    pick('a');
    expect(shown()).toBe('blob:a-original');

    finish(photoResult('a'));
    await vi.waitFor(() => expect(shown()).toBe('blob:a-small'));
    expect(revoke).toHaveBeenCalledWith('blob:a-original');
  });

  it('stays on check-in with an empty form after sending', async () => {
    vi.useFakeTimers();
    try {
      const { page, pick, process, create, send, shown } = await openPhotoCheckin();
      process.mockResolvedValue(photoResult('a'));
      create.mockResolvedValue(sentCheckin);

      pick('a');
      await vi.advanceTimersByTimeAsync(0);
      send();
      await vi.advanceTimersByTimeAsync(3000);

      expect(create).toHaveBeenCalledTimes(1);
      expect(((create.mock.calls[0]![0] as FormData).get('thumb') as File).name).toBe('thumb.webp');
      expect(navigate).not.toHaveBeenCalled();
      expect(shown()).toBeNull();
      expect(page.querySelector('#camera-photo')).not.toBeNull();
      expect(page.querySelector<HTMLButtonElement>('.p-checkin-submit')!.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for processing when Send is tapped early', async () => {
    const { pick, process, create, send } = await openPhotoCheckin();
    let finish!: (value: ReturnType<typeof photoResult>) => void;
    process.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    create.mockResolvedValue(sentCheckin);

    pick('a');
    send();
    await Promise.resolve();
    expect(create).not.toHaveBeenCalled();

    finish(photoResult('a'));
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentFileName(create.mock.calls[0]![0])).toBe('a.jpg');
  });

  it('drops the result of a photo that was replaced while processing', async () => {
    const { pick, process, create, send, shown, revoke } = await openPhotoCheckin();
    let finishFirst!: (value: ReturnType<typeof photoResult>) => void;
    process.mockReturnValueOnce(new Promise((resolve) => { finishFirst = resolve; }));
    process.mockResolvedValueOnce(photoResult('b'));
    create.mockResolvedValue(sentCheckin);

    pick('a');
    pick('b');
    await vi.waitFor(() => expect(shown()).toBe('blob:b-small'));
    finishFirst(photoResult('a'));
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:a-small'));
    expect(shown()).toBe('blob:b-small');

    send();
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(sentFileName(create.mock.calls[0]![0])).toBe('b.jpg');
  });

  it('keeps a new photo picked while the previous one is uploading', async () => {
    const { pick, process, create, send, shown } = await openPhotoCheckin();
    process.mockResolvedValueOnce(photoResult('a')).mockResolvedValueOnce(photoResult('b'));
    let finishUpload!: (value: typeof sentCheckin) => void;
    create.mockReturnValue(new Promise((resolve) => { finishUpload = resolve; }));

    pick('a');
    await vi.waitFor(() => expect(shown()).toBe('blob:a-small'));
    send();
    pick('b');
    await vi.waitFor(() => expect(shown()).toBe('blob:b-small'));
    finishUpload(sentCheckin);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sentFileName(create.mock.calls[0]![0])).toBe('a.jpg');
    expect(shown()).toBe('blob:b-small');
  });

  it('shows the photo recovered after Android closed the app behind the camera', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:recovered-original');
    const getPendingCheckinPhoto = vi
      .fn()
      .mockReturnValueOnce(JSON.stringify({ base64: btoa('photo'), type: 'image/jpeg' }))
      .mockReturnValue('');
    window.LoveCheckAndroid = { getPendingCheckinPhoto };
    try {
      const { processCheckinPhoto } = await import('../components/camera');
      vi.mocked(processCheckinPhoto).mockReturnValue(new Promise(() => {}));
      const { shown } = await openPhotoCheckin();
      expect(shown()).toBe('blob:recovered-original');
      expect(await vi.mocked(processCheckinPhoto).mock.calls[0]![0].text()).toBe('photo');

      window.dispatchEvent(new Event('lovecheck:android-checkin-photo'));
      expect(processCheckinPhoto).toHaveBeenCalledTimes(1);
    } finally {
      delete window.LoveCheckAndroid;
    }
  });

  it('clears the photo and still closes when the cached page is reused', async () => {
    vi.useFakeTimers();
    try {
      const { page, pick, process, shown } = await openPhotoCheckin();
      process.mockResolvedValue(photoResult('a'));
      const close = page.querySelector<HTMLButtonElement>('#back-btn')!;

      pick('a');
      window.history.replaceState({}, '', '/app/home');
      close.click();
      expect(shown()).toBeNull();
      await vi.advanceTimersByTimeAsync(1000);
      close.click();
      expect(navigate).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Check-in v2 composer & close navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('navigates to /app/home when clicking the bespoke SVG header close button', async () => {
    const { renderCheckinPage } = await import('./checkin');
    const page = renderCheckinPage();
    document.body.appendChild(page);

    const closeBtn = page.querySelector<HTMLButtonElement>('#back-btn');
    expect(closeBtn).not.toBeNull();
    expect(closeBtn?.type).toBe('submit');
    expect(closeBtn?.form?.action).toBe('http://localhost:3000/app/home');
    expect(closeBtn?.querySelector('[data-cil-icon="close"]')).not.toBeNull();

    closeBtn?.click();

    expect(navigate).toHaveBeenCalledWith('/app/home');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('navigates on pointer release for touch-style interaction', async () => {
    const { renderCheckinPage } = await import('./checkin');
    const page = renderCheckinPage();
    document.body.appendChild(page);

    const closeBtn = page.querySelector<HTMLButtonElement>('#back-btn');
    closeBtn?.dispatchEvent(new Event('pointerup', { bubbles: true, cancelable: true }));

    expect(navigate).toHaveBeenCalledWith('/app/home');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('renders custom SVG tabs without emojis and toggles Love Foil scratch option', async () => {
    const { renderCheckinPage } = await import('./checkin');
    const page = renderCheckinPage();
    document.body.appendChild(page);

    const tabs = page.querySelectorAll<HTMLButtonElement>('.tab-btn');
    expect(tabs.length).toBe(3);
    expect(tabs[0]?.querySelector('[data-cil-icon="camera"]')).not.toBeNull();
    expect(tabs[1]?.querySelector('[data-cil-icon="edit"]')).not.toBeNull();
    expect(tabs[2]?.querySelector('[data-cil-icon="dice"]')).not.toBeNull();

    const scratchToggle = page.querySelector<HTMLButtonElement>('.checkin-scratch-toggle');
    expect(scratchToggle?.getAttribute('aria-pressed')).toBe('true');
    expect(page.querySelector('#surprise-text-input')).not.toBeNull();

    // Caption input is embedded Locket-style inside the photo frame and ambient audio recorder is removed
    expect(page.querySelector('.p-checkin-polaroid #caption-input')).not.toBeNull();
    expect(page.querySelector('.p-checkin-audio-box')).toBeNull();
    expect(page.querySelector('.p-checkin-audio-trigger')).toBeNull();
    expect(page.querySelector('.p-checkin-polaroid__dock')?.classList.contains('photo-composer-actions')).toBe(false);

    scratchToggle?.click();
    const toggled = page.querySelector<HTMLButtonElement>('.checkin-scratch-toggle');
    expect(toggled?.getAttribute('aria-pressed')).toBe('false');
    expect(page.querySelector('#surprise-text-input')).toBeNull();
  });

  it('auto-suggests venue from caption, supports dismiss/remove, filters categories & search, and sends venueId/venueName', async () => {
    const { createCheckin } = await import('../api/checkins');
    vi.mocked(createCheckin).mockResolvedValue({
      checkIn: {
        id: 'ci-new',
        userId: 'me',
        coupleId: 'c1',
        type: 'text',
        caption: 'cf highlands cùng anh',
        venue: { id: 'highlands', name: 'Highlands Coffee' },
        reactions: [],
        replies: [],
        ownerName: 'Me',
        isOwn: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      streak: 6,
    });

    const { renderCheckinPage } = await import('./checkin');
    const page = renderCheckinPage();
    document.body.appendChild(page);

    const captionInput = page.querySelector<HTMLInputElement>('#caption-input')!;
    expect(captionInput).not.toBeNull();

    // Initially suggestion pill is hidden
    const suggestSlot = page.querySelector<HTMLElement>('.p-checkin-venue__suggest')!;
    expect(suggestSlot.hidden).toBe(true);

    // Typing "cf highlands" triggers live auto-suggestion without replacing captionInput
    captionInput.value = 'cf highlands chiều mưa';
    captionInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(page.querySelector('#caption-input')).toBe(captionInput);
    expect(suggestSlot.hidden).toBe(false);

    const suggestBtn = page.querySelector<HTMLButtonElement>('[data-suggest-venue-id="highlands"]');
    expect(suggestBtn).not.toBeNull();

    // Dismissing hides Highlands suggestion unless manually selected, while still suggesting other brands
    page.querySelector<HTMLButtonElement>('.p-checkin-venue__suggest-dismiss')?.click();
    expect(suggestSlot.hidden).toBe(true);

    captionInput.value = 'đổi qua trà phuc long nhé';
    captionInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(suggestSlot.hidden).toBe(false);
    const plSuggest = page.querySelector<HTMLButtonElement>('[data-suggest-venue-id="phuc-long"]')!;
    expect(plSuggest).not.toBeNull();

    // 1-click attach from suggestion pill
    plSuggest.click();
    const selectedChip = page.querySelector<HTMLElement>('.p-checkin-venue__selected .c-vn-venue-chip');
    expect(selectedChip?.dataset.venueId).toBe('phuc-long');
    expect(selectedChip?.style.getPropertyValue('--vn-venue-tile')).toBe('22px');
    expect(page.querySelector<HTMLElement>('.p-checkin-venue__picker')).toBeNull();

    // Removing selected venue restores the picker
    page.querySelector<HTMLButtonElement>('.c-vn-venue-chip__remove')?.click();
    expect(page.querySelector('.p-checkin-venue__selected')).toBeNull();
    expect(page.querySelector('.p-checkin-venue__picker')).not.toBeNull();

    // Category chip + search input filtering
    const hotpotCat = Array.from(page.querySelectorAll<HTMLButtonElement>('[data-venue-category]')).find(
      (btn) => btn.dataset.venueCategory === 'Hotpot & BBQ',
    )!;
    expect(hotpotCat).toBeDefined();
    hotpotCat.click();
    expect(hotpotCat.getAttribute('aria-pressed')).toBe('true');
    expect(page.querySelector('[data-venue-option="haidilao"]')).not.toBeNull();
    expect(page.querySelector('[data-venue-option="highlands"]')).toBeNull();

    // Switch back to all + search "4ps"
    page.querySelector<HTMLButtonElement>('[data-venue-category="all"]')?.click();
    const searchInput = page.querySelector<HTMLInputElement>('#venue-search-input')!;
    searchInput.value = '4ps';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    const pizzaOpt = page.querySelector<HTMLButtonElement>('[data-venue-option="pizza-4ps"]')!;
    expect(pizzaOpt).not.toBeNull();
    pizzaOpt.click();
    expect(page.querySelector<HTMLElement>('.p-checkin-venue__selected .c-vn-venue-chip')?.dataset.venueId).toBe(
      'pizza-4ps',
    );

    // Switch to text mode and submit with attached venue
    const textTab = page.querySelector<HTMLButtonElement>('.tab-btn[data-mode="text"]')!;
    textTab.click();
    const textarea = page.querySelector<HTMLTextAreaElement>('#text-input')!;
    textarea.value = 'Đang đợi em ở 4Ps nè';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));

    page.querySelector<HTMLButtonElement>('.p-checkin-submit')?.click();
    await Promise.resolve();

    expect(createCheckin).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'text',
        caption: 'Đang đợi em ở 4Ps nè',
        venueId: 'pizza-4ps',
        venueName: "Pizza 4P's",
      }),
    );
  });

  it('shows pho-bo bounce dish art in router while awaiting an uncached async route Promise', async () => {
    const actualRouter = await vi.importActual<typeof import('../router')>('../router');
    document.body.innerHTML = '<div id="app"></div>';
    localStorage.setItem('lovecheck_token', 'mock_preview_token');
    window.history.replaceState({}, '', '/lazy-test');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
    });
    window.scrollTo = vi.fn();

    let resolveRoute: ((el: HTMLElement) => void) | undefined;
    actualRouter.initRouter({
      '/lazy-test': () =>
        new Promise<HTMLElement>((resolve) => {
          resolveRoute = resolve;
        }),
      '/': () => document.createElement('div'),
    });

    const loader = document.querySelector<HTMLElement>('#page-host .p-route-loader');
    expect(loader).not.toBeNull();
    const dishArt = loader?.querySelector<HTMLElement>('[data-vn-dish-id="pho-bo"]');
    expect(dishArt).not.toBeNull();
    expect(dishArt?.classList.contains('c-vn-dish-art--bounce')).toBe(true);
    expect(dishArt?.style.getPropertyValue('--vn-dish-size')).toBe('56px');

    const readyEl = document.createElement('div');
    readyEl.id = 'lazy-ready';
    resolveRoute?.(readyEl);
    await new Promise((r) => setTimeout(r, 0));

    expect(document.querySelector('#page-host .p-route-loader')).toBeNull();
    expect(document.querySelector('#lazy-ready')).not.toBeNull();
  });
});
