import '../styles/20-pages/countdowns.css';
import {
  addChecklistItem,
  createCountdown,
  deleteChecklistItem,
  deleteCountdown,
  listCountdowns,
  updateChecklistItem,
  updateCountdown,
  type CountdownDto,
} from '../api/countdowns';
import type { RealtimeEventData } from '../api/events';
import { showToast } from '../components/toast';
import { navigate, type RoutePage } from '../router';
import { store } from '../store/index';
import { createDateField, formatDateVietnamese, formatIsoDateLocal } from '../ui/date-wheel';
import { createEmojiPicker, type EmojiPickerController } from '../ui/emoji-picker';
import { createEmptyState, createSkeleton } from '../ui/feedback';
import { createSegmentedControl } from '../ui/forms';
import { triggerHaptic } from '../ui/haptics';
import { upgradeGlassCard } from '../ui/liquid-glass-bridge/enhance';
import { iconMarkup } from '../ui/icons/icons';
import { openDialog, openSheet } from '../ui/overlays';
import { createButton } from '../ui/primitives';
import { createVnLineIcon } from '../ui/vn-icon';
import { createVnLinePicker } from '../ui/vn-line-picker';

function formatCountdownBadge(days: number): string {
  if (days === 0) return 'Hôm nay!';
  if (days === 1) return 'Ngày mai!';
  if (days > 1) return `Còn ${days} ngày`;
  return `Đã qua ${Math.abs(days)} ngày`;
}

function buildCountdownLeadIcon(item: Pick<CountdownDto, 'iconEmoji' | 'vnPlaceId'>): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = 'p-cd-icon-badge';
  wrap.setAttribute('aria-hidden', 'true');
  if (item.vnPlaceId) {
    wrap.appendChild(createVnLineIcon(item.vnPlaceId, { size: 22 }));
  } else {
    const glyph = document.createElement('span');
    glyph.className = 'p-cd-icon-emoji';
    glyph.textContent = item.iconEmoji || '🗓️';
    wrap.appendChild(glyph);
  }
  return wrap;
}

function readJourneyWishlistSuggestions(): string[] {
  try {
    const raw = localStorage.getItem('lovecheck_journey_bucket');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{ title?: string; completed?: boolean }>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && !item.completed && typeof item.title === 'string' && item.title.trim())
      .map((item) => item.title!.trim())
      .slice(0, 4);
  } catch {
    return [];
  }
}

/**
 * Compact 1-row horizontal countdown strip placed directly under the Home Couple Hero.
 * Never fails loudly; updates live over SSE `countdown.updated`.
 */
