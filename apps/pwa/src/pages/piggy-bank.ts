import '../styles/20-pages/piggy-bank.css';
import '../styles/20-pages/piggy-bank-vietqr.css';
import type { RealtimeEventData } from '../api/events';
import {
  DEFAULT_PIGGY_SETTINGS,
  addPiggyContribution,
  createPiggyExpense,
  deletePiggyContribution,
  deletePiggyExpense,
  deletePiggyJar,
  getPiggyBank,
  updatePiggyContribution,
  type PiggyBankResponse,
  type PiggyBankSettingsDto,
  type PiggyContributionSource,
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
  clearPendingBankTransfer,
  findBankOption,
  readPendingBankTransfer,
  type PendingBankTransfer,
} from '../utils/vietqr';
import {
  formatVnd,
  openBankSettingsSheet,
  openJarEditorSheet,
  openTopupVietQrSheet,
  resolveEffectiveBankAccount,
} from './piggy-bank-sheets';

function formatExpenseDate(iso: string): string {
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function sourceTagLabel(source: PiggyContributionSource | undefined): { text: string; auto: boolean } | null {
  if (source === 'webhook') return { text: 'Webhook', auto: true };
  if (source === 'android_noti') return { text: 'Tự động', auto: true };
  if (source === 'vietqr') return { text: 'VietQR', auto: false };
  if (source === 'momo') return { text: 'MoMo', auto: false };
  return null;
}

const QUICK_VENUES: ReadonlyArray<{ id: string; name: string; label: string }> = [
  { id: 'phe-la', name: 'Phê La', label: '🧋 Phê La' },
  { id: 'cgv', name: 'CGV Cinemas', label: '🎬 CGV' },
  { id: 'haidilao', name: 'Haidilao', label: '🍲 Haidilao' },
  { id: 'pizza-4ps', name: "Pizza 4P's", label: "🍕 Pizza 4P's" },
];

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
      if (topJar.targetAmount !== null) {
        subEl.textContent = `${formatVnd(topJar.totalSaved)} / ${formatVnd(topJar.targetAmount)}`;
        badge.textContent = topJar.isCompleted ? 'Đủ 100%' : `${topJar.percent ?? 0}%`;
      } else {
        subEl.textContent = `Đã góp ${formatVnd(topJar.totalSaved)} · Góp tự do`;
        badge.textContent = 'VietQR';
      }
    } else if (data && data.summary.expenseCount > 0) {
      titleEl.textContent = 'Ống heo & Quỹ hẹn hò';
      subEl.textContent = `${data.summary.expenseCount} buổi hẹn đã ghi · Tạo ống heo VietQR`;
      badge.textContent = 'Mở';
    } else {
      titleEl.textContent = 'Ống heo & Quỹ hẹn hò';
      subEl.textContent = 'Góp quỹ nhanh bằng VietQR & ghi buổi hẹn';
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
  let pendingTransfer: PendingBankTransfer | null = readPendingBankTransfer();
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

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'c-icon-btn';
  settingsBtn.setAttribute('aria-label', 'Cài đặt tài khoản nhận quỹ và tự động cộng');
  settingsBtn.innerHTML = iconMarkup('settings', { size: 20 });
  settingsBtn.addEventListener('click', () => openSettings('account'));

  const addJarBtn = createButton({
    label: '+ Ống mới',
    variant: 'primary',
    size: 'sm',
    pill: true,
    onClick: () => void openJarEditorSheet({ onSaved: reload }),
  });

  header.append(backBtn, heading, settingsBtn, addJarBtn.element);

  const celebrateEl = document.createElement('div');
  celebrateEl.className = 'p-piggy-celebrate';
  celebrateEl.hidden = true;

  const body = document.createElement('main');
  body.className = 'p-piggy-body';

  page.append(header, celebrateEl, body);

  function getSettings(): PiggyBankSettingsDto {
    return data?.settings ?? DEFAULT_PIGGY_SETTINGS;
  }

  function setCelebrate(msg: string | null): void {
    celebrateMsg = msg;
    if (msg) {
      celebrateEl.textContent = `🎉 ${msg}`;
      celebrateEl.hidden = false;
    } else {
      celebrateEl.hidden = true;
    }
  }

  function openSettings(initialTab: 'account' | 'webhook' | 'android' = 'account'): void {
    openBankSettingsSheet({
      settings: getSettings(),
      jars: data?.jars ?? [],
      syncEvents: data?.recentSyncEvents ?? [],
      myName,
      partnerName,
      initialTab,
      onUpdated: reload,
    });
  }

  function syncPendingTransfer(): void {
    const next = readPendingBankTransfer();
    const changed = JSON.stringify(next) !== JSON.stringify(pendingTransfer);
    pendingTransfer = next;
    if (changed && !loading && data) renderView();
  }

  function renderBankStrip(settings: PiggyBankSettingsDto): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'p-piggy-bank-strip';
    btn.setAttribute('aria-label', 'Mở cài đặt tài khoản ngân hàng nhận quỹ và tự động cộng');
    btn.addEventListener('click', () => openSettings('account'));

    const lead = document.createElement('span');
    lead.className = 'p-piggy-bank-strip__lead';

    const mono = document.createElement('span');
    mono.className = 'p-bank-mono';
    const bankMeta = findBankOption(settings.bankAccount?.bankBin);
    if (settings.bankAccount) {
      mono.style.setProperty('--bank-accent', bankMeta?.accent || '#e11d5d');
      mono.textContent = settings.bankAccount.bankCode.slice(0, 4);
    } else {
      mono.textContent = 'QR';
    }

    const copy = document.createElement('span');
    copy.className = 'p-piggy-bank-strip__copy';
    const title = document.createElement('strong');
    title.className = 'p-piggy-bank-strip__title';
    const sub = document.createElement('span');
    sub.className = 'p-piggy-bank-strip__sub';

    if (settings.bankAccount) {
      title.textContent = `${settings.bankAccount.bankName} · ${settings.bankAccount.accountNumber}`;
      sub.textContent = settings.bankAccount.accountName
        ? `${settings.bankAccount.accountName} · Tiền tố ${settings.transferPrefix}`
        : `Tài khoản nhận quỹ chung · Tiền tố ${settings.transferPrefix}`;
    } else {
      title.textContent = 'Gắn tài khoản ngân hàng (VietQR)';
      sub.textContent = 'Nhập tiền mở app bank nhanh & tự động cộng quỹ heo';
    }

    copy.append(title, sub);
    lead.append(mono, copy);

    const badges = document.createElement('span');
    badges.className = 'p-piggy-bank-strip__badges';
    if (settings.webhookEnabled || settings.androidNotiEnabled) {
      const livePill = document.createElement('span');
      livePill.className = 'p-sync-pill p-sync-pill--live';
      livePill.textContent =
        settings.webhookEnabled && settings.androidNotiEnabled
          ? 'Auto: Webhook + Noti'
          : settings.webhookEnabled
            ? 'Auto: Webhook'
            : 'Auto: Noti';
      badges.appendChild(livePill);
    } else {
      const pill = document.createElement('span');
      pill.className = 'p-sync-pill';
      pill.textContent = settings.bankAccount ? 'VietQR' : 'Cài đặt';
      badges.appendChild(pill);
    }

    btn.append(lead, badges);
    return btn;
  }

  function renderPendingTransferBanner(jars: PiggyJarDto[]): HTMLElement | null {
    if (!pendingTransfer) return null;
    const match = jars.find((j) => j.id === pendingTransfer?.jarId);
    if (!match) return null;

    // If the auto-synced contribution already landed in the jar, auto-resolve the banner!
    if (match.recentContributions.some((c) => c.transferRef === pendingTransfer?.transferRef)) {
      const resolved = pendingTransfer;
      clearPendingBankTransfer();
      pendingTransfer = null;
      setCelebrate(`Đã tự động nhận +${formatVnd(resolved.amount)} vào "${resolved.jarTitle}"!`);
      return null;
    }

    const current = pendingTransfer;
    const banner = document.createElement('section');
    banner.className = 'p-piggy-pending-transfer';

    const head = document.createElement('div');
    head.className = 'p-piggy-pending-transfer__head';
    if (current.autoSyncActive) {
      const dot = document.createElement('span');
      dot.className = 'p-piggy-pulse-dot';
      dot.setAttribute('aria-hidden', 'true');
      head.appendChild(dot);
    }
    const titleSpan = document.createElement('span');
    titleSpan.textContent = current.autoSyncActive
      ? `Đang chờ ngân hàng báo về +${formatVnd(current.amount)} cho "${current.jarTitle}"...`
      : `Vừa chuyển ${formatVnd(current.amount)} qua ${current.bankName} cho "${current.jarTitle}"?`;
    head.appendChild(titleSpan);

    const sub = document.createElement('p');
    sub.className = 'p-piggy-pending-transfer__sub';
    sub.textContent = current.autoSyncActive
      ? `Mã đối chiếu: ${current.memo}. Quỹ sẽ tự cập nhật ngay khi Webhook / Noti về (bấm Ghi tay bên dưới cũng không bị cộng đúp).`
      : `Mã đối chiếu: ${current.memo}. Bấm Xác nhận để cộng ngay vào ống heo ảo.`;

    const actions = document.createElement('div');
    actions.className = 'p-piggy-pending-transfer__actions';

    const confirmCtrl = createButton({
      label: current.autoSyncActive ? 'Ghi tay ngay' : '✓ Xác nhận đã góp',
      variant: current.autoSyncActive ? 'secondary' : 'primary',
      size: 'sm',
      pill: true,
      onClick: async () => {
        confirmCtrl.setLoading(true, 'Đang ghi nhận...');
        try {
          const updated = await addPiggyContribution(current.jarId, {
            amount: current.amount,
            contributor: current.contributor,
            note: current.note,
            source: 'vietqr',
            transferRef: current.transferRef,
          });
          clearPendingBankTransfer();
          pendingTransfer = null;
          triggerHaptic('confirm');
          setCelebrate(
            updated.isCompleted
              ? `"${updated.title}" đã cán mốc 100% quỹ (${formatVnd(updated.totalSaved)})!`
              : `Đã ghi nhận +${formatVnd(current.amount)} vào "${updated.title}"!`,
          );
          await reload();
        } catch (err) {
          confirmCtrl.setLoading(false);
          showToast((err as Error).message || 'Không ghi nhận được giao dịch', 'error');
        }
      },
    });

    const dismissCtrl = createButton({
      label: 'Bỏ qua',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: () => {
        clearPendingBankTransfer();
        pendingTransfer = null;
        renderView();
      },
    });

    actions.append(confirmCtrl.element, dismissCtrl.element);
    banner.append(head, sub, actions);
    return banner;
  }

  function renderView(): void {
    body.replaceChildren();
    if (loading) {
      body.append(
        createSkeleton({ height: '164px' }),
        createSkeleton({ height: '64px' }),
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
    const settings = getSettings();

    const pendingBanner = renderPendingTransferBanner(jars);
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
        <span>${summary.jarCount} ống heo</span>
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
    quickTopup.textContent = activeJar ? '+ Bỏ ống nhanh' : '+ Tạo ống heo';
    quickTopup.addEventListener('click', () => {
      if (activeJar) openTopup(activeJar);
      else void openJarEditorSheet({ onSaved: reload });
    });

    const quickDate = document.createElement('button');
    quickDate.type = 'button';
    quickDate.className = 'p-piggy-hero-btn';
    quickDate.textContent = '+ Ghi buổi hẹn';
    quickDate.addEventListener('click', () => openAddExpenseSheet());

    heroActions.append(quickTopup, quickDate);
    hero.appendChild(heroActions);
    body.appendChild(hero);

    // 2. Thẻ Tài khoản nhận quỹ thật & Tự động cộng
    body.appendChild(renderBankStrip(settings));

    // 3. Thanh 2 tab trượt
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

    // 4. Nội dung từng tab
    if (activeTab === 'jars') {
      if (jars.length === 0) {
        body.appendChild(
          createEmptyState({
            illustration: 'journey',
            title: 'Chưa có ống heo chung nào',
            description: 'Tạo ống góp tự do hoặc đặt mục tiêu chuyến đi, sau đó góp nhanh bằng VietQR và tự động cộng khi tiền về tài khoản thật.',
            action: { label: '+ Tạo ống heo đầu tiên', onClick: () => void openJarEditorSheet({ onSaved: reload }) },
          }),
        );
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
        if (jar.targetAmount === null) {
          pctPill.className = 'p-jar-pct is-open';
          pctPill.textContent = 'Góp tự do';
        } else {
          pctPill.className = `p-jar-pct${jar.isCompleted ? ' is-done' : ''}`;
          pctPill.textContent = jar.isCompleted ? '✓ 100%' : `${jar.percent ?? 0}%`;
        }
        head.append(lead, pctPill);

        const track = document.createElement('div');
        track.className = 'p-jar-progress';
        if (jar.targetAmount !== null) {
          track.setAttribute('role', 'progressbar');
          track.setAttribute('aria-label', `Tiến độ ${jar.title}`);
          track.setAttribute('aria-valuemin', '0');
          track.setAttribute('aria-valuemax', '100');
          track.setAttribute('aria-valuenow', String(jar.percent ?? 0));
          const fill = document.createElement('div');
          fill.className = `p-jar-progress__fill${jar.isCompleted ? ' is-done' : ''}`;
          fill.style.width = `${jar.percent ?? 0}%`;
          track.appendChild(fill);
        } else {
          const jarMyPct = jar.totalSaved > 0 ? Math.round((jar.mySaved / jar.totalSaved) * 100) : 50;
          const meBar = document.createElement('div');
          meBar.className = 'p-jar-progress__me';
          meBar.style.width = `${jarMyPct}%`;
          const partnerBar = document.createElement('div');
          partnerBar.className = 'p-jar-progress__partner';
          track.append(meBar, partnerBar);
        }

        const amounts = document.createElement('div');
        amounts.className = 'p-jar-amounts';
        const savedStrong = document.createElement('strong');
        savedStrong.textContent = formatVnd(jar.totalSaved);
        const targetSpan = document.createElement('span');
        targetSpan.textContent =
          jar.targetAmount !== null ? `Mục tiêu ${formatVnd(jar.targetAmount)}` : 'Không giới hạn mục tiêu';
        amounts.append(savedStrong, targetSpan);

        card.append(head, track, amounts);

        // Compact VietQR code / bank override row
        const effBank = resolveEffectiveBankAccount(jar, settings);
        const codeRow = document.createElement('div');
        codeRow.className = 'p-jar-code-row';
        const codeText = document.createElement('span');
        codeText.innerHTML = `Mã CK: <code>${settings.transferPrefix} ${jar.jarCode}</code>`;
        const bankHint = document.createElement('span');
        bankHint.textContent = jar.bankAccountOverride
          ? `TK riêng: ${jar.bankAccountOverride.bankCode} · ${jar.bankAccountOverride.accountNumber.slice(-4)}`
          : effBank
            ? `${effBank.bankName} · VietQR sẵn sàng`
            : 'Chưa gắn TK ngân hàng';
        codeRow.append(codeText, bankHint);
        card.appendChild(codeRow);

        const footer = document.createElement('div');
        footer.className = 'p-jar-footer';
        const lastNote = document.createElement('span');
        lastNote.className = 'p-jar-footer__note';
        if (jar.lastContribution) {
          const lc = jar.lastContribution;
          const badge = sourceTagLabel(lc.source);
          const prefix = badge ? `${badge.text} · ` : '';
          lastNote.textContent = lc.note
            ? `${prefix}${lc.contributorName}: "${lc.note}" (+${formatVnd(lc.amount)})`
            : `${prefix}${lc.contributorName} góp +${formatVnd(lc.amount)}`;
        } else {
          lastNote.textContent = 'Chưa có lượt góp nào — mở hàng ngay nhé!';
        }

        const actions = document.createElement('div');
        actions.className = 'p-jar-footer__actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'p-jar-del-btn';
        editBtn.setAttribute('aria-label', `Chỉnh sửa ống heo ${jar.title}`);
        editBtn.innerHTML = iconMarkup('edit', { size: 16 });
        editBtn.addEventListener('click', () => void openJarEditorSheet({ jar, onSaved: reload }));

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
          onClick: () => openTopup(jar),
        });

        actions.append(editBtn, delBtn, topupBtn.element);
        footer.append(lastNote, actions);
        card.appendChild(footer);

        // Lịch sử bỏ ống có nút đổi người góp & hoàn tác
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
            const srcBadge = sourceTagLabel(item.source);
            if (srcBadge) {
              const pill = document.createElement('span');
              pill.className = `p-source-tag${srcBadge.auto ? ' p-source-tag--auto' : ''}`;
              pill.textContent = srcBadge.text;
              hStrong.appendChild(pill);
            }
            hCopy.appendChild(hStrong);
            if (item.note) {
              const noteSpan = document.createElement('span');
              noteSpan.textContent = item.note;
              hCopy.appendChild(noteSpan);
            }

            const hActions = document.createElement('div');
            hActions.className = 'p-jar-history__actions';

            const nextRole: 'me' | 'partner' = item.contributorRole === 'me' ? 'partner' : 'me';
            const nextName = nextRole === 'me' ? myName : partnerName;
            const swapBtn = document.createElement('button');
            swapBtn.type = 'button';
            swapBtn.className = 'p-swap-btn';
            swapBtn.setAttribute('aria-label', `Đổi người góp sang ${nextName}`);
            swapBtn.textContent = `⇄ ${nextName}`;
            swapBtn.addEventListener('click', async () => {
              try {
                await updatePiggyContribution(jar.id, item.id, { contributor: nextRole });
                showToast(`Đã đổi người góp sang ${nextName}`, 'info');
                await reload();
              } catch (err) {
                showToast((err as Error).message || 'Không đổi được người góp', 'error');
              }
            });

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

            hActions.append(swapBtn, undoBtn);
            hRow.append(hCopy, hActions);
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

  function openTopup(jar: PiggyJarDto): void {
    openTopupVietQrSheet({
      jar,
      settings: getSettings(),
      myName,
      partnerName,
      onPendingCreated: (transfer) => {
        pendingTransfer = transfer;
        renderView();
      },
      onOpenBankSettings: () => openSettings('account'),
      onSuccess: async (msg) => {
        pendingTransfer = null;
        setCelebrate(msg);
        await reload();
      },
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
    } catch (err) {
      loadError = (err as Error).message || 'Lỗi tải dữ liệu';
    } finally {
      loading = false;
      renderView();
    }
  }

  const onRealtime = (event: Event): void => {
    const detail = (event as CustomEvent<RealtimeEventData & { autoSynced?: boolean; amount?: number; transferRef?: string; jarId?: string }>).detail;
    if (detail?.type !== 'piggy.updated') return;

    if (
      pendingTransfer &&
      detail.autoSynced &&
      ((detail.transferRef && detail.transferRef === pendingTransfer.transferRef) ||
        (detail.jarId === pendingTransfer.jarId && detail.amount === pendingTransfer.amount))
    ) {
      const resolved = pendingTransfer;
      clearPendingBankTransfer();
      pendingTransfer = null;
      triggerHaptic('confirm');
      setCelebrate(`Đã tự động nhận +${formatVnd(resolved.amount)} từ ngân hàng vào "${resolved.jarTitle}"!`);
    }
    void reload();
  };
  const onFocusOrVisible = (): void => {
    if (document.visibilityState === 'hidden') return;
    syncPendingTransfer();
    if (pendingTransfer?.autoSyncActive) void reload();
  };

  window.addEventListener('lovecheck:realtime-event', onRealtime);
  window.addEventListener('focus', onFocusOrVisible);
  document.addEventListener('visibilitychange', onFocusOrVisible);
  void reload();

  return {
    element: page,
    activate: () => {
      if (celebrateMsg) setCelebrate(celebrateMsg);
      syncPendingTransfer();
    },
    destroy: () => {
      window.removeEventListener('lovecheck:realtime-event', onRealtime);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    },
  };
}
