// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VN_DISHES } from '../../data/vn-assets';
import { MOCK_PREVIEW_TOKEN, seedMockPreviewData } from '../../dev/mock-data';
import * as clientMod from '../../api/client';
import * as messagesApi from '../../api/messages';
import { store } from '../../store/index';
import { VN_STICKER_CANVAS_SIZE } from '../../utils/message-sticker-input';
import { renderMessagesPage } from './index';

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 20));
};

describe('Chat "Món ngon" Seal Sticker Picker & Empty State Illustration', () => {
  const mounted: Array<{ destroy?: () => void }> = [];
  const originalImage = globalThis.Image;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    store.clear();
    document.body.replaceChildren();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
  });

  afterEach(() => {
    mounted.splice(0).forEach((p) => p.destroy?.());
    globalThis.Image = originalImage;
  });

  it('renders ca-phe-trung illustration when thread is empty and lists all 36 VN dish seal stamps with search & region filters', async () => {
    const preview = seedMockPreviewData();
    store.set({
      token: 'real-jwt-token',
      user: preview.user,
      couple: preview.couple,
    });

    vi.spyOn(messagesApi, 'getMessages').mockResolvedValue({
      data: [],
      hasMore: false,
      beforeCursor: null,
      afterCursor: null,
    });
    vi.spyOn(clientMod, 'apiFetch').mockResolvedValue({ background: null } as never);

    const routePage = renderMessagesPage();
    mounted.push(routePage);
    document.body.appendChild(routePage.element);
    routePage.activate?.();
    await flush();

    // Empty state uses 64px ca-phe-trung illustration
    const emptyArt = routePage.element.querySelector<HTMLElement>('.messages-empty .c-vn-dish-art');
    expect(emptyArt).not.toBeNull();
    expect(emptyArt?.dataset.vnDishId).toBe('ca-phe-trung');
    expect(emptyArt?.style.getPropertyValue('--vn-dish-size')).toBe('64px');

    // Open sticker tray
    const stickerBtn = routePage.element.querySelector<HTMLButtonElement>('.messages-sticker-button')!;
    const popover = routePage.element.querySelector<HTMLElement>('.messages-sticker-popover')!;
    expect(stickerBtn).not.toBeNull();
    expect(popover.hidden).toBe(true);

    stickerBtn.click();
    expect(popover.hidden).toBe(false);
    expect(stickerBtn.getAttribute('aria-expanded')).toBe('true');

    const tab = popover.querySelector('[role="tab"]');
    expect(tab?.textContent).toContain('Món ngon');

    const stamps = Array.from(popover.querySelectorAll<HTMLButtonElement>('.messages-sticker-stamp'));
    expect(stamps).toHaveLength(36);
    expect(stamps.length).toBe(VN_DISHES.length);
    const firstImg = stamps[0]?.querySelector('img');
    expect(firstImg?.getAttribute('src')).toBe('/vn/dishes/pho-bo-seal.svg');
    expect(firstImg?.getAttribute('loading')).toBeNull();
    expect(stamps.every((btn) => btn.querySelector('img')?.getAttribute('loading') === null)).toBe(true);

    const panel = popover.querySelector<HTMLElement>('.messages-sticker-panel')!;
    const grid = popover.querySelector<HTMLElement>('.messages-sticker-grid')!;
    const emptyMsg = popover.querySelector<HTMLElement>('.messages-sticker-empty')!;
    expect(grid.hidden).toBe(false);
    expect(panel.classList.contains('is-empty')).toBe(false);

    // Filter by hometown "Huế" (accent-insensitive)
    const searchInput = popover.querySelector<HTMLInputElement>('.messages-sticker-search-input')!;
    searchInput.value = 'hue';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));

    const visibleHue = stamps.filter((btn) => !btn.hidden).map((btn) => btn.dataset.dishId);
    expect(visibleHue).toContain('bun-bo-hue');
    expect(visibleHue).toContain('com-hen');
    expect(visibleHue).not.toContain('pho-bo');
    expect(grid.hidden).toBe(false);

    // Empty filter hides grid cleanly and marks panel.is-empty
    searchInput.value = 'zzzz-khong-co-mon-nay';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(grid.hidden).toBe(true);
    expect(panel.classList.contains('is-empty')).toBe(true);
    expect(emptyMsg.hidden).toBe(false);

    // Clear search and filter by Southern region ("Nam")
    popover.querySelector<HTMLButtonElement>('.messages-sticker-search-clear')!.click();
    expect(stamps.filter((btn) => !btn.hidden)).toHaveLength(36);
    expect(grid.hidden).toBe(false);
    expect(panel.classList.contains('is-empty')).toBe(false);
    expect(emptyMsg.hidden).toBe(true);

    const namBtn = popover.querySelector<HTMLButtonElement>('[data-region-filter="nam"]')!;
    namBtn.click();
    const visibleNam = stamps.filter((btn) => !btn.hidden);
    expect(visibleNam).toHaveLength(12);
    expect(visibleNam.every((btn) => btn.dataset.region === 'nam')).toBe(true);
  });

  it('rasterizes selected seal SVG onto a 512x512 canvas -> PNG File and uploads via POST /messages/sticker', async () => {
    const preview = seedMockPreviewData();
    store.set({
      token: 'real-jwt-token',
      user: preview.user,
      couple: preview.couple,
    });

    vi.spyOn(messagesApi, 'getMessages').mockResolvedValue({
      data: [],
      hasMore: false,
      beforeCursor: null,
      afterCursor: null,
    });

    // Mock fetch for SVG + 512x512 canvas + Image decode
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200"><circle cx="100" cy="100" r="90"/></svg>', {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' },
      }),
    );

    const drawImageSpy = vi.fn();
    const clearRectSpy = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: clearRectSpy,
      drawImage: drawImageSpy,
    } as unknown as CanvasRenderingContext2D);

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      this: HTMLCanvasElement,
      callback: BlobCallback,
      type?: string,
    ) {
      expect(this.width).toBe(VN_STICKER_CANVAS_SIZE);
      expect(this.height).toBe(VN_STICKER_CANVAS_SIZE);
      expect(type).toBe('image/png');
      callback(new Blob([pngBytes], { type: 'image/png' }));
    });

    class MockImage {
      width = 0;
      height = 0;
      decoding = 'auto';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = '';
      get src(): string {
        return this._src;
      }
      set src(value: string) {
        this._src = value;
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    let uploadedForm: FormData | null = null;
    vi.spyOn(clientMod, 'apiFetch').mockImplementation(async (endpoint: string, init?: RequestInit) => {
      if (endpoint === '/messages/sticker') {
        uploadedForm = init?.body as FormData;
        return {
          message: {
            id: 'msg-sticker-1',
            coupleId: preview.couple.id,
            senderId: preview.user.id,
            senderName: preview.user.displayName,
            type: 'image',
            imageUrl: 'https://cdn.couple.io.vn/messages/vn-sticker-pho-bo.png?lc-media=sticker',
            clientMutationId: String(uploadedForm.get('clientMutationId') || ''),
            createdAt: '2026-11-30T06:30:00.000Z',
            updatedAt: '2026-11-30T06:30:00.000Z',
          },
        } as never;
      }
      return { background: null } as never;
    });

    const routePage = renderMessagesPage();
    mounted.push(routePage);
    document.body.appendChild(routePage.element);
    routePage.activate?.();
    await flush();

    routePage.element.querySelector<HTMLButtonElement>('.messages-sticker-button')!.click();
    const phoStamp = routePage.element.querySelector<HTMLButtonElement>(
      '.messages-sticker-stamp[data-dish-id="pho-bo"]',
    )!;
    phoStamp.click();
    await flush();

    expect(drawImageSpy).toHaveBeenCalledWith(expect.anything(), 0, 0, 512, 512);
    expect(uploadedForm).not.toBeNull();
    const uploadedFile = uploadedForm!.get('file') as File;
    expect(uploadedFile).toBeInstanceOf(File);
    expect(uploadedFile.name).toBe('vn-sticker-pho-bo.png');
    expect(uploadedFile.type).toBe('image/png');
    expect(String(uploadedForm!.get('clientMutationId'))).toMatch(/^sticker:/);

    // Empty state removed and sticker bubble appended to thread
    expect(routePage.element.querySelector('.messages-empty')).toBeNull();
    const renderedSticker = routePage.element.querySelector('[data-message-id="msg-sticker-1"]');
    expect(renderedSticker).not.toBeNull();
    expect(renderedSticker?.classList.contains('chat-sticker-message')).toBe(true);
  });

  it('supports sending a Món ngon sticker cleanly in isMockPreviewMode()', async () => {
    const preview = seedMockPreviewData();
    store.set({
      token: MOCK_PREVIEW_TOKEN,
      user: preview.user,
      couple: preview.couple,
    });

    const routePage = renderMessagesPage();
    mounted.push(routePage);
    document.body.appendChild(routePage.element);
    routePage.activate?.();
    await flush();

    const beforeCount = routePage.element.querySelectorAll('[data-message-id]').length;
    routePage.element.querySelector<HTMLButtonElement>('.messages-sticker-button')!.click();
    routePage.element
      .querySelector<HTMLButtonElement>('.messages-sticker-stamp[data-dish-id="ca-phe-sua-da"]')!
      .click();
    await flush();

    const afterItems = routePage.element.querySelectorAll('[data-message-id]');
    expect(afterItems.length).toBe(beforeCount + 1);
    const lastBubble = afterItems[afterItems.length - 1];
    expect(lastBubble?.classList.contains('chat-sticker-message')).toBe(true);
  });

  it('guards .messages-sticker-grid against mobile WebView vh/dvh height collapse', () => {
    const cssPath = path.resolve(__dirname, '../../styles/20-pages/chat-menus.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    const gridBlockMatch = css.match(/\.messages-sticker-grid\s*\{([^}]*)\}/);
    expect(gridBlockMatch).not.toBeNull();
    const gridRules = gridBlockMatch![1]!;
    expect(gridRules).not.toMatch(/\b\d+(?:\.\d+)?d?vh\b/i);
    expect(gridRules).toContain('height: 236px');
    expect(gridRules).toContain('min-height: 220px');
    expect(css).toContain('.messages-sticker-grid[hidden]');
  });
});
