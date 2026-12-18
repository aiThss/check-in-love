import '../styles/20-pages/recap.css';
import '../styles/20-pages/recap-slides.css';
import '../styles/20-pages/recap-archive.css';
import { getRecap, getRecapPeriods, type RecapDto } from '../api/recap';
import { openPolaroidCoverModal } from '../components/polaroid-cover';
import { showToast } from '../components/toast';
import { navigate, type RoutePage } from '../router';
import { store } from '../store/index';
import { formatDateDdMmYyyy } from '../ui/date-wheel';
import { enhanceDownloadButton } from '../ui/download-pill';
import { createSkeleton } from '../ui/feedback';
import { createSegmentedControl } from '../ui/forms';
import { triggerHaptic } from '../ui/haptics';
import { iconMarkup } from '../ui/icons/icons';
import { getResolvedTheme, isReducedMotionActive } from '../ui/theme/index';
import { createVnLineIcon, createVnVenueChip } from '../ui/vn-icon';
import {
  renderRecapPosterBlob,
  triggerBlobDownload,
  type RecapPosterTheme,
} from '../utils/recap-poster';
import {
  getActiveYearlyRecapWindow,
  hasSavedYearlyRecap,
  markYearlyRecapCompleted,
  YEARLY_RECAP_SAVED_EVENT,
} from '../utils/yearly-recap';

const SLIDE_COUNT = 6;
const STORY_AUTO_MS = 6500;

const CHAPTER_LABELS = [
  '01 · Ấn phẩm kỷ niệm',
  '02 · Nhịp khoảnh khắc',
  '03 · Hương vị & Hành trình',
  '04 · Ngôn ngữ cảm xúc',
  '05 · Khoảnh khắc vàng',
  '06 · Lưu giữ kỷ niệm',
] as const;

const POSTER_THEMES: ReadonlyArray<{ id: RecapPosterTheme; label: string }> = [
  { id: 'cream', label: 'Giấy Kem' },
  { id: 'obsidian', label: 'Đêm Than Chì' },
  { id: 'sunset', label: 'Hoàng Hôn' },
];

function isTestOrReducedMotion(): boolean {
  const env = (import.meta as unknown as { env?: { VITEST?: boolean; MODE?: string } }).env;
  if (env?.VITEST || env?.MODE === 'test') return true;
  if (isReducedMotionActive()) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  }
  return false;
}

function escapeHtml(value: string | undefined): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function nameInitial(name: string): string {
  const clean = name.trim();
  return clean ? clean.charAt(0).toUpperCase() : '♥';
}

