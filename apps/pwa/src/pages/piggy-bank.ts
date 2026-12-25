import '../styles/20-pages/piggy-bank.css';
import { listCountdowns } from '../api/countdowns';
import type { RealtimeEventData } from '../api/events';
import {
  addPiggyContribution,
  createPiggyExpense,
  createPiggyJar,
  deletePiggyExpense,
  deletePiggyJar,
  getPiggyBank,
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
      subEl.textContent = 'Cùng góp quỹ chuyến đi & ghi nhanh buổi hẹn';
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

    const quickTopup = document.createElement('button');
    quickTopup.type = 'button';
    quickTopup.className = 'p-piggy-hero-btn p-piggy-hero-btn--solid';
    quickTopup.textContent = jars.length > 0 ? '+ Bỏ ống' : '+ Tạo ống heo';
    quickTopup.addEventListener('click', () => {
      if (jars.length > 0) openTopupSheet(jars[0]!);
      else void openCreateJarSheet();
    });

    const quickDate = document.createElement('button');
    quickDate.type = 'button';
    quickDate.className = 'p-piggy-hero-btn';
    quickDate.textContent = '+ Ghi buổi hẹn';
    quickDate.addEventListener('click', () => openAddExpenseSheet());

    heroActions.append(quickTopup, quickDate);
    hero.appendChild(heroActions);
    body.appendChild(hero);

    // 2. Thanh 2 tab trượt chuẩn của app (tự dùng kính ở Liquid Glass)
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
            description: 'Tạo ống heo cho chuyến đi sắp tới để hai đứa cùng nhau góp quỹ từng chút một nhé!',
            action: { label: '+ Tạo ống heo đầu tiên', onClick: () => void openCreateJarSheet() },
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

        const footer = document.createElement('div');
        footer.className = 'p-jar-footer';
        const lastNote = document.createElement('span');
        lastNote.className = 'p-jar-footer__note';
        if (jar.lastContribution) {
          const lc = jar.lastContribution;
          lastNote.textContent = lc.note
            ? `${lc.contributorName}: "${lc.note}" (+${formatVnd(lc.amount)})`
            : `${lc.contributorName} bỏ ống +${formatVnd(lc.amount)}`;
        } else {
          lastNote.textContent = 'Chưa có lượt bỏ ống nào — mở hàng ngay nhé!';
        }

        const actions = document.createElement('div');
        actions.className = 'p-jar-footer__actions';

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

        actions.append(delBtn, topupBtn.element);
        footer.append(lastNote, actions);
        card.append(head, track, amounts, footer);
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
      tag.textContent =
        ex.mode === 'treat' ? `${ex.payerName} khao ♥` : `Góp đôi · ${ex.payerName} ứng`;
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

    const submitCtrl = createButton({
      label: '🐷 Thả vào ống heo',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    form.append(chips, amtLabel, amtInput, whoLabel, whoGrid, noteLabel, noteInput, submitCtrl.element);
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
        });
        triggerHaptic('confirm');
        const actor = contributor === 'me' ? myName : partnerName;
        setCelebrate(
          updated.isCompleted
            ? `"${updated.title}" đã cán mốc 100% quỹ (${formatVnd(updated.totalSaved)})!`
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
    targetInput.className = 'c-input';
    targetInput.min = '10000';
    targetInput.step = '50000';
    targetInput.required = true;
    targetInput.value = '3000000';

    let chosenEmoji = '🐷';
    let linkedCountdownId: string | null = null;

    const emojiChoices = ['🐷', '🌲', '🏝️', '🕯️', '🎫', '📸'];
    const emojiRow = document.createElement('div');
    emojiRow.className = 'p-piggy-chips';
    emojiChoices.forEach((em) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `p-piggy-chip${em === chosenEmoji ? ' is-active' : ''}`;
      btn.textContent = em;
      btn.setAttribute('aria-label', `Chọn biểu tượng ${em}`);
      btn.addEventListener('click', () => {
        chosenEmoji = em;
        emojiRow.querySelectorAll('.p-piggy-chip').forEach((c) => c.classList.remove('is-active'));
        btn.classList.add('is-active');
      });
      emojiRow.appendChild(btn);
    });

    const submitCtrl = createButton({
      label: '+ Tạo ống heo chung',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    form.append(sugWrap, titleLabel, titleInput, targetLabel, targetInput, emojiRow, submitCtrl.element);
    const sheet = openSheet({ title: 'Tạo ống heo chuyến đi mới', content: form });

    // Load upcoming countdowns as 1-tap suggestions
    void listCountdowns()
      .then((res) => {
        const upcoming = res.countdowns.filter((c) => !c.isPast).slice(0, 3);
        upcoming.forEach((cd) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'p-piggy-chip';
          chip.textContent = `${cd.iconEmoji || '🗓️'} ${cd.title}`;
          chip.addEventListener('click', () => {
            titleInput.value = cd.title;
            chosenEmoji = cd.iconEmoji || '🐷';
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
      submitCtrl.setLoading(true, 'Đang tạo...');
      try {
        await createPiggyJar({ title, emoji: chosenEmoji, targetAmount, countdownId: linkedCountdownId });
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
  window.addEventListener('lovecheck:realtime-event', onRealtime);

  renderView();
  void reload();

  return {
    element: page,
    activate: () => {
      if (celebrateMsg) setCelebrate(null);
      void reload();
    },
    destroy: () => {
      window.removeEventListener('lovecheck:realtime-event', onRealtime);
    },
  };
}
