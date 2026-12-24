// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as recapApi from '../api/recap';
import * as albumsApi from '../api/albums';
import * as routerModule from '../router';
import { store } from '../store/index';
import { loadMemoryImage } from '../utils/memory-image-loader';
import { getActiveYearlyRecapWindow, getCachedSavedYearlyRecaps } from '../utils/yearly-recap';
import { createMemoriesAlbumsController } from './memories-albums';
import { renderRecapAlbumPage } from './recap-album';
import { renderHomeRecapNudge, renderRecapPage } from './recap';

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 15));
};

const sampleRecap: recapApi.RecapDto = {
  period: '2026-11',
  kind: 'month',
  label: 'Tháng 11/2026',
  couple: { myName: 'Thái', partnerName: 'Hà', daysTogether: 365, currentStreak: 20 },
  checkins: {
    total: 18,
    photos: 14,
    texts: 4,
    myCount: 10,
    partnerCount: 8,
    busiestDay: { date: '2026-11-15', count: 4 },
  },
  messages: { total: 210, myCount: 105, partnerCount: 105, voiceCount: 4, voiceTotalSeconds: 95 },
  topEmojis: [
    { emoji: '❤️', count: 25 },
    { emoji: '🥹', count: 12 },
  ],
  topVenues: [{ venueId: 'phuc-long', venueName: 'Phúc Long', count: 3 }],
  journey: {
    visitedCount: 3,
    totalPlaces: 8,
    highlights: [{ name: 'Đà Lạt', vnIconId: 'ga-da-lat' }],
  },
  topPhotos: [
    {
      id: 'ck-1',
      photoUrl: 'https://api.couple.io.vn/api/media/s/1/sig/checkins/p.jpg',
      caption: 'Chiều sương Đà Lạt',
      ownerName: 'Thái',
      createdAt: '2026-11-15T10:00:00.000Z',
      reactionCount: 4,
      replyCount: 2,
    },
  ],
  award: { emoji: '🔥', title: 'Cặp đôi giữ lửa bền bỉ', subtitle: 'Chuỗi 20 ngày bên nhau không đứt quãng' },
};

