import '../styles/10-components/android-apk-cta.css';
import { getApiUrl } from '../api/client';
import { isAndroidApp } from '../api/push';
import { showToast } from '../components/toast';
import { iconMarkup } from './icons/icons';
import { triggerHaptic } from './haptics';
import { sanitizeUrl } from '../utils/html';

export const GITHUB_RELEASE_API = 'https://api.github.com/repos/aiThss/check-in-love/releases/latest';
export const GITHUB_RELEASES_PAGE = 'https://github.com/aiThss/check-in-love/releases/latest';
const DEFAULT_DIRECT_LATEST_APK_URL = 'https://api.couple.io.vn/api/app-update/download/latest/app-release.apk';
const RELEASE_CACHE_TTL_MS = 60_000;

interface ApiAppUpdateRelease {
  version?: string;
  tagName?: string;
  apkUrl?: string;
  mirrorApkUrl?: string;
  githubApkUrl?: string;
  source?: 'r2' | 'github';
}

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

export interface LatestApkReleaseInfo {
  latestVersion: string;
  updateUrl: string;
  isApkAsset: boolean;
  sourceLabel: string;
}

let cachedRelease: { data: LatestApkReleaseInfo; fetchedAt: number } | null = null;
let inflightFetch: Promise<LatestApkReleaseInfo> | null = null;

export function resetLatestApkReleaseCacheForTest(): void {
  cachedRelease = null;
  inflightFetch = null;
}

export function normalizeApkVersionString(version?: string): string {
  return (version || '').trim().replace(/^v/i, '');
}

/**
 * Detects whether the user is on an Android device (phone/tablet) regardless of
 * whether they are inside the native APK wrapper or a mobile browser/PWA.
 */
export function isAndroidOs(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  if (typeof uaData?.platform === 'string' && /android/i.test(uaData.platform)) {
    return true;
  }
  return /android/i.test(navigator.userAgent || '');
}

/**
 * True ONLY on Android devices browsing via Web or installed PWA (NOT inside the native APK).
 */
export function isAndroidBrowser(): boolean {
  return isAndroidOs() && !isAndroidApp();
}

export function getDirectLatestApkDownloadUrl(): string {
  const apiBase = getApiUrl().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(apiBase)) {
    return `${apiBase}/app-update/download/latest/app-release.apk`;
  }
  return DEFAULT_DIRECT_LATEST_APK_URL;
}

export function isDirectApkDownloadUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.endsWith('.apk') || lower.includes('/app-update/download/');
}

