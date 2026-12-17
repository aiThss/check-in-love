import '../styles/20-pages/memories.css';
import '../styles/10-components/polaroid-skeleton.css';
import '../styles/20-pages/checkin-venue.css';
import { navigate } from '../router';
import { store } from '../store/index';
import { getCheckins, addReaction } from '../api/checkins';
import { getAlbum } from '../api/albums';
import { createMessage } from '../api/messages';
import { showToast } from '../components/toast';
import { showModal } from '../components/modal';
import { openReactionPicker } from '../components/reaction-picker';
import { createEmojiPicker } from '../ui/emoji-picker';
import { MOOD_ICON_LOOKUP, createReactionTray, renderReactionSymbolHtml } from '../ui/reactions';
import { refreshIconMarkup, setRefreshButtonLoading } from '../components/refresh-icon';
import { smilePlusIconMarkup } from '../components/smile-plus-icon';
import { openPolaroidCoverModal } from '../components/polaroid-cover';
import { getReplyPagePath } from '../components/reply-toggle';
import { iconMarkup } from '../ui/icons/icons';
import { createButton } from '../ui/primitives';
import { enhanceSendButton } from '../ui/send-button';
import { createSegmentedControl } from '../ui/forms';
import { createEmptyState } from '../ui/feedback';
import { triggerHaptic } from '../ui/haptics';
import { createVnDishArt, createVnLineIcon, createVnVenueChip } from '../ui/vn-icon';
import {
  createMemoriesAlbumsController,
  readAlbumIdFromSearch,
} from './memories-albums';
import { enhanceGlassSearch } from '../ui/liquid-glass-bridge/enhance';
import type { CheckIn, CheckInReply, ReactionType } from '../api/types';

let cachedMemories: CheckIn[] = [];
let cachedTotal = 0;
let cachedTotalPages = 1;

const PAGE_BATCH = 20;

type OwnerFilter = 'all' | 'mine' | 'partner';

function escapeHtml(value: string | undefined): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getCheckinPhotoUrl(item: CheckIn): string | undefined {
  const legacy = item as CheckIn & {
    cardUrl?: string;
    imageUrl?: string;
    originalUrl?: string;
    thumbnailUrl?: string;
  };
  return (
    legacy.photoUrl
    || legacy.cardUrl
    || legacy.imageUrl
    || legacy.originalUrl
    || legacy.thumbnailUrl
    || undefined
  );
}

function isAndroidWrapper(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent.includes('LoveCheckAndroidWrapper');
}

function installAndroidLongPressDownload(image: HTMLImageElement, item: CheckIn): void {
  if (!isAndroidWrapper()) return;
  const downloadUrl = getCheckinPhotoUrl(item);
  if (!downloadUrl) return;

  image.classList.add('android-long-press-download');
  let timer: number | null = null;
  let startX = 0;
  let startY = 0;

  const cancelTimer = (): void => {
    if (timer === null) return;
    window.clearTimeout(timer);
    timer = null;
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    cancelTimer();
    startX = event.clientX;
    startY = event.clientY;
    timer = window.setTimeout(() => {
      timer = null;
      const createdAt = new Date(item.createdAt);
      const pad = (value: number) => String(value).padStart(2, '0');
      const fileName = `checkin-love-${createdAt.getFullYear()}-${pad(createdAt.getMonth() + 1)}-${pad(createdAt.getDate())}-${pad(createdAt.getHours())}-${pad(createdAt.getMinutes())}.jpg`;
      try {
        const bridge = (window as unknown as {
          LoveCheckAndroid?: { downloadFile?: (url: string, name: string) => void };
        }).LoveCheckAndroid;
        if (!bridge || typeof bridge.downloadFile !== 'function') throw new Error('DOWNLOAD_BRIDGE_UNAVAILABLE');
        bridge.downloadFile(downloadUrl, fileName);
        showToast('Đang lưu ảnh xuống...', 'loading-spark');
      } catch {
        showToast('Không thể lưu ảnh lúc này.', 'error');
      }
    }, 650);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 14) cancelTimer();
  };

  image.addEventListener('pointerdown', onPointerDown);
  image.addEventListener('pointermove', onPointerMove);
  image.addEventListener('pointerup', cancelTimer);
  image.addEventListener('pointercancel', cancelTimer);
  image.addEventListener('pointerleave', cancelTimer);
  image.addEventListener('contextmenu', (event) => event.preventDefault());
}

function openMemoryPhotoCover(
  item: CheckIn,
  photoUrl: string,
  title: string,
  dateText: string,
  hasCustomCaption: boolean,
  onOpenAlbumSheet: (checkinId: string) => void,
): void {
  openPolaroidCoverModal({
    imageUrl: photoUrl,
    title,
    dateText,
    hasCustomCaption,
    venue: item.venue ?? null,
    audio: item.audioUrl
      ? { url: item.audioUrl, durationMs: item.audioDurationMs, waveform: item.audioWaveform }
      : null,
    coverText: item.surpriseText,
    forceScratch: false,
    timerSeconds: 5,
  });

  const stageImage = document.querySelector<HTMLImageElement>('.polaroid-modal-backdrop .polaroid-stage-photo');
  if (stageImage) installAndroidLongPressDownload(stageImage, item);

  const modalContainer = document.querySelector<HTMLElement>('.polaroid-modal-backdrop .polaroid-modal-container');
  if (modalContainer && !modalContainer.querySelector('[data-action="open-photo-album-sheet"]')) {
    const actionsRow = document.createElement('div');
    actionsRow.style.cssText = 'display:flex;justify-content:flex-end;padding:0 6px 4px;';
    const albumBtn = document.createElement('button');
    albumBtn.type = 'button';
    albumBtn.className = 'p-detail-album-btn';
    albumBtn.dataset.action = 'open-photo-album-sheet';
    albumBtn.innerHTML = `${iconMarkup('gallery', { size: 16 })}<span>Thêm vào album</span>`;
    albumBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      triggerHaptic('tap');
      onOpenAlbumSheet(item.id);
    });
    actionsRow.appendChild(albumBtn);
    modalContainer.appendChild(actionsRow);
  }
}

