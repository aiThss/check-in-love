import '../styles/20-pages/piggy-bank.css';
import { listCountdowns } from '../api/countdowns';
import type { RealtimeEventData } from '../api/events';
import {
  addPiggyContribution,
  createPiggyExpense,
  createPiggyJar,
  deletePiggyContribution,
  deletePiggyExpense,
  deletePiggyJar,
  getPiggyBank,
  updatePiggyJar,
  type PiggyBankResponse,
  type PiggyJarDto,
} from '../api/piggy-bank';
import { showToast } from '../components/toast';
import { navigate, type RoutePage } from '../router';
import { store } from '../store/index';
import { createEmptyState, createSkeleton } from '../ui/feedback';
import { createSegmentedControl } from '../ui/forms';
import { triggerHaptic } from '../ui/haptics';
import { iconMarkup } from '../ui/icons/icons';
import { openDialog, openSheet } from '../ui/overlays';
import { createButton } from '../ui/primitives';
import {
  clearPendingMomoTransfer,
  openExternalMomoLink,
  parseMomoShareInput,
  readPendingMomoTransfer,
  savePendingMomoTransfer,
  type PendingMomoTransfer,
} from '../utils/momo-link';

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
}

function formatExpenseDate(iso: string): string {
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

const QUICK_VENUES: ReadonlyArray<{ id: string; name: string; label: string }> = [
  { id: 'phe-la', name: 'Phê La', label: '🧋 Phê La' },
  { id: 'cgv', name: 'CGV Cinemas', label: '🎬 CGV' },
  { id: 'haidilao', name: 'Haidilao', label: '🍲 Haidilao' },
  { id: 'pizza-4ps', name: "Pizza 4P's", label: "🍕 Pizza 4P's" },
];

const TARGET_PRESETS = [1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000];
const JAR_EMOJIS = ['🐷', '🌲', '🏝️', '🕯️', '🎫', '💍'];

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  return false;
}

function attachAmountPreview(input: HTMLInputElement, onUpdate?: (value: number) => void): HTMLParagraphElement {
  const preview = document.createElement('p');
  preview.className = 'p-piggy-amt-preview';
  const sync = (): void => {
    const val = Number.parseInt(input.value, 10);
    if (Number.isFinite(val) && val > 0) {
      preview.textContent = `= ${formatVnd(val)}`;
      onUpdate?.(val);
    } else {
      preview.textContent = '';
      onUpdate?.(0);
    }
  };
  input.addEventListener('input', sync);
  sync();
  return preview;
}

interface MomoFieldControl {
  wrapper: HTMLDivElement;
  input: HTMLTextAreaElement;
  getState: () => ReturnType<typeof parseMomoShareInput>;
  setValue: (val: string) => void;
}

function createMomoFieldSection(options: {
  initialUrl?: string | null;
  required?: boolean;
  onValidParse?: (result: Extract<ReturnType<typeof parseMomoShareInput>, { ok: true }>) => void;
}): MomoFieldControl {
  const wrapper = document.createElement('div');
  wrapper.className = 'p-piggy-form';

  const head = document.createElement('div');
  head.className = 'p-momo-field-head';
  const label = document.createElement('label');
  label.className = 'c-field__label';
  label.textContent = options.required ? 'Link chia sẻ Quỹ MoMo' : 'Link Quỹ MoMo (tuỳ chọn)';

  const pasteBtn = document.createElement('button');
  pasteBtn.type = 'button';
  pasteBtn.className = 'p-momo-paste-btn';
  pasteBtn.textContent = 'Dán link từ bộ nhớ tạm';

  head.append(label, pasteBtn);

  const input = document.createElement('textarea');
  input.className = 'c-input';
  input.rows = 2;
  input.maxLength = 1000;
  input.placeholder = 'Dán link hoặc tin nhắn chia sẻ từ MoMo (me.momo.vn, link.momo.vn, fund.momo.vn...)';
  input.value = options.initialUrl || '';
  const fieldId = `momo-link-${Math.random().toString(36).slice(2, 8)}`;
  input.id = fieldId;
  label.htmlFor = fieldId;

  const status = document.createElement('p');
  status.className = 'p-momo-status';

  const sync = (): void => {
    const res = parseMomoShareInput(input.value);
    status.classList.remove('is-valid', 'is-invalid');
    if (res.ok) {
      status.classList.add('is-valid');
      status.textContent = `✓ ${res.kindLabel} (${res.host})`;
      options.onValidParse?.(res);
    } else if (res.empty) {
      status.textContent = options.required
        ? 'Chưa có link MoMo — dán liên kết Quỹ nhóm hoặc ví nhận tiền nhé.'
        : 'Gắn link Quỹ MoMo để mở app chuyển tiền thật ngay trong ống heo.';
    } else {
      status.classList.add('is-invalid');
      status.textContent = res.error || 'Link MoMo chưa hợp lệ';
    }
  };

  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard?.readText?.();
      if (!text?.trim()) {
        input.focus();
        showToast('Bộ nhớ tạm đang trống — bạn dán tay nhé', 'info');
        return;
      }
      input.value = text.trim();
      sync();
      triggerHaptic('select');
    } catch {
      input.focus();
      showToast('Chưa đọc được bộ nhớ tạm — bạn chạm giữ để dán nhé', 'info');
    }
  });

  input.addEventListener('input', sync);
  wrapper.append(head, input, status);
  sync();

  return {
    wrapper,
    input,
    getState: () => parseMomoShareInput(input.value),
    setValue: (val: string) => {
      input.value = val;
      sync();
    },
  };
}

/**
 * Compact 1-row Home shortcut showing live progress of the couple's active Piggy Jar.
 * Silently refreshes on SSE `piggy.updated`.
 */