function animateCountUp(el: HTMLElement | null, target: number): void {
  if (!el || target <= 0 || isTestOrReducedMotion()) {
    if (el) el.textContent = String(target);
    return;
  }
  const duration = 620;
  const start = performance.now();
  el.textContent = '0';
  const step = (now: number) => {
    if (!el.isConnected) return;
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = String(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(step);
    else el.textContent = String(target);
  };
  requestAnimationFrame(step);
}

function getPreviousMonthKey(now: Date = new Date()): string {
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

function dismissKeyForMonth(monthKey: string): string {
  return `lovecheck_ui_v2_recap_dismissed_${monthKey}`;
}

function dismissKeyForYear(year: string): string {
  return `lovecheck_ui_v2_yearly_recap_dismissed_${year}`;
}

function mountYearlyRecapNudge(
  slot: HTMLElement,
  year: string,
  options: { dismissible: boolean },
): void {
  void getRecap(year)
    .then((recap) => {
      if (!slot.isConnected) return;
      if (recap.checkins.total === 0 && recap.messages.total === 0 && recap.couple.daysTogether <= 0) {
        return;
      }
      const alreadySaved = hasSavedYearlyRecap(year);
      const card = document.createElement('div');
      card.className = 'p-home-recap-nudge is-yearly';
      card.dataset.yearlyRecap = year;
      card.innerHTML = `
        <button type="button" class="p-home-recap-nudge__body" aria-label="Mở Check-in-Love Recap ${escapeHtml(year)}">
          <span class="p-home-recap-nudge__emoji" aria-hidden="true">${escapeHtml(recap.award.emoji || '✨')}</span>
          <span class="p-home-recap-nudge__copy">
            <span class="p-home-recap-nudge__tag">Check-in-Love Recap ${escapeHtml(year)}</span>
            <strong>Nhìn lại 1 năm yêu thương qua</strong>
            <span>${
              alreadySaved
                ? `${recap.checkins.total} khoảnh khắc · Đã lưu trong Kỷ niệm → Recap ${escapeHtml(year)}`
                : `${recap.checkins.total} khoảnh khắc · ${recap.messages.total} tin nhắn · Xem hết để lưu`
            }</span>
          </span>
        </button>
        ${
          options.dismissible
            ? `<button type="button" class="p-home-recap-nudge__close" aria-label="Đóng thông báo Recap ${escapeHtml(year)}">${iconMarkup('close', { size: 16 })}</button>`
            : ''
        }
      `;

      card.querySelector('.p-home-recap-nudge__body')?.addEventListener('click', () => {
        triggerHaptic('tap');
        navigate(`/app/recap?period=${encodeURIComponent(year)}`);
      });
      card.querySelector('.p-home-recap-nudge__close')?.addEventListener('click', () => {
        try {
          localStorage.setItem(dismissKeyForYear(year), '1');
        } catch {
          // ignore
        }
        slot.replaceChildren();
      });

      slot.replaceChildren(card);
    })
    .catch(() => {
      // Non-critical seasonal banner
    });
}

/**
 * Compact dismissible banner shown on Home:
 * 1. During Yearly Check-in-Love Recap window (19–31/12/2026; 15–31/12 from 2027 onward, VN time),
 *    shows the festive "Check-in-Love Recap 20xx — Nhìn lại 1 năm qua" banner.
 * 2. Otherwise during the first 5 days of a new month, shows the previous month's Recap nudge.
 */
export function renderHomeRecapNudge(now: Date = new Date()): HTMLElement {
  const slot = document.createElement('div');
  slot.className = 'p-home-recap-slot';

  if (!store.isAuthenticated()) return slot;

  const yearlyWindow = getActiveYearlyRecapWindow(now);
  if (yearlyWindow) {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(dismissKeyForYear(yearlyWindow.year)) === '1';
    } catch {
      dismissed = false;
    }
    if (!dismissed) {
      mountYearlyRecapNudge(slot, yearlyWindow.year, { dismissible: true });
      return slot;
    }
  }

  if (now.getDate() > 5) return slot;

  const prevMonth = getPreviousMonthKey(now);
  try {
    if (localStorage.getItem(dismissKeyForMonth(prevMonth)) === '1') return slot;
  } catch {
    return slot;
  }

  void getRecap(prevMonth)
    .then((recap) => {
      if (!slot.isConnected || recap.checkins.total < 3) return;
      const card = document.createElement('div');
      card.className = 'p-home-recap-nudge';
      card.innerHTML = `
        <button type="button" class="p-home-recap-nudge__body" aria-label="Mở nhìn lại ${escapeHtml(recap.label)}">
          <span class="p-home-recap-nudge__emoji" aria-hidden="true">${escapeHtml(recap.award.emoji)}</span>
          <span class="p-home-recap-nudge__copy">
            <strong>Ấn phẩm ${escapeHtml(recap.label)} đã sẵn sàng!</strong>
            <span>${recap.checkins.total} khoảnh khắc · Lướt Story & tải Poster 9:16</span>
          </span>
        </button>
        <button type="button" class="p-home-recap-nudge__close" aria-label="Đóng thông báo nhìn lại">
          ${iconMarkup('close', { size: 16 })}
        </button>
      `;

      card.querySelector('.p-home-recap-nudge__body')?.addEventListener('click', () => {
        triggerHaptic('tap');
        navigate(`/app/recap?period=${encodeURIComponent(prevMonth)}`);
      });
      card.querySelector('.p-home-recap-nudge__close')?.addEventListener('click', () => {
        try {
          localStorage.setItem(dismissKeyForMonth(prevMonth), '1');
        } catch {
          // ignore
        }
        slot.replaceChildren();
      });

      slot.replaceChildren(card);
    })
    .catch(() => {
      // Non-critical Home banner
    });

  return slot;
}

/**
 * Seasonal banner inside Memories during the Yearly Recap window (19–31/12/2026;
 * 15–31/12 from 2027 onward) shown until the user finishes watching the recap,
 * after which it moves into the permanent "Recap - Recap 20xx" archive beside "+ Tạo album".
 */
export function renderMemoriesYearlyRecapBanner(now: Date = new Date()): {
  element: HTMLElement;
  sync: () => void;
  destroy: () => void;
} {
  const slot = document.createElement('div');
  slot.className = 'p-memories-yearly-slot';

  const sync = () => {
    const win = getActiveYearlyRecapWindow(now);
    if (!win || !store.isAuthenticated() || hasSavedYearlyRecap(win.year)) {
      slot.replaceChildren();
      return;
    }
    if (slot.querySelector(`[data-yearly-recap="${win.year}"]`)) return;
    mountYearlyRecapNudge(slot, win.year, { dismissible: false });
  };

  const onSaved = () => sync();
  if (typeof window !== 'undefined') {
    window.addEventListener(YEARLY_RECAP_SAVED_EVENT, onSaved);
  }
  sync();

  return {
    element: slot,
    sync,
    destroy: () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(YEARLY_RECAP_SAVED_EVENT, onSaved);
      }
    },
  };
}

function readPeriodFromUrl(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('period');
  } catch {
    return null;
  }
}

