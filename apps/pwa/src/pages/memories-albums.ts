import '../styles/20-pages/memories-albums.css';
import '../styles/20-pages/recap-archive.css';
import {
  addAlbumItems,
  createAlbum,
  deleteAlbum,
  listAlbums,
  removeAlbumItem,
  updateAlbum,
  type AlbumDto,
} from '../api/albums';
import type { SavedYearlyRecapItem } from '../api/recap';
import { showToast } from '../components/toast';
import { suggestLineIconForName } from '../data/vn-assets';
import { navigate } from '../router';
import { triggerHaptic } from '../ui/haptics';
import { iconMarkup } from '../ui/icons/icons';
import { createVnLineIcon } from '../ui/vn-icon';
import { createVnLinePicker } from '../ui/vn-line-picker';
import {
  getCachedSavedYearlyRecaps,
  syncSavedYearlyRecaps,
  YEARLY_RECAP_SAVED_EVENT,
} from '../utils/yearly-recap';

function escapeHtml(value: string | undefined | null): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function readAlbumIdFromSearch(search: string = window.location.search): string {
  try {
    const params = new URLSearchParams(search);
    return (params.get('album') ?? '').trim();
  } catch {
    return '';
  }
}

export function syncAlbumQueryParam(albumId: string): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    const clean = albumId.trim();
    if (clean) {
      url.searchParams.set('album', clean);
    } else {
      url.searchParams.delete('album');
    }
    const nextRel = `${url.pathname}${url.search}${url.hash}`;
    const currentRel = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextRel !== currentRel) {
      window.history.replaceState(window.history.state, '', nextRel);
    }
  } catch {
    // Ignore URL errors in non-browser environments.
  }
}

function mountAlbumSheet(buildContent: (close: () => void) => HTMLElement): {
  backdrop: HTMLElement;
  close: () => void;
} {
  const backdrop = document.createElement('div');
  backdrop.className = 'p-album-sheet-backdrop';

  let closed = false;
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      close();
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKeyDown, true);
    backdrop.remove();
  };

  const sheet = buildContent(close);
  backdrop.appendChild(sheet);

  backdrop.addEventListener('click', (event) => {
    event.stopPropagation();
    if (event.target === backdrop) {
      close();
    }
  });

  window.addEventListener('keydown', onKeyDown, true);
  document.body.appendChild(backdrop);
  return { backdrop, close };
}

export interface CreateAlbumSheetOptions {
  initialName?: string;
  onCreated?: (album: AlbumDto) => void;
}

export function openCreateAlbumSheet(options: CreateAlbumSheetOptions = {}): { close: () => void } {
  const { close } = mountAlbumSheet((closeSheet) => {
    const sheet = document.createElement('div');
    sheet.className = 'p-album-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Tạo Album ảnh mới');

    sheet.innerHTML = `
      <div class="p-album-sheet__header">
        <h3 class="p-album-sheet__title">Tạo Album ảnh mới</h3>
        <button type="button" class="c-icon-btn" data-close-sheet aria-label="Đóng">${iconMarkup('close', { size: 16 })}</button>
      </div>
      <form class="p-album-create-form" style="display:flex;flex-direction:column;gap:10px;">
        <input
          type="text"
          name="albumName"
          class="p-album-inline-input"
          maxlength="40"
          required
          aria-label="Tên album ảnh"
          placeholder="Ví dụ: Đà Lạt sương mù, Ninh Bình..."
          autocomplete="off"
        />
        <div data-album-icon-slot></div>
        <p class="p-album-sheet__error" hidden></p>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="c-btn c-btn--ghost c-btn--sm c-btn--pill" data-cancel-sheet>Hủy</button>
          <button type="submit" class="c-btn c-btn--primary c-btn--sm c-btn--pill" data-submit-create>Tạo album</button>
        </div>
      </form>
    `;

    const input = sheet.querySelector<HTMLInputElement>('input[name="albumName"]')!;
    const iconSlot = sheet.querySelector<HTMLElement>('[data-album-icon-slot]')!;
    const errorEl = sheet.querySelector<HTMLElement>('.p-album-sheet__error')!;
    const submitBtn = sheet.querySelector<HTMLButtonElement>('[data-submit-create]')!;
    if (options.initialName) input.value = options.initialName;

    const iconPicker = createVnLinePicker({
      value: null,
      initialName: options.initialName,
      fallbackIcon: 'polaroid',
    });
    iconSlot.appendChild(iconPicker.element);

    input.addEventListener('input', () => {
      iconPicker.syncFromName(input.value.trim());
    });

    sheet.querySelector('[data-close-sheet]')?.addEventListener('click', closeSheet);
    sheet.querySelector('[data-cancel-sheet]')?.addEventListener('click', closeSheet);

    let saving = false;
    sheet.querySelector<HTMLFormElement>('.p-album-create-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name || saving) return;
      saving = true;
      submitBtn.disabled = true;
      errorEl.hidden = true;
      try {
        const created = await createAlbum({ name, iconId: iconPicker.getValue() });
        triggerHaptic('confirm');
        showToast(`Đã tạo album "${created.name}"`, 'success');
        options.onCreated?.(created);
        closeSheet();
      } catch (err) {
        errorEl.textContent = (err as Error).message || 'Không thể tạo album lúc này.';
        errorEl.hidden = false;
      } finally {
        saving = false;
        submitBtn.disabled = false;
      }
    });

    setTimeout(() => input.focus(), 40);
    return sheet;
  });

  return { close };
}

