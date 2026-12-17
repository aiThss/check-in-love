import '../styles/20-pages/checkin.css';
import { enhanceWithGlassTabs } from '../ui/glass-tabs-enhance';
import { attachGlassThumb } from '../ui/glass-thumb';
import '../styles/20-pages/checkin-venue.css';
import { navigate } from '../router';
import { invalidateRoutes } from '../route-invalidation';
import { createCheckin } from '../api/checkins';
import { ApiError } from '../api/client';
import { store } from '../store/index';
import { logger } from '../utils/logger';
import { showToast } from '../components/toast';
import { iconMarkup, type IconName } from '../ui/icons/icons';
import { createButton, createChip } from '../ui/primitives';
import { triggerHaptic } from '../ui/haptics';
import {
  VN_VENUE_CATEGORIES,
  searchVenues,
  suggestVenueFromCaption,
  type VnVenue,
  type VnVenueCategoryKey,
} from '../data/vn-assets';
import { createVnVenueChip } from '../ui/vn-icon';
import { createVoiceRecorderBar, type RecordedVoiceClip, type VoiceRecorderController } from '../ui/voice-recorder';
import { createVoicePlayer } from '../ui/voice-player';
import {
  openCamera,
  openGallery,
  processImage,
  revokePreviewUrl,
  type CameraResult,
} from '../components/camera';

const PHOTO_ASPECT_RATIO = 1;

const VENUE_CATEGORY_RANK = new Map<VnVenueCategoryKey, number>(
  VN_VENUE_CATEGORIES.map((cat, idx) => [cat.id, idx]),
);

const QUICK_MESSAGES = [
  'Đang nhớ người ấy ghê',
  'Đang ăn ngon nè, ước có anh/em',
  'Đang làm việc chăm chỉ lắm',
  'Hôm nay hơi mệt, cần một cái ôm',
  'Đang dạo phố chiều nay',
  'Có chuyện vui muốn kể ngay',
];

