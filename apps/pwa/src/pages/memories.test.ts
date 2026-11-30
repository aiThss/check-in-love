// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckIn } from '../api/types';

const mocks = vi.hoisted(() => ({
  getCheckins: vi.fn(),
  addReaction: vi.fn(),
  listAlbums: vi.fn().mockResolvedValue([]),
  getAlbum: vi.fn(),
  createAlbum: vi.fn(),
  updateAlbum: vi.fn(),
  deleteAlbum: vi.fn(),
  addAlbumItems: vi.fn(),
  removeAlbumItem: vi.fn(),
}));

vi.mock('../router', () => ({ navigate: vi.fn() }));
vi.mock('../store/index', () => ({
  store: {
    get: () => ({
      user: { id: 'me', displayName: 'Tôi', partnerName: 'Người ấy' },
      couple: { streak: 10 },
    }),
  },
}));
vi.mock('../api/checkins', () => ({
  getCheckins: mocks.getCheckins,
  addReaction: mocks.addReaction,
}));
vi.mock('../api/albums', () => ({
  listAlbums: mocks.listAlbums,
  getAlbum: mocks.getAlbum,
  createAlbum: mocks.createAlbum,
  updateAlbum: mocks.updateAlbum,
  deleteAlbum: mocks.deleteAlbum,
  addAlbumItems: mocks.addAlbumItems,
  removeAlbumItem: mocks.removeAlbumItem,
}));
vi.mock('../api/messages', () => ({
  createMessage: vi.fn(),
}));
vi.mock('../components/toast', () => ({ showToast: vi.fn() }));
vi.mock('../components/modal', () => ({ showModal: vi.fn(), closeModal: vi.fn() }));

function makeCheckin(index: number, isOwn: boolean, withReactions = false, caption = ''): CheckIn {
  return {
    id: `m-${index}`,
    userId: isOwn ? 'me' : 'partner',
    coupleId: 'c1',
    type: 'photo',
    photoUrl: `https://example.test/${index}.jpg`,
    caption,
    reactions: withReactions ? [{ type: '❤️', count: 2, reactedByMe: true }] : [],
    replies: [],
    ownerName: isOwn ? 'Tôi' : 'Người ấy',
    isOwn,
    createdAt: '2026-11-17T09:08:00.000Z',
    updatedAt: '2026-11-17T09:08:00.000Z',
  };
}

