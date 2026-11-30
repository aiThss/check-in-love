// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckIn, CheckInReply, Reaction } from '../api/types';

const mocks = vi.hoisted(() => ({
  getLatestPartnerCheckin: vi.fn(),
  getCachedLatestPartnerCheckin: vi.fn(),
  getCheckins: vi.fn(),
  addReaction: vi.fn(),
  addReply: vi.fn(),
  showModal: vi.fn(),
}));

let mockCoupleStreak = 4;

vi.mock('../router', () => ({ navigate: vi.fn() }));
vi.mock('../store/index', () => ({
  store: {
    get: () => ({
      theme: 'light',
      user: { id: 'me', partnerName: 'Bạn ấy' },
      couple: { streak: mockCoupleStreak, loveStartDate: '2024-01-01' },
    }),
    isAuthenticated: () => true,
    set: vi.fn(),
  },
  applyTheme: vi.fn(),
}));
vi.mock('../api/checkins', () => ({
  getLatestPartnerCheckin: mocks.getLatestPartnerCheckin,
  getCachedLatestPartnerCheckin: mocks.getCachedLatestPartnerCheckin,
  getCheckins: mocks.getCheckins,
  addReaction: mocks.addReaction,
  addReply: mocks.addReply,
}));
vi.mock('../api/push', () => ({
  ensurePushSubscription: vi.fn(),
  getPushSetupState: vi.fn().mockResolvedValue({ status: 'subscribed' }),
}));
vi.mock('../components/modal', () => ({ showModal: mocks.showModal }));
vi.mock('../components/toast', () => ({ showToast: vi.fn() }));
vi.mock('../components/reaction-picker', () => ({
  openReactionPicker: vi.fn(),
  reactionPillsHtml: () => '',
}));