describe('Monthly Polaroid Wrapped (/app/recap & Home early-month nudge)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    store.clear();
    store.set({
      token: 'real-jwt',
      user: { id: 'u1', displayName: 'Thái', partnerName: 'Hà', role: 'user' } as never,
      couple: { id: 'c1', streak: 20 } as never,
    });
    document.body.replaceChildren();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
  });

  it('navigates across all 6 Wrapped story slides and exposes the 9:16 poster download pill', async () => {
    vi.spyOn(recapApi, 'getRecapPeriods').mockResolvedValue({
      months: ['2026-11', '2026-10'],
      years: ['2026'],
      latestMonth: '2026-11',
    });
    vi.spyOn(recapApi, 'getRecap').mockResolvedValue(structuredClone(sampleRecap));

    const routePage = renderRecapPage();
    document.body.appendChild(routePage.element);
    await flush();

    expect(routePage.element.textContent).toContain('Tháng 11/2026');
    expect(routePage.element.textContent).toContain('Cặp đôi giữ lửa bền bỉ');

    // Step through slides 1 -> 6
    const clickNext = () => {
      const btn = routePage.element.querySelector<HTMLButtonElement>('.p-recap-slide-btn.is-primary')!;
      btn.click();
    };
    clickNext(); // Slide 2
    expect(routePage.element.textContent).toContain('18');
    clickNext(); // Slide 3
    expect(routePage.element.textContent).toContain('Phúc Long');
    clickNext(); // Slide 4
    expect(routePage.element.textContent).toContain('210');
    clickNext(); // Slide 5
    expect(routePage.element.textContent).toContain('Chiều sương Đà Lạt');
    clickNext(); // Slide 6
    expect(routePage.element.querySelector('.p-recap-download-btn')).not.toBeNull();
    expect(routePage.element.querySelector('.p-recap-poster-preview')).not.toBeNull();

    // Switch poster theme chip -> updates live miniature preview
    routePage.element.querySelector<HTMLButtonElement>('[data-poster-theme="sunset"]')?.click();
    expect(routePage.element.querySelector('.p-recap-poster-preview--sunset')).not.toBeNull();
  });

  it('shows dismissible Home nudge only during days 1-5 of a new month and persists dismissal', async () => {
    vi.spyOn(recapApi, 'getRecap').mockResolvedValue(structuredClone(sampleRecap));

    // Day 10 -> hidden
    const lateSlot = renderHomeRecapNudge(new Date(2026, 11, 10));
    document.body.appendChild(lateSlot);
    await flush();
    expect(lateSlot.querySelector('.p-home-recap-nudge')).toBeNull();

    // Day 2 -> shown & dismissible
    const earlySlot = renderHomeRecapNudge(new Date(2026, 11, 2));
    document.body.appendChild(earlySlot);
    await flush();
    expect(earlySlot.querySelector('.p-home-recap-nudge')).not.toBeNull();

    earlySlot.querySelector<HTMLButtonElement>('.p-home-recap-nudge__close')!.click();
    expect(earlySlot.querySelector('.p-home-recap-nudge')).toBeNull();
    expect(localStorage.getItem('lovecheck_ui_v2_recap_dismissed_2026-11')).toBe('1');
  });

  it('activates Check-in-Love Yearly Recap window starting 19/12/2026 and 15-31/12 from 2027+', async () => {
    // 2026-12-18 (VN time) -> NOT active yet
    expect(getActiveYearlyRecapWindow(new Date('2026-12-18T16:59:59.000Z'))).toBeNull();
    // 2026-12-19 00:00 VN (2026-12-18T17:00:00Z) -> ACTIVE for 2026!
    expect(getActiveYearlyRecapWindow(new Date('2026-12-18T17:00:00.000Z'))).toEqual({
      year: '2026',
      startDay: 19,
      endDay: 31,
    });
    expect(getActiveYearlyRecapWindow(new Date('2026-12-31T16:59:00.000Z'))).toEqual({
      year: '2026',
      startDay: 19,
      endDay: 31,
    });
    // 2027-01-01 00:00 VN -> OFF
    expect(getActiveYearlyRecapWindow(new Date('2026-12-31T17:00:00.000Z'))).toBeNull();
    // 2027-12-14 VN -> OFF; 2027-12-15 -> 2027-12-31 VN -> ON
    expect(getActiveYearlyRecapWindow(new Date('2027-12-14T16:59:00.000Z'))).toBeNull();
    expect(getActiveYearlyRecapWindow(new Date('2027-12-14T17:00:00.000Z'))).toEqual({
      year: '2027',
      startDay: 15,
      endDay: 31,
    });
    expect(getActiveYearlyRecapWindow(new Date('2027-12-31T15:00:00.000Z'))).toEqual({
      year: '2027',
      startDay: 15,
      endDay: 31,
    });

    const yearlyDto: recapApi.RecapDto = {
      ...structuredClone(sampleRecap),
      period: '2026',
      kind: 'year',
      label: 'Năm 2026',
      monthlyBreakdown: Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, count: idx === 11 ? 18 : 2 })),
      peakMonth: { month: 12, count: 18 },
    };
    vi.spyOn(recapApi, 'getRecap').mockResolvedValue(yearlyDto);

    // Today 18/12/2026 -> hidden
    const todaySlot = renderHomeRecapNudge(new Date('2026-12-18T10:00:00.000Z'));
    document.body.appendChild(todaySlot);
    await flush();
    expect(todaySlot.querySelector('.p-home-recap-nudge.is-yearly')).toBeNull();

    // Tomorrow 19/12/2026 -> visible!
    const tomorrowSlot = renderHomeRecapNudge(new Date('2026-12-19T02:00:00.000Z'));
    document.body.appendChild(tomorrowSlot);
    await flush();
    const yearlyCard = tomorrowSlot.querySelector('.p-home-recap-nudge.is-yearly');
    expect(yearlyCard).not.toBeNull();
    expect(yearlyCard?.textContent).toContain('Check-in-Love Recap 2026');
  });

  it('saves Yearly Recap upon finishing all 6 slides and shows Recap -> Recap 2026 beside + Tạo album in Memories', async () => {
    const yearlyDto: recapApi.RecapDto = {
      ...structuredClone(sampleRecap),
      period: '2026',
      kind: 'year',
      label: 'Năm 2026',
      monthlyBreakdown: Array.from({ length: 12 }, (_, idx) => ({ month: idx + 1, count: idx + 1 })),
      peakMonth: { month: 12, count: 12 },
    };
    vi.spyOn(recapApi, 'getRecapPeriods').mockResolvedValue({
      months: ['2026-12'],
      years: ['2026'],
      latestMonth: '2026-12',
    });
    vi.spyOn(recapApi, 'getRecap').mockResolvedValue(yearlyDto);
    const saveSpy = vi.spyOn(recapApi, 'saveYearlyRecap').mockResolvedValue({
      isNew: true,
      saved: [{ year: '2026', completedAt: new Date().toISOString(), awardEmoji: '🔥', totalCheckins: 18 }],
    });
    vi.spyOn(recapApi, 'getSavedYearlyRecaps').mockResolvedValue([
      { year: '2026', completedAt: new Date().toISOString(), awardEmoji: '🔥', totalCheckins: 18 },
    ]);
    vi.spyOn(albumsApi, 'listAlbums').mockResolvedValue([]);

    window.history.replaceState({}, '', '/app/recap?period=2026');
    const routePage = renderRecapPage();
    document.body.appendChild(routePage.element);
    await flush();

    // Not saved before finishing slide 6
    expect(getCachedSavedYearlyRecaps()).toHaveLength(0);

    const clickNext = () => {
      routePage.element.querySelector<HTMLButtonElement>('.p-recap-slide-btn.is-primary')!.click();
    };
    clickNext(); // Slide 2 (shows 12-month bars)
    expect(routePage.element.querySelector('.p-recap-year-bars')).not.toBeNull();
    clickNext(); // Slide 3
    clickNext(); // Slide 4
    clickNext(); // Slide 5
    clickNext(); // Slide 6 (completion!)

    expect(saveSpy).toHaveBeenCalledWith(expect.objectContaining({ year: '2026' }));
    expect(getCachedSavedYearlyRecaps().map((i) => i.year)).toEqual(['2026']);
    expect(routePage.element.querySelector('.p-recap-saved-pill')?.textContent).toContain('Recap 2026');

    const navSpy = vi.spyOn(routerModule, 'navigate').mockImplementation(() => {});

    // Memories album bar renders #btn-memories-recap right beside #btn-create-album
    // and navigates to the dedicated Album Recap page without injecting an inline panel
    window.history.replaceState({}, '', '/app/memories');
    const memRoot = document.createElement('div');
    document.body.appendChild(memRoot);
    const albumsCtrl = createMemoriesAlbumsController({
      rootEl: memRoot,
      onAlbumFilterChange: vi.fn(),
      onMultiSelectChange: vi.fn(),
    });
    memRoot.appendChild(albumsCtrl.sectionEl);

    const createBtn = albumsCtrl.sectionEl.querySelector('#btn-create-album');
    const recapBtn = albumsCtrl.sectionEl.querySelector<HTMLButtonElement>('#btn-memories-recap');
    expect(createBtn).not.toBeNull();
    expect(recapBtn).not.toBeNull();
    expect(createBtn?.nextElementSibling).toBe(recapBtn);
    expect(recapBtn?.querySelector('.p-album-chip__name')?.textContent).toBe('Album Recap');
    expect(recapBtn?.querySelector('.p-album-chip__count')).toBeNull();

    recapBtn!.click();
    expect(navSpy).toHaveBeenCalledWith('/app/recap-album');
    expect(albumsCtrl.sectionEl.querySelector('.p-recap-archive-panel')).toBeNull();
    albumsCtrl.destroy();
  });

  it('shows compact "Recap 20xx" when scheduled yearly recap is unwatched and shrinks to "Album Recap" after watching all slides', async () => {
    vi.useFakeTimers();
    try {
      const navSpy = vi.spyOn(routerModule, 'navigate').mockImplementation(() => {});
      vi.spyOn(albumsApi, 'listAlbums').mockResolvedValue([]);
      vi.spyOn(recapApi, 'saveYearlyRecap').mockResolvedValue({
        isNew: true,
        saved: [{ year: '2026', completedAt: new Date().toISOString() }],
      });

      // 19/12/2026 VN — active 2026 window, not yet watched
      vi.setSystemTime(new Date('2026-12-19T03:00:00.000Z'));
      const memRoot = document.createElement('div');
      document.body.appendChild(memRoot);
      const albumsCtrl = createMemoriesAlbumsController({
        rootEl: memRoot,
        onAlbumFilterChange: vi.fn(),
        onMultiSelectChange: vi.fn(),
      });
      memRoot.appendChild(albumsCtrl.sectionEl);

      let recapBtn = albumsCtrl.sectionEl.querySelector<HTMLButtonElement>('#btn-memories-recap');
      expect(recapBtn).not.toBeNull();
      expect(recapBtn?.querySelector('.p-album-chip__name')?.textContent).toBe('Recap 2026');
      expect(recapBtn?.querySelector('.p-album-chip__count')).toBeNull();
      expect(recapBtn?.dataset.recapState).toBe('yearly-unwatched');

      recapBtn!.click();
      expect(navSpy).toHaveBeenCalledWith('/app/recap?period=2026&from=memories');

      // Mark 2026 as watched to the end -> chip shrinks immediately to "Album Recap"
      const { markYearlyRecapCompleted } = await import('../utils/yearly-recap');
      markYearlyRecapCompleted({
        ...structuredClone(sampleRecap),
        period: '2026',
        kind: 'year',
        label: 'Năm 2026',
      });

      recapBtn = albumsCtrl.sectionEl.querySelector<HTMLButtonElement>('#btn-memories-recap');
      expect(recapBtn?.querySelector('.p-album-chip__name')?.textContent).toBe('Album Recap');
      expect(recapBtn?.querySelector('.p-album-chip__count')).toBeNull();
      expect(recapBtn?.dataset.recapState).toBe('album');

      navSpy.mockClear();
      recapBtn!.click();
      expect(navSpy).toHaveBeenCalledWith('/app/recap-album');

      // Next year on 15/12/2027 VN — 2026 is saved, 2027 is NOT watched yet -> shows "Recap 2027"
      vi.setSystemTime(new Date('2027-12-15T03:00:00.000Z'));
      vi.spyOn(recapApi, 'getSavedYearlyRecaps').mockResolvedValue([
        { year: '2026', completedAt: '2026-12-19T05:00:00.000Z' },
      ]);
      await albumsCtrl.reloadSavedRecaps();

      recapBtn = albumsCtrl.sectionEl.querySelector<HTMLButtonElement>('#btn-memories-recap');
      expect(recapBtn?.querySelector('.p-album-chip__name')?.textContent).toBe('Recap 2027');
      expect(recapBtn?.querySelector('.p-album-chip__count')).toBeNull();
      expect(recapBtn?.dataset.recapState).toBe('yearly-unwatched');

      navSpy.mockClear();
      recapBtn!.click();
      expect(navSpy).toHaveBeenCalledWith('/app/recap?period=2027&from=memories');

      // Watch 2027 to the end -> shrinks back to "Album Recap"
      markYearlyRecapCompleted({
        ...structuredClone(sampleRecap),
        period: '2027',
        kind: 'year',
        label: 'Năm 2027',
      });

      recapBtn = albumsCtrl.sectionEl.querySelector<HTMLButtonElement>('#btn-memories-recap');
      expect(recapBtn?.querySelector('.p-album-chip__name')?.textContent).toBe('Album Recap');
      expect(recapBtn?.querySelector('.p-album-chip__count')).toBeNull();
      expect(recapBtn?.dataset.recapState).toBe('album');

      albumsCtrl.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders dedicated Album Recap page listing yearly & monthly recaps with Back navigation', async () => {
    vi.spyOn(recapApi, 'getRecapPeriods').mockResolvedValue({
      months: ['2026-12', '2026-11'],
      years: ['2026'],
      latestMonth: '2026-12',
    });
    vi.spyOn(recapApi, 'getSavedYearlyRecaps').mockResolvedValue([
      {
        year: '2026',
        completedAt: new Date().toISOString(),
        awardEmoji: '🔥',
        awardTitle: 'Cặp đôi giữ lửa bền bỉ',
        totalCheckins: 42,
      },
    ]);
    const navSpy = vi.spyOn(routerModule, 'navigate').mockImplementation(() => {});

    window.history.replaceState({}, '', '/app/recap-album');
    const albumPage = renderRecapAlbumPage();
    document.body.appendChild(albumPage.element);
    await flush();

    expect(albumPage.element.querySelector('.p-recap-album-header__title')?.textContent).toBe('Album Recap');
    const yearCard = albumPage.element.querySelector<HTMLButtonElement>('[data-recap-year="2026"]');
    expect(yearCard).not.toBeNull();
    expect(yearCard?.textContent).toContain('Recap 2026');
    expect(yearCard?.textContent).toContain('Đã lưu');

    const monthCards = albumPage.element.querySelectorAll<HTMLButtonElement>('.p-recap-album-month-card');
    expect(monthCards).toHaveLength(2);
    expect(monthCards[0]?.dataset.recapPeriod).toBe('2026-12');

    monthCards[1]!.click();
    expect(navSpy).toHaveBeenCalledWith('/app/recap?period=2026-11&from=album');

    albumPage.element.querySelector<HTMLButtonElement>('#recap-album-back-btn')!.click();
    expect(navSpy).toHaveBeenCalledWith('/app/memories');
    albumPage.destroy?.();
  });

  it('loads detached memory <img> elements inside DocumentFragments without bailing out', () => {
    const card = document.createElement('div');
    card.className = 'p-memory-item';
    const img = document.createElement('img');
    img.className = 'p-memory-img';
    card.appendChild(img);
    expect(img.isConnected).toBe(false);

    loadMemoryImage(img, 'https://api.couple.io.vn/api/media/s/1/sig/checkins/demo.jpg', { highPriority: true });
    expect(img.getAttribute('src')).toBe('https://api.couple.io.vn/api/media/s/1/sig/checkins/demo.jpg');
    img.dispatchEvent(new Event('load'));
    expect(img.classList.contains('is-loaded')).toBe(true);
    expect(card.classList.contains('has-loaded')).toBe(true);
  });
});