export function renderRecapPage(): RoutePage {
  const page = document.createElement('div');
  page.className = 'page p-recap animate-fade-in';

  let mode: 'month' | 'year' = 'month';
  let months: string[] = [];
  let years: string[] = [];
  let selectedPeriod = readPeriodFromUrl() || '';
  if (/^\d{4}$/.test(selectedPeriod)) mode = 'year';

  let recapData: RecapDto | null = null;
  let activeSlide = 0;
  let slideDir: 'next' | 'prev' = 'next';
  let deckPhotoIdx = 0;
  let posterTheme: RecapPosterTheme = getResolvedTheme(store.get().theme) === 'dark' ? 'obsidian' : 'cream';
  let loading = true;
  let autoPlay = !isTestOrReducedMotion();
  let isHeld = false;
  let autoTimer: number | null = null;
  let autoRemainingMs = STORY_AUTO_MS;
  let autoStartedAt = 0;
  const toastedSavedYears = new Set<string>();

  // Header
  const header = document.createElement('header');
  header.className = 'p-recap-header';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'c-icon-btn';
  backBtn.setAttribute('aria-label', 'Quay lại Kỷ niệm');
  backBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
  backBtn.addEventListener('click', () => {
    triggerHaptic('tap');
    navigate('/app/memories');
  });

  const titleCopy = document.createElement('div');
  titleCopy.className = 'p-recap-header__copy';
  const headerEyebrow = document.createElement('span');
  headerEyebrow.className = 'p-recap-header__eyebrow';
  headerEyebrow.textContent = mode === 'year' ? `Check-in-Love Recap ${selectedPeriod || ''}`.trim() : 'Love Monograph';
  const headerTitle = document.createElement('h1');
  headerTitle.className = 'p-recap-header__title';
  headerTitle.textContent = mode === 'year' ? 'Recap 1 năm qua' : 'Nhìn lại yêu thương';
  titleCopy.append(headerEyebrow, headerTitle);

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'p-recap-play-btn';

  function syncPlayButton(): void {
    playBtn.classList.toggle('is-playing', autoPlay);
    playBtn.setAttribute('aria-pressed', String(autoPlay));
    playBtn.setAttribute('aria-label', autoPlay ? 'Tạm dừng tự động chuyển thẻ' : 'Phát tự động chuyển thẻ');
    playBtn.innerHTML = autoPlay
      ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>'
      : '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5-11-6.5z"/></svg>';
  }
  syncPlayButton();

  playBtn.addEventListener('click', () => {
    autoPlay = !autoPlay;
    triggerHaptic('select');
    syncPlayButton();
    renderStage();
  });

  header.append(backBtn, titleCopy, playBtn);

  // Period selector bar
  const controls = document.createElement('div');
  controls.className = 'p-recap-controls';

  const modeSeg = createSegmentedControl<'month' | 'year'>({
    ariaLabel: 'Chọn chu kỳ nhìn lại',
    value: mode,
    fullWidth: true,
    items: [
      { value: 'month', label: 'Theo tháng' },
      { value: 'year', label: 'Cả năm' },
    ],
    onChange: (next) => {
      mode = next;
      const list = mode === 'year' ? years : months;
      if (list.length > 0 && !list.includes(selectedPeriod)) {
        selectedPeriod = list[0]!;
      }
      void loadRecap(selectedPeriod);
    },
  });

  const periodNav = document.createElement('div');
  periodNav.className = 'p-recap-period-nav';

  const prevPeriodBtn = document.createElement('button');
  prevPeriodBtn.type = 'button';
  prevPeriodBtn.className = 'c-icon-btn p-recap-nav-btn';
  prevPeriodBtn.setAttribute('aria-label', 'Kỳ trước');
  prevPeriodBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';

  const periodLabel = document.createElement('strong');
  periodLabel.className = 'p-recap-period-label';
  periodLabel.textContent = 'Đang tải...';

  const nextPeriodBtn = document.createElement('button');
  nextPeriodBtn.type = 'button';
  nextPeriodBtn.className = 'c-icon-btn p-recap-nav-btn';
  nextPeriodBtn.setAttribute('aria-label', 'Kỳ sau');
  nextPeriodBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

  periodNav.append(prevPeriodBtn, periodLabel, nextPeriodBtn);
  controls.append(modeSeg.element, periodNav);

  // Story stage container
  const stage = document.createElement('main');
  stage.className = 'p-recap-stage';
  stage.style.setProperty('--recap-story-ms', `${STORY_AUTO_MS}ms`);

  page.append(header, controls, stage);

  function clearAutoTimer(): void {
    if (autoTimer !== null) {
      window.clearTimeout(autoTimer);
      autoTimer = null;
    }
  }

  function startAutoTimer(ms = STORY_AUTO_MS): void {
    clearAutoTimer();
    if (!autoPlay || isHeld || loading || !recapData || activeSlide >= SLIDE_COUNT - 1 || isTestOrReducedMotion()) {
      return;
    }
    autoRemainingMs = ms;
    autoStartedAt = Date.now();
    autoTimer = window.setTimeout(() => {
      autoTimer = null;
      if (!page.isConnected || !autoPlay || isHeld) return;
      goToSlide(activeSlide + 1, 'next');
    }, ms);
  }

  function pauseForHold(): void {
    if (isHeld) return;
    isHeld = true;
    stage.classList.add('is-held');
    if (autoTimer !== null) {
      const elapsed = Date.now() - autoStartedAt;
      autoRemainingMs = Math.max(400, autoRemainingMs - elapsed);
      clearAutoTimer();
    }
  }

  function resumeFromHold(): void {
    if (!isHeld) return;
    isHeld = false;
    stage.classList.remove('is-held');
    if (autoPlay && activeSlide < SLIDE_COUNT - 1) {
      startAutoTimer(autoRemainingMs);
    }
  }

  function goToSlide(nextIndex: number, dir?: 'next' | 'prev'): void {
    const clamped = Math.max(0, Math.min(SLIDE_COUNT - 1, nextIndex));
    slideDir = dir ?? (clamped >= activeSlide ? 'next' : 'prev');
    activeSlide = clamped;
    triggerHaptic('select');
    renderStage();
  }

  function syncPeriodNavButtons(): void {
    const list = mode === 'year' ? years : months;
    const idx = list.indexOf(selectedPeriod);
    prevPeriodBtn.disabled = idx < 0 || idx >= list.length - 1;
    nextPeriodBtn.disabled = idx <= 0;
  }

  prevPeriodBtn.addEventListener('click', () => {
    const list = mode === 'year' ? years : months;
    const idx = list.indexOf(selectedPeriod);
    if (idx >= 0 && idx < list.length - 1) {
      triggerHaptic('select');
      selectedPeriod = list[idx + 1]!;
      void loadRecap(selectedPeriod);
    }
  });

  nextPeriodBtn.addEventListener('click', () => {
    const list = mode === 'year' ? years : months;
    const idx = list.indexOf(selectedPeriod);
    if (idx > 0) {
      triggerHaptic('select');
      selectedPeriod = list[idx - 1]!;
      void loadRecap(selectedPeriod);
    }
  });

  function buildMasthead(data: RecapDto, slideIndex: number): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'p-recap-masthead';
    bar.innerHTML = `
      <span class="p-recap-masthead__chapter">${CHAPTER_LABELS[slideIndex]}</span>
      <span>${escapeHtml(data.period)}</span>
    `;
    return bar;
  }

  function buildAvatarChip(name: string, avatarUrl?: string): HTMLElement {
    const el = document.createElement('span');
    el.className = 'p-recap-couple-avatar';
    if (avatarUrl) {
      const img = document.createElement('img');
      img.src = avatarUrl;
      img.alt = `Ảnh đại diện ${name}`;
      img.decoding = 'async';
      el.appendChild(img);
    } else {
      el.textContent = nameInitial(name);
    }
    return el;
  }

  function buildSlideContent(data: RecapDto, slideIndex: number): HTMLElement {
    const card = document.createElement('section');
    card.className = `p-recap-card p-recap-card--s${slideIndex + 1}${slideDir === 'prev' ? ' is-dir-prev' : ''}`;
    card.dataset.slideIndex = String(slideIndex);
    card.appendChild(buildMasthead(data, slideIndex));

    const body = document.createElement('div');
    body.className = 'p-recap-card-body';

    // ── Chapter 1: Editorial Monograph Cover ──
    if (slideIndex === 0) {
      const avatars = document.createElement('div');
      avatars.className = 'p-recap-couple-ring';
      avatars.append(
        buildAvatarChip(data.couple.myName, data.couple.myAvatarUrl),
        buildAvatarChip(data.couple.partnerName, data.couple.partnerAvatarUrl),
      );
      const heartPin = document.createElement('span');
      heartPin.className = 'p-recap-couple-heart';
      heartPin.setAttribute('aria-hidden', 'true');
      heartPin.textContent = '♥';
      avatars.appendChild(heartPin);

      const copy = document.createElement('div');
      const coverTitle = data.kind === 'year' ? `Recap ${data.period}` : data.label;
      const coverSub =
        data.kind === 'year'
          ? `1 năm yêu thương của ${data.couple.myName} & ${data.couple.partnerName}`
          : `${data.couple.myName} & ${data.couple.partnerName}`;
      copy.innerHTML = `
        <h2 class="p-recap-big-title">${escapeHtml(coverTitle)}</h2>
        <p class="p-recap-sub" style="margin-top:6px;">${escapeHtml(coverSub)}</p>
      `;

      const pills = document.createElement('div');
      pills.className = 'p-recap-pill-row';
      if (data.couple.daysTogether > 0) {
        pills.innerHTML += `<span class="p-recap-gold-pill">${data.couple.daysTogether} ngày bên nhau</span>`;
      }
      if (data.checkins.activeDays && data.checkins.activeDays > 0) {
        pills.innerHTML += `<span class="p-recap-soft-pill">${data.checkins.activeDays} ngày kết nối</span>`;
      }

      const seal = document.createElement('div');
      seal.className = 'p-recap-award-seal';
      seal.innerHTML = `
        <span class="p-recap-award-seal__emoji" aria-hidden="true">${escapeHtml(data.award.emoji)}</span>
        <div class="p-recap-award-seal__copy">
          <strong>${escapeHtml(data.award.title)}</strong>
          <span>${escapeHtml(data.award.subtitle)}</span>
        </div>
      `;

      body.append(avatars, copy, pills, seal);
      card.appendChild(body);
      return card;
    }

    // ── Chapter 2: Rhythm of Moments ──
    if (slideIndex === 1) {
      const total = data.checkins.total;
      const myPct = total > 0 ? Math.round((data.checkins.myCount / total) * 100) : 50;
      const partnerPct = 100 - myPct;
      const timeSlot = data.checkins.favoriteTimeSlot;
      const thirdMetricLabel = timeSlot ? 'Khung giờ yêu' : 'Ngày kết nối';
      const thirdMetricVal = timeSlot
        ? `${timeSlot.emoji} ${timeSlot.label}`
        : `${data.checkins.activeDays ?? 0} ngày`;

      const yearBarsHtml = (() => {
        if (data.kind !== 'year' || !data.monthlyBreakdown || data.monthlyBreakdown.length !== 12) return '';
        const maxVal = Math.max(1, ...data.monthlyBreakdown.map((m) => m.count));
        const peakM = data.peakMonth?.month ?? -1;
        return `
          <div class="p-recap-year-bars" aria-label="Nhịp check-in 12 tháng trong năm">
            <div class="p-recap-year-bars__head">
              <span>Nhịp 12 tháng · ${escapeHtml(data.period)}</span>
              <span>${data.peakMonth ? `Đỉnh cao: Tháng ${data.peakMonth.month} (${data.peakMonth.count})` : 'Khởi đầu mới'}</span>
            </div>
            <div class="p-recap-year-bars__grid">
              ${data.monthlyBreakdown
                .map((m) => {
                  const pct = m.count > 0 ? Math.max(16, Math.round((m.count / maxVal) * 100)) : 8;
                  return `<div class="p-recap-year-bar${m.month === peakM ? ' is-peak' : ''}"><span class="p-recap-year-bar__fill" style="height:${pct}%"></span><span class="p-recap-year-bar__lbl">T${m.month}</span></div>`;
                })
                .join('')}
            </div>
          </div>
        `;
      })();

      body.innerHTML = `
        <div class="p-recap-stat-hero" data-count-target="${total}">${total}</div>
        <p class="p-recap-sub">khoảnh khắc đã lưu · ${data.checkins.photos} ảnh Polaroid &amp; ${data.checkins.texts} ghi chú</p>
        <div class="p-recap-split">
          <div class="p-recap-split__labels">
            <span>${escapeHtml(data.couple.myName)}: <strong>${data.checkins.myCount}</strong> (${myPct}%)</span>
            <span>${escapeHtml(data.couple.partnerName)}: <strong>${data.checkins.partnerCount}</strong> (${partnerPct}%)</span>
          </div>
          <div class="p-recap-split__bar">
            <span class="p-recap-split__mine" style="width:${myPct}%"></span>
            <span class="p-recap-split__partner" style="width:${partnerPct}%"></span>
          </div>
        </div>
        ${yearBarsHtml}
        <div class="p-recap-archival-grid">
          <div class="p-recap-archival-cell">
            <small>Giữ lửa</small>
            <strong>🔥 ${data.couple.currentStreak} ngày</strong>
          </div>
          <div class="p-recap-archival-cell">
            <small>Rộn ràng nhất</small>
            <strong>${data.checkins.busiestDay ? `${formatDateDdMmYyyy(data.checkins.busiestDay.date).slice(0, 5)} (${data.checkins.busiestDay.count})` : 'Đang chờ'}</strong>
          </div>
          <div class="p-recap-archival-cell">
            <small>${thirdMetricLabel}</small>
            <strong>${escapeHtml(thirdMetricVal)}</strong>
          </div>
        </div>
      `;
      animateCountUp(body.querySelector('.p-recap-stat-hero'), total);
      card.appendChild(body);
      return card;
    }

    // ── Chapter 3: Taste & Wanderlust Passport ──
    if (slideIndex === 2) {
      const heading = document.createElement('h2');
      heading.className = 'p-recap-slide-title';
      heading.textContent = 'Những nơi hai đứa ghé qua';
      body.appendChild(heading);

      const venuesWrap = document.createElement('div');
      venuesWrap.className = 'p-recap-venues';
      if (data.topVenues.length === 0) {
        const emptyV = document.createElement('p');
        emptyV.className = 'p-recap-sub';
        emptyV.textContent = 'Chưa gắn thẻ quán quen nào trong kỳ này — thử gắn "Đang ở đâu?" khi check-in nhé!';
        venuesWrap.appendChild(emptyV);
      } else {
        data.topVenues.forEach((v, idx) => {
          const row = document.createElement('div');
          row.className = `p-recap-venue-row${idx === 0 ? ' is-top' : ''}`;
          const lead = document.createElement('div');
          lead.className = 'p-recap-venue-lead';
          const rank = document.createElement('span');
          rank.className = 'p-recap-venue-rank';
          rank.textContent = `#${idx + 1}`;
          lead.append(rank, createVnVenueChip({ id: v.venueId, name: v.venueName }, { size: 22 }));

          const countEl = document.createElement('span');
          countEl.className = 'p-recap-venue-count';
          countEl.textContent = `${v.count} lần`;
          row.append(lead, countEl);
          venuesWrap.appendChild(row);
        });
      }
      body.appendChild(venuesWrap);

      const journeyBox = document.createElement('div');
      journeyBox.className = 'p-recap-journey-box';
      const jHead = document.createElement('strong');
      jHead.textContent = `Hộ chiếu Hành trình yêu · ${data.journey.visitedCount}/${data.journey.totalPlaces} địa điểm đã đi`;
      journeyBox.appendChild(jHead);
      if (data.journey.highlights.length > 0) {
        const chips = document.createElement('div');
        chips.className = 'p-recap-journey-chips';
        for (const place of data.journey.highlights) {
          const chip = document.createElement('span');
          chip.className = 'p-recap-soft-pill';
          if (place.vnIconId) chip.appendChild(createVnLineIcon(place.vnIconId, { size: 16 }));
          const nameSpan = document.createElement('span');
          nameSpan.textContent = place.name;
          chip.appendChild(nameSpan);
          chips.appendChild(chip);
        }
        journeyBox.appendChild(chips);
      }
      body.appendChild(journeyBox);
      card.appendChild(body);
      return card;
    }

    // ── Chapter 4: Language of Love (Velvet Twilight) ──
    if (slideIndex === 3) {
      const voicePill = data.messages.voiceCount > 0
        ? `<div class="p-recap-voice-pill">🎙️ ${data.messages.voiceCount} lời nhắn giọng nói · ${Math.max(1, Math.round(data.messages.voiceTotalSeconds / 60))} phút nghe nhau</div>`
        : `<p class="p-recap-foot-hint">${escapeHtml(data.couple.myName)} gửi ${data.messages.myCount} · ${escapeHtml(data.couple.partnerName)} gửi ${data.messages.partnerCount}</p>`;

      const top1 = data.topEmojis[0];
      const others = data.topEmojis.slice(1);

      body.innerHTML = `
        <div class="p-recap-stat-hero">${data.messages.total}</div>
        <p class="p-recap-sub">tin nhắn trao nhau trong ${escapeHtml(data.label)}</p>
        ${voicePill}
        <div class="p-recap-emoji-spotlight">
          ${
            top1
              ? `
                <div class="p-recap-emoji-crown">
                  <span class="p-recap-emoji-crown__glyph" aria-hidden="true">${escapeHtml(top1.emoji)}</span>
                  <div class="p-recap-emoji-crown__copy">
                    <small>Biểu tượng đặc trưng</small>
                    <strong>Thả ${top1.count} lần cho nhau</strong>
                  </div>
                </div>
                ${
                  others.length > 0
                    ? `<div class="p-recap-emoji-ranks">${others
                        .map(
                          (e) => `
                          <span class="p-recap-emoji-pill">
                            <span class="p-recap-emoji-glyph" aria-hidden="true">${escapeHtml(e.emoji)}</span>
                            <span>${e.count}</span>
                          </span>`,
                        )
                        .join('')}</div>`
                    : ''
                }
              `
              : '<p class="p-recap-sub">Thả thêm nhiều emoji cho nhau trong kỳ tới nhé!</p>'
          }
        </div>
      `;
      animateCountUp(body.querySelector('.p-recap-stat-hero'), data.messages.total);
      card.appendChild(body);
      return card;
    }

    // ── Chapter 5: Interactive Scrapbook Polaroid Deck (Top 1..3 Photos) ──
    if (slideIndex === 4) {
      const photos = data.topPhotos;
      if (photos.length === 0) {
        const emptyTitle = document.createElement('h2');
        emptyTitle.className = 'p-recap-slide-title';
        emptyTitle.textContent = 'Trang ảnh còn đang chờ';
        const emptyP = document.createElement('p');
        emptyP.className = 'p-recap-sub';
        emptyP.textContent = 'Chưa có ảnh Polaroid nào trong kỳ này. Chụp một khoảnh khắc ngay hôm nay nhé!';
        body.append(emptyTitle, emptyP);
        card.appendChild(body);
        return card;
      }

      const activeIdx = deckPhotoIdx % photos.length;
      const current = photos[activeIdx]!;

      const deck = document.createElement('div');
      deck.className = 'p-recap-deck';
      if (photos.length > 1) {
        const ghost = document.createElement('div');
        ghost.className = 'p-recap-deck-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        deck.appendChild(ghost);
      }

      const polaroid = document.createElement('div');
      polaroid.className = 'p-recap-polaroid';

      const tape = document.createElement('span');
      tape.className = 'p-recap-polaroid__tape';
      tape.setAttribute('aria-hidden', 'true');

      const imgBtn = document.createElement('button');
      imgBtn.type = 'button';
      imgBtn.className = 'p-recap-polaroid__img-btn';
      imgBtn.setAttribute('aria-label', 'Phóng to ảnh khoảnh khắc nổi bật');
      const img = document.createElement('img');
      img.src = current.photoUrl;
      img.alt = current.caption || 'Khoảnh khắc nổi bật nhất';
      img.className = 'p-recap-polaroid__img';
      img.decoding = 'async';
      imgBtn.appendChild(img);
      imgBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        triggerHaptic('tap');
        openPolaroidCoverModal({
          imageUrl: current.photoUrl,
          title: current.caption || `Khoảnh khắc của ${current.ownerName}`,
          dateText: `${current.ownerName} · ${formatDateDdMmYyyy(current.createdAt.slice(0, 10))}`,
          hasCustomCaption: Boolean(current.caption),
          forceScratch: false,
        });
      });

      const cap = document.createElement('p');
      cap.className = 'p-recap-polaroid__cap';
      cap.textContent = current.caption ? `“${current.caption}”` : `Bức ảnh được yêu thích nhất của ${current.ownerName}`;

      const meta = document.createElement('small');
      meta.className = 'p-recap-polaroid__meta';
      meta.textContent = `${current.ownerName} · ${current.reactionCount} cảm xúc · ${current.replyCount} phản hồi`;

      polaroid.append(tape, imgBtn, cap, meta);
      deck.appendChild(polaroid);
      body.appendChild(deck);

      if (photos.length > 1) {
        const cycleBtn = document.createElement('button');
        cycleBtn.type = 'button';
        cycleBtn.className = 'p-recap-deck-cycle';
        cycleBtn.textContent = `Tấm ${activeIdx + 1}/${photos.length} · Chạm lật ảnh tiếp`;
        cycleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deckPhotoIdx = (deckPhotoIdx + 1) % photos.length;
          triggerHaptic('tap');
          renderStage();
        });
        body.appendChild(cycleBtn);
      }

      card.appendChild(body);
      return card;
    }

    // ── Chapter 6: Grand Finale — Live 9:16 Poster Studio + 3 Themes + Export ──
    const topPhoto = data.topPhotos[0];
    const miniPoster = document.createElement('div');
    miniPoster.className = `p-recap-poster-preview p-recap-poster-preview--${posterTheme}`;
    miniPoster.innerHTML = `
      <div class="p-recap-poster-preview__top">
        <span>CHECK IN LOVE</span>
        <span>${escapeHtml(data.period)}</span>
      </div>
      <h3 class="p-recap-poster-preview__title">${escapeHtml(data.label)}</h3>
      <div class="p-recap-poster-preview__frame">
        ${
          topPhoto
            ? `<img class="p-recap-poster-preview__img" src="${escapeHtml(topPhoto.photoUrl)}" alt="${escapeHtml(topPhoto.caption || 'Ảnh bìa poster kỷ niệm')}" />`
            : `<div class="p-recap-poster-preview__fallback" aria-hidden="true">${escapeHtml(data.award.emoji)}</div>`
        }
      </div>
      <div class="p-recap-poster-preview__stats">
        <div><strong>${data.checkins.total}</strong>ảnh</div>
        <div><strong>${data.messages.total}</strong>tin nhắn</div>
        <div><strong>🔥 ${data.couple.currentStreak}</strong>chuỗi</div>
      </div>
    `;

    const themePicker = document.createElement('div');
    themePicker.className = 'p-recap-theme-picker';
    themePicker.setAttribute('role', 'radiogroup');
    themePicker.setAttribute('aria-label', 'Chọn phong cách Poster 9:16');
    for (const t of POSTER_THEMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `p-recap-theme-chip${posterTheme === t.id ? ' is-active' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(posterTheme === t.id));
      btn.dataset.posterTheme = t.id;
      btn.innerHTML = `<span class="p-recap-theme-dot p-recap-theme-dot--${t.id}" aria-hidden="true"></span><span>${t.label}</span>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        posterTheme = t.id;
        triggerHaptic('select');
        renderStage();
      });
      themePicker.appendChild(btn);
    }

    const exportRow = document.createElement('div');
    exportRow.className = 'p-recap-export-row';

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'p-recap-download-btn';
    const dlCtrl = enhanceDownloadButton(dlBtn, {
      label: 'Tải Poster 9:16',
      doneLabel: 'Đã lưu PNG!',
      variant: 'pill',
    });
    dlBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerHaptic('tap');
      void dlCtrl.run(async () => {
        const accentHex = getComputedStyle(document.documentElement).getPropertyValue('--accent-600').trim() || '#d9205f';
        const blob = await renderRecapPosterBlob(data, {
          theme: posterTheme,
          dark: posterTheme === 'obsidian',
          accentHex,
        });
        triggerBlobDownload(blob, `check-in-love-recap-${data.period}-${posterTheme}.png`);
        showToast('Đã xuất Poster 9:16 nét cao!', 'success');
      });
    });
    exportRow.appendChild(dlBtn);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'p-recap-share-btn';
      shareBtn.innerHTML = `${iconMarkup('send', { size: 16 })}<span>Chia sẻ</span>`;
      shareBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        triggerHaptic('tap');
        try {
          const accentHex = getComputedStyle(document.documentElement).getPropertyValue('--accent-600').trim() || '#d9205f';
          const blob = await renderRecapPosterBlob(data, {
            theme: posterTheme,
            dark: posterTheme === 'obsidian',
            accentHex,
          });
          const file = new File([blob], `check-in-love-recap-${data.period}.png`, { type: 'image/png' });
          if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `Nhìn lại ${data.label} — Check IN Love`,
              files: [file],
            });
          } else {
            triggerBlobDownload(blob, `check-in-love-recap-${data.period}-${posterTheme}.png`);
            showToast('Đã lưu ảnh để bạn chia sẻ!', 'success');
          }
        } catch (err) {
          if ((err as DOMException)?.name !== 'AbortError') {
            showToast('Chưa chia sẻ được, hãy bấm Tải Poster 9:16 nhé!', 'info');
          }
        }
      });
      exportRow.appendChild(shareBtn);
    }

    body.append(miniPoster, themePicker, exportRow);
    if (data.kind === 'year') {
      const savedPill = document.createElement('button');
      savedPill.type = 'button';
      savedPill.className = 'p-recap-saved-pill';
      savedPill.innerHTML = `${iconMarkup('sparkle', { size: 16 })}<span>Đã lưu vào Kỷ niệm · Recap ${escapeHtml(data.period)} →</span>`;
      savedPill.addEventListener('click', (e) => {
        e.stopPropagation();
        triggerHaptic('tap');
        navigate('/app/memories?recap=open');
      });
      body.appendChild(savedPill);
    }
    card.appendChild(body);
    return card;
  }

  function renderStage(): void {
    clearAutoTimer();
    stage.replaceChildren();
    if (loading) {
      stage.appendChild(createSkeleton({ height: '452px' }));
      return;
    }
    if (!recapData) {
      const err = document.createElement('p');
      err.className = 'p-recap-sub';
      err.textContent = 'Không tải được dữ liệu nhìn lại lúc này.';
      stage.appendChild(err);
      return;
    }

    const data = recapData;
    headerEyebrow.textContent =
      data.kind === 'year' ? `Check-in-Love Recap ${data.period}` : 'Love Monograph';
    headerTitle.textContent = data.kind === 'year' ? 'Recap 1 năm qua' : 'Nhìn lại yêu thương';
    periodLabel.textContent = data.kind === 'year' ? `Recap ${data.period}` : data.label;
    syncPeriodNavButtons();

    // Watching all slides to the end saves this Yearly Recap permanently into Memories -> Recap (Recap 20xx)
    if (data.kind === 'year' && activeSlide === SLIDE_COUNT - 1) {
      const { isNew } = markYearlyRecapCompleted(data);
      if (isNew && !toastedSavedYears.has(data.period)) {
        toastedSavedYears.add(data.period);
        triggerHaptic('confirm');
        showToast(`Đã lưu Recap ${data.period} vào mục Recap trong Kỷ niệm!`, 'success');
      }
    }

    // 6-segment animated story progress bar
    const progress = document.createElement('div');
    progress.className = 'p-recap-progress';
    progress.setAttribute('role', 'tablist');
    progress.setAttribute('aria-label', 'Các thẻ nhìn lại');
    for (let i = 0; i < SLIDE_COUNT; i += 1) {
      const seg = document.createElement('button');
      seg.type = 'button';
      const isActive = i === activeSlide;
      const segPlaying = isActive && autoPlay && activeSlide < SLIDE_COUNT - 1 && !isTestOrReducedMotion();
      seg.className = `p-recap-progress__seg${i < activeSlide ? ' is-done' : ''}${isActive ? ' is-active' : ''}${segPlaying ? ' is-playing' : ''}`;
      seg.setAttribute('aria-label', `Thẻ ${i + 1}/${SLIDE_COUNT}`);
      seg.setAttribute('aria-selected', String(isActive));
      const fill = document.createElement('span');
      fill.className = 'p-recap-progress__fill';
      seg.appendChild(fill);
      seg.addEventListener('click', () => goToSlide(i));
      progress.appendChild(seg);
    }

    const cardWrap = document.createElement('div');
    cardWrap.className = 'p-recap-card-wrap';
    const slideEl = buildSlideContent(data, activeSlide);

    // Spotify/IG Story gestures: hold-to-pause, swipe left/right, tap outer edges
    let pointerDownX = 0;
    let pointerDownY = 0;
    let pointerDownTime = 0;
    let holdTimer: number | null = null;

    const clearHoldTimer = () => {
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
        holdTimer = null;
      }
    };

    slideEl.addEventListener('pointerdown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input')) return;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      pointerDownTime = Date.now();
      clearHoldTimer();
      holdTimer = window.setTimeout(() => {
        holdTimer = null;
        pauseForHold();
      }, 220);
    }, { passive: true });

    slideEl.addEventListener('pointerup', (e) => {
      const target = e.target as HTMLElement | null;
      const wasHeld = isHeld;
      clearHoldTimer();
      resumeFromHold();
      if (wasHeld || target?.closest('button, a, input')) return;

      const dx = e.clientX - pointerDownX;
      const dy = e.clientY - pointerDownY;
      if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0 && activeSlide < SLIDE_COUNT - 1) goToSlide(activeSlide + 1, 'next');
        else if (dx > 0 && activeSlide > 0) goToSlide(activeSlide - 1, 'prev');
        return;
      }

      // Quick tap on outer left/right edge navigates Story slides
      const elapsed = Date.now() - pointerDownTime;
      if (elapsed < 220 && Math.abs(dx) < 12 && Math.abs(dy) < 12) {
        const rect = slideEl.getBoundingClientRect();
        if (rect.width > 0) {
          const relX = (e.clientX - rect.left) / rect.width;
          if (relX <= 0.24 && activeSlide > 0) goToSlide(activeSlide - 1, 'prev');
          else if (relX >= 0.76 && activeSlide < SLIDE_COUNT - 1) goToSlide(activeSlide + 1, 'next');
        }
      }
    }, { passive: true });

    slideEl.addEventListener('pointercancel', () => {
      clearHoldTimer();
      resumeFromHold();
    }, { passive: true });

    cardWrap.appendChild(slideEl);

    const navRow = document.createElement('div');
    navRow.className = 'p-recap-slide-nav';

    const prevSlideBtn = document.createElement('button');
    prevSlideBtn.type = 'button';
    prevSlideBtn.className = 'p-recap-slide-btn';
    prevSlideBtn.textContent = '← Thẻ trước';
    prevSlideBtn.disabled = activeSlide === 0;
    prevSlideBtn.addEventListener('click', () => {
      if (activeSlide > 0) goToSlide(activeSlide - 1, 'prev');
    });

    const slideCounter = document.createElement('span');
    slideCounter.className = 'p-recap-slide-counter';
    slideCounter.textContent = `${String(activeSlide + 1).padStart(2, '0')} / ${String(SLIDE_COUNT).padStart(2, '0')}`;

    const nextSlideBtn = document.createElement('button');
    nextSlideBtn.type = 'button';
    nextSlideBtn.className = 'p-recap-slide-btn is-primary';
    nextSlideBtn.textContent = activeSlide === SLIDE_COUNT - 1 ? 'Xem lại đầu' : 'Tiếp theo →';
    nextSlideBtn.addEventListener('click', () => {
      if (activeSlide >= SLIDE_COUNT - 1) goToSlide(0, 'prev');
      else goToSlide(activeSlide + 1, 'next');
    });

    navRow.append(prevSlideBtn, slideCounter, nextSlideBtn);

    const hint = document.createElement('p');
    hint.className = 'p-recap-gesture-hint';
    hint.textContent = activeSlide === SLIDE_COUNT - 1
      ? 'Chọn phong cách Poster 9:16 và lưu về máy làm kỷ niệm nhé'
      : 'Vuốt ngang, chạm mép trái/phải để chuyển · Nhấn giữ để tạm dừng';

    stage.append(progress, cardWrap, navRow, hint);
    startAutoTimer(STORY_AUTO_MS);
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (!page.isConnected || page.closest('[hidden]')) return;
    if (event.key === 'ArrowRight' && activeSlide < SLIDE_COUNT - 1) {
      goToSlide(activeSlide + 1, 'next');
    } else if (event.key === 'ArrowLeft' && activeSlide > 0) {
      goToSlide(activeSlide - 1, 'prev');
    } else if (event.key === ' ' && (event.target as HTMLElement)?.tagName !== 'BUTTON') {
      event.preventDefault();
      autoPlay = !autoPlay;
      syncPlayButton();
      renderStage();
    }
  };
  document.addEventListener('keydown', onKeyDown);

  async function loadRecap(period?: string): Promise<void> {
    clearAutoTimer();
    loading = true;
    activeSlide = 0;
    deckPhotoIdx = 0;
    slideDir = 'next';
    renderStage();
    try {
      recapData = await getRecap(period || undefined);
      selectedPeriod = recapData.period;
      loading = false;
      renderStage();
    } catch {
      loading = false;
      recapData = null;
      renderStage();
    }
  }

  async function init(): Promise<void> {
    try {
      const periods = await getRecapPeriods();
      months = periods.months;
      years = periods.years;
      if (!selectedPeriod) {
        selectedPeriod = mode === 'year' ? (years[0] ?? '') : (periods.latestMonth || months[0] || '');
      }
      await loadRecap(selectedPeriod);
    } catch {
      await loadRecap(selectedPeriod || undefined);
    }
  }

  renderStage();
  void init();

  return {
    element: page,
    activate: () => {
      const urlPeriod = readPeriodFromUrl();
      if (urlPeriod && urlPeriod !== selectedPeriod) {
        selectedPeriod = urlPeriod;
        mode = /^\d{4}$/.test(urlPeriod) ? 'year' : 'month';
        modeSeg.setValue(mode);
        void loadRecap(selectedPeriod);
      } else {
        startAutoTimer(STORY_AUTO_MS);
      }
    },
    deactivate: () => {
      clearAutoTimer();
    },
    destroy: () => {
      clearAutoTimer();
      document.removeEventListener('keydown', onKeyDown);
    },
  };
}