export function openRenameAlbumSheet(
  album: AlbumDto,
  options: { onUpdated?: (updated: AlbumDto) => void } = {},
): { close: () => void } {
  const { close } = mountAlbumSheet((closeSheet) => {
    const sheet = document.createElement('div');
    sheet.className = 'p-album-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Đổi tên Album ảnh');

    sheet.innerHTML = `
      <div class="p-album-sheet__header">
        <h3 class="p-album-sheet__title">Đổi tên Album ảnh</h3>
        <button type="button" class="c-icon-btn" data-close-sheet aria-label="Đóng">${iconMarkup('close', { size: 16 })}</button>
      </div>
      <form class="p-album-rename-form" style="display:flex;flex-direction:column;gap:10px;">
        <input
          type="text"
          name="albumName"
          class="p-album-inline-input"
          maxlength="40"
          required
          aria-label="Tên album mới"
          autocomplete="off"
        />
        <div data-album-icon-slot></div>
        <p class="p-album-sheet__error" hidden></p>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="c-btn c-btn--ghost c-btn--sm c-btn--pill" data-cancel-sheet>Hủy</button>
          <button type="submit" class="c-btn c-btn--primary c-btn--sm c-btn--pill" data-submit-rename>Lưu thay đổi</button>
        </div>
      </form>
    `;

    const input = sheet.querySelector<HTMLInputElement>('input[name="albumName"]')!;
    const iconSlot = sheet.querySelector<HTMLElement>('[data-album-icon-slot]')!;
    const errorEl = sheet.querySelector<HTMLElement>('.p-album-sheet__error')!;
    const submitBtn = sheet.querySelector<HTMLButtonElement>('[data-submit-rename]')!;
    input.value = album.name;

    const iconPicker = createVnLinePicker({
      value: album.iconId,
      initialName: album.name,
      fallbackIcon: 'polaroid',
    });
    iconSlot.appendChild(iconPicker.element);

    input.addEventListener('input', () => {
      iconPicker.syncFromName(input.value.trim());
    });

    sheet.querySelector('[data-close-sheet]')?.addEventListener('click', closeSheet);
    sheet.querySelector('[data-cancel-sheet]')?.addEventListener('click', closeSheet);

    let saving = false;
    sheet.querySelector<HTMLFormElement>('.p-album-rename-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      const nextIconId = iconPicker.getValue();
      if (!name || saving) return;
      if (name === album.name && nextIconId === (album.iconId ?? null)) {
        closeSheet();
        return;
      }
      saving = true;
      submitBtn.disabled = true;
      errorEl.hidden = true;
      try {
        const updated = await updateAlbum(album.id, { name, iconId: nextIconId });
        triggerHaptic('confirm');
        showToast(`Đã cập nhật album "${updated.name}"`, 'success');
        options.onUpdated?.(updated);
        closeSheet();
      } catch (err) {
        errorEl.textContent = (err as Error).message || 'Không đổi tên được album.';
        errorEl.hidden = false;
      } finally {
        saving = false;
        submitBtn.disabled = false;
      }
    });

    setTimeout(() => input.focus(), 40);
    return sheet;
  });

  return { close };
}

