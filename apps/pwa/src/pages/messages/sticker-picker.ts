import {
  VN_DISHES,
  normalizeVnTokens,
  type VnDish,
  type VnRegion,
} from '../../data/vn-assets';
import { triggerHaptic } from '../../ui/haptics';
import { createEmojiPicker, type EmojiPickerController } from '../../ui/emoji-picker';
import { icon, iconMarkup } from '../../ui/icons/icons';
import { sendVnDishSealSticker } from '../../utils/message-sticker-input';

export interface ChatStickerPickerOptions {
  onOpen?: () => void;
  onClose?: () => void;
  onInsertEmoji?: (emoji: string) => void;
}

export interface ChatStickerPickerController {
  readonly button: HTMLButtonElement;
  readonly popover: HTMLElement;
  readonly isOpen: () => boolean;
  readonly open: () => void;
  readonly close: () => void;
  readonly toggle: () => void;
  readonly destroy: () => void;
}

type RegionFilter = 'all' | VnRegion;

interface IndexedDishStamp {
  readonly dish: VnDish;
  readonly tokens: readonly string[];
  readonly button: HTMLButtonElement;
}

const REGION_FILTERS: ReadonlyArray<{ id: RegionFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'bac', label: 'Bắc' },
  { id: 'trung', label: 'Trung' },
  { id: 'nam', label: 'Nam' },
];

export function matchesDishQuery(dish: VnDish, queryTokens: readonly string[]): boolean {
  if (queryTokens.length === 0) return true;
  const dishTokens = normalizeVnTokens(
    `${dish.name} ${dish.place} ${dish.english} ${dish.seal[0]} ${dish.seal[1]}`,
  );
  return queryTokens.every((qt) => dishTokens.some((dt) => dt.startsWith(qt)));
}