async function fetchLatestApkReleaseUncached(): Promise<LatestApkReleaseInfo> {
  // Primary: Cloudflare Edge API + R2 APK mirror (fast in VN, no GitHub rate limit)
  try {
    const apiBase = getApiUrl().replace(/\/+$/, '');
    const apiRes = await fetch(`${apiBase}/app-update/latest`, { cache: 'no-store' });
    if (apiRes.ok) {
      const data = (await apiRes.json()) as ApiAppUpdateRelease;
      const latestVersion = normalizeApkVersionString(data.version || data.tagName);
      const rawUrl = data.apkUrl || data.mirrorApkUrl || data.githubApkUrl || GITHUB_RELEASES_PAGE;
      const updateUrl = sanitizeUrl(rawUrl, { requireHttps: true }) || GITHUB_RELEASES_PAGE;
      if (latestVersion) {
        return {
          latestVersion,
          updateUrl,
          isApkAsset: isDirectApkDownloadUrl(updateUrl),
          sourceLabel: data.source === 'r2' ? 'Check IN Love' : 'GitHub',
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
  const latestVersion = normalizeApkVersionString(release.tag_name || release.name);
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

export async function fetchLatestApkRelease(options?: { bypassCache?: boolean }): Promise<LatestApkReleaseInfo> {
  const now = Date.now();
  if (!options?.bypassCache && cachedRelease && now - cachedRelease.fetchedAt < RELEASE_CACHE_TTL_MS) {
    return cachedRelease.data;
  }
  if (!options?.bypassCache && inflightFetch) {
    return inflightFetch;
  }

  const promise = fetchLatestApkReleaseUncached()
    .then((data) => {
      cachedRelease = { data, fetchedAt: Date.now() };
      return data;
    })
    .finally(() => {
      if (inflightFetch === promise) inflightFetch = null;
    });

  if (!options?.bypassCache) {
    inflightFetch = promise;
  }
  return promise;
}

function startBrowserDownload(url: string, filename: string): void {
  if (isDirectApkDownloadUrl(url)) {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Resolves the latest release APK URL (using cached/prefetched metadata when available,
 * falling back to our direct `/api/app-update/download/latest/app-release.apk` mirror)
 * and immediately triggers the browser's native download manager.
 */
export async function triggerLatestApkDownload(): Promise<{ version: string; url: string }> {
  let version = '';
  let url = getDirectLatestApkDownloadUrl();

  try {
    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2500));
    const resolved = await Promise.race([fetchLatestApkRelease(), timeout]);
    if (resolved?.updateUrl) {
      version = resolved.latestVersion;
      url = resolved.updateUrl;
    }
  } catch {
    // Keep direct latest R2 mirror fallback URL
  }

  const filename = version ? `CheckInLove-v${version}.apk` : 'CheckInLove-latest.apk';
  startBrowserDownload(url, filename);
  showToast(
    version
      ? `Đang tải App Android mới nhất (v${version})...`
      : 'Đang tải App Android mới nhất...',
    'success',
  );
  return { version, url };
}

export interface AndroidNativeCtaOptions {
  variant?: 'card' | 'compact';
  id?: string;
}

/**
 * Renders the Android Native APK download prompt ONLY on Android web/PWA
 * (`isAndroidOs() && !isAndroidApp()`). Returns `null` on iOS, desktop, and inside the native APK.
 */
export function createAndroidNativeCta(options: AndroidNativeCtaOptions = {}): HTMLElement | null {
  if (!isAndroidBrowser()) return null;

  const variant = options.variant ?? 'card';
  let verEl: HTMLElement | null = null;
  let actionBtn: HTMLButtonElement;
  let labelEl: HTMLElement;
  let container: HTMLElement;

  const defaultCtaText = 'Tải xuống App Native tại đây';

  if (variant === 'compact') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'c-android-apk-banner';
    if (options.id) btn.id = options.id;
    btn.setAttribute('data-android-native-cta', 'compact');
    btn.innerHTML = `
      <span class="c-android-apk-banner__icon" aria-hidden="true">${iconMarkup('install', { size: 20 })}</span>
      <span class="c-android-apk-banner__text">
        <span class="c-android-apk-banner__eyebrow">
          <span>Bạn sử dụng Android?</span>
          <span class="c-android-apk__ver" hidden></span>
        </span>
        <span class="c-android-apk-banner__cta">${defaultCtaText}</span>
      </span>
      <span class="c-android-apk-banner__trail" aria-hidden="true">${iconMarkup('download', { size: 16 })}</span>
    `;
    container = btn;
    actionBtn = btn;
    verEl = btn.querySelector<HTMLElement>('.c-android-apk__ver');
    labelEl = btn.querySelector<HTMLElement>('.c-android-apk-banner__cta')!;
  } else {
    const card = document.createElement('div');
    card.className = 'c-android-apk-card';
    if (options.id) card.id = options.id;
    card.setAttribute('data-android-native-cta', 'card');
    card.innerHTML = `
      <div class="c-android-apk-card__head">
        <span class="c-android-apk-card__icon" aria-hidden="true">${iconMarkup('install', { size: 20 })}</span>
        <div class="c-android-apk-card__copy">
          <div class="c-android-apk-card__title-row">
            <strong class="c-android-apk-card__title">Bạn sử dụng Android?</strong>
            <span class="c-android-apk__ver" hidden></span>
          </div>
          <span class="c-android-apk-card__sub">Cài ứng dụng riêng để nhận thông báo nhanh và mượt hơn</span>
        </div>
      </div>
      <button type="button" class="c-android-apk-card__btn" id="btn-download-android-native-apk">
        ${iconMarkup('download', { size: 16 })}
        <span class="c-android-apk-card__btn-label">${defaultCtaText}</span>
      </button>
    `;
    container = card;
    actionBtn = card.querySelector<HTMLButtonElement>('.c-android-apk-card__btn')!;
    verEl = card.querySelector<HTMLElement>('.c-android-apk__ver');
    labelEl = card.querySelector<HTMLElement>('.c-android-apk-card__btn-label')!;
  }

  const applyVersion = (version: string): void => {
    if (!verEl || !version) return;
    verEl.textContent = `v${version}`;
    verEl.hidden = false;
  };

  // Prefetch latest release metadata silently so tap-to-download is instant
  void fetchLatestApkRelease()
    .then((info) => {
      if (container.isConnected || verEl) {
        applyVersion(info.latestVersion);
      }
    })
    .catch(() => {
      // Direct fallback URL still works even if metadata fetch fails
    });

  let downloading = false;
  actionBtn.addEventListener('click', () => {
    if (downloading) return;
    downloading = true;
    triggerHaptic('tap');
    actionBtn.disabled = true;
    labelEl.textContent = 'Đang bắt đầu tải APK...';

    void triggerLatestApkDownload()
      .then(({ version }) => {
        if (version) applyVersion(version);
        labelEl.textContent = version ? `Đang tải bản v${version}...` : 'Đang tải bản mới nhất...';
      })
      .finally(() => {
        window.setTimeout(() => {
          downloading = false;
          actionBtn.disabled = false;
          labelEl.textContent = defaultCtaText;
        }, 2200);
      });
  });

  return container;
}
