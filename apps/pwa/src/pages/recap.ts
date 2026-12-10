import '../styles/20-pages/recap.css';
import { getRecap, getRecapPeriods, type RecapDto } from '../api/recap';
import { showToast } from '../components/toast';
import { navigate, type RoutePage } from '../router';
import { store } from '../store/index';
import { formatDateDdMmYyyy } from '../ui/date-wheel';
import { enhanceDownloadButton } from '../ui/download-pill';
import { createSkeleton } from '../ui/feedback';
import { createSegmentedControl } from '../ui/forms';
import { triggerHaptic } from '../ui/haptics';
import { iconMarkup } from '../ui/icons/icons';
import { getResolvedTheme } from '../ui/theme/index';
import { createVnLineIcon, createVnVenueChip } from '../ui/vn-icon';
import { renderRecapPosterBlob, triggerBlobDownload } from '../utils/recap-poster';

const SLIDE_COUNT = 6;

function getPreviousMonthKey(now: Date = new Date()): string {
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

function dismissKeyForMonth(monthKey: string): string {
  return `lovecheck_ui_v2_recap_dismissed_${monthKey}`;
}

/**
 * Compact dismissible banner shown on Home during the first 5 days of a new month
 * when the previous month had >= 3 check-ins and hasn't been dismissed yet.
 */
export function renderHomeRecapNudge(now: Date = new Date()): HTMLElement {
  const slot = document.createElement('div');
  slot.className = 'p-home-recap-slot';

  if (now.getDate() > 5 || !store.isAuthenticated()) return slot;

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
        <button type="button" class="p-home-recap-nudge__body" aria-label="Mở nhìn lại ${recap.label}">
          <span class="p-home-recap-nudge__emoji" aria-hidden="true">${recap.award.emoji}</span>
          <span class="p-home-recap-nudge__copy">
            <strong>Nhìn lại ${recap.label} đã sẵn sàng!</strong>
            <span>${recap.checkins.total} khoảnh khắc · Tải poster kỷ niệm 9:16</span>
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
  let loading = true;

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

  const titleEl = document.createElement('h1');
  titleEl.className = 'p-recap-header__title';
  titleEl.textContent = 'Nhìn lại yêu thương';

  header.append(backBtn, titleEl);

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

  page.append(header, controls, stage);

  function syncPeriodNavButtons(): void {
    const list = mode === 'year' ? years : months;
    const idx = list.indexOf(selectedPeriod);
    // list is descending (newest at index 0) -> older is idx + 1, newer is idx - 1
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

  function buildSlideContent(data: RecapDto, slideIndex: number): HTMLElement {
    const card = document.createElement('section');
    card.className = `p-recap-card p-recap-card--s${slideIndex + 1}`;
    card.dataset.slideIndex = String(slideIndex);

    if (slideIndex === 0) {
      card.innerHTML = `
        <span class="p-recap-eyebrow">Polaroid Wrapped</span>
        <div class="p-recap-hero-emoji" aria-hidden="true">${data.award.emoji}</div>
        <h2 class="p-recap-big-title">${data.label}</h2>
        <p class="p-recap-sub">${data.couple.myName} & ${data.couple.partnerName}</p>
        <div class="p-recap-pill-row">
          ${data.couple.daysTogether > 0 ? `<span class="p-recap-gold-pill">${data.couple.daysTogether} ngày bên nhau</span>` : ''}
          <span class="p-recap-soft-pill">${data.award.title}</span>
        </div>
        <p class="p-recap-foot-hint">${data.award.subtitle}</p>
      `;
      return card;
    }

    if (slideIndex === 1) {
      const total = data.checkins.total;
      const myPct = total > 0 ? Math.round((data.checkins.myCount / total) * 100) : 50;
      const partnerPct = 100 - myPct;
      card.innerHTML = `
        <span class="p-recap-eyebrow">Nhịp khoảnh khắc</span>
        <div class="p-recap-stat-hero">${total}</div>
        <p class="p-recap-sub">khoảnh khắc đã lưu (${data.checkins.photos} ảnh · ${data.checkins.texts} ghi chú)</p>
        <div class="p-recap-split">
          <div class="p-recap-split__labels">
            <span>${data.couple.myName}: <strong>${data.checkins.myCount}</strong></span>
            <span>${data.couple.partnerName}: <strong>${data.checkins.partnerCount}</strong></span>
          </div>
          <div class="p-recap-split__bar">
            <span class="p-recap-split__mine" style="width:${myPct}%"></span>
            <span class="p-recap-split__partner" style="width:${partnerPct}%"></span>
          </div>
        </div>
        <div class="p-recap-mini-grid">
          <div class="p-recap-mini-box">
            <small>Chuỗi giữ lửa</small>
            <strong>🔥 ${data.couple.currentStreak} ngày</strong>
          </div>
          <div class="p-recap-mini-box">
            <small>Ngày rộn ràng nhất</small>
            <strong>${data.checkins.busiestDay ? `${formatDateDdMmYyyy(data.checkins.busiestDay.date)} (${data.checkins.busiestDay.count})` : 'Đang chờ'}</strong>
          </div>
        </div>
      `;
      return card;
    }

    if (slideIndex === 2) {
      const headerHtml = document.createElement('div');
      headerHtml.innerHTML = `
        <span class="p-recap-eyebrow">Hương vị & Hành trình</span>
        <h2 class="p-recap-slide-title">Những nơi hai đứa ghé qua</h2>
      `;
      card.appendChild(headerHtml);

      const venuesWrap = document.createElement('div');
      venuesWrap.className = 'p-recap-venues';
      if (data.topVenues.length === 0) {
        const emptyV = document.createElement('p');
        emptyV.className = 'p-recap-sub';
        emptyV.textContent = 'Chưa gắn thẻ quán quen nào trong kỳ này — thử gắn "Đang ở đâu?" khi check-in nhé!';
        venuesWrap.appendChild(emptyV);
      } else {
        for (const v of data.topVenues) {
          const row = document.createElement('div');
          row.className = 'p-recap-venue-row';
          row.appendChild(createVnVenueChip({ id: v.venueId, name: v.venueName }, { size: 22 }));
          const countEl = document.createElement('span');
          countEl.className = 'p-recap-venue-count';
          countEl.textContent = `${v.count} lần`;
          row.appendChild(countEl);
          venuesWrap.appendChild(row);
        }
      }
      card.appendChild(venuesWrap);

      const journeyBox = document.createElement('div');
      journeyBox.className = 'p-recap-journey-box';
      const jHead = document.createElement('strong');
      jHead.textContent = `Hành trình yêu: ${data.journey.visitedCount}/${data.journey.totalPlaces} địa điểm đã đi`;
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
      card.appendChild(journeyBox);
      return card;
    }

    if (slideIndex === 3) {
      const voiceLine = data.messages.voiceCount > 0
        ? `Trong đó có ${data.messages.voiceCount} lời nhắn giọng nói (${Math.max(1, Math.round(data.messages.voiceTotalSeconds / 60))} phút nghe nhau)`
        : `${data.couple.myName} gửi ${data.messages.myCount} · ${data.couple.partnerName} gửi ${data.messages.partnerCount}`;
      card.innerHTML = `
        <span class="p-recap-eyebrow">Ngôn ngữ cảm xúc</span>
        <div class="p-recap-stat-hero">${data.messages.total}</div>
        <p class="p-recap-sub">tin nhắn trao nhau · ${voiceLine}</p>
        <div class="p-recap-emoji-ranks">
          ${
            data.topEmojis.length > 0
              ? data.topEmojis
                  .map(
                    (e, i) => `
                  <div class="p-recap-emoji-pill${i === 0 ? ' is-top' : ''}">
                    <span class="p-recap-emoji-glyph">${e.emoji}</span>
                    <strong>${e.count}</strong>
                  </div>`,
                  )
                  .join('')
              : '<p class="p-recap-sub">Thả thêm nhiều emoji cho nhau nhé!</p>'
          }
        </div>
      `;
      return card;
    }

    if (slideIndex === 4) {
      card.innerHTML = `<span class="p-recap-eyebrow">Khoảnh khắc vàng</span>`;
      const best = data.topPhotos[0];
      if (!best) {
        const emptyP = document.createElement('p');
        emptyP.className = 'p-recap-sub';
        emptyP.textContent = 'Chưa có ảnh Polaroid nào trong kỳ này. Chụp một tấm ngay hôm nay nhé!';
        card.appendChild(emptyP);
      } else {
        const polaroid = document.createElement('div');
        polaroid.className = 'p-recap-polaroid';
        const img = document.createElement('img');
        img.src = best.photoUrl;
        img.alt = best.caption || 'Khoảnh khắc nổi bật nhất';
        img.className = 'p-recap-polaroid__img';
        const cap = document.createElement('p');
        cap.className = 'p-recap-polaroid__cap';
        cap.textContent = best.caption || `Bức ảnh được yêu thích nhất của ${best.ownerName}`;
        const meta = document.createElement('small');
        meta.className = 'p-recap-polaroid__meta';
        meta.textContent = `${best.ownerName} · ${best.reactionCount} cảm xúc · ${best.replyCount} phản hồi`;
        polaroid.append(img, cap, meta);
        card.appendChild(polaroid);
      }
      return card;
    }

    // Slide 6: Summary + Export 9:16 PNG Poster
    card.innerHTML = `
      <span class="p-recap-eyebrow">Lưu giữ kỷ niệm</span>
      <h2 class="p-recap-slide-title">${data.award.emoji} ${data.award.title}</h2>
      <p class="p-recap-sub">${data.label} · ${data.checkins.total} khoảnh khắc · ${data.messages.total} tin nhắn</p>
      <div class="p-recap-poster-summary">
        <div><small>Bên nhau</small><strong>${data.couple.daysTogether} ngày</strong></div>
        <div><small>Giữ lửa</small><strong>🔥 ${data.couple.currentStreak}</strong></div>
        <div><small>Top cảm xúc</small><strong>${data.topEmojis[0]?.emoji || '❤️'}</strong></div>
      </div>
    `;

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'p-recap-download-btn';
    const dlCtrl = enhanceDownloadButton(dlBtn, {
      label: 'Tải Poster 9:16',
      doneLabel: 'Đã lưu PNG!',
      variant: 'pill',
    });
    dlBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      void dlCtrl.run(async () => {
        const accentHex = getComputedStyle(document.documentElement).getPropertyValue('--accent-600').trim() || '#d9205f';
        const isDark = getResolvedTheme(store.get().theme) === 'dark';
        const blob = await renderRecapPosterBlob(data, { dark: isDark, accentHex });
        triggerBlobDownload(blob, `check-in-love-recap-${data.period}.png`);
        showToast('Đã xuất Poster 9:16 nét cao!', 'success');
      });
    });
    card.appendChild(dlBtn);
    return card;
  }

  function renderStage(): void {
    stage.replaceChildren();
    if (loading) {
      stage.appendChild(createSkeleton({ height: '420px' }));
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
    periodLabel.textContent = data.label;
    syncPeriodNavButtons();

    // 6-segment story progress bar
    const progress = document.createElement('div');
    progress.className = 'p-recap-progress';
    progress.setAttribute('role', 'tablist');
    progress.setAttribute('aria-label', 'Các thẻ nhìn lại');
    for (let i = 0; i < SLIDE_COUNT; i += 1) {
      const seg = document.createElement('button');
      seg.type = 'button';
      seg.className = `p-recap-progress__seg${i < activeSlide ? ' is-done' : ''}${i === activeSlide ? ' is-active' : ''}`;
      seg.setAttribute('aria-label', `Thẻ ${i + 1}/${SLIDE_COUNT}`);
      seg.setAttribute('aria-selected', String(i === activeSlide));
      seg.addEventListener('click', () => {
        activeSlide = i;
        triggerHaptic('select');
        renderStage();
      });
      progress.appendChild(seg);
    }

    const slideEl = buildSlideContent(data, activeSlide);

    // Touch swipe navigation on card
    let touchStartX = 0;
    slideEl.addEventListener('pointerdown', (e) => {
      touchStartX = e.clientX;
    }, { passive: true });
    slideEl.addEventListener('pointerup', (e) => {
      const dx = e.clientX - touchStartX;
      if (Math.abs(dx) < 42) return;
      if (dx < 0 && activeSlide < SLIDE_COUNT - 1) {
        activeSlide += 1;
        triggerHaptic('select');
        renderStage();
      } else if (dx > 0 && activeSlide > 0) {
        activeSlide -= 1;
        triggerHaptic('select');
        renderStage();
      }
    }, { passive: true });

    const navRow = document.createElement('div');
    navRow.className = 'p-recap-slide-nav';

    const prevSlideBtn = document.createElement('button');
    prevSlideBtn.type = 'button';
    prevSlideBtn.className = 'p-recap-slide-btn';
    prevSlideBtn.textContent = '← Thẻ trước';
    prevSlideBtn.disabled = activeSlide === 0;
    prevSlideBtn.addEventListener('click', () => {
      if (activeSlide > 0) {
        activeSlide -= 1;
        triggerHaptic('select');
        renderStage();
      }
    });

    const slideCounter = document.createElement('span');
    slideCounter.className = 'p-recap-slide-counter';
    slideCounter.textContent = `${activeSlide + 1} / ${SLIDE_COUNT}`;

    const nextSlideBtn = document.createElement('button');
    nextSlideBtn.type = 'button';
    nextSlideBtn.className = 'p-recap-slide-btn is-primary';
    nextSlideBtn.textContent = activeSlide === SLIDE_COUNT - 1 ? 'Xem lại đầu' : 'Tiếp theo →';
    nextSlideBtn.addEventListener('click', () => {
      activeSlide = activeSlide >= SLIDE_COUNT - 1 ? 0 : activeSlide + 1;
      triggerHaptic('select');
      renderStage();
    });

    navRow.append(prevSlideBtn, slideCounter, nextSlideBtn);
    stage.append(progress, slideEl, navRow);
  }

  async function loadRecap(period?: string): Promise<void> {
    loading = true;
    activeSlide = 0;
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
      }
    },
  };
}
