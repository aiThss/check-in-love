// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../store/index';
import { MOCK_PREVIEW_TOKEN, seedMockPreviewData } from '../dev/mock-data';
import * as clientMod from '../api/client';
import { drawRandom, getCategories, getHistory } from '../api/random';
import { renderRandomPage } from './random';

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 15));
};

describe('Random Box ("Ăn gì hôm nay?") — VN Food Dish Art & Fallbacks', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    store.clear();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('draws VN food dishes with dishId & dishPlace in mock preview mode and renders 108px dish art + 30px history thumb', async () => {
    const preview = seedMockPreviewData();
    store.set({
      token: MOCK_PREVIEW_TOKEN,
      user: preview.user,
      couple: preview.couple,
    });

    const cats = await getCategories();
    expect(cats.some((c) => c.category === 'food')).toBe(true);

    const page = renderRandomPage();
    document.body.appendChild(page);
    await flush();

    // Select "Món ăn" / food category tile
    const foodTile = Array.from(page.querySelectorAll<HTMLButtonElement>('.p-random-cat')).find(
      (btn) => btn.textContent?.includes('Món ăn') || btn.textContent?.includes('Ăn gì'),
    );
    expect(foodTile).toBeDefined();
    foodTile!.click();

    // Click "Rút thẻ ngẫu nhiên"
    const drawBtn = Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find((btn) =>
      btn.textContent?.includes('Rút thẻ ngẫu nhiên'),
    );
    expect(drawBtn).toBeDefined();
    drawBtn!.click();
    await flush();

    // Drawn card renders 108px hand-drawn dish illustration + "Quê: ..." pill
    const heroArt = page.querySelector<HTMLElement>('.p-random-dish-hero .c-vn-dish-art');
    expect(heroArt).not.toBeNull();
    expect(heroArt?.dataset.vnDishId).toBe('pho-bo');
    expect(heroArt?.style.getPropertyValue('--vn-dish-size')).toBe('108px');

    const heroImg = heroArt?.querySelector<HTMLImageElement>('img.c-vn-dish-art__img');
    expect(heroImg?.getAttribute('src')).toBe('/vn/dishes/pho-bo.svg');
    expect(heroImg?.getAttribute('alt')).toBe('Phở bò');

    const originPill = page.querySelector<HTMLElement>('.p-random-dish-origin');
    expect(originPill?.textContent).toContain('Quê: Hà Nội');

    // Recent draws ("Những thẻ vừa rút") shows 30px dish artwork thumbnail
    const historyThumb = page.querySelector<HTMLElement>('#history-list .p-random-history-dish .c-vn-dish-art');
    expect(historyThumb).not.toBeNull();
    expect(historyThumb?.dataset.vnDishId).toBe('pho-bo');
    expect(historyThumb?.style.getPropertyValue('--vn-dish-size')).toBe('30px');
    expect(page.querySelector('#history-list')?.textContent).toContain('Quê: Hà Nội');

    const history = await getHistory();
    expect(history[0]?.dishId).toBe('pho-bo');
    expect(history[0]?.dishPlace).toBe('Hà Nội');
  });

  it('renders clean utensils fallback badge when a food card has no dishId (e.g. Mì Ý)', async () => {
    store.set({
      token: 'real-jwt-token',
      user: {
        id: 'u1',
        displayName: 'Thái',
        partnerName: 'Hà',
        deviceId: 'dev1',
        coupleId: 'c1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      couple: {
        id: 'c1',
        code: 'LOVE01',
        streak: 5,
        totalDays: 100,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    });

    vi.spyOn(clientMod, 'apiFetch').mockImplementation(async (endpoint: string) => {
      if (endpoint === '/random/categories') {
        return {
          categories: [
            { category: 'food', icon: '🍜', label: 'Ăn gì hôm nay?', description: 'Gợi ý món ăn', usageCount: 2 },
          ],
        } as never;
      }
      if (endpoint === '/random/history') {
        return {
          events: [
            {
              id: 'ev-hue',
              _id: 'ev-hue',
              coupleId: 'c1',
              userId: 'u1',
              category: 'food',
              prompt: 'Trưa nay ăn bún bò Huế nhé!',
              detail: 'Cay nồng thơm mùi sả.',
              dishId: 'bun-bo-hue',
              dishPlace: 'Huế',
              createdAt: '2026-11-30T05:00:00.000Z',
            },
          ],
        } as never;
      }
      if (endpoint === '/random/draw') {
        return {
          category: 'food',
          prompt: 'Tối nay tự làm Mì Ý sốt kem nấm cùng nhau',
          detail: 'Luộc mì al dente rồi trộn sốt kem béo ngậy.',
        } as never;
      }
      throw new Error(`Unexpected endpoint: ${endpoint}`);
    });

    const page = renderRandomPage();
    document.body.appendChild(page);
    await flush();

    // Draw non-VN food item (no dishId)
    const drawBtn = Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find((btn) =>
      btn.textContent?.includes('Rút thẻ ngẫu nhiên'),
    )!;
    drawBtn.click();
    await flush();

    expect(page.querySelector('.p-random-dish-hero')).toBeNull();
    expect(page.querySelector('.p-random-dish-origin')).toBeNull();
    expect(page.querySelector('[data-food-fallback="utensils"]')).not.toBeNull();
    expect(page.querySelector('.p-random-draw-card__prompt')?.textContent).toContain('Mì Ý sốt kem nấm');

    // Tapping a VN food item in recent draws re-renders the 108px dish artwork + hometown pill
    const historyRow = page.querySelector<HTMLButtonElement>('#history-list .c-list-row')!;
    expect(historyRow).not.toBeNull();
    historyRow.click();

    expect(page.querySelector<HTMLElement>('.p-random-dish-hero .c-vn-dish-art')?.dataset.vnDishId).toBe('bun-bo-hue');
    expect(page.querySelector('.p-random-dish-origin')?.textContent).toContain('Quê: Huế');

    // Verify drawRandom direct signature remains backward-compatible
    const directRes = await drawRandom('food');
    expect(directRes.category).toBe('food');
  });
});