export function openDeleteAlbumConfirmSheet(
  album: AlbumDto,
  options: { onDeleted?: (deletedId: string) => void } = {},
): { close: () => void } {
  const { close } = mountAlbumSheet((closeSheet) => {
    const sheet = document.createElement('div');
    sheet.className = 'p-album-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Xóa Album ảnh');

    sheet.innerHTML = `
      <div class="p-album-sheet__header">
        <h3 class="p-album-sheet__title">Xóa album "${escapeHtml(album.name)}"?</h3>
        <button type="button" class="c-icon-btn" data-close-sheet aria-label="Đóng">${iconMarkup('close', { size: 16 })}</button>
      </div>
      <p style="font-size:13px;color:var(--text-secondary);line-height:1.45;margin:0;">
        Xóa album chỉ gỡ nhóm phân loại này. Toàn bộ ảnh kỷ niệm gốc của hai đứa vẫn được giữ nguyên trong Kỷ niệm.
      </p>
      <p class="p-album-sheet__error" hidden></p>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="c-btn c-btn--ghost c-btn--sm c-btn--pill" data-cancel-sheet>Giữ lại</button>
        <button type="button" class="c-btn c-btn--primary c-btn--sm c-btn--pill" data-confirm-delete>Xóa album</button>
      </div>
    `;

    const errorEl = sheet.querySelector<HTMLElement>('.p-album-sheet__error')!;
    const confirmBtn = sheet.querySelector<HTMLButtonElement>('[data-confirm-delete]')!;

    sheet.querySelector('[data-close-sheet]')?.addEventListener('click', closeSheet);
    sheet.querySelector('[data-cancel-sheet]')?.addEventListener('click', closeSheet);

    let deleting = false;
    confirmBtn.addEventListener('click', async () => {
      if (deleting) return;
      deleting = true;
      confirmBtn.disabled = true;
      errorEl.hidden = true;
      try {
        await deleteAlbum(album.id);
        triggerHaptic('confirm');
        showToast(`Đã xóa album "${album.name}" (ảnh vẫn giữ nguyên)`, 'info');
        options.onDeleted?.(album.id);
        closeSheet();
      } catch (err) {
        errorEl.textContent = (err as Error).message || 'Không thể xóa album lúc này.';
        errorEl.hidden = false;
        deleting = false;
        confirmBtn.disabled = false;
      }
    });

    return sheet;
  });

  return { close };
}

export interface AlbumPickerSheetOptions {
  checkinIds: string[];
  albums: AlbumDto[];
  onAlbumsChanged?: (albums: AlbumDto[]) => void;
  onDone?: () => void;
}

