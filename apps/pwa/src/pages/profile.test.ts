// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Couple, User } from '../api/types';

const mocks = vi.hoisted(() => ({
  getMe: vi.fn(),
  updateProfile: vi.fn(),
  uploadAvatar: vi.fn(),
  uploadPartnerAvatar: vi.fn(),
  isAndroidApp: vi.fn(),
  syncAndroidFcmNow: vi.fn(),
  testPushNotification: vi.fn(),
  showToast: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock('../router', async () => {
  const actual = await vi.importActual<typeof import('../router')>('../router');
  return {
    ...actual,
    navigate: mocks.navigate,
  };
});

vi.mock('../api/auth', () => ({
  getMe: mocks.getMe,
}));

vi.mock('../api/profile', () => ({
  updateProfile: mocks.updateProfile,
  uploadAvatar: mocks.uploadAvatar,
  uploadPartnerAvatar: mocks.uploadPartnerAvatar,
}));

vi.mock('../api/push', () => ({
  isAndroidApp: mocks.isAndroidApp,
  syncAndroidFcmNow: mocks.syncAndroidFcmNow,
  testPushNotification: mocks.testPushNotification,
}));

vi.mock('../components/toast', () => ({
  showToast: mocks.showToast,
}));

import { store } from '../store/index';
import { initDevHelper } from '../components/dev-helper';
import { renderProfilePage, restoreReminderOnLoad } from './profile';

const baseUser: User = {
  id: 'u-1',
  displayName: 'Minh Anh',
  partnerName: 'Gia Huy',
  email: 'minhanh@couple.io.vn',
  googleId: 'google-123',
  birthday: '2001-10-20',
  partnerBirthday: '2000-05-12',
  deviceId: 'dev-1',
  coupleId: 'c-1',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

const baseCouple: Couple = {
  id: 'c-1',
  code: 'LOVE88',
  streak: 14,
  totalDays: 400,
  loveStartDate: '2023-02-14',
  createdAt: '2023-02-14T00:00:00.000Z',
};

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10));
};

describe('Profile page & Dev push helper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    document.head.innerHTML = '<meta name="theme-color" content="#f8e2e7" id="meta-theme-color" />';
    document.body.innerHTML = '';

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });

    Element.prototype.scrollIntoView = vi.fn();

    mocks.isAndroidApp.mockReturnValue(false);
    mocks.getMe.mockResolvedValue({ user: baseUser, couple: baseCouple });
    mocks.updateProfile.mockResolvedValue({ user: baseUser, couple: baseCouple });
    mocks.syncAndroidFcmNow.mockResolvedValue(true);
    mocks.testPushNotification.mockResolvedValue({ message: 'OK push' });

    store.set({
      token: 'tok-1',
      theme: 'light',
      user: baseUser,
      couple: baseCouple,
    });
  });

  it('keeps restoreReminderOnLoad intact and removes reminder section from Profile while moving real push test to Dev panel', async () => {
    expect(() => restoreReminderOnLoad()).not.toThrow();

    const page = renderProfilePage();
    document.body.appendChild(page);
    await flush();

    expect(page.textContent).not.toContain('Thông báo & Nhắc hẹn');
    expect(page.querySelector('.reminder-card')).toBeNull();
    expect(page.querySelector('#btn-test-push')).toBeNull();

    // Real push test lives inside Dev helper panel
    mocks.isAndroidApp.mockReturnValue(true);
    initDevHelper();
    const devRoot = document.getElementById('dev-helper-root')!;
    expect(devRoot).not.toBeNull();
    expect(devRoot.querySelector('#dev-push-status')?.textContent).toContain('FCM');

    const testPushBtn = devRoot.querySelector<HTMLButtonElement>('#btn-test-push')!;
    expect(testPushBtn).not.toBeNull();
    expect(testPushBtn.textContent).toContain('Thử gửi thông báo');

    testPushBtn.click();
    await flush();

    expect(mocks.syncAndroidFcmNow).toHaveBeenCalledTimes(1);
    expect(mocks.testPushNotification).toHaveBeenCalledTimes(1);
    expect(mocks.showToast).toHaveBeenCalledWith('OK push', 'success');
  });

  it('mounts Android APK card ONLY when isAndroidApp() is true and hides it on web/PWA', async () => {
    mocks.isAndroidApp.mockReturnValue(false);
    const webPage = renderProfilePage();
    document.body.appendChild(webPage);
    await flush();

    expect(webPage.querySelector('#check-apk-update-btn')).toBeNull();
    expect(webPage.querySelector('#apk-update-status')).toBeNull();

    document.body.innerHTML = '';
    mocks.isAndroidApp.mockReturnValue(true);
    const androidPage = renderProfilePage();
    document.body.appendChild(androidPage);
    await flush();

    const apkStatus = androidPage.querySelector('#apk-update-status');
    expect(apkStatus).not.toBeNull();
    expect(apkStatus?.textContent).toBe('Xem có bản mới của app Android không');
    expect(androidPage.querySelector('#check-apk-update-btn')).not.toBeNull();
    expect(androidPage.querySelector('#profile-android-apk-card')).toBeNull();

    // On Android browser / PWA (not native APK): show 1-tap Native APK download card instead
    document.body.innerHTML = '';
    mocks.isAndroidApp.mockReturnValue(false);
    const origUa = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    });
    const androidWebPage = renderProfilePage();
    document.body.appendChild(androidWebPage);
    await flush();

    expect(androidWebPage.querySelector('#check-apk-update-btn')).toBeNull();
    const nativeCard = androidWebPage.querySelector('#profile-android-apk-card');
    expect(nativeCard).not.toBeNull();
    expect(nativeCard?.textContent).toContain('Bạn sử dụng Android?');
    expect(nativeCard?.textContent).toContain('Tải xuống App Native tại đây');

    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: origUa,
    });
  });

  it('replaces all 3 native date inputs with createDateField wheel sheets and wires hero birthday pills', async () => {
    const page = renderProfilePage();
    document.body.appendChild(page);
    await flush();

    expect(page.querySelectorAll('input[type="date"]').length).toBe(0);

    const selfBtn = page.querySelector<HTMLButtonElement>('#birthday-self')!;
    const partnerBtn = page.querySelector<HTMLButtonElement>('#birthday-partner')!;
    expect(selfBtn.tagName).toBe('BUTTON');
    expect(partnerBtn.tagName).toBe('BUTTON');
    expect(selfBtn.textContent).toContain('20/10/2001');
    expect(partnerBtn.textContent).toContain('12/05/2000');

    // Hero pill scrolls to birthday card and opens sheet for #birthday-self
    const myBdayPill = page.querySelector<HTMLButtonElement>('#btn-my-bday-pill')!;
    myBdayPill.click();
    await flush();

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    const sheet = document.querySelector('.c-date-sheet');
    expect(sheet).not.toBeNull();
    expect(sheet?.textContent).toContain('Sinh nhật của bạn');
    document.querySelector<HTMLButtonElement>('.c-date-sheet__confirm')?.click();
    await flush();

    // Open Edit Profile modal and verify #edit-love-date uses createDateField (zero input[type="date"])
    const editRow = Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Chỉnh sửa thông tin'),
    )!;
    editRow.click();
    await flush();

    const modal = document.querySelector('.modal-backdrop, .c-modal-backdrop, [role="dialog"]')!;
    expect(modal).not.toBeNull();
    expect(document.querySelectorAll('input[type="date"]').length).toBe(0);
    const editLoveDateBtn = document.querySelector<HTMLButtonElement>('#edit-love-date')!;
    expect(editLoveDateBtn.tagName).toBe('BUTTON');
    expect(editLoveDateBtn.textContent).toContain('14/02/2023');
  });

  it('mounts createAccentPicker instead of legacy 6-swatch grid and fires toast on commit', async () => {
    const page = renderProfilePage();
    document.body.appendChild(page);
    await flush();

    expect(page.querySelector('.p-accent-grid')).toBeNull();
    const picker = page.querySelector('.c-accent-picker');
    expect(picker).not.toBeNull();

    const swatch = picker?.querySelector<HTMLButtonElement>('[role="radio"]');
    expect(swatch).not.toBeNull();
    swatch?.click();
    expect(mocks.showToast).toHaveBeenCalled();
  });

  it('renders exact approved Vietnamese copy verbatim across Google, email, and couple-code auth states', async () => {
    const page = renderProfilePage();
    document.body.appendChild(page);
    await flush();

    const text = page.textContent || '';
    expect(page.querySelector('.p-profile-header p')?.textContent).toBe(
      'Thông tin, giao diện và kỷ niệm của hai đứa',
    );
    expect(text).toContain('Đổi tên và ngày yêu nhau');
    expect(text).toContain('Nơi đã đi và nơi muốn đi cùng nhau');
    expect(text).toContain('Thiệp bí mật');
    expect(text).toContain('Thiệp đã nhận và thiệp tự làm tặng người ấy');
    expect(text).toContain('Giao diện');
    expect(text).toContain('Chọn sáng, tối hoặc theo điện thoại');
    expect(text).toContain('Màu nhấn chủ đạo');
    expect(text).toContain('Tự chọn màu nhấn yêu thích riêng');
    expect(text).toContain('Bớt hiệu ứng động');
    expect(text).toContain('Đỡ giật, đỡ tốn pin');
    expect(text).toContain('Tài khoản');
    expect(text).toContain('Cách đăng nhập');
    expect(text).toContain('Bạn đang đăng nhập bằng Google');
    expect(text).toContain('Thêm app ra màn hình chính');
    expect(text).toContain('Cách cài về iPhone hoặc Android');
    expect(text).toContain('Đăng xuất khỏi thiết bị này');
    expect(text).not.toContain('Chỉ thoát trên máy này, dữ liệu vẫn được giữ');

    for (const jargon of ['WCAG', 'PWA', 'Identity', 'cục bộ', 'máy chủ']) {
      expect(text).not.toContain(jargon);
    }

    // Email login state
    const emailUser: User = { ...baseUser, googleId: undefined, email: 'capdoi@love.vn' };
    mocks.getMe.mockResolvedValueOnce({ user: emailUser, couple: baseCouple });
    store.set({ user: emailUser });
    document.body.replaceChildren(renderProfilePage());
    await flush();
    expect(document.body.textContent).toContain('Bạn đang đăng nhập bằng email (capdoi@love.vn)');

    // Couple code login state
    const codeUser: User = { ...baseUser, googleId: undefined, email: undefined };
    mocks.getMe.mockResolvedValueOnce({ user: codeUser, couple: baseCouple });
    store.set({ user: codeUser });
    document.body.replaceChildren(renderProfilePage());
    await flush();
    expect(document.body.textContent).toContain('Bạn đang đăng nhập bằng mã cặp đôi');
  });
});
