// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WHEEL_ITEM_HEIGHT,
  createDateField,
  createDateWheel,
  formatDateDdMmYyyy,
  formatDateVietnamese,
  formatIsoDateLocal,
  normalizeIsoDate,
  openDateSheet,
} from './date-wheel';

describe('date-wheel shared UI component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.body.style.touchAction = '';
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('formats and normalizes ISO dates safely including full timestamps and leap days', () => {
    expect(formatIsoDateLocal(new Date(2024, 1, 5))).toBe('2024-02-05');
    expect(normalizeIsoDate('2000-05-20T00:00:00.000Z')).toBe('2000-05-20');
    expect(normalizeIsoDate('2025-02-31')).toBe('2025-02-28');
    expect(normalizeIsoDate('2024-02-31')).toBe('2024-02-29');
    expect(normalizeIsoDate('')).toBe('');
    expect(normalizeIsoDate('invalid')).toBe('');

    expect(formatDateDdMmYyyy('2024-02-14')).toBe('14/02/2024');
    expect(formatDateDdMmYyyy('1998-11-03T12:00:00Z')).toBe('03/11/1998');
    expect(formatDateDdMmYyyy('')).toBe('');
    expect(formatDateVietnamese('2024-02-14')).toContain('14/02/2024');
  });

  it('renders configurable year range (1940..max) and clamps invalid month days & min/max bounds', () => {
    const onChange = vi.fn();
    const onClamp = vi.fn();

    const wheel = createDateWheel({
      value: '2000-05-20',
      min: '1940-03-10',
      max: '2026-08-15',
      onChange,
      onClamp,
    });
    document.body.appendChild(wheel.element);

    const cols = wheel.element.querySelectorAll<HTMLElement>('.c-date-wheel__col');
    expect(cols).toHaveLength(3);
    const [dayCol, monthCol, yearCol] = Array.from(cols);

    // Birthday year range 1940..2026 descending (87 years)
    const yearButtons = yearCol.querySelectorAll<HTMLButtonElement>('button');
    expect(yearButtons).toHaveLength(2026 - 1940 + 1);
    expect(yearButtons[0].dataset.value).toBe('2026');
    expect(yearButtons[yearButtons.length - 1].dataset.value).toBe('1940');
    expect(wheel.getValue()).toBe('2000-05-20');

    // Select non-leap year 2025, February, day 31 -> clamps to 2025-02-28
    yearCol.querySelector<HTMLButtonElement>('button[data-value="2025"]')!.click();
    monthCol.querySelector<HTMLButtonElement>('button[data-value="02"]')!.click();
    dayCol.querySelector<HTMLButtonElement>('button[data-value="31"]')!.click();
    expect(wheel.getValue()).toBe('2025-02-28');
    expect(dayCol.querySelector('button[data-value="28"]')!.classList.contains('selected')).toBe(true);
    expect(dayCol.querySelector('button[data-value="30"]')!.classList.contains('is-invalid-day')).toBe(true);

    // Exceeding max bound (2026-12-28 > 2026-08-15) clamps to 2026-08-15
    yearCol.querySelector<HTMLButtonElement>('button[data-value="2026"]')!.click();
    monthCol.querySelector<HTMLButtonElement>('button[data-value="12"]')!.click();
    expect(wheel.getValue()).toBe('2026-08-15');
    expect(onClamp).toHaveBeenCalledWith('max', '2026-08-15');

    // Going below min bound (1940-01-15 < 1940-03-10) clamps to 1940-03-10
    yearCol.querySelector<HTMLButtonElement>('button[data-value="1940"]')!.click();
    monthCol.querySelector<HTMLButtonElement>('button[data-value="01"]')!.click();
    expect(wheel.getValue()).toBe('1940-03-10');
    expect(onClamp).toHaveBeenCalledWith('min', '1940-03-10');
    expect(onChange).toHaveBeenCalled();

    wheel.destroy();
  });

  it('settles native wheel scroll and supports ArrowUp/ArrowDown keyboard navigation', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const wheel = createDateWheel({
      value: '2024-06-10',
      minYear: 2020,
      maxYear: 2026,
      onChange,
    });
    document.body.appendChild(wheel.element);

    // Advance past initial programmatic scroll lock (60ms)
    vi.advanceTimersByTime(80);

    const [dayCol] = Array.from(wheel.element.querySelectorAll<HTMLElement>('.c-date-wheel__col'));

    // Simulate user scrolling day column to index 14 (day 15)
    dayCol.scrollTop = 14 * WHEEL_ITEM_HEIGHT;
    dayCol.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(120);

    expect(wheel.getValue()).toBe('2024-06-15');
    expect(onChange).toHaveBeenCalledWith('2024-06-15', expect.objectContaining({ source: 'scroll' }));

    // Keyboard ArrowDown advances day to 16
    dayCol.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(wheel.getValue()).toBe('2024-06-16');

    wheel.destroy();
  });

  it('opens bottom sheet with Hôm nay & Xong buttons, supports empty initial value, and isolates Escape', () => {
    const todayIso = formatIsoDateLocal(new Date());
    const onConfirm = vi.fn();
    const parentEscapeSpy = vi.fn();
    document.addEventListener('keydown', parentEscapeSpy);

    const sheetCtrl = openDateSheet({
      title: 'Sinh nhật của bạn',
      value: '',
      defaultValue: '1999-10-20',
      min: '1940-01-01',
      max: todayIso,
      onConfirm,
    });

    const dialog = document.querySelector<HTMLElement>('.c-date-sheet')!;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('aria-label')).toBe('Sinh nhật của bạn');
    expect(sheetCtrl.wheel.getValue()).toBe('1999-10-20');

    // Click 'Hôm nay' button -> jumps wheel to todayIso without closing
    const todayBtn = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Hôm nay',
    )!;
    todayBtn.click();
    expect(sheetCtrl.wheel.getValue()).toBe(todayIso);
    expect(onConfirm).not.toHaveBeenCalled();

    // Pick 1995-04-12 then click 'Xong' -> confirms and closes
    sheetCtrl.wheel.setValue('1995-04-12');
    const confirmBtn = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Xong'),
    )!;
    confirmBtn.click();
    expect(onConfirm).toHaveBeenCalledWith('1995-04-12');

    // Verify Escape stops propagation so underlying modals are not closed
    const secondSheet = openDateSheet({
      title: 'Ngày ghé thăm',
      value: '2024-01-01',
      onConfirm,
    });
    expect(secondSheet.element.classList.contains('c-date-sheet')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(parentEscapeSpy).not.toHaveBeenCalled();

    document.removeEventListener('keydown', parentEscapeSpy);
  });

  it('renders tappable date field showing dd/mm/yyyy or placeholder and syncs FormData + sheet selection', () => {
    const onChange = vi.fn();
    const form = document.createElement('form');

    const field = createDateField({
      id: 'visited-date-btn',
      name: 'visitedDate',
      label: 'Ngày ghé thăm',
      placeholder: 'Chọn ngày ghé thăm',
      value: '',
      min: '1940-01-01',
      max: '2026-12-31',
      onChange,
    });
    form.appendChild(field.element);
    document.body.appendChild(form);

    // Initially empty -> shows placeholder
    expect(field.getValue()).toBe('');
    expect(field.button.textContent).toContain('Chọn ngày ghé thăm');
    expect(new FormData(form).get('visitedDate')).toBe('');

    // Tap field -> opens sheet -> pick date -> tap 'Xong'
    field.button.click();
    const sheet = document.querySelector<HTMLElement>('.c-date-sheet')!;
    expect(sheet).not.toBeNull();

    const [dayCol, monthCol, yearCol] = Array.from(
      sheet.querySelectorAll<HTMLElement>('.c-date-wheel__col'),
    );
    yearCol.querySelector<HTMLButtonElement>('button[data-value="2024"]')!.click();
    monthCol.querySelector<HTMLButtonElement>('button[data-value="02"]')!.click();
    dayCol.querySelector<HTMLButtonElement>('button[data-value="14"]')!.click();

    const confirmBtn = Array.from(sheet.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Xong'),
    )!;
    confirmBtn.click();

    expect(field.getValue()).toBe('2024-02-14');
    expect(field.button.value).toBe('2024-02-14');
    expect(field.button.textContent).toContain('14/02/2024');
    expect(new FormData(form).get('visitedDate')).toBe('2024-02-14');
    expect(onChange).toHaveBeenCalledWith('2024-02-14');
  });
});