function formatMemoryCardStamp(isoString: string): string {
  const date = new Date(isoString);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())} ${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
}

function formatTime(isoString: string): string {
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffH = Math.floor(diffMin / 60);

  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  if (diffH < 24) return `${diffH} giờ trước`;

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();

  if (year === now.getFullYear()) {
    return `${day} thg ${month} · ${hours}:${minutes}`;
  }
  return `${day}/${month}/${year}`;
}

function formatMonthStamp(isoString: string): string {
  const d = new Date(isoString);
  return `Tháng ${d.getMonth() + 1}, ${d.getFullYear()}`;
}

function formatFullDateTime(isoString: string): string {
  return new Date(isoString).toLocaleString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function attachLongPress(target: HTMLElement, onLongPress: () => void): () => boolean {
  let timer: number | undefined;
  let longPressed = false;
  let startX = 0;
  let startY = 0;

  const clear = () => {
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timer = undefined;
    }
  };

  target.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    longPressed = false;
    startX = event.clientX;
    startY = event.clientY;
    clear();
    timer = window.setTimeout(() => {
      longPressed = true;
      triggerHaptic('threshold');
      onLongPress();
    }, 420);
  });

  target.addEventListener('pointermove', (event) => {
    if (timer !== undefined && Math.hypot(event.clientX - startX, event.clientY - startY) > 10) {
      clear();
    }
  }, { passive: true });
  target.addEventListener('pointerup', clear);
  target.addEventListener('pointerleave', clear);
  target.addEventListener('pointercancel', clear);
  target.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    if (!longPressed) {
      longPressed = true;
      onLongPress();
    }
  });

  return () => {
    const wasLongPressed = longPressed;
    longPressed = false;
    return wasLongPressed;
  };
}

function buildDetailReactionPicker(
  item: CheckIn,
  onReact: (type: ReactionType) => void,
): HTMLElement {
  const drawer = document.createElement('div');
  drawer.className = 'reaction-picker memory-reaction-picker p-reaction-drawer';

  const selectedSet = new Set(
    (item.reactions ?? []).filter((r) => r.reactedByMe).map((r) => r.type),
  );

  const pickerCtrl = createEmojiPicker({
    mode: 'reaction',
    compact: true,
    selectedEmojis: selectedSet,
    onSelect: (emoji) => {
      onReact(emoji);
    },
  });

  drawer.appendChild(pickerCtrl.element);
  return drawer;
}

function renderReplies(container: HTMLElement, replies: CheckInReply[]): void {
  container.replaceChildren();
  if (replies.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'reply-empty';
    empty.textContent = 'Chưa có phản hồi nào.';
    container.appendChild(empty);
    return;
  }

  replies.forEach((reply) => {
    const item = document.createElement('div');
    item.className = `reply-detail-item${reply.isOwn ? ' own' : ''}`;
    item.innerHTML = `
      <div class="reply-detail-meta">
        <strong>${escapeHtml(reply.userName)}</strong>
        <span>${formatTime(reply.createdAt)}</span>
      </div>
      <p>${escapeHtml(reply.message)}</p>
    `;
    container.appendChild(item);
  });
}

export const MEMORIES_POLAROID_DEVELOP_MS = 1500;
let hasPlayedMemoriesPolaroidIntro = false;

function shouldSkipMemoriesPolaroidDelay(): boolean {
  const env = (import.meta as unknown as { env?: { VITEST?: boolean; MODE?: string } }).env;
  if (env?.VITEST || env?.MODE === 'test') return true;
  if (typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'on') return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  }
  return false;
}

function preloadBatchUrls(urls: string[], timeoutMs = 1000): Promise<void> {
  if (urls.length === 0 || shouldSkipMemoriesPolaroidDelay() || typeof Image === 'undefined') {
    return Promise.resolve();
  }
  const tasks = urls.slice(0, 4).map(
    (url) =>
      new Promise<void>((resolve) => {
        const im = new Image();
        const timer = window.setTimeout(resolve, timeoutMs);
        const done = () => {
          window.clearTimeout(timer);
          resolve();
        };
        im.onload = () => {
          if (typeof im.decode === 'function') void im.decode().then(done, done);
          else done();
        };
        im.onerror = done;
        im.src = url;
      }),
  );
  return Promise.all(tasks).then(() => {});
}

export function renderMemoriesPolaroidSkeleton(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'p-memories-grid p-memories-skel-grid';
  wrap.setAttribute('aria-busy', 'true');
  const rotations = ['-4deg', '3deg', '2deg', '-3deg', '4deg', '-2deg', '-5deg', '1deg'];
  wrap.innerHTML = rotations
    .map(
      (deg, i) => `
      <article class="p-memory-tile is-skeleton" aria-hidden="true">
        <div class="p-memory-item p-polaroid-skel-media">
          <svg viewBox="0 0 64 76" width="84" height="100" style="transform:rotate(${deg});filter:drop-shadow(0 4px 14px rgba(115,44,68,0.15));overflow:visible;" aria-hidden="true">
            <defs>
              <linearGradient id="memPolGrad${i}" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#ffb3cc"/>
                <stop offset="55%" stop-color="#ff85a1"/>
                <stop offset="100%" stop-color="#c0456c"/>
              </linearGradient>
            </defs>
            <rect width="64" height="76" rx="4" fill="#fff4f7"/>
            <rect class="l-polaroid__photo l-polaroid__photo--memories" x="6" y="6" width="52" height="52" rx="2" fill="url(#memPolGrad${i})"/>
            <rect x="10" y="66" width="26" height="3" rx="1.5" fill="#c0456c" opacity=".4"/>
          </svg>
        </div>
        <div class="p-memory-social">
          <div class="p-polaroid-skel-composer p-polaroid-skel-composer--mini">
            <span class="p-polaroid-skel-bar p-polaroid-skel-bar--input"></span>
            <span style="display:flex;align-items:center;gap:4px;">
              <span class="p-polaroid-skel-circle"></span>
              <span class="p-polaroid-skel-circle p-polaroid-skel-circle--accent"></span>
            </span>
          </div>
        </div>
      </article>
    `,
    )
    .join('');
  return wrap;
}

