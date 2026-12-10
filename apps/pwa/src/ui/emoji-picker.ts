/* ============================================================
   Lucian UX/UI Prompt #477 (MIT License © 2026 Seokwoooo)
   Adapted to Check IN Love Vanilla TS + Obsidian Graphite tokens
   ============================================================ */

import {
  EMOJI_CATEGORIES,
  getEmojisByCategory,
  isEmojiOnlyTextValue,
  pushRecentEmoji,
  readRecentEmojis,
  searchEmojiCatalog,
  type EmojiCategoryId,
  type EmojiEntry,
} from '../data/emoji-catalog';
import { triggerHaptic } from './haptics';
import { isReducedMotionActive } from './theme/index';

export interface EmojiSelectMeta {
  readonly sourceEl: HTMLElement;
  readonly sourceRect: DOMRect;
  readonly isCustom: boolean;
}

export interface EmojiPickerOptions {
  readonly mode?: 'reaction' | 'insert';
  readonly compact?: boolean;
  readonly selectedEmojis?: ReadonlySet<string>;
  readonly placeholder?: string;
  readonly onSelect: (emoji: string, meta: EmojiSelectMeta) => void;
}

export interface EmojiPickerController {
  readonly element: HTMLElement;
  readonly focusSearch: () => void;
  readonly resetSearch: () => void;
  readonly setSelectedEmojis: (selected: ReadonlySet<string>) => void;
  readonly destroy: () => void;
}

const TAB_SVG_BY_CATEGORY: Record<EmojiCategoryId, string> = {
  smileys:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.2a4.2 4.2 0 0 0 7 0"/><path d="M9.2 9.6v.6M14.8 9.6v.6"/></svg>',
  gestures:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 11.5V6a1.5 1.5 0 0 1 3 0v5M11 10.5V4.6a1.5 1.5 0 0 1 3 0v6M14 10.5V6.2a1.5 1.5 0 0 1 3 0v7.3c0 3.9-2.6 6.5-6 6.5-2.4 0-3.9-1.2-5.2-3.2L4.2 14a1.5 1.5 0 0 1 2.4-1.8L8 13.6"/></svg>',
  hearts:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19.5s-7.5-4.4-7.5-9.8A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.3c0 5.4-7.5 9.8-7.5 9.8Z"/></svg>',
  food:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 9.5h11v4.5a5.5 5.5 0 0 1-11 0Z"/><path d="M16.5 10.5h1.2a2.3 2.3 0 0 1 0 4.6h-1.6M8.5 3.8c-.8 1 .8 1.6 0 2.8M12 3.8c-.8 1 .8 1.6 0 2.8"/></svg>',
  activity:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5c-2.3 2.3-3.4 5.1-3.4 8.5s1.1 6.2 3.4 8.5M12 3.5c2.3 2.3 3.4 5.1 3.4 8.5s-1.1 6.2-3.4 8.5M3.8 9.5h16.4M3.8 14.5h16.4"/></svg>',
};