const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const cachedCheckin: CheckIn = {
  id: 'checkin-1',
  userId: 'partner',
  coupleId: 'couple',
  type: 'photo',
  photoUrl: 'https://example.test/photo.jpg',
  caption: 'hello',
  reactions: [],
  replies: [],
  ownerName: 'Bạn ấy',
  isOwn: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe('Home interaction patches', () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = '';
    mockCoupleStreak = 4;
    mocks.getCachedLatestPartnerCheckin.mockReturnValue({ ...cachedCheckin, reactions: [], replies: [] });
    mocks.getLatestPartnerCheckin.mockResolvedValue({ ...cachedCheckin, reactions: [], replies: [] });
    mocks.getCheckins.mockResolvedValue({ data: [], total: 0, page: 1, limit: 12, hasMore: false });
    mocks.addReaction.mockReset();
    mocks.addReply.mockReset();
    mocks.showModal.mockReset();
  });

  it('keeps cached content during revalidation and patches only reaction and reply slots', async () => {
    let resolveReaction: ((reactions: Reaction[]) => void) | undefined;
    mocks.addReaction.mockImplementation(() => new Promise<Reaction[]>((resolve) => { resolveReaction = resolve; }));
    const replies: CheckInReply[] = [{
      userId: 'me', userName: 'Me', message: 'Reply', isOwn: true, createdAt: new Date().toISOString(),
    }];
    mocks.addReply.mockResolvedValue(replies);

    const { renderHomePage, HOME_POLAROID_DEVELOP_MS, renderHomePolaroidDevelop } = await import('./home');
    expect(HOME_POLAROID_DEVELOP_MS).toBe(2000);
    const polaroidEl = renderHomePolaroidDevelop();
    expect(polaroidEl.querySelector('svg.l-polaroid .l-polaroid__photo')).not.toBeNull();

    const page = renderHomePage();
    document.body.appendChild(page);
    await flush();

    const card = page.querySelector<HTMLElement>('.checkin-card');
    const image = page.querySelector<HTMLImageElement>('.checkin-card-image');
    expect(card).not.toBeNull();
    expect(image).not.toBeNull();
    expect(page.querySelector('.skeleton')).toBeNull();

    const reactionButton = page.querySelector<HTMLButtonElement>('.reaction-option[data-type="❤️"]');
    reactionButton?.click();
    reactionButton?.click();
    expect(mocks.addReaction).toHaveBeenCalledTimes(1);
    expect(page.querySelector('.checkin-card-image')).toBe(image);

    resolveReaction?.([{ type: '❤️', count: 1, reactedByMe: true }]);
    await flush();
    expect(page.querySelector('.checkin-card')).toBe(card);
    expect(page.querySelector('.checkin-card-image')).toBe(image);

    page.querySelector<HTMLButtonElement>('.reply-button')?.click();
    const options = mocks.showModal.mock.calls[0]?.[0] as {
      content: HTMLElement;
      onConfirm: () => Promise<void>;
    };
    const textarea = options.content.querySelector<HTMLTextAreaElement>('textarea');
    if (textarea) textarea.value = 'Reply';
    await options.onConfirm();

    expect(mocks.addReply).toHaveBeenCalledTimes(1);
    expect(page.querySelector('.checkin-card')).toBe(card);
    expect(page.querySelector('.checkin-card-image')).toBe(image);
    expect(page.querySelector('.reply-preview-list')).not.toBeNull();

    page.querySelector<HTMLButtonElement>('[aria-label="Làm mới"]')?.click();
    await flush();
    expect(page.querySelector('.checkin-card')).toBe(card);
    expect(page.querySelector('.checkin-card-image')).toBe(image);
    expect(page.querySelector('.skeleton')).toBeNull();
  });

  it('renders Flame C streak with non-colliding gradient ids, muted state at streak=0, and pill reply composers', async () => {
    mocks.getCheckins.mockResolvedValue({
      data: [{ ...cachedCheckin, id: 'today-1', createdAt: new Date().toISOString() }],
      total: 1,
      page: 1,
      limit: 12,
      hasMore: false,
    });

    const { icon, iconMarkup } = await import('../ui/icons/icons');
    const s1 = iconMarkup('streak');
    const s2 = iconMarkup('streak');
    const id1 = s1.match(/linearGradient id="([^"]+)"/)?.[1];
    const id2 = s2.match(/linearGradient id="([^"]+)"/)?.[1];
    expect(id1).toBeTruthy();
    expect(id2).toBeTruthy();
    expect(id1).not.toBe(id2);
    expect(s1).toContain('cil-streak-outer');
    expect(s1).toContain('cil-streak-core');
    expect(iconMarkup('react-fire')).toContain('cil-tone cil-fill-active');

    const { renderHomePage } = await import('./home');
    const activePage = renderHomePage();
    document.body.appendChild(activePage);
    await flush();

    const activeFlame = activePage.querySelector('.p-home-streak svg[data-cil-icon="streak"]');
    expect(activeFlame).not.toBeNull();
    expect(activeFlame?.classList.contains('c-icon--muted')).toBe(false);

    const composers = activePage.querySelectorAll<HTMLFormElement>('form.p-home-inline-composer');
    expect(composers.length).toBe(2);
    composers.forEach((form) => {
      const input = form.querySelector<HTMLInputElement>('input');
      expect(input?.getAttribute('placeholder')).toBe('Nhắn gì đó...');
    });

    mockCoupleStreak = 0;
    const zeroPage = renderHomePage();
    const zeroChip = zeroPage.querySelector<HTMLElement>('.p-home-streak');
    const zeroFlame = zeroPage.querySelector('.p-home-streak svg[data-cil-icon="streak"]');
    expect(zeroChip?.classList.contains('is-zero')).toBe(true);
    expect(zeroFlame?.classList.contains('c-icon--muted')).toBe(true);
    expect(icon('streak').classList.contains('c-icon--muted')).toBe(true);
  });

  it('renders <=24px trademark-compliant venue chip only when checkIn.venue is truthy on Home cards and Polaroid viewer', async () => {
    const nowIso = new Date().toISOString();
    const withVenue: CheckIn = {
      ...cachedCheckin,
      id: 'ci-with-venue',
      venue: { id: 'highlands', name: 'Highlands Coffee' },
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const withoutVenue: CheckIn = {
      ...cachedCheckin,
      id: 'ci-no-venue',
      venue: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    mocks.getCachedLatestPartnerCheckin.mockReturnValue(withVenue);
    mocks.getLatestPartnerCheckin.mockResolvedValue(withVenue);
    mocks.getCheckins.mockResolvedValue({
      data: [withVenue, withoutVenue],
      total: 2,
      page: 1,
      limit: 12,
      hasMore: false,
    });

    const { renderHomePage } = await import('./home');
    const page = renderHomePage();
    document.body.appendChild(page);
    await flush();

    // Latest partner polaroid card renders compact 22px venue chip
    const heroChip = page.querySelector<HTMLElement>('.p-home-polaroid .c-vn-venue-chip');
    expect(heroChip).not.toBeNull();
    expect(heroChip?.dataset.venueId).toBe('highlands');
    expect(heroChip?.classList.contains('c-vn-venue-chip--compact')).toBe(true);
    expect(heroChip?.style.getPropertyValue('--vn-venue-tile')).toBe('22px');
    expect(heroChip?.textContent).toContain('Highlands Coffee');

    // Today's recent cards: first has venue chip, second (venue: null) renders no venue chip
    const recentCards = page.querySelectorAll<HTMLElement>('.recent-memory-card');
    expect(recentCards.length).toBe(2);
    expect(recentCards[0]?.querySelector('.c-vn-venue-chip')?.getAttribute('data-venue-id')).toBe('highlands');
    expect(recentCards[1]?.querySelector('.c-vn-venue-chip')).toBeNull();

    // Clicking latest photo opens Polaroid cover viewer WITH venue badge
    page.querySelector<HTMLElement>('.p-home-polaroid__media')?.click();
    const viewerChip = document.querySelector<HTMLElement>('.polaroid-modal-backdrop .polaroid-venue-row .c-vn-venue-chip');
    expect(viewerChip).not.toBeNull();
    expect(viewerChip?.dataset.venueId).toBe('highlands');
    document.querySelector<HTMLElement>('.polaroid-modal-backdrop')?.click();

    // Clicking recent photo WITHOUT venue opens Polaroid cover viewer WITHOUT venue badge
    recentCards[1]?.querySelector<HTMLElement>('.rm-photo-wrap')?.click();
    expect(document.querySelector('.polaroid-modal-backdrop .polaroid-venue-row')).toBeNull();
    document.querySelector<HTMLElement>('.polaroid-modal-backdrop')?.click();
  });
});
