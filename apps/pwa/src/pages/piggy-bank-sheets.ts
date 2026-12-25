import { listCountdowns } from '../api/countdowns';
import {
  addPiggyContribution,
  createPiggyJar,
  rotatePiggyWebhook,
  testPiggyAutoSync,
  updatePiggyJar,
  updatePiggySettings,
  type PiggyBankAccountDto,
  type PiggyBankSettingsDto,
  type PiggyJarDto,
  type PiggySyncEventDto,
} from '../api/piggy-bank';
import { showToast } from '../components/toast';
import { createSegmentedControl } from '../ui/forms';
import { triggerHaptic } from '../ui/haptics';
import { openSheet } from '../ui/overlays';
import { createButton } from '../ui/primitives';
import {
  ANDROID_BANK_NOTI_APPS,
  VIETNAM_BANKS,
  VIETQR_BANK_APPS,
  buildPiggyTransferMemo,
  buildVietQrCardDataUrl,
  buildVietQrDeeplink,
  buildVietQrPayload,
  clearPendingBankTransfer,
  findBankAppOption,
  findBankOption,
  getPreferredBankAppId,
  openBankTransferLink,
  renderVietQrSvg,
  savePendingBankTransfer,
  savePreferredBankAppId,
  stripVietnameseAccents,
  type PendingBankTransfer,
} from '../utils/vietqr';

export interface NativeBankNotiStatus {
  supported: boolean;
  permissionGranted: boolean;
  enabled: boolean;
  selectedPackages: string[];
  prefix: string;
  strictPrefix: boolean;
  lastSyncedAt?: number | null;
  lastError?: string | null;
}

interface AndroidBankNotiBridge {
  getBankNotiStatus?: () => string;
  openNotificationListenerSettings?: () => void;
  configureBankNoti?: (configJson: string) => boolean;
  testParseBankNoti?: (packageName: string, title: string, text: string) => string;
}

function getAndroidBankBridge(): AndroidBankNotiBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { LoveCheckAndroid?: AndroidBankNotiBridge }).LoveCheckAndroid;
  return bridge && typeof bridge.getBankNotiStatus === 'function' ? bridge : null;
}

export function readNativeBankNotiStatus(): NativeBankNotiStatus | null {
  const bridge = getAndroidBankBridge();
  if (!bridge?.getBankNotiStatus) return null;
  try {
    const raw = bridge.getBankNotiStatus();
    const parsed = JSON.parse(raw) as Partial<NativeBankNotiStatus>;
    return {
      supported: parsed.supported !== false,
      permissionGranted: Boolean(parsed.permissionGranted),
      enabled: Boolean(parsed.enabled),
      selectedPackages: Array.isArray(parsed.selectedPackages) ? parsed.selectedPackages.map(String) : [],
      prefix: typeof parsed.prefix === 'string' && parsed.prefix ? parsed.prefix : 'HEO',
      strictPrefix: parsed.strictPrefix !== false,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
    };
  } catch {
    return null;
  }
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
}

export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard unavailable
  }
  return false;
}

export function resolveEffectiveBankAccount(
  jar: PiggyJarDto,
  settings: PiggyBankSettingsDto,
): PiggyBankAccountDto | null {
  return jar.bankAccountOverride ?? settings.bankAccount ?? null;
}

const TARGET_PRESETS = [1_000_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000];
const JAR_EMOJIS = ['🐷', '🌲', '🏝️', '🕯️', '🎫', '💍'];

function attachAmountPreview(input: HTMLInputElement): HTMLParagraphElement {
  const preview = document.createElement('p');
  preview.className = 'p-piggy-amt-preview';
  const sync = (): void => {
    const val = Number.parseInt(input.value, 10);
    preview.textContent = Number.isFinite(val) && val > 0 ? `= ${formatVnd(val)}` : '';
  };
  input.addEventListener('input', sync);
  sync();
  return preview;
}

function createBankPickerField(initial: PiggyBankAccountDto | null): {
  wrapper: HTMLDivElement;
  getAccount: () => PiggyBankAccountDto | null;
  validate: () => { ok: boolean; error?: string; account: PiggyBankAccountDto | null };
} {
  const wrapper = document.createElement('div');
  wrapper.className = 'p-piggy-form';

  let selectedBin = initial?.bankBin || '';
  let selectedCode = initial?.bankCode || '';
  let selectedName = initial?.bankName || '';

  const searchLabel = document.createElement('label');
  searchLabel.className = 'c-field__label';
  searchLabel.textContent = 'Chọn ngân hàng nhận quỹ (VietQR)';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'c-input';
  searchInput.placeholder = 'Tìm nhanh: MB, Vietcombank, Techcombank, Timo...';

  const list = document.createElement('div');
  list.className = 'p-bank-picker-list';

  const renderBanks = (query: string): void => {
    list.replaceChildren();
    const q = stripVietnameseAccents(query).toLowerCase().trim();
    const filtered = q
      ? VIETNAM_BANKS.filter((b) =>
          `${b.code} ${b.shortName} ${stripVietnameseAccents(b.name)} ${b.bin}`.toLowerCase().includes(q),
        )
      : VIETNAM_BANKS;

    for (const bank of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `p-bank-option${bank.bin === selectedBin ? ' is-active' : ''}`;
      btn.dataset.bankBin = bank.bin;

      const mono = document.createElement('span');
      mono.className = 'p-bank-mono p-bank-mono--sm';
      mono.style.setProperty('--bank-accent', bank.accent);
      mono.textContent = bank.code.slice(0, 4);

      const label = document.createElement('span');
      label.textContent = bank.shortName;

      btn.append(mono, label);
      btn.addEventListener('click', () => {
        selectedBin = bank.bin;
        selectedCode = bank.code;
        selectedName = bank.shortName;
        triggerHaptic('select');
        renderBanks(searchInput.value);
      });
      list.appendChild(btn);
    }
  };

  searchInput.addEventListener('input', () => renderBanks(searchInput.value));
  renderBanks('');

  const accLabel = document.createElement('label');
  accLabel.className = 'c-field__label';
  accLabel.textContent = 'Số tài khoản ngân hàng';
  const accInput = document.createElement('input');
  accInput.type = 'text';
  accInput.inputMode = 'text';
  accInput.className = 'c-input';
  accInput.maxLength = 25;
  accInput.placeholder = 'VD: 0987654321';
  accInput.value = initial?.accountNumber || '';

  const ownerLabel = document.createElement('label');
  ownerLabel.className = 'c-field__label';
  ownerLabel.textContent = 'Tên chủ tài khoản (không dấu, tuỳ chọn)';
  const ownerInput = document.createElement('input');
  ownerInput.type = 'text';
  ownerInput.className = 'c-input';
  ownerInput.maxLength = 80;
  ownerInput.placeholder = 'VD: NGUYEN VAN A';
  ownerInput.value = initial?.accountName || '';

  wrapper.append(searchLabel, searchInput, list, accLabel, accInput, ownerLabel, ownerInput);

  const getAccount = (): PiggyBankAccountDto | null => {
    const acc = accInput.value.trim().replace(/[\s.-]+/g, '');
    if (!acc && !selectedBin) return null;
    return {
      bankBin: selectedBin,
      bankCode: selectedCode,
      bankName: selectedName || selectedCode,
      accountNumber: acc,
      accountName: stripVietnameseAccents(ownerInput.value).toUpperCase().trim(),
    };
  };

  const validate = (): { ok: boolean; error?: string; account: PiggyBankAccountDto | null } => {
    const acc = accInput.value.trim().replace(/[\s.-]+/g, '');
    if (!acc) {
      return { ok: true, account: null };
    }
    if (!selectedBin || !selectedCode) {
      return { ok: false, error: 'Chọn ngân hàng nhận quỹ trước nhé', account: null };
    }
    if (acc.length < 4 || acc.length > 25) {
      return { ok: false, error: 'Số tài khoản cần từ 4 đến 25 ký tự', account: null };
    }
    return { ok: true, account: getAccount() };
  };

  return { wrapper, getAccount, validate };
}

