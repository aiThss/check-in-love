import '../styles/20-pages/profile.css';
import { navigate } from '../router';
import { clearPrivateClientState } from '../session';
import { store, applyTheme } from '../store/index';
import {
  getActiveSessions,
  revokeActiveSession,
  revokeOtherSessions,
  updateProfile,
  uploadAvatar,
  uploadPartnerAvatar,
} from '../api/profile';
import {
  disableAppLock,
  enablePinLock,
  hasNativeAppLock,
  isAppLockEnabled,
  setNativeAppLock,
} from '../ui/app-lock';
import { getMe, type MeResponse } from '../api/auth';
import { getApiUrl } from '../api/client';
import { showToast } from '../components/toast';
import { showModal } from '../components/modal';
import { openCamera, openGallery, type CameraResult } from '../components/camera';
import { isAndroidApp } from '../api/push';
import { iconMarkup } from '../ui/icons/icons';
import { createButton, getInitials } from '../ui/primitives';
import { enhanceDownloadButton, type DownloadPillController } from '../ui/download-pill';
import { createSegmentedControl, createSwitch } from '../ui/forms';
import { getUiStylePreference, setUiStylePreference, type UiStylePreference } from '../ui/style-theme';
import {
  enhanceGlassAccordion,
  upgradeGlassCard,
  upgradeGlassCounter,
} from '../ui/liquid-glass-bridge/enhance';
import { createListGroup, createListRow, createSkeleton } from '../ui/feedback';
import { openSheet } from '../ui/overlays';
import { triggerHaptic } from '../ui/haptics';
import { createDateField, formatIsoDateLocal, normalizeIsoDate } from '../ui/date-wheel';
import { createAccentPicker } from '../ui/color-picker';
import {
  createVnLocationPicker,
  type VnLocationPickerController,
} from '../ui/vn-location-picker';
import {
  getUiReducedMotion,
  setUiReducedMotion,
  setUiTheme,
  type UiThemePreference,
} from '../ui/theme/index';
import { escapeHtml, sanitizeUrl } from '../utils/html';
import type { User, Couple } from '../api/types';

function calcDaysTogether(loveStartDate?: string): number {
  if (!loveStartDate) return 0;
  const start = new Date(loveStartDate);
  const diff = Date.now() - start.getTime();
  return Math.max(0, Math.floor(diff / 86400000));
}

function calcUserAge(birthdayStr?: string | null): number | undefined {
  if (!birthdayStr) return undefined;
  const parts = birthdayStr.split('T')[0].split('-');
  if (parts.length < 3) return undefined;

  const birthYear = parseInt(parts[0], 10);
  const birthMonth = parseInt(parts[1], 10) - 1;
  const birthDay = parseInt(parts[2], 10);
  if (Number.isNaN(birthYear) || Number.isNaN(birthMonth) || Number.isNaN(birthDay)) return undefined;

  const now = new Date();
  let age = now.getFullYear() - birthYear;
  const m = now.getMonth() - birthMonth;
  if (m < 0 || (m === 0 && now.getDate() < birthDay)) age--;
  return age >= 0 && age <= 130 ? age : undefined;
}

