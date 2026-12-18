import '../styles/20-pages/recap-album.css';
import { getRecapPeriods, type SavedYearlyRecapItem } from '../api/recap';
import { navigate, type RoutePage } from '../router';
import { createEmptyState, createSkeleton } from '../ui/feedback';
import { triggerHaptic } from '../ui/haptics';
import { iconMarkup } from '../ui/icons/icons';
import { escapeHtml } from '../utils/html';
import {
  getActiveYearlyRecapWindow,
  getCachedSavedYearlyRecaps,
  syncSavedYearlyRecaps,
  YEARLY_RECAP_SAVED_EVENT,
} from '../utils/yearly-recap';

function readOriginFromSearch(): 'memories' | 'profile' | 'home' {
  try {
    const raw = new URLSearchParams(window.location.search).get('from');
    if (raw === 'profile' || raw === 'home') return raw;
    return 'memories';
  } catch {
    return 'memories';
  }
}

function formatMonthParts(period: string): { monthLabel: string; year: string } {
  const [year, monthRaw] = period.split('-');
  const monthNum = Number.parseInt(monthRaw || '1', 10);
  return {
    monthLabel: Number.isFinite(monthNum) ? `Tháng ${monthNum}` : period,
    year: year || '',
  };
}

export function renderRecapAlbumPage(): RoutePage {
  const page = document.createElement('div');
  page.className = 'page p-recap-album animate-fade-in';

  let origin = readOriginFromSearch();
  let months: string[] = [];
  let years: string[] = [];
  let savedRecaps: SavedYearlyRecapItem[] = getCachedSavedYearlyRecaps();
  let loading = true;
  let loadFailed = false;

  const header = document.createElement('header');
  header.className = 'p-recap-album-header';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.id = 'recap-album-back-btn';
  backBtn.className = 'c-icon-btn';
  backBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';

  const syncBackMeta = (): void => {
    backBtn.setAttribute(
      'aria-label',
      origin === 'profile' ? 'Quay lại Hồ sơ' : origin === 'home' ? 'Quay lại Trang chủ' : 'Quay lại Kỷ niệm',
    );
  };
  syncBackMeta();

  backBtn.addEventListener('click', () => {
    triggerHaptic('tap');
    if (origin === 'profile') navigate('/app/profile');
    else if (origin === 'home') navigate('/app/home');
    else navigate('/app/memories');
  });

  const copy = document.createElement('div');
  copy.className = 'p-recap-album-header__copy';
  const eyebrow = document.createElement('span');
  eyebrow.className = 'p-recap-album-header__eyebrow';
  eyebrow.textContent = 'Lưu trữ kỷ niệm';
  const title = document.createElement('h1');
  title.className = 'p-recap-album-header__title';
  title.textContent = 'Album Recap';
  const subtitle = document.createElement('p');
  subtitle.className = 'p-recap-album-header__sub';
  subtitle.textContent = 'Tổng hợp các ấn phẩm tháng & năm của hai đứa';
  copy.append(eyebrow, title, subtitle);

  header.append(backBtn, copy);

  const body = document.createElement('main');
  body.className = 'p-recap-album-body';

  page.append(header, body);

  function openRecapPeriod(period: string): void {
    triggerHaptic('tap');
    const originSuffix = origin !== 'memories' ? `&origin=${encodeURIComponent(origin)}` : '';
    navigate(`/app/recap?period=${encodeURIComponent(period)}&from=album${originSuffix}`);
  }

  function render(): void {
    body.replaceChildren();

    const savedByYear = new Map<string, SavedYearlyRecapItem>();
    for (const item of savedRecaps) {
      savedByYear.set(item.year, item);
    }

    const activeWindow = getActiveYearlyRecapWindow();
    const mergedYears = Array.from(
      new Set<string>([
        ...savedRecaps.map((item) => item.year),
        ...years,
        ...(activeWindow ? [activeWindow.year] : []),
      ]),
    )
      .filter((y) => /^\d{4}$/.test(y))
      .sort((a, b) => b.localeCompare(a));

    const totalCount = mergedYears.length + months.length;
    if (loading && totalCount === 0) {
      subtitle.textContent = 'Đang tải danh sách ấn phẩm...';
      body.append(
        createSkeleton({ height: '84px' }),
        createSkeleton({ height: '116px' }),
        createSkeleton({ height: '116px' }),
      );
      return;
    }

    if (totalCount > 0) {
      const parts: string[] = [];
      if (mergedYears.length > 0) parts.push(`${mergedYears.length} ấn phẩm năm`);
      if (months.length > 0) parts.push(`${months.length} ấn phẩm tháng`);
      subtitle.textContent = parts.join(' · ');
    } else {
      subtitle.textContent = 'Tổng hợp các ấn phẩm tháng & năm của hai đứa';
    }

    // Seasonal Yearly Recap Spotlight during active window (19-31/12/2026; 15-31/12 2027+)
    if (activeWindow) {
      const savedActive = savedByYear.get(activeWindow.year);
      const spotlight = document.createElement('button');
      spotlight.type = 'button';
      spotlight.className = 'p-recap-album-spotlight';
      spotlight.dataset.yearlySpotlight = activeWindow.year;
      spotlight.innerHTML = `
        <span class="p-recap-album-spotlight__badge" aria-hidden="true">${escapeHtml(savedActive?.awardEmoji || '✨')}</span>
        <span class="p-recap-album-spotlight__copy">
          <span class="p-recap-album-spotlight__tag">Check-in-Love Recap ${escapeHtml(activeWindow.year)}</span>
          <strong>Nhìn lại 1 năm yêu thương qua</strong>
          <span>${
            savedActive
              ? 'Đã lưu vào Album Recap · Chạm để xem lại Story & Poster 9:16'
              : 'Ấn phẩm năm mới đã sẵn sàng · Xem hết 6 thẻ để lưu'
          }</span>
        </span>
        <span class="p-recap-album-spotlight__arrow" aria-hidden="true">${iconMarkup('sparkle', { size: 20 })}</span>
      `;
      spotlight.addEventListener('click', () => openRecapPeriod(activeWindow.year));
      body.appendChild(spotlight);
    }

    // Section 1: Yearly Recaps
    if (mergedYears.length > 0) {
      const section = document.createElement('section');
      section.className = 'p-recap-album-section';
      section.setAttribute('aria-label', 'Recap theo năm');
      section.innerHTML = `
        <div class="p-recap-album-section__head">
          <h2 class="p-recap-album-section__title">Recap theo năm</h2>
          <span class="p-recap-album-section__count">${mergedYears.length} năm</span>
        </div>
        <div class="p-recap-album-years"></div>
      `;
      const list = section.querySelector<HTMLElement>('.p-recap-album-years')!;

      for (const year of mergedYears) {
        const saved = savedByYear.get(year);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'p-recap-album-year-card';
        card.dataset.recapYear = year;
        card.dataset.recapPeriod = year;

        const metaParts: string[] = [];
        if (saved?.awardTitle) metaParts.push(saved.awardTitle);
        else metaParts.push('Tổng kết 12 tháng & Poster 9:16');
        if (typeof saved?.totalCheckins === 'number' && saved.totalCheckins > 0) {
          metaParts.push(`${saved.totalCheckins} khoảnh khắc`);
        }

        card.innerHTML = `
          <span class="p-recap-album-year-card__lead">
            <span class="p-recap-album-year-card__icon" aria-hidden="true">${escapeHtml(saved?.awardEmoji || '✨')}</span>
            <span class="p-recap-album-year-card__copy">
              <strong>Recap ${escapeHtml(year)}</strong>
              <span>${escapeHtml(metaParts.join(' · '))}</span>
            </span>
          </span>
          <span class="p-recap-album-year-card__cta${saved ? ' is-saved' : ''}">
            ${saved ? 'Đã lưu →' : 'Xem ngay →'}
          </span>
        `;
        card.addEventListener('click', () => openRecapPeriod(year));
        list.appendChild(card);
      }

      body.appendChild(section);
    }

    // Section 2: Monthly Recaps
    if (months.length > 0) {
      const section = document.createElement('section');
      section.className = 'p-recap-album-section';
      section.setAttribute('aria-label', 'Recap theo tháng');
      section.innerHTML = `
        <div class="p-recap-album-section__head">
          <h2 class="p-recap-album-section__title">Recap theo tháng</h2>
          <span class="p-recap-album-section__count">${months.length} tháng</span>
        </div>
        <div class="p-recap-album-months"></div>
      `;
      const grid = section.querySelector<HTMLElement>('.p-recap-album-months')!;

      months.forEach((period, index) => {
        const { monthLabel, year } = formatMonthParts(period);
        const isLatest = index === 0;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `p-recap-album-month-card${isLatest ? ' is-latest' : ''}`;
        card.dataset.recapPeriod = period;
        card.innerHTML = `
          <div class="p-recap-album-month-card__top">
            <span class="p-recap-album-month-card__year">${escapeHtml(year)}</span>
            ${isLatest ? '<span class="p-recap-album-month-card__pill">Mới nhất</span>' : ''}
          </div>
          <h3 class="p-recap-album-month-card__title">${escapeHtml(monthLabel)}</h3>
          <div class="p-recap-album-month-card__foot">
            <span>Xem Story</span>
            <span aria-hidden="true">→</span>
          </div>
        `;
        card.addEventListener('click', () => openRecapPeriod(period));
        grid.appendChild(card);
      });

      body.appendChild(section);
    }

    if (!loading && totalCount === 0) {
      body.appendChild(
        createEmptyState({
          illustration: 'memories',
          title: loadFailed ? 'Chưa tải được Album Recap' : 'Chưa có ấn phẩm Recap nào',
          description: loadFailed
            ? 'Vui lòng kiểm tra kết nối mạng và thử tải lại nhé.'
            : 'Gửi thêm vài khoảnh khắc check-in để bắt đầu tạo ấn phẩm nhìn lại của hai đứa.',
          action: {
            label: loadFailed ? 'Thử tải lại' : 'Tạo check-in mới',
            variant: 'primary',
            pill: true,
            onClick: () => {
              if (loadFailed) void load();
              else navigate('/app/checkin');
            },
          },
        }),
      );
    }
  }

  async function load(): Promise<void> {
    loading = true;
    loadFailed = false;
    savedRecaps = getCachedSavedYearlyRecaps();
    render();

    const [periodsResult, savedResult] = await Promise.allSettled([
      getRecapPeriods(),
      syncSavedYearlyRecaps(),
    ]);

    if (periodsResult.status === 'fulfilled') {
      months = periodsResult.value.months;
      years = periodsResult.value.years;
    } else {
      loadFailed = true;
    }

    if (savedResult.status === 'fulfilled') {
      savedRecaps = savedResult.value;
    }

    loading = false;
    render();
  }

  const onYearlyRecapSaved = () => {
    savedRecaps = getCachedSavedYearlyRecaps();
    render();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(YEARLY_RECAP_SAVED_EVENT, onYearlyRecapSaved);
  }

  void load();

  return {
    element: page,
    activate: () => {
      origin = readOriginFromSearch();
      syncBackMeta();
      savedRecaps = getCachedSavedYearlyRecaps();
      void load();
    },
    destroy: () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(YEARLY_RECAP_SAVED_EVENT, onYearlyRecapSaved);
      }
    },
  };
}
