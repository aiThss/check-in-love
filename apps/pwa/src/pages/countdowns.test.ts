// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as countdownsApi from '../api/countdowns';
import { store } from '../store/index';
import { renderCountdownsPage, renderHomeCountdownStrip } from './countdowns';

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 15));
};

const sampleCountdown: countdownsApi.CountdownDto = {
  id: 'cd-1',
  coupleId: 'c-1',
  createdBy: 'u-1',
  title: 'Đi Đà Lạt cuối tuần',
  targetDate: '2026-12-20',
  targetTime: '07:00',
  iconEmoji: '⛰️',
  vnPlaceId: null,
  note: 'Nhớ mang áo len',
  daysRemaining: 10,
  isPast: false,
  checklist: [
    {
      id: 'cl-1',
      countdownId: 'cd-1',
      title: 'Đặt vé xe',
      done: true,
      doneBy: 'u-1',
      doneAt: '2026-12-10T00:00:00.000Z',
      sortOrder: 0,
      createdBy: 'u-1',
      createdAt: '2026-12-10T00:00:00.000Z',
    },
    {
      id: 'cl-2',
      countdownId: 'cd-1',
      title: 'Mang máy ảnh',
      done: false,
      doneBy: null,
      doneAt: null,
      sortOrder: 1,
      createdBy: 'u-1',
      createdAt: '2026-12-10T00:00:00.000Z',
    },
  ],
  doneCount: 1,
  totalCount: 2,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

describe('Shared Countdown Strip & /app/countdowns page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    store.clear();
    store.set({
      token: 'real-jwt',
      user: { id: 'u-1', displayName: 'Thái', partnerName: 'Hà', role: 'user' } as never,
      couple: { id: 'c-1', streak: 5 } as never,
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

  it('renders compact Home countdown strip with nearest event and checklist progress', async () => {
    vi.spyOn(countdownsApi, 'listCountdowns').mockResolvedValue({
      countdowns: [structuredClone(sampleCountdown)],
      nextUpcoming: structuredClone(sampleCountdown),
    });

    const stripSlot = renderHomeCountdownStrip();
    document.body.appendChild(stripSlot);
    await flush();

    expect(stripSlot.textContent).toContain('Đi Đà Lạt cuối tuần');
    expect(stripSlot.textContent).toContain('Còn 10 ngày');
    expect(stripSlot.textContent).toContain('Checklist 1/2');
  });

  it('renders /app/countdowns, toggles checklist optimistically, and refreshes on SSE countdown.updated', async () => {
    const listSpy = vi.spyOn(countdownsApi, 'listCountdowns').mockResolvedValue({
      countdowns: [structuredClone(sampleCountdown)],
      nextUpcoming: structuredClone(sampleCountdown),
    });
    const toggleSpy = vi.spyOn(countdownsApi, 'updateChecklistItem').mockResolvedValue({
      ...sampleCountdown.checklist[1]!,
      done: true,
    });

    const page = renderCountdownsPage();
    document.body.appendChild(page.element);
    await flush();

    expect(page.element.textContent).toContain('Đi Đà Lạt cuối tuần');
    expect(page.element.textContent).toContain('Checklist chuẩn bị (1/2)');

    const uncheckedBtn = page.element.querySelector<HTMLButtonElement>('[data-checklist-id="cl-2"] .p-cd-cl-toggle')!;
    uncheckedBtn.click();
    await flush();

    expect(toggleSpy).toHaveBeenCalledWith('cd-1', 'cl-2', { done: true });
    expect(page.element.textContent).toContain('Checklist chuẩn bị (2/2)');

    // SSE realtime event triggers reload
    const callsBefore = listSpy.mock.calls.length;
    window.dispatchEvent(
      new CustomEvent('lovecheck:realtime-event', { detail: { type: 'countdown.updated', countdownId: 'cd-1' } }),
    );
    await flush();
    expect(listSpy.mock.calls.length).toBeGreaterThan(callsBefore);

    page.destroy?.();
  });
});
