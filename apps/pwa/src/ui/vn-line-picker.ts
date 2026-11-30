import '../styles/10-components/vn-line-picker.css';
import {
  VN_LINES,
  VN_PROVINCES,
  getLineIconById,
  getLineIconsByProvince,
  getProvinceById,
  normalizeVnTokens,
  suggestLineIconForName,
  type VnLineIcon,
} from '../data/vn-assets';
import { triggerHaptic } from './haptics';
import type { IconName } from './icons/icons';
import { createVnLineIcon } from './vn-icon';

export interface VnLinePickerOptions {
  value?: string | null;
  initialName?: string;
  fallbackIcon?: IconName;
  defaultExpanded?: boolean;
  onChange?: (iconId: string | null, source: 'auto' | 'manual') => void;
}

export interface VnLinePickerController {
  element: HTMLElement;
  getValue: () => string | null;
  setValue: (iconId: string | null, options?: { manual?: boolean }) => void;
  syncFromName: (name: string) => string | null;
  isManuallyLocked: () => boolean;
  setExpanded: (expanded: boolean) => void;
}

function getCleanProvinceLabel(item: VnLineIcon): string {
  return getProvinceById(item.province)?.name || item.provinceName.replace(/\s+mới$/iu, '');
}

function searchLandmarkIcons(query: string): readonly VnLineIcon[] {
  const tokens = normalizeVnTokens(query);
  if (tokens.length === 0) return [];
  const matches: VnLineIcon[] = [];
  for (const item of VN_LINES) {
    const hay = normalizeVnTokens(
      `${item.name} ${item.place} ${item.provinceName} ${item.oldProvince}`,
    );
    const ok = tokens.every((qt) => hay.some((ht) => ht.startsWith(qt)));
    if (ok) {
      matches.push(item);
      if (matches.length >= 24) break;
    }
  }
  return matches;
}