export function renderHomeCountdownStrip(): HTMLElement {
  const slot = document.createElement('div');
  slot.className = 'p-home-cd-slot';

  const renderStrip = (next: CountdownDto | null): void => {
    slot.replaceChildren();
    const strip = document.createElement('button');
    strip.type = 'button';
    strip.className = `p-home-cd-strip${next ? '' : ' is-empty'}`;
    strip.addEventListener('click', () => {
      triggerHaptic('tap');
      navigate('/app/countdowns');
    });

    if (!next) {
      strip.setAttribute('aria-label', 'Tạo đếm ngược ngày hẹn sắp tới');
      strip.innerHTML = `
        <span class="p-home-cd-strip__lead">
          <span class="p-cd-icon-badge" aria-hidden="true">${iconMarkup('calendar', { size: 20 })}</span>
          <span class="p-home-cd-strip__title">Lên lịch ngày hẹn tiếp theo</span>
        </span>
        <span class="p-home-cd-strip__cta">+ Tạo</span>
      `;
      slot.appendChild(strip);
      return;
    }

    strip.setAttribute('aria-label', `Đếm ngược ${next.title}: ${formatCountdownBadge(next.daysRemaining)}`);
    const lead = document.createElement('span');
    lead.className = 'p-home-cd-strip__lead';
    lead.appendChild(buildCountdownLeadIcon(next));

    const copy = document.createElement('span');
    copy.className = 'p-home-cd-strip__copy';
    const titleEl = document.createElement('strong');
    titleEl.className = 'p-home-cd-strip__title';
    titleEl.textContent = next.title;
    copy.appendChild(titleEl);

    if (next.totalCount > 0) {
      const progressEl = document.createElement('span');
      progressEl.className = 'p-home-cd-strip__meta';
      progressEl.textContent = `Checklist ${next.doneCount}/${next.totalCount}`;
      copy.appendChild(progressEl);
    }
    lead.appendChild(copy);

    const badge = document.createElement('span');
    badge.className = `p-home-cd-strip__badge${next.daysRemaining <= 1 ? ' is-soon' : ''}`;
    badge.textContent = formatCountdownBadge(next.daysRemaining);

    strip.append(lead, badge);
    slot.appendChild(strip);
  };

  const refresh = async (): Promise<void> => {
    if (!store.isAuthenticated()) return;
    try {
      const data = await listCountdowns();
      if (!slot.isConnected) return;
      renderStrip(data.nextUpcoming);
    } catch {
      // Silent fallback on Home so Polaroid remains uninterrupted.
    }
  };

  void refresh();

  const onRealtime = (event: Event): void => {
    if (!slot.isConnected) {
      window.removeEventListener('lovecheck:realtime-event', onRealtime);
      return;
    }
    const detail = (event as CustomEvent<RealtimeEventData>).detail;
    if (detail?.type === 'countdown.updated') {
      void refresh();
    }
  };
  window.addEventListener('lovecheck:realtime-event', onRealtime);

  return slot;
}