const GITHUB_RELEASE_API = 'https://api.github.com/repos/aiThss/check-in-love/releases/latest';
const GITHUB_RELEASES_PAGE = 'https://github.com/aiThss/check-in-love/releases/latest';

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubRelease {
  tag_name?: string;
  name?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

function normalizeVersion(version?: string): string {
  return (version || '').trim().replace(/^v/i, '');
}

function getCurrentAndroidVersion(): string | null {
  const match = navigator.userAgent.match(/LoveCheckAndroidWrapper(?:\/([^\s;]+))?/i);
  return match?.[1] ? normalizeVersion(match[1]) : null;
}

function compareVersions(left: string, right: string): number {
  const toParts = (version: string) =>
    normalizeVersion(version)
      .split(/[._-]/)
      .map((part) => Number.parseInt(part, 10) || 0);
  const leftParts = toParts(left);
  const rightParts = toParts(right);
  const max = Math.max(leftParts.length, rightParts.length);
  for (let i = 0; i < max; i++) {
    const diff = (leftParts[i] || 0) - (rightParts[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

interface ApiAppUpdateRelease {
  version?: string;
  tagName?: string;
  apkUrl?: string;
  mirrorApkUrl?: string;
  githubApkUrl?: string;
  source?: 'r2' | 'github';
}

async function fetchLatestApkInfo(): Promise<{
  latestVersion: string;
  updateUrl: string;
  isApkAsset: boolean;
  sourceLabel: string;
}> {
  // Primary: our own Cloudflare API + R2 APK mirror (no GitHub rate limit, fast in VN)
  try {
    const apiBase = getApiUrl().replace(/\/+$/, '');
    const apiRes = await fetch(`${apiBase}/app-update/latest`, { cache: 'no-store' });
    if (apiRes.ok) {
      const data = (await apiRes.json()) as ApiAppUpdateRelease;
      const latestVersion = normalizeVersion(data.version || data.tagName);
      const rawUrl = data.apkUrl || data.mirrorApkUrl || data.githubApkUrl || GITHUB_RELEASES_PAGE;
      const updateUrl = sanitizeUrl(rawUrl, { requireHttps: true }) || GITHUB_RELEASES_PAGE;
      if (latestVersion) {
        return {
          latestVersion,
          updateUrl,
          isApkAsset: updateUrl.toLowerCase().endsWith('.apk') || updateUrl.includes('/app-update/download/'),
          sourceLabel: data.source === 'r2' ? 'máy chủ Check IN Love' : 'GitHub',
        };
      }
    }
  } catch {
    // Fall back to GitHub Releases API below
  }

  const res = await fetch(GITHUB_RELEASE_API, {
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`Không kiểm tra được (${res.status})`);

  const release = (await res.json()) as GitHubRelease;
  const latestVersion = normalizeVersion(release.tag_name || release.name);
  const apkAsset = release.assets?.find((a) => a.name.toLowerCase().endsWith('.apk'));
  const rawUpdateUrl = apkAsset?.browser_download_url || release.html_url || GITHUB_RELEASES_PAGE;
  const updateUrl = sanitizeUrl(rawUpdateUrl, { requireHttps: true }) || GITHUB_RELEASES_PAGE;
  return {
    latestVersion,
    updateUrl,
    isApkAsset: Boolean(apkAsset),
    sourceLabel: 'GitHub',
  };
}

async function checkApkUpdate(
  statusEl: HTMLElement,
  checkButton: HTMLButtonElement,
  downloadButton: HTMLButtonElement,
  downloadCtrl: DownloadPillController,
): Promise<void> {
  const previousLabel = checkButton.textContent || 'Kiểm tra';
  checkButton.disabled = true;
  checkButton.textContent = 'Đang quét...';
  downloadButton.style.display = 'none';
  downloadCtrl.reset();
  statusEl.textContent = 'Đang kiểm tra bản phát hành Android mới nhất...';

  try {
    const { latestVersion, updateUrl, isApkAsset, sourceLabel } = await fetchLatestApkInfo();
    const currentVersion = getCurrentAndroidVersion();

    downloadButton.dataset.updateUrl = updateUrl;
    downloadCtrl.setLabel(isApkAsset ? 'Tải APK mới' : 'Mở bản phát hành');
    downloadButton.style.display = 'inline-flex';

    if (!latestVersion) {
      statusEl.textContent = `Đã tìm thấy bản phát hành từ ${sourceLabel}.`;
      return;
    }
    if (!currentVersion) {
      statusEl.textContent = `Phiên bản mới nhất: v${latestVersion}.`;
      return;
    }
    if (compareVersions(currentVersion, latestVersion) >= 0) {
      statusEl.textContent = `Bạn đang ở phiên bản mới nhất (v${currentVersion}).`;
      downloadButton.style.display = 'none';
      showToast(`Đang ở phiên bản mới nhất v${currentVersion}!`, 'success');
      return;
    }

    statusEl.textContent = `Có phiên bản mới v${latestVersion} (đang cài v${currentVersion}).`;
    showToast(`Có bản cập nhật mới v${latestVersion}!`, 'success');
  } catch (err) {
    statusEl.textContent = `Chưa kiểm tra được: ${(err as Error).message || 'lỗi mạng'}.`;
    downloadButton.dataset.updateUrl = GITHUB_RELEASES_PAGE;
    downloadCtrl.setLabel('Mở bản phát hành');
    downloadButton.style.display = 'inline-flex';
  } finally {
    checkButton.disabled = false;
    checkButton.textContent = previousLabel;
  }
}

function buildApkCard(): HTMLElement {
  const apkCard = document.createElement('div');
  apkCard.className = 'p-profile-card p-profile-apk-card';
  apkCard.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
      <div style="display:flex;align-items:center;gap:10px;min-width:0;">
        <span style="width:36px;height:36px;border-radius:12px;background:var(--neutral-100);color:var(--text-primary);display:grid;place-items:center;flex-shrink:0;">
          ${iconMarkup('download', { size: 20 })}
        </span>
        <div style="min-width:0;">
          <strong style="display:block;font-size:14px;">Phiên bản ứng dụng Android</strong>
          <span id="apk-update-status" class="u-text-secondary" style="font-size:12px;display:block;">Xem có bản mới của app Android không</span>
        </div>
      </div>
      <button type="button" id="check-apk-update-btn" class="c-btn c-btn--secondary c-btn--sm c-btn--pill">Kiểm tra</button>
    </div>
    <div style="display:flex;justify-content:center;">
      <button type="button" id="download-apk-update-btn" style="display:none;" aria-label="Tải APK mới"></button>
    </div>
  `;
  const statusEl = apkCard.querySelector<HTMLElement>('#apk-update-status');
  const checkBtn = apkCard.querySelector<HTMLButtonElement>('#check-apk-update-btn');
  const downloadBtn = apkCard.querySelector<HTMLButtonElement>('#download-apk-update-btn');
  if (statusEl && checkBtn && downloadBtn) {
    const downloadCtrl = enhanceDownloadButton(downloadBtn, {
      label: 'Tải APK mới',
      doneLabel: 'Mở tải về',
      variant: 'pill',
    });
    checkBtn.addEventListener('click', () => void checkApkUpdate(statusEl, checkBtn, downloadBtn, downloadCtrl));
    downloadBtn.addEventListener('click', () => {
      const targetUrl = downloadBtn.dataset.updateUrl || GITHUB_RELEASES_PAGE;
      const isApkFile =
        targetUrl.toLowerCase().endsWith('.apk') || targetUrl.includes('/app-update/download/');
      const nativeBridge = window.LoveCheckAndroid;
      void downloadCtrl.run(async () => {
        if (isApkFile && nativeBridge?.checkForUpdate) {
          nativeBridge.checkForUpdate();
          showToast('Đang mở trình cập nhật trong ứng dụng...', 'success');
          return;
        }
        if (isApkFile && nativeBridge?.downloadFile && targetUrl.startsWith('https://api.couple.io.vn/')) {
          nativeBridge.downloadFile(targetUrl, 'check-in-love-latest.apk');
          showToast('Đang tải bản cập nhật APK...', 'success');
          return;
        }
        // Let the download pill animation complete before triggering download/navigation
        await new Promise<void>((resolve) => window.setTimeout(resolve, 1450));
        if (isApkFile) {
          const link = document.createElement('a');
          link.href = targetUrl;
          link.download = 'check-in-love-latest.apk';
          link.rel = 'noopener noreferrer';
          document.body.appendChild(link);
          link.click();
          link.remove();
          showToast('Đã bắt đầu tải APK mới!', 'success');
        } else {
          window.open(targetUrl, '_blank', 'noopener,noreferrer');
        }
      });
    });
  }
  return apkCard;
}

export function restoreReminderOnLoad(): void {}

export function renderProfilePage(): HTMLElement {
  const root = document.createElement('div');
  root.className = 'page profile-page p-profile animate-fade-in';

  const header = document.createElement('header');
  header.className = 'p-profile-header';
  header.innerHTML = `
    <h1>Hồ sơ hai đứa</h1>
    <p>Thông tin, giao diện và kỷ niệm của hai đứa</p>
  `;
  root.appendChild(header);

  const profileCard = document.createElement('section');
  profileCard.className = 'p-profile-hero u-grain-surface';
  root.appendChild(profileCard);

  const settingsContainer = document.createElement('div');
  settingsContainer.style.cssText = 'display:flex;flex-direction:column;gap:18px;';
  root.appendChild(settingsContainer);

  let activeLocationPicker: VnLocationPickerController | null = null;

  async function loadProfile(): Promise<void> {
    const cachedUser = store.get().user;
    const cachedCouple = store.get().couple;

    if (cachedUser && cachedCouple) {
      renderProfileCard({ user: cachedUser, couple: cachedCouple });
      renderSettings({ user: cachedUser, couple: cachedCouple });
    } else {
      profileCard.replaceChildren(createSkeleton({ height: '180px' }));
    }

    try {
      const res = await getMe();
      store.set({ user: res.user, couple: res.couple });
      renderProfileCard(res);
      renderSettings(res);
    } catch (err) {
      if (!cachedUser || !cachedCouple) {
        showToast('Không thể tải thông tin hồ sơ: ' + (err as Error).message, 'error');
      }
    }
  }

  function renderAvatarButton(
    id: string,
    name: string,
    avatarUrl: string | undefined,
    ariaLabel: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = id;
    btn.className = 'p-profile-av-btn';
    btn.setAttribute('aria-label', ariaLabel);
    const clip = document.createElement('span');
    clip.className = 'p-profile-av-btn__clip';
    if (avatarUrl) {
      const img = document.createElement('img');
      img.src = avatarUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener('error', () => {
        clip.textContent = getInitials(name);
      });
      clip.appendChild(img);
    } else {
      clip.textContent = getInitials(name);
    }
    const camBadge = document.createElement('span');
    camBadge.className = 'p-profile-av-btn__cam';
    camBadge.setAttribute('aria-hidden', 'true');
    camBadge.innerHTML = iconMarkup('camera', { size: 16 });
    btn.append(clip, camBadge);
    btn.addEventListener('click', onClick);
    return btn;
  }

  function scrollAndOpenBirthdayField(selector: string): void {
    const card =
      root.querySelector<HTMLElement>('.birthday-settings-card')
      ?? document.querySelector<HTMLElement>('.birthday-settings-card');
    card?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    const btn =
      root.querySelector<HTMLButtonElement>(selector)
      ?? document.querySelector<HTMLButtonElement>(selector);
    btn?.focus();
    btn?.click();
  }

  function renderProfileCard(data: MeResponse): void {
    const user = data.user;
    const couple = data.couple;
    const partner = data.partnerUser;

    const days = couple?.loveStartDate ? calcDaysTogether(couple.loveStartDate) : 0;
    const myAge = calcUserAge(user.birthday);
    const partnerAge = calcUserAge(user.partnerBirthday || partner?.birthday);
    const myName = user.displayName || 'Bạn';
    const displayPartnerName =
      user.partnerName && user.partnerName !== 'undefined'
        ? user.partnerName
        : partner?.displayName || 'Người ấy';

    profileCard.replaceChildren();

    const avRow = document.createElement('div');
    avRow.className = 'p-profile-avatars';
    avRow.appendChild(
      renderAvatarButton('my-avatar-container', myName, user.avatarUrl, 'Đổi ảnh đại diện của bạn', () => promptAvatarUpload('my')),
    );
    const heartKnot = document.createElement('span');
    heartKnot.style.color = 'var(--accent-500)';
    heartKnot.innerHTML = iconMarkup('heart', { size: 24, variant: 'filled', motion: 'heartbeat' });
    avRow.appendChild(heartKnot);
    avRow.appendChild(
      renderAvatarButton('partner-avatar-container', displayPartnerName, user.partnerAvatarUrl, 'Đổi ảnh đại diện người ấy', () => promptAvatarUpload('partner')),
    );
    profileCard.appendChild(avRow);

    const namesH2 = document.createElement('h2');
    namesH2.className = 'p-profile-names';
    namesH2.textContent = `${myName} & ${displayPartnerName}`;
    profileCard.appendChild(namesH2);

    const pills = document.createElement('div');
    pills.className = 'p-profile-pills';

    const myBdayBtn = document.createElement('button');
    myBdayBtn.type = 'button';
    myBdayBtn.id = 'btn-my-bday-pill';
    myBdayBtn.className = 'p-profile-stat-pill';
    myBdayBtn.setAttribute('aria-label', myAge !== undefined ? `Sinh nhật của bạn (${myAge} tuổi)` : 'Đặt sinh nhật của bạn');
    myBdayBtn.innerHTML = `${iconMarkup('anniversary', { size: 16 })}<strong>${myAge !== undefined ? `${myAge} tuổi` : 'Đặt tuổi'}</strong>`;
    myBdayBtn.addEventListener('click', () => scrollAndOpenBirthdayField('#birthday-self'));

    const streakCount = couple?.streak || 0;
    const streakPill = document.createElement('div');
    streakPill.className = `p-profile-stat-pill p-profile-stat-pill--gold${streakCount <= 0 ? ' is-zero' : ''}`;
    streakPill.dataset.streak = String(streakCount);
    streakPill.innerHTML = `
      <span style="display:inline-flex;align-items:center;gap:4px;">${iconMarkup('streak', {
        size: 16,
        variant: 'filled',
        className: streakCount <= 0 ? 'c-icon--muted' : undefined,
      })}<span>Chuỗi ngày</span></span>
      <strong>${streakCount} ngày</strong>
      <span class="streak-banner" hidden></span>
    `;

    const partnerBdayBtn = document.createElement('button');
    partnerBdayBtn.type = 'button';
    partnerBdayBtn.id = 'btn-partner-bday-pill';
    partnerBdayBtn.className = 'p-profile-stat-pill';
    partnerBdayBtn.setAttribute(
      'aria-label',
      partnerAge !== undefined ? `Sinh nhật người ấy (${partnerAge} tuổi)` : 'Đặt sinh nhật người ấy',
    );
    partnerBdayBtn.innerHTML = `${iconMarkup('anniversary', { size: 16 })}<strong>${partnerAge !== undefined ? `${partnerAge} tuổi` : 'Đặt tuổi'}</strong>`;
    partnerBdayBtn.addEventListener('click', () => scrollAndOpenBirthdayField('#birthday-partner'));

    pills.append(myBdayBtn, streakPill, partnerBdayBtn);
    profileCard.appendChild(pills);

    const daysBox = document.createElement('div');
    daysBox.className = 'p-profile-days';
    const startLabel = couple?.loveStartDate
      ? new Date(couple.loveStartDate).toLocaleDateString('vi-VN')
      : 'Chưa đặt ngày kỷ niệm';
    daysBox.innerHTML = `
      <strong>${days.toLocaleString('vi-VN')}</strong>
      <span style="font-size:13px;font-weight:600;color:var(--text-secondary);">ngày bên nhau</span>
      <small class="u-text-secondary" style="font-size:11px;">Từ ${startLabel}</small>
    `;
    profileCard.appendChild(daysBox);

    const coupleCode = couple?.code || (couple as Couple & { coupleCode?: string })?.coupleCode || 'LOVE123';
    const codeBar = document.createElement('button');
    codeBar.type = 'button';
    codeBar.id = 'copy-code-container';
    codeBar.className = 'p-profile-code-bar';
    codeBar.setAttribute('aria-label', 'Sao chép mã ghép đôi Couple Code');
    codeBar.innerHTML = `
      <span class="u-text-secondary" style="font-size:12px;font-weight:600;">Couple Code</span>
      <code>${escapeHtml(coupleCode)}</code>
      ${iconMarkup('copy', { size: 16 })}
    `;
    codeBar.addEventListener('click', () => {
      if (coupleCode) {
        void navigator.clipboard?.writeText(coupleCode);
        triggerHaptic('tap');
        showToast('Đã sao chép Couple Code!', 'success');
      }
    });
    const streakStrong = streakPill.querySelector<HTMLElement>('strong');
    if (streakStrong) upgradeGlassCounter(streakStrong, streakCount, ' ngày');
    const daysStrong = daysBox.querySelector<HTMLElement>('strong');
    if (daysStrong && days > 0) upgradeGlassCounter(daysStrong, days);

    profileCard.appendChild(codeBar);
    delete profileCard.dataset.lgCardManaged;
    upgradeGlassCard(profileCard, { ariaLabel: 'Thông tin cặp đôi' });
  }

  function promptAvatarUpload(type: 'my' | 'partner'): void {
    const content = document.createElement('div');
    content.style.cssText = 'display:flex;flex-direction:column;gap:10px;';

    const handleAvatarResult = async (res: CameraResult) => {
      showToast('Đang tải ảnh đại diện lên...', 'info');
      try {
        if (type === 'my') await uploadAvatar(res.file);
        else await uploadPartnerAvatar(res.file);
        showToast('Đã cập nhật ảnh đại diện!', 'success');
        void loadProfile();
      } catch (err) {
        showToast('Lỗi tải ảnh lên: ' + (err as Error).message, 'error');
      }
    };

    let closeAvatarSheet = () => {};
    content.appendChild(
      createButton({
        label: 'Chụp ảnh mới',
        variant: 'primary',
        pill: true,
        block: true,
        leadingIcon: 'camera',
        onClick: () => {
          closeAvatarSheet();
          openCamera(handleAvatarResult);
        },
      }).element,
    );
    content.appendChild(
      createButton({
        label: 'Chọn ảnh từ Album',
        variant: 'secondary',
        pill: true,
        block: true,
        leadingIcon: 'gallery',
        onClick: () => {
          closeAvatarSheet();
          openGallery(handleAvatarResult);
        },
      }).element,
    );

    closeAvatarSheet = openSheet({
      title: `Đổi ảnh đại diện ${type === 'my' ? 'của bạn' : 'người ấy'}`,
      content,
    }).close;
  }

  function buildSection(label: string, ...nodes: HTMLElement[]): HTMLElement {
    const sec = document.createElement('section');
    sec.className = 'p-profile-section';
    const lbl = document.createElement('span');
    lbl.className = 'p-profile-section__label';
    lbl.textContent = label;
    sec.append(lbl, ...nodes);
    return sec;
  }

  function renderSettings(data: MeResponse): void {
    activeLocationPicker?.destroy();
    activeLocationPicker = null;
    settingsContainer.replaceChildren();
    const user = data.user;
    const couple = data.couple;
    const partner = data.partnerUser;

    // ── Section 1: Hồ sơ & Kỷ niệm ──
    const editRow = createListRow({
      title: 'Chỉnh sửa thông tin',
      subtitle: 'Đổi tên và ngày yêu nhau',
      leadingIcon: 'edit',
      chevron: true,
      onClick: () => {
        if (couple) showEditProfileModal(user, couple);
        else showToast('Vui lòng hoàn tất ghép đôi trước.', 'info');
      },
    });

    const journeyRow = createListRow({
      title: 'Bản đồ hẹn hò & Điều ước',
      subtitle: 'Nơi đã đi và nơi muốn đi cùng nhau',
      leadingIcon: 'map',
      chevron: true,
      onClick: () => navigate('/app/journey'),
    });

    const cardsRow = createListRow({
      title: 'Thiệp bí mật',
      subtitle: 'Thiệp đã nhận và thiệp tự làm tặng người ấy',
      leadingIcon: 'gift',
      chevron: true,
      onClick: () => navigate('/app/cards'),
    });

    const recapRow = createListRow({
      title: 'Nhìn lại tháng & năm yêu',
      subtitle: 'Tổng kết kỷ niệm, top emoji & xuất poster 9:16',
      leadingIcon: 'sparkle',
      chevron: true,
      onClick: () => navigate('/app/recap'),
    });

    // Birthday Settings Card (3-column wheel picker)
    const bdayCard = document.createElement('div');
    bdayCard.className = 'p-profile-card birthday-settings-card';
    const todayIso = formatIsoDateLocal();
    const selfBday = normalizeIsoDate(user.birthday);
    const partBday = normalizeIsoDate(user.partnerBirthday || partner?.birthday);

    const bdayHead = document.createElement('div');
    bdayHead.style.cssText = 'display:flex;align-items:center;gap:10px;';
    bdayHead.innerHTML = `
      <span style="width:36px;height:36px;border-radius:12px;background:var(--gold-bg);color:var(--gold-ink);display:grid;place-items:center;flex-shrink:0;">
        ${iconMarkup('anniversary', { size: 20, variant: 'filled' })}
      </span>
      <div>
        <strong style="display:block;font-size:14px;">Ngày sinh nhật hai đứa</strong>
      </div>
    `;

    const bdayGrid = document.createElement('div');
    bdayGrid.className = 'p-bday-grid';

    const selfBdayField = createDateField({
      id: 'birthday-self',
      label: 'Sinh nhật của bạn',
      sheetTitle: 'Sinh nhật của bạn',
      placeholder: 'Chọn ngày',
      value: selfBday,
      min: '1940-01-01',
      max: todayIso,
    });

    const partnerBdayField = createDateField({
      id: 'birthday-partner',
      label: 'Sinh nhật người ấy',
      sheetTitle: 'Sinh nhật người ấy',
      placeholder: 'Chọn ngày',
      value: partBday,
      min: '1940-01-01',
      max: todayIso,
    });

    bdayGrid.append(selfBdayField.element, partnerBdayField.element);

    const saveBdayCtrl = createButton({
      label: 'Lưu ngày sinh nhật',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      leadingIcon: 'check',
      onClick: async () => {
        const sVal = selfBdayField.getValue() || null;
        const pVal = partnerBdayField.getValue() || null;
        saveBdayCtrl.setLoading(true, 'Đang lưu...');
        try {
          await updateProfile({ birthday: sVal, partnerBirthday: pVal });
          showToast('Đã lưu ngày sinh nhật!', 'success');
          void loadProfile();
        } catch (err) {
          showToast('Không lưu được ngày sinh: ' + (err as Error).message, 'error');
        } finally {
          saveBdayCtrl.setLoading(false);
        }
      },
    });
    bdayCard.append(bdayHead, bdayGrid, saveBdayCtrl.element);

    // Location Settings Card (for @boi AI weather & dining recommendations)
    const locationCard = document.createElement('div');
    locationCard.className = 'p-profile-card location-settings-card';
    const partnerLocText = partner?.locationName
      ? `Người ấy: ${escapeHtml(partner.locationName)}`
      : 'Giúp @boi AI trả lời thời tiết & gợi ý ăn uống đúng chỗ bạn ở';

    const locHead = document.createElement('div');
    locHead.style.cssText = 'display:flex;align-items:center;gap:10px;';
    locHead.innerHTML = `
      <span style="width:36px;height:36px;border-radius:12px;background:var(--accent-soft, var(--neutral-100));color:var(--accent, var(--text-primary));display:grid;place-items:center;flex-shrink:0;">
        ${iconMarkup('map', { size: 20 })}
      </span>
      <div style="min-width:0;">
        <strong style="display:block;font-size:14px;">Vị trí của bạn (cho @boi AI)</strong>
        <span class="u-text-secondary" style="font-size:12px;display:block;">${partnerLocText}</span>
      </div>
    `;

    const gpsBtnCtrl = createButton({
      label: 'GPS',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      leadingIcon: 'map',
      className: 'p-loc-gps-btn',
      onClick: async () => {
        if (!navigator.geolocation) {
          showToast('Trình duyệt này không hỗ trợ lấy vị trí GPS.', 'error');
          return;
        }
        gpsBtnCtrl.setLoading(true, 'Đang định vị...');
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: false,
              timeout: 10000,
              maximumAge: 300000,
            });
          });
          const lat = Number(pos.coords.latitude.toFixed(5));
          const lon = Number(pos.coords.longitude.toFixed(5));
          let resolvedName = `${lat}, ${lon}`;
          try {
            const geoRes = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=vi`,
            );
            if (geoRes.ok) {
              const g = (await geoRes.json()) as {
                locality?: string;
                city?: string;
                principalSubdivision?: string;
              };
              const parts = [g.locality, g.city || g.principalSubdivision]
                .map((s) => (s || '').trim())
                .filter(Boolean);
              const unique = parts.filter((v, idx) => parts.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === idx);
              if (unique.length > 0) resolvedName = unique.join(', ');
            }
          } catch {
            // Keep coordinates fallback if reverse geocoding is unreachable
          }
          locationPicker.setValue({ name: resolvedName, lat, lon });
          locationPicker.close();
          showToast(`Đã lấy vị trí: ${resolvedName}. Bấm "Lưu vị trí" để xác nhận!`, 'success');
        } catch (err) {
          const geoErr = err as GeolocationPositionError | Error;
          const msg =
            'code' in geoErr && geoErr.code === 1
              ? 'Bạn chưa cấp quyền vị trí. Hãy chọn quận/huyện/tỉnh ở nút bên cạnh nhé!'
              : 'Chưa lấy được GPS, bạn có thể chọn thủ công trong danh sách nhé!';
          showToast(msg, 'info');
        } finally {
          gpsBtnCtrl.setLoading(false);
        }
      },
    });

    const locationPicker = createVnLocationPicker({
      initialName: user.locationName,
      initialLat: typeof user.locationLat === 'number' ? user.locationLat : null,
      initialLon: typeof user.locationLon === 'number' ? user.locationLon : null,
      placeholder: 'Chọn tỉnh/thành, quận/huyện...',
      trailingElement: gpsBtnCtrl.element,
      onOpenChange: (open) => {
        locationCard.classList.toggle('is-picker-open', open);
      },
    });
    activeLocationPicker = locationPicker;

    const locActions = document.createElement('div');
    locActions.className = 'p-loc-actions';
    const saveLocCtrl = createButton({
      label: 'Lưu vị trí',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      leadingIcon: 'check',
      onClick: async () => {
        const picked = locationPicker.getValue();
        const nameVal = picked.name.trim();
        saveLocCtrl.setLoading(true, 'Đang lưu...');
        try {
          await updateProfile({
            locationName: nameVal || null,
            locationLat: nameVal ? picked.lat : null,
            locationLon: nameVal ? picked.lon : null,
          });
          showToast(nameVal ? `Đã lưu vị trí: ${nameVal}` : 'Đã xoá vị trí đã lưu.', 'success');
          void loadProfile();
        } catch (err) {
          showToast('Không lưu được vị trí: ' + (err as Error).message, 'error');
        } finally {
          saveLocCtrl.setLoading(false);
        }
      },
    });
    locActions.appendChild(saveLocCtrl.element);

    if (user.locationName) {
      const clearLocCtrl = createButton({
        label: 'Xoá vị trí',
        variant: 'ghost',
        size: 'sm',
        pill: true,
        onClick: async () => {
          clearLocCtrl.setLoading(true, 'Đang xoá...');
          try {
            await updateProfile({ locationName: null, locationLat: null, locationLon: null });
            showToast('Đã xoá vị trí của bạn.', 'success');
            void loadProfile();
          } catch (err) {
            showToast('Không xoá được vị trí: ' + (err as Error).message, 'error');
          } finally {
            clearLocCtrl.setLoading(false);
          }
        },
      });
      locActions.appendChild(clearLocCtrl.element);
    }

    locationCard.append(locHead, locationPicker.element, locActions);

    settingsContainer.appendChild(
      buildSection('Hồ sơ & Kỷ niệm', createListGroup([editRow, journeyRow, cardsRow, recapRow]), bdayCard, locationCard),
    );

    // ── Section 2: Giao diện (Theme + Free Accent Picker + Reduced Motion) ──
    const appearanceCard = document.createElement('div');
    appearanceCard.className = 'p-profile-card theme-settings-card';

    const curTheme = store.get().theme || 'system';
    const themeHeader = document.createElement('div');
    themeHeader.innerHTML = `
      <strong style="display:block;font-size:14px;">Chế độ sáng tối</strong>
      <span class="u-text-secondary" style="font-size:12px;">Chọn sáng, tối hoặc theo điện thoại</span>
    `;
    const themeSeg = createSegmentedControl<UiThemePreference>({
      ariaLabel: 'Chọn chế độ giao diện',
      value: curTheme,
      fullWidth: true,
      items: [
        { value: 'light', label: 'Sáng' },
        { value: 'dark', label: 'Tối' },
        { value: 'system', label: 'Hệ thống' },
      ],
      onChange: (selected) => {
        triggerHaptic('select');
        store.set({ theme: selected });
        applyTheme(selected);
        setUiTheme(selected);
        showToast('Đã cập nhật chế độ giao diện!', 'success');
      },
    });

    const accentHeader = document.createElement('div');
    accentHeader.style.paddingTop = '6px';
    accentHeader.innerHTML = `
      <strong style="display:block;font-size:14px;">Màu nhấn chủ đạo</strong>
      <span class="u-text-secondary" style="font-size:12px;">Tự chọn màu nhấn yêu thích riêng</span>
    `;

    const accentPicker = createAccentPicker({
      onChange: ({ label, hex, source }) => {
        triggerHaptic('select');
        showToast(
          source === 'preset' ? `Đã chọn màu "${label}"` : `Đã chọn màu nhấn ${hex.toUpperCase()}`,
          'success',
        );
      },
    });

    const motionRow = document.createElement('div');
    motionRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:8px;border-top:1px solid var(--border-subtle);';
    motionRow.innerHTML = `
      <div>
        <strong style="display:block;font-size:13px;">Bớt hiệu ứng động</strong>
        <span class="u-text-secondary" style="font-size:11px;">Đỡ giật, đỡ tốn pin</span>
      </div>
    `;
    let motionApplyTimer: number | null = null;
    const motionSwitch = createSwitch({
      ariaLabel: 'Bớt hiệu ứng động',
      checked: getUiReducedMotion() === 'on',
      onChange: (on) => {
        triggerHaptic('select');
        if (motionApplyTimer !== null) window.clearTimeout(motionApplyTimer);
        // Let the heart thumb finish its spring slide before toggling global reduced-motion on <html>
        motionApplyTimer = window.setTimeout(() => {
          motionApplyTimer = null;
          setUiReducedMotion(on ? 'on' : 'off');
        }, on ? 240 : 40);
      },
    });
    motionRow.appendChild(motionSwitch.element);

    const styleHeader = document.createElement('div');
    styleHeader.style.cssText = 'padding-top:8px;border-top:1px solid var(--border-subtle);';
    styleHeader.innerHTML = `
      <strong style="display:block;font-size:13px;">Phong cách giao diện</strong>
      <span class="u-text-secondary" style="font-size:11px;">Liquid Glass (kính 3D) hoặc Puzzle (giấy nhẹ cho máy tầm trung)</span>
    `;
    const styleSeg = createSegmentedControl<UiStylePreference>({
      ariaLabel: 'Chọn phong cách giao diện',
      value: getUiStylePreference(),
      fullWidth: true,
      items: [
        { value: 'auto', label: 'Tự động' },
        { value: 'liquid-glass', label: 'Liquid Glass' },
        { value: 'puzzle', label: 'Puzzle' },
      ],
      onChange: (selected) => {
        triggerHaptic('select');
        const activeStyle = setUiStylePreference(selected);
        showToast(
          activeStyle === 'liquid-glass'
            ? 'Đã chuyển sang phong cách Liquid Glass'
            : 'Đã chuyển sang phong cách Puzzle siêu nhẹ',
          'info',
        );
      },
    });

    appearanceCard.append(themeHeader, themeSeg.element, accentHeader, accentPicker.element, motionRow, styleHeader, styleSeg.element);
    settingsContainer.appendChild(buildSection('Giao diện', appearanceCard));

    // ── Section 3: Tài khoản ──
    const loginSubtitle = user.googleId
      ? 'Bạn đang đăng nhập bằng Google'
      : user.email
        ? `Bạn đang đăng nhập bằng email (${user.email})`
        : 'Bạn đang đăng nhập bằng mã cặp đôi';
    const securityRow = createListRow({
      title: 'Cách đăng nhập',
      subtitle: loginSubtitle,
      leadingIcon: 'shield',
    });

    const appLockEnabled = isAppLockEnabled();
    const appLockRow = createListRow({
      title: 'Khóa ứng dụng',
      subtitle: hasNativeAppLock()
        ? (appLockEnabled ? 'Đang bật vân tay/PIN thiết bị & chặn chụp màn hình' : 'Khóa bằng vân tay/khuôn mặt & chặn chụp màn hình')
        : (appLockEnabled ? 'Đang bảo vệ bằng mã PIN' : 'Đặt mã PIN 4–6 số khi mở lại ứng dụng'),
      leadingIcon: 'lock',
      chevron: true,
      onClick: () => openAppLockDialog(data),
    });

    const sessionsRow = createListRow({
      title: 'Thiết bị đang đăng nhập',
      subtitle: 'Xem phiên hoạt động và đăng xuất thiết bị khác',
      leadingIcon: 'shield',
      chevron: true,
      onClick: () => void openSessionsModal(),
    });

    const installGuideRow = createListRow({
      title: 'Thêm app ra màn hình chính',
      subtitle: 'Cách cài về iPhone hoặc Android',
      leadingIcon: 'install',
      chevron: true,
      onClick: () => navigate('/install'),
    });

    const privacyRow = createListRow({
      title: 'Chính sách bảo mật',
      subtitle: 'Quyền riêng tư, bảo mật và bản quyền tài nguyên',
      leadingIcon: 'lock',
      chevron: true,
      onClick: () => navigate('/privacy'),
    });

    const logoutRow = createListRow({
      title: 'Đăng xuất khỏi thiết bị này',
      leadingIcon: 'logout',
      onClick: () => {
        showModal({
          title: 'Đăng xuất tài khoản',
          content: 'Bạn muốn đăng xuất khỏi thiết bị này? Lần sau bạn có thể đăng nhập lại bằng Email, Google hoặc Couple Code.',
          confirmText: 'Đăng xuất',
          cancelText: 'Huỷ',
          danger: true,
          center: true,
          onConfirm: () => {
            clearPrivateClientState();
            navigate('/onboarding');
          },
        });
      },
    });

    const accountNodes: HTMLElement[] = [];
    if (isAndroidApp()) {
      accountNodes.push(buildApkCard());
    }
    const accountGroupHost = document.createElement('div');
    const accountList = createListGroup([securityRow, appLockRow, sessionsRow, installGuideRow, privacyRow, logoutRow]);
    accountGroupHost.appendChild(accountList);

    const securityAccBody = document.createElement('div');
    securityAccBody.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
    const appInfoAccBody = document.createElement('div');
    appInfoAccBody.style.cssText = 'display:flex;flex-direction:column;gap:4px;';

    // Chỉ dựng accordion kính khi bật Theme Liquid Glass (Puzzle giữ nguyên list group chuẩn)
    const buildAccCloneRow = (title: string, subtitle: string | undefined, iconName: 'shield' | 'lock' | 'install' | 'logout', onClick?: () => void) =>
      createListRow({ title, subtitle, leadingIcon: iconName, chevron: Boolean(onClick), onClick });

    securityAccBody.append(
      buildAccCloneRow('Cách đăng nhập', loginSubtitle, 'shield'),
      buildAccCloneRow('Khóa ứng dụng', appLockEnabled ? 'Đang bật bảo vệ' : 'Thiết lập khóa ứng dụng', 'lock', () => openAppLockDialog(data)),
      buildAccCloneRow('Thiết bị đang đăng nhập', 'Xem phiên và đăng xuất từ xa', 'shield', () => void openSessionsModal()),
    );
    appInfoAccBody.append(
      buildAccCloneRow('Thêm app ra màn hình chính', 'Cài về iPhone hoặc Android', 'install', () => navigate('/install')),
      buildAccCloneRow('Chính sách bảo mật', 'Quyền riêng tư & bản quyền tài nguyên', 'lock', () => navigate('/privacy')),
      buildAccCloneRow('Đăng xuất khỏi thiết bị này', undefined, 'logout', () => logoutRow.click()),
    );

    enhanceGlassAccordion(accountGroupHost, accountList, {
      ariaLabel: 'Tùy chọn tài khoản và bảo mật',
      variant: 'tiles',
      defaultOpen: ['security'],
      items: [
        { value: 'security', title: 'Bảo mật & Phiên đăng nhập', contentNode: securityAccBody },
        { value: 'app-info', title: 'Cài đặt ứng dụng & Tài khoản', contentNode: appInfoAccBody },
      ],
    });
    accountNodes.push(accountGroupHost);

    settingsContainer.appendChild(buildSection('Tài khoản', ...accountNodes));
  }

  function openAppLockDialog(data: MeResponse): void {
    const enabled = isAppLockEnabled();
    if (hasNativeAppLock()) {
      showModal({
        title: enabled ? 'Tắt khóa ứng dụng?' : 'Bật khóa ứng dụng?',
        content: enabled
          ? 'Ứng dụng sẽ không hỏi vân tay/PIN và sẽ cho phép chụp màn hình trở lại.'
          : 'Yêu cầu vân tay, khuôn mặt hoặc PIN của máy khi mở lại sau 30 giây, đồng thời chặn chụp màn hình và ảnh thu nhỏ.',
        confirmText: enabled ? 'Tắt khóa' : 'Bật khóa',
        cancelText: 'Huỷ',
        center: true,
        onConfirm: () => {
          setNativeAppLock(!enabled);
          showToast(enabled ? 'Đã tắt khóa ứng dụng' : 'Đã bật khóa ứng dụng', 'success');
          renderSettings(data);
        },
      });
      return;
    }

    if (enabled) {
      showModal({
        title: 'Tắt khóa mã PIN?',
        content: 'Ứng dụng sẽ mở trực tiếp mà không yêu cầu mã PIN.',
        confirmText: 'Tắt khóa PIN',
        cancelText: 'Huỷ',
        danger: true,
        center: true,
        onConfirm: () => {
          disableAppLock();
          showToast('Đã tắt khóa mã PIN', 'success');
          renderSettings(data);
        },
      });
      return;
    }

    const form = document.createElement('div');
    form.style.cssText = 'display:flex;flex-direction:column;gap:10px;width:100%;text-align:left;';
    const l1 = document.createElement('label');
    l1.className = 'c-field__label';
    l1.textContent = 'Nhập mã PIN (4–6 chữ số)';
    const pinInput = document.createElement('input');
    pinInput.type = 'password';
    pinInput.inputMode = 'numeric';
    pinInput.maxLength = 6;
    pinInput.className = 'c-input';
    pinInput.placeholder = '••••';
    const l2 = document.createElement('label');
    l2.className = 'c-field__label';
    l2.textContent = 'Nhập lại mã PIN';
    const confirmInput = document.createElement('input');
    confirmInput.type = 'password';
    confirmInput.inputMode = 'numeric';
    confirmInput.maxLength = 6;
    confirmInput.className = 'c-input';
    confirmInput.placeholder = '••••';
    form.append(l1, pinInput, l2, confirmInput);

    showModal({
      title: 'Đặt mã PIN khóa ứng dụng',
      content: form,
      confirmText: 'Bật khóa',
      cancelText: 'Huỷ',
      center: true,
      onConfirm: async () => {
        const pin = pinInput.value.trim();
        const confirmPin = confirmInput.value.trim();
        if (!/^\d{4,6}$/.test(pin)) {
          showToast('Mã PIN phải gồm 4 đến 6 chữ số', 'error');
          throw new Error('INVALID_PIN');
        }
        if (pin !== confirmPin) {
          showToast('Mã PIN xác nhận không khớp', 'error');
          throw new Error('PIN_MISMATCH');
        }
        await enablePinLock(pin);
        showToast('Đã bật khóa ứng dụng bằng mã PIN', 'success');
        renderSettings(data);
      },
    });
  }

  async function openSessionsModal(): Promise<void> {
    const body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:10px;width:100%;text-align:left;max-height:55vh;overflow-y:auto;';
    const loading = document.createElement('p');
    loading.className = 'u-text-secondary';
    loading.style.cssText = 'margin:0;font-size:13px;';
    loading.textContent = 'Đang tải danh sách thiết bị...';
    body.appendChild(loading);

    const renderList = async (): Promise<void> => {
      try {
        const { sessions } = await getActiveSessions();
        body.innerHTML = '';
        if (sessions.length === 0) {
          const empty = document.createElement('p');
          empty.className = 'u-text-secondary';
          empty.style.cssText = 'margin:0;font-size:13px;';
          empty.textContent = 'Không có phiên đăng nhập nào.';
          body.appendChild(empty);
          return;
        }
        for (const s of sessions) {
          const row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:14px;background:var(--bg-elevated,rgba(255,255,255,0.05));';

          const info = document.createElement('div');
          info.style.cssText = 'min-width:0;flex:1;';
          const title = document.createElement('strong');
          title.style.cssText = 'display:block;font-size:13px;';
          title.textContent = (s.deviceLabel || 'Thiết bị không rõ') + (s.current ? ' (Hiện tại)' : '');
          const meta = document.createElement('span');
          meta.className = 'u-text-secondary';
          meta.style.cssText = 'display:block;font-size:11px;margin-top:2px;';
          meta.textContent = `Hoạt động: ${new Date(s.lastUsedAt).toLocaleString('vi-VN')}`;
          info.append(title, meta);
          row.appendChild(info);

          if (!s.current) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-secondary';
            btn.style.cssText = 'padding:6px 10px;font-size:12px;flex-shrink:0;';
            btn.textContent = 'Đăng xuất';
            btn.addEventListener('click', async () => {
              btn.disabled = true;
              try {
                await revokeActiveSession(s.id);
                showToast('Đã đăng xuất thiết bị', 'success');
                await renderList();
              } catch {
                btn.disabled = false;
                showToast('Không thể đăng xuất thiết bị này', 'error');
              }
            });
            row.appendChild(btn);
          }
          body.appendChild(row);
        }
      } catch {
        body.innerHTML = '';
        const err = document.createElement('p');
        err.className = 'u-text-secondary';
        err.style.cssText = 'margin:0;font-size:13px;';
        err.textContent = 'Không tải được danh sách thiết bị.';
        body.appendChild(err);
      }
    };

    void renderList();

    showModal({
      title: 'Thiết bị đang đăng nhập',
      content: body,
      confirmText: 'Đăng xuất thiết bị khác',
      cancelText: 'Đóng',
      danger: true,
      center: true,
      onConfirm: async () => {
        await revokeOtherSessions();
        showToast('Đã đăng xuất tất cả thiết bị khác', 'success');
      },
    });
  }

  function showEditProfileModal(user: User, couple: Couple): void {
    const form = document.createElement('div');
    form.style.cssText = 'display:flex;flex-direction:column;gap:12px;width:100%;text-align:left;';

    const todayIso = formatIsoDateLocal();
    const dateString = normalizeIsoDate(couple.loveStartDate) || todayIso;

    form.innerHTML = `
      <div>
        <label class="c-field__label" for="edit-my-name">Tên hiển thị của bạn</label>
        <input type="text" id="edit-my-name" class="c-input" style="margin-top:4px;" required />
      </div>
      <div>
        <label class="c-field__label" for="edit-partner-name">Tên người thương</label>
        <input type="text" id="edit-partner-name" class="c-input" style="margin-top:4px;" required />
      </div>
    `;
    (form.querySelector('#edit-my-name') as HTMLInputElement).value = user.displayName || '';
    (form.querySelector('#edit-partner-name') as HTMLInputElement).value = user.partnerName || '';

    const loveDateField = createDateField({
      id: 'edit-love-date',
      label: 'Ngày bắt đầu yêu',
      sheetTitle: 'Ngày bắt đầu yêu',
      placeholder: 'Chọn ngày bắt đầu yêu',
      value: dateString,
      min: '1940-01-01',
      max: todayIso,
    });
    form.appendChild(loveDateField.element);

    showModal({
      title: 'Chỉnh sửa thông tin',
      content: form,
      confirmText: 'Lưu thay đổi',
      cancelText: 'Huỷ',
      center: true,
      onConfirm: async () => {
        const displayName = (form.querySelector('#edit-my-name') as HTMLInputElement).value.trim();
        const partnerName = (form.querySelector('#edit-partner-name') as HTMLInputElement).value.trim();
        const loveStartDate = loveDateField.getValue();
        if (!displayName || !partnerName || !loveStartDate) {
          showToast('Vui lòng điền đầy đủ thông tin!', 'error');
          throw new Error('Fields missing');
        }
        await updateProfile({ displayName, partnerName, loveStartDate });
        showToast('Đã lưu thông tin cặp đôi!', 'success');
        void loadProfile();
      },
    });
  }

  void loadProfile();
  const pageWithLifecycle = root as HTMLElement & {
    deactivate?: () => void;
    destroy?: () => void;
  };
  pageWithLifecycle.deactivate = () => {
    activeLocationPicker?.close();
  };
  pageWithLifecycle.destroy = () => {
    activeLocationPicker?.destroy();
    activeLocationPicker = null;
  };
  return root;
}