export function createVnLinePicker(options: VnLinePickerOptions = {}): VnLinePickerController {
  const fallbackIcon: IconName = options.fallbackIcon ?? 'map';
  const explicitInitial = options.value?.trim() ? options.value.trim() : null;
  let manuallyLocked = Boolean(explicitInitial);
  let currentIconId: string | null = explicitInitial;

  if (!currentIconId && options.initialName?.trim()) {
    const suggested = suggestLineIconForName(options.initialName);
    if (suggested) {
      currentIconId = suggested.iconId;
    }
  }

  const initialMeta = getLineIconById(currentIconId);
  let activeProvinceId =
    initialMeta?.province ??
    (options.initialName ? suggestLineIconForName(options.initialName)?.provinceId : undefined) ??
    VN_PROVINCES[0]?.id ??
    'ha-noi';
  let expanded = Boolean(options.defaultExpanded);
  let searchQuery = '';

  const root = document.createElement('div');
  root.className = 'c-vn-picker';

  const summary = document.createElement('div');
  summary.className = 'c-vn-picker__summary';

  const preview = document.createElement('div');
  preview.className = 'c-vn-picker__preview';

  const badge = document.createElement('span');
  badge.className = 'c-vn-picker__badge';

  const metaWrap = document.createElement('div');
  metaWrap.className = 'c-vn-picker__meta';
  const nameEl = document.createElement('span');
  nameEl.className = 'c-vn-picker__name';
  const subEl = document.createElement('span');
  subEl.className = 'c-vn-picker__sub';
  metaWrap.append(nameEl, subEl);
  preview.append(badge, metaWrap);

  const actions = document.createElement('div');
  actions.className = 'c-vn-picker__actions';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'c-vn-picker__btn c-vn-picker__btn--ghost';
  resetBtn.dataset.vnPickerReset = 'true';
  resetBtn.setAttribute('aria-label', 'Đặt về biểu tượng bản đồ mặc định');
  resetBtn.textContent = 'Mặc định';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'c-vn-picker__btn';
  toggleBtn.dataset.vnPickerToggle = 'true';

  actions.append(resetBtn, toggleBtn);
  summary.append(preview, actions);

  const panel = document.createElement('div');
  panel.className = 'c-vn-picker__panel';
  panel.dataset.vnPickerPanel = 'true';
  panel.hidden = !expanded;

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'c-vn-picker__search';
  searchInput.dataset.vnPickerSearch = 'true';
  searchInput.setAttribute('aria-label', 'Tìm biểu tượng địa danh hoặc tỉnh thành');
  searchInput.placeholder = 'Tìm địa danh, tỉnh thành (vd: Đà Lạt, Tràng An)...';
  searchInput.autocomplete = 'off';

  const provincesStrip = document.createElement('div');
  provincesStrip.className = 'c-vn-picker__provinces';
  provincesStrip.setAttribute('role', 'group');
  provincesStrip.setAttribute('aria-label', 'Chọn tỉnh thành');

  VN_PROVINCES.forEach((prov) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'c-vn-picker__province';
    chip.dataset.provinceId = prov.id;
    chip.textContent = prov.name;
    chip.addEventListener('click', () => {
      activeProvinceId = prov.id;
      if (searchQuery) {
        searchQuery = '';
        searchInput.value = '';
      }
      triggerHaptic('select');
      syncProvinceChips();
      renderIconGrid();
    });
    provincesStrip.appendChild(chip);
  });

  const grid = document.createElement('div');
  grid.className = 'c-vn-picker__grid';
  grid.dataset.vnPickerGrid = 'true';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Danh sách biểu tượng địa danh');

  panel.append(searchInput, provincesStrip, grid);
  root.append(summary, panel);

  function renderSummary(): void {
    const line = getLineIconById(currentIconId);
    badge.classList.toggle('is-active', Boolean(line));
    badge.replaceChildren(createVnLineIcon(line ? line.id : null, { size: 22, fallbackIcon }));
    if (line) {
      const provinceLabel = getCleanProvinceLabel(line);
      nameEl.textContent = line.name;
      subEl.textContent = manuallyLocked
        ? `${provinceLabel} · Đã chọn`
        : `${provinceLabel} · Tự gợi ý`;
      resetBtn.hidden = false;
    } else {
      nameEl.textContent = 'Biểu tượng mặc định';
      subEl.textContent = manuallyLocked ? 'Đã đặt mặc định' : 'Tự gợi ý theo tên địa danh';
      resetBtn.hidden = true;
    }
    toggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    toggleBtn.textContent = expanded ? 'Thu gọn' : 'Chọn icon';
  }

  function syncProvinceChips(): void {
    provincesStrip.querySelectorAll<HTMLButtonElement>('[data-province-id]').forEach((btn) => {
      const isAct = !searchQuery && btn.dataset.provinceId === activeProvinceId;
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    });
  }

  function syncGridPressedState(): void {
    grid.querySelectorAll<HTMLButtonElement>('[data-vn-icon-id]').forEach((cell) => {
      const selected = cell.dataset.vnIconId === currentIconId;
      cell.classList.toggle('is-selected', selected);
      cell.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }

  function renderIconGrid(): void {
    grid.replaceChildren();
    const items = searchQuery.trim()
      ? searchLandmarkIcons(searchQuery)
      : getLineIconsByProvince(activeProvinceId);

    if (items.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'c-vn-picker__empty';
      empty.textContent = 'Không tìm thấy biểu tượng phù hợp.';
      grid.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const selected = item.id === currentIconId;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `c-vn-picker__cell${selected ? ' is-selected' : ''}`;
      cell.dataset.vnIconId = item.id;
      const itemProvinceLabel = getCleanProvinceLabel(item);
      cell.setAttribute('aria-pressed', selected ? 'true' : 'false');
      cell.setAttribute('aria-label', `${item.name} (${itemProvinceLabel})`);
      cell.title = `${item.name} · ${itemProvinceLabel}`;

      const iconNode = createVnLineIcon(item.id, { size: 24, fallbackIcon });
      const labelSpan = document.createElement('span');
      labelSpan.className = 'c-vn-picker__cell-label';
      labelSpan.textContent = item.name;

      cell.append(iconNode, labelSpan);
      cell.addEventListener('click', () => {
        currentIconId = item.id;
        activeProvinceId = item.province;
        manuallyLocked = true;
        triggerHaptic('select');
        renderSummary();
        syncProvinceChips();
        syncGridPressedState();
        options.onChange?.(currentIconId, 'manual');
      });
      grid.appendChild(cell);
    });
  }

  function setExpanded(next: boolean): void {
    expanded = next;
    panel.hidden = !expanded;
    renderSummary();
    if (expanded) {
      syncProvinceChips();
      renderIconGrid();
      const activeChip = provincesStrip.querySelector<HTMLElement>(
        `[data-province-id="${activeProvinceId}"]`,
      );
      activeChip?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    }
  }

  toggleBtn.addEventListener('click', () => {
    triggerHaptic('tap');
    setExpanded(!expanded);
  });

  resetBtn.addEventListener('click', () => {
    currentIconId = null;
    manuallyLocked = true;
    triggerHaptic('tap');
    renderSummary();
    if (expanded) {
      syncGridPressedState();
    }
    options.onChange?.(null, 'manual');
  });

  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
    }
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    syncProvinceChips();
    renderIconGrid();
  });

  renderSummary();
  if (expanded) {
    syncProvinceChips();
    renderIconGrid();
  }

  return {
    element: root,
    getValue: () => currentIconId,
    setValue: (nextIconId, opts) => {
      const clean = nextIconId?.trim() ? nextIconId.trim() : null;
      currentIconId = clean;
      if (opts?.manual !== undefined) {
        manuallyLocked = opts.manual;
      }
      const meta = getLineIconById(clean);
      if (meta) {
        activeProvinceId = meta.province;
      }
      renderSummary();
      if (expanded) {
        syncProvinceChips();
        renderIconGrid();
      }
    },
    syncFromName: (name: string) => {
      if (manuallyLocked) return currentIconId;
      const suggested = suggestLineIconForName(name);
      const nextId = suggested ? suggested.iconId : null;
      const prevId = currentIconId;
      currentIconId = nextId;
      if (suggested) {
        activeProvinceId = suggested.provinceId;
      }
      renderSummary();
      if (expanded) {
        syncProvinceChips();
        renderIconGrid();
      }
      if (nextId !== prevId) {
        options.onChange?.(currentIconId, 'auto');
      }
      return currentIconId;
    },
    isManuallyLocked: () => manuallyLocked,
    setExpanded,
  };
}