export function renderHomePiggyBanner(): HTMLElement {
  const slot = document.createElement('div');
  slot.className = 'p-home-piggy-slot';

  const renderBanner = (data: PiggyBankResponse | null): void => {
    slot.replaceChildren();
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'p-home-piggy-strip';
    btn.setAttribute('aria-label', 'Mở Ống heo và Quỹ hẹn hò chung');
    btn.addEventListener('click', () => {
      triggerHaptic('tap');
      navigate('/app/piggy-bank');
    });

    const lead = document.createElement('span');
    lead.className = 'p-home-piggy-strip__lead';
    const iconBox = document.createElement('span');
    iconBox.className = 'p-home-piggy-strip__icon';
    iconBox.setAttribute('aria-hidden', 'true');

    const topJar = data?.jars.find((j) => !j.isCompleted) ?? data?.jars[0] ?? null;
    iconBox.textContent = topJar?.emoji || '🐷';

    const copy = document.createElement('span');
    copy.className = 'p-home-piggy-strip__copy';
    const titleEl = document.createElement('strong');
    titleEl.className = 'p-home-piggy-strip__title';
    const subEl = document.createElement('span');
    subEl.className = 'p-home-piggy-strip__sub';

    const badge = document.createElement('span');
    badge.className = 'p-home-piggy-strip__badge';

    if (topJar) {
      titleEl.textContent = `Ống heo: ${topJar.title}`;
      subEl.textContent = `${formatVnd(topJar.totalSaved)} / ${formatVnd(topJar.targetAmount)}`;
      badge.textContent = topJar.isCompleted ? 'Đủ 100%' : `${topJar.percent}%`;
    } else if (data && data.summary.expenseCount > 0) {
      titleEl.textContent = 'Ống heo & Quỹ hẹn hò';
      subEl.textContent = `${data.summary.expenseCount} buổi hẹn đã ghi · Tạo ống heo chuyến đi`;
      badge.textContent = 'Mở';
    } else {
      titleEl.textContent = 'Ống heo & Quỹ hẹn hò';
      subEl.textContent = 'Cùng góp quỹ MoMo & ghi nhanh buổi hẹn';
      badge.textContent = '+ Tạo';
    }

    copy.append(titleEl, subEl);
    lead.append(iconBox, copy);
    btn.append(lead, badge);
    slot.appendChild(btn);
  };

  renderBanner(null);

  const refresh = async (): Promise<void> => {
    if (!store.isAuthenticated()) return;
    try {
      const data = await getPiggyBank();
      if (!slot.isConnected) return;
      renderBanner(data);
    } catch {
      // Non-critical Home widget
    }
  };

  void refresh();

  const onRealtime = (event: Event): void => {
    if (!slot.isConnected) {
      window.removeEventListener('lovecheck:realtime-event', onRealtime);
      return;
    }
    const detail = (event as CustomEvent<RealtimeEventData>).detail;
    if (detail?.type === 'piggy.updated') {
      void refresh();
    }
  };
  window.addEventListener('lovecheck:realtime-event', onRealtime);

  return slot;
}