export function openAlbumPickerSheet(options: AlbumPickerSheetOptions): { close: () => void } {
  const checkinIds = Array.from(new Set(options.checkinIds.map((id) => id.trim()).filter(Boolean)));
  let workingAlbums = [...options.albums];

  const { close } = mountAlbumSheet((closeSheet) => {
    const sheet = document.createElement('div');
    sheet.className = 'p-album-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Thêm vào Album ảnh');

    const titleText =
      checkinIds.length > 1 ? `Thêm ${checkinIds.length} ảnh vào Album ảnh` : 'Thêm vào Album ảnh';

    sheet.innerHTML = `
      <div class="p-album-sheet__header">
        <h3 class="p-album-sheet__title">${escapeHtml(titleText)}</h3>
        <button type="button" class="c-icon-btn" data-close-sheet aria-label="Đóng">${iconMarkup('close', { size: 16 })}</button>
      </div>
      <div class="p-album-sheet__list" role="group" aria-label="Danh sách Album ảnh"></div>
      <form class="p-album-inline-form" autocomplete="off">
        <input
          type="text"
          name="newAlbumName"
          class="p-album-inline-input"
          maxlength="40"
          aria-label="Tên album mới"
          placeholder="+ Tạo album mới và thêm ngay..."
        />
        <button type="submit" class="c-btn c-btn--secondary c-btn--sm c-btn--pill" data-create-and-add>Tạo</button>
      </form>
      <p class="p-album-sheet__error" hidden></p>
      <div style="display:flex;justify-content:flex-end;">
        <button type="button" class="c-btn c-btn--primary c-btn--sm c-btn--pill" data-done-sheet>Xong</button>
      </div>
    `;

    const listEl = sheet.querySelector<HTMLElement>('.p-album-sheet__list')!;
    const errorEl = sheet.querySelector<HTMLElement>('.p-album-sheet__error')!;
    const inlineForm = sheet.querySelector<HTMLFormElement>('.p-album-inline-form')!;
    const inlineInput = inlineForm.querySelector<HTMLInputElement>('input[name="newAlbumName"]')!;
    const inlineBtn = inlineForm.querySelector<HTMLButtonElement>('[data-create-and-add]')!;

    const upsertAlbumInList = (updated: AlbumDto) => {
      const idx = workingAlbums.findIndex((a) => a.id === updated.id);
      if (idx >= 0) {
        workingAlbums[idx] = updated;
      } else {
        workingAlbums = [updated, ...workingAlbums];
      }
      options.onAlbumsChanged?.([...workingAlbums]);
    };

    const isAlbumChecked = (album: AlbumDto): boolean => {
      if (checkinIds.length === 0) return false;
      const set = new Set(album.checkinIds ?? []);
      return checkinIds.every((id) => set.has(id));
    };

    let busyAlbumId: string | null = null;

    const renderList = () => {
      listEl.replaceChildren();
      if (workingAlbums.length === 0) {
        const empty = document.createElement('p');
        empty.style.cssText = 'font-size:12.5px;color:var(--text-secondary);text-align:center;padding:12px 0;margin:0;';
        empty.textContent = 'Chưa có album nào. Nhập tên bên dưới để tạo album đầu tiên nhé!';
        listEl.appendChild(empty);
        return;
      }

      workingAlbums.forEach((album) => {
        const checked = isAlbumChecked(album);
        const row = document.createElement('button');
        row.type = 'button';
        row.className = `p-album-sheet-row${checked ? ' is-checked' : ''}`;
        row.setAttribute('role', 'checkbox');
        row.setAttribute('aria-checked', checked ? 'true' : 'false');
        row.dataset.albumId = album.id;
        row.disabled = busyAlbumId === album.id;

        const coverHtml = album.coverImageUrl
          ? `<img class="p-album-sheet-row__cover" src="${escapeHtml(album.coverImageUrl)}" alt="Ảnh bìa ${escapeHtml(album.name)}" />`
          : `<span class="p-album-sheet-row__cover" aria-hidden="true">${createVnLineIcon(album.iconId, { size: 20, fallbackIcon: 'polaroid' }).outerHTML}</span>`;
        const inlineLandmarkHtml =
          album.coverImageUrl && album.iconId
            ? createVnLineIcon(album.iconId, { size: 15, fallbackIcon: 'polaroid' }).outerHTML
            : '';

        row.innerHTML = `
          <span class="p-album-sheet-row__left">
            ${coverHtml}
            <span style="min-width:0;display:flex;flex-direction:column;gap:1px;">
              <strong style="font-size:13.5px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${inlineLandmarkHtml}<span>${escapeHtml(album.name)}</span></strong>
              <small style="font-size:11px;color:var(--text-secondary);">${album.itemCount} ảnh</small>
            </span>
          </span>
          <span class="p-album-sheet-row__check" aria-hidden="true">${iconMarkup('check', { size: 16 })}</span>
        `;

        row.addEventListener('click', async () => {
          if (busyAlbumId) return;
          busyAlbumId = album.id;
          errorEl.hidden = true;
          renderList();
          try {
            if (checked) {
              let latest = album;
              for (const cid of checkinIds) {
                const res = await removeAlbumItem(album.id, cid);
                latest = res.album;
              }
              upsertAlbumInList(latest);
              triggerHaptic('tap');
              showToast(`Đã gỡ khỏi "${album.name}"`, 'info');
            } else {
              const res = await addAlbumItems(album.id, checkinIds);
              upsertAlbumInList(res.album);
              triggerHaptic('confirm');
              showToast(`Đã lưu vào "${album.name}"`, 'success');
            }
          } catch (err) {
            errorEl.textContent = (err as Error).message || 'Không thể cập nhật album.';
            errorEl.hidden = false;
          } finally {
            busyAlbumId = null;
            renderList();
          }
        });

        listEl.appendChild(row);
      });
    };

    renderList();

    // Refresh albums from API in case new albums were added on another screen
    void listAlbums()
      .then((fresh) => {
        workingAlbums = fresh;
        options.onAlbumsChanged?.([...workingAlbums]);
        renderList();
      })
      .catch(() => {});

    let creating = false;
    inlineForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = inlineInput.value.trim();
      if (!name || creating) return;
      creating = true;
      inlineBtn.disabled = true;
      errorEl.hidden = true;
      try {
        const suggestedIcon = suggestLineIconForName(name)?.iconId ?? null;
        const created = await createAlbum({ name, iconId: suggestedIcon });
        let hydrated = created;
        if (checkinIds.length > 0) {
          const added = await addAlbumItems(created.id, checkinIds);
          hydrated = added.album;
        }
        inlineInput.value = '';
        upsertAlbumInList(hydrated);
        triggerHaptic('confirm');
        showToast(
          checkinIds.length > 0
            ? `Đã tạo "${hydrated.name}" và thêm ảnh`
            : `Đã tạo album "${hydrated.name}"`,
          'success',
        );
        renderList();
      } catch (err) {
        errorEl.textContent = (err as Error).message || 'Không tạo được album mới.';
        errorEl.hidden = false;
      } finally {
        creating = false;
        inlineBtn.disabled = false;
      }
    });

    const finish = () => {
      closeSheet();
      options.onDone?.();
    };
    sheet.querySelector('[data-close-sheet]')?.addEventListener('click', finish);
    sheet.querySelector('[data-done-sheet]')?.addEventListener('click', finish);

    return sheet;
  });

  return { close };
}

