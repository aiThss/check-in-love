// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  showToast: vi.fn(),
  user: { createdAt: '2025-01-01T00:00:00.000Z' } as { createdAt?: string },
}));

vi.mock('../router', () => ({
  navigate: mocks.navigate,
  openHistoryLayer: () => 'layer-1',
  closeHistoryLayer: vi.fn(),
}));
vi.mock('../store/index', () => ({ store: { get: () => ({ user: mocks.user }) } }));
vi.mock('../components/toast', () => ({ showToast: mocks.showToast }));

import { RELEASE_NOTES } from '../data/release-notes';
import {
  createWhatsNewEntry,
  hasUnreadRelease,
  WHATS_NEW_CARD_HIDDEN_KEY,
  WHATS_NEW_READ_MS,
  WHATS_NEW_SEEN_ITEMS_KEY,
  WHATS_NEW_SEEN_KEY,
} from './whats-new';

const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 9)';
const setUserAgent = (value: string) =>
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value });

function mount() {
  const entry = createWhatsNewEntry();
  document.body.append(entry.button, entry.card);
  return entry;
}
const badge = () => document.querySelector('.c-whats-new-btn__badge');
const sheet = () => document.querySelector<HTMLElement>('.c-sheet');
const button = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.c-sheet button'))
    .find((el) => el.textContent?.trim().startsWith(label));

/** jsdom không dàn trang nên phải tự đặt chiều cao để giả một danh sách dài. */
function makeListLong(): HTMLElement {
  const body = document.querySelector<HTMLElement>('.c-sheet__body')!;
  Object.defineProperty(body, 'clientHeight', { configurable: true, value: 300 });
  Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 600 });
  return body;
}

describe('Có gì mới', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    document.body.innerHTML = '';
    mocks.user = { createdAt: '2025-01-01T00:00:00.000Z' };
    mocks.navigate.mockReset();
    mocks.showToast.mockReset();
    setUserAgent(IOS_UA);
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('shows the badge and card, and only lists Android news on Android', () => {
    const nonAndroidCount = RELEASE_NOTES.items.filter((item) => !item.androidOnly).length;
    const { card } = mount();
    expect(badge()?.textContent).toBe(String(nonAndroidCount));
    expect(card.hidden).toBe(false);
    expect(card.textContent).toContain(`Có ${nonAndroidCount} điều mới`);

    document.body.innerHTML = '';
    setUserAgent(ANDROID_UA);
    mount();
    expect(badge()?.textContent).toBe(String(RELEASE_NOTES.items.length));
  });

  it('counts and highlights only newly added items when prior release items were seen', () => {
    const nonAndroid = RELEASE_NOTES.items.filter((item) => !item.androidOnly);
    expect(nonAndroid.length).toBeGreaterThanOrEqual(2);
    const previouslySeen = nonAndroid.slice(1).map((item) => item.id || item.title);

    localStorage.setItem(WHATS_NEW_SEEN_KEY, 'older-release-id');
    localStorage.setItem(WHATS_NEW_SEEN_ITEMS_KEY, JSON.stringify(previouslySeen));

    const { button: gift, card } = mount();
    expect(badge()?.textContent).toBe('1');
    expect(card.textContent).toContain('Có 1 điều mới');

    gift.click();
    const newPills = document.querySelectorAll('.c-whats-new__new-pill');
    expect(newPills.length).toBe(1);
    expect(newPills[0].textContent).toBe('Mới');

    button('Đã hiểu')!.click();
    expect(localStorage.getItem(WHATS_NEW_SEEN_KEY)).toBe(RELEASE_NOTES.id);
    const savedIds = JSON.parse(localStorage.getItem(WHATS_NEW_SEEN_ITEMS_KEY) || '[]') as string[];
    expect(savedIds).toContain(nonAndroid[0].id || nonAndroid[0].title);
  });

  it('counts as read after five seconds on screen', () => {
    const { button: gift, card } = mount();
    gift.click();
    vi.advanceTimersByTime(WHATS_NEW_READ_MS - 200);
    expect(hasUnreadRelease()).toBe(true);
    vi.advanceTimersByTime(300);
    expect(localStorage.getItem(WHATS_NEW_SEEN_KEY)).toBe(RELEASE_NOTES.id);
    expect(badge()).toBeNull();
    expect(card.hidden).toBe(true);
    expect(gift.getAttribute('aria-label')).toBe('Có gì mới');
  });

  it('waits for the end of a long list before counting it as read', () => {
    const { button: gift } = mount();
    gift.click();
    const body = makeListLong();
    vi.advanceTimersByTime(WHATS_NEW_READ_MS + 500);
    expect(hasUnreadRelease()).toBe(true);
    expect(sheet()?.textContent).toContain('Lướt xuống để xem hết');
    body.scrollTop = 300;
    vi.advanceTimersByTime(200);
    expect(hasUnreadRelease()).toBe(false);
  });

  it('keeps the badge when closed early', () => {
    const { button: gift } = mount();
    gift.click();
    vi.advanceTimersByTime(1000);
    document.querySelector<HTMLButtonElement>('.c-sheet__header button')!.click();
    vi.advanceTimersByTime(WHATS_NEW_READ_MS);
    expect(hasUnreadRelease()).toBe(true);
    expect(badge()).not.toBeNull();
    expect(mocks.showToast).toHaveBeenCalledOnce();
  });

  it('treats "Đã hiểu" as read', () => {
    const { button: gift } = mount();
    gift.click();
    button('Đã hiểu')!.click();
    expect(hasUnreadRelease()).toBe(false);
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it('treats a shortcut as read and takes the user to the skin setting', () => {
    const target = document.createElement('div');
    target.dataset.whatsNewTarget = 'skin';
    const { button: gift } = mount();
    gift.click();
    button('Bật thử')!.click();
    expect(mocks.navigate).toHaveBeenCalledWith('/app/profile');
    expect(hasUnreadRelease()).toBe(false);
    document.body.appendChild(target);
    vi.advanceTimersByTime(200);
    expect(target.classList.contains('is-whats-new-target')).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(target.classList.contains('is-whats-new-target')).toBe(false);
  });

  it('remembers a hidden card but keeps the badge', () => {
    const { card } = mount();
    card.querySelector<HTMLButtonElement>('[aria-label="Ẩn thẻ này"]')!.click();
    expect(card.hidden).toBe(true);
    expect(localStorage.getItem(WHATS_NEW_CARD_HIDDEN_KEY)).toBe(RELEASE_NOTES.id);
    expect(badge()).not.toBeNull();
    document.body.innerHTML = '';
    expect(mount().card.hidden).toBe(true);
  });

  it('stays quiet for accounts created after the release', () => {
    mocks.user = { createdAt: '2027-01-01T00:00:00.000Z' };
    const { card } = mount();
    expect(badge()).toBeNull();
    expect(card.hidden).toBe(true);
  });
});
