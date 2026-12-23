// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toastMock = vi.fn();

vi.mock('../components/toast', () => ({
  showToast: (...args: unknown[]) => toastMock(...args),
}));

import {
  createAndroidNativeCta,
  isAndroidBrowser,
  isAndroidOs,
  resetLatestApkReleaseCacheForTest,
  triggerLatestApkDownload,
} from './android-apk-cta';
import { renderLoginPage } from '../pages/login';
import { renderOnboardingPage } from '../pages/onboarding';
import { renderInstallPage } from '../pages/install';

const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const ANDROID_NATIVE_WRAPPER_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 LoveCheckAndroidWrapper/0.0.7';
const IOS_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function setUserAgent(ua: string, platform?: string): void {
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: ua,
  });
  Object.defineProperty(navigator, 'userAgentData', {
    configurable: true,
    value: platform ? { platform } : undefined,
  });
}

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 15));
};

describe('Android Native APK detection & 1-tap CTA', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    resetLatestApkReleaseCacheForTest();
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '';
    delete (window as unknown as { LoveCheckAndroid?: unknown }).LoveCheckAndroid;

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });

    setUserAgent(DESKTOP_UA);
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        version: '0.0.7',
        tagName: 'v0.0.7',
        apkUrl: 'https://api.couple.io.vn/api/app-update/download/v0.0.7/app-release.apk',
        source: 'r2',
      }),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete (window as unknown as { LoveCheckAndroid?: unknown }).LoveCheckAndroid;
  });

  it('detects Android Web/PWA only and excludes iOS, desktop, and native APK wrapper', () => {
    setUserAgent(DESKTOP_UA);
    expect(isAndroidOs()).toBe(false);
    expect(isAndroidBrowser()).toBe(false);

    setUserAgent(IOS_SAFARI_UA);
    expect(isAndroidOs()).toBe(false);
    expect(isAndroidBrowser()).toBe(false);

    setUserAgent(ANDROID_CHROME_UA);
    expect(isAndroidOs()).toBe(true);
    expect(isAndroidBrowser()).toBe(true);

    // Client Hints platform fallback
    setUserAgent(DESKTOP_UA, 'Android');
    expect(isAndroidOs()).toBe(true);
    expect(isAndroidBrowser()).toBe(true);

    // Native Android wrapper via User-Agent
    setUserAgent(ANDROID_NATIVE_WRAPPER_UA);
    expect(isAndroidOs()).toBe(true);
    expect(isAndroidBrowser()).toBe(false);

    // Native Android wrapper via JS bridge
    setUserAgent(ANDROID_CHROME_UA);
    (window as unknown as { LoveCheckAndroid?: object }).LoveCheckAndroid = {};
    expect(isAndroidBrowser()).toBe(false);
  });

  it('returns null on non-Android or inside native APK, and renders CTA with auto-download on Android PWA/web', async () => {
    setUserAgent(IOS_SAFARI_UA);
    expect(createAndroidNativeCta({ variant: 'card' })).toBeNull();

    setUserAgent(ANDROID_NATIVE_WRAPPER_UA);
    expect(createAndroidNativeCta({ variant: 'compact' })).toBeNull();

    setUserAgent(ANDROID_CHROME_UA);
    const card = createAndroidNativeCta({ variant: 'card', id: 'test-android-card' });
    expect(card).not.toBeNull();
    document.body.appendChild(card!);
    await flush();

    expect(card!.textContent).toContain('Bạn sử dụng Android?');
    expect(card!.textContent).toContain('Tải xuống App Native tại đây');
    expect(card!.querySelector('.c-android-apk__ver')?.textContent).toBe('v0.0.7');

    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const createdLinks: Array<{ href: string; download: string }> = [];
    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      if (node instanceof HTMLAnchorElement) {
        createdLinks.push({ href: node.href, download: node.download });
      }
      return origAppend(node);
    });

    card!.querySelector<HTMLButtonElement>('#btn-download-android-native-apk')!.click();
    await flush();

    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(createdLinks[0]?.href).toBe('https://api.couple.io.vn/api/app-update/download/v0.0.7/app-release.apk');
    expect(createdLinks[0]?.download).toBe('CheckInLove-v0.0.7.apk');
    expect(toastMock).toHaveBeenCalledWith('Đang tải App Android mới nhất (v0.0.7)...', 'success');
  });

  it('falls back to direct latest APK mirror URL when metadata endpoints fail', async () => {
    setUserAgent(ANDROID_CHROME_UA);
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch;
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const result = await triggerLatestApkDownload();

    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(result.url).toMatch(/\/app-update\/download\/latest\/app-release\.apk$/);
    expect(toastMock).toHaveBeenCalledWith('Đang tải App Android mới nhất...', 'success');
  });

  it('mounts Android Native CTA on Login, Onboarding, and /install ONLY on Android web/PWA', async () => {
    setUserAgent(DESKTOP_UA);
    expect(renderLoginPage().querySelector('#login-android-apk-btn')).toBeNull();
    expect(renderOnboardingPage().querySelector('#onboarding-android-apk-btn')).toBeNull();
    expect(renderInstallPage().querySelector('#install-android-apk-card')).toBeNull();

    setUserAgent(ANDROID_CHROME_UA);
    const loginPage = renderLoginPage();
    const onboardingPage = renderOnboardingPage();
    const installPage = renderInstallPage();
    await flush();

    expect(loginPage.querySelector('#login-android-apk-btn')).not.toBeNull();
    expect(onboardingPage.querySelector('#onboarding-android-apk-btn')).not.toBeNull();
    expect(installPage.querySelector('#install-android-apk-card')).not.toBeNull();
    expect(installPage.textContent).toContain('Tải App Native Check IN Love');
  });
});