function prefersReducedMotion(): boolean {
  if (isReducedMotionActive()) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

/**
 * Parabolic WAAPI flight animation from the tapped emoji button directly onto a
 * target reaction tray / bubble pill anywhere in the viewport.
 */
export function flyEmojiToTarget(
  emoji: string,
  fromRect: DOMRect | null,
  targetEl: HTMLElement | null,
  onLand?: () => void,
): void {
  const triggerBump = (): void => {
    if (targetEl && targetEl.isConnected) {
      targetEl.classList.remove('is-emoji-bump');
      void targetEl.offsetWidth;
      targetEl.classList.add('is-emoji-bump');
      window.setTimeout(() => targetEl.classList.remove('is-emoji-bump'), 480);
    }
    onLand?.();
  };

  if (
    prefersReducedMotion()
    || !fromRect
    || !targetEl
    || !targetEl.isConnected
    || typeof document === 'undefined'
    || (fromRect.width === 0 && fromRect.height === 0)
  ) {
    triggerBump();
    return;
  }

  const targetRect = targetEl.getBoundingClientRect();
  if (targetRect.width === 0 && targetRect.height === 0) {
    triggerBump();
    return;
  }

  const fly = document.createElement('span');
  fly.className = 'c-emoji-fly';
  fly.textContent = emoji;
  fly.setAttribute('aria-hidden', 'true');
  fly.style.left = `${fromRect.left + fromRect.width / 2}px`;
  fly.style.top = `${fromRect.top + fromRect.height / 2}px`;
  document.body.appendChild(fly);

  if (typeof fly.animate !== 'function') {
    fly.remove();
    triggerBump();
    return;
  }

  const dx = targetRect.left + Math.min(targetRect.width / 2, 36) - (fromRect.left + fromRect.width / 2);
  const dy = targetRect.top + targetRect.height / 2 - (fromRect.top + fromRect.height / 2);
  const liftY = Math.min(dy * 0.45, 0) - 48;

  const anim = fly.animate(
    [
      { transform: 'translate(-50%, -50%) scale(1.25)', opacity: 1 },
      {
        transform: `translate(calc(-50% + ${dx * 0.38}px), calc(-50% + ${liftY}px)) scale(1.65) rotate(-12deg)`,
        opacity: 1,
        offset: 0.46,
      },
      {
        transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.88) rotate(0deg)`,
        opacity: 0.92,
      },
    ],
    {
      duration: 560,
      easing: 'cubic-bezier(0.4, 0.1, 0.3, 1)',
      fill: 'forwards',
    },
  );

  const cleanup = (): void => {
    fly.remove();
    triggerBump();
  };
  anim.onfinish = cleanup;
  anim.oncancel = cleanup;
}

export function createEmojiPicker(options: EmojiPickerOptions): EmojiPickerController {
  const mode = options.mode ?? 'reaction';
  let selectedSet = new Set<string>(options.selectedEmojis ?? []);
  let activeTabIndex = 0;
  let recentEmojis = readRecentEmojis();

  const root = document.createElement('div');
  root.className = `c-ep${options.compact ? ' c-ep--compact' : ''}`;
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Bộ chọn biểu tượng cảm xúc');

  // 1. Search bar
  const searchWrap = document.createElement('label');
  searchWrap.className = 'c-ep__search';
  searchWrap.innerHTML =
    '<svg class="c-ep__search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/></svg>';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'c-ep__query';
  searchInput.autocomplete = 'off';
  searchInput.spellcheck = false;
  searchInput.placeholder = options.placeholder ?? 'Tìm emoji (vd: tim, cười, trà sữa)...';
  searchInput.setAttribute('aria-label', 'Tìm kiếm emoji');

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'c-ep__clear';
  clearBtn.hidden = true;
  clearBtn.setAttribute('aria-label', 'Xoá từ khoá tìm kiếm');
  clearBtn.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  searchWrap.append(searchInput, clearBtn);

  // 2. Recent row
  const recentRow = document.createElement('div');
  recentRow.className = 'c-ep__recent';
  recentRow.innerHTML =
    '<svg class="c-ep__recent-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';

  const recentList = document.createElement('div');
  recentList.className = 'c-ep__recent-list';
  recentList.setAttribute('role', 'group');
  recentList.setAttribute('aria-label', 'Dùng gần đây');
  recentRow.appendChild(recentList);

  // 3. Category tab bar with sliding indicator
  const tabsEl = document.createElement('div');
  tabsEl.className = 'c-ep__tabs';
  tabsEl.setAttribute('role', 'tablist');
  tabsEl.setAttribute('aria-label', 'Danh mục emoji');

  const indicator = document.createElement('span');
  indicator.className = 'c-ep__ind';
  indicator.setAttribute('aria-hidden', 'true');
  tabsEl.appendChild(indicator);

  const tabButtons: HTMLButtonElement[] = EMOJI_CATEGORIES.map((cat, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'c-ep__tab';
    btn.dataset.categoryId = cat.id;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-label', cat.label);
    btn.title = cat.label;
    btn.setAttribute('aria-selected', String(idx === 0));
    btn.tabIndex = idx === 0 ? 0 : -1;
    btn.innerHTML = TAB_SVG_BY_CATEGORY[cat.id];
    tabsEl.appendChild(btn);
    return btn;
  });

  // 4. Emoji grid panel
  const grid = document.createElement('div');
  grid.className = 'c-ep__grid';
  grid.setAttribute('role', 'tabpanel');

  // 5. Screen-reader status live region
  const live = document.createElement('p');
  live.className = 'c-ep__live';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');

  root.append(searchWrap, recentRow, tabsEl, grid, live);

  function createEmojiCell(emoji: string, label?: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    const baseCls = mode === 'reaction' ? 'c-ep__cell reaction-option' : 'c-ep__cell';
    btn.className = `${baseCls}${selectedSet.has(emoji) ? ' is-selected selected' : ''}`;
    btn.dataset.emoji = emoji;
    if (mode === 'reaction') btn.dataset.type = emoji;
    btn.setAttribute('aria-label', label ? `${label} ${emoji}` : emoji);
    if (label) btn.title = label;

    const glyph = document.createElement('span');
    glyph.className = 'c-ep__glyph';
    glyph.setAttribute('aria-hidden', 'true');
    glyph.textContent = emoji;
    btn.appendChild(glyph);
    return btn;
  }

  function renderRecent(animateNewest: boolean): void {
    recentList.replaceChildren();
    recentEmojis.forEach((emoji, index) => {
      const btn = createEmojiCell(emoji);
      if (animateNewest && index === 0 && !prefersReducedMotion()) {
        btn.classList.add('is-new');
      }
      recentList.appendChild(btn);
    });
  }

  function renderGrid(entries: readonly EmojiEntry[], animate: boolean, rawQuery = ''): void {
    grid.replaceChildren();
    grid.scrollTop = 0;

    if (entries.length === 0) {
      const trimmed = rawQuery.trim();
      if (trimmed && isEmojiOnlyTextValue(trimmed)) {
        const customBtn = document.createElement('button');
        customBtn.type = 'button';
        customBtn.className = 'c-ep__custom-btn';
        customBtn.dataset.emoji = trimmed;
        customBtn.dataset.customEmoji = '1';
        const glyph = document.createElement('span');
        glyph.className = 'c-ep__custom-glyph';
        glyph.textContent = trimmed;
        const copy = document.createElement('span');
        copy.textContent = mode === 'insert' ? `Chèn ${trimmed}` : `Thả ${trimmed}`;
        customBtn.append(glyph, copy);
        grid.appendChild(customBtn);
        return;
      }

      const empty = document.createElement('p');
      empty.className = 'c-ep__empty';
      empty.textContent = 'Không tìm thấy emoji phù hợp';
      grid.appendChild(empty);
      return;
    }

    entries.forEach((entry, index) => {
      const cell = createEmojiCell(entry.emoji, entry.label);
      cell.style.setProperty('--ep-d', String(Math.min(index, 24)));
      cell.tabIndex = index === 0 ? 0 : -1;
      grid.appendChild(cell);
    });

    grid.classList.remove('is-in');
    if (animate && !prefersReducedMotion()) {
      void grid.offsetWidth;
      grid.classList.add('is-in');
    }
  }

  function setTab(index: number, animate: boolean): void {
    activeTabIndex = index;
    const cat = EMOJI_CATEGORIES[index]!;
    tabButtons.forEach((btn, idx) => {
      btn.setAttribute('aria-selected', String(idx === index));
      btn.tabIndex = idx === index ? 0 : -1;
    });
    tabsEl.style.setProperty('--ep-tab-i', String(index));
    indicator.style.setProperty('--ep-tab-i', String(index));
    tabsEl.classList.remove('is-off');
    grid.setAttribute('aria-label', cat.label);
    renderGrid(getEmojisByCategory(cat.id), animate);
  }

  function handlePick(btn: HTMLButtonElement): void {
    const emoji = btn.dataset.emoji;
    if (!emoji) return;
    const isCustom = btn.dataset.customEmoji === '1';
    const glyphEl = btn.querySelector<HTMLElement>('.c-ep__glyph, .c-ep__custom-glyph') ?? btn;
    const sourceRect = glyphEl.getBoundingClientRect();

    triggerHaptic('tap');
    recentEmojis = pushRecentEmoji(emoji);
    renderRecent(true);
    live.textContent = mode === 'insert' ? `Đã chèn ${emoji}` : `Đã chọn cảm xúc ${emoji}`;

    options.onSelect(emoji, {
      sourceEl: btn,
      sourceRect,
      isCustom,
    });
  }

  const onRootClick = (event: MouseEvent): void => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>(
      '.c-ep__cell, .c-ep__custom-btn',
    );
    if (!target || !root.contains(target)) return;
    event.stopPropagation();
    handlePick(target);
  };

  const onTabClick = (event: MouseEvent): void => {
    const tabBtn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.c-ep__tab');
    if (!tabBtn) return;
    const idx = tabButtons.indexOf(tabBtn);
    if (idx < 0) return;
    if (searchInput.value) {
      searchInput.value = '';
      clearBtn.hidden = true;
    }
    triggerHaptic('select');
    setTab(idx, true);
  };

  const onTabsKeydown = (event: KeyboardEvent): void => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const nextIdx = (activeTabIndex + delta + tabButtons.length) % tabButtons.length;
    if (searchInput.value) {
      searchInput.value = '';
      clearBtn.hidden = true;
    }
    setTab(nextIdx, true);
    tabButtons[nextIdx]?.focus();
  };

  const onSearchInput = (): void => {
    const raw = searchInput.value;
    clearBtn.hidden = raw.length === 0;
    const trimmed = raw.trim();
    if (!trimmed) {
      setTab(activeTabIndex, false);
      return;
    }
    tabsEl.classList.add('is-off');
    tabButtons.forEach((btn) => btn.setAttribute('aria-selected', 'false'));
    grid.setAttribute('aria-label', 'Kết quả tìm kiếm emoji');
    renderGrid(searchEmojiCatalog(trimmed), false, trimmed);
  };

  const onSearchKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowDown') {
      const first = grid.querySelector<HTMLButtonElement>('.c-ep__cell, .c-ep__custom-btn');
      if (!first) return;
      event.preventDefault();
      first.focus();
      return;
    }
    if (event.key === 'Enter' && !event.isComposing) {
      const first = grid.querySelector<HTMLButtonElement>('.c-ep__cell, .c-ep__custom-btn');
      if (!first) return;
      event.preventDefault();
      handlePick(first);
    }
  };

  const onClearClick = (): void => {
    searchInput.value = '';
    clearBtn.hidden = true;
    setTab(activeTabIndex, false);
    searchInput.focus();
  };

  const onGridKeydown = (event: KeyboardEvent): void => {
    const cells = Array.from(grid.querySelectorAll<HTMLButtonElement>('.c-ep__cell'));
    const currentIndex = cells.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex < 0) return;

    const offsets: Record<string, number> = {
      ArrowRight: currentIndex + 1,
      ArrowLeft: currentIndex - 1,
      ArrowDown: currentIndex + 8,
      ArrowUp: currentIndex - 8,
      Home: 0,
      End: cells.length - 1,
    };
    const nextRaw = offsets[event.key];
    if (nextRaw === undefined) return;

    event.preventDefault();
    if (nextRaw < 0 && event.key === 'ArrowUp') {
      tabButtons[activeTabIndex]?.focus();
      return;
    }
    const clamped = Math.max(0, Math.min(cells.length - 1, nextRaw));
    cells.forEach((c, idx) => {
      c.tabIndex = idx === clamped ? 0 : -1;
    });
    cells[clamped]?.focus();
  };

  root.addEventListener('click', onRootClick);
  tabsEl.addEventListener('click', onTabClick);
  tabsEl.addEventListener('keydown', onTabsKeydown);
  searchInput.addEventListener('input', onSearchInput);
  searchInput.addEventListener('keydown', onSearchKeydown);
  clearBtn.addEventListener('click', onClearClick);
  grid.addEventListener('keydown', onGridKeydown);

  renderRecent(false);
  setTab(0, false);

  return {
    element: root,
    focusSearch: () => searchInput.focus({ preventScroll: true }),
    resetSearch: () => {
      if (!searchInput.value) return;
      searchInput.value = '';
      clearBtn.hidden = true;
      setTab(activeTabIndex, false);
    },
    setSelectedEmojis: (selected: ReadonlySet<string>) => {
      selectedSet = new Set(selected);
      root.querySelectorAll<HTMLButtonElement>('.c-ep__cell').forEach((btn) => {
        btn.classList.toggle('is-selected', Boolean(btn.dataset.emoji && selectedSet.has(btn.dataset.emoji)));
      });
    },
    destroy: () => {
      root.removeEventListener('click', onRootClick);
      tabsEl.removeEventListener('click', onTabClick);
      tabsEl.removeEventListener('keydown', onTabsKeydown);
      searchInput.removeEventListener('input', onSearchInput);
      searchInput.removeEventListener('keydown', onSearchKeydown);
      clearBtn.removeEventListener('click', onClearClick);
      grid.removeEventListener('keydown', onGridKeydown);
    },
  };
}