export function renderCountdownsPage(): RoutePage {
  const page = document.createElement('div');
  page.className = 'page p-countdowns animate-fade-in';

  let items: CountdownDto[] = [];
  let activeFilter: 'upcoming' | 'past' = 'upcoming';
  let loading = true;

  const header = document.createElement('header');
  header.className = 'p-cd-header';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'c-icon-btn';
  backBtn.setAttribute('aria-label', 'Quay lại Trang chủ');
  backBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
  backBtn.addEventListener('click', () => {
    triggerHaptic('tap');
    navigate('/app/home');
  });

  const titleWrap = document.createElement('div');
  titleWrap.className = 'p-cd-header__copy';
  const heading = document.createElement('h1');
  heading.className = 'p-cd-header__title';
  heading.textContent = 'Đếm ngược hẹn hò';
  titleWrap.appendChild(heading);

  const addBtn = createButton({
    label: '+ Thêm',
    variant: 'primary',
    size: 'sm',
    pill: true,
    onClick: () => openCountdownEditorSheet(null),
  });

  header.append(backBtn, titleWrap, addBtn.element);

  const filterWrap = document.createElement('div');
  filterWrap.className = 'p-cd-filter-wrap';
  const filterCtrl = createSegmentedControl({
    ariaLabel: 'Lọc lịch đếm ngược',
    value: activeFilter,
    fullWidth: true,
    items: [
      { value: 'upcoming', label: 'Sắp tới' },
      { value: 'past', label: 'Đã qua' },
    ],
    onChange: (val) => {
      activeFilter = val === 'past' ? 'past' : 'upcoming';
      renderList();
    },
  });
  filterWrap.appendChild(filterCtrl.element);

  const listEl = document.createElement('main');
  listEl.className = 'p-cd-list';

  page.append(header, filterWrap, listEl);

  function renderChecklistSection(card: HTMLElement, cd: CountdownDto): void {
    const section = document.createElement('div');
    section.className = 'p-cd-checklist';

    const headRow = document.createElement('div');
    headRow.className = 'p-cd-checklist__head';
    const label = document.createElement('span');
    label.className = 'p-cd-checklist__label';
    label.textContent = cd.totalCount > 0
      ? `Checklist chuẩn bị (${cd.doneCount}/${cd.totalCount})`
      : 'Checklist chuẩn bị';

    const pct = cd.totalCount > 0 ? Math.round((cd.doneCount / cd.totalCount) * 100) : 0;
    const pctEl = document.createElement('span');
    pctEl.className = 'p-cd-checklist__pct';
    pctEl.textContent = cd.totalCount > 0 ? `${pct}%` : '';
    headRow.append(label, pctEl);
    section.appendChild(headRow);

    if (cd.totalCount > 0) {
      const bar = document.createElement('div');
      bar.className = 'p-cd-progress';
      const fill = document.createElement('div');
      fill.className = 'p-cd-progress__fill';
      fill.style.width = `${pct}%`;
      bar.appendChild(fill);
      section.appendChild(bar);
    }

    const ul = document.createElement('ul');
    ul.className = 'p-cd-checklist__items';

    for (const clItem of cd.checklist) {
      const li = document.createElement('li');
      li.className = `p-cd-cl-row${clItem.done ? ' is-done' : ''}`;
      li.dataset.checklistId = clItem.id;

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'p-cd-cl-toggle';
      checkBtn.setAttribute('role', 'checkbox');
      checkBtn.setAttribute('aria-checked', String(clItem.done));
      checkBtn.setAttribute('aria-label', `Đánh dấu ${clItem.title}`);
      checkBtn.innerHTML = `<span class="p-cd-cl-box" aria-hidden="true">${clItem.done ? iconMarkup('check', { size: 16 }) : ''}</span>`;

      const textSpan = document.createElement('span');
      textSpan.className = 'p-cd-cl-text';
      textSpan.textContent = clItem.title;
      checkBtn.appendChild(textSpan);

      checkBtn.addEventListener('click', async () => {
        const nextDone = !clItem.done;
        clItem.done = nextDone;
        cd.doneCount = cd.checklist.filter((x) => x.done).length;
        triggerHaptic('select');
        renderList();
        try {
          await updateChecklistItem(cd.id, clItem.id, { done: nextDone });
        } catch {
          clItem.done = !nextDone;
          cd.doneCount = cd.checklist.filter((x) => x.done).length;
          renderList();
          showToast('Chưa lưu được checklist, thử lại nhé', 'error');
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'p-cd-cl-del';
      delBtn.setAttribute('aria-label', `Xoá mục ${clItem.title}`);
      delBtn.innerHTML = iconMarkup('close', { size: 16 });
      delBtn.addEventListener('click', async () => {
        const backup = [...cd.checklist];
        cd.checklist = cd.checklist.filter((x) => x.id !== clItem.id);
        cd.doneCount = cd.checklist.filter((x) => x.done).length;
        cd.totalCount = cd.checklist.length;
        triggerHaptic('tap');
        renderList();
        try {
          await deleteChecklistItem(cd.id, clItem.id);
        } catch {
          cd.checklist = backup;
          cd.doneCount = backup.filter((x) => x.done).length;
          cd.totalCount = backup.length;
          renderList();
          showToast('Không xoá được mục checklist', 'error');
        }
      });

      li.append(checkBtn, delBtn);
      ul.appendChild(li);
    }
    section.appendChild(ul);

    const addForm = document.createElement('form');
    addForm.className = 'p-cd-cl-add';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'c-input p-cd-cl-input';
    input.maxLength = 120;
    input.placeholder = 'Thêm đồ cần mang / việc cần làm...';
    input.setAttribute('aria-label', `Thêm mục checklist cho ${cd.title}`);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'p-cd-cl-add-btn';
    submitBtn.setAttribute('aria-label', 'Thêm vào checklist');
    submitBtn.textContent = '+';

    addForm.append(input, submitBtn);
    addForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = input.value.trim();
      if (!title) return;
      input.value = '';
      submitBtn.disabled = true;
      triggerHaptic('tap');
      try {
        const added = await addChecklistItem(cd.id, title);
        cd.checklist = [...cd.checklist, added];
        cd.totalCount = cd.checklist.length;
        renderList();
      } catch (err) {
        input.value = title;
        showToast((err as Error).message || 'Không thêm được mục checklist', 'error');
      } finally {
        submitBtn.disabled = false;
      }
    });

    section.appendChild(addForm);
    card.appendChild(section);
  }

  function renderList(): void {
    listEl.replaceChildren();
    if (loading) {
      listEl.append(createSkeleton({ height: '150px' }), createSkeleton({ height: '150px' }));
      return;
    }

    const filtered = items.filter((item) => (activeFilter === 'past' ? item.isPast : !item.isPast));
    if (filtered.length === 0) {
      listEl.appendChild(
        createEmptyState({
          illustration: 'journey',
          title: activeFilter === 'past' ? 'Chưa có buổi hẹn đã qua' : 'Chưa có lịch hẹn nào',
          description:
            activeFilter === 'past'
              ? 'Các cột mốc và buổi hẹn đã diễn ra sẽ lưu lại tại đây.'
              : 'Tạo đếm ngược cho chuyến đi hoặc buổi hẹn tiếp theo để cả hai cùng chuẩn bị checklist nhé.',
          action:
            activeFilter === 'upcoming'
              ? { label: '+ Tạo sự kiện đầu tiên', onClick: () => openCountdownEditorSheet(null) }
              : undefined,
        }),
      );
      return;
    }

    let glassCardsCount = 0;
    for (const cd of filtered) {
      const card = document.createElement('article');
      card.className = `p-cd-card${cd.isPast ? ' is-past' : ''}`;
      card.dataset.countdownId = cd.id;
      if (glassCardsCount < 4) {
        glassCardsCount += 1;
        queueMicrotask(() => upgradeGlassCard(card, { ariaLabel: cd.title }));
      }

      const topRow = document.createElement('div');
      topRow.className = 'p-cd-card__top';

      const lead = document.createElement('div');
      lead.className = 'p-cd-card__lead';
      lead.appendChild(buildCountdownLeadIcon(cd));

      const copy = document.createElement('div');
      copy.className = 'p-cd-card__copy';
      const titleEl = document.createElement('h2');
      titleEl.className = 'p-cd-card__title';
      titleEl.textContent = cd.title;

      const dateMeta = document.createElement('p');
      dateMeta.className = 'p-cd-card__date';
      dateMeta.textContent = `${formatDateVietnamese(cd.targetDate)}${cd.targetTime ? ` · ${cd.targetTime}` : ''}`;
      copy.append(titleEl, dateMeta);
      lead.appendChild(copy);

      const badge = document.createElement('span');
      badge.className = `p-cd-badge${cd.daysRemaining <= 1 && !cd.isPast ? ' is-soon' : ''}`;
      badge.textContent = formatCountdownBadge(cd.daysRemaining);

      topRow.append(lead, badge);
      card.appendChild(topRow);

      if (cd.note) {
        const noteEl = document.createElement('p');
        noteEl.className = 'p-cd-card__note';
        noteEl.textContent = cd.note;
        card.appendChild(noteEl);
      }

      renderChecklistSection(card, cd);

      const actions = document.createElement('div');
      actions.className = 'p-cd-card__actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'p-cd-action-link';
      editBtn.textContent = 'Chỉnh sửa';
      editBtn.addEventListener('click', () => openCountdownEditorSheet(cd));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'p-cd-action-link is-danger';
      delBtn.textContent = 'Xoá';
      delBtn.addEventListener('click', () => {
        openDialog({
          title: 'Xoá sự kiện đếm ngược?',
          description: `"${cd.title}" cùng checklist chuẩn bị sẽ được gỡ khỏi lịch chung của hai đứa.`,
          confirmLabel: 'Xoá',
          danger: true,
          onConfirm: async () => {
            await deleteCountdown(cd.id);
            items = items.filter((x) => x.id !== cd.id);
            renderList();
            showToast('Đã xoá sự kiện đếm ngược', 'success');
          },
        });
      });

      actions.append(editBtn, delBtn);
      card.appendChild(actions);
      listEl.appendChild(card);
    }
  }

  function openCountdownEditorSheet(existing: CountdownDto | null): void {
    const form = document.createElement('form');
    form.className = 'p-cd-form';

    const titleLabel = document.createElement('label');
    titleLabel.className = 'c-field__label';
    titleLabel.textContent = 'Tên buổi hẹn / chuyến đi';
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'c-input';
    titleInput.maxLength = 80;
    titleInput.required = true;
    titleInput.placeholder = 'VD: Đi Đà Lạt 3N2Đ, Kỷ niệm 1 năm...';
    titleInput.value = existing?.title ?? '';
    form.append(titleLabel, titleInput);

    // Quick wishlist suggestions when creating
    if (!existing) {
      const suggestions = readJourneyWishlistSuggestions();
      if (suggestions.length > 0) {
        const sugRow = document.createElement('div');
        sugRow.className = 'p-cd-suggestions';
        for (const text of suggestions) {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'p-cd-sug-chip';
          chip.textContent = text;
          chip.addEventListener('click', () => {
            titleInput.value = text;
            vnPicker.syncFromName(text);
          });
          sugRow.appendChild(chip);
        }
        form.appendChild(sugRow);
      }
    }

    const nowYear = new Date().getFullYear();
    const defaultDate = existing?.targetDate || formatIsoDateLocal(new Date(Date.now() + 7 * 86_400_000));
    const dateField = createDateField({
      label: 'Ngày diễn ra',
      sheetTitle: 'Chọn ngày hẹn',
      value: defaultDate,
      minYear: nowYear - 1,
      maxYear: nowYear + 10,
    });
    form.appendChild(dateField.element);

    const timeRow = document.createElement('div');
    timeRow.className = 'p-cd-row-2';

    const timeCol = document.createElement('div');
    const timeLabel = document.createElement('label');
    timeLabel.className = 'c-field__label';
    timeLabel.textContent = 'Giờ hẹn (tuỳ chọn)';
    const timeInput = document.createElement('input');
    timeInput.type = 'text';
    timeInput.className = 'c-input';
    timeInput.maxLength = 5;
    timeInput.placeholder = '19:30';
    timeInput.value = existing?.targetTime ?? '';
    timeCol.append(timeLabel, timeInput);

    let chosenEmoji = existing?.iconEmoji || '🗓️';
    const emojiCol = document.createElement('div');
    const emojiLabel = document.createElement('label');
    emojiLabel.className = 'c-field__label';
    emojiLabel.textContent = 'Biểu tượng';
    const emojiToggle = document.createElement('button');
    emojiToggle.type = 'button';
    emojiToggle.className = 'p-cd-emoji-btn';
    emojiToggle.setAttribute('aria-expanded', 'false');
    emojiToggle.textContent = `${chosenEmoji} Đổi emoji`;
    emojiCol.append(emojiLabel, emojiToggle);
    timeRow.append(timeCol, emojiCol);
    form.appendChild(timeRow);

    const emojiDrawer = document.createElement('div');
    emojiDrawer.className = 'p-cd-emoji-drawer';
    emojiDrawer.hidden = true;
    let emojiPickerCtrl: EmojiPickerController | null = null;
    emojiToggle.addEventListener('click', () => {
      const opening = emojiDrawer.hidden;
      emojiDrawer.hidden = !opening;
      emojiToggle.setAttribute('aria-expanded', String(opening));
      if (opening && !emojiPickerCtrl) {
        emojiPickerCtrl = createEmojiPicker({
          mode: 'insert',
          compact: true,
          onSelect: (emoji) => {
            chosenEmoji = emoji;
            emojiToggle.textContent = `${chosenEmoji} Đổi emoji`;
            emojiDrawer.hidden = true;
            emojiToggle.setAttribute('aria-expanded', 'false');
          },
        });
        emojiDrawer.appendChild(emojiPickerCtrl.element);
      }
    });
    form.appendChild(emojiDrawer);

    const vnPicker = createVnLinePicker({
      value: existing?.vnPlaceId ?? null,
      initialName: existing?.title ?? '',
      fallbackIcon: 'map',
    });
    titleInput.addEventListener('input', () => {
      if (!vnPicker.isManuallyLocked()) {
        vnPicker.syncFromName(titleInput.value);
      }
    });
    form.appendChild(vnPicker.element);

    const noteLabel = document.createElement('label');
    noteLabel.className = 'c-field__label';
    noteLabel.textContent = 'Ghi chú (tuỳ chọn)';
    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'c-input';
    noteInput.maxLength = 240;
    noteInput.placeholder = 'Địa điểm gặp, dresscode, lời nhắn nhỏ...';
    noteInput.value = existing?.note ?? '';
    form.append(noteLabel, noteInput);

    let initialChecklistInput: HTMLTextAreaElement | null = null;
    if (!existing) {
      const clLabel = document.createElement('label');
      clLabel.className = 'c-field__label';
      clLabel.textContent = 'Checklist nhanh (mỗi dòng 1 việc, tuỳ chọn)';
      initialChecklistInput = document.createElement('textarea');
      initialChecklistInput.className = 'c-textarea';
      initialChecklistInput.rows = 3;
      initialChecklistInput.placeholder = 'Đặt vé xe / khách sạn\nMang máy ảnh phim\nÁo khoác đôi';
      form.append(clLabel, initialChecklistInput);
    }

    const submitCtrl = createButton({
      label: existing ? 'Lưu thay đổi' : 'Tạo đếm ngược',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });
    form.appendChild(submitCtrl.element);

    const sheet = openSheet({
      title: existing ? 'Chỉnh sửa sự kiện' : 'Tạo đếm ngược hẹn hò',
      content: form,
      onClose: () => {
        emojiPickerCtrl?.destroy();
        emojiPickerCtrl = null;
      },
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = titleInput.value.trim();
      const targetDate = dateField.getValue();
      const targetTimeRaw = timeInput.value.trim();
      if (!title) {
        showToast('Nhập tên sự kiện nhé', 'error');
        return;
      }
      if (!targetDate) {
        showToast('Chọn ngày diễn ra nhé', 'error');
        return;
      }
      if (targetTimeRaw && !/^([01]\d|2[0-3]):([0-5]\d)$/.test(targetTimeRaw)) {
        showToast('Giờ hẹn cần đúng định dạng HH:MM (vd: 19:30)', 'error');
        return;
      }

      submitCtrl.setLoading(true, 'Đang lưu...');
      try {
        if (existing) {
          await updateCountdown(existing.id, {
            title,
            targetDate,
            targetTime: targetTimeRaw || null,
            iconEmoji: chosenEmoji,
            vnPlaceId: vnPicker.getValue(),
            note: noteInput.value.trim() || null,
          });
          showToast('Đã cập nhật sự kiện đếm ngược', 'success');
        } else {
          const checklist = (initialChecklistInput?.value ?? '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 30);
          await createCountdown({
            title,
            targetDate,
            targetTime: targetTimeRaw || null,
            iconEmoji: chosenEmoji,
            vnPlaceId: vnPicker.getValue(),
            note: noteInput.value.trim() || null,
            checklist,
          });
          showToast('Đã tạo lịch đếm ngược chung!', 'success');
        }
        sheet.close();
        await reload();
      } catch (err) {
        submitCtrl.setLoading(false);
        showToast((err as Error).message || 'Không lưu được sự kiện', 'error');
      }
    });
  }

  async function reload(): Promise<void> {
    try {
      const data = await listCountdowns();
      items = data.countdowns;
      loading = false;
      renderList();
    } catch {
      loading = false;
      renderList();
      showToast('Không tải được danh sách đếm ngược', 'error');
    }
  }

  const onRealtime = (event: Event): void => {
    const detail = (event as CustomEvent<RealtimeEventData>).detail;
    if (detail?.type === 'countdown.updated') {
      void reload();
    }
  };
  window.addEventListener('lovecheck:realtime-event', onRealtime);

  renderList();
  void reload();

  return {
    element: page,
    activate: () => void reload(),
    destroy: () => {
      window.removeEventListener('lovecheck:realtime-event', onRealtime);
    },
  };
}
