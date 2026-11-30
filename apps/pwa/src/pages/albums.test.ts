// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../store/index';
import { MOCK_PREVIEW_TOKEN, seedMockPreviewData } from '../dev/mock-data';
import {
  MOCK_ALBUMS_STORAGE_KEY,
  addAlbumItems,
  createAlbum,
  deleteAlbum,
  getAlbum,
  listAlbums,
  removeAlbumItem,
  updateAlbum,
} from '../api/albums';
import { navigate } from '../router';
import {
  MIGRATION_SEED_CLEANUP_KEY,
  PLACES_STORAGE_KEY,
  renderLoveJourneyPage,
} from './love-journey';
import { renderMemoriesPage } from './memories';

vi.mock('../router', () => ({
  navigate: vi.fn(),
  openHistoryLayer: vi.fn(() => 'layer-test-1'),
  closeHistoryLayer: vi.fn(),
}));

vi.mock('../components/toast', () => ({
  showToast: vi.fn(),
}));

vi.mock('maplibre-gl', () => {
  class MockMap {
    public _container: HTMLElement;
    constructor(options: { container?: HTMLElement | string }) {
      this._container =
        typeof options?.container === 'string'
          ? document.getElementById(options.container) || document.createElement('div')
          : options?.container || document.createElement('div');
    }
    on() { return this; }
    once() { return this; }
    off() { return this; }
    remove() {}
    setStyle() { return this; }
    getSource() { return undefined; }
    addSource() { return this; }
    addLayer() { return this; }
    easeTo() { return this; }
    fitBounds() { return this; }
    getZoom() { return 6; }
    zoomIn() { return this; }
    zoomOut() { return this; }
    resize() { return this; }
  }
  class MockMarker {
    private _el: HTMLElement;
    constructor(opts?: { element?: HTMLElement }) {
      this._el = opts?.element || document.createElement('div');
    }
    setLngLat() { return this; }
    addTo(map: { _container?: HTMLElement }) {
      (map?._container || document.body).appendChild(this._el);
      return this;
    }
    remove() {
      this._el.remove();
      return this;
    }
  }
  class MockLngLatBounds {
    extend() { return this; }
  }
  return {
    Map: MockMap,
    Marker: MockMarker,
    LngLatBounds: MockLngLatBounds,
    setWorkerUrl: vi.fn(),
  };
});

async function flushUi(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 30));
}

