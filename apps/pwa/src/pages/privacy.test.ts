// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../store/index';

const startOnboardingMock = vi.fn().mockResolvedValue({
  token: 'jwt-real-token',
  user: {
    id: 'u1',
    displayName: 'Minh',
    partnerName: 'Linh',
    email: 'minh@example.com',
    coupleId: 'c1',
    role: 'user',
    status: 'active',
    reminderEnabled: false,
    reminderTime: '20:30',
    reminderTimezone: 'Asia/Ho_Chi_Minh',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  couple: {
    id: 'c1',
    code: 'LOVE26',
    loveStartDate: '2024-02-14',
    streak: 0,
    lastCheckinDate: null,
    memberIds: ['u1'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
});

vi.mock('../api/auth', () => ({
  sendOtp: vi.fn(),
  verifyOtp: vi.fn(),
  startOnboarding: (...args: unknown[]) => startOnboardingMock(...args),
  loginWithGoogle: vi.fn(),
  getMe: vi.fn().mockResolvedValue({
    user: {
      id: 'u1',
      displayName: 'Minh',
      partnerName: 'Linh',
      email: 'minh@example.com',
      coupleId: 'c1',
      role: 'user',
      status: 'active',
    },
    couple: {
      id: 'c1',
      code: 'LOVE26',
      loveStartDate: '2024-02-14',
      streak: 1,
      lastCheckinDate: null,
      memberIds: ['u1'],
    },
  }),
  updateProfile: vi.fn(),
  uploadAvatar: vi.fn(),
}));

import { renderPrivacyPage } from './privacy';
import { renderProfilePage } from './profile';
import { renderOnboardingPage } from './onboarding';

describe('Privacy Policy (VN PDPL 91/2025/QH15), MIT Attribution & Onboarding Consent', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '';
    store.set({ token: null, user: null, couple: null });
    startOnboardingMock.mockClear();

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
  });

  it('renders plain-language Privacy Policy complying with VN Law 91/2025/QH15, without 1.2 or internal tech jargon, and includes vnlogos MIT notice', () => {
    const page = renderPrivacyPage();
    const text = page.textContent || '';

    // Removed section 1.2 and internal backend jargon
    expect(text).not.toContain('Nội dung cặp đôi');
    expect(text).not.toContain('HMAC');
    expect(text).not.toContain('JWT');
    expect(text).not.toContain('couple_id');
    expect(text).not.toContain('Durable Objects');
    expect(text).not.toContain('HSTS');

    // Updated @boi Gemini API + Workers AI fallback statement & simplified Cloudflare line
    expect(text).toContain('số ngày yêu nhau');
    expect(text).toContain('Google Gemini API');
    expect(text).toContain('Cloudflare Workers AI');
    expect(text).toContain('Check IN Love không tự sử dụng tin nhắn của bạn để huấn luyện AI');
    expect(text).toContain('Cloudflare: Hạ tầng lưu trữ dữ liệu, hình ảnh, vận hành kết nối thời gian thực và xử lý dự phòng cho trợ lý @boi.');

    // Vietnam PDPL 91/2025/QH15 & Decree 356/2025/ND-CP mandatory notices
    expect(text).toContain('91/2025/QH15');
    expect(text).toContain('72 giờ');
    expect(text).toContain('02 ngày làm việc');
    expect(text).toContain('10–15 ngày');
    expect(text).toContain('15 ngày');
    expect(text).toContain('20–30 ngày');
    expect(text).toContain('16 tuổi trở lên');
    expect(text).toContain('ngoài lãnh thổ Việt Nam');

    // vnlogos MIT & trademark attribution moved into /privacy
    expect(text).toContain('vnlogos');
    expect(text).toContain('giấy phép MIT');
    expect(text).toContain('Nguyễn Văn Rin');
    expect(text).toContain('support@aiths.cloud');
  });

  it('does not render the old vnlogos attribution footer on the Profile page', () => {
    const profilePage = renderProfilePage();
    expect(profilePage.querySelector('.p-profile-attribution')).toBeNull();
    expect(profilePage.textContent || '').not.toContain('vnlogos');
  });

  it('enforces explicit unchecked privacy consent in Onboarding and opens policy modal in-place', async () => {
    sessionStorage.setItem('google_authenticated_user', 'true');
    sessionStorage.setItem('dev_onboarding_step', '3');
    sessionStorage.setItem('dev_onboarding_displayName', 'Minh');
    sessionStorage.setItem('dev_onboarding_partnerName', 'Linh');
    sessionStorage.setItem('dev_onboarding_coupleCode', 'LOVE26');

    const root = renderOnboardingPage({ mode: 'google' });
    document.body.appendChild(root);

    const checkbox = root.querySelector<HTMLInputElement>('#onboarding-privacy-consent')!;
    const consentLabel = root.querySelector<HTMLLabelElement>('.p-auth-consent')!;
    expect(checkbox).not.toBeNull();
    // Must never be pre-checked
    expect(checkbox.checked).toBe(false);

    const finishBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Mở không gian hai đứa'),
    )!;
    const skipBtn = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Thiết lập sau'),
    )!;

    // Blocked when unchecked
    finishBtn.click();
    skipBtn.click();
    expect(startOnboardingMock).not.toHaveBeenCalled();
    expect(consentLabel.classList.contains('is-invalid')).toBe(true);

    // Clicking policy link opens in-place modal without leaving Onboarding
    const policyLink = root.querySelector<HTMLAnchorElement>('#onboarding-privacy-modal-link')!;
    policyLink.click();
    const modalOverlay = document.querySelector('.c-modal-overlay-v2');
    expect(modalOverlay).not.toBeNull();
    expect(modalOverlay?.textContent || '').toContain('91/2025/QH15');
    expect(modalOverlay?.textContent || '').toContain('vnlogos');

    // Ticking consent clears error and allows account creation
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    expect(consentLabel.classList.contains('is-invalid')).toBe(false);

    finishBtn.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(startOnboardingMock).toHaveBeenCalledTimes(1);
  });
});
