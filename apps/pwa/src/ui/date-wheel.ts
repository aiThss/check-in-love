import '../styles/10-components/date-wheel.css';
import { closeHistoryLayer, openHistoryLayer } from '../router';
import { triggerHaptic } from './haptics';
import { iconMarkup } from './icons/icons';
import { loadLiquidGlassBridge } from './liquid-glass-bridge/island';
import { createButton, createIconButton } from './primitives';
import { isLiquidGlassStyle } from './style-theme';

export const WHEEL_ITEM_HEIGHT = 40;

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let dateWheelSeq = 0;

export function formatIsoDateLocal(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeIsoDate(raw: string | null | undefined): string {
  if (!raw) return '';
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1) return '';
  const maxDays = new Date(year, month, 0).getDate();
  const safeDay = Math.min(day, maxDays);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function formatDateDdMmYyyy(isoDate: string | null | undefined): string {
  const norm = normalizeIsoDate(isoDate);
  if (!norm) return '';
  const [y, m, d] = norm.split('-');
  return `${d}/${m}/${y}`;
}

export function formatDateVietnamese(isoDate: string | null | undefined): string {
  const norm = normalizeIsoDate(isoDate);
  if (!norm) return '';
  const [y, m, d] = norm.split('-').map((n) => parseInt(n, 10));
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return '';
  const daysOfWeek = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return `${daysOfWeek[date.getDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

// ── 3-Column Animated Date Wheel ─────────────────────────────────────────────

export interface DateWheelColumnIds {
  day: string;
  month: string;
  year: string;
}

export type DateWheelChangeSource = 'init' | 'click' | 'scroll' | 'api';

export interface DateWheelOptions {
  /** Selected date in 'YYYY-MM-DD' format (defaults to today clamped to min/max) */
  value?: string;
  /** Minimum selectable date 'YYYY-MM-DD' */
  min?: string;
  /** Maximum selectable date 'YYYY-MM-DD' */
  max?: string;
  /** Minimum year shown in the year wheel (defaults to year of `min`, or 1940) */
  minYear?: number;
  /** Maximum year shown in the year wheel (defaults to year of `max`, or current year) */
  maxYear?: number;
  /** Whether to show the 'Ngày / Tháng / Năm' header row (default: true) */
  showHeaders?: boolean;
  /** Custom DOM ids for the 3 listbox columns */
  columnIds?: DateWheelColumnIds;
  /** Fired whenever the selected date changes after initialization */
  onChange?: (isoDate: string, meta: { animate: boolean; source: DateWheelChangeSource }) => void;
  /** Fired when a selection is clamped to `min` or `max` */
  onClamp?: (bound: 'min' | 'max', clampedIsoDate: string) => void;
}

export interface DateWheelController {
  element: HTMLElement;
  getValue: () => string;
  setValue: (isoDate: string, options?: { animate?: boolean }) => void;
  refreshScroll: () => void;
  destroy: () => void;
}

export function createDateWheel(options: DateWheelOptions = {}): DateWheelController {
  const uid = `cil-date-wheel-${++dateWheelSeq}`;
  const todayIso = formatIsoDateLocal(new Date());
  const currentYear = parseInt(todayIso.slice(0, 4), 10);

  let minIso = normalizeIsoDate(options.min);
  let maxIso = normalizeIsoDate(options.max);
  if (minIso && maxIso && minIso > maxIso) {
    const tmp = minIso;
    minIso = maxIso;
    maxIso = tmp;
  }

  const rawMinYear = options.minYear ?? (minIso ? parseInt(minIso.slice(0, 4), 10) : 1940);
  const rawMaxYear = options.maxYear ?? (maxIso ? parseInt(maxIso.slice(0, 4), 10) : currentYear);
  const loYear = Math.min(rawMinYear, rawMaxYear);
  const hiYear = Math.max(rawMinYear, rawMaxYear);

  const colIds: DateWheelColumnIds = options.columnIds ?? {
    day: `${uid}-day`,
    month: `${uid}-month`,
    year: `${uid}-year`,
  };

  const wheelWrap = document.createElement('div');
  wheelWrap.className = 'c-date-wheel-wrap p-date-wheel-wrap';

  if (options.showHeaders !== false) {
    const headers = document.createElement('div');
    headers.className = 'c-date-wheel-headers p-date-wheel-headers';
    headers.innerHTML = '<span>Ngày</span><span>Tháng</span><span>Năm</span>';
    wheelWrap.appendChild(headers);
  }

  const wheelStage = document.createElement('div');
  wheelStage.className = 'c-date-wheel p-date-wheel';

  const highlight = document.createElement('div');
  highlight.className = 'c-date-wheel__highlight p-date-wheel__highlight';
  const maskTop = document.createElement('div');
  maskTop.className = 'c-date-wheel__mask-top p-date-wheel__mask-top';
  const maskBottom = document.createElement('div');
  maskBottom.className = 'c-date-wheel__mask-bottom p-date-wheel__mask-bottom';

  const wheelDay = document.createElement('div');
  wheelDay.className = 'c-date-wheel__col p-date-wheel__col';
  wheelDay.id = colIds.day;
  wheelDay.setAttribute('role', 'listbox');
  wheelDay.setAttribute('aria-label', 'Chọn ngày');

  const wheelMonth = document.createElement('div');
  wheelMonth.className = 'c-date-wheel__col p-date-wheel__col';
  wheelMonth.id = colIds.month;
  wheelMonth.setAttribute('role', 'listbox');
  wheelMonth.setAttribute('aria-label', 'Chọn tháng');

  const wheelYear = document.createElement('div');
  wheelYear.className = 'c-date-wheel__col p-date-wheel__col';
  wheelYear.id = colIds.year;
  wheelYear.setAttribute('role', 'listbox');
  wheelYear.setAttribute('aria-label', 'Chọn năm');

  wheelStage.append(highlight, maskTop, maskBottom, wheelDay, wheelMonth, wheelYear);
  wheelWrap.appendChild(wheelStage);

  const daysList: string[] = [];
  const dayButtons: HTMLButtonElement[] = [];
  for (let d = 1; d <= 31; d++) {
    const val = String(d).padStart(2, '0');
    daysList.push(val);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'c-date-wheel__item p-date-wheel__item love-date-wheel-item';
    btn.dataset.value = val;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-label', `Ngày ${val}`);
    btn.textContent = val;
    const idx = d - 1;
    btn.addEventListener('click', () => selectFromColumnClick('day', idx));
    dayButtons.push(btn);
    wheelDay.appendChild(btn);
  }

  const monthsList: string[] = [];
  const monthButtons: HTMLButtonElement[] = [];
  for (let m = 1; m <= 12; m++) {
    const val = String(m).padStart(2, '0');
    monthsList.push(val);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'c-date-wheel__item p-date-wheel__item love-date-wheel-item';
    btn.dataset.value = val;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-label', `Tháng ${m}`);
    btn.textContent = `Tháng ${m}`;
    const idx = m - 1;
    btn.addEventListener('click', () => selectFromColumnClick('month', idx));
    monthButtons.push(btn);
    wheelMonth.appendChild(btn);
  }

  const yearsList: string[] = [];
  const yearButtons: HTMLButtonElement[] = [];
  for (let y = hiYear; y >= loYear; y--) {
    const val = String(y);
    yearsList.push(val);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'c-date-wheel__item p-date-wheel__item love-date-wheel-item';
    btn.dataset.value = val;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-label', `Năm ${val}`);
    btn.textContent = val;
    const idx = yearsList.length - 1;
    btn.addEventListener('click', () => selectFromColumnClick('year', idx));
    yearButtons.push(btn);
    wheelYear.appendChild(btn);
  }

  let selectedIndices = { day: 0, month: 0, year: 0 };
  let currentValue = '';
  let isProgrammaticScroll = false;
  let programmaticTimer: ReturnType<typeof setTimeout> | null = null;
  let scrollSettleTimer: ReturnType<typeof setTimeout> | null = null;
  const cleanupDragFns: Array<() => void> = [];

  function applyColumnHighlight(buttons: HTMLButtonElement[], activeIdx: number): void {
    buttons.forEach((btn, idx) => {
      const dist = Math.abs(idx - activeIdx);
      btn.classList.toggle('selected', dist === 0);
      btn.classList.toggle('is-near', dist === 1);
      btn.setAttribute('aria-selected', String(dist === 0));
    });
  }

  function applyValidDaysMask(maxDaysInMonth: number): void {
    dayButtons.forEach((btn, idx) => {
      btn.classList.toggle('is-invalid-day', idx >= maxDaysInMonth);
    });
  }

  function scrollColumnToIndex(col: HTMLElement, idx: number, animate: boolean): void {
    const targetTop = idx * WHEEL_ITEM_HEIGHT;
    if (animate && typeof col.scrollTo === 'function') {
      col.classList.add('is-animating');
      try {
        col.scrollTo({ top: targetTop, behavior: 'smooth' });
      } catch {
        col.scrollTop = targetTop;
      }
    } else {
      col.scrollTop = targetTop;
    }
  }

  function refreshScroll(): void {
    wheelDay.scrollTop = selectedIndices.day * WHEEL_ITEM_HEIGHT;
    wheelMonth.scrollTop = selectedIndices.month * WHEEL_ITEM_HEIGHT;
    wheelYear.scrollTop = selectedIndices.year * WHEEL_ITEM_HEIGHT;
  }

  function lockProgrammaticScroll(durationMs: number): void {
    isProgrammaticScroll = true;
    if (programmaticTimer) clearTimeout(programmaticTimer);
    programmaticTimer = setTimeout(() => {
      wheelDay.classList.remove('is-animating');
      wheelMonth.classList.remove('is-animating');
      wheelYear.classList.remove('is-animating');
      refreshScroll();
      isProgrammaticScroll = false;
    }, durationMs);
  }

  function isoToClampedIndices(isoStr: string): { day: number; month: number; year: number } {
    const [yStr, mStr, dStr] = isoStr.split('-');
    const yNum = parseInt(yStr, 10);
    const mNum = parseInt(mStr, 10);
    const dNum = parseInt(dStr, 10);

    const clampedYearNum = Math.max(loYear, Math.min(hiYear, yNum));
    const yearIdx = Math.max(0, Math.min(yearsList.length - 1, hiYear - clampedYearNum));
    const monthIdx = Math.max(0, Math.min(11, mNum - 1));
    const maxDays = new Date(clampedYearNum, monthIdx + 1, 0).getDate();
    const dayIdx = Math.max(0, Math.min(maxDays - 1, dNum - 1));
    return { day: dayIdx, month: monthIdx, year: yearIdx };
  }

  function setDateFromIndices(
    dayIdx: number,
    monthIdx: number,
    yearIdx: number,
    animate: boolean,
    source: DateWheelChangeSource,
  ): void {
    let clampedYearIdx = Math.max(0, Math.min(yearsList.length - 1, yearIdx));
    let clampedMonthIdx = Math.max(0, Math.min(monthsList.length - 1, monthIdx));
    let y = yearsList[clampedYearIdx];
    let m = monthsList[clampedMonthIdx];

    let maxDays = new Date(parseInt(y, 10), parseInt(m, 10), 0).getDate();
    let clampedDayIdx = Math.max(0, Math.min(maxDays - 1, dayIdx));
    let d = daysList[clampedDayIdx];

    let candidateDate = `${y}-${m}-${d}`;
    let shouldAnimate = animate;

    if (maxIso && candidateDate > maxIso) {
      const boundIndices = isoToClampedIndices(maxIso);
      clampedDayIdx = boundIndices.day;
      clampedMonthIdx = boundIndices.month;
      clampedYearIdx = boundIndices.year;
      y = yearsList[clampedYearIdx];
      m = monthsList[clampedMonthIdx];
      d = daysList[clampedDayIdx];
      maxDays = new Date(parseInt(y, 10), parseInt(m, 10), 0).getDate();
      candidateDate = `${y}-${m}-${d}`;
      if (source !== 'init') {
        shouldAnimate = true;
        options.onClamp?.('max', candidateDate);
      }
    } else if (minIso && candidateDate < minIso) {
      const boundIndices = isoToClampedIndices(minIso);
      clampedDayIdx = boundIndices.day;
      clampedMonthIdx = boundIndices.month;
      clampedYearIdx = boundIndices.year;
      y = yearsList[clampedYearIdx];
      m = monthsList[clampedMonthIdx];
      d = daysList[clampedDayIdx];
      maxDays = new Date(parseInt(y, 10), parseInt(m, 10), 0).getDate();
      candidateDate = `${y}-${m}-${d}`;
      if (source !== 'init') {
        shouldAnimate = true;
        options.onClamp?.('min', candidateDate);
      }
    }

    selectedIndices = { day: clampedDayIdx, month: clampedMonthIdx, year: clampedYearIdx };
    currentValue = candidateDate;

    applyValidDaysMask(maxDays);
    applyColumnHighlight(dayButtons, clampedDayIdx);
    applyColumnHighlight(monthButtons, clampedMonthIdx);
    applyColumnHighlight(yearButtons, clampedYearIdx);

    lockProgrammaticScroll(shouldAnimate ? 300 : 60);
    scrollColumnToIndex(wheelDay, clampedDayIdx, shouldAnimate);
    scrollColumnToIndex(wheelMonth, clampedMonthIdx, shouldAnimate);
    scrollColumnToIndex(wheelYear, clampedYearIdx, shouldAnimate);

    if (source !== 'init') {
      options.onChange?.(currentValue, { animate: shouldAnimate, source });
    }
  }

  function syncFromDateString(dateStr: string, animate: boolean, source: DateWheelChangeSource): void {
    const norm = normalizeIsoDate(dateStr);
    if (!norm) return;
    const indices = isoToClampedIndices(norm);
    setDateFromIndices(indices.day, indices.month, indices.year, animate, source);
  }

  function selectFromColumnClick(colKey: 'day' | 'month' | 'year', idx: number): void {
    triggerHaptic('select');
    const next = { ...selectedIndices, [colKey]: idx };
    setDateFromIndices(next.day, next.month, next.year, true, 'click');
  }

  function readScrollIndex(col: HTMLElement, maxLen: number): number {
    const idx = Math.round(col.scrollTop / WHEEL_ITEM_HEIGHT);
    return Math.max(0, Math.min(maxLen - 1, idx));
  }

  function handleNativeWheelScroll(): void {
    if (isProgrammaticScroll) return;
    const dIdx = readScrollIndex(wheelDay, daysList.length);
    const mIdx = readScrollIndex(wheelMonth, monthsList.length);
    const yIdx = readScrollIndex(wheelYear, yearsList.length);
    applyColumnHighlight(dayButtons, dIdx);
    applyColumnHighlight(monthButtons, mIdx);
    applyColumnHighlight(yearButtons, yIdx);

    if (scrollSettleTimer) clearTimeout(scrollSettleTimer);
    scrollSettleTimer = setTimeout(() => {
      if (isProgrammaticScroll) return;
      const settledDay = readScrollIndex(wheelDay, daysList.length);
      const settledMonth = readScrollIndex(wheelMonth, monthsList.length);
      const settledYear = readScrollIndex(wheelYear, yearsList.length);
      if (
        settledDay !== selectedIndices.day
        || settledMonth !== selectedIndices.month
        || settledYear !== selectedIndices.year
      ) {
        triggerHaptic('select');
        setDateFromIndices(settledDay, settledMonth, settledYear, false, 'scroll');
      }
    }, 90);
  }

  wheelDay.addEventListener('scroll', handleNativeWheelScroll, { passive: true });
  wheelMonth.addEventListener('scroll', handleNativeWheelScroll, { passive: true });
  wheelYear.addEventListener('scroll', handleNativeWheelScroll, { passive: true });

  function attachColumnKeyNavigation(col: HTMLElement, colKey: 'day' | 'month' | 'year', maxLen: number): void {
    col.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const cur = selectedIndices[colKey];
      const nextIdx = Math.max(0, Math.min(maxLen - 1, cur + (e.key === 'ArrowDown' ? 1 : -1)));
      if (nextIdx !== cur) {
        selectFromColumnClick(colKey, nextIdx);
      }
    });
  }

  attachColumnKeyNavigation(wheelDay, 'day', daysList.length);
  attachColumnKeyNavigation(wheelMonth, 'month', monthsList.length);
  attachColumnKeyNavigation(wheelYear, 'year', yearsList.length);

  function attachDesktopMouseDrag(col: HTMLElement): void {
    let dragging = false;
    let moved = false;
    let startY = 0;
    let startScrollTop = 0;

    const onMouseMove = (e: MouseEvent): void => {
      if (!dragging) return;
      const delta = e.clientY - startY;
      if (!moved && Math.abs(delta) > 5) {
        moved = true;
        col.classList.add('is-dragging');
      }
      if (moved) {
        col.scrollTop = startScrollTop - delta;
      }
    };

    const stopDragging = (): void => {
      if (!dragging) return;
      dragging = false;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', stopDragging);
      if (moved) {
        col.classList.remove('is-dragging');
        handleNativeWheelScroll();
      }
    };

    col.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      moved = false;
      startY = e.clientY;
      startScrollTop = col.scrollTop;
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', stopDragging);
    });

    cleanupDragFns.push(stopDragging);
  }

  attachDesktopMouseDrag(wheelDay);
  attachDesktopMouseDrag(wheelMonth);
  attachDesktopMouseDrag(wheelYear);

  const initialSeed = normalizeIsoDate(options.value) || todayIso;
  syncFromDateString(initialSeed, false, 'init');

  let lgReelHandle: { update: (next: { ariaLabel: string; value?: string; min?: string; max?: string; mode?: 'date'; showQuickToday?: boolean; onChange?: (iso: string) => void }) => void; destroy: () => void } | null = null;
  let lgDestroyed = false;

  if (isLiquidGlassStyle()) {
    const lgHost = document.createElement('div');
    lgHost.className = 'lg-date-reel-slot';
    wheelWrap.appendChild(lgHost);
    const minBound = minIso || `${String(loYear).padStart(4, '0')}-01-01`;
    const maxBound = maxIso || `${String(hiYear).padStart(4, '0')}-12-31`;
    void loadLiquidGlassBridge().then((lg) => {
      if (lgDestroyed) return;
      Array.from(wheelWrap.children).forEach((child) => {
        if (child !== lgHost) (child as HTMLElement).hidden = true;
      });
      lgReelHandle = lg.mountGlassDateReel(lgHost, {
        ariaLabel: 'Chọn ngày',
        value: currentValue,
        min: minBound,
        max: maxBound,
        mode: 'date',
        showQuickToday: false,
        onChange: (iso) => {
          const norm = normalizeIsoDate(iso);
          if (!norm || norm === currentValue) return;
          currentValue = norm;
          options.onChange?.(currentValue, { animate: true, source: 'scroll' });
        },
      });
    });
  }

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      refreshScroll();
    });
  });

  return {
    element: wheelWrap,
    getValue: () => currentValue,
    setValue: (isoDate: string, opts?: { animate?: boolean }) => {
      syncFromDateString(isoDate, Boolean(opts?.animate), 'api');
      if (lgReelHandle) {
        const minBound = minIso || `${String(loYear).padStart(4, '0')}-01-01`;
        const maxBound = maxIso || `${String(hiYear).padStart(4, '0')}-12-31`;
        lgReelHandle.update({
          ariaLabel: 'Chọn ngày',
          value: currentValue,
          min: minBound,
          max: maxBound,
          mode: 'date',
          showQuickToday: false,
          onChange: (iso) => {
            const norm = normalizeIsoDate(iso);
            if (!norm || norm === currentValue) return;
            currentValue = norm;
            options.onChange?.(currentValue, { animate: true, source: 'scroll' });
          },
        });
      }
    },
    refreshScroll,
    destroy: () => {
      lgDestroyed = true;
      lgReelHandle?.destroy();
      lgReelHandle = null;
      if (programmaticTimer) clearTimeout(programmaticTimer);
      if (scrollSettleTimer) clearTimeout(scrollSettleTimer);
      cleanupDragFns.forEach((fn) => fn());
    },
  };
}

// ── Bottom Sheet Date Picker ('Hôm nay' & 'Xong') ───────────────────────────

export interface DateSheetOptions {
  title?: string;
  /** Selected date in 'YYYY-MM-DD' or '' */
  value?: string;
  /** Fallback wheel position when `value` is empty (defaults to today clamped to min/max) */
  defaultValue?: string;
  /** Minimum selectable date 'YYYY-MM-DD' */
  min?: string;
  /** Maximum selectable date 'YYYY-MM-DD' */
  max?: string;
  /** Minimum year in year wheel (defaults to year of `min`, or 1940) */
  minYear?: number;
  /** Maximum year in year wheel (defaults to year of `max`, or current year) */
  maxYear?: number;
  /** Invoked with 'YYYY-MM-DD' when user taps 'Xong' */
  onConfirm: (isoDate: string) => void;
  /** Optional callback when sheet closes */
  onClose?: () => void;
}

export interface DateSheetController {
  close: () => void;
  element: HTMLElement;
  wheel: DateWheelController;
}

function trapFocusInSheet(container: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== 'Tab') return;
  const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export function openDateSheet(options: DateSheetOptions): DateSheetController {
  const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const prevBodyTouchAction = document.body.style.touchAction;
  if (prevBodyTouchAction === 'none') {
    document.body.style.touchAction = '';
  }

  const scrim = document.createElement('div');
  scrim.className = 'c-scrim c-date-sheet-scrim';

  const sheetTitle = options.title ?? 'Chọn ngày';
  const sheet = document.createElement('section');
  sheet.className = 'c-sheet c-date-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', sheetTitle);

  const handleZone = document.createElement('div');
  handleZone.className = 'c-sheet__handle-zone';
  const handle = document.createElement('div');
  handle.className = 'c-sheet__handle';
  handleZone.appendChild(handle);
  sheet.appendChild(handleZone);

  const header = document.createElement('header');
  header.className = 'c-sheet__header';
  const titleEl = document.createElement('h2');
  titleEl.className = 'c-sheet__title';
  titleEl.textContent = sheetTitle;
  header.appendChild(titleEl);
  header.appendChild(
    createIconButton({
      icon: 'close',
      ariaLabel: 'Đóng bảng chọn ngày',
      variant: 'ghost',
      onClick: () => close(),
    }),
  );
  sheet.appendChild(header);

  const body = document.createElement('div');
  body.className = 'c-sheet__body c-date-sheet__body';

  const previewPill = document.createElement('div');
  previewPill.className = 'c-date-sheet__preview';

  const todayIso = formatIsoDateLocal(new Date());
  const initialIso =
    normalizeIsoDate(options.value)
    || normalizeIsoDate(options.defaultValue)
    || todayIso;

  const updatePreviewText = (iso: string): void => {
    previewPill.textContent = formatDateVietnamese(iso);
  };

  const wheel = createDateWheel({
    value: initialIso,
    min: options.min,
    max: options.max,
    minYear: options.minYear,
    maxYear: options.maxYear,
    onChange: (iso) => updatePreviewText(iso),
  });
  updatePreviewText(wheel.getValue());

  const actions = document.createElement('div');
  actions.className = 'c-date-sheet__actions';

  const todayBtn = createButton({
    label: 'Hôm nay',
    variant: 'secondary',
    size: 'md',
    pill: true,
    block: true,
    onClick: () => {
      triggerHaptic('select');
      wheel.setValue(formatIsoDateLocal(new Date()), { animate: true });
    },
  });

  const confirmBtn = createButton({
    label: 'Xong',
    variant: 'primary',
    size: 'md',
    pill: true,
    block: true,
    leadingIcon: 'check',
    onClick: () => {
      triggerHaptic('confirm');
      const chosen = wheel.getValue();
      close();
      options.onConfirm(chosen);
    },
  });

  actions.append(todayBtn.element, confirmBtn.element);
  body.append(previewPill, wheel.element, actions);
  sheet.appendChild(body);

  let closed = false;
  let historyId: string | null = null;

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      e.stopPropagation();
      trapFocusInSheet(sheet, e);
    }
  };

  const cleanupDom = (): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown, true);
    document.body.style.touchAction = prevBodyTouchAction;
    wheel.destroy();
    scrim.classList.remove('is-open');
    sheet.classList.remove('is-open');
    window.setTimeout(() => {
      scrim.remove();
      sheet.remove();
      previouslyFocused?.focus?.({ preventScroll: true });
    }, 220);
  };

  const close = (): void => {
    if (closed) return;
    const layerToClose = historyId;
    historyId = null;
    options.onClose?.();
    cleanupDom();
    if (layerToClose) closeHistoryLayer(layerToClose);
  };

  historyId = openHistoryLayer((reason) => {
    historyId = null;
    if (reason === 'back') options.onClose?.();
    cleanupDom();
  });

  scrim.addEventListener('click', close);
  document.addEventListener('keydown', onKeyDown, true);

  // Drag-to-dismiss on handle zone
  let dragStartY = 0;
  let dragDeltaY = 0;
  let dragging = false;

  handleZone.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragStartY = e.clientY;
    dragDeltaY = 0;
    sheet.classList.add('is-dragging');
    try {
      handleZone.setPointerCapture(e.pointerId);
    } catch {}
  });

  handleZone.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dragDeltaY = Math.max(0, e.clientY - dragStartY);
    sheet.style.transform = `translateY(${dragDeltaY}px)`;
  });

  const endDrag = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('is-dragging');
    try {
      if (handleZone.hasPointerCapture(e.pointerId)) handleZone.releasePointerCapture(e.pointerId);
    } catch {}
    if (dragDeltaY > 96) {
      close();
    } else {
      sheet.style.transform = '';
    }
  };

  handleZone.addEventListener('pointerup', endDrag);
  handleZone.addEventListener('pointercancel', endDrag);

  const syncDateSheetBounds = (): void => {
    const vh = Math.max(
      360,
      Math.round(Math.max(window.visualViewport?.height || 0, window.innerHeight || 0, document.documentElement.clientHeight || 0)),
    );
    const sheetMaxPx = Math.max(260, Math.round(vh * 0.88));
    const bodyMaxPx = Math.max(180, sheetMaxPx - 124);
    sheet.style.setProperty('display', 'block', 'important');
    sheet.style.setProperty('height', 'auto', 'important');
    sheet.style.setProperty('min-height', '0px', 'important');
    sheet.style.setProperty('max-height', `${sheetMaxPx}px`, 'important');
    body.style.setProperty('height', 'auto', 'important');
    body.style.setProperty('min-height', '0px', 'important');
    body.style.setProperty('max-height', `${bodyMaxPx}px`, 'important');
  };
  syncDateSheetBounds();

  document.body.append(scrim, sheet);
  void sheet.offsetHeight;
  wheel.refreshScroll();
  requestAnimationFrame(() => {
    if (closed) return;
    syncDateSheetBounds();
    scrim.classList.add('is-open');
    sheet.classList.add('is-open');
    wheel.refreshScroll();
    confirmBtn.element.focus({ preventScroll: true });
  });

  return { close, element: sheet, wheel };
}

// ── Tappable Form Date Field (Shows dd/mm/yyyy & Opens Date Sheet) ───────────

export interface DateFieldOptions {
  /** Optional id assigned to the tappable button (associates with <label for="...">) */
  id?: string;
  /** Optional form field name synced to an internal <input type="hidden"> for FormData */
  name?: string;
  /** Optional visible field label rendered above the button */
  label?: string;
  /** Accessible label for the button (defaults to label ?? sheetTitle ?? 'Chọn ngày') */
  ariaLabel?: string;
  /** Title displayed at the top of the bottom sheet */
  sheetTitle?: string;
  /** Initial value in 'YYYY-MM-DD' or '' */
  value?: string;
  /** Fallback wheel date when `value` is empty */
  defaultValue?: string;
  /** Text displayed when value is empty (default: 'Chọn ngày') */
  placeholder?: string;
  /** Minimum selectable date 'YYYY-MM-DD' */
  min?: string;
  /** Maximum selectable date 'YYYY-MM-DD' */
  max?: string;
  /** Minimum year in wheel (defaults to year of `min`, or 1940) */
  minYear?: number;
  /** Maximum year in wheel (defaults to year of `max`, or current year) */
  maxYear?: number;
  disabled?: boolean;
  className?: string;
  /** Fired with 'YYYY-MM-DD' when user confirms a date in the sheet */
  onChange?: (isoDate: string) => void;
}

export interface DateFieldController {
  element: HTMLElement;
  button: HTMLButtonElement;
  input: HTMLInputElement;
  getValue: () => string;
  setValue: (isoDate: string) => void;
}

export function createDateField(options: DateFieldOptions = {}): DateFieldController {
  const placeholderText = options.placeholder ?? 'Chọn ngày';
  const accessibleLabel = options.ariaLabel ?? options.label ?? options.sheetTitle ?? placeholderText;
  const buttonId = options.id ?? `cil-date-field-${++dateWheelSeq}`;

  const root = document.createElement('div');
  root.className = `c-date-field${options.className ? ` ${options.className}` : ''}`;

  if (options.label) {
    const labelEl = document.createElement('label');
    labelEl.className = 'c-field__label c-date-field__label';
    labelEl.htmlFor = buttonId;
    labelEl.textContent = options.label;
    root.appendChild(labelEl);
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.id = buttonId;
  button.className = 'c-date-field__btn';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-label', accessibleLabel);
  if (options.disabled) button.disabled = true;

  const lead = document.createElement('span');
  lead.className = 'c-date-field__lead';

  const calIcon = document.createElement('span');
  calIcon.className = 'c-date-field__icon';
  calIcon.setAttribute('aria-hidden', 'true');
  calIcon.innerHTML = iconMarkup('calendar', { size: 20 });

  const valueText = document.createElement('span');
  valueText.className = 'c-date-field__value';

  lead.append(calIcon, valueText);

  const chevron = document.createElement('span');
  chevron.className = 'c-date-field__chevron';
  chevron.setAttribute('aria-hidden', 'true');
  chevron.innerHTML = iconMarkup('chevron-down', { size: 16 });

  button.append(lead, chevron);

  const hiddenInput = document.createElement('input');
  hiddenInput.type = 'hidden';
  if (options.name) hiddenInput.name = options.name;

  root.append(button, hiddenInput);

  let currentValue = '';

  const setValue = (isoDate: string): void => {
    currentValue = normalizeIsoDate(isoDate);
    hiddenInput.value = currentValue;
    button.value = currentValue;
    button.dataset.value = currentValue;
    if (currentValue) {
      valueText.textContent = formatDateDdMmYyyy(currentValue);
      valueText.classList.remove('is-placeholder');
    } else {
      valueText.textContent = placeholderText;
      valueText.classList.add('is-placeholder');
    }
  };

  setValue(options.value ?? '');

  button.addEventListener('click', () => {
    if (button.disabled) return;
    triggerHaptic('tap');
    openDateSheet({
      title: options.sheetTitle ?? options.label ?? accessibleLabel,
      value: currentValue,
      defaultValue: options.defaultValue,
      min: options.min,
      max: options.max,
      minYear: options.minYear,
      maxYear: options.maxYear,
      onConfirm: (chosenIso) => {
        setValue(chosenIso);
        options.onChange?.(chosenIso);
      },
    });
  });

  return {
    element: root,
    button,
    input: hiddenInput,
    getValue: () => currentValue,
    setValue,
  };
}