interface CachedMemoryTile {
  tile: HTMLElement;
  item: CheckIn;
  sync: () => void;
}

export function renderMemoriesPage(): HTMLElement {
  const root = document.createElement('div') as HTMLElement & {
    activate?: () => void;
    destroy?: () => void;
  };
  root.className = 'page memories-page p-memories animate-fade-in';

  const header = document.createElement('header');
  header.className = 'p-memories-header';
  header.innerHTML = `
    <div>
      <h1 class="p-memories-header__title">Kỷ niệm hai đứa</h1>
      <p id="memories-count" class="p-memories-header__count">Đang đồng bộ khoảnh khắc...</p>
    </div>
    <div class="p-memories-header__actions">
      <button type="button" id="recap-btn" class="c-icon-btn" aria-label="Nhìn lại tháng & năm yêu" title="Nhìn lại tháng & năm">
        ${iconMarkup('sparkle', { size: 20 })}
      </button>
      <button type="button" id="search-btn" class="c-icon-btn" aria-label="Tìm kỷ niệm">
        ${iconMarkup('search', { size: 20 })}
      </button>
      <button type="button" id="refresh-btn" class="c-icon-btn" aria-label="Làm mới">${refreshIconMarkup}</button>
    </div>
  `;
  header.querySelector<HTMLButtonElement>('#recap-btn')?.addEventListener('click', () => {
    triggerHaptic('tap');
    navigate('/app/recap');
  });
  root.appendChild(header);

  let searchQuery = '';
  let ownerFilter: OwnerFilter = 'all';

  const searchBar = document.createElement('div');
  searchBar.className = 'memories-search-bar p-memories-search';
  searchBar.innerHTML = `
    <div class="p-memories-search__box">
      ${iconMarkup('search', { size: 16 })}
      <input
        id="search-input"
        class="memories-search-input"
        type="search"
        placeholder="Tìm ngày (vd: 14/02), lời nhắn…"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
      />
      <button type="button" id="search-clear" class="p-memories-search__clear" aria-label="Xóa tìm kiếm" hidden>
        ${iconMarkup('close', { size: 16 })}
      </button>
    </div>
  `;
  root.appendChild(searchBar);
  const searchBoxEl = searchBar.querySelector<HTMLElement>('.p-memories-search__box')!;
  let glassSearchCtrl: { refresh: () => void } | null = null;
  queueMicrotask(() => {
    glassSearchCtrl = enhanceGlassSearch(searchBar, searchBoxEl, () => {
      const memorySearchItems = allItems.slice(0, 80).map((it) => {
        const dayStr = new Date(it.createdAt).toLocaleDateString('vi-VN');
        return {
          value: it.id,
          label: (it.caption || `Khoảnh khắc ${dayStr}`).slice(0, 64),
          description: dayStr,
          keywords: [it.venue?.name, it.ownerName, dayStr].filter((x): x is string => Boolean(x)),
        };
      });
      const albumSearchItems = albumsCtrl.getAlbums().map((al) => ({
        value: al.id,
        label: al.name,
        description: `${al.itemCount ?? (al.checkinIds?.length ?? 0)} ảnh`,
      }));
      const seenVenues = new Set<string>();
      const venueSearchItems: Array<{ value: string; label: string; description: string }> = [];
      for (const it of allItems) {
        const vName = it.venue?.name?.trim();
        if (vName && !seenVenues.has(vName)) {
          seenVenues.add(vName);
          venueSearchItems.push({ value: vName, label: vName, description: 'Địa điểm check-in' });
        }
      }
      return {
        label: 'Tìm kỷ niệm',
        placeholder: 'Tìm ngày, lời nhắn, album, địa điểm…',
        limit: 5,
        layers: [
          { value: 'memories', label: 'Khoảnh khắc', icon: 'memories', items: memorySearchItems },
          { value: 'albums', label: 'Album', icon: 'gallery', items: albumSearchItems },
          { value: 'venues', label: 'Địa điểm', icon: 'map', items: venueSearchItems },
        ],
        onAction: (item, layerValue) => {
          if (layerValue === 'albums') {
            albumsCtrl.selectAlbum(item.value, { syncUrl: true });
            return;
          }
          const searchInputEl = searchBar.querySelector<HTMLInputElement>('#search-input');
          searchQuery = layerValue === 'venues' ? item.value : item.label;
          if (searchInputEl) searchInputEl.value = searchQuery;
          displayedLimit = PAGE_BATCH;
          applySearch();
        },
      };
    });
  });
  void glassSearchCtrl;

  // Shared Photo Albums ("Album ảnh") Chip Bar + Multi-select
  let currentPage = 1;
  let displayedLimit = PAGE_BATCH;
  let totalPages = cachedTotalPages;
  let isLoading = false;
  let backgroundSyncEpoch = 0;
  let allItems: CheckIn[] = [...cachedMemories];
  let currentFiltered: CheckIn[] = [];
  const tileCache = new Map<string, CachedMemoryTile>();
  const hydratedAlbumIds = new Set<string>();

  async function ensureSelectedAlbumHydrated(albumId: string): Promise<void> {
    const cleanId = albumId.trim();
    if (!cleanId || hydratedAlbumIds.has(cleanId)) return;
    const selected = albumsCtrl.getSelectedAlbum();
    const knownIds = new Set(allItems.map((it) => it.id));
    const missingAny =
      !selected || (selected.checkinIds ?? []).some((cid) => !knownIds.has(cid));
    if (!missingAny) {
      hydratedAlbumIds.add(cleanId);
      return;
    }
    try {
      const detail = await getAlbum(cleanId);
      hydratedAlbumIds.add(cleanId);
      let added = false;
      for (const item of detail.checkins) {
        if (!knownIds.has(item.id)) {
          knownIds.add(item.id);
          allItems.push(item);
          added = true;
        }
      }
      if (added) {
        allItems.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      }
      const existingList = albumsCtrl.getAlbums();
      const idx = existingList.findIndex((a) => a.id === detail.album.id);
      if (idx >= 0) {
        existingList[idx] = detail.album;
        albumsCtrl.setAlbums(existingList);
      } else {
        albumsCtrl.setAlbums([detail.album, ...existingList]);
      }
      if (albumsCtrl.getSelectedAlbumId() === cleanId) {
        applySearch();
      }
    } catch {
      // Ignore if album was removed or offline
    }
  }

  const albumsCtrl = createMemoriesAlbumsController({
    rootEl: root,
    initialAlbumId: readAlbumIdFromSearch(),
    onAlbumFilterChange: (albumId) => {
      displayedLimit = PAGE_BATCH;
      applySearch();
      if (albumId) {
        void ensureSelectedAlbumHydrated(albumId);
      }
    },
    onAlbumsUpdated: () => {
      if (albumsCtrl.getSelectedAlbumId() && currentFiltered.length === 0) {
        applySearch();
      }
    },
    onMultiSelectChange: () => {
      tileCache.forEach((entry) => entry.sync());
    },
  });
  root.appendChild(albumsCtrl.sectionEl);

  // Sticky Filter + Month Stamp Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'p-memories-toolbar';

  const filterControl = createSegmentedControl<OwnerFilter>({
    ariaLabel: 'Lọc kỷ niệm theo người gửi',
    value: 'all',
    items: [
      { value: 'all', label: 'Tất cả' },
      { value: 'partner', label: 'Người ấy' },
      { value: 'mine', label: 'Của mình' },
    ],
    onChange: (val) => {
      if (ownerFilter === val) return;
      ownerFilter = val;
      displayedLimit = PAGE_BATCH;
      triggerHaptic('select');
      applySearch();
    },
  });

  const monthPill = document.createElement('span');
  monthPill.className = 'p-memories-month-pill';
  monthPill.textContent = formatMonthStamp(new Date().toISOString());

  toolbar.append(filterControl.element, monthPill);
  root.appendChild(toolbar);

  const content = document.createElement('div');
  content.style.cssText = 'display:flex;flex-direction:column;gap:12px;width:100%;';
  root.appendChild(content);

  const skelHolder = document.createElement('div');
  content.appendChild(skelHolder);

  const grid = document.createElement('div');
  grid.className = 'memory-grid p-memories-grid';
  content.appendChild(grid);

  const loadMoreBtn = createButton({
    label: 'Xem thêm khoảnh khắc',
    variant: 'secondary',
    pill: true,
    block: true,
    onClick: () => {
      appendMoreItems();
    },
  }).element;
  loadMoreBtn.style.display = 'none';
  content.appendChild(loadMoreBtn);

  const sentinel = document.createElement('div');
  sentinel.style.cssText = 'height:1px;width:100%;pointer-events:none;';
  content.appendChild(sentinel);
  root.appendChild(albumsCtrl.stickyBarEl);

  root.activate = () => {
    const urlAlbumId = readAlbumIdFromSearch();
    if (urlAlbumId !== albumsCtrl.getSelectedAlbumId()) {
      albumsCtrl.selectAlbum(urlAlbumId, { syncUrl: false });
    }
    void albumsCtrl.reloadAlbums();
  };

  function appendMoreItems(): void {
    const prevCount = grid.childElementCount;
    displayedLimit += PAGE_BATCH;
    if (currentFiltered.length > prevCount) {
      const nextSlice = currentFiltered.slice(prevCount, displayedLimit);
      const frag = document.createDocumentFragment();
      nextSlice.forEach((item) => {
        frag.appendChild(getOrCreateTile(item).tile);
      });
      grid.appendChild(frag);
      syncHeaderAndLoadMore();
    } else {
      applySearch();
    }
    if (allItems.length < displayedLimit && currentPage < totalPages) {
      void fetchMemories(currentPage + 1, true);
    }
  }

  let scrollObserver: IntersectionObserver | null = null;
  if (typeof IntersectionObserver === 'function') {
    scrollObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && currentFiltered.length > grid.childElementCount) {
          appendMoreItems();
        }
      },
      { rootMargin: '420px 0px' },
    );
    scrollObserver.observe(sentinel);
  }

  root.destroy = () => {
    backgroundSyncEpoch++;
    scrollObserver?.disconnect();
    albumsCtrl.destroy();
  };

  async function reactToItem(item: CheckIn, type: ReactionType, refreshDetail?: () => void) {
    try {
      const newReactions = await addReaction(item.id, type);
      const matchedItem = allItems.find((candidate) => candidate.id === item.id);
      if (matchedItem) matchedItem.reactions = newReactions;
      item.reactions = newReactions;
      tileCache.get(item.id)?.sync();
      refreshDetail?.();
    } catch {
      showToast('Không thả cảm xúc được, thử lại nhé', 'error');
    }
  }

  const DAY_NAMES = ['chủ nhật', 'thứ hai', 'thứ ba', 'thứ tư', 'thứ năm', 'thứ sáu', 'thứ bảy'];

  function matchDateFlexible(d: Date, lowerQuery: string): boolean {
    const q = lowerQuery
      .replace(/(\d+)\s*(?:st|nd|rd|th)\s*(\d*)/g, '$1-$2')
      .replace(/[^a-z0-9]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const tokens = q.split(' ');
    const day = d.getDate();
    const month = d.getMonth() + 1;
    const year = d.getFullYear();

    if (tokens.length === 2) {
      const t1 = parseInt(tokens[0], 10);
      const t2 = parseInt(tokens[1], 10);
      if (!Number.isNaN(t1) && !Number.isNaN(t2)) {
        if (t1 === day && t2 === month) return true;
        if (t1 === month && t2 === year) return true;
      }
    }

    if (tokens.length === 3) {
      const t1 = parseInt(tokens[0], 10);
      const t2 = parseInt(tokens[1], 10);
      const t3 = parseInt(tokens[2], 10);
      if (!Number.isNaN(t1) && !Number.isNaN(t2) && !Number.isNaN(t3)) {
        if (t1 === day && t2 === month && t3 === year) return true;
      }
    }

    const dayP = String(day).padStart(2, '0');
    const monthP = String(month).padStart(2, '0');
    const yearS = String(year);
    const formats = [
      `${day}/${month}`,
      `${day}/${monthP}`,
      `${dayP}/${month}`,
      `${dayP}/${monthP}`,
      `${day}-${month}`,
      `${dayP}-${monthP}`,
      `${day}/${month}/${yearS}`,
      `${dayP}/${monthP}/${yearS}`,
    ];
    const cleanQuery = lowerQuery.replace(/\s+/g, '');
    return formats.some((f) => f.includes(cleanQuery));
  }

  function matchesSearch(item: CheckIn, q: string): boolean {
    if (!q) return true;
    const lower = q.toLowerCase().trim();
    const d = new Date(item.createdAt);
    if (matchDateFlexible(d, lower)) return true;

    const pad = (n: number) => String(n).padStart(2, '0');
    const dateTokens = [
      `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`,
      `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`,
      String(d.getFullYear()),
      DAY_NAMES[d.getDay()],
    ];
    const haystack = [item.caption || '', item.ownerName || '', item.venue?.name || '', ...dateTokens]
      .join(' ')
      .toLowerCase();
    return haystack.includes(lower);
  }

  function matchesOwner(item: CheckIn, myId: string | undefined): boolean {
    if (ownerFilter === 'all') return true;
    const isMine = Boolean(item.isOwn || (myId && item.userId === myId));
    return ownerFilter === 'mine' ? isMine : !isMine;
  }

  function computeFiltered(): CheckIn[] {
    const myId = store.get().user?.id;
    let base = allItems;
    const activeAlbumId = albumsCtrl.getSelectedAlbumId();
    if (activeAlbumId) {
      const activeAlbum = albumsCtrl.getSelectedAlbum();
      if (!activeAlbum) return [];
      const idSet = new Set(activeAlbum.checkinIds ?? []);
      base = base.filter((item) => idSet.has(item.id));
    }
    const byOwner = ownerFilter === 'all' ? base : base.filter((item) => matchesOwner(item, myId));
    return searchQuery ? byOwner.filter((item) => matchesSearch(item, searchQuery)) : byOwner;
  }

  function syncHeaderAndLoadMore(): void {
    const countEl = header.querySelector('#memories-count');
    const activeAlbum = albumsCtrl.getSelectedAlbum();
    const activeAlbumId = albumsCtrl.getSelectedAlbumId();
    if (countEl) {
      if (activeAlbum) {
        countEl.textContent = `Album "${activeAlbum.name}" · ${currentFiltered.length} ảnh`;
      } else if (searchQuery || ownerFilter !== 'all' || activeAlbumId) {
        countEl.textContent = `Tìm thấy ${currentFiltered.length} kỷ niệm`;
      } else {
        countEl.textContent = `${Math.max(cachedTotal, allItems.length)} khoảnh khắc đã ghi dấu`;
      }
    }
    const hasMoreFiltered = currentFiltered.length > grid.childElementCount;
    const hasMoreUnfetched =
      !activeAlbumId && ownerFilter === 'all' && !searchQuery && cachedTotal > allItems.length;
    loadMoreBtn.style.display = hasMoreFiltered || hasMoreUnfetched ? 'flex' : 'none';
  }

  function applySearch(): void {
    skelHolder.replaceChildren();
    currentFiltered = computeFiltered();
    const toRender = currentFiltered.slice(0, displayedLimit);

    if (toRender[0]?.createdAt) {
      monthPill.textContent = formatMonthStamp(toRender[0].createdAt);
    }

    renderGrid(toRender, Boolean(searchQuery || ownerFilter !== 'all' || albumsCtrl.getSelectedAlbumId()));
    syncHeaderAndLoadMore();
  }

  const searchInput = searchBar.querySelector<HTMLInputElement>('#search-input')!;
  const searchClear = searchBar.querySelector<HTMLButtonElement>('#search-clear')!;

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    displayedLimit = PAGE_BATCH;
    searchClear.hidden = !searchQuery;
    applySearch();
  });

  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    displayedLimit = PAGE_BATCH;
    searchClear.hidden = true;
    searchInput.focus();
    applySearch();
  });

  header.querySelector('#search-btn')?.addEventListener('click', () => {
    searchBar.classList.toggle('open');
    if (searchBar.classList.contains('open')) {
      setTimeout(() => searchInput.focus(), 120);
    } else {
      searchInput.value = '';
      searchQuery = '';
      displayedLimit = PAGE_BATCH;
      searchClear.hidden = true;
      applySearch();
    }
  });

  async function loadAllMemories(syncEpoch: number): Promise<void> {
    try {
      let page = 1;
      let hasMore = true;
      const seenIds = new Set(allItems.map((item) => item.id));
      const tempAll: CheckIn[] = [...allItems];

      while (hasMore && syncEpoch === backgroundSyncEpoch) {
        const res = await getCheckins(page, 50, undefined, 'photo');
        if (syncEpoch !== backgroundSyncEpoch) return;

        let added = 0;
        for (const item of res.data || []) {
          if (!seenIds.has(item.id)) {
            seenIds.add(item.id);
            tempAll.push(item);
            added++;
          }
        }

        if (added > 0) {
          tempAll.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        }

        allItems = tempAll;
        cachedMemories = tempAll;
        cachedTotal = Math.max(res.total, tempAll.length);
        cachedTotalPages = Math.ceil(cachedTotal / PAGE_BATCH);

        // Avoid tearing down/rebuilding the visible grid on background pages if already filled
        const prevDisplayedCount = grid.childElementCount;
        currentFiltered = computeFiltered();
        if (prevDisplayedCount < displayedLimit && currentFiltered.length > prevDisplayedCount) {
          applySearch();
        } else {
          syncHeaderAndLoadMore();
        }

        hasMore = res.page < Math.ceil(res.total / res.limit);
        page++;
      }
    } catch {
      // Background pagination is best-effort
    }
  }

  async function fetchMemories(page = 1, append = false, forceDevelop = false): Promise<void> {
    if (isLoading) return;
    isLoading = true;

    const refreshBtn = header.querySelector<HTMLButtonElement>('#refresh-btn');
    if (refreshBtn) setRefreshButtonLoading(refreshBtn, true);

    const showPolaroidDevelop =
      page === 1 && !append && (forceDevelop || (!hasPlayedMemoriesPolaroidIntro && allItems.length === 0));
    let minWaitPromise: Promise<void> = Promise.resolve();

    if (showPolaroidDevelop) {
      grid.style.display = 'none';
      skelHolder.replaceChildren(renderMemoriesPolaroidSkeleton());
      const waitMs = shouldSkipMemoriesPolaroidDelay() ? 0 : MEMORIES_POLAROID_DEVELOP_MS;
      if (waitMs > 0) {
        minWaitPromise = new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
      }
    }

    try {
      const [res] = await Promise.all([
        getCheckins(page, PAGE_BATCH, undefined, 'photo'),
        minWaitPromise,
      ]);
      const items = res.data || [];
      if (showPolaroidDevelop && items.length > 0) {
        const previewUrls = items
          .map((it) => getCheckinPhotoUrl(it))
          .filter((u): u is string => Boolean(u));
        await preloadBatchUrls(previewUrls, 1000);
      }
      hasPlayedMemoriesPolaroidIntro = true;
      isLoading = false;
      skelHolder.replaceChildren();
      if (refreshBtn) setRefreshButtonLoading(refreshBtn, false);

      currentPage = res.page;
      totalPages = Math.ceil(res.total / res.limit);

      if (page === 1) {
        tileCache.clear();
        allItems = items;
        cachedMemories = items;
        cachedTotal = res.total;
        cachedTotalPages = totalPages;
        applySearch();
        grid.classList.remove('p-polaroid-fade-in');
        void grid.offsetWidth;
        grid.classList.add('p-polaroid-fade-in');
        const epoch = ++backgroundSyncEpoch;
        void loadAllMemories(epoch);
      } else {
        const seen = new Set(allItems.map((i) => i.id));
        for (const it of items) {
          if (!seen.has(it.id)) allItems.push(it);
        }
        applySearch();
      }
    } catch (err) {
      isLoading = false;
      skelHolder.replaceChildren();
      if (refreshBtn) setRefreshButtonLoading(refreshBtn, false);
      if (allItems.length === 0) {
        grid.style.display = 'none';
        content.appendChild(
          createEmptyState({
            illustration: 'offline',
            title: 'Chưa tải được kỷ niệm',
            description: (err as Error).message || 'Kiểm tra kết nối mạng và thử lại nhé.',
            action: {
              label: 'Thử lại',
              variant: 'secondary',
              pill: true,
              leadingIcon: 'refresh',
              onClick: () => void fetchMemories(1),
            },
          }),
        );
      } else {
        showToast('Không thể đồng bộ kỷ niệm mới', 'error');
      }
    }
  }

  function getOrCreateTile(item: CheckIn): CachedMemoryTile {
    const existing = tileCache.get(item.id);
    if (existing) {
      existing.item.reactions = item.reactions;
      existing.item.replies = item.replies;
      existing.item.venue = item.venue;
      existing.sync();
      return existing;
    }

    const tile = document.createElement('article');
    tile.className = 'memory-tile p-memory-tile';

    const card = document.createElement('div');
    card.className = 'memory-item p-memory-item';

    const photoUrl = getCheckinPhotoUrl(item);
    const trimmedCaption = (item.caption ?? '').trim();
    const stampText = formatMemoryCardStamp(item.createdAt);

    if (item.type === 'photo' || photoUrl) {
      card.innerHTML = `
        <img
          class="p-memory-img"
          src="${escapeHtml(photoUrl)}"
          alt="Ảnh kỷ niệm của ${escapeHtml(item.ownerName)}"
          data-surprise-text="${escapeHtml(item.surpriseText || '')}"
          data-scratch-enabled="${item.includeScratch !== false ? 'true' : 'false'}"
          ${item.venue?.id ? `data-venue-id="${escapeHtml(item.venue.id)}" data-venue-name="${escapeHtml(item.venue.name)}"` : ''}
          loading="lazy"
          decoding="async"
        />
        <div class="memory-item-info p-memory-item__scrim">
          <span class="p-memory-item__owner">${escapeHtml(item.ownerName)}</span>
          <span class="p-memory-item__time">${stampText}</span>
          ${trimmedCaption ? `<span class="memory-item-info-text p-memory-item__caption">${escapeHtml(trimmedCaption)}</span>` : ''}
        </div>
      `;
      const img = card.querySelector<HTMLImageElement>('img:not(.c-vn-venue-chip__logo)');
      if (img) {
        const markLoaded = () => img.classList.add('is-loaded');
        if (img.complete || shouldSkipMemoriesPolaroidDelay()) {
          markLoaded();
        } else {
          img.addEventListener('load', markLoaded, { once: true });
          img.addEventListener('error', markLoaded, { once: true });
        }
        installAndroidLongPressDownload(img, item);
      }
    } else {
      card.classList.add('p-memory-note-card');
      const moodMeta = item.mood ? MOOD_ICON_LOOKUP[item.mood] : undefined;
      card.innerHTML = `
        <div>
          ${moodMeta ? iconMarkup(moodMeta.icon, { size: 24, variant: 'filled' }) : iconMarkup('heart', { size: 20 })}
          ${trimmedCaption ? `<p class="p-memory-note-card__body">${escapeHtml(trimmedCaption)}</p>` : ''}
        </div>
        <div class="p-memory-note-card__meta">
          <span class="p-memory-item__owner">${escapeHtml(item.ownerName)}</span>
          <span class="p-memory-item__time">${stampText}</span>
        </div>
      `;
    }

    const selectBadge = document.createElement('span');
    selectBadge.className = 'p-memory-select-badge';
    selectBadge.setAttribute('aria-hidden', 'true');
    selectBadge.innerHTML = iconMarkup('check', { size: 16 });
    card.appendChild(selectBadge);

    const reactionTray = createReactionTray(
      () => item.reactions,
      (type) => void reactToItem(item, type),
    );

    const openEmojiModal = () => {
      openReactionPicker(item, () => reactionTray.sync(), { targetEl: reactionTray.element });
    };

    const consumeLongPress = attachLongPress(card, openEmojiModal);

    card.addEventListener('click', () => {
      if (consumeLongPress()) return;
      if (albumsCtrl.isMultiSelectActive()) {
        albumsCtrl.toggleCheckinSelection(item.id);
        return;
      }
      if (photoUrl) {
        openMemoryPhotoCover(
          item,
          photoUrl,
          trimmedCaption || item.ownerName,
          trimmedCaption ? `${item.ownerName} · ${stampText}` : stampText,
          Boolean(trimmedCaption),
          (checkinId) => albumsCtrl.openPhotoAlbumSheet(checkinId),
        );
      } else {
        showCheckinDetail(item);
      }
    });

    const socialRow = document.createElement('div');
    socialRow.className = 'memory-social-row p-memory-social';

    const form = document.createElement('form');
    form.className = 'rm-inline-composer memory-mini-composer';
    form.setAttribute('autocomplete', 'off');
    form.innerHTML = `
      <input
        type="text"
        name="memory_chat_msg"
        aria-label="Gửi tin nhắn cho ảnh này"
        maxlength="500"
        placeholder="Nhắn tin..."
        autocomplete="off"
        autocorrect="off"
        autocapitalize="sentences"
        spellcheck="false"
        data-lpignore="true"
        data-form-type="other"
        data-1p-ignore="true"
      />
      <button type="button" class="rm-quick-react rm-reaction-choice react-button" data-icon="smile+" aria-label="Chọn cảm xúc">${smilePlusIconMarkup}</button>
      <button type="submit" class="rm-send-message" aria-label="Gửi tin nhắn">${iconMarkup('send', { size: 16 })}</button>
    `;

    const input = form.querySelector<HTMLInputElement>('input');
    const submitButton = form.querySelector<HTMLButtonElement>('.rm-send-message');
    const sendCtrl = submitButton
      ? enhanceSendButton(submitButton, { size: 'sm', shakeTarget: form })
      : null;

    let pendingCount = 0;
    let sendQueue: Promise<void> = Promise.resolve();
    let lastSentAt = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const message = input?.value.trim() ?? '';
      if (!message) {
        if (Date.now() - lastSentAt >= 260) sendCtrl?.shake();
        return;
      }
      lastSentAt = Date.now();
      if (input) input.value = '';
      const wasIdle = pendingCount === 0;
      pendingCount += 1;
      sendCtrl?.startFly();
      const run = async () => {
        try {
          await createMessage({
            type: 'text',
            text: message,
            referencedCheckinId: item.id,
            clientMutationId: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          });
          const currentUser = store.get().user;
          item.replies = [
            ...item.replies,
            {
              userId: currentUser?.id ?? 'me',
              userName: currentUser?.displayName ?? 'Bạn',
              message,
              isOwn: true,
              createdAt: new Date().toISOString(),
            },
          ];
          pendingCount = Math.max(0, pendingCount - 1);
          if (pendingCount === 0) sendCtrl?.succeed();
          showToast('Đã gửi vào Tin nhắn', 'success');
        } catch {
          pendingCount = Math.max(0, pendingCount - 1);
          sendCtrl?.fail();
          if (input && !input.value.trim()) input.value = message;
          showToast('Không gửi được tin nhắn', 'error');
        }
      };
      sendQueue = wasIdle ? run() : sendQueue.then(run, run);
    });

    form.querySelector<HTMLButtonElement>('.rm-reaction-choice')?.addEventListener('click', (event) => {
      event.stopPropagation();
      openEmojiModal();
    });

    socialRow.append(form, reactionTray.element);
    tile.append(card, socialRow);

    const syncTileVenueBadge = () => {
      const currentVenueRow = tile.querySelector<HTMLElement>('.p-memory-venue-row');
      if (!item.venue || !item.venue.id) {
        currentVenueRow?.remove();
        return;
      }
      const venueKey = `${item.venue.id}:${item.venue.name}`;
      if (currentVenueRow && currentVenueRow.dataset.venueKey === venueKey) {
        return;
      }
      const nextRow = document.createElement('div');
      nextRow.className = 'p-memory-venue-row';
      nextRow.dataset.venueKey = venueKey;
      nextRow.appendChild(createVnVenueChip(item.venue, { size: 22, compact: true }));
      if (currentVenueRow) {
        currentVenueRow.replaceWith(nextRow);
      } else {
        tile.insertBefore(nextRow, socialRow);
      }
    };

    const syncTileState = () => {
      syncTileVenueBadge();
      reactionTray.sync();
      const selected = albumsCtrl.isCheckinSelected(item.id);
      tile.classList.toggle('is-selected', selected);
      tile.dataset.selected = selected ? 'true' : 'false';
    };
    syncTileState();

    const entry: CachedMemoryTile = {
      tile,
      item,
      sync: syncTileState,
    };
    tileCache.set(item.id, entry);
    return entry;
  }

  function renderGrid(items: CheckIn[], isFiltered = false): void {
    content.querySelector('.c-empty-state')?.remove();

    if (items.length === 0) {
      grid.replaceChildren();
      grid.style.display = 'none';
      const activeAlbumId = albumsCtrl.getSelectedAlbumId();
      const selectedAlbum = albumsCtrl.getSelectedAlbum();

      let empty: HTMLElement;
      if (activeAlbumId) {
        empty = createEmptyState({
          illustration: 'memories',
          title: selectedAlbum
            ? `Album "${selectedAlbum.name}" chưa có ảnh nào`
            : 'Album này chưa có ảnh nào',
          description: 'Chọn ảnh trong Kỷ niệm rồi bấm "Thêm vào album" để lưu lại chuyến đi nhé.',
        });
        empty
          .querySelector('.c-empty-state__art')
          ?.replaceChildren(
            createVnLineIcon(selectedAlbum?.iconId || selectedAlbum?.icon_id || 'trang-an', {
              size: 52,
            }),
          );
      } else if (isFiltered) {
        empty = createEmptyState({
          illustration: 'memories',
          title: 'Không tìm thấy kỷ niệm nào',
          description: 'Thử đổi bộ lọc hoặc tìm bằng ngày tháng khác nhé.',
        });
      } else {
        empty = createEmptyState({
          illustration: 'memories',
          title: 'Album còn đang chờ tấm ảnh đầu tiên',
          description: 'Gửi tấm check-in mở màn để lưu giữ hành trình bên nhau nhé!',
          action: {
            label: 'Gửi check-in ngay',
            variant: 'primary',
            pill: true,
            leadingIcon: 'checkin-lens',
            onClick: () => navigate('/app/checkin'),
          },
        });
        empty
          .querySelector('.c-empty-state__art')
          ?.replaceChildren(createVnDishArt('ca-phe-sua-da', { size: 68 }));
        empty.querySelector('button')?.setAttribute('id', 'empty-checkin-btn');
      }
      content.insertBefore(empty, loadMoreBtn);
      return;
    }

    grid.style.display = 'grid';
    const frag = document.createDocumentFragment();
    for (const item of items) {
      frag.appendChild(getOrCreateTile(item).tile);
    }
    grid.replaceChildren(frag);
  }

  function showCheckinDetail(item: CheckIn): void {
    const detail = document.createElement('div');
    detail.className = 'checkin-detail';

    const renderDetailContent = () => {
      const photoUrl = getCheckinPhotoUrl(item);
      const hasPhoto = Boolean(photoUrl);
      const moodMeta = item.mood ? MOOD_ICON_LOOKUP[item.mood] : undefined;

      let contentHtml: string;
      if (hasPhoto) {
        contentHtml = `
          <div class="checkin-detail-media">
            <img class="checkin-detail-image" src="${escapeHtml(photoUrl)}" alt="Ảnh check-in" loading="eager" />
          </div>
          ${item.caption ? `<p class="checkin-detail-caption">${escapeHtml(item.caption)}</p>` : ''}
        `;
      } else if (item.type === 'mood' && moodMeta) {
        contentHtml = `
          <div class="checkin-detail-mood">
            ${iconMarkup(moodMeta.icon, { size: 32, variant: 'filled' })}
            ${item.caption ? `<p>${escapeHtml(item.caption)}</p>` : ''}
          </div>
        `;
      } else {
        contentHtml = `<div class="checkin-detail-text">${escapeHtml(item.caption)}</div>`;
      }

      const replies = item.replies ?? [];
      const activeReactions = (item.reactions ?? []).filter((reaction) => reaction.count > 0);

      detail.innerHTML = `
        ${contentHtml}
        <div class="checkin-detail-meta">
          <span>Gửi bởi <strong>${escapeHtml(item.ownerName)}</strong></span>
          <time>${formatFullDateTime(item.createdAt)}</time>
        </div>
        <div style="display:flex;justify-content:flex-start;margin:4px 0;">
          <button type="button" class="p-detail-album-btn" data-action="open-photo-album-sheet">
            ${iconMarkup('gallery', { size: 16 })}<span>Thêm vào album</span>
          </button>
        </div>
        ${
          activeReactions.length
            ? `
            <div class="checkin-detail-social">
              <div class="reaction-summary detail-reactions">
                ${activeReactions
                  .map(
                    (reaction) =>
                      `<span class="reaction-pill${reaction.reactedByMe ? ' selected' : ''}">${renderReactionSymbolHtml(reaction.type, Boolean(reaction.reactedByMe))}${reaction.count > 1 ? `<strong>${reaction.count}</strong>` : ''}</span>`,
                  )
                  .join('')}
              </div>
            </div>
            `
            : ''
        }
        <button type="button" class="reply-toggle-button detail-reply-toggle c-reply-toggle" aria-expanded="false">
          ${iconMarkup('chat', { size: 16 })}<span>Xem phản hồi (${replies.length})</span>
        </button>
        <div class="reply-section" hidden>
          <div id="reply-list" class="reply-detail-list"></div>
          <form id="reply-form" class="inline-reply-form" autocomplete="off">
            <input id="reply-input" type="text" name="memory_reply_msg" maxlength="500" placeholder="Viết phản hồi..." autocomplete="off" />
            <button type="button" class="memory-quick-reply memory-reaction-choice react-button" data-icon="smile+" aria-label="Chọn cảm xúc">${smilePlusIconMarkup}</button>
            <button type="submit">Gửi</button>
          </form>
        </div>
      `;

      const detailImage = detail.querySelector<HTMLImageElement>('.checkin-detail-image');
      if (detailImage && hasPhoto) installAndroidLongPressDownload(detailImage, item);

      if (item.venue && item.venue.id) {
        const metaBlock = detail.querySelector<HTMLElement>('.checkin-detail-meta');
        const venueRow = document.createElement('div');
        venueRow.className = 'p-detail-venue-row';
        venueRow.appendChild(createVnVenueChip(item.venue, { size: 22, compact: true }));
        metaBlock?.after(venueRow);
      }

      detail.querySelector<HTMLButtonElement>('[data-action="open-photo-album-sheet"]')?.addEventListener('click', () => {
        triggerHaptic('tap');
        albumsCtrl.openPhotoAlbumSheet(item.id);
      });

      detail.querySelector<HTMLButtonElement>('.detail-reply-toggle')?.addEventListener('click', () => {
        navigate(getReplyPagePath(item.id));
      });

      const replyList = detail.querySelector<HTMLElement>('#reply-list');
      if (replyList) renderReplies(replyList, replies);

      const replyForm = detail.querySelector<HTMLFormElement>('#reply-form');
      const detailReactionPicker = buildDetailReactionPicker(item, (type) => {
        void reactToItem(item, type, renderDetailContent);
      });
      replyForm?.before(detailReactionPicker);
    };

    renderDetailContent();
    showModal({
      title: 'Chi tiết khoảnh khắc',
      content: detail,
      overlayClass: 'modal-checkin-detail-overlay',
      modalClass: 'modal-checkin-detail',
    });
  }

  if (allItems.length > 0) {
    applySearch();
  }
  void albumsCtrl.reloadAlbums().then(() => {
    const initialId = albumsCtrl.getSelectedAlbumId();
    if (initialId) {
      void ensureSelectedAlbumHydrated(initialId);
    }
  });
  void fetchMemories(1);

  header.querySelector('#refresh-btn')?.addEventListener('click', () => {
    displayedLimit = PAGE_BATCH;
    currentPage = 1;
    hydratedAlbumIds.clear();
    triggerHaptic('tap');
    void albumsCtrl.reloadAlbums();
    void fetchMemories(1, false, true);
    showToast('Đang làm mới kỷ niệm...', 'loading-spark');
  });

  return root;
}