export function renderPiggyBankPage(): RoutePage {
  const page = document.createElement('div');
  page.className = 'page p-piggy animate-fade-in';

  const user = store.get().user;
  const myName = user?.displayName || 'Bạn';
  const partnerName = user?.partnerName || 'Người ấy';

  let data: PiggyBankResponse | null = null;
  let activeTab: 'jars' | 'dates' = 'jars';
  let loading = true;
  let loadError: string | null = null;
  let celebrateMsg: string | null = null;
  let pendingMomo: PendingMomoTransfer | null = readPendingMomoTransfer();
  const expandedHistoryIds = new Set<string>();

  const header = document.createElement('header');
  header.className = 'p-piggy-header';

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

  const heading = document.createElement('h1');
  heading.className = 'p-piggy-header__title';
  heading.textContent = 'Ống heo hai đứa';

  const addJarBtn = createButton({
    label: '+ Ống mới',
    variant: 'primary',
    size: 'sm',
    pill: true,
    onClick: () => void openCreateJarSheet(),
  });

  header.append(backBtn, heading, addJarBtn.element);

  const celebrateEl = document.createElement('div');
  celebrateEl.className = 'p-piggy-celebrate';
  celebrateEl.hidden = true;

  const body = document.createElement('main');
  body.className = 'p-piggy-body';

  page.append(header, celebrateEl, body);

  function setCelebrate(msg: string | null): void {
    celebrateMsg = msg;
    if (msg) {
      celebrateEl.textContent = `🎉 ${msg}`;
      celebrateEl.hidden = false;
    } else {
      celebrateEl.hidden = true;
    }
  }

  function syncPendingMomo(): void {
    const next = readPendingMomoTransfer();
    const changed = JSON.stringify(next) !== JSON.stringify(pendingMomo);
    pendingMomo = next;
    if (changed && !loading && data) renderView();
  }

  function renderPendingMomoBanner(jars: PiggyJarDto[]): HTMLElement | null {
    if (!pendingMomo) return null;
    const match = jars.find((j) => j.id === pendingMomo?.jarId);
    if (!match) return null;

    const current = pendingMomo;
    const banner = document.createElement('section');
    banner.className = 'p-piggy-pending-momo';

    const text = document.createElement('p');
    text.className = 'p-piggy-pending-momo__text';
    text.textContent = `💜 Vừa chuyển ${formatVnd(current.amount)} qua Quỹ MoMo cho "${current.jarTitle}"?`;

    const actions = document.createElement('div');
    actions.className = 'p-piggy-pending-momo__actions';

    const confirmCtrl = createButton({
      label: '✓ Xác nhận đã góp',
      variant: 'primary',
      size: 'sm',
      pill: true,
      onClick: async () => {
        confirmCtrl.setLoading(true, 'Đang ghi nhận...');
        try {
          const updated = await addPiggyContribution(current.jarId, {
            amount: current.amount,
            contributor: current.contributor,
            note: current.note,
            source: 'momo',
          });
          clearPendingMomoTransfer();
          pendingMomo = null;
          triggerHaptic('confirm');
          setCelebrate(
            updated.isCompleted
              ? `"${updated.title}" đã cán mốc 100% quỹ (${formatVnd(updated.totalSaved)})!`
              : `Đã ghi nhận +${formatVnd(current.amount)} chuyển qua MoMo vào "${updated.title}"!`,
          );
          await reload();
        } catch (err) {
          confirmCtrl.setLoading(false);
          showToast((err as Error).message || 'Không ghi nhận được lượt chuyển MoMo', 'error');
        }
      },
    });

    const dismissCtrl = createButton({
      label: 'Bỏ qua',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: () => {
        clearPendingMomoTransfer();
        pendingMomo = null;
        renderView();
      },
    });

    actions.append(confirmCtrl.element, dismissCtrl.element);
    banner.append(text, actions);
    return banner;
  }

  function renderView(): void {
    body.replaceChildren();
    if (loading) {
      body.append(
        createSkeleton({ height: '164px' }),
        createSkeleton({ height: '46px' }),
        createSkeleton({ height: '132px' }),
      );
      return;
    }

    if (loadError || !data) {
      body.appendChild(
        createEmptyState({
          illustration: 'offline',
          title: 'Chưa đồng bộ được ống heo',
          description: loadError || 'Kiểm tra kết nối mạng rồi thử tải lại nhé.',
          action: { label: 'Thử tải lại', onClick: () => void reload() },
        }),
      );
      return;
    }

    const { jars, expenses, summary } = data;
    const pendingBanner = renderPendingMomoBanner(jars);
    if (pendingBanner) body.appendChild(pendingBanner);

    const myPct = summary.totalSaved > 0 ? Math.round((summary.myTotalSaved / summary.totalSaved) * 100) : 50;

    // 1. Hero tổng quỹ
    const hero = document.createElement('section');
    hero.className = 'p-piggy-hero';
    hero.innerHTML = `
      <i class="p-piggy-hero__orb p-piggy-hero__orb--a" aria-hidden="true"></i>
      <i class="p-piggy-hero__orb p-piggy-hero__orb--b" aria-hidden="true"></i>
      <div class="p-piggy-hero__eyebrow">
        <span>🐷 Tổng quỹ tiết kiệm chung</span>
        <span>${summary.jarCount} mục tiêu</span>
      </div>
      <div class="p-piggy-hero__amount">${formatVnd(summary.totalSaved)}</div>
      <div class="p-piggy-split">
        <div class="p-piggy-split__labels">
          <span>${myName}: ${formatVnd(summary.myTotalSaved)} (${myPct}%)</span>
          <span>${partnerName}: ${formatVnd(summary.partnerTotalSaved)} (${100 - myPct}%)</span>
        </div>
        <div class="p-piggy-split__bar" aria-hidden="true">
          <div class="p-piggy-split__me" style="width:${myPct}%"></div>
          <div class="p-piggy-split__partner"></div>
        </div>
      </div>
    `;
    const heroActions = document.createElement('div');
    heroActions.className = 'p-piggy-hero__actions';

    const activeJar = jars.find((j) => !j.isCompleted) ?? jars[0] ?? null;
    const quickTopup = document.createElement('button');
    quickTopup.type = 'button';
    quickTopup.className = 'p-piggy-hero-btn p-piggy-hero-btn--solid';
    quickTopup.textContent = activeJar ? '+ Bỏ ống' : '+ Tạo ống heo';
    quickTopup.addEventListener('click', () => {
      if (activeJar) openTopupSheet(activeJar);
      else void openCreateJarSheet();
    });

    const quickDate = document.createElement('button');
    quickDate.type = 'button';
    quickDate.className = 'p-piggy-hero-btn';
    quickDate.textContent = '+ Ghi buổi hẹn';
    quickDate.addEventListener('click', () => openAddExpenseSheet());

    const quickMomoBtn = document.createElement('button');
    quickMomoBtn.type = 'button';
    quickMomoBtn.className = 'p-piggy-hero-btn--momo';
    quickMomoBtn.textContent = '💜 + Thêm nhanh từ Quỹ MoMo';
    quickMomoBtn.addEventListener('click', () => void openQuickMomoJarSheet());

    heroActions.append(quickTopup, quickDate);
    hero.append(heroActions, quickMomoBtn);
    body.appendChild(hero);

    // 2. Thanh 2 tab trượt
    const tabCtrl = createSegmentedControl<'jars' | 'dates'>({
      ariaLabel: 'Chế độ xem Quỹ hẹn hò',
      value: activeTab,
      fullWidth: true,
      items: [
        { value: 'jars', label: `Ống heo (${jars.length})` },
        { value: 'dates', label: `Sổ đi chơi (${expenses.length})` },
      ],
      onChange: (next) => {
        activeTab = next;
        triggerHaptic('select');
        renderView();
      },
    });
    body.appendChild(tabCtrl.element);

    // 3. Nội dung từng tab
    if (activeTab === 'jars') {
      if (jars.length === 0) {
        body.appendChild(
          createEmptyState({
            illustration: 'journey',
            title: 'Chưa có ống heo chung nào',
            description: 'Tạo nhanh từ link Quỹ MoMo để hai đứa chuyển tiền thật, hoặc tạo ống heo ghi sổ thủ công.',
            action: { label: '💜 Thêm nhanh từ Quỹ MoMo', onClick: () => void openQuickMomoJarSheet() },
          }),
        );
        const manualWrap = document.createElement('div');
        manualWrap.className = 'p-piggy-empty-actions';
        manualWrap.appendChild(
          createButton({
            label: '+ Tạo ống heo thường',
            variant: 'secondary',
            pill: true,
            block: true,
            onClick: () => void openCreateJarSheet(),
          }).element,
        );
        body.appendChild(manualWrap);
        return;
      }

      const list = document.createElement('div');
      list.className = 'p-piggy-list';

      for (const jar of jars) {
        const card = document.createElement('article');
        card.className = 'p-jar-card';
        card.dataset.jarId = jar.id;

        const head = document.createElement('div');
        head.className = 'p-jar-card__head';

        const lead = document.createElement('div');
        lead.className = 'p-jar-card__lead';
        const emojiBox = document.createElement('span');
        emojiBox.className = 'p-jar-card__emoji';
        emojiBox.setAttribute('aria-hidden', 'true');
        emojiBox.textContent = jar.emoji;

        const copy = document.createElement('div');
        const titleEl = document.createElement('h2');
        titleEl.className = 'p-jar-card__title';
        titleEl.textContent = jar.title;
        const metaEl = document.createElement('p');
        metaEl.className = 'p-jar-card__meta';
        metaEl.textContent = jar.isCompleted
          ? 'Đã đạt mục tiêu 100% ♥'
          : jar.note || `${myName} ${formatVnd(jar.mySaved)} · ${partnerName} ${formatVnd(jar.partnerSaved)}`;
        copy.append(titleEl, metaEl);
        lead.append(emojiBox, copy);

        const pctPill = document.createElement('span');
        pctPill.className = `p-jar-pct${jar.isCompleted ? ' is-done' : ''}`;
        pctPill.textContent = jar.isCompleted ? '✓ 100%' : `${jar.percent}%`;
        head.append(lead, pctPill);

        const track = document.createElement('div');
        track.className = 'p-jar-progress';
        track.setAttribute('role', 'progressbar');
        track.setAttribute('aria-label', `Tiến độ ${jar.title}`);
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        track.setAttribute('aria-valuenow', String(jar.percent));
        const fill = document.createElement('div');
        fill.className = `p-jar-progress__fill${jar.isCompleted ? ' is-done' : ''}`;
        fill.style.width = `${jar.percent}%`;
        track.appendChild(fill);

        const amounts = document.createElement('div');
        amounts.className = 'p-jar-amounts';
        const savedStrong = document.createElement('strong');
        savedStrong.textContent = formatVnd(jar.totalSaved);
        const targetSpan = document.createElement('span');
        targetSpan.textContent = `Mục tiêu ${formatVnd(jar.targetAmount)}`;
        amounts.append(savedStrong, targetSpan);

        card.append(head, track, amounts);

        // Quỹ MoMo bar hoặc nút gắn nhanh
        const parsedMomo = parseMomoShareInput(jar.momoUrl);
        if (parsedMomo.ok) {
          const momoBar = document.createElement('div');
          momoBar.className = 'p-jar-momo-bar';

          const info = document.createElement('div');
          info.className = 'p-jar-momo-bar__info';
          const tag = document.createElement('span');
          tag.className = 'p-momo-tag';
          tag.textContent = 'MoMo';
          const host = document.createElement('span');
          host.className = 'p-jar-momo-bar__host';
          host.textContent = `${parsedMomo.kindLabel} · ${parsedMomo.host}`;
          info.append(tag, host);

          const barActions = document.createElement('div');
          barActions.className = 'p-jar-momo-bar__actions';

          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'p-jar-momo-link-btn';
          copyBtn.setAttribute('aria-label', 'Sao chép link Quỹ MoMo');
          copyBtn.innerHTML = iconMarkup('copy', { size: 16 });
          copyBtn.addEventListener('click', async () => {
            const ok = await copyTextSafe(parsedMomo.url);
            showToast(ok ? 'Đã sao chép link Quỹ MoMo' : parsedMomo.url, ok ? 'success' : 'info');
          });

          const openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.className = 'p-jar-momo-open';
          openBtn.textContent = 'Mở Quỹ ↗';
          openBtn.addEventListener('click', () => {
            triggerHaptic('tap');
            if (openExternalMomoLink(parsedMomo.url)) {
              showToast('Đã mở Quỹ MoMo!', 'info');
            } else {
              showToast('Link Quỹ MoMo không hợp lệ', 'error');
            }
          });

          barActions.append(copyBtn, openBtn);
          momoBar.append(info, barActions);
          card.appendChild(momoBar);
        } else {
          const attachBtn = document.createElement('button');
          attachBtn.type = 'button';
          attachBtn.className = 'p-jar-momo-attach';
          attachBtn.textContent = '+ Gắn link Quỹ MoMo để chuyển tiền thật';
          attachBtn.addEventListener('click', () => openEditJarSheet(jar, true));
          card.appendChild(attachBtn);
        }

        const footer = document.createElement('div');
        footer.className = 'p-jar-footer';
        const lastNote = document.createElement('span');
        lastNote.className = 'p-jar-footer__note';
        if (jar.lastContribution) {
          const lc = jar.lastContribution;
          const momoPrefix = lc.source === 'momo' ? 'MoMo · ' : '';
          lastNote.textContent = lc.note
            ? `${momoPrefix}${lc.contributorName}: "${lc.note}" (+${formatVnd(lc.amount)})`
            : `${momoPrefix}${lc.contributorName} bỏ ống +${formatVnd(lc.amount)}`;
        } else {
          lastNote.textContent = 'Chưa có lượt bỏ ống nào — mở hàng ngay nhé!';
        }

        const actions = document.createElement('div');
        actions.className = 'p-jar-footer__actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'p-jar-del-btn';
        editBtn.setAttribute('aria-label', `Chỉnh sửa ống heo ${jar.title}`);
        editBtn.innerHTML = iconMarkup('edit', { size: 16 });
        editBtn.addEventListener('click', () => openEditJarSheet(jar, false));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'p-jar-del-btn';
        delBtn.setAttribute('aria-label', `Xoá ống heo ${jar.title}`);
        delBtn.innerHTML = iconMarkup('delete', { size: 16 });
        delBtn.addEventListener('click', () => {
          openDialog({
            title: 'Xoá ống heo này?',
            description: `Ống heo "${jar.title}" sẽ được gỡ khỏi danh sách quỹ chung của hai đứa.`,
            confirmLabel: 'Xoá',
            danger: true,
            onConfirm: async () => {
              await deletePiggyJar(jar.id);
              showToast('Đã xoá ống heo', 'info');
              await reload();
            },
          });
        });

        const topupBtn = createButton({
          label: jar.isCompleted ? '+ Góp thêm' : '+ Bỏ ống',
          variant: 'primary',
          size: 'sm',
          pill: true,
          onClick: () => openTopupSheet(jar),
        });

        actions.append(editBtn, delBtn, topupBtn.element);
        footer.append(lastNote, actions);
        card.appendChild(footer);

        // Lịch sử bỏ ống có nút hoàn tác
        if (jar.recentContributions.length > 0) {
          const isOpen = expandedHistoryIds.has(jar.id);
          const toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = 'p-jar-history-toggle';
          toggleBtn.setAttribute('aria-expanded', String(isOpen));
          toggleBtn.textContent = isOpen
            ? 'Ẩn lịch sử bỏ ống ▲'
            : `Lịch sử (${jar.recentContributions.length}) ▼`;

          const historyEl = document.createElement('div');
          historyEl.className = 'p-jar-history';
          historyEl.hidden = !isOpen;

          for (const item of jar.recentContributions) {
            const hRow = document.createElement('div');
            hRow.className = 'p-jar-history__row';

            const hCopy = document.createElement('div');
            hCopy.className = 'p-jar-history__copy';
            const hStrong = document.createElement('strong');
            hStrong.textContent = `${item.contributorName} +${formatVnd(item.amount)}`;
            if (item.source === 'momo') {
              const pill = document.createElement('span');
              pill.className = 'p-momo-tag';
              pill.textContent = 'MoMo';
              hStrong.appendChild(pill);
            }
            hCopy.appendChild(hStrong);
            if (item.note) {
              const noteSpan = document.createElement('span');
              noteSpan.textContent = item.note;
              hCopy.appendChild(noteSpan);
            }

            const undoBtn = document.createElement('button');
            undoBtn.type = 'button';
            undoBtn.className = 'p-jar-del-btn';
            undoBtn.setAttribute('aria-label', `Hoàn tác lượt bỏ ống ${formatVnd(item.amount)}`);
            undoBtn.innerHTML = iconMarkup('close', { size: 16 });
            undoBtn.addEventListener('click', () => {
              openDialog({
                title: 'Hoàn tác lượt bỏ ống này?',
                description: `Gỡ khoản +${formatVnd(item.amount)} của ${item.contributorName} khỏi "${jar.title}".`,
                confirmLabel: 'Hoàn tác',
                danger: true,
                onConfirm: async () => {
                  await deletePiggyContribution(jar.id, item.id);
                  showToast('Đã hoàn tác lượt bỏ ống', 'info');
                  await reload();
                },
              });
            });

            hRow.append(hCopy, undoBtn);
            historyEl.appendChild(hRow);
          }

          toggleBtn.addEventListener('click', () => {
            const nextOpen = historyEl.hidden;
            historyEl.hidden = !nextOpen;
            toggleBtn.setAttribute('aria-expanded', String(nextOpen));
            toggleBtn.textContent = nextOpen
              ? 'Ẩn lịch sử bỏ ống ▲'
              : `Lịch sử (${jar.recentContributions.length}) ▼`;
            if (nextOpen) expandedHistoryIds.add(jar.id);
            else expandedHistoryIds.delete(jar.id);
          });

          card.append(toggleBtn, historyEl);
        }

        list.appendChild(card);
      }
      body.appendChild(list);
      return;
    }

    // Tab 2: Sổ đi chơi
    const gentleMsg =
      Math.abs(summary.splitBalanceForMe) < 1000
        ? 'Các buổi góp đôi đang cân bằng tròn trĩnh 100% ♥'
        : summary.splitBalanceForMe > 0
          ? `Trong các buổi góp đôi, ${myName} đang ứng hơn ${formatVnd(summary.splitBalanceForMe)} — bữa trà sữa tới ${partnerName} khao lại là huề đẹp nha!`
          : `Trong các buổi góp đôi, ${partnerName} đang ứng hơn ${formatVnd(-summary.splitBalanceForMe)} — buổi hẹn tới ${myName} trả là huề đẹp nha!`;

    const summaryCard = document.createElement('section');
    summaryCard.className = 'p-dates-summary';
    summaryCard.innerHTML = `
      <div class="p-dates-treats">
        <div class="p-dates-treat-box">
          <span>${myName} khao</span>
          <strong>${summary.myTreatCount} buổi ♥</strong>
        </div>
        <div class="p-dates-treat-box">
          <span>${partnerName} khao</span>
          <strong>${summary.partnerTreatCount} buổi ♥</strong>
        </div>
      </div>
    `;
    const gentleP = document.createElement('p');
    gentleP.className = 'p-dates-gentle';
    gentleP.textContent = gentleMsg;
    summaryCard.appendChild(gentleP);
    body.appendChild(summaryCard);

    if (expenses.length === 0) {
      body.appendChild(
        createEmptyState({
          illustration: 'memories',
          title: 'Chưa ghi buổi hẹn nào',
          description: 'Ghi lại những chầu cà phê, xem phim khao nhau hoặc góp đôi vui vẻ của hai đứa.',
          action: { label: '+ Ghi buổi hẹn đầu tiên', onClick: () => openAddExpenseSheet() },
        }),
      );
      return;
    }

    const expCard = document.createElement('section');
    expCard.className = 'p-expense-card';
    for (const ex of expenses) {
      const row = document.createElement('div');
      row.className = 'p-expense-row';

      const lead = document.createElement('div');
      lead.className = 'p-expense-lead';
      const badge = document.createElement('span');
      badge.className = 'p-expense-badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = (ex.venueName || ex.title).trim().slice(0, 2).toUpperCase();

      const copy = document.createElement('div');
      copy.className = 'p-expense-copy';
      const titleEl = document.createElement('strong');
      titleEl.textContent = ex.title;
      const metaEl = document.createElement('small');
      metaEl.textContent = ex.venueName
        ? `${ex.venueName} · ${formatExpenseDate(ex.expenseDate)}`
        : formatExpenseDate(ex.expenseDate);
      copy.append(titleEl, metaEl);
      lead.append(badge, copy);

      const right = document.createElement('div');
      right.className = 'p-expense-right';
      const amtWrap = document.createElement('div');
      amtWrap.className = 'p-expense-amt';
      const amtB = document.createElement('b');
      amtB.textContent = formatVnd(ex.amount);
      const tag = document.createElement('span');
      tag.className = `p-expense-tag p-expense-tag--${ex.mode}`;
      tag.textContent = ex.mode === 'treat' ? `${ex.payerName} khao ♥` : `Góp đôi · ${ex.payerName} ứng`;
      amtWrap.append(amtB, tag);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'p-jar-del-btn';
      delBtn.setAttribute('aria-label', `Xoá khoản chi ${ex.title}`);
      delBtn.innerHTML = iconMarkup('close', { size: 16 });
      delBtn.addEventListener('click', () => {
        openDialog({
          title: 'Xoá mục này khỏi Sổ đi chơi?',
          description: `"${ex.title}" (${formatVnd(ex.amount)}) sẽ được gỡ bỏ.`,
          confirmLabel: 'Xoá',
          danger: true,
          onConfirm: async () => {
            await deletePiggyExpense(ex.id);
            showToast('Đã xoá khỏi Sổ đi chơi', 'info');
            await reload();
          },
        });
      });

      right.append(amtWrap, delBtn);
      row.append(lead, right);
      expCard.appendChild(row);
    }
    body.appendChild(expCard);
  }

  function openTopupSheet(jar: PiggyJarDto): void {
    const form = document.createElement('form');
    form.className = 'p-piggy-form';

    const remaining = Math.max(0, jar.targetAmount - jar.totalSaved);
    const presets = [100_000, 200_000, 500_000];
    if (remaining >= 10_000 && !presets.includes(remaining)) presets.push(remaining);

    const chips = document.createElement('div');
    chips.className = 'p-piggy-chips';
    const amtInput = document.createElement('input');
    amtInput.type = 'number';
    amtInput.inputMode = 'numeric';
    amtInput.className = 'c-input';
    amtInput.min = '1000';
    amtInput.step = '1000';
    amtInput.required = true;
    amtInput.value = '200000';

    presets.forEach((val) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `p-piggy-chip${val === 200_000 ? ' is-active' : ''}`;
      chip.textContent = val === remaining && remaining > 0 ? `+${formatVnd(val)} (Đủ 100%)` : `+${formatVnd(val)}`;
      chip.addEventListener('click', () => {
        chips.querySelectorAll('.p-piggy-chip').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        amtInput.value = String(val);
        amtInput.dispatchEvent(new Event('input'));
      });
      chips.appendChild(chip);
    });

    const amtLabel = document.createElement('label');
    amtLabel.className = 'c-field__label';
    amtLabel.textContent = 'Số tiền bỏ ống (₫)';

    let contributor: 'me' | 'partner' = 'me';
    const whoLabel = document.createElement('span');
    whoLabel.className = 'c-field__label';
    whoLabel.textContent = 'Ai vừa bỏ ống?';
    const whoGrid = document.createElement('div');
    whoGrid.className = 'p-piggy-choice-grid';

    const meBtn = document.createElement('button');
    meBtn.type = 'button';
    meBtn.className = 'p-piggy-choice';
    meBtn.setAttribute('aria-pressed', 'true');
    meBtn.textContent = myName;

    const partnerBtn = document.createElement('button');
    partnerBtn.type = 'button';
    partnerBtn.className = 'p-piggy-choice';
    partnerBtn.setAttribute('aria-pressed', 'false');
    partnerBtn.textContent = partnerName;

    meBtn.addEventListener('click', () => {
      contributor = 'me';
      meBtn.setAttribute('aria-pressed', 'true');
      partnerBtn.setAttribute('aria-pressed', 'false');
    });
    partnerBtn.addEventListener('click', () => {
      contributor = 'partner';
      meBtn.setAttribute('aria-pressed', 'false');
      partnerBtn.setAttribute('aria-pressed', 'true');
    });
    whoGrid.append(meBtn, partnerBtn);

    const noteLabel = document.createElement('label');
    noteLabel.className = 'c-field__label';
    noteLabel.textContent = 'Lời nhắn nhỏ (tuỳ chọn)';
    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'c-input';
    noteInput.maxLength = 140;
    noteInput.placeholder = 'VD: Để dành ăn lẩu gà lá é Đà Lạt...';

    const parsedMomo = parseMomoShareInput(jar.momoUrl);
    let submitSource: 'manual' | 'momo' = 'manual';
    let momoCtaBtn: HTMLButtonElement | null = null;

    const submitCtrl = createButton({
      label: parsedMomo.ok ? 'Chỉ ghi sổ (không mở MoMo)' : '🐷 Thả vào ống heo',
      variant: parsedMomo.ok ? 'secondary' : 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    const amtPreview = attachAmountPreview(amtInput, (val) => {
      if (momoCtaBtn) {
        momoCtaBtn.textContent =
          val >= 1000 ? `Mở MoMo chuyển ${formatVnd(val)} ↗` : 'Mở Quỹ MoMo chuyển tiền ↗';
      }
    });

    form.append(chips, amtLabel, amtInput, amtPreview, whoLabel, whoGrid, noteLabel, noteInput);

    if (parsedMomo.ok) {
      const box = document.createElement('div');
      box.className = 'p-momo-transfer-box';
      const boxHint = document.createElement('p');
      boxHint.textContent = `Chuyển tiền thật qua ${parsedMomo.kindLabel} (${parsedMomo.host}), sau đó quay lại xác nhận để cộng vào ống heo.`;

      momoCtaBtn = document.createElement('button');
      momoCtaBtn.type = 'button';
      momoCtaBtn.className = 'p-momo-cta';
      momoCtaBtn.textContent = 'Mở MoMo chuyển 200.000 ₫ ↗';
      momoCtaBtn.addEventListener('click', () => {
        const amount = Number.parseInt(amtInput.value, 10);
        if (!Number.isFinite(amount) || amount < 1000) {
          showToast('Nhập số tiền tối thiểu 1.000 ₫ trước khi mở MoMo nhé', 'error');
          return;
        }
        const pending: PendingMomoTransfer = {
          jarId: jar.id,
          jarTitle: jar.title,
          amount,
          contributor,
          note: noteInput.value.trim() || null,
          momoUrl: parsedMomo.url,
          openedAt: Date.now(),
        };
        savePendingMomoTransfer(pending);
        pendingMomo = pending;
        openExternalMomoLink(parsedMomo.url);
        submitSource = 'momo';
        submitCtrl.element.classList.remove('c-btn--secondary');
        submitCtrl.element.classList.add('c-btn--primary');
        submitCtrl.setLabel('✓ Đã chuyển MoMo — Ghi vào ống heo');
        showToast('Đã mở Quỹ MoMo — chuyển xong quay lại bấm Xác nhận nhé!', 'info');
      });

      box.append(boxHint, momoCtaBtn);
      form.appendChild(box);
      form.appendChild(submitCtrl.element);
    } else {
      form.appendChild(submitCtrl.element);
      const attachInTopup = document.createElement('button');
      attachInTopup.type = 'button';
      attachInTopup.className = 'p-jar-momo-attach';
      attachInTopup.textContent = 'Gắn link Quỹ MoMo cho ống này';
      attachInTopup.addEventListener('click', () => {
        sheet.close();
        openEditJarSheet(jar, true);
      });
      form.appendChild(attachInTopup);
    }

    const sheet = openSheet({ title: `Bỏ ống: ${jar.title}`, content: form });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const amount = Number.parseInt(amtInput.value, 10);
      if (!Number.isFinite(amount) || amount < 1000) {
        showToast('Nhập số tiền tối thiểu 1.000 ₫ nhé', 'error');
        return;
      }
      submitCtrl.setLoading(true, 'Đang thả vào ống...');
      try {
        const updated = await addPiggyContribution(jar.id, {
          amount,
          contributor,
          note: noteInput.value.trim() || null,
          source: submitSource,
        });
        if (submitSource === 'momo') {
          clearPendingMomoTransfer();
          pendingMomo = null;
        }
        triggerHaptic('confirm');
        const actor = contributor === 'me' ? myName : partnerName;
        setCelebrate(
          updated.isCompleted
            ? `"${updated.title}" đã cán mốc 100% quỹ (${formatVnd(updated.totalSaved)})!`
            : submitSource === 'momo'
              ? `${actor} vừa chuyển MoMo +${formatVnd(amount)} vào "${updated.title}"!`
              : `${actor} vừa bỏ ống +${formatVnd(amount)} vào "${updated.title}"!`,
        );
        sheet.close();
        await reload();
      } catch (err) {
        submitCtrl.setLoading(false);
        showToast((err as Error).message || 'Không lưu được lượt bỏ ống', 'error');
      }
    });
  }

  function createEmojiSelector(initialEmoji: string): { row: HTMLDivElement; getEmoji: () => string; setEmoji: (em: string) => void } {
    let chosenEmoji = initialEmoji;
    const row = document.createElement('div');
    row.className = 'p-piggy-chips';
    const buttons: HTMLButtonElement[] = [];

    const setEmoji = (em: string): void => {
      chosenEmoji = em;
      buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.emoji === em));
    };

    JAR_EMOJIS.forEach((em) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.emoji = em;
      btn.className = `p-piggy-chip${em === chosenEmoji ? ' is-active' : ''}`;
      btn.textContent = em;
      btn.setAttribute('aria-label', `Chọn biểu tượng ${em}`);
      btn.addEventListener('click', () => setEmoji(em));
      buttons.push(btn);
      row.appendChild(btn);
    });

    return { row, getEmoji: () => chosenEmoji, setEmoji };
  }

  function createTargetPresetChips(targetInput: HTMLInputElement): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'p-piggy-chips';
    TARGET_PRESETS.forEach((val) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `p-piggy-chip${String(val) === targetInput.value ? ' is-active' : ''}`;
      chip.textContent = formatVnd(val);
      chip.addEventListener('click', () => {
        row.querySelectorAll('.p-piggy-chip').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        targetInput.value = String(val);
        targetInput.dispatchEvent(new Event('input'));
      });
      row.appendChild(chip);
    });
    return row;
  }

  async function openQuickMomoJarSheet(): Promise<void> {
    const form = document.createElement('form');
    form.className = 'p-piggy-form';

    const guide = document.createElement('p');
    guide.className = 'p-momo-guide';
    guide.textContent = 'Mở MoMo → Quỹ nhóm → bấm Chia sẻ / Sao chép liên kết → dán vào đây.';

    let userEditedTitle = false;
    let linkedCountdownId: string | null = null;

    const titleLabel = document.createElement('label');
    titleLabel.className = 'c-field__label';
    titleLabel.textContent = 'Tên mục tiêu ống heo';
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'c-input';
    titleInput.maxLength = 80;
    titleInput.required = true;
    titleInput.placeholder = 'VD: Đi Phú Quốc, Quỹ cà phê cuối tuần...';
    titleInput.addEventListener('input', () => {
      userEditedTitle = titleInput.value.trim().length > 0;
    });

    const momoField = createMomoFieldSection({
      required: true,
      onValidParse: (res) => {
        if (!userEditedTitle && res.suggestedTitle) {
          titleInput.value = res.suggestedTitle;
        }
      },
    });

    const sugWrap = document.createElement('div');
    sugWrap.className = 'p-piggy-chips';

    const targetLabel = document.createElement('label');
    targetLabel.className = 'c-field__label';
    targetLabel.textContent = 'Số tiền mục tiêu (₫)';
    const targetInput = document.createElement('input');
    targetInput.type = 'number';
    targetInput.inputMode = 'numeric';
    targetInput.className = 'c-input';
    targetInput.min = '10000';
    targetInput.step = '50000';
    targetInput.required = true;
    targetInput.value = '3000000';
    const targetPresets = createTargetPresetChips(targetInput);
    const targetPreview = attachAmountPreview(targetInput);

    const emojiCtrl = createEmojiSelector('🐷');
    const submitCtrl = createButton({
      label: 'Tạo ống & gắn Quỹ MoMo',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    form.append(
      guide,
      momoField.wrapper,
      sugWrap,
      titleLabel,
      titleInput,
      targetLabel,
      targetPresets,
      targetInput,
      targetPreview,
      emojiCtrl.row,
      submitCtrl.element,
    );
    const sheet = openSheet({ title: 'Thêm nhanh từ Quỹ MoMo', content: form });

    void listCountdowns()
      .then((res) => {
        res.countdowns
          .filter((c) => !c.isPast)
          .slice(0, 3)
          .forEach((cd) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'p-piggy-chip';
            chip.textContent = `${cd.iconEmoji || '🗓️'} ${cd.title}`;
            chip.addEventListener('click', () => {
              titleInput.value = cd.title;
              userEditedTitle = true;
              emojiCtrl.setEmoji(cd.iconEmoji || '🐷');
              linkedCountdownId = cd.id;
            });
            sugWrap.appendChild(chip);
          });
      })
      .catch(() => {});

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const momoRes = momoField.getState();
      if (!momoRes.ok) {
        showToast(momoRes.error || 'Dán link Quỹ MoMo hợp lệ trước nhé', 'error');
        momoField.input.focus();
        return;
      }
      const title = titleInput.value.trim();
      const targetAmount = Number.parseInt(targetInput.value, 10);
      if (!title) {
        showToast('Nhập tên mục tiêu ống heo nhé', 'error');
        return;
      }
      if (!Number.isFinite(targetAmount) || targetAmount < 10_000) {
        showToast('Mục tiêu tối thiểu 10.000 ₫ nhé', 'error');
        return;
      }
      submitCtrl.setLoading(true, 'Đang tạo...');
      try {
        await createPiggyJar({
          title,
          emoji: emojiCtrl.getEmoji(),
          targetAmount,
          countdownId: linkedCountdownId,
          momoUrl: momoRes.url,
        });
        triggerHaptic('confirm');
        showToast(`Đã tạo ống heo "${title}" & gắn Quỹ MoMo`, 'success');
        activeTab = 'jars';
        sheet.close();
        await reload();
      } catch (err) {
        submitCtrl.setLoading(false);
        showToast((err as Error).message || 'Không tạo được ống heo', 'error');
      }
    });
  }

  async function openCreateJarSheet(): Promise<void> {
    const form = document.createElement('form');
    form.className = 'p-piggy-form';

    const sugWrap = document.createElement('div');
    sugWrap.className = 'p-piggy-chips';

    const titleLabel = document.createElement('label');
    titleLabel.className = 'c-field__label';
    titleLabel.textContent = 'Tên mục tiêu ống heo';
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'c-input';
    titleInput.maxLength = 80;
    titleInput.required = true;
    titleInput.placeholder = 'VD: Đi Đà Lạt 3N2Đ, Ăn tối kỷ niệm...';

    const targetLabel = document.createElement('label');
    targetLabel.className = 'c-field__label';
    targetLabel.textContent = 'Số tiền mục tiêu (₫)';
    const targetInput = document.createElement('input');
    targetInput.type = 'number';
    targetInput.inputMode = 'numeric';
    targetInput.className = 'c-input';
    targetInput.min = '10000';
    targetInput.step = '50000';
    targetInput.required = true;
    targetInput.value = '3000000';
    const targetPreview = attachAmountPreview(targetInput);

    let linkedCountdownId: string | null = null;
    const emojiCtrl = createEmojiSelector('🐷');
    const momoField = createMomoFieldSection({ required: false });

    const submitCtrl = createButton({
      label: '+ Tạo ống heo chung',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    form.append(
      sugWrap,
      titleLabel,
      titleInput,
      targetLabel,
      targetInput,
      targetPreview,
      emojiCtrl.row,
      momoField.wrapper,
      submitCtrl.element,
    );
    const sheet = openSheet({ title: 'Tạo ống heo chuyến đi mới', content: form });

    void listCountdowns()
      .then((res) => {
        res.countdowns
          .filter((c) => !c.isPast)
          .slice(0, 3)
          .forEach((cd) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'p-piggy-chip';
            chip.textContent = `${cd.iconEmoji || '🗓️'} ${cd.title}`;
            chip.addEventListener('click', () => {
              titleInput.value = cd.title;
              emojiCtrl.setEmoji(cd.iconEmoji || '🐷');
              linkedCountdownId = cd.id;
            });
            sugWrap.appendChild(chip);
          });
      })
      .catch(() => {});

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = titleInput.value.trim();
      const targetAmount = Number.parseInt(targetInput.value, 10);
      if (!title) {
        showToast('Nhập tên mục tiêu ống heo nhé', 'error');
        return;
      }
      if (!Number.isFinite(targetAmount) || targetAmount < 10_000) {
        showToast('Mục tiêu tối thiểu 10.000 ₫ nhé', 'error');
        return;
      }
      const momoRes = momoField.getState();
      if (!momoRes.ok && !momoRes.empty) {
        showToast(momoRes.error || 'Link Quỹ MoMo chưa hợp lệ', 'error');
        return;
      }
      submitCtrl.setLoading(true, 'Đang tạo...');
      try {
        await createPiggyJar({
          title,
          emoji: emojiCtrl.getEmoji(),
          targetAmount,
          countdownId: linkedCountdownId,
          momoUrl: momoRes.ok ? momoRes.url : null,
        });
        triggerHaptic('confirm');
        showToast(`Đã tạo ống heo "${title}"`, 'success');
        activeTab = 'jars';
        sheet.close();
        await reload();
      } catch (err) {
        submitCtrl.setLoading(false);
        showToast((err as Error).message || 'Không tạo được ống heo', 'error');
      }
    });
  }

  function openEditJarSheet(jar: PiggyJarDto, focusMomo: boolean): void {
    const form = document.createElement('form');
    form.className = 'p-piggy-form';

    const titleLabel = document.createElement('label');
    titleLabel.className = 'c-field__label';
    titleLabel.textContent = 'Tên mục tiêu ống heo';
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'c-input';
    titleInput.maxLength = 80;
    titleInput.required = true;
    titleInput.value = jar.title;

    const targetLabel = document.createElement('label');
    targetLabel.className = 'c-field__label';
    targetLabel.textContent = 'Số tiền mục tiêu (₫)';
    const targetInput = document.createElement('input');
    targetInput.type = 'number';
    targetInput.inputMode = 'numeric';
    targetInput.className = 'c-input';
    targetInput.min = '10000';
    targetInput.step = '50000';
    targetInput.required = true;
    targetInput.value = String(jar.targetAmount);
    const targetPreview = attachAmountPreview(targetInput);

    const emojiCtrl = createEmojiSelector(jar.emoji || '🐷');
    const momoField = createMomoFieldSection({ initialUrl: jar.momoUrl, required: false });

    const submitCtrl = createButton({
      label: 'Lưu thay đổi',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    form.append(
      titleLabel,
      titleInput,
      targetLabel,
      targetInput,
      targetPreview,
      emojiCtrl.row,
      momoField.wrapper,
      submitCtrl.element,
    );
    const sheet = openSheet({ title: `Sửa ống heo: ${jar.title}`, content: form });
    if (focusMomo) {
      window.setTimeout(() => momoField.input.focus(), 80);
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = titleInput.value.trim();
      const targetAmount = Number.parseInt(targetInput.value, 10);
      if (!title || !Number.isFinite(targetAmount) || targetAmount < 10_000) {
        showToast('Kiểm tra lại tên và mục tiêu (tối thiểu 10.000 ₫)', 'error');
        return;
      }
      const momoRes = momoField.getState();
      if (!momoRes.ok && !momoRes.empty) {
        showToast(momoRes.error || 'Link Quỹ MoMo chưa hợp lệ', 'error');
        return;
      }
      submitCtrl.setLoading(true, 'Đang lưu...');
      try {
        await updatePiggyJar(jar.id, {
          title,
          emoji: emojiCtrl.getEmoji(),
          targetAmount,
          momoUrl: momoRes.ok ? momoRes.url : null,
        });
        triggerHaptic('confirm');
        showToast('Đã cập nhật ống heo', 'success');
        sheet.close();
        await reload();
      } catch (err) {
        submitCtrl.setLoading(false);
        showToast((err as Error).message || 'Không cập nhật được ống heo', 'error');
      }
    });
  }

  function openAddExpenseSheet(): void {
    const form = document.createElement('form');
    form.className = 'p-piggy-form';

    let selectedVenue: { id: string; name: string } | null = null;
    const venueLabel = document.createElement('span');
    venueLabel.className = 'c-field__label';
    venueLabel.textContent = 'Quán quen (tuỳ chọn)';
    const venueChips = document.createElement('div');
    venueChips.className = 'p-piggy-chips';
    QUICK_VENUES.forEach((v) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'p-piggy-chip';
      chip.textContent = v.label;
      chip.addEventListener('click', () => {
        const togglingOff = selectedVenue?.id === v.id;
        selectedVenue = togglingOff ? null : { id: v.id, name: v.name };
        venueChips.querySelectorAll('.p-piggy-chip').forEach((c) => c.classList.remove('is-active'));
        if (!togglingOff) chip.classList.add('is-active');
      });
      venueChips.appendChild(chip);
    });

    const titleLabel = document.createElement('label');
    titleLabel.className = 'c-field__label';
    titleLabel.textContent = 'Món ăn / Buổi đi chơi';
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'c-input';
    titleInput.maxLength = 100;
    titleInput.required = true;
    titleInput.placeholder = 'VD: Bạc xỉu sáng sớm, 2 vé xem phim...';

    const amtLabel = document.createElement('label');
    amtLabel.className = 'c-field__label';
    amtLabel.textContent = 'Số tiền (₫)';
    const amtInput = document.createElement('input');
    amtInput.type = 'number';
    amtInput.inputMode = 'numeric';
    amtInput.className = 'c-input';
    amtInput.min = '1000';
    amtInput.step = '1000';
    amtInput.required = true;
    amtInput.placeholder = '150000';

    let mode: 'treat' | 'split' = 'treat';
    const modeLabel = document.createElement('span');
    modeLabel.className = 'c-field__label';
    modeLabel.textContent = 'Hình thức buổi hẹn';
    const modeGrid = document.createElement('div');
    modeGrid.className = 'p-piggy-choice-grid';

    const treatBtn = document.createElement('button');
    treatBtn.type = 'button';
    treatBtn.className = 'p-piggy-choice';
    treatBtn.setAttribute('aria-pressed', 'true');
    treatBtn.textContent = '♥ Khao người yêu';

    const splitBtn = document.createElement('button');
    splitBtn.type = 'button';
    splitBtn.className = 'p-piggy-choice';
    splitBtn.setAttribute('aria-pressed', 'false');
    splitBtn.textContent = '⚖️ Góp đôi 50/50';

    treatBtn.addEventListener('click', () => {
      mode = 'treat';
      treatBtn.setAttribute('aria-pressed', 'true');
      splitBtn.setAttribute('aria-pressed', 'false');
    });
    splitBtn.addEventListener('click', () => {
      mode = 'split';
      treatBtn.setAttribute('aria-pressed', 'false');
      splitBtn.setAttribute('aria-pressed', 'true');
    });
    modeGrid.append(treatBtn, splitBtn);

    let payer: 'me' | 'partner' = 'me';
    const payerLabel = document.createElement('span');
    payerLabel.className = 'c-field__label';
    payerLabel.textContent = 'Người thanh toán';
    const payerGrid = document.createElement('div');
    payerGrid.className = 'p-piggy-choice-grid';

    const pMe = document.createElement('button');
    pMe.type = 'button';
    pMe.className = 'p-piggy-choice';
    pMe.setAttribute('aria-pressed', 'true');
    pMe.textContent = myName;

    const pPartner = document.createElement('button');
    pPartner.type = 'button';
    pPartner.className = 'p-piggy-choice';
    pPartner.setAttribute('aria-pressed', 'false');
    pPartner.textContent = partnerName;

    pMe.addEventListener('click', () => {
      payer = 'me';
      pMe.setAttribute('aria-pressed', 'true');
      pPartner.setAttribute('aria-pressed', 'false');
    });
    pPartner.addEventListener('click', () => {
      payer = 'partner';
      pMe.setAttribute('aria-pressed', 'false');
      pPartner.setAttribute('aria-pressed', 'true');
    });
    payerGrid.append(pMe, pPartner);

    const submitCtrl = createButton({
      label: 'Lưu vào Sổ đi chơi',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    form.append(
      venueLabel,
      venueChips,
      titleLabel,
      titleInput,
      amtLabel,
      amtInput,
      modeLabel,
      modeGrid,
      payerLabel,
      payerGrid,
      submitCtrl.element,
    );
    const sheet = openSheet({ title: 'Ghi buổi hẹn mới', content: form });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = titleInput.value.trim();
      const amount = Number.parseInt(amtInput.value, 10);
      if (!title || !Number.isFinite(amount) || amount < 1000) {
        showToast('Nhập tên buổi hẹn và số tiền từ 1.000 ₫ nhé', 'error');
        return;
      }
      submitCtrl.setLoading(true, 'Đang lưu...');
      try {
        await createPiggyExpense({
          title,
          amount,
          mode,
          payer,
          venueId: selectedVenue?.id ?? null,
          venueName: selectedVenue?.name ?? null,
        });
        triggerHaptic('confirm');
        const actor = payer === 'me' ? myName : partnerName;
        setCelebrate(
          mode === 'treat'
            ? `Đã lưu buổi ${actor} khao "${title}" (${formatVnd(amount)})!`
            : `Đã ghi khoản góp đôi "${title}" (${formatVnd(amount)})!`,
        );
        activeTab = 'dates';
        sheet.close();
        await reload();
      } catch (err) {
        submitCtrl.setLoading(false);
        showToast((err as Error).message || 'Không lưu được buổi hẹn', 'error');
      }
    });
  }

  async function reload(): Promise<void> {
    loading = data === null;
    loadError = null;
    if (loading) renderView();
    try {
      data = await getPiggyBank();
      pendingMomo = readPendingMomoTransfer();
      loading = false;
      renderView();
    } catch (err) {
      loading = false;
      loadError = (err as Error).message || 'Không tải được dữ liệu ống heo';
      renderView();
    }
  }

  const onRealtime = (event: Event): void => {
    const detail = (event as CustomEvent<RealtimeEventData>).detail;
    if (detail?.type === 'piggy.updated') {
      void reload();
    }
  };
  const onFocus = (): void => syncPendingMomo();
  const onVisibilityChange = (): void => {
    if (!document.hidden) syncPendingMomo();
  };

  window.addEventListener('lovecheck:realtime-event', onRealtime);
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibilityChange);

  renderView();
  void reload();

  return {
    element: page,
    activate: () => {
      if (celebrateMsg) setCelebrate(null);
      syncPendingMomo();
      void reload();
    },
    destroy: () => {
      window.removeEventListener('lovecheck:realtime-event', onRealtime);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    },
  };
}