describe('Memories 3-mode instant filter, metadata format & hidden reaction tray', () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = '';
    mocks.getCheckins.mockReset();
    mocks.addReaction.mockReset();
    mocks.listAlbums.mockReset().mockResolvedValue([]);
  });

  it('formats metadata as username + HH:mm dd/mm, omits Khoảnh khắc chung, caps DOM tiles, and hides reaction tray until reacted', async () => {
    const dataset: CheckIn[] = Array.from({ length: 120 }, (_, i) =>
      makeCheckin(i, i % 2 === 0, i === 0, i === 0 ? 'Đang nhớ người ấy ghê' : ''),
    );
    mocks.getCheckins.mockImplementation((page: number, limit: number) => {
      const start = (page - 1) * limit;
      return Promise.resolve({
        data: dataset.slice(start, start + limit),
        total: dataset.length,
        page,
        limit,
        hasMore: start + limit < dataset.length,
      });
    });

    const { renderMemoriesPage, MEMORIES_POLAROID_DEVELOP_MS, renderMemoriesPolaroidSkeleton } = await import('./memories');
    expect(MEMORIES_POLAROID_DEVELOP_MS).toBe(1500);
    const skel = renderMemoriesPolaroidSkeleton();
    expect(skel.querySelectorAll('.l-polaroid__photo--memories').length).toBe(8);

    const page = renderMemoriesPage();
    document.body.appendChild(page);
    await new Promise((r) => setTimeout(r, 25));

    const grid = page.querySelector<HTMLElement>('.memory-grid')!;
    expect(grid.querySelectorAll('.memory-tile').length).toBe(20);
    expect(page.querySelector('.reply-button')).toBeNull();
    expect(page.textContent).not.toContain('Khoảnh khắc chung');

    const firstTile = grid.querySelectorAll<HTMLElement>('.memory-tile')[0]!;
    const secondTile = grid.querySelectorAll<HTMLElement>('.memory-tile')[1]!;

    // First tile has custom caption + reaction
    expect(firstTile.querySelector('.p-memory-item__owner')?.textContent).toBe('Tôi');
    expect(firstTile.querySelector('.p-memory-item__time')?.textContent).toMatch(/^\d{2}:\d{2} \d{2}\/\d{2}$/);
    expect(firstTile.querySelector('.p-memory-item__caption')?.textContent).toBe('Đang nhớ người ấy ghê');
    expect(firstTile.querySelector<HTMLElement>('.c-reaction-tray')?.hidden).toBe(false);

    // Second tile has NO caption -> no caption element rendered & reaction tray hidden
    expect(secondTile.querySelector('.p-memory-item__owner')?.textContent).toBe('Người ấy');
    expect(secondTile.querySelector('.p-memory-item__time')?.textContent).toMatch(/^\d{2}:\d{2} \d{2}\/\d{2}$/);
    expect(secondTile.querySelector('.p-memory-item__caption')).toBeNull();
    expect(secondTile.querySelector<HTMLElement>('.c-reaction-tray')?.hidden).toBe(true);

    const filterButtons = page.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    filterButtons[1]?.click();
    expect(grid.querySelectorAll('.memory-tile').length).toBe(20);
    filterButtons[2]?.click();
    expect(grid.querySelectorAll('.memory-tile').length).toBe(20);
    filterButtons[0]?.click();
    expect(grid.querySelectorAll('.memory-tile').length).toBe(20);
    expect(grid.querySelectorAll<HTMLElement>('.memory-tile')[0]).toBe(firstTile);
  });

  it('renders venue chip only when truthy on grid cards & detail modal, and illustrates empty states with ca-phe-sua-da / landmark icon', async () => {
    const { showModal } = await import('../components/modal');
    const { renderMemoriesPage } = await import('./memories');

    // 1) 0 check-ins empty state -> ca-phe-sua-da (68px)
    mocks.getCheckins.mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      hasMore: false,
    });

    window.history.replaceState(null, '', '/app/memories');
    const emptyPage = renderMemoriesPage();
    document.body.appendChild(emptyPage);
    await new Promise((r) => setTimeout(r, 25));

    const emptyDish = emptyPage.querySelector<HTMLElement>('.c-empty-state__art [data-vn-dish-id="ca-phe-sua-da"]');
    expect(emptyDish).not.toBeNull();
    expect(emptyDish?.style.getPropertyValue('--vn-dish-size')).toBe('68px');
    emptyPage.remove();

    // 2) Selected Album empty state -> landmark icon (iconId || 'trang-an', 52px)
    mocks.listAlbums.mockResolvedValue([
      {
        id: 'alb-dalat',
        coupleId: 'c1',
        name: 'Đà Lạt',
        iconId: 'ga-da-lat',
        icon_id: 'ga-da-lat',
        coverCheckinId: null,
        coverImageUrl: null,
        cover: null,
        itemCount: 0,
        checkinIds: [],
        createdBy: 'me',
        createdAt: '2026-11-30T00:00:00.000Z',
        updatedAt: '2026-11-30T00:00:00.000Z',
      },
      {
        id: 'alb-default',
        coupleId: 'c1',
        name: 'Kỷ niệm chung',
        iconId: null,
        icon_id: null,
        coverCheckinId: null,
        coverImageUrl: null,
        cover: null,
        itemCount: 0,
        checkinIds: [],
        createdBy: 'me',
        createdAt: '2026-11-30T00:00:00.000Z',
        updatedAt: '2026-11-30T00:00:00.000Z',
      },
    ]);
    mocks.getAlbum.mockImplementation((id: string) =>
      Promise.resolve({
        album: {
          id,
          coupleId: 'c1',
          name: id === 'alb-dalat' ? 'Đà Lạt' : 'Kỷ niệm chung',
          iconId: id === 'alb-dalat' ? 'ga-da-lat' : null,
          icon_id: id === 'alb-dalat' ? 'ga-da-lat' : null,
          coverCheckinId: null,
          coverImageUrl: null,
          cover: null,
          itemCount: 0,
          checkinIds: [],
          createdBy: 'me',
          createdAt: '2026-11-30T00:00:00.000Z',
          updatedAt: '2026-11-30T00:00:00.000Z',
        },
        checkins: [],
      }),
    );

    const withVenuePhoto: CheckIn = {
      ...makeCheckin(1, true, false, 'Trà sữa chiều mưa'),
      venue: { id: 'phe-la', name: 'Phê La' },
    };
    const withoutVenueNote: CheckIn = {
      id: 'note-2',
      userId: 'partner',
      coupleId: 'c1',
      type: 'text',
      caption: 'Nhớ em quá',
      venue: { id: 'katinat', name: 'Katinat' },
      reactions: [],
      replies: [],
      ownerName: 'Người ấy',
      isOwn: false,
      createdAt: '2026-11-16T09:08:00.000Z',
      updatedAt: '2026-11-16T09:08:00.000Z',
    };
    const plainPhoto: CheckIn = {
      ...makeCheckin(3, false, false, ''),
      venue: null,
    };

    mocks.getCheckins.mockResolvedValue({
      data: [withVenuePhoto, withoutVenueNote, plainPhoto],
      total: 3,
      page: 1,
      limit: 20,
      hasMore: false,
    });

    window.history.replaceState(null, '', '/app/memories?album=alb-dalat');
    const albumPage = renderMemoriesPage();
    document.body.appendChild(albumPage);
    await new Promise((r) => setTimeout(r, 30));

    const dalatIcon = albumPage.querySelector<HTMLElement>('.c-empty-state__art [data-vn-line-id="ga-da-lat"]');
    expect(dalatIcon).not.toBeNull();
    expect(dalatIcon?.style.getPropertyValue('--vn-line-size')).toBe('52px');

    // Switch to album with null iconId -> falls back to 'trang-an' (52px)
    albumPage.querySelector<HTMLButtonElement>('[data-album-id="alb-default"]')?.click();
    await new Promise((r) => setTimeout(r, 20));
    const fallbackLandmark = albumPage.querySelector<HTMLElement>('.c-empty-state__art [data-vn-line-id="trang-an"]');
    expect(fallbackLandmark).not.toBeNull();
    expect(fallbackLandmark?.style.getPropertyValue('--vn-line-size')).toBe('52px');

    // Switch back to "Tất cả" -> renders 3 tiles: first two have venue chip, third has none
    albumPage.querySelector<HTMLButtonElement>('[data-album-id=""]')?.click();
    const tiles = albumPage.querySelectorAll<HTMLElement>('.memory-tile');
    expect(tiles.length).toBe(3);
    expect(tiles[0]?.querySelector('.c-vn-venue-chip')?.getAttribute('data-venue-id')).toBe('phe-la');
    expect(tiles[1]?.querySelector('.c-vn-venue-chip')?.getAttribute('data-venue-id')).toBe('katinat');
    expect(tiles[2]?.querySelector('.c-vn-venue-chip')).toBeNull();

    // Clicking text memory opens detail modal with venue chip
    tiles[1]?.querySelector<HTMLElement>('.memory-item')?.click();
    expect(showModal).toHaveBeenCalled();
    const modalArg = vi.mocked(showModal).mock.calls.at(-1)?.[0] as { content: HTMLElement };
    expect(modalArg.content.querySelector('.p-detail-venue-row .c-vn-venue-chip')?.getAttribute('data-venue-id')).toBe(
      'katinat',
    );
  });
});
