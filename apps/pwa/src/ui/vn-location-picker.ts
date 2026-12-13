import '../styles/10-components/vn-location-picker.css';
import {
  VN_PROVINCES,
  findVnProvinceByLocation,
  normalizeLocationText,
  searchVnLocations,
  type VnProvinceEntry,
} from '../data/vn-locations';
import { iconMarkup } from './icons/icons';
import { triggerHaptic } from './haptics';

export interface VnLocationSelection {
  name: string;
  lat: number | null;
  lon: number | null;
}

export interface VnLocationPickerOptions {
  initialName?: string | null;
  initialLat?: number | null;
  initialLon?: number | null;
  placeholder?: string;
  trailingElement?: HTMLElement;
  onOpenChange?: (open: boolean) => void;
  onChange?: (selection: VnLocationSelection) => void;
}

export interface VnLocationPickerController {
  element: HTMLElement;
  getValue: () => VnLocationSelection;
  setValue: (selection: VnLocationSelection) => void;
  open: () => void;
  close: () => void;
  destroy: () => void;
}

function createOptionButton(params: {
  title: string;
  subtitle?: string;
  selected?: boolean;
  hasChildren?: boolean;
  onClick: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `p-loc-option${params.selected ? ' is-selected' : ''}`;
  btn.setAttribute('role', 'option');
  btn.setAttribute('aria-selected', params.selected ? 'true' : 'false');

  const copy = document.createElement('span');
  copy.className = 'p-loc-option__copy';

  const titleEl = document.createElement('span');
  titleEl.className = 'p-loc-option__title';
  titleEl.textContent = params.title;
  copy.appendChild(titleEl);

  if (params.subtitle) {
    const subEl = document.createElement('span');
    subEl.className = 'p-loc-option__sub';
    subEl.textContent = params.subtitle;
    copy.appendChild(subEl);
  }

  btn.appendChild(copy);

  if (params.selected) {
    const checkEl = document.createElement('span');
    checkEl.className = 'p-loc-option__tail p-loc-option__tail--check';
    checkEl.setAttribute('aria-hidden', 'true');
    checkEl.innerHTML = iconMarkup('check', { size: 16 });
    btn.appendChild(checkEl);
  } else if (params.hasChildren) {
    const chevEl = document.createElement('span');
    chevEl.className = 'p-loc-option__tail';
    chevEl.setAttribute('aria-hidden', 'true');
    chevEl.innerHTML = iconMarkup('chevron-right', { size: 16 });
    btn.appendChild(chevEl);
  }

  btn.addEventListener('click', params.onClick);
  return btn;
}

function createGroupHeading(text: string): HTMLDivElement {
  const heading = document.createElement('div');
  heading.className = 'p-loc-group-label';
  heading.textContent = text;
  return heading;
}

export function createVnLocationPicker(options: VnLocationPickerOptions = {}): VnLocationPickerController {
  const placeholder = options.placeholder || 'Chọn tỉnh/thành, quận/huyện...';
  let currentName = (options.initialName || '').trim();
  let currentLat: number | null = typeof options.initialLat === 'number' ? options.initialLat : null;
  let currentLon: number | null = typeof options.initialLon === 'number' ? options.initialLon : null;
  let isOpen = false;
  let activeProvince: VnProvinceEntry | null = null;
  let searchQuery = '';

  const root = document.createElement('div');
  root.className = 'p-loc-picker';
  root.dataset.open = 'false';

  const bar = document.createElement('div');
  bar.className = 'p-loc-bar';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'profile-location-trigger';
  trigger.className = 'p-loc-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const triggerIcon = document.createElement('span');
  triggerIcon.className = 'p-loc-trigger__icon';
  triggerIcon.setAttribute('aria-hidden', 'true');
  triggerIcon.innerHTML = iconMarkup('location-pin', { size: 16 });

  const triggerText = document.createElement('span');
  triggerText.className = 'p-loc-trigger__text';

  const triggerChevron = document.createElement('span');
  triggerChevron.className = 'p-loc-trigger__chevron';
  triggerChevron.setAttribute('aria-hidden', 'true');
  triggerChevron.innerHTML = iconMarkup('chevron-down', { size: 16 });

  trigger.append(triggerIcon, triggerText, triggerChevron);
  bar.appendChild(trigger);
  if (options.trailingElement) {
    bar.appendChild(options.trailingElement);
  }

  const dropdown = document.createElement('div');
  dropdown.className = 'p-loc-dropdown';
  dropdown.setAttribute('role', 'dialog');
  dropdown.setAttribute('aria-label', 'Chọn tỉnh thành và quận huyện Việt Nam');
  dropdown.hidden = true;

  const searchWrap = document.createElement('div');
  searchWrap.className = 'p-loc-search-wrap';

  const searchIcon = document.createElement('span');
  searchIcon.className = 'p-loc-search-icon';
  searchIcon.setAttribute('aria-hidden', 'true');
  searchIcon.innerHTML = iconMarkup('search', { size: 16 });

  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.id = 'profile-location-input';
  searchInput.className = 'p-loc-search-input';
  searchInput.placeholder = 'Tìm quận, huyện, tỉnh, thành phố...';
  searchInput.autocomplete = 'off';
  searchInput.maxLength = 100;
  searchInput.setAttribute('aria-label', 'Tìm kiếm vị trí tỉnh thành hoặc quận huyện');

  const clearSearchBtn = document.createElement('button');
  clearSearchBtn.type = 'button';
  clearSearchBtn.className = 'p-loc-search-clear';
  clearSearchBtn.setAttribute('aria-label', 'Xoá từ khoá tìm kiếm');
  clearSearchBtn.hidden = true;
  clearSearchBtn.innerHTML = iconMarkup('close', { size: 16 });

  searchWrap.append(searchIcon, searchInput, clearSearchBtn);

  const crumbBar = document.createElement('div');
  crumbBar.className = 'p-loc-crumb';
  crumbBar.hidden = true;

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'p-loc-crumb__back';
  backBtn.innerHTML = `${iconMarkup('back', { size: 16 })}<span>63 tỉnh/thành</span>`;

  const crumbTitle = document.createElement('span');
  crumbTitle.className = 'p-loc-crumb__title';

  crumbBar.append(backBtn, crumbTitle);

  const listEl = document.createElement('div');
  listEl.className = 'p-loc-list';
  listEl.setAttribute('role', 'listbox');

  dropdown.append(searchWrap, crumbBar, listEl);
  root.append(bar, dropdown);

  function syncTriggerDisplay(): void {
    if (currentName) {
      triggerText.textContent = currentName;
      triggerText.classList.remove('is-placeholder');
      trigger.title = currentName;
    } else {
      triggerText.textContent = placeholder;
      triggerText.classList.add('is-placeholder');
      trigger.title = placeholder;
    }
  }

  function applySelection(next: VnLocationSelection, notify = true): void {
    currentName = next.name.trim();
    currentLat = typeof next.lat === 'number' ? next.lat : null;
    currentLon = typeof next.lon === 'number' ? next.lon : null;
    syncTriggerDisplay();
    if (notify) {
      options.onChange?.({ name: currentName, lat: currentLat, lon: currentLon });
    }
  }

  function selectAndClose(next: VnLocationSelection): void {
    triggerHaptic('select');
    applySelection(next, true);
    close();
  }

  function renderList(): void {
    listEl.replaceChildren();
    const query = searchQuery.trim();
    clearSearchBtn.hidden = query.length === 0;
    const currentNorm = normalizeLocationText(currentName);

    if (query.length > 0) {
      crumbBar.hidden = true;
      const matches = searchVnLocations(query, 60);
      if (matches.length > 0) {
        listEl.appendChild(createGroupHeading(`Kết quả phù hợp (${matches.length})`));
        for (const item of matches) {
          const isSelected = currentNorm !== '' && normalizeLocationText(item.label) === currentNorm;
          listEl.appendChild(
            createOptionButton({
              title: item.label,
              subtitle: item.subtitle,
              selected: isSelected,
              onClick: () => selectAndClose({ name: item.label, lat: item.lat, lon: item.lon }),
            }),
          );
        }
      } else {
        const empty = document.createElement('p');
        empty.className = 'p-loc-empty';
        empty.textContent = 'Không tìm thấy trong danh mục 63 tỉnh/thành.';
        listEl.appendChild(empty);
      }

      const exactExists = matches.some((m) => normalizeLocationText(m.label) === normalizeLocationText(query));
      if (!exactExists) {
        const matchedProvince = findVnProvinceByLocation(query);
        listEl.appendChild(
          createOptionButton({
            title: `Dùng vị trí: "${query}"`,
            subtitle: matchedProvince ? `Khu vực ${matchedProvince.name}` : 'Địa điểm nhập tay',
            onClick: () =>
              selectAndClose({
                name: query,
                lat: matchedProvince ? matchedProvince.lat : null,
                lon: matchedProvince ? matchedProvince.lon : null,
              }),
          }),
        );
      }
      listEl.scrollTop = 0;
      return;
    }

    if (activeProvince) {
      const province = activeProvince;
      crumbBar.hidden = false;
      crumbTitle.textContent = `${province.name} (${province.districts.length})`;

      const allSelected = currentNorm !== '' && currentNorm === normalizeLocationText(province.name);
      listEl.appendChild(
        createOptionButton({
          title: `Toàn bộ ${province.name}`,
          subtitle: province.fullName,
          selected: allSelected,
          onClick: () => selectAndClose({ name: province.name, lat: province.lat, lon: province.lon }),
        }),
      );

      listEl.appendChild(createGroupHeading(`Quận / Huyện / Thị xã (${province.districts.length})`));
      for (const district of province.districts) {
        const label = `${district}, ${province.name}`;
        const isSelected = currentNorm !== '' && currentNorm === normalizeLocationText(label);
        listEl.appendChild(
          createOptionButton({
            title: district,
            subtitle: province.name,
            selected: isSelected,
            onClick: () => selectAndClose({ name: label, lat: province.lat, lon: province.lon }),
          }),
        );
      }
      listEl.scrollTop = 0;
      return;
    }

    crumbBar.hidden = true;
    const featured = VN_PROVINCES.filter((p) => p.featured);
    const others = VN_PROVINCES.filter((p) => !p.featured);

    listEl.appendChild(createGroupHeading('Thành phố trực thuộc Trung ương'));
    for (const province of featured) {
      const isSelected = currentNorm !== '' && currentNorm.includes(normalizeLocationText(province.name));
      listEl.appendChild(
        createOptionButton({
          title: province.name,
          subtitle: `${province.districts.length} quận/huyện/thị xã`,
          selected: isSelected,
          hasChildren: true,
          onClick: () => {
            triggerHaptic('tap');
            activeProvince = province;
            renderList();
          },
        }),
      );
    }

    listEl.appendChild(createGroupHeading(`Tất cả tỉnh / thành khác (${others.length})`));
    for (const province of others) {
      const isSelected = currentNorm !== '' && currentNorm.includes(normalizeLocationText(province.name));
      listEl.appendChild(
        createOptionButton({
          title: province.name,
          subtitle: `${province.districts.length} huyện/thị xã/TP`,
          selected: isSelected,
          hasChildren: true,
          onClick: () => {
            triggerHaptic('tap');
            activeProvince = province;
            renderList();
          },
        }),
      );
    }
    listEl.scrollTop = 0;
  }

  function open(): void {
    if (isOpen) return;
    isOpen = true;
    searchQuery = '';
    searchInput.value = '';
    activeProvince = currentName ? findVnProvinceByLocation(currentName) : null;
    root.dataset.open = 'true';
    root.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    dropdown.hidden = false;
    options.onOpenChange?.(true);
    renderList();
    window.requestAnimationFrame(() => {
      if (!isOpen) return;
      if (typeof dropdown.scrollIntoView === 'function') {
        dropdown.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  function close(): void {
    if (!isOpen) return;
    isOpen = false;
    root.dataset.open = 'false';
    root.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    dropdown.hidden = true;
    options.onOpenChange?.(false);
  }

  const onDocumentPointerDown = (event: PointerEvent): void => {
    if (!isOpen) return;
    const target = event.target as Node | null;
    if (target && !root.contains(target)) {
      close();
    }
  };

  const onDocumentKeyDown = (event: KeyboardEvent): void => {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      trigger.focus();
    }
  };

  trigger.addEventListener('click', () => {
    triggerHaptic('tap');
    if (isOpen) close();
    else open();
  });

  backBtn.addEventListener('click', () => {
    triggerHaptic('tap');
    activeProvince = null;
    renderList();
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderList();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchQuery = '';
    searchInput.value = '';
    renderList();
    searchInput.focus();
  });

  document.addEventListener('pointerdown', onDocumentPointerDown);
  document.addEventListener('keydown', onDocumentKeyDown);

  syncTriggerDisplay();

  return {
    element: root,
    getValue: () => ({ name: currentName, lat: currentLat, lon: currentLon }),
    setValue: (selection: VnLocationSelection) => {
      applySelection(selection, false);
      if (isOpen) renderList();
    },
    open,
    close,
    destroy: () => {
      close();
      document.removeEventListener('pointerdown', onDocumentPointerDown);
      document.removeEventListener('keydown', onDocumentKeyDown);
    },
  };
}