export function renderCheckinPage(): HTMLElement {
  const root = document.createElement('div');
  root.className = 'page checkin-page p-checkin animate-fade-in';

  // Header with accessible SVG close button inside form fallback
  const header = document.createElement('header');
  header.className = 'p-checkin-header';
  header.innerHTML = `
    <form action="/app/home" method="get" style="display:flex;margin:0;">
      <button type="submit" id="back-btn" class="c-icon-btn" aria-label="Đóng">${iconMarkup('close', { size: 20 })}</button>
    </form>
    <div class="p-checkin-header__copy">
      <h1>Gửi khoảnh khắc</h1>
      <p>Lưu lại hiện tại của bạn cho người ấy</p>
    </div>
  `;
  root.appendChild(header);

  // Mode Selector Tabs (Zero system emojis — bespoke SVG icons)
  const tabsWrapper = document.createElement('div');
  tabsWrapper.className = 'p-checkin-tabs';
  tabsWrapper.setAttribute('role', 'tablist');
  tabsWrapper.setAttribute('aria-label', 'Chế độ gửi khoảnh khắc');

  const modes: Array<{ id: 'photo' | 'text' | 'random'; icon: IconName; label: string }> = [
    { id: 'photo', icon: 'camera', label: 'Ảnh' },
    { id: 'text', icon: 'edit', label: 'Lời nhắn' },
    { id: 'random', icon: 'dice', label: 'Bất ngờ' },
  ];

  let activeMode: 'photo' | 'text' | 'random' = 'photo';

  modes.forEach((mode) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(mode.id === activeMode));
    tab.className = `tab-btn p-checkin-tab${mode.id === activeMode ? ' active' : ''}`;
    tab.dataset.mode = mode.id;
    tab.innerHTML = `${iconMarkup(mode.icon, { size: 16, variant: mode.id === activeMode ? 'filled' : 'outline' })}<span>${mode.label}</span>`;
    tabsWrapper.appendChild(tab);
  });
  root.appendChild(tabsWrapper);
  attachGlassThumb(tabsWrapper, '.p-checkin-tab');
  enhanceWithGlassTabs(tabsWrapper, '.p-checkin-tab', { full: true });

  // Content Stage Card
  const contentArea = document.createElement('div');
  contentArea.className = 'card p-checkin-card u-grain-surface';
  root.appendChild(contentArea);

  // Form State
  let selectedFile: File | null = null;
  let selectedSourceFile: File | null = null;
  let selectedPreviewUrl: string | null = null;
  let isProcessingPhoto = false;
  let photoCaption = '';
  let textDraft = '';
  let photoSurpriseText = '';
  let includeScratch = true;
  let selectedQuickMsg: string | null = null;
  let selectedVenue: { id: string; name: string } | null = null;
  let venueQuery = '';
  let activeVenueCategory: 'all' | VnVenueCategoryKey = 'all';
  let venuePickerExpanded = false;
  const dismissedVenueIds = new Set<string>();
  let syncVenueSuggestion: (() => void) | null = null;
  let selectedAudioClip: RecordedVoiceClip | null = null;
  let activeAudioRecorder: VoiceRecorderController | null = null;

  function clearSelectedPhoto(): void {
    selectedSourceFile = null;
    selectedFile = null;
    revokePreviewUrl(selectedPreviewUrl);
    selectedPreviewUrl = null;
  }

  function navigateHomeFromCheckin(): void {
    const target = '/app/home';
    try {
      clearSelectedPhoto();
    } catch (error) {
      logger.warn('Failed to clear the selected check-in photo before closing', error);
    }

    try {
      navigate(target);
    } catch (error) {
      logger.error('Failed to navigate away from check-in', error);
      window.location.replace(target);
      return;
    }

    window.setTimeout(() => {
      if (window.location.pathname === '/app/checkin') window.location.replace(target);
    }, 0);
  }

  const closeCheckin = header.querySelector<HTMLButtonElement>('#back-btn');
  if (closeCheckin) {
    let closeRequested = false;
    const handleClose = (event: Event): void => {
      event.preventDefault();
      event.stopPropagation();
      if (closeRequested) return;
      closeRequested = true;
      navigateHomeFromCheckin();
    };
    closeCheckin.addEventListener('pointerup', handleClose);
    closeCheckin.addEventListener('click', handleClose);
  }

  async function applyPhotoTransform(sourceFile: File): Promise<void> {
    isProcessingPhoto = true;
    renderContentForm();

    try {
      const result = await processImage(sourceFile, {
        aspectRatio: PHOTO_ASPECT_RATIO,
        maxSize: 2048,
        quality: 0.9,
      });

      revokePreviewUrl(selectedPreviewUrl);
      selectedFile = result.file;
      selectedPreviewUrl = result.preview;
    } catch {
      showToast('Không thể xử lý ảnh này, thử ảnh JPG/PNG khác nhé.', 'error');
      clearSelectedPhoto();
    } finally {
      isProcessingPhoto = false;
      renderContentForm();
    }
  }

  function selectPhoto(res: CameraResult): void {
    selectedSourceFile = res.file;
    const rawPreview = res.preview;
    void applyPhotoTransform(res.file).then(() => {
      revokePreviewUrl(rawPreview);
    });
  }

  function buildPhotoPayload(file: File, caption: string, clientMutationId: string): FormData {
    const fd = new FormData();
    fd.append('type', 'photo');
    fd.append('clientMutationId', clientMutationId);
    fd.append('includeScratch', includeScratch ? 'true' : 'false');
    fd.append('file', file, file.name || 'checkin-photo.jpg');
    if (caption) {
      fd.append('caption', caption);
    }
    if (includeScratch && photoSurpriseText.trim()) {
      fd.append('surpriseText', photoSurpriseText.trim());
    }
    if (selectedVenue) {
      fd.append('venueId', selectedVenue.id);
      fd.append('venueName', selectedVenue.name);
    }
    if (selectedAudioClip) {
      fd.append('audio', selectedAudioClip.file, selectedAudioClip.file.name || 'polaroid-audio.webm');
      fd.append('audioDurationMs', String(Math.round(selectedAudioClip.durationMs)));
      fd.append('audioWaveform', JSON.stringify(selectedAudioClip.waveform));
    }
    return fd;
  }

  function buildAudioSection(): HTMLElement {
    const box = document.createElement('section');
    box.className = 'p-checkin-audio-box';
    box.setAttribute('aria-label', 'Âm thanh kỷ niệm Polaroid');

    const renderBox = (): void => {
      activeAudioRecorder?.destroy();
      activeAudioRecorder = null;
      box.replaceChildren();

      if (selectedAudioClip) {
        const ready = document.createElement('div');
        ready.className = 'p-checkin-audio-ready';
        ready.appendChild(
          createVoicePlayer({
            audioUrl: selectedAudioClip.blobUrl,
            durationMs: selectedAudioClip.durationMs,
            waveform: selectedAudioClip.waveform,
            compact: true,
            variant: 'polaroid',
          }),
        );
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'p-checkin-audio-remove';
        removeBtn.textContent = 'Xoá âm thanh';
        removeBtn.addEventListener('click', () => {
          if (selectedAudioClip?.blobUrl) URL.revokeObjectURL(selectedAudioClip.blobUrl);
          selectedAudioClip = null;
          renderBox();
        });
        ready.appendChild(removeBtn);
        box.appendChild(ready);
        return;
      }

      const triggerBtn = document.createElement('button');
      triggerBtn.type = 'button';
      triggerBtn.className = 'p-checkin-audio-trigger';
      triggerBtn.innerHTML = '<span>🎤 Thêm âm thanh hiện trường (tối đa 15s)</span>';
      triggerBtn.addEventListener('click', () => {
        box.replaceChildren();
        activeAudioRecorder = createVoiceRecorderBar({
          maxDurationSec: 15,
          confirmLabel: 'Đính kèm',
          onCancel: () => renderBox(),
          onConfirm: (clip) => {
            selectedAudioClip = clip;
            renderBox();
          },
        });
        box.appendChild(activeAudioRecorder.element);
      });
      box.appendChild(triggerBtn);
    };

    renderBox();
    return box;
  }

  function getFilteredVenues(): VnVenue[] {
    const matches = searchVenues(venueQuery, activeVenueCategory);
    if (!venueQuery.trim() && activeVenueCategory === 'all') {
      return [...matches].sort(
        (a, b) => (VENUE_CATEGORY_RANK.get(a.category) ?? 99) - (VENUE_CATEGORY_RANK.get(b.category) ?? 99),
      );
    }
    return matches;
  }

  function buildVenueSection(getCaption: () => string): HTMLElement {
    const section = document.createElement('section');
    section.className = 'p-checkin-venue';
    section.setAttribute('aria-label', 'Đang ở đâu?');

    const renderSectionContent = (): void => {
      section.replaceChildren();

      const head = document.createElement('div');
      head.className = 'p-checkin-venue__head';

      const titleEl = document.createElement('span');
      titleEl.className = 'p-checkin-venue__title';
      titleEl.innerHTML = `${iconMarkup('map', { size: 16 })}<span>Đang ở đâu?</span>`;
      head.appendChild(titleEl);

      if (selectedVenue) {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'p-checkin-venue__toggle-btn';
        toggleBtn.textContent = venuePickerExpanded ? 'Thu gọn' : 'Đổi quán';
        toggleBtn.setAttribute('aria-expanded', String(venuePickerExpanded));
        toggleBtn.addEventListener('click', () => {
          venuePickerExpanded = !venuePickerExpanded;
          triggerHaptic('select');
          renderSectionContent();
        });
        head.appendChild(toggleBtn);
      } else {
        const hint = document.createElement('span');
        hint.className = 'p-checkin-venue__hint';
        hint.textContent = 'Tuỳ chọn';
        head.appendChild(hint);
      }
      section.appendChild(head);

      if (selectedVenue) {
        const selectedWrap = document.createElement('div');
        selectedWrap.className = 'p-checkin-venue__selected';
        selectedWrap.appendChild(
          createVnVenueChip(selectedVenue, {
            size: 22,
            onRemove: () => {
              selectedVenue = null;
              venuePickerExpanded = false;
              triggerHaptic('tap');
              renderSectionContent();
            },
          }),
        );
        section.appendChild(selectedWrap);
      }

      const suggestSlot = document.createElement('div');
      suggestSlot.className = 'p-checkin-venue__suggest';
      suggestSlot.hidden = true;
      section.appendChild(suggestSlot);

      const updateSuggestSlot = (): void => {
        if (selectedVenue) {
          suggestSlot.hidden = true;
          suggestSlot.replaceChildren();
          return;
        }
        const suggested = suggestVenueFromCaption(getCaption());
        if (!suggested || dismissedVenueIds.has(suggested.id)) {
          suggestSlot.hidden = true;
          suggestSlot.replaceChildren();
          return;
        }
        suggestSlot.hidden = false;
        suggestSlot.replaceChildren();

        const label = document.createElement('span');
        label.className = 'p-checkin-venue__suggest-label';
        label.textContent = 'Gợi ý:';

        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'p-checkin-venue__suggest-apply';
        applyBtn.dataset.suggestVenueId = suggested.id;
        applyBtn.setAttribute('aria-label', `Gắn quán ${suggested.name}`);
        applyBtn.appendChild(createVnVenueChip({ id: suggested.id, name: suggested.name }, { size: 22, compact: true }));
        const cta = document.createElement('span');
        cta.className = 'p-checkin-venue__suggest-cta';
        cta.textContent = '+ Gắn';
        applyBtn.appendChild(cta);
        applyBtn.addEventListener('click', () => {
          selectedVenue = { id: suggested.id, name: suggested.name };
          venuePickerExpanded = false;
          triggerHaptic('select');
          renderSectionContent();
        });

        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'p-checkin-venue__suggest-dismiss';
        dismissBtn.setAttribute('aria-label', `Bỏ qua gợi ý ${suggested.name}`);
        dismissBtn.innerHTML = iconMarkup('close', { size: 16 });
        dismissBtn.addEventListener('click', () => {
          dismissedVenueIds.add(suggested.id);
          updateSuggestSlot();
        });

        suggestSlot.append(label, applyBtn, dismissBtn);
      };

      syncVenueSuggestion = updateSuggestSlot;
      updateSuggestSlot();

      if (selectedVenue && !venuePickerExpanded) {
        return;
      }

      const picker = document.createElement('div');
      picker.className = 'p-checkin-venue__picker';

      const searchWrap = document.createElement('div');
      searchWrap.className = 'p-checkin-venue__search';
      searchWrap.innerHTML = `
        ${iconMarkup('search', { size: 16 })}
        <input
          type="search"
          id="venue-search-input"
          class="p-checkin-venue__search-input"
          aria-label="Tìm quán đang ghé"
          placeholder="Tìm quán cà phê, trà sữa, nhà hàng..."
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
        />
        <button type="button" class="p-checkin-venue__search-clear" aria-label="Xóa từ khóa tìm quán" hidden>
          ${iconMarkup('close', { size: 16 })}
        </button>
      `;

      const searchInput = searchWrap.querySelector<HTMLInputElement>('#venue-search-input')!;
      const clearSearchBtn = searchWrap.querySelector<HTMLButtonElement>('.p-checkin-venue__search-clear')!;
      searchInput.value = venueQuery;
      clearSearchBtn.hidden = !venueQuery;

      const catsWrap = document.createElement('div');
      catsWrap.className = 'p-checkin-venue__cats';
      catsWrap.setAttribute('role', 'group');
      catsWrap.setAttribute('aria-label', 'Nhóm địa điểm');

      const venueList = document.createElement('div');
      venueList.className = 'p-checkin-venue__list';

      const renderVenueOptions = (): void => {
        venueList.replaceChildren();
        const matches = getFilteredVenues().slice(0, 32);
        if (matches.length === 0) {
          const empty = document.createElement('p');
          empty.className = 'p-checkin-venue__empty';
          empty.textContent = 'Chưa thấy quán khớp từ khoá này.';
          venueList.appendChild(empty);
          return;
        }
        const frag = document.createDocumentFragment();
        matches.forEach((venue) => {
          const isPicked = selectedVenue?.id === venue.id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `p-checkin-venue__item${isPicked ? ' is-selected' : ''}`;
          btn.dataset.venueOption = venue.id;
          btn.setAttribute('aria-pressed', String(isPicked));
          btn.setAttribute('aria-label', `Chọn quán ${venue.name}`);
          btn.appendChild(createVnVenueChip({ id: venue.id, name: venue.name }, { size: 22, compact: true }));
          btn.addEventListener('click', () => {
            selectedVenue = { id: venue.id, name: venue.name };
            venuePickerExpanded = false;
            triggerHaptic('select');
            renderSectionContent();
          });
          frag.appendChild(btn);
        });
        venueList.appendChild(frag);
      };

      const allCategories: Array<{ id: 'all' | VnVenueCategoryKey; label: string }> = [
        { id: 'all', label: 'Tất cả' },
        ...VN_VENUE_CATEGORIES,
      ];

      const syncCategoryButtons = (): void => {
        catsWrap.querySelectorAll<HTMLButtonElement>('[data-venue-category]').forEach((btn) => {
          const isAct = btn.dataset.venueCategory === activeVenueCategory;
          btn.classList.toggle('is-active', isAct);
          btn.setAttribute('aria-pressed', String(isAct));
        });
      };

      allCategories.forEach((cat) => {
        const isAct = cat.id === activeVenueCategory;
        const catBtn = document.createElement('button');
        catBtn.type = 'button';
        catBtn.className = `p-checkin-venue__cat${isAct ? ' is-active' : ''}`;
        catBtn.dataset.venueCategory = cat.id;
        catBtn.setAttribute('aria-pressed', String(isAct));
        catBtn.textContent = cat.label;
        catBtn.addEventListener('click', () => {
          if (activeVenueCategory === cat.id) return;
          activeVenueCategory = cat.id;
          triggerHaptic('select');
          syncCategoryButtons();
          renderVenueOptions();
        });
        catsWrap.appendChild(catBtn);
      });

      searchInput.addEventListener('input', () => {
        venueQuery = searchInput.value;
        clearSearchBtn.hidden = !venueQuery;
        renderVenueOptions();
      });

      clearSearchBtn.addEventListener('click', () => {
        venueQuery = '';
        searchInput.value = '';
        clearSearchBtn.hidden = true;
        searchInput.focus();
        renderVenueOptions();
      });

      renderVenueOptions();
      picker.append(searchWrap, catsWrap, venueList);
      section.appendChild(picker);
    };

    renderSectionContent();
    return section;
  }

  async function createPhotoCheckinWithRetry(caption: string, clientMutationId: string) {
    if (!selectedFile) {
      throw new Error('NO_PHOTO');
    }

    try {
      return await createCheckin(buildPhotoPayload(selectedFile, caption, clientMutationId));
    } catch (err) {
      if (!(err instanceof ApiError) || err.code !== 'NETWORK_ERROR' || !selectedSourceFile) {
        throw err;
      }

      showToast('Mạng hơi yếu, đang thử bản ảnh gọn hơn...', 'info');
      const fallback = await processImage(selectedSourceFile, {
        aspectRatio: PHOTO_ASPECT_RATIO,
        maxSize: 1080,
        quality: 0.75,
      });

      revokePreviewUrl(selectedPreviewUrl);
      selectedFile = fallback.file;
      selectedPreviewUrl = fallback.preview;
      renderContentForm();

      return createCheckin(buildPhotoPayload(fallback.file, caption, clientMutationId));
    }
  }

  function renderPhotoForm(): void {
    const picker = document.createElement('div');
    picker.className = `photo-composer p-checkin-polaroid${selectedPreviewUrl ? ' has-photo' : ''}`;

    if (selectedPreviewUrl) {
      picker.innerHTML = `
        <img class="photo-composer-image p-checkin-polaroid__img" alt="Ảnh check-in đã chọn" />
        <div class="photo-composer-vignette" aria-hidden="true"></div>
        <div class="photo-composer-topbar p-checkin-polaroid__topbar">
          <button type="button" id="remove-photo" class="photo-icon-button" aria-label="Bỏ chọn ảnh">&times;</button>
        </div>
        <div class="photo-composer-actions p-checkin-polaroid__actions">
          <button id="retake-photo" class="photo-action-button" type="button">Chụp lại</button>
          <button id="change-photo" class="photo-action-button" type="button">Đổi ảnh</button>
        </div>
      `;
      const imgEl = picker.querySelector<HTMLImageElement>('.photo-composer-image');
      if (imgEl) imgEl.src = selectedPreviewUrl;

      picker.querySelector('#remove-photo')?.addEventListener('click', (e) => {
        e.stopPropagation();
        clearSelectedPhoto();
        renderContentForm();
      });
      picker.querySelector('#retake-photo')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openCamera((res) => selectPhoto(res));
      });
      picker.querySelector('#change-photo')?.addEventListener('click', (e) => {
        e.stopPropagation();
        openGallery((res) => selectPhoto(res));
      });
    } else if (isProcessingPhoto) {
      picker.innerHTML = `
        <div class="photo-composer-empty">
          <svg viewBox="0 0 64 76" width="118" height="140" class="l-polaroid" aria-hidden="true">
            <defs>
              <linearGradient id="ciPolGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#ffb3cc"/>
                <stop offset="55%" stop-color="#ff85a1"/>
                <stop offset="100%" stop-color="#c0456c"/>
              </linearGradient>
            </defs>
            <rect width="64" height="76" rx="5" fill="#fff4f7"/>
            <rect class="l-polaroid__photo" x="6" y="6" width="52" height="52" rx="3" fill="url(#ciPolGrad)"/>
            <rect x="10" y="65" width="28" height="3.5" rx="1.75" fill="#c0456c" opacity=".45"/>
          </svg>
          <div class="photo-composer-copy">
            <strong>Đang chuẩn bị ảnh...</strong>
            <span>Đợi một nhịp cho ảnh sắc nét nhé</span>
          </div>
        </div>
      `;
    } else {
      picker.innerHTML = `
        <div class="photo-composer-empty">
          <div class="photo-composer-library-art" aria-hidden="true">
            <svg viewBox="0 0 96 96" width="92" height="92">
              <defs>
                <linearGradient id="libSky" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#ff8ab5"/>
                  <stop offset="52%" stop-color="#ff4d88"/>
                  <stop offset="100%" stop-color="#8b5cf6"/>
                </linearGradient>
              </defs>
              <g transform="rotate(-9 44 50)">
                <rect x="14" y="18" width="52" height="60" rx="8" fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.38)" stroke-width="1.5"/>
              </g>
              <g transform="rotate(5 54 48)">
                <rect x="24" y="14" width="56" height="64" rx="9" fill="#fff9fb" stroke="rgba(255,255,255,0.9)" stroke-width="1.5"/>
                <rect x="30" y="20" width="44" height="42" rx="5" fill="url(#libSky)"/>
                <circle cx="42" cy="31" r="5" fill="#ffeaa7"/>
                <path d="M30 56 L45 41 L56 51 L64 44 L74 56 L74 62 L30 62 Z" fill="rgba(255,255,255,0.88)"/>
                <rect x="34" y="68" width="24" height="3.5" rx="1.75" fill="#e11d48" opacity="0.45"/>
              </g>
            </svg>
          </div>
          <div class="photo-composer-copy">
            <strong>Gửi ảnh cho người ấy</strong>
            <span>Chụp mới hoặc chọn ảnh từ album</span>
          </div>
          <div class="photo-composer-actions photo-composer-actions-empty">
            <button id="camera-photo" class="photo-action-button primary" type="button">Chụp</button>
            <button id="gallery-photo" class="photo-action-button" type="button">Album</button>
          </div>
        </div>
      `;

      picker.querySelector('#camera-photo')?.addEventListener('click', (e) => {
        e.stopPropagation();
        triggerHaptic('tap');
        openCamera((res) => selectPhoto(res));
      });
      picker.querySelector('#gallery-photo')?.addEventListener('click', (e) => {
        e.stopPropagation();
        triggerHaptic('tap');
        openGallery((res) => selectPhoto(res));
      });
    }

    contentArea.appendChild(picker);

    const capGroup = document.createElement('div');
    capGroup.className = 'c-field';
    capGroup.innerHTML = `
      <input
        type="text"
        id="caption-input"
        class="c-input"
        aria-label="Mô tả khoảnh khắc"
        placeholder="Viết vài dòng ngọt ngào..."
        maxlength="280"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="sentences"
        spellcheck="false"
        data-lpignore="true"
        data-form-type="other"
        data-1p-ignore="true"
      />
    `;
    const captionInput = capGroup.querySelector<HTMLInputElement>('#caption-input');
    if (captionInput) {
      captionInput.value = photoCaption;
      captionInput.addEventListener('input', () => {
        photoCaption = captionInput.value;
        syncVenueSuggestion?.();
      });
    }
    contentArea.appendChild(capGroup);
    contentArea.appendChild(buildVenueSection(() => photoCaption));
    contentArea.appendChild(buildAudioSection());

    // Love Foil Scratch Toggle
    const scratchToggle = document.createElement('button');
    scratchToggle.type = 'button';
    scratchToggle.className = `checkin-scratch-toggle p-checkin-scratch${includeScratch ? ' is-on' : ''}`;
    scratchToggle.setAttribute('aria-pressed', String(includeScratch));
    scratchToggle.setAttribute('aria-expanded', String(includeScratch));
    scratchToggle.setAttribute('aria-controls', 'surprise-text-group');
    scratchToggle.innerHTML = `
      <span class="p-checkin-scratch__lead">
        ${iconMarkup('scratch-card', { size: 20, variant: includeScratch ? 'filled' : 'outline' })}
        <span>Lớp cào bất ngờ (Love Foil)</span>
      </span>
      <span class="p-checkin-scratch__pill">${includeScratch ? 'Đang bật' : 'Đang tắt'}</span>
    `;
    scratchToggle.addEventListener('click', () => {
      includeScratch = !includeScratch;
      triggerHaptic('select');
      renderContentForm();
    });
    contentArea.appendChild(scratchToggle);

    if (includeScratch) {
      const surpriseTextGroup = document.createElement('div');
      surpriseTextGroup.className = 'c-field checkin-scratch-message';
      surpriseTextGroup.id = 'surprise-text-group';
      surpriseTextGroup.innerHTML = `
        <input
          type="text"
          id="surprise-text-input"
          class="c-input"
          aria-label="Lời nhắn trên lớp cào"
          placeholder="Lời nhắn hiển thị trước khi cào"
          maxlength="120"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="sentences"
          spellcheck="false"
          data-lpignore="true"
          data-form-type="other"
          data-1p-ignore="true"
        />
      `;
      const surpriseTextInput = surpriseTextGroup.querySelector<HTMLInputElement>('#surprise-text-input');
      if (surpriseTextInput) {
        surpriseTextInput.value = photoSurpriseText;
        surpriseTextInput.addEventListener('input', () => {
          photoSurpriseText = surpriseTextInput.value;
        });
      }
      contentArea.appendChild(surpriseTextGroup);
    }

    const chipsWrapper = document.createElement('div');
    chipsWrapper.className = 'p-checkin-chips';
    QUICK_MESSAGES.forEach((msg) => {
      const chip = createChip({
        label: msg,
        selected: selectedQuickMsg === msg,
        interactive: true,
        onClick: () => {
          if (selectedQuickMsg === msg) {
            selectedQuickMsg = null;
          } else {
            selectedQuickMsg = msg;
            photoCaption = msg;
          }
          renderContentForm();
        },
      });
      chipsWrapper.appendChild(chip);
    });
    contentArea.appendChild(chipsWrapper);
  }

  function renderContentForm(): void {
    contentArea.replaceChildren();

    if (activeMode === 'photo') {
      renderPhotoForm();
      return;
    }

    if (activeMode === 'text') {
      const textGroup = document.createElement('div');
      textGroup.className = 'c-field';
      textGroup.innerHTML = `
        <label class="c-field__label" for="text-input">Viết đôi lời gửi người ấy</label>
        <textarea id="text-input" class="c-textarea" rows="5" placeholder="Hôm nay của bạn thế nào? Kể cho người ấy nghe nhé..." maxlength="280"></textarea>
      `;
      const textarea = textGroup.querySelector<HTMLTextAreaElement>('#text-input');
      if (textarea) {
        textarea.value = textDraft;
        textarea.addEventListener('input', () => {
          textDraft = textarea.value;
          syncVenueSuggestion?.();
        });
      }
      contentArea.appendChild(textGroup);
      contentArea.appendChild(buildVenueSection(() => textDraft));

      const chipsWrapper = document.createElement('div');
      chipsWrapper.className = 'p-checkin-chips';
      QUICK_MESSAGES.forEach((msg) => {
        const chip = createChip({
          label: msg,
          interactive: true,
          onClick: () => {
            const targetArea = contentArea.querySelector<HTMLTextAreaElement>('#text-input');
            if (targetArea) {
              targetArea.value = msg;
              textDraft = msg;
              syncVenueSuggestion?.();
              targetArea.focus();
            }
          },
        });
        chipsWrapper.appendChild(chip);
      });
      contentArea.appendChild(chipsWrapper);
      return;
    }

    syncVenueSuggestion = null;

    const randomCard = document.createElement('div');
    randomCard.className = 'p-checkin-empty';
    randomCard.innerHTML = `
      <div class="p-checkin-empty__lens">${iconMarkup('dice', { size: 32, variant: 'filled' })}</div>
      <div class="p-checkin-empty__copy">
        <strong>Trò chơi & Gợi ý ngẫu nhiên</strong>
        <span>Bốc câu hỏi sâu sắc, thử thách dễ thương hoặc ý tưởng hẹn hò cho hai bạn.</span>
      </div>
    `;
    randomCard.appendChild(
      createButton({
        label: 'Mở hộp Bất ngờ',
        variant: 'primary',
        pill: true,
        leadingIcon: 'sparkle',
        onClick: () => navigate('/app/random'),
      }).element,
    );
    contentArea.appendChild(randomCard);
  }

  tabsWrapper.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.tab-btn');
    if (!btn) return;
    const mode = btn.dataset.mode as 'photo' | 'text' | 'random' | undefined;
    if (!mode || mode === activeMode) return;

    activeMode = mode;
    triggerHaptic('select');
    tabsWrapper.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((b) => {
      const m = b.dataset.mode as 'photo' | 'text' | 'random';
      const isAct = m === activeMode;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', String(isAct));
      const modeDef = modes.find((item) => item.id === m);
      if (modeDef) {
        b.innerHTML = `${iconMarkup(modeDef.icon, { size: 16, variant: isAct ? 'filled' : 'outline' })}<span>${modeDef.label}</span>`;
      }
    });

    renderContentForm();
  });

  renderContentForm();

  // Sticky Primary Send Button
  const sendBtn = document.createElement('button');
  sendBtn.type = 'button';
  sendBtn.className = 'c-btn c-btn--primary c-btn--lg p-checkin-submit';

  function resetSendButton(): void {
    sendBtn.disabled = false;
    sendBtn.innerHTML = `${iconMarkup('send', { size: 20 })}<span>Gửi ngay cho người ấy</span>`;
  }
  resetSendButton();
  root.appendChild(sendBtn);

  function setSendProgressState(label: string): void {
    sendBtn.disabled = true;
    sendBtn.innerHTML = `
      <svg class="p-checkin-ring" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke-opacity="0.25"></circle>
        <path d="M12 3a9 9 0 0 1 9 9" stroke-linecap="round"></path>
      </svg>
      <span>${label}</span>
    `;
  }

  sendBtn.addEventListener('click', async () => {
    let payload: FormData | Record<string, unknown>;
    const clientMutationId = `checkin:${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;

    if (activeMode === 'photo') {
      if (isProcessingPhoto) {
        showToast('Ảnh đang được chuẩn bị, chờ một nhịp nhé.', 'info');
        return;
      }
      if (!selectedFile) {
        showToast('Hãy chụp hoặc chọn một tấm ảnh trước nhé!', 'error');
        return;
      }
      const caption = root.querySelector<HTMLInputElement>('#caption-input')?.value.trim();
      photoCaption = caption ?? '';
      payload = buildPhotoPayload(selectedFile, photoCaption, clientMutationId);
    } else if (activeMode === 'text') {
      const text = root.querySelector<HTMLTextAreaElement>('#text-input')?.value.trim();
      if (!text) {
        showToast('Nội dung lời nhắn chưa được nhập!', 'error');
        return;
      }
      textDraft = text;
      payload = {
        type: 'text',
        caption: text,
        clientMutationId,
        ...(selectedVenue ? { venueId: selectedVenue.id, venueName: selectedVenue.name } : {}),
      };
    } else {
      navigate('/app/random');
      return;
    }

    setSendProgressState('Đang gửi khoảnh khắc...');

    try {
      const result = activeMode === 'photo'
        ? await createPhotoCheckinWithRetry(photoCaption, clientMutationId)
        : await createCheckin(payload);
      if (typeof result.streak === 'number') {
        const current = store.get();
        if (current.couple) {
          store.set({ couple: { ...current.couple, streak: result.streak } });
        }
      }

      triggerHaptic('confirm');
      showHeartBurstEffect();
      showToast('Đã gửi khoảnh khắc thành công!', 'success');

      selectedVenue = null;
      venueQuery = '';
      activeVenueCategory = 'all';
      venuePickerExpanded = false;
      dismissedVenueIds.clear();
      textDraft = '';
      if (activeMode === 'photo') {
        clearSelectedPhoto();
        photoCaption = '';
        photoSurpriseText = '';
        includeScratch = true;
        selectedQuickMsg = null;
      }
      renderContentForm();
      resetSendButton();
      invalidateRoutes('/app/checkin');

      setTimeout(() => {
        navigate('/app/home');
      }, 650);
    } catch (err) {
      logger.error('Failed to submit check-in', err);
      showToast((err as Error).message || 'Gửi check-in thất bại!', 'error');
      resetSendButton();
    }
  });

  // Bespoke SVG Heart-Burst Celebration (<= 2KB, respects reduced-motion)
  function showHeartBurstEffect(): void {
    if (document.documentElement.getAttribute('data-reduced-motion') === 'true') return;

    let burstContainer = document.getElementById('heart-burst-container');
    if (!burstContainer) {
      burstContainer = document.createElement('div');
      burstContainer.id = 'heart-burst-container';
      burstContainer.className = 'p-heart-burst-layer';
      document.body.appendChild(burstContainer);
    }

    const rect = sendBtn.getBoundingClientRect();
    let x = rect.left + rect.width / 2;
    let y = rect.top + rect.height / 2;
    if (!x || !y || Number.isNaN(x) || Number.isNaN(y)) {
      x = window.innerWidth / 2;
      y = window.innerHeight / 2;
    }

    const svgIcons: IconName[] = ['heart', 'heart-burst', 'sparkle'];
    for (let i = 0; i < 14; i++) {
      const particle = document.createElement('div');
      particle.className = 'p-burst-svg';
      const chosen = svgIcons[i % svgIcons.length];
      particle.innerHTML = iconMarkup(chosen, { size: 20, variant: 'filled' });

      const angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
      const distance = 64 + Math.random() * 110;
      const tx = Math.round(Math.cos(angle) * distance);
      const ty = Math.round(Math.sin(angle) * distance - 44);
      const scale = (0.65 + Math.random() * 0.65).toFixed(2);
      const rot = Math.round(-36 + Math.random() * 72);

      particle.style.left = `${x}px`;
      particle.style.top = `${y}px`;
      particle.style.setProperty('--tx', `${tx}px`);
      particle.style.setProperty('--ty', `${ty}px`);
      particle.style.setProperty('--scale', scale);
      particle.style.setProperty('--rot', `${rot}deg`);

      burstContainer.appendChild(particle);
      particle.addEventListener('animationend', () => particle.remove(), { once: true });
    }
  }

  return root;
}