export function createChatStickerPicker(
  options: ChatStickerPickerOptions = {},
): ChatStickerPickerController {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'messages-sticker-button';
  button.setAttribute('aria-label', 'Mở khay sticker Món ngon');
  button.setAttribute('title', 'Sticker Món ngon');
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = iconMarkup('sticker', { size: 20 });

  const popover = document.createElement('div');
  popover.className = 'messages-sticker-popover';
  popover.hidden = true;
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', 'Khay sticker Món ngon');

  const header = document.createElement('div');
  header.className = 'messages-sticker-header';

  const tablist = document.createElement('div');
  tablist.className = 'messages-sticker-tabs';
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', 'Bộ sticker');

  const dishTab = document.createElement('button');
  dishTab.type = 'button';
  dishTab.className = 'messages-sticker-tab is-active';
  dishTab.id = 'chat-sticker-tab-dishes';
  dishTab.setAttribute('role', 'tab');
  dishTab.setAttribute('aria-selected', 'true');
  dishTab.setAttribute('aria-controls', 'chat-sticker-panel-dishes');
  const dishTabLabel = document.createElement('span');
  dishTabLabel.textContent = 'Món ngon';
  const dishTabCount = document.createElement('small');
  dishTabCount.className = 'messages-sticker-tab-count';
  dishTabCount.textContent = String(VN_DISHES.length);
  dishTab.append(dishTabLabel, dishTabCount);

  const emojiTab = document.createElement('button');
  emojiTab.type = 'button';
  emojiTab.className = 'messages-sticker-tab';
  emojiTab.id = 'chat-sticker-tab-emoji';
  emojiTab.setAttribute('role', 'tab');
  emojiTab.setAttribute('aria-selected', 'false');
  emojiTab.setAttribute('aria-controls', 'chat-sticker-panel-emoji');
  emojiTab.textContent = 'Emoji';

  tablist.append(dishTab, emojiTab);

  const regionGroup = document.createElement('div');
  regionGroup.className = 'messages-sticker-regions';
  regionGroup.setAttribute('role', 'group');
  regionGroup.setAttribute('aria-label', 'Lọc theo vùng miền');

  let activeRegion: RegionFilter = 'all';
  const regionButtons = new Map<RegionFilter, HTMLButtonElement>();

  for (const reg of REGION_FILTERS) {
    const regBtn = document.createElement('button');
    regBtn.type = 'button';
    regBtn.className = 'messages-sticker-region';
    regBtn.dataset.regionFilter = reg.id;
    regBtn.textContent = reg.label;
    regBtn.setAttribute('aria-pressed', String(reg.id === activeRegion));
    regionButtons.set(reg.id, regBtn);
    regionGroup.appendChild(regBtn);
  }

  header.append(tablist, regionGroup);

  const searchWrap = document.createElement('div');
  searchWrap.className = 'messages-sticker-search';
  searchWrap.appendChild(icon('search', { size: 16 }));

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'messages-sticker-search-input';
  searchInput.placeholder = 'Tìm phở, Huế, Hội An, Sài Gòn...';
  searchInput.setAttribute('aria-label', 'Tìm món ngon hoặc quê quán');
  searchInput.autocomplete = 'off';
  searchInput.spellcheck = false;

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'messages-sticker-search-clear';
  clearBtn.hidden = true;
  clearBtn.setAttribute('aria-label', 'Xoá từ khoá tìm kiếm');
  clearBtn.appendChild(icon('close', { size: 16 }));

  searchWrap.append(searchInput, clearBtn);

  const panel = document.createElement('div');
  panel.className = 'messages-sticker-panel';
  panel.id = 'chat-sticker-panel-dishes';
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', 'chat-sticker-tab-dishes');

  const grid = document.createElement('div');
  grid.className = 'messages-sticker-grid';

  const emptyState = document.createElement('p');
  emptyState.className = 'messages-sticker-empty';
  emptyState.hidden = true;
  emptyState.textContent = 'Không tìm thấy con dấu món ngon phù hợp.';

  let busySending = false;

  const stamps: IndexedDishStamp[] = VN_DISHES.map((dish) => {
    const stampBtn = document.createElement('button');
    stampBtn.type = 'button';
    stampBtn.className = 'messages-sticker-stamp';
    stampBtn.dataset.dishId = dish.id;
    stampBtn.dataset.region = dish.region;
    stampBtn.setAttribute('aria-label', `Gửi sticker ${dish.name} · ${dish.place}`);
    stampBtn.title = `${dish.name} · ${dish.place}`;

    const img = document.createElement('img');
    img.className = 'messages-sticker-stamp-img';
    img.src = dish.sealUrl;
    img.alt = `${dish.name} · ${dish.place}`;
    img.width = 56;
    img.height = 56;
    img.decoding = 'async';

    const nameEl = document.createElement('span');
    nameEl.className = 'messages-sticker-stamp-name';
    nameEl.textContent = dish.name;

    stampBtn.append(img, nameEl);

    const tokens = normalizeVnTokens(
      `${dish.name} ${dish.place} ${dish.english} ${dish.seal[0]} ${dish.seal[1]}`,
    );

    stampBtn.addEventListener('click', () => {
      if (busySending) return;
      busySending = true;
      stampBtn.classList.add('is-sending');
      triggerHaptic('tap');
      close();
      void sendVnDishSealSticker(dish).finally(() => {
        busySending = false;
        stampBtn.classList.remove('is-sending');
      });
    });

    grid.appendChild(stampBtn);
    return { dish, tokens, button: stampBtn };
  });

  panel.append(grid, emptyState);

  const emojiPanel = document.createElement('div');
  emojiPanel.className = 'messages-sticker-emoji-panel';
  emojiPanel.id = 'chat-sticker-panel-emoji';
  emojiPanel.setAttribute('role', 'tabpanel');
  emojiPanel.setAttribute('aria-labelledby', 'chat-sticker-tab-emoji');
  emojiPanel.hidden = true;

  let emojiPickerCtrl: EmojiPickerController | null = null;
  let activeMainTab: 'dishes' | 'emoji' = 'dishes';

  function setMainTab(nextTab: 'dishes' | 'emoji'): void {
    if (nextTab === activeMainTab) return;
    activeMainTab = nextTab;
    const isDishes = nextTab === 'dishes';

    dishTab.classList.toggle('is-active', isDishes);
    dishTab.setAttribute('aria-selected', String(isDishes));
    emojiTab.classList.toggle('is-active', !isDishes);
    emojiTab.setAttribute('aria-selected', String(!isDishes));

    regionGroup.hidden = !isDishes;
    searchWrap.hidden = !isDishes;
    panel.hidden = !isDishes;
    emojiPanel.hidden = isDishes;

    if (!isDishes && !emojiPickerCtrl) {
      emojiPickerCtrl = createEmojiPicker({
        mode: 'insert',
        compact: true,
        onSelect: (emoji) => {
          options.onInsertEmoji?.(emoji);
        },
      });
      emojiPanel.appendChild(emojiPickerCtrl.element);
    }
    triggerHaptic('select');
  }

  const onDishTabClick = (): void => setMainTab('dishes');
  const onEmojiTabClick = (): void => setMainTab('emoji');
  dishTab.addEventListener('click', onDishTabClick);
  emojiTab.addEventListener('click', onEmojiTabClick);

  popover.append(header, searchWrap, panel, emojiPanel);

  function applyFilter(): void {
    const rawQuery = searchInput.value;
    clearBtn.hidden = rawQuery.length === 0;
    const queryTokens = normalizeVnTokens(rawQuery);
    let visibleCount = 0;

    for (const entry of stamps) {
      const regionMatch = activeRegion === 'all' || entry.dish.region === activeRegion;
      const queryMatch =
        queryTokens.length === 0 ||
        queryTokens.every((qt) => entry.tokens.some((dt) => dt.startsWith(qt)));
      const show = regionMatch && queryMatch;
      entry.button.hidden = !show;
      if (show) visibleCount += 1;
    }

    const isEmpty = visibleCount === 0;
    grid.hidden = isEmpty;
    panel.classList.toggle('is-empty', isEmpty);
    emptyState.hidden = !isEmpty;
    dishTabCount.textContent = String(visibleCount);
  }

  const onRegionClick = (event: MouseEvent): void => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-region-filter]');
    if (!target) return;
    const next = (target.dataset.regionFilter as RegionFilter | undefined) ?? 'all';
    if (next === activeRegion) return;
    activeRegion = next;
    triggerHaptic('select');
    for (const [id, btn] of regionButtons.entries()) {
      btn.setAttribute('aria-pressed', String(id === activeRegion));
    }
    applyFilter();
  };

  const onSearchInput = (): void => {
    applyFilter();
  };

  const onClearClick = (): void => {
    searchInput.value = '';
    applyFilter();
    searchInput.focus();
  };

  function isOpen(): boolean {
    return !popover.hidden;
  }

  function open(): void {
    if (!popover.hidden) return;
    popover.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    triggerHaptic('tap');
    options.onOpen?.();
  }

  function close(): void {
    if (popover.hidden) return;
    popover.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    options.onClose?.();
  }

  function toggle(): void {
    if (isOpen()) close();
    else open();
  }

  const onButtonClick = (): void => {
    toggle();
  };

  regionGroup.addEventListener('click', onRegionClick);
  searchInput.addEventListener('input', onSearchInput);
  clearBtn.addEventListener('click', onClearClick);
  button.addEventListener('click', onButtonClick);

  return {
    button,
    popover,
    isOpen,
    open,
    close,
    toggle,
    destroy: () => {
      dishTab.removeEventListener('click', onDishTabClick);
      emojiTab.removeEventListener('click', onEmojiTabClick);
      emojiPickerCtrl?.destroy();
      emojiPickerCtrl = null;
      regionGroup.removeEventListener('click', onRegionClick);
      searchInput.removeEventListener('input', onSearchInput);
      clearBtn.removeEventListener('click', onClearClick);
      button.removeEventListener('click', onButtonClick);
    },
  };
}
