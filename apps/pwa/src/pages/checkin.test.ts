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
  createThumbnailFile: vi.fn().mockResolvedValue(null),
  revokePreviewUrl: vi.fn(),
}));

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