/**
 * 2-step compact Top-up Sheet:
 * Step 1: Enter quick amount + contributor + note -> Continue
 * Step 2: 1-tap Open Banking App (dl.vietqr.io/pay, remembers user's bank app) + offline VietQR + Download/Copy
 */
export function openTopupVietQrSheet(options: {
  jar: PiggyJarDto;
  settings: PiggyBankSettingsDto;
  myName: string;
  partnerName: string;
  onPendingCreated: (transfer: PendingBankTransfer) => void;
  onOpenBankSettings: () => void;
  onSuccess: (celebrateText: string) => Promise<void>;
}): void {
  const { jar, settings, myName, partnerName } = options;
  const effectiveBank = resolveEffectiveBankAccount(jar, settings);
  const autoSyncActive = settings.webhookEnabled || settings.androidNotiEnabled;

  const container = document.createElement('div');
  container.className = 'p-piggy-form';

  let amount = 200_000;
  let contributor: 'me' | 'partner' = 'me';
  let noteText = '';
  let preferredAppId = getPreferredBankAppId();
  let appGridOpen = false;
  let currentMemo = '';
  let currentRef = '';

  const sheet = openSheet({ title: `Bỏ ống: ${jar.title}`, content: container });

  async function saveContributionNow(source: 'manual' | 'vietqr', transferRef: string | null): Promise<void> {
    const updated = await addPiggyContribution(jar.id, {
      amount,
      contributor,
      note: noteText.trim() || null,
      source,
      transferRef,
    });
    clearPendingBankTransfer();
    triggerHaptic('confirm');
    const actor = contributor === 'me' ? myName : partnerName;
    const msg = updated.isCompleted
      ? `"${updated.title}" đã cán mốc 100% quỹ (${formatVnd(updated.totalSaved)})!`
      : source === 'vietqr'
        ? `${actor} vừa chuyển khoản +${formatVnd(amount)} vào "${updated.title}"!`
        : `${actor} vừa bỏ ống +${formatVnd(amount)} vào "${updated.title}"!`;
    sheet.close();
    await options.onSuccess(msg);
  }

  function renderStep1(): void {
    container.replaceChildren();
    const form = document.createElement('form');
    form.className = 'p-piggy-form';

    const remaining = jar.targetAmount !== null ? Math.max(0, jar.targetAmount - jar.totalSaved) : 0;
    const presets = [50_000, 100_000, 200_000, 500_000];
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
    amtInput.value = String(amount);

    presets.forEach((val) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `p-piggy-chip${val === amount ? ' is-active' : ''}`;
      chip.textContent =
        val === remaining && remaining > 0 ? `+${formatVnd(val)} (Đủ 100%)` : `+${formatVnd(val)}`;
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
    amtLabel.textContent = 'Nhập nhanh số tiền góp (₫)';
    const amtPreview = attachAmountPreview(amtInput);

    const whoLabel = document.createElement('span');
    whoLabel.className = 'c-field__label';
    whoLabel.textContent = 'Ai đang góp?';
    const whoGrid = document.createElement('div');
    whoGrid.className = 'p-piggy-choice-grid';

    const meBtn = document.createElement('button');
    meBtn.type = 'button';
    meBtn.className = 'p-piggy-choice';
    meBtn.setAttribute('aria-pressed', String(contributor === 'me'));
    meBtn.textContent = myName;

    const partnerBtn = document.createElement('button');
    partnerBtn.type = 'button';
    partnerBtn.className = 'p-piggy-choice';
    partnerBtn.setAttribute('aria-pressed', String(contributor === 'partner'));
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
    noteInput.placeholder = 'VD: Để dành đi Đà Lạt...';
    noteInput.value = noteText;

    const primaryCtrl = createButton({
      label: effectiveBank ? 'Tiếp tục chuyển khoản (VietQR) →' : '🐷 Thả vào ống heo',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    form.append(chips, amtLabel, amtInput, amtPreview, whoLabel, whoGrid, noteLabel, noteInput, primaryCtrl.element);

    if (effectiveBank) {
      const manualOnlyBtn = createButton({
        label: 'Chỉ ghi sổ tay (không mở ngân hàng)',
        variant: 'secondary',
        pill: true,
        block: true,
        onClick: async () => {
          const parsedAmt = Number.parseInt(amtInput.value, 10);
          if (!Number.isFinite(parsedAmt) || parsedAmt < 1000) {
            showToast('Nhập số tiền tối thiểu 1.000 ₫ nhé', 'error');
            return;
          }
          amount = parsedAmt;
          noteText = noteInput.value.trim();
          manualOnlyBtn.setLoading(true, 'Đang lưu...');
          try {
            await saveContributionNow('manual', null);
          } catch (err) {
            manualOnlyBtn.setLoading(false);
            showToast((err as Error).message || 'Không lưu được lượt bỏ ống', 'error');
          }
        },
      });
      form.appendChild(manualOnlyBtn.element);
    } else {
      const setupBtn = createButton({
        label: '🏦 Gắn tài khoản ngân hàng (VietQR) để mở bank nhanh',
        variant: 'secondary',
        pill: true,
        block: true,
        onClick: () => {
          sheet.close();
          options.onOpenBankSettings();
        },
      });
      form.appendChild(setupBtn.element);
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const parsedAmt = Number.parseInt(amtInput.value, 10);
      if (!Number.isFinite(parsedAmt) || parsedAmt < 1000) {
        showToast('Nhập số tiền tối thiểu 1.000 ₫ nhé', 'error');
        return;
      }
      amount = parsedAmt;
      noteText = noteInput.value.trim();

      if (effectiveBank) {
        triggerHaptic('select');
        const tag = contributor === 'partner' ? settings.partnerMemberTag : settings.myMemberTag;
        const built = buildPiggyTransferMemo({
          prefix: settings.transferPrefix,
          jarCode: jar.jarCode,
          memberTag: tag,
          note: noteText,
        });
        currentMemo = built.memo;
        currentRef = built.transferRef;
        renderStep2();
        return;
      }

      primaryCtrl.setLoading(true, 'Đang thả vào ống...');
      try {
        await saveContributionNow('manual', null);
      } catch (err) {
        primaryCtrl.setLoading(false);
        showToast((err as Error).message || 'Không lưu được lượt bỏ ống', 'error');
      }
    });

    container.appendChild(form);
  }

  function renderStep2(): void {
    if (!effectiveBank) {
      renderStep1();
      return;
    }
    container.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'p-vietqr-step';

    const topBar = document.createElement('div');
    topBar.className = 'p-vietqr-top-bar';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'p-vietqr-back';
    backBtn.textContent = '← Đổi số tiền';
    backBtn.addEventListener('click', () => renderStep1());

    const amtPill = document.createElement('span');
    amtPill.className = 'p-vietqr-amount-pill';
    amtPill.textContent = formatVnd(amount);
    topBar.append(backBtn, amtPill);

    // 1. Primary 1-tap Open Banking App via dl.vietqr.io/pay
    const launchBox = document.createElement('div');
    launchBox.className = 'p-vietqr-bank-launch';

    const chosenApp = findBankAppOption(preferredAppId) ?? VIETQR_BANK_APPS[0];
    const openBankBtn = document.createElement('button');
    openBankBtn.type = 'button';
    openBankBtn.className = 'p-vietqr-open-btn';
    openBankBtn.style.setProperty('--bank-accent', chosenApp.accent);
    openBankBtn.textContent = `Mở ${chosenApp.shortName} chuyển ${formatVnd(amount)} ↗`;
    openBankBtn.addEventListener('click', () => {
      const deeplink = buildVietQrDeeplink({
        appId: chosenApp.appId,
        bankCode: effectiveBank.bankCode,
        accountNumber: effectiveBank.accountNumber,
        accountName: effectiveBank.accountName,
        amount,
        memo: currentMemo,
      });
      const pending: PendingBankTransfer = {
        jarId: jar.id,
        jarTitle: jar.title,
        amount,
        contributor,
        note: noteText || null,
        transferRef: currentRef,
        memo: currentMemo,
        bankName: effectiveBank.bankName,
        autoSyncActive,
        openedAt: Date.now(),
      };
      savePendingBankTransfer(pending);
      options.onPendingCreated(pending);
      triggerHaptic('tap');
      openBankTransferLink(deeplink);
      showToast(
        autoSyncActive
          ? `Đã mở ${chosenApp.shortName} — chuyển xong quỹ sẽ tự động cộng nhé!`
          : `Đã mở ${chosenApp.shortName} — chuyển xong quay lại xác nhận nhé!`,
        'info',
      );
    });

    const appRow = document.createElement('div');
    appRow.className = 'p-vietqr-app-row';
    const appHint = document.createElement('span');
    appHint.textContent = `App mở nhanh: ${chosenApp.shortName}`;
    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.className = 'p-vietqr-app-switch';
    switchBtn.textContent = appGridOpen ? 'Thu gọn' : 'Đổi app ngân hàng';
    switchBtn.addEventListener('click', () => {
      appGridOpen = !appGridOpen;
      renderStep2();
    });
    appRow.append(appHint, switchBtn);

    const appGrid = document.createElement('div');
    appGrid.className = 'p-vietqr-app-grid';
    appGrid.hidden = !appGridOpen;
    for (const app of VIETQR_BANK_APPS) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = `p-vietqr-app-tile${app.appId === chosenApp.appId ? ' is-active' : ''}`;
      const mono = document.createElement('span');
      mono.className = 'p-bank-mono p-bank-mono--sm';
      mono.style.setProperty('--bank-accent', app.accent);
      mono.textContent = app.monogram.slice(0, 4);
      const name = document.createElement('span');
      name.textContent = app.shortName;
      tile.append(mono, name);
      tile.addEventListener('click', () => {
        preferredAppId = app.appId;
        savePreferredBankAppId(app.appId);
        appGridOpen = false;
        triggerHaptic('select');
        renderStep2();
      });
      appGrid.appendChild(tile);
    }

    launchBox.append(openBankBtn, appRow, appGrid);

    // 2. Offline VietQR Card + Download QR / Copy fallback
    const qrPayload = buildVietQrPayload({
      bankBin: effectiveBank.bankBin,
      accountNumber: effectiveBank.accountNumber,
      amount,
      memo: currentMemo,
    });

    const qrCard = document.createElement('div');
    qrCard.className = 'p-vietqr-card';

    const svgWrap = document.createElement('div');
    svgWrap.className = 'p-vietqr-svg';
    svgWrap.setAttribute('role', 'img');
    svgWrap.setAttribute('aria-label', `Mã VietQR chuyển ${formatVnd(amount)} tới ${effectiveBank.bankName}`);
    svgWrap.innerHTML = renderVietQrSvg(qrPayload);

    const meta = document.createElement('div');
    meta.className = 'p-vietqr-meta';
    const addMetaRow = (k: string, v: string): void => {
      const row = document.createElement('div');
      row.className = 'p-vietqr-meta-row';
      const span = document.createElement('span');
      span.textContent = k;
      const strong = document.createElement('strong');
      strong.textContent = v;
      row.append(span, strong);
      meta.appendChild(row);
    };
    addMetaRow('Ngân hàng', `${effectiveBank.bankName} (${effectiveBank.bankCode})`);
    addMetaRow('Số tài khoản', effectiveBank.accountNumber);
    if (effectiveBank.accountName) addMetaRow('Chủ tài khoản', effectiveBank.accountName);
    addMetaRow('Nội dung tự điền', currentMemo);

    const tools = document.createElement('div');
    tools.className = 'p-vietqr-tools';

    const saveQrBtn = createButton({
      label: 'Lưu ảnh QR',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: () => {
        const dataUrl = buildVietQrCardDataUrl({
          payload: qrPayload,
          bankName: effectiveBank.bankName,
          accountNumber: effectiveBank.accountNumber,
          accountName: effectiveBank.accountName,
          amount,
          memo: currentMemo,
          jarTitle: jar.title,
        });
        if (!dataUrl) {
          showToast('Không xuất được ảnh QR trên trình duyệt này', 'error');
          return;
        }
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `vietqr-${jar.jarCode.toLowerCase()}-${amount}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast('Đã lưu ảnh mã VietQR!', 'success');
      },
    });

    const copyBtn = createButton({
      label: 'Chép STK & ND',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: async () => {
        const text = `${effectiveBank.accountNumber}`;
        const ok = await copyTextSafe(text);
        showToast(ok ? `Đã chép STK ${text} · ND: ${currentMemo}` : `${text} · ${currentMemo}`, ok ? 'success' : 'info');
      },
    });

    tools.append(saveQrBtn.element, copyBtn.element);
    qrCard.append(svgWrap, meta, tools);

    // 3. Manual confirmation fallback button
    const confirmNowCtrl = createButton({
      label: autoSyncActive ? 'Ghi sổ tay ngay (không chờ tự động)' : '✓ Tôi đã chuyển — Ghi vào ống heo',
      variant: autoSyncActive ? 'secondary' : 'primary',
      pill: true,
      block: true,
      onClick: async () => {
        confirmNowCtrl.setLoading(true, 'Đang ghi nhận...');
        try {
          await saveContributionNow('vietqr', currentRef);
        } catch (err) {
          confirmNowCtrl.setLoading(false);
          showToast((err as Error).message || 'Không ghi nhận được lượt chuyển khoản', 'error');
        }
      },
    });

    wrap.append(topBar, launchBox, qrCard, confirmNowCtrl.element);
    container.appendChild(wrap);
  }

  renderStep1();
}

/**
 * Create / Edit Jar Sheet with Open-Ended ("Góp tự do") toggle, custom jarCode, and optional per-jar bank override.
 */
export async function openJarEditorSheet(options: {
  jar?: PiggyJarDto;
  onSaved: () => Promise<void>;
}): Promise<void> {
  const editing = options.jar ?? null;
  const form = document.createElement('form');
  form.className = 'p-piggy-form';

  const sugWrap = document.createElement('div');
  sugWrap.className = 'p-piggy-chips';

  const titleLabel = document.createElement('label');
  titleLabel.className = 'c-field__label';
  titleLabel.textContent = 'Tên ống heo';
  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.className = 'c-input';
  titleInput.maxLength = 80;
  titleInput.required = true;
  titleInput.placeholder = 'VD: Quỹ tiết kiệm chung, Đi Đà Lạt 3N2Đ...';
  titleInput.value = editing?.title || '';

  // Open-ended toggle ("Góp tự do — chưa đặt mục tiêu")
  let isOpenEnded = editing ? editing.targetAmount === null : true;
  const openRow = document.createElement('label');
  openRow.className = 'p-piggy-toggle-row';
  const openCopy = document.createElement('div');
  openCopy.className = 'p-piggy-toggle-copy';
  openCopy.innerHTML =
    '<strong>Góp tự do (chưa đặt mục tiêu)</strong><small>Góp bao nhiêu tuỳ ý, vẫn đặt mục tiêu sau được bất cứ lúc nào.</small>';
  const openCheck = document.createElement('input');
  openCheck.type = 'checkbox';
  openCheck.className = 'p-piggy-check';
  openCheck.checked = isOpenEnded;
  openRow.append(openCopy, openCheck);

  const targetBlock = document.createElement('div');
  targetBlock.className = 'p-piggy-form';
  targetBlock.hidden = isOpenEnded;

  const targetLabel = document.createElement('label');
  targetLabel.className = 'c-field__label';
  targetLabel.textContent = 'Số tiền mục tiêu (₫)';
  const targetInput = document.createElement('input');
  targetInput.type = 'number';
  targetInput.inputMode = 'numeric';
  targetInput.className = 'c-input';
  targetInput.min = '10000';
  targetInput.step = '50000';
  targetInput.value = String(editing?.targetAmount || 3_000_000);

  const presetRow = document.createElement('div');
  presetRow.className = 'p-piggy-chips';
  TARGET_PRESETS.forEach((val) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `p-piggy-chip${String(val) === targetInput.value ? ' is-active' : ''}`;
    chip.textContent = formatVnd(val);
    chip.addEventListener('click', () => {
      presetRow.querySelectorAll('.p-piggy-chip').forEach((c) => c.classList.remove('is-active'));
      chip.classList.add('is-active');
      targetInput.value = String(val);
      targetInput.dispatchEvent(new Event('input'));
    });
    presetRow.appendChild(chip);
  });
  const targetPreview = attachAmountPreview(targetInput);
  targetBlock.append(targetLabel, presetRow, targetInput, targetPreview);

  openCheck.addEventListener('change', () => {
    isOpenEnded = openCheck.checked;
    targetBlock.hidden = isOpenEnded;
  });

  // Emoji selector
  let chosenEmoji = editing?.emoji || '🐷';
  const emojiRow = document.createElement('div');
  emojiRow.className = 'p-piggy-chips';
  const emojiButtons: HTMLButtonElement[] = [];
  const setEmoji = (em: string): void => {
    chosenEmoji = em;
    emojiButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.emoji === em));
  };
  JAR_EMOJIS.forEach((em) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.emoji = em;
    btn.className = `p-piggy-chip${em === chosenEmoji ? ' is-active' : ''}`;
    btn.textContent = em;
    btn.setAttribute('aria-label', `Chọn biểu tượng ${em}`);
    btn.addEventListener('click', () => setEmoji(em));
    emojiButtons.push(btn);
    emojiRow.appendChild(btn);
  });

  // Optional short jar code
  const codeLabel = document.createElement('label');
  codeLabel.className = 'c-field__label';
  codeLabel.textContent = 'Mã ống nhận tự động (tuỳ chọn, VD: H1, DALAT)';
  const codeInput = document.createElement('input');
  codeInput.type = 'text';
  codeInput.className = 'c-input';
  codeInput.maxLength = 10;
  codeInput.placeholder = 'Để trống để tự tạo H1, H2...';
  codeInput.value = editing?.jarCode || '';

  // Optional per-jar bank override
  const overrideDetails = document.createElement('details');
  overrideDetails.className = 'p-piggy-details';
  overrideDetails.open = Boolean(editing?.bankAccountOverride);
  const overrideSummary = document.createElement('summary');
  overrideSummary.textContent = 'Ghi đè tài khoản ngân hàng riêng cho ống này (tuỳ chọn)';
  const bankPicker = createBankPickerField(editing?.bankAccountOverride ?? null);
  overrideDetails.append(overrideSummary, bankPicker.wrapper);

  let linkedCountdownId: string | null = editing?.countdownId ?? null;

  const submitCtrl = createButton({
    label: editing ? 'Lưu thay đổi' : '+ Tạo ống heo chung',
    variant: 'primary',
    pill: true,
    block: true,
    type: 'submit',
  });

  form.append(
    sugWrap,
    titleLabel,
    titleInput,
    openRow,
    targetBlock,
    emojiRow,
    codeLabel,
    codeInput,
    overrideDetails,
    submitCtrl.element,
  );
  const sheet = openSheet({
    title: editing ? `Sửa ống heo: ${editing.title}` : 'Tạo ống heo mới',
    content: form,
  });

  if (!editing) {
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
              setEmoji(cd.iconEmoji || '🐷');
              linkedCountdownId = cd.id;
            });
            sugWrap.appendChild(chip);
          });
      })
      .catch(() => {});
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = titleInput.value.trim();
    if (!title) {
      showToast('Nhập tên ống heo nhé', 'error');
      return;
    }
    let targetAmount: number | null = null;
    if (!isOpenEnded) {
      const parsedTarget = Number.parseInt(targetInput.value, 10);
      if (!Number.isFinite(parsedTarget) || parsedTarget < 10_000) {
        showToast('Mục tiêu tối thiểu 10.000 ₫ nhé', 'error');
        return;
      }
      targetAmount = parsedTarget;
    }
    const bankCheck = bankPicker.validate();
    if (!bankCheck.ok) {
      showToast(bankCheck.error || 'Thông tin tài khoản ngân hàng chưa hợp lệ', 'error');
      return;
    }

    submitCtrl.setLoading(true, editing ? 'Đang lưu...' : 'Đang tạo...');
    try {
      if (editing) {
        await updatePiggyJar(editing.id, {
          title,
          emoji: chosenEmoji,
          targetAmount,
          jarCode: codeInput.value.trim() || undefined,
          bankAccountOverride: bankCheck.account,
        });
        showToast('Đã cập nhật ống heo', 'success');
      } else {
        await createPiggyJar({
          title,
          emoji: chosenEmoji,
          targetAmount,
          countdownId: linkedCountdownId,
          jarCode: codeInput.value.trim() || null,
          bankAccountOverride: bankCheck.account,
        });
        showToast(`Đã tạo ống heo "${title}"`, 'success');
      }
      triggerHaptic('confirm');
      sheet.close();
      await options.onSaved();
    } catch (err) {
      submitCtrl.setLoading(false);
      showToast((err as Error).message || 'Không lưu được ống heo', 'error');
    }
  });
}

function statusLabel(status: PiggySyncEventDto['status']): string {
  switch (status) {
    case 'credited':
      return '✓ Đã cộng';
    case 'merged':
      return '✓ Đã gộp';
    case 'duplicate':
      return 'Trùng (bỏ qua)';
    case 'ignored_no_prefix':
      return 'Thiếu mã HEO';
    case 'ignored_outgoing':
      return 'Tiền ra / OTP';
    case 'ignored_no_jar':
      return 'Chưa có ống';
    default:
      return status;
  }
}

/**
 * Unified Settings Sheet with 3 tabs: Tài khoản (VietQR) | Webhook | Noti Android
 */
export function openBankSettingsSheet(options: {
  settings: PiggyBankSettingsDto;
  jars: PiggyJarDto[];
  syncEvents: PiggySyncEventDto[];
  myName: string;
  partnerName: string;
  initialTab?: 'account' | 'webhook' | 'android';
  onUpdated: () => Promise<void>;
}): void {
  let currentSettings = { ...options.settings };
  let activeTab: 'account' | 'webhook' | 'android' = options.initialTab || 'account';

  const root = document.createElement('div');
  root.className = 'p-piggy-form';
  openSheet({ title: 'Tài khoản nhận quỹ & Tự động cộng', content: root });

  function render(): void {
    root.replaceChildren();
    const tabs = createSegmentedControl<'account' | 'webhook' | 'android'>({
      ariaLabel: 'Mục cài đặt Ống heo',
      value: activeTab,
      fullWidth: true,
      items: [
        { value: 'account', label: 'Tài khoản' },
        { value: 'webhook', label: 'Webhook' },
        { value: 'android', label: 'Noti Android' },
      ],
      onChange: (next) => {
        activeTab = next;
        triggerHaptic('select');
        render();
      },
    });
    root.appendChild(tabs.element);

    if (activeTab === 'account') {
      renderAccountTab();
    } else if (activeTab === 'webhook') {
      renderWebhookTab();
    } else {
      renderAndroidNotiTab();
    }
  }

  function renderAccountTab(): void {
    const form = document.createElement('form');
    form.className = 'p-piggy-form';

    const picker = createBankPickerField(currentSettings.bankAccount);

    const prefixLabel = document.createElement('label');
    prefixLabel.className = 'c-field__label';
    prefixLabel.textContent = 'Tiền tố nhận diện chuyển khoản (mặc định HEO)';
    const prefixInput = document.createElement('input');
    prefixInput.type = 'text';
    prefixInput.className = 'c-input';
    prefixInput.maxLength = 10;
    prefixInput.value = currentSettings.transferPrefix || 'HEO';

    const safeRow = document.createElement('label');
    safeRow.className = 'p-piggy-toggle-row';
    const safeCopy = document.createElement('div');
    safeCopy.className = 'p-piggy-toggle-copy';
    safeCopy.innerHTML =
      '<strong>Chế độ An toàn (khuyên dùng)</strong><small>Chỉ tự cộng khi nội dung chuyển khoản có tiền tố trên — tránh cộng nhầm tiền lương hoặc tiền cá nhân. Tắt nếu đây là tài khoản riêng chỉ giữ quỹ heo.</small>';
    const safeCheck = document.createElement('input');
    safeCheck.type = 'checkbox';
    safeCheck.className = 'p-piggy-check';
    safeCheck.checked = currentSettings.strictPrefix;
    safeRow.append(safeCopy, safeCheck);

    const defJarLabel = document.createElement('label');
    defJarLabel.className = 'c-field__label';
    defJarLabel.textContent = 'Ống heo mặc định (khi thiếu mã ống)';
    const defJarChips = document.createElement('div');
    defJarChips.className = 'p-piggy-chips';
    let selectedDefaultJar = currentSettings.defaultJarId;
    options.jars.forEach((j) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `p-piggy-chip${j.id === selectedDefaultJar ? ' is-active' : ''}`;
      chip.textContent = `${j.emoji} ${j.title}`;
      chip.addEventListener('click', () => {
        selectedDefaultJar = selectedDefaultJar === j.id ? null : j.id;
        defJarChips.querySelectorAll('.p-piggy-chip').forEach((c) => c.classList.remove('is-active'));
        if (selectedDefaultJar === j.id) chip.classList.add('is-active');
      });
      defJarChips.appendChild(chip);
    });

    const hintDetails = document.createElement('details');
    hintDetails.className = 'p-piggy-details';
    const hintSummary = document.createElement('summary');
    hintSummary.textContent = `Nhận diện người góp ngoài app (${options.myName}: mã ${currentSettings.myMemberTag} · ${options.partnerName}: mã ${currentSettings.partnerMemberTag})`;
    const myHintLabel = document.createElement('label');
    myHintLabel.className = 'c-field__label';
    myHintLabel.textContent = `Từ khoá tên ngân hàng của ${options.myName} (cách nhau dấu phẩy)`;
    const myHintInput = document.createElement('input');
    myHintInput.type = 'text';
    myHintInput.className = 'c-input';
    myHintInput.placeholder = 'VD: NGUYEN DUC THIEN';
    myHintInput.value = currentSettings.mySenderHints.join(', ');

    const partnerHintLabel = document.createElement('label');
    partnerHintLabel.className = 'c-field__label';
    partnerHintLabel.textContent = `Từ khoá tên ngân hàng của ${options.partnerName}`;
    const partnerHintInput = document.createElement('input');
    partnerHintInput.type = 'text';
    partnerHintInput.className = 'c-input';
    partnerHintInput.placeholder = 'VD: TRAN THUY HA';
    partnerHintInput.value = currentSettings.partnerSenderHints.join(', ');
    hintDetails.append(hintSummary, myHintLabel, myHintInput, partnerHintLabel, partnerHintInput);

    const saveCtrl = createButton({
      label: 'Lưu cài đặt tài khoản',
      variant: 'primary',
      pill: true,
      block: true,
      type: 'submit',
    });

    form.append(picker.wrapper, prefixLabel, prefixInput, safeRow);
    if (options.jars.length > 0) form.append(defJarLabel, defJarChips);
    form.append(hintDetails, saveCtrl.element);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const check = picker.validate();
      if (!check.ok) {
        showToast(check.error || 'Kiểm tra lại thông tin ngân hàng nhé', 'error');
        return;
      }
      saveCtrl.setLoading(true, 'Đang lưu...');
      try {
        const parseHints = (raw: string): string[] =>
          raw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        currentSettings = await updatePiggySettings({
          bankAccount: check.account,
          transferPrefix: prefixInput.value.trim() || 'HEO',
          strictPrefix: safeCheck.checked,
          defaultJarId: selectedDefaultJar,
          mySenderHints: parseHints(myHintInput.value),
          partnerSenderHints: parseHints(partnerHintInput.value),
        });
        // Sync updated prefix & safe mode to native Android NotificationListener if active
        const bridge = getAndroidBankBridge();
        const nativeSt = readNativeBankNotiStatus();
        if (bridge?.configureBankNoti && nativeSt) {
          bridge.configureBankNoti(
            JSON.stringify({
              enabled: nativeSt.enabled,
              selectedPackages: nativeSt.selectedPackages,
              prefix: currentSettings.transferPrefix,
              strictPrefix: currentSettings.strictPrefix,
            }),
          );
        }
        triggerHaptic('confirm');
        showToast('Đã lưu cài đặt tài khoản nhận quỹ!', 'success');
        await options.onUpdated();
      } catch (err) {
        showToast((err as Error).message || 'Không lưu được cài đặt', 'error');
      } finally {
        saveCtrl.setLoading(false);
      }
    });

    root.appendChild(form);
  }

  function renderWebhookTab(): void {
    const box = document.createElement('div');
    box.className = 'p-piggy-form';

    const toggleRow = document.createElement('label');
    toggleRow.className = 'p-piggy-toggle-row';
    const copy = document.createElement('div');
    copy.className = 'p-piggy-toggle-copy';
    copy.innerHTML =
      '<strong>Bật Webhook tự động cộng quỹ</strong><small>Hoạt động 24/7 cho cả iOS, Android và Web qua SePay, Casso, iOS Shortcuts hoặc MacroDroid.</small>';
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'p-piggy-check';
    toggle.checked = currentSettings.webhookEnabled;
    toggle.addEventListener('change', async () => {
      try {
        currentSettings = await updatePiggySettings({ webhookEnabled: toggle.checked });
        showToast(toggle.checked ? 'Đã bật Webhook tự động' : 'Đã tắt Webhook', 'success');
        await options.onUpdated();
      } catch (err) {
        toggle.checked = !toggle.checked;
        showToast((err as Error).message || 'Không cập nhật được trạng thái Webhook', 'error');
      }
    });
    toggleRow.append(copy, toggle);

    const urlLabel = document.createElement('span');
    urlLabel.className = 'c-field__label';
    urlLabel.textContent = 'Webhook URL (dán vào SePay / Casso / Shortcut)';
    const urlRow = document.createElement('div');
    urlRow.className = 'p-piggy-code-box';
    const urlCode = document.createElement('code');
    urlCode.textContent = currentSettings.webhookUrl || 'Chưa khởi tạo';
    const copyUrlBtn = createButton({
      label: 'Chép',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: async () => {
        if (!currentSettings.webhookUrl) return;
        const ok = await copyTextSafe(currentSettings.webhookUrl);
        showToast(ok ? 'Đã sao chép Webhook URL' : currentSettings.webhookUrl, ok ? 'success' : 'info');
      },
    });
    urlRow.append(urlCode, copyUrlBtn.element);

    const secLabel = document.createElement('span');
    secLabel.className = 'c-field__label';
    secLabel.textContent = 'Secret / API Key (Authorization: Apikey <mã> hoặc secure-token)';
    const secRow = document.createElement('div');
    secRow.className = 'p-piggy-code-box';
    const secCode = document.createElement('code');
    secCode.textContent = currentSettings.webhookSecret || '(Không đặt mã bảo vệ phụ)';
    const copySecBtn = createButton({
      label: 'Chép',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: async () => {
        if (!currentSettings.webhookSecret) return;
        const ok = await copyTextSafe(currentSettings.webhookSecret);
        showToast(ok ? 'Đã sao chép Secret Webhook' : currentSettings.webhookSecret, ok ? 'success' : 'info');
      },
    });
    secRow.append(secCode, copySecBtn.element);

    const rotateBtn = createButton({
      label: '↻ Tạo lại URL & mã bí mật mới',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: async () => {
        rotateBtn.setLoading(true, 'Đang tạo mới...');
        try {
          currentSettings = await rotatePiggyWebhook();
          showToast('Đã tạo lại Webhook URL & Secret mới', 'success');
          await options.onUpdated();
          render();
        } catch (err) {
          showToast((err as Error).message || 'Không xoay được mã Webhook', 'error');
        } finally {
          rotateBtn.setLoading(false);
        }
      },
    });

    const guide = document.createElement('p');
    guide.className = 'p-piggy-guide';
    guide.textContent =
      '• SePay: dán Webhook URL + chọn API Key dán Secret.\n' +
      '• Casso: dán Webhook URL + điền Secret vào secure-token.\n' +
      '• iOS Shortcuts / MacroDroid: POST JSON {"rawText":"<nội dung thông báo/SMS>"} kèm header X-Webhook-Secret.';

    // Dry-run sample tester
    const testLabel = document.createElement('label');
    testLabel.className = 'c-field__label';
    testLabel.textContent = 'Thử phân tích mẫu tin nhắn / thông báo ngân hàng';
    const testInput = document.createElement('textarea');
    testInput.className = 'c-input';
    testInput.rows = 2;
    const sampleCode = options.jars[0]?.jarCode || 'H1';
    testInput.value = `TK 0987654321 +200,000 VND luc 14:20. ND: ${currentSettings.transferPrefix} ${sampleCode} ${currentSettings.myMemberTag}4K Gop quy`;

    const testOut = document.createElement('p');
    testOut.className = 'p-sync-test-result';
    testOut.hidden = true;

    const testBtn = createButton({
      label: 'Kiểm thử phân tích (không cộng tiền thật)',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: async () => {
        testBtn.setLoading(true, 'Đang kiểm tra...');
        try {
          const res = await testPiggyAutoSync({ rawText: testInput.value, apply: false });
          testOut.hidden = false;
          testOut.classList.toggle('is-ok', res.result.status === 'credited');
          testOut.textContent = res.result.reason;
        } catch (err) {
          showToast((err as Error).message || 'Kiểm thử thất bại', 'error');
        } finally {
          testBtn.setLoading(false);
        }
      },
    });

    box.append(toggleRow, urlLabel, urlRow, secLabel, secRow, rotateBtn.element, guide, testLabel, testInput, testBtn.element, testOut);

    if (options.syncEvents.length > 0) {
      const logTitle = document.createElement('span');
      logTitle.className = 'c-field__label';
      logTitle.textContent = 'Nhật ký đồng bộ gần nhất';
      const logList = document.createElement('div');
      logList.className = 'p-sync-log-list';
      options.syncEvents.slice(0, 6).forEach((ev) => {
        const row = document.createElement('div');
        row.className = 'p-sync-log-row';
        const left = document.createElement('span');
        left.textContent = `${ev.amount ? `+${formatVnd(ev.amount)}` : '—'} · ${ev.memoPreview || ev.provider}`;
        const right = document.createElement('strong');
        right.textContent = statusLabel(ev.status);
        row.append(left, right);
        logList.appendChild(row);
      });
      box.append(logTitle, logList);
    }

    root.appendChild(box);
  }

  function renderAndroidNotiTab(): void {
    const box = document.createElement('div');
    box.className = 'p-piggy-form';

    const bridge = getAndroidBankBridge();
    const nativeStatus = readNativeBankNotiStatus();

    if (!bridge || !nativeStatus) {
      const info = document.createElement('p');
      info.className = 'p-piggy-guide';
      info.textContent =
        'Tính năng đọc thông báo ngân hàng trực tiếp chỉ hoạt động bên trong ứng dụng Android Check IN Love (từ bản v0.0.9 trở lên) trên máy giữ tài khoản ngân hàng thật. Nếu bạn đang dùng trình duyệt Web hoặc iOS, hãy dùng tab Webhook bên cạnh (hỗ trợ SePay, Casso và iOS Shortcuts miễn phí).';
      box.appendChild(info);
      root.appendChild(box);
      return;
    }

    const permCard = document.createElement('div');
    permCard.className = 'p-piggy-toggle-row';
    const permCopy = document.createElement('div');
    permCopy.className = 'p-piggy-toggle-copy';
    permCopy.innerHTML = nativeStatus.permissionGranted
      ? '<strong>✓ Đã cấp quyền Truy cập thông báo</strong><small>Máy Android này đã sẵn sàng lắng nghe biến động số dư từ app ngân hàng bạn chọn.</small>'
      : '<strong>⚠️ Chưa bật quyền Truy cập thông báo</strong><small>Chỉ cần bật trên máy giữ tài khoản thật. App chỉ lọc cục bộ đúng app ngân hàng bạn tick chọn.</small>';
    const permBtn = createButton({
      label: nativeStatus.permissionGranted ? 'Cài đặt' : 'Bật quyền',
      variant: nativeStatus.permissionGranted ? 'secondary' : 'primary',
      size: 'sm',
      pill: true,
      onClick: () => {
        bridge.openNotificationListenerSettings?.();
        showToast('Tìm "Check IN Love" và bật cho phép truy cập thông báo nhé!', 'info');
      },
    });
    permCard.append(permCopy, permBtn.element);

    let localEnabled = nativeStatus.enabled && currentSettings.androidNotiEnabled;
    const defaultPkg = currentSettings.bankAccount
      ? VIETQR_BANK_APPS.find((b) => b.appId === findBankOption(currentSettings.bankAccount?.bankBin)?.appId)
          ?.androidPackage
      : undefined;
    const selectedPkgs = new Set<string>(
      nativeStatus.selectedPackages.length > 0
        ? nativeStatus.selectedPackages
        : defaultPkg
          ? [defaultPkg]
          : [],
    );

    const enableRow = document.createElement('label');
    enableRow.className = 'p-piggy-toggle-row';
    const enableCopy = document.createElement('div');
    enableCopy.className = 'p-piggy-toggle-copy';
    enableCopy.innerHTML =
      '<strong>Bật tự động đọc thông báo ngân hàng</strong><small>Tuyệt đối bỏ qua OTP, tin nhắn cá nhân và giao dịch tiền ra (-).</small>';
    const enableCheck = document.createElement('input');
    enableCheck.type = 'checkbox';
    enableCheck.className = 'p-piggy-check';
    enableCheck.checked = localEnabled;
    enableRow.append(enableCopy, enableCheck);

    const pkgLabel = document.createElement('span');
    pkgLabel.className = 'c-field__label';
    pkgLabel.textContent = 'Chọn các app ngân hàng / ví được phép đọc trên máy này';
    const pkgGrid = document.createElement('div');
    pkgGrid.className = 'p-noti-pkg-grid';

    ANDROID_BANK_NOTI_APPS.forEach((app) => {
      const item = document.createElement('label');
      item.className = 'p-noti-pkg-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedPkgs.has(app.packageName);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedPkgs.add(app.packageName);
        else selectedPkgs.delete(app.packageName);
      });
      const text = document.createElement('span');
      text.textContent = app.label;
      item.append(cb, text);
      pkgGrid.appendChild(item);
    });

    const saveNotiBtn = createButton({
      label: 'Lưu cấu hình đọc thông báo',
      variant: 'primary',
      pill: true,
      block: true,
      onClick: async () => {
        localEnabled = enableCheck.checked;
        if (localEnabled && selectedPkgs.size === 0) {
          showToast('Tick ít nhất 1 app ngân hàng muốn lắng nghe nhé', 'error');
          return;
        }
        saveNotiBtn.setLoading(true, 'Đang lưu...');
        try {
          currentSettings = await updatePiggySettings({ androidNotiEnabled: localEnabled });
          bridge.configureBankNoti?.(
            JSON.stringify({
              enabled: localEnabled,
              selectedPackages: Array.from(selectedPkgs),
              prefix: currentSettings.transferPrefix,
              strictPrefix: currentSettings.strictPrefix,
            }),
          );
          triggerHaptic('confirm');
          showToast(localEnabled ? 'Đã bật đọc thông báo ngân hàng!' : 'Đã tắt đọc thông báo ngân hàng', 'success');
          await options.onUpdated();
          render();
        } catch (err) {
          showToast((err as Error).message || 'Không lưu được cấu hình', 'error');
        } finally {
          saveNotiBtn.setLoading(false);
        }
      },
    });

    // Local on-device Android parser test
    const localTestLabel = document.createElement('label');
    localTestLabel.className = 'c-field__label';
    localTestLabel.textContent = 'Thử bộ lọc ngay trên máy Android này';
    const localSample = document.createElement('textarea');
    localSample.className = 'c-input';
    localSample.rows = 2;
    localSample.value = `TK 0987654321 +200,000 VND. ND: ${currentSettings.transferPrefix} ${options.jars[0]?.jarCode || 'H1'} ${currentSettings.myMemberTag}4K`;
    const localOut = document.createElement('p');
    localOut.className = 'p-sync-test-result';
    localOut.hidden = true;
    const localTestBtn = createButton({
      label: 'Thử lọc trên thiết bị',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      onClick: () => {
        if (!bridge.testParseBankNoti) return;
        const firstPkg = Array.from(selectedPkgs)[0] || 'com.mbmobile';
        const rawRes = bridge.testParseBankNoti(firstPkg, 'Biến động số dư', localSample.value);
        try {
          const parsed = JSON.parse(rawRes) as { matched?: boolean; amount?: number; reason?: string; content?: string };
          localOut.hidden = false;
          localOut.classList.toggle('is-ok', Boolean(parsed.matched));
          localOut.textContent = parsed.matched
            ? `✓ Hợp lệ: +${formatVnd(parsed.amount || 0)} · ND: "${parsed.content || ''}"`
            : `✕ Bị chặn: ${parsed.reason || 'Không khớp biến động tiền vào'}`;
        } catch {
          localOut.hidden = false;
          localOut.textContent = rawRes;
        }
      },
    });

    box.append(
      permCard,
      enableRow,
      pkgLabel,
      pkgGrid,
      saveNotiBtn.element,
      localTestLabel,
      localSample,
      localTestBtn.element,
      localOut,
    );
    root.appendChild(box);
  }

  render();
}