describe('Shared Photo Albums ("Album ảnh") & Redesigned Love Journey Modals', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/app/memories');
    vi.clearAllMocks();

    const preview = seedMockPreviewData();
    store.set({
      token: MOCK_PREVIEW_TOKEN,
      user: preview.user,
      couple: preview.couple,
    });
  });

  it('supports full Album CRUD & multi-album photo membership in mock preview mode', async () => {
    expect(MOCK_ALBUMS_STORAGE_KEY.startsWith('lovecheck_ui_v2_')).toBe(true);

    const preview = seedMockPreviewData();
    const c1 = preview.checkins[0]!.id;
    const c3 = preview.checkins[2]!.id;

    const daLat = await createAlbum({ name: 'Đà Lạt mùa sương' });
    const ninhBinh = await createAlbum({ name: 'Ninh Bình' });
    expect(daLat.name).toBe('Đà Lạt mùa sương');
    expect(daLat.itemCount).toBe(0);

    await expect(createAlbum({ name: 'đà lạt mùa sương' })).rejects.toMatchObject({
      code: 'ALBUM_NAME_EXISTS',
      status: 409,
    });

    // One photo can belong to multiple albums
    const addRes1 = await addAlbumItems(daLat.id, [c1, c3]);
    expect(addRes1.addedCount).toBe(2);
    expect(addRes1.album.itemCount).toBe(2);
    expect(addRes1.album.coverImageUrl).toBeTruthy();

    const addRes2 = await addAlbumItems(ninhBinh.id, [c1]);
    expect(addRes2.album.itemCount).toBe(1);
    expect(addRes2.album.checkinIds).toEqual([c1]);

    const detail = await getAlbum(daLat.id);
    expect(detail.checkins.map((c) => c.id)).toEqual([c1, c3]);

    const renamed = await updateAlbum(daLat.id, { name: 'Đà Lạt 2026' });
    expect(renamed.name).toBe('Đà Lạt 2026');

    const afterRemove = await removeAlbumItem(daLat.id, c1);
    expect(afterRemove.removed).toBe(true);
    expect(afterRemove.album.itemCount).toBe(1);
    expect(afterRemove.album.checkinIds).toEqual([c3]);

    await deleteAlbum(ninhBinh.id);
    const remaining = await listAlbums();
    expect(remaining.map((a) => a.id)).toEqual([daLat.id]);
  });

  it('filters Memories by ?album=<id>, renames/deletes album without deleting photos, and supports multi-select + single-photo album sheet', async () => {
    const preview = seedMockPreviewData();
    const photoCheckins = preview.checkins.filter((c) => c.type === 'photo');
    const firstId = photoCheckins[0]!.id;
    const secondId = photoCheckins[1]!.id;

    const tripAlbum = await createAlbum({ name: 'Hội An phố cổ' });
    await addAlbumItems(tripAlbum.id, [firstId]);

    window.history.replaceState(null, '', `/app/memories?album=${encodeURIComponent(tripAlbum.id)}`);

    const page = renderMemoriesPage();
    document.body.appendChild(page);
    await flushUi();

    // Distinct "Album ảnh" label
    expect(page.querySelector('.p-albums-eyebrow')?.textContent).toContain('Album ảnh');

    // Filtered to the 1 photo in tripAlbum
    const grid = page.querySelector<HTMLElement>('.memory-grid')!;
    expect(grid.querySelectorAll('.memory-tile').length).toBe(1);

    // Active album management bar shows rename & delete
    const deleteBtn = page.querySelector<HTMLButtonElement>('#btn-delete-album');
    expect(deleteBtn).not.toBeNull();
    deleteBtn?.click();

    const confirmDeleteBtn = document.querySelector<HTMLButtonElement>('[data-confirm-delete]');
    expect(confirmDeleteBtn).not.toBeNull();
    confirmDeleteBtn?.click();
    await flushUi();

    // Deleting album never deletes photos: grid restores all 3 photo check-ins
    expect(grid.querySelectorAll('.memory-tile').length).toBe(photoCheckins.length);

    // Multi-select mode -> select 2 photos -> create album inline in sheet
    const selectModeBtn = page.querySelector<HTMLButtonElement>('#memories-select-mode-btn')!;
    selectModeBtn.click();
    expect(selectModeBtn.getAttribute('aria-pressed')).toBe('true');

    const cards = grid.querySelectorAll<HTMLElement>('.memory-item');
    cards[0]?.click();
    cards[1]?.click();

    const stickyCount = page.querySelector('#memories-selected-count')?.textContent;
    expect(stickyCount).toContain('Đã chọn 2 ảnh');

    const bulkAddBtn = page.querySelector<HTMLButtonElement>('#btn-bulk-add-to-album')!;
    expect(bulkAddBtn.disabled).toBe(false);
    bulkAddBtn.click();
    await flushUi();

    const sheet = document.querySelector<HTMLElement>('.p-album-sheet')!;
    expect(sheet).not.toBeNull();
    const newAlbumInput = sheet.querySelector<HTMLInputElement>('input[name="newAlbumName"]')!;
    newAlbumInput.value = 'Phú Quốc nắng vàng';
    sheet.querySelector<HTMLFormElement>('.p-album-inline-form')?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await flushUi();

    const checkedRow = sheet.querySelector<HTMLButtonElement>('.p-album-sheet-row[aria-checked="true"]');
    expect(checkedRow?.textContent).toContain('Phú Quốc nắng vàng');

    sheet.querySelector<HTMLButtonElement>('[data-done-sheet]')?.click();
    await flushUi();
    expect(selectModeBtn.getAttribute('aria-pressed')).toBe('false');

    // Single-photo viewer has "Thêm vào album" button showing checked state & allowing toggle
    const updatedCards = grid.querySelectorAll<HTMLElement>('.memory-item');
    updatedCards[0]?.click();
    const viewerAlbumBtn = document.querySelector<HTMLButtonElement>(
      '.polaroid-modal-backdrop [data-action="open-photo-album-sheet"]',
    );
    expect(viewerAlbumBtn).not.toBeNull();
    viewerAlbumBtn?.click();
    await flushUi();

    const singleSheetRow = document.querySelector<HTMLButtonElement>('.p-album-sheet-row');
    expect(singleSheetRow?.getAttribute('aria-checked')).toBe('true');

    const storedAlbums = await listAlbums();
    expect(storedAlbums[0]?.checkinIds).toEqual(expect.arrayContaining([firstId, secondId]));
  });

  it('replaces native select/date/photoUrl inputs in Love Journey Add & Edit modals and links visited places to Album covers', async () => {
    const preview = seedMockPreviewData();
    const coverCheckin = preview.checkins.find((c) => c.type === 'photo')!;
    const album = await createAlbum({ name: 'Sa Pa săn mây' });
    await addAlbumItems(album.id, [coverCheckin.id]);

    localStorage.setItem(
      PLACES_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'legacy-place',
          name: 'Huế Thương',
          region: 'central',
          latitude: 16.4637,
          longitude: 107.5909,
          status: 'visited',
          visitedDate: '2025-03-10',
          photoUrl: 'https://example.test/legacy-hue.jpg',
        },
      ]),
    );
    localStorage.setItem(MIGRATION_SEED_CLEANUP_KEY, 'true');

    const page = renderLoveJourneyPage();
    document.body.appendChild(page);
    await flushUi();

    // Legacy place still renders its photoUrl cover normally
    expect(page.querySelector<HTMLImageElement>('.journey-place-cover-img')?.src).toBe(
      'https://example.test/legacy-hue.jpg',
    );

    // Open Add Place Modal
    page.querySelector<HTMLButtonElement>('#btn-add-place')?.click();
    await flushUi();

    const addModal = document.querySelector<HTMLElement>('.journey-modal-backdrop')!;
    expect(addModal).not.toBeNull();
    expect(addModal.querySelectorAll('select').length).toBe(0);
    expect(addModal.querySelectorAll('input[type="date"]').length).toBe(0);
    expect(addModal.querySelector('#add-place-photo')).toBeNull();
    expect(addModal.textContent).not.toContain('Link ảnh kỷ niệm');
    expect(addModal.textContent).toContain('Album ảnh (Tùy chọn)');

    // 4 region choice buttons + 2 status choice buttons with aria-pressed
    const regionBtns = addModal.querySelectorAll<HTMLButtonElement>('[data-region-choices] [data-region]');
    expect(regionBtns.length).toBe(4);
    const islandsBtn = Array.from(regionBtns).find((b) => b.dataset.region === 'islands')!;
    islandsBtn.click();
    expect(islandsBtn.getAttribute('aria-pressed')).toBe('true');

    const statusBtns = addModal.querySelectorAll<HTMLButtonElement>('[data-status-choices] [data-status]');
    expect(statusBtns.length).toBe(2);
    const visitedBtn = Array.from(statusBtns).find((b) => b.dataset.status === 'visited')!;
    visitedBtn.click();
    expect(visitedBtn.getAttribute('aria-pressed')).toBe('true');

    // Visited date group becomes visible with createDateField button showing dd/mm/yyyy
    const dateGroup = addModal.querySelector<HTMLElement>('#group-visited-date')!;
    expect(dateGroup.style.display).toBe('flex');
    const dateBtn = dateGroup.querySelector<HTMLButtonElement>('#add-place-date')!;
    expect(dateBtn.textContent).toMatch(/\d{2}\/\d{2}\/\d{4}/);

    // Select existing album "Sa Pa săn mây"
    const sapaOpt = Array.from(
      addModal.querySelectorAll<HTMLButtonElement>('[data-album-options] [data-album-id]'),
    ).find((b) => b.dataset.albumId === album.id)!;
    expect(sapaOpt).toBeTruthy();
    sapaOpt.click();
    expect(sapaOpt.getAttribute('aria-pressed')).toBe('true');

    const nameInput = addModal.querySelector<HTMLInputElement>('#add-place-name')!;
    nameInput.value = 'Đỉnh Fansipan';
    addModal.querySelector<HTMLFormElement>('#add-place-form')?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await flushUi();

    // Selected place detail uses album's coverImageUrl and exposes action chip to open album in Memories
    const coverImg = page.querySelector<HTMLImageElement>('.journey-place-cover-img');
    expect(coverImg?.getAttribute('src')).toBe(coverCheckin.photoUrl);

    const openAlbumChip = page.querySelector<HTMLButtonElement>('#btn-open-place-album');
    expect(openAlbumChip).not.toBeNull();
    openAlbumChip?.click();
    expect(navigate).toHaveBeenCalledWith(`/app/memories?album=${encodeURIComponent(album.id)}`);

    // Open Edit Place Modal & verify zero <select> / <input type="date"> + inline "+ Tạo album mới"
    page.querySelector<HTMLButtonElement>('#btn-edit-place-note')?.click();
    await flushUi();

    const editModal = document.querySelector<HTMLElement>('.journey-modal-backdrop')!;
    expect(editModal.querySelectorAll('select').length).toBe(0);
    expect(editModal.querySelectorAll('input[type="date"]').length).toBe(0);
    expect(editModal.querySelector('#edit-place-photo')).toBeNull();

    editModal.querySelector<HTMLButtonElement>('[data-toggle-inline-album]')?.click();
    const inlineInput = editModal.querySelector<HTMLInputElement>('[data-inline-album-input]')!;
    inlineInput.value = 'Album Mới Tinh';
    editModal.querySelector<HTMLButtonElement>('[data-inline-album-submit]')?.click();
    await flushUi();

    const activeAlbumOpt = editModal.querySelector<HTMLButtonElement>(
      '[data-album-options] .journey-album-opt[aria-pressed="true"]',
    );
    expect(activeAlbumOpt?.textContent).toContain('Album Mới Tinh');
  });

  it('auto-suggests Vietnam landmark line icons on album & place creation and locks manual overrides', async () => {
    localStorage.setItem(MIGRATION_SEED_CLEANUP_KEY, 'true');

    // 1. Empty Love Journey renders Tràng An landmark illustration
    const journeyPage = renderLoveJourneyPage();
    document.body.appendChild(journeyPage);
    await flushUi();

    expect(
      journeyPage.querySelector('.journey-map-empty-state [data-vn-line-id="trang-an"]'),
    ).not.toBeNull();

    // 2. Add Place modal auto-suggests iconId from place name, then honors manual override
    journeyPage.querySelector<HTMLButtonElement>('#btn-add-place')?.click();
    await flushUi();

    const addModal = document.querySelector<HTMLElement>('.journey-modal-backdrop')!;
    const placeNameInput = addModal.querySelector<HTMLInputElement>('#add-place-name')!;

    // Type "Ninh Bình" -> auto-suggests Tràng An ('trang-an') with clean province label (no "mới")
    placeNameInput.value = 'Ninh Bình mùa lúa chín';
    placeNameInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(addModal.querySelector('[data-place-icon-slot] [data-vn-line-id="trang-an"]')).not.toBeNull();
    const pickerSub = addModal.querySelector<HTMLElement>('.c-vn-picker__sub');
    expect(pickerSub?.textContent).toBe('Ninh Bình · Tự gợi ý');
    expect(addModal.textContent).not.toContain('Ninh Bình mới');

    // Expand landmark picker -> shows 16 icons of Ninh Bình & 31 province chips
    addModal.querySelector<HTMLButtonElement>('[data-vn-picker-toggle]')?.click();
    const provinceBtns = addModal.querySelectorAll<HTMLButtonElement>('[data-province-id]');
    expect(provinceBtns.length).toBe(31);
    const gridCells = addModal.querySelectorAll<HTMLButtonElement>('[data-vn-icon-id]');
    expect(gridCells.length).toBe(16);
    expect(gridCells[0]?.getAttribute('aria-label')).not.toContain('mới');

    // Switch province to Hà Nội and manually pick an icon
    const haNoiChip = Array.from(provinceBtns).find((b) => b.dataset.provinceId === 'ha-noi')!;
    haNoiChip.click();
    const haNoiCells = addModal.querySelectorAll<HTMLButtonElement>('[data-vn-icon-id]');
    expect(haNoiCells.length).toBe(16);
    const manualCell = haNoiCells[1]!;
    const manualIconId = manualCell.dataset.vnIconId!;
    manualCell.click();
    expect(manualCell.getAttribute('aria-pressed')).toBe('true');

    // Subsequent typing in place name MUST NOT overwrite manual icon choice
    placeNameInput.value = 'Đà Lạt ngàn hoa';
    placeNameInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(
      addModal.querySelector(`[data-place-icon-slot] [data-vn-line-id="${manualIconId}"]`),
    ).not.toBeNull();

    addModal.querySelector<HTMLFormElement>('#add-place-form')?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await flushUi();

    // Saved place carries manualIconId & renders it on map list item, pin, and detail card
    const storedPlaces = JSON.parse(localStorage.getItem(PLACES_STORAGE_KEY) || '[]');
    expect(storedPlaces[0]?.iconId).toBe(manualIconId);
    expect(
      journeyPage.querySelector(`.journey-place-list-item [data-vn-line-id="${manualIconId}"]`),
    ).not.toBeNull();
    expect(
      journeyPage.querySelector(`.journey-place-detail-card [data-vn-line-id="${manualIconId}"]`),
    ).not.toBeNull();

    journeyPage.remove();
    document.body.innerHTML = '';

    // 3. Album creation auto-suggests iconId ('trang-an') and renders on album chip & sheet fallback
    const memPage = renderMemoriesPage();
    document.body.appendChild(memPage);
    await flushUi();

    memPage.querySelector<HTMLButtonElement>('#btn-create-album')?.click();
    await flushUi();

    const createSheet = document.querySelector<HTMLElement>('.p-album-sheet')!;
    const albumInput = createSheet.querySelector<HTMLInputElement>('input[name="albumName"]')!;
    albumInput.value = 'Kỷ niệm Ninh Bình';
    albumInput.dispatchEvent(new Event('input', { bubbles: true }));

    expect(
      createSheet.querySelector('[data-album-icon-slot] [data-vn-line-id="trang-an"]'),
    ).not.toBeNull();

    createSheet.querySelector<HTMLFormElement>('.p-album-create-form')?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await flushUi();

    const albums = await listAlbums();
    expect(albums[0]?.iconId).toBe('trang-an');

    // Chip in filter bar renders the landmark line icon (album has no cover photo yet)
    expect(memPage.querySelector('.p-album-chip [data-vn-line-id="trang-an"]')).not.toBeNull();

    // Manual icon override in Rename/Edit Album sheet
    memPage.querySelector<HTMLButtonElement>('#btn-rename-album')?.click();
    await flushUi();

    const editSheet = document.querySelector<HTMLElement>('.p-album-sheet')!;
    editSheet.querySelector<HTMLButtonElement>('[data-vn-picker-toggle]')?.click();
    const secondIconBtn = editSheet.querySelectorAll<HTMLButtonElement>('[data-vn-icon-id]')[2]!;
    const overriddenAlbumIconId = secondIconBtn.dataset.vnIconId!;
    secondIconBtn.click();

    editSheet.querySelector<HTMLFormElement>('.p-album-rename-form')?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await flushUi();

    const updatedAlbums = await listAlbums();
    expect(updatedAlbums[0]?.iconId).toBe(overriddenAlbumIconId);
    expect(
      memPage.querySelector(`.p-album-chip [data-vn-line-id="${overriddenAlbumIconId}"]`),
    ).not.toBeNull();
  });
});