export interface MemoriesAlbumsControllerOptions {
  rootEl: HTMLElement;
  initialAlbumId?: string;
  onAlbumFilterChange: (albumId: string, album: AlbumDto | undefined) => void;
  onMultiSelectChange: (active: boolean, selectedIds: Set<string>) => void;
  onAlbumsUpdated?: (albums: AlbumDto[]) => void;
}

export interface MemoriesAlbumsController {
  sectionEl: HTMLElement;
  stickyBarEl: HTMLElement;
  getAlbums: () => AlbumDto[];
  setAlbums: (albums: AlbumDto[]) => void;
  reloadAlbums: () => Promise<AlbumDto[]>;
  reloadSavedRecaps: (openIfRequested?: boolean) => Promise<SavedYearlyRecapItem[]>;
  getSelectedAlbumId: () => string;
  getSelectedAlbum: () => AlbumDto | undefined;
  selectAlbum: (albumId: string, options?: { syncUrl?: boolean; silent?: boolean }) => void;
  isMultiSelectActive: () => boolean;
  setMultiSelectActive: (active: boolean) => void;
  isCheckinSelected: (checkinId: string) => boolean;
  toggleCheckinSelection: (checkinId: string) => boolean;
  getSelectedCheckinIds: () => string[];
  openPhotoAlbumSheet: (checkinId: string) => void;
  destroy: () => void;
}

function shouldOpenRecapFromSearch(search: string = window.location.search): boolean {
  try {
    return new URLSearchParams(search).get('recap') === 'open';
  } catch {
    return false;
  }
}

