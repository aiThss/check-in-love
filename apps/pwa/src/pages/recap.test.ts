// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as recapApi from '../api/recap';
import { store } from '../store/index';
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
});