export function createMemoriesAlbumsController(
  options: MemoriesAlbumsControllerOptions,
): MemoriesAlbumsController {
  let albums: AlbumDto[] = [];
  let savedRecaps: SavedYearlyRecapItem[] = getCachedSavedYearlyRecaps();
  let recapShelfOpen = shouldOpenRecapFromSearch() && savedRecaps.length > 0;
  let selectedAlbumId = (options.initialAlbumId ?? '').trim();
  let multiSelectActive = false;
  const selectedCheckinIds = new Set<string>();

  const sectionEl = document.createElement('section');
  sectionEl.className = 'p-albums-section';
  sectionEl.setAttribute('aria-label', 'Album ảnh');

  const topRow = document.createElement('div');
  topRow.className = 'p-albums-top-row';
  topRow.innerHTML = `
    <span class="p-albums-eyebrow">${iconMarkup('gallery', { size: 16 })}<span>Album ảnh</span></span>
    <button type="button" class="p-albums-select-toggle" id="memories-select-mode-btn" aria-pressed="false">
      ${iconMarkup('check', { size: 16 })}<span>Chọn ảnh</span>
    </button>
  `;

  const chipBar = document.createElement('div');
  chipBar.className = 'p-albums-chip-bar';
  chipBar.setAttribute('role', 'group');
  chipBar.setAttribute('aria-label', 'Lọc kỷ niệm theo Album ảnh');

  const activeBarHolder = document.createElement('div');

  sectionEl.append(topRow, chipBar, activeBarHolder);

  const stickyBarEl = document.createElement('div');
  stickyBarEl.className = 'p-albums-sticky-bar';
  stickyBarEl.setAttribute('role', 'region');
  stickyBarEl.setAttribute('aria-label', 'Thao tác chọn nhiều ảnh');
  stickyBarEl.hidden = true;
  stickyBarEl.innerHTML = `
    <span class="p-albums-sticky-bar__count" id="memories-selected-count">Chạm vào ảnh để chọn</span>
    <div class="p-albums-sticky-bar__actions">
      <button type="button" class="c-btn c-btn--ghost c-btn--sm c-btn--pill" id="btn-cancel-multi-select">Hủy</button>
      <button type="button" class="c-btn c-btn--primary c-btn--sm c-btn--pill" id="btn-bulk-add-to-album" disabled>
        Thêm vào album
      </button>
    </div>
  `;

  const selectToggleBtn = topRow.querySelector<HTMLButtonElement>('#memories-select-mode-btn')!;
  const stickyCountEl = stickyBarEl.querySelector<HTMLElement>('#memories-selected-count')!;
  const cancelSelectBtn = stickyBarEl.querySelector<HTMLButtonElement>('#btn-cancel-multi-select')!;
  const bulkAddBtn = stickyBarEl.querySelector<HTMLButtonElement>('#btn-bulk-add-to-album')!;

  function getSelectedAlbum(): AlbumDto | undefined {
    if (!selectedAlbumId) return undefined;
    return albums.find((a) => a.id === selectedAlbumId);
  }

  function renderStickyBar(): void {
    stickyBarEl.hidden = !multiSelectActive;
    const count = selectedCheckinIds.size;
    stickyCountEl.textContent = count > 0 ? `Đã chọn ${count} ảnh` : 'Chạm vào ảnh để chọn';
    bulkAddBtn.disabled = count === 0;
    selectToggleBtn.setAttribute('aria-pressed', multiSelectActive ? 'true' : 'false');
    selectToggleBtn.innerHTML = multiSelectActive
      ? `${iconMarkup('close', { size: 16 })}<span>Xong</span>`
      : `${iconMarkup('check', { size: 16 })}<span>Chọn ảnh</span>`;
    options.rootEl.classList.toggle('is-selecting', multiSelectActive);
  }

  function renderChipsAndActiveBar(): void {
    chipBar.replaceChildren();

    const allChip = document.createElement('button');
    allChip.type = 'button';
    const isAllActive = !selectedAlbumId;
    allChip.className = `p-album-chip${isAllActive ? ' is-active' : ''}`;
    allChip.dataset.albumId = '';
    allChip.setAttribute('aria-pressed', isAllActive ? 'true' : 'false');
    allChip.innerHTML = '<span>Tất cả</span>';
    allChip.addEventListener('click', () => {
      selectAlbum('');
    });
    chipBar.appendChild(allChip);

    albums.forEach((album) => {
      const active = selectedAlbumId === album.id;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `p-album-chip${active ? ' is-active' : ''}`;
      chip.dataset.albumId = album.id;
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');

      const thumbHtml = album.coverImageUrl
        ? `<img class="p-album-chip__thumb" src="${escapeHtml(album.coverImageUrl)}" alt="" />${
            album.iconId
              ? createVnLineIcon(album.iconId, { size: 15, fallbackIcon: 'polaroid' }).outerHTML
              : ''
          }`
        : createVnLineIcon(album.iconId, { size: 16, fallbackIcon: 'polaroid' }).outerHTML;

      chip.innerHTML = `
        ${thumbHtml}
        <span class="p-album-chip__name">${escapeHtml(album.name)}</span>
        <span class="p-album-chip__count">${album.itemCount}</span>
      `;
      chip.addEventListener('click', () => {
        selectAlbum(active ? '' : album.id);
      });
      chipBar.appendChild(chip);
    });

    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.id = 'btn-create-album';
    createBtn.className = 'p-album-chip p-album-chip--create';
    createBtn.textContent = '+ Tạo album';
    createBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      openCreateAlbumSheet({
        onCreated: (created) => {
          albums = [created, ...albums.filter((a) => a.id !== created.id)];
          options.onAlbumsUpdated?.([...albums]);
          selectAlbum(created.id);
        },
      });
    });
    chipBar.appendChild(createBtn);

    // Saved Yearly Recaps ("Recap" -> "Recap 20xx") right beside "+ Tạo album"
    if (savedRecaps.length > 0) {
      const recapChip = document.createElement('button');
      recapChip.type = 'button';
      recapChip.id = 'btn-memories-recap';
      recapChip.className = `p-album-chip p-album-chip--recap${recapShelfOpen ? ' is-active' : ''}`;
      recapChip.setAttribute('aria-pressed', recapShelfOpen ? 'true' : 'false');
      recapChip.setAttribute('aria-expanded', recapShelfOpen ? 'true' : 'false');
      const badgeText = savedRecaps.length === 1 ? savedRecaps[0]!.year : String(savedRecaps.length);
      recapChip.innerHTML = `
        ${iconMarkup('sparkle', { size: 16 })}
        <span class="p-album-chip__name">Recap</span>
        <span class="p-album-chip__count">${escapeHtml(badgeText)}</span>
      `;
      recapChip.addEventListener('click', () => {
        triggerHaptic('select');
        recapShelfOpen = !recapShelfOpen;
        renderChipsAndActiveBar();
      });
      chipBar.appendChild(recapChip);
    }

    activeBarHolder.replaceChildren();
    if (recapShelfOpen && savedRecaps.length > 0) {
      const panel = document.createElement('div');
      panel.className = 'p-recap-archive-panel';
      panel.setAttribute('role', 'region');
      panel.setAttribute('aria-label', 'Mục Recap đã lưu');
      panel.innerHTML = `
        <div class="p-recap-archive-panel__head">
          <span class="p-recap-archive-panel__title">
            ${iconMarkup('sparkle', { size: 16 })}
            <span>Recap</span>
          </span>
          <span class="p-recap-archive-panel__sub">${savedRecaps.length} ấn phẩm năm đã lưu</span>
        </div>
        <div class="p-recap-archive-list"></div>
      `;
      const listEl = panel.querySelector<HTMLElement>('.p-recap-archive-list')!;
      for (const item of savedRecaps) {
        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = 'p-recap-archive-item';
        rowBtn.dataset.recapYear = item.year;
        const summaryParts: string[] = [];
        if (item.awardTitle) summaryParts.push(item.awardTitle);
        else summaryParts.push('Check-in-Love Recap 1 năm qua');
        if (typeof item.totalCheckins === 'number' && item.totalCheckins > 0) {
          summaryParts.push(`${item.totalCheckins} khoảnh khắc`);
        }
        rowBtn.innerHTML = `
          <span class="p-recap-archive-item__lead">
            <span class="p-recap-archive-item__icon" aria-hidden="true">${escapeHtml(item.awardEmoji || '✨')}</span>
            <span class="p-recap-archive-item__copy">
              <strong>Recap ${escapeHtml(item.year)}</strong>
              <span>${escapeHtml(summaryParts.join(' · '))}</span>
            </span>
          </span>
          <span class="p-recap-archive-item__cta">Xem lại →</span>
        `;
        rowBtn.addEventListener('click', () => {
          triggerHaptic('tap');
          navigate(`/app/recap?period=${encodeURIComponent(item.year)}`);
        });
        listEl.appendChild(rowBtn);
      }
      activeBarHolder.appendChild(panel);
    }

    const activeAlbum = getSelectedAlbum();
    if (activeAlbum) {
      const bar = document.createElement('div');
      bar.className = 'p-album-active-bar';
      const activeIconHtml = createVnLineIcon(activeAlbum.iconId, {
        size: 18,
        fallbackIcon: 'polaroid',
      }).outerHTML;
      bar.innerHTML = `
        <div class="p-album-active-bar__info">
          <span class="p-album-active-bar__heading">
            ${activeIconHtml}
            <span class="p-album-active-bar__title">${escapeHtml(activeAlbum.name)}</span>
          </span>
          <span class="p-album-active-bar__meta">${activeAlbum.itemCount} ảnh trong album</span>
        </div>
        <div class="p-album-active-bar__actions">
          <button type="button" class="p-album-action-btn" id="btn-rename-album" aria-label="Đổi tên album ${escapeHtml(activeAlbum.name)}">
            ${iconMarkup('edit', { size: 16 })}<span>Đổi tên</span>
          </button>
          <button type="button" class="p-album-action-btn p-album-action-btn--danger" id="btn-delete-album" aria-label="Xóa album ${escapeHtml(activeAlbum.name)}">
            ${iconMarkup('delete', { size: 16 })}<span>Xóa album</span>
          </button>
        </div>
      `;

      bar.querySelector('#btn-rename-album')?.addEventListener('click', () => {
        openRenameAlbumSheet(activeAlbum, {
          onUpdated: (updated) => {
            albums = albums.map((a) => (a.id === updated.id ? updated : a));
            options.onAlbumsUpdated?.([...albums]);
            renderChipsAndActiveBar();
            options.onAlbumFilterChange(selectedAlbumId, getSelectedAlbum());
          },
        });
      });

      bar.querySelector('#btn-delete-album')?.addEventListener('click', () => {
        openDeleteAlbumConfirmSheet(activeAlbum, {
          onDeleted: (deletedId) => {
            albums = albums.filter((a) => a.id !== deletedId);
            options.onAlbumsUpdated?.([...albums]);
            selectAlbum('');
          },
        });
      });

      activeBarHolder.appendChild(bar);
    }
  }

  function selectAlbum(
    nextAlbumId: string,
    opts: { syncUrl?: boolean; silent?: boolean } = {},
  ): void {
    const clean = nextAlbumId.trim();
    selectedAlbumId = clean;
    if (opts.syncUrl !== false) {
      syncAlbumQueryParam(clean);
    }
    renderChipsAndActiveBar();
    if (!opts.silent) {
      triggerHaptic('select');
      options.onAlbumFilterChange(selectedAlbumId, getSelectedAlbum());
    }
  }

  function setMultiSelectActive(active: boolean): void {
    multiSelectActive = active;
    if (!active) {
      selectedCheckinIds.clear();
    }
    renderStickyBar();
    options.onMultiSelectChange(multiSelectActive, new Set(selectedCheckinIds));
  }

  function toggleCheckinSelection(checkinId: string): boolean {
    if (!multiSelectActive) {
      multiSelectActive = true;
    }
    if (selectedCheckinIds.has(checkinId)) {
      selectedCheckinIds.delete(checkinId);
    } else {
      selectedCheckinIds.add(checkinId);
    }
    triggerHaptic('tap');
    renderStickyBar();
    options.onMultiSelectChange(multiSelectActive, new Set(selectedCheckinIds));
    return selectedCheckinIds.has(checkinId);
  }

  function setAlbums(nextAlbums: AlbumDto[]): void {
    albums = [...nextAlbums];
    if (selectedAlbumId && !albums.some((a) => a.id === selectedAlbumId)) {
      selectedAlbumId = '';
      syncAlbumQueryParam('');
    }
    renderChipsAndActiveBar();
    options.onAlbumsUpdated?.([...albums]);
  }

  async function reloadAlbums(): Promise<AlbumDto[]> {
    try {
      const fresh = await listAlbums();
      const prevSelected = selectedAlbumId;
      albums = fresh;
      if (selectedAlbumId && !albums.some((a) => a.id === selectedAlbumId)) {
        selectedAlbumId = '';
        syncAlbumQueryParam('');
      }
      renderChipsAndActiveBar();
      options.onAlbumsUpdated?.([...albums]);
      if (prevSelected || selectedAlbumId !== prevSelected) {
        options.onAlbumFilterChange(selectedAlbumId, getSelectedAlbum());
      }
      return albums;
    } catch {
      return albums;
    }
  }

  function openPhotoAlbumSheet(checkinId: string): void {
    openAlbumPickerSheet({
      checkinIds: [checkinId],
      albums,
      onAlbumsChanged: (next) => {
        albums = next;
        renderChipsAndActiveBar();
        options.onAlbumsUpdated?.([...albums]);
        if (selectedAlbumId) {
          options.onAlbumFilterChange(selectedAlbumId, getSelectedAlbum());
        }
      },
    });
  }

  selectToggleBtn.addEventListener('click', () => {
    triggerHaptic('tap');
    setMultiSelectActive(!multiSelectActive);
  });

  cancelSelectBtn.addEventListener('click', () => {
    triggerHaptic('tap');
    setMultiSelectActive(false);
  });

  bulkAddBtn.addEventListener('click', () => {
    const ids = [...selectedCheckinIds];
    if (ids.length === 0) return;
    triggerHaptic('tap');
    openAlbumPickerSheet({
      checkinIds: ids,
      albums,
      onAlbumsChanged: (next) => {
        albums = next;
        renderChipsAndActiveBar();
        options.onAlbumsUpdated?.([...albums]);
        if (selectedAlbumId) {
          options.onAlbumFilterChange(selectedAlbumId, getSelectedAlbum());
        }
      },
      onDone: () => {
        setMultiSelectActive(false);
      },
    });
  });

  async function reloadSavedRecaps(openIfRequested = false): Promise<SavedYearlyRecapItem[]> {
    const cached = getCachedSavedYearlyRecaps();
    savedRecaps = cached;
    if (openIfRequested && shouldOpenRecapFromSearch() && savedRecaps.length > 0) {
      recapShelfOpen = true;
    }
    if (savedRecaps.length === 0) recapShelfOpen = false;
    renderChipsAndActiveBar();

    try {
      const synced = await syncSavedYearlyRecaps();
      savedRecaps = synced;
      if (openIfRequested && shouldOpenRecapFromSearch() && savedRecaps.length > 0) {
        recapShelfOpen = true;
      }
      if (savedRecaps.length === 0) recapShelfOpen = false;
      renderChipsAndActiveBar();
      return savedRecaps;
    } catch {
      return savedRecaps;
    }
  }

  const onRealtime = (event: Event) => {
    const detail = (event as CustomEvent).detail;
    if (detail?.type === 'albums.updated') {
      void reloadAlbums();
    }
  };
  const onYearlyRecapSaved = () => {
    savedRecaps = getCachedSavedYearlyRecaps();
    renderChipsAndActiveBar();
  };
  window.addEventListener('lovecheck:realtime-event', onRealtime);
  window.addEventListener(YEARLY_RECAP_SAVED_EVENT, onYearlyRecapSaved);

  renderChipsAndActiveBar();
  renderStickyBar();

  return {
    sectionEl,
    stickyBarEl,
    getAlbums: () => [...albums],
    setAlbums,
    reloadAlbums,
    reloadSavedRecaps,
    getSelectedAlbumId: () => selectedAlbumId,
    getSelectedAlbum,
    selectAlbum,
    isMultiSelectActive: () => multiSelectActive,
    setMultiSelectActive,
    isCheckinSelected: (id) => selectedCheckinIds.has(id),
    toggleCheckinSelection,
    getSelectedCheckinIds: () => [...selectedCheckinIds],
    openPhotoAlbumSheet,
    destroy: () => {
      window.removeEventListener('lovecheck:realtime-event', onRealtime);
      window.removeEventListener(YEARLY_RECAP_SAVED_EVENT, onYearlyRecapSaved);
      stickyBarEl.remove();
    },
  };
}
