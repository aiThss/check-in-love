import '../styles/20-pages/auth.css';
import '../styles/20-pages/auth-motion.css';
import '../styles/20-pages/onboarding-date.css';
import { navigate } from '../router';
import { createThemeToggleButton } from '../components/theme-toggle';
import { store } from '../store/index';
import { startOnboarding, sendOtp, verifyOtp, loginWithGoogle } from '../api/auth';
import { ApiError } from '../api/client';
import { showToast } from '../components/toast';
import { showModal } from '../components/modal';
import { createPrivacyPolicySections } from './privacy';
import { MOCK_PREVIEW_TOKEN, seedMockPreviewData } from '../dev/mock-data';
import { iconMarkup, type IconName } from '../ui/icons/icons';
import { createBadge, createButton, createIconButton } from '../ui/primitives';
import { triggerHaptic } from '../ui/haptics';
import { isLocalDevHostname, mountGoogleSignInButton } from '../ui/google-signin';
import { createDateWheel, formatDateVietnamese, formatIsoDateLocal } from '../ui/date-wheel';
import { createAndroidNativeCta } from '../ui/android-apk-cta';

const DEMO_OTP_PIN = '123456';

function generateDeviceId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function getOrCreateDeviceId(): string {
  const key = 'lovecheck_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = generateDeviceId();
    localStorage.setItem(key, id);
  }
  return id;
}

function calcDaysTogether(dateStr: string): number {
  if (!dateStr) return 0;
  const parts = dateStr.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return 0;
  const start = new Date(parts[0], parts[1] - 1, parts[2]);
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = todayMidnight.getTime() - start.getTime();
  return Math.max(0, Math.round(diff / (1000 * 60 * 60 * 24)));
}

export type OnboardingMode = 'email' | 'google';

export function renderOnboardingPage(options: { mode?: OnboardingMode } = {}): HTMLElement {
  const deviceId = getOrCreateDeviceId();

  const savedStep = sessionStorage.getItem('dev_onboarding_step');
  let currentStep = savedStep !== null ? Math.max(0, Math.min(4, parseInt(savedStep, 10))) : 0;
  const TOTAL_STEPS = 5;

  let isGoogleUser =
    options.mode === 'google'
    || sessionStorage.getItem('google_authenticated_user') === 'true'
    || Boolean(store.get().user?.googleId);

  const formData = {
    displayName: sessionStorage.getItem('dev_onboarding_displayName') || store.get().user?.displayName || '',
    partnerName: sessionStorage.getItem('dev_onboarding_partnerName') || '',
    coupleCode: sessionStorage.getItem('dev_onboarding_coupleCode') || '',
    loveStartDate: sessionStorage.getItem('dev_onboarding_loveStartDate') || '',
    email: sessionStorage.getItem('dev_onboarding_email') || store.get().user?.email || '',
    password: '',
    otpCode: '',
    // Mandatory account connection when not Google-authenticated
    useAccount: !isGoogleUser,
    emailVerified: isGoogleUser,
    // Explicit privacy consent (must remain unchecked by default per Vietnam PDPL 91/2025/QH15)
    privacyAccepted: false,
  };

  // If browser refreshed on OTP or Date step before account was authenticated, return to Step 3 so password can be entered
  if (!isGoogleUser && currentStep >= 3 && (!formData.email || !formData.password)) {
    currentStep = 2;
  }

  const root = document.createElement('div');
  root.className = 'page-no-nav p-auth animate-fade-in';

  function renderStepShell(
    emblemOrNode: IconName | HTMLElement,
    title: string,
    subtitle: string,
    cardBody: HTMLElement,
    footerNode?: HTMLElement,
  ): void {
    root.replaceChildren();

    const visibleSteps = isGoogleUser ? TOTAL_STEPS - 1 : TOTAL_STEPS;
    const stepDisplay = Math.min(visibleSteps, currentStep + 1);
    const ratio = Math.max(0.2, Math.min(1, stepDisplay / visibleSteps));

    const topBar = document.createElement('header');
    topBar.className = 'p-auth-topbar';

    const leftSlot = document.createElement('div');
    if (currentStep > 0) {
      leftSlot.appendChild(
        createIconButton({
          icon: 'back',
          ariaLabel: 'Quay lại bước trước',
          onClick: () => {
            if (currentStep === 4 && (isGoogleUser || formData.emailVerified)) {
              currentStep = 2;
            } else {
              currentStep = Math.max(0, currentStep - 1);
            }
            triggerHaptic('tap');
            renderCurrentStep();
          },
        }),
      );
    }

    const progress = document.createElement('div');
    progress.className = 'p-auth-progress';
    progress.innerHTML = `
      <div class="p-auth-progress__track"><div class="p-auth-progress__bar" style="transform:scaleX(${ratio})"></div></div>
      <span class="p-auth-progress__label">Bước ${stepDisplay} / ${visibleSteps}</span>
    `;

    const rightSlot = document.createElement('div');
    rightSlot.style.justifySelf = 'end';
    rightSlot.appendChild(createThemeToggleButton());

    topBar.append(leftSlot, progress, rightSlot);
    root.appendChild(topBar);

    const centerWrap = document.createElement('main');
    centerWrap.style.cssText = 'display:flex;flex-direction:column;gap:18px;margin:auto 0;';

    const hero = document.createElement('div');
    hero.className = 'p-auth-hero';

    if (typeof emblemOrNode === 'string') {
      const emblem = document.createElement('div');
      emblem.className = 'p-auth-emblem';
      emblem.innerHTML = iconMarkup(emblemOrNode, { size: 32, variant: 'filled' });
      hero.appendChild(emblem);
    } else {
      hero.appendChild(emblemOrNode);
    }

    const titleEl = document.createElement('h1');
    titleEl.className = 'p-auth-title';
    titleEl.textContent = title;

    const subEl = document.createElement('p');
    subEl.className = 'p-auth-sub';
    subEl.textContent = subtitle;

    hero.append(titleEl, subEl);

    const card = document.createElement('div');
    card.className = 'p-auth-card u-grain-surface';
    card.appendChild(cardBody);

    centerWrap.append(hero, card);
    root.appendChild(centerWrap);

    if (footerNode) {
      root.appendChild(footerNode);
    } else {
      const spacer = document.createElement('div');
      root.appendChild(spacer);
    }
  }

  // ── Step 1: Display Name ──
  function renderStep1(): void {
    const body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'c-input';
    input.placeholder = 'Ví dụ: Minh, Linh, Bảo...';
    input.setAttribute('aria-label', 'Tên hiển thị của bạn');
    input.value = formData.displayName;
    input.maxLength = 30;
    input.style.cssText = 'text-align:center;font-size:18px;font-weight:600;min-height:52px;';
    input.addEventListener('input', () => {
      formData.displayName = input.value.trim();
    });

    const goNext = () => {
      if (!formData.displayName) {
        showToast('Hãy nhập tên của bạn trước nhé', 'error');
        input.focus();
        return;
      }
      triggerHaptic('tap');
      currentStep++;
      renderCurrentStep();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') goNext();
    });

    const nextBtn = createButton({
      label: 'Tiếp tục',
      variant: 'primary',
      pill: true,
      block: true,
      trailingIcon: 'chevron-right',
      onClick: goNext,
    });

    body.append(input, nextBtn.element);

    let footer: HTMLElement | undefined;
    if (!isGoogleUser) {
      footer = document.createElement('footer');
      footer.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
      footer.appendChild(
        createButton({
          label: 'Đã có tài khoản? Đăng nhập',
          variant: 'ghost',
          pill: true,
          block: true,
          leadingIcon: 'user',
          onClick: () => navigate('/login', true),
        }).element,
      );
      const androidNativeCta = createAndroidNativeCta({
        variant: 'compact',
        id: 'onboarding-android-apk-btn',
      });
      if (androidNativeCta) {
        footer.appendChild(androidNativeCta);
      }
      const privacyLink = document.createElement('p');
      privacyLink.style.cssText = 'text-align:center;font-size:12px;color:var(--ink-3);margin:2px 0 0;';
      privacyLink.innerHTML = '<a href="/privacy" style="color:var(--accent-700);font-weight:600;text-decoration:none;">Chính sách bảo mật &amp; Quyền riêng tư</a>';
      footer.appendChild(privacyLink);
    }

    renderStepShell(
      'user',
      'Tên của bạn là gì?',
      'Chúng mình sẽ dùng tên này trên mọi tấm ảnh Polaroid và tin nhắn.',
      body,
      footer,
    );
    requestAnimationFrame(() => input.focus());
  }

  // ── Step 2: Partner Name ──
  function renderStep2(): void {
    const body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'c-input';
    input.placeholder = 'Tên thương gọi của người ấy';
    input.setAttribute('aria-label', 'Tên người ấy');
    input.value = formData.partnerName;
    input.maxLength = 30;
    input.style.cssText = 'text-align:center;font-size:18px;font-weight:600;min-height:52px;';
    input.addEventListener('input', () => {
      formData.partnerName = input.value.trim();
    });

    const goNext = () => {
      if (!formData.partnerName) {
        showToast('Hãy nhập tên người thương nhé', 'error');
        input.focus();
        return;
      }
      triggerHaptic('tap');
      currentStep++;
      renderCurrentStep();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') goNext();
    });

    body.append(
      input,
      createButton({
        label: 'Tiếp tục',
        variant: 'primary',
        pill: true,
        block: true,
        trailingIcon: 'chevron-right',
        onClick: goNext,
      }).element,
    );

    renderStepShell(
      'couple',
      'Người thương của bạn tên gì?',
      'Gọi theo tên thân mật nhất mà hai đứa vẫn hay dành cho nhau.',
      body,
    );
    requestAnimationFrame(() => input.focus());
  }

  // ── Step 3: Couple Code + MANDATORY Email/Password OR Google OAuth ──
  function renderStep3(): void {
    const body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

    const boxCount = 6;
    formData.coupleCode = formData.coupleCode.slice(0, boxCount);
    const codeHead = document.createElement('div');
    codeHead.className = 'p-onboard-section-label';
    const codeLabel = document.createElement('span');
    codeLabel.textContent = 'Mã ghép đôi (6 ký tự)';
    codeHead.append(codeLabel);
    body.appendChild(codeHead);

    const boxesContainer = document.createElement('div');
    boxesContainer.className = 'p-otp-grid';
    let codeBoxes: HTMLInputElement[] = [];

    const syncCodeFromBoxes = () => {
      formData.coupleCode = codeBoxes.map((b) => b.value).join('').toUpperCase();
    };

    const buildCodeBoxes = () => {
      boxesContainer.replaceChildren();
      codeBoxes = [];
      for (let i = 0; i < boxCount; i++) {
        const cell = document.createElement('input');
        cell.type = 'text';
        cell.maxLength = 1;
        cell.className = 'p-otp-cell';
        cell.setAttribute('aria-label', `Ký tự mã ghép đôi ${i + 1}`);
        cell.value = formData.coupleCode[i] ?? '';

        cell.addEventListener('input', () => {
          const clean = cell.value.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(-1);
          cell.value = clean;
          syncCodeFromBoxes();
          if (clean && i < codeBoxes.length - 1) {
            codeBoxes[i + 1]?.focus();
          }
        });

        cell.addEventListener('keydown', (e) => {
          if (e.key === 'Backspace' && !cell.value && i > 0) {
            codeBoxes[i - 1]?.focus();
          }
        });

        cell.addEventListener('paste', (e) => {
          e.preventDefault();
          const raw = (e.clipboardData?.getData('text') || '')
            .replace(/[^A-Z0-9]/gi, '')
            .toUpperCase()
            .slice(0, boxCount);
          if (!raw) return;
          raw.split('').forEach((ch, idx) => {
            if (codeBoxes[idx]) codeBoxes[idx].value = ch;
          });
          syncCodeFromBoxes();
          codeBoxes[Math.min(raw.length, codeBoxes.length - 1)]?.focus();
        });

        codeBoxes.push(cell);
        boxesContainer.appendChild(cell);
      }
    };

    buildCodeBoxes();
    body.appendChild(boxesContainer);

    let emailInput: HTMLInputElement | null = null;
    let passwordInput: HTMLInputElement | null = null;

    if (isGoogleUser) {
      formData.useAccount = false;
      formData.emailVerified = true;

      const connectedBox = document.createElement('div');
      connectedBox.className = 'p-onboard-google-connected';
      connectedBox.innerHTML = `
        ${iconMarkup('google', { size: 20 })}
        <div class="p-onboard-google-connected__body">
          <span>Đã xác thực tài khoản Google</span>
          <span class="p-onboard-google-connected__email"></span>
        </div>
      `;
      const emailSpan = connectedBox.querySelector('.p-onboard-google-connected__email');
      if (emailSpan) emailSpan.textContent = formData.email || store.get().user?.email || 'Tài khoản Google của bạn';
      body.appendChild(connectedBox);

      body.appendChild(
        createButton({
          label: 'Tiếp tục chọn ngày kỷ niệm',
          variant: 'primary',
          pill: true,
          block: true,
          trailingIcon: 'chevron-right',
          onClick: () => {
            syncCodeFromBoxes();
            if (!formData.coupleCode || formData.coupleCode.length !== 6) {
              showToast('Mã ghép đôi cần đủ 6 ký tự', 'error');
              codeBoxes[0]?.focus();
              return;
            }
            triggerHaptic('tap');
            currentStep = 3;
            renderCurrentStep();
          },
        }).element,
      );
    } else {
      formData.useAccount = true;

      const authBox = document.createElement('div');
      authBox.className = 'p-onboard-auth-box';

      const authHead = document.createElement('div');
      authHead.className = 'p-onboard-section-label';
      authHead.innerHTML = `<span>Tài khoản bảo mật (bắt buộc)</span>`;
      authBox.appendChild(authHead);

      const emailWrap = document.createElement('div');
      emailWrap.className = 'p-auth-input-wrap';
      emailWrap.innerHTML = `<span class="p-auth-input-wrap__lead">${iconMarkup('mail', { size: 20 })}</span>`;
      emailInput = document.createElement('input');
      emailInput.type = 'email';
      emailInput.className = 'c-input';
      emailInput.placeholder = 'Email của bạn (bắt buộc)';
      emailInput.autocomplete = 'email';
      emailInput.setAttribute('aria-label', 'Email của bạn');
      emailInput.value = formData.email;
      emailInput.addEventListener('input', () => {
        const nextEmail = emailInput!.value.trim();
        if (nextEmail !== formData.email) {
          formData.emailVerified = false;
          formData.otpCode = '';
        }
        formData.email = nextEmail;
      });
      emailWrap.appendChild(emailInput);

      const pwdWrap = document.createElement('div');
      pwdWrap.className = 'p-auth-input-wrap p-auth-input-wrap--trail';
      pwdWrap.innerHTML = `<span class="p-auth-input-wrap__lead">${iconMarkup('lock', { size: 20 })}</span>`;
      passwordInput = document.createElement('input');
      passwordInput.type = 'password';
      passwordInput.className = 'c-input';
      passwordInput.placeholder = 'Mật khẩu (tối thiểu 6 ký tự)';
      passwordInput.autocomplete = 'new-password';
      passwordInput.setAttribute('aria-label', 'Mật khẩu');
      passwordInput.value = formData.password;
      passwordInput.addEventListener('input', () => {
        formData.password = passwordInput!.value;
      });

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = 'p-auth-eye-btn';
      eyeBtn.setAttribute('aria-pressed', 'false');
      eyeBtn.setAttribute('aria-label', 'Hiện mật khẩu');
      eyeBtn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="p-auth-eye-lid"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></g><path class="p-auth-eye-slash" d="M4 4l16 16"/></svg>';
      let pwdVisible = false;
      eyeBtn.addEventListener('click', () => {
        pwdVisible = !pwdVisible;
        passwordInput!.type = pwdVisible ? 'text' : 'password';
        eyeBtn.setAttribute('aria-pressed', String(pwdVisible));
        eyeBtn.setAttribute('aria-label', pwdVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
      });

      pwdWrap.append(passwordInput, eyeBtn);
      authBox.append(emailWrap, pwdWrap);
      body.appendChild(authBox);

      const submitStep3Email = () => {
        syncCodeFromBoxes();
        if (!formData.coupleCode || formData.coupleCode.length !== 6) {
          showToast('Mã ghép đôi cần đủ 6 ký tự', 'error');
          codeBoxes[0]?.focus();
          return;
        }
        if (!formData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
          showToast('Vui lòng nhập Email hợp lệ hoặc đăng nhập qua Google', 'error');
          emailInput?.focus();
          return;
        }
        if (formData.password.length < 6) {
          showToast('Mật khẩu cần ít nhất 6 ký tự', 'error');
          passwordInput?.focus();
          return;
        }
        triggerHaptic('tap');
        currentStep = formData.emailVerified ? 4 : 3;
        renderCurrentStep();
      };

      passwordInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submitStep3Email();
      });

      body.appendChild(
        createButton({
          label: 'Tiếp tục xác thực Email',
          variant: 'primary',
          pill: true,
          block: true,
          trailingIcon: 'chevron-right',
          onClick: submitStep3Email,
        }).element,
      );

      const divider = document.createElement('div');
      divider.className = 'p-auth-divider';
      divider.innerHTML = '<span>hoặc dùng Email</span>';
      body.insertBefore(divider, authBox);

      const googleWrap = document.createElement('div');
      googleWrap.className = 'p-onboard-google-wrap';
      googleWrap.setAttribute('aria-live', 'polite');

      const googleMount = document.createElement('div');
      googleMount.className = 'p-onboard-google-mount';
      googleMount.id = 'onboarding-google-signin';

      const googleStatus = document.createElement('p');
      googleStatus.className = 'p-onboard-google-status';
      googleStatus.textContent = 'Đang tải đăng nhập Google…';

      googleWrap.append(googleMount, googleStatus);
      body.insertBefore(googleWrap, divider);

      mountGoogleSignInButton(
        googleMount,
        googleStatus,
        (credential) => {
          syncCodeFromBoxes();
          void handleStep3GoogleCredential(credential, googleWrap, googleStatus);
        },
        { buttonText: 'continue_with', width: 280 },
      );
    }

    renderStepShell(
      'key',
      'Mã ghép đôi & Tài khoản',
      isGoogleUser
        ? 'Nhập chung một mã bí mật (6 ký tự) để nối hai thiết bị vào cùng một nhà.'
        : 'Nhập mã ghép đôi, sử dụng Google hoặc Email để đăng nhập',
      body,
    );
    if (!isGoogleUser) {
      root.querySelector('.p-auth-sub')?.classList.add('p-auth-sub--single');
    }
    requestAnimationFrame(() => codeBoxes[0]?.focus());
  }

  async function handleStep3GoogleCredential(
    credential: string,
    googleWrap: HTMLElement,
    googleStatus: HTMLElement,
  ): Promise<void> {
    googleWrap.style.pointerEvents = 'none';
    googleWrap.setAttribute('aria-busy', 'true');
    googleStatus.textContent = 'Đang xác thực tài khoản Google…';

    try {
      const result = await loginWithGoogle({ credential });
      store.set({
        token: result.token,
        user: result.user,
        couple: result.couple,
      });
      store.setTokens(result.token, result.refreshToken ?? null);

      const isDevGoogleLogin = credential.startsWith('mock-google-');

      if (result.couple) {
        clearOnboardingSessionKeys();
        triggerHaptic('confirm');
        showToast('Đăng nhập Google thành công!', 'success');
        navigate(isDevGoogleLogin ? '/app/profile' : '/app/home', true);
        return;
      }

      isGoogleUser = true;
      formData.useAccount = false;
      formData.emailVerified = true;
      if (result.user.email) {
        formData.email = result.user.email;
        sessionStorage.setItem('dev_onboarding_email', result.user.email);
      }
      if (!formData.displayName && result.user.displayName) {
        formData.displayName = result.user.displayName;
      }
      sessionStorage.setItem('google_authenticated_user', 'true');
      triggerHaptic('confirm');

      if (formData.coupleCode && formData.coupleCode.length === 6) {
        showToast('Đã kết nối Google! Hãy chọn ngày bắt đầu yêu nhé.', 'success');
        currentStep = 3;
        renderCurrentStep();
      } else {
        showToast('Đã kết nối Google! Hãy nhập Couple Code để tiếp tục.', 'info');
        currentStep = 2;
        renderCurrentStep();
      }
    } catch (err) {
      googleWrap.style.pointerEvents = '';
      googleWrap.removeAttribute('aria-busy');
      googleStatus.textContent = 'Google sẽ xác thực an toàn tài khoản của bạn.';
      showToast(err instanceof Error ? err.message : 'Đăng nhập Google thất bại', 'error');
    }
  }

  // ── Step 4: Mandatory Email OTP Verification ──
  function renderStep4OTP(): void {
    const body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

    let cooldown = 0;
    let cooldownInterval: ReturnType<typeof setInterval> | null = null;

    const offlineBanner = document.createElement('div');
    offlineBanner.className = 'p-install-alert';
    offlineBanner.hidden = true;
    offlineBanner.innerHTML = `
      ${iconMarkup('wifi-off', { size: 20 })}
      <div><strong>Chưa có kết nối mạng.</strong> Vui lòng kiểm tra kết nối Internet rồi bấm gửi lại mã xác thực.</div>
    `;
    body.appendChild(offlineBanner);

    const otpWrapper = document.createElement('div');
    otpWrapper.className = 'p-otp-grid';
    const otpInputs: HTMLInputElement[] = [];

    const syncOtpValue = () => {
      formData.otpCode = otpInputs.map((i) => i.value).join('');
    };

    for (let i = 0; i < 6; i++) {
      const box = document.createElement('input');
      box.type = 'text';
      box.inputMode = 'numeric';
      box.maxLength = 1;
      box.className = 'p-otp-cell';
      box.setAttribute('aria-label', `Chữ số OTP ${i + 1}`);
      box.addEventListener('input', () => {
        const val = box.value.replace(/\D/g, '');
        box.value = val.slice(-1);
        syncOtpValue();
        if (val && i < 5) otpInputs[i + 1]?.focus();
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && i > 0) otpInputs[i - 1]?.focus();
        if (e.key === 'Enter') void handleVerify();
      });
      box.addEventListener('paste', (e) => {
        e.preventDefault();
        const text = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
        text.split('').forEach((ch, idx) => {
          if (otpInputs[idx]) otpInputs[idx].value = ch;
        });
        syncOtpValue();
        otpInputs[Math.min(text.length, 5)]?.focus();
      });
      otpInputs.push(box);
      otpWrapper.appendChild(box);
    }
    body.appendChild(otpWrapper);

    const demoPin = isLocalDevHostname();
    if (demoPin) {
      const hint = document.createElement('p');
      hint.className = 'p-onboard-auth-note';
      hint.textContent = `Chế độ demo: nhập mã ${DEMO_OTP_PIN} để đi tiếp, không cần email thật.`;
      body.appendChild(hint);
    }

    const verifyCtrl = createButton({
      label: 'Xác thực Email',
      variant: 'primary',
      pill: true,
      block: true,
      leadingIcon: 'check',
      onClick: () => void handleVerify(),
    });

    const resendCtrl = createButton({
      label: 'Gửi lại mã',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      block: true,
      onClick: () => void handleSendOtp(true),
    });

    const changeAuthBtn = createButton({
      label: 'Đổi Email hoặc dùng Google',
      variant: 'ghost',
      size: 'sm',
      pill: true,
      block: true,
      leadingIcon: 'back',
      onClick: () => {
        if (cooldownInterval) clearInterval(cooldownInterval);
        currentStep = 2;
        renderCurrentStep();
      },
    });

    body.append(verifyCtrl.element, resendCtrl.element, changeAuthBtn.element);

    renderStepShell(
      'mail',
      'Xác thực Email',
      `Nhập mã 6 chữ số vừa được gửi tới ${formData.email}`,
      body,
    );

    const isNetworkError = (err: unknown): boolean => {
      if (!navigator.onLine) return true;
      if (err instanceof ApiError && err.code === 'NETWORK_ERROR') return true;
      if (err instanceof TypeError && err.message.toLowerCase().includes('fetch')) return true;
      if (err instanceof Error) {
        const m = err.message.toLowerCase();
        return m.includes('network') || m.includes('failed to fetch') || m.includes('offline');
      }
      return false;
    };

    async function handleSendOtp(isResend: boolean): Promise<void> {
      if (cooldown > 0) return;
      if (demoPin) {
        showToast(`Demo: dùng mã ${DEMO_OTP_PIN}`, 'info');
        return;
      }
      resendCtrl.setDisabled(true);
      resendCtrl.setLabel('Đang gửi...');

      try {
        await sendOtp(formData.email);
        offlineBanner.hidden = true;
        showToast(isResend ? 'Đã gửi lại mã OTP mới!' : `Đã gửi mã OTP tới ${formData.email}`, 'success');
        cooldown = 60;
        resendCtrl.setLabel(`Gửi lại sau ${cooldown}s`);
        cooldownInterval = setInterval(() => {
          cooldown--;
          if (cooldown <= 0) {
            clearInterval(cooldownInterval!);
            resendCtrl.setLabel('Gửi lại mã');
            resendCtrl.setDisabled(false);
          } else {
            resendCtrl.setLabel(`Gửi lại sau ${cooldown}s`);
          }
        }, 1000);
      } catch (err) {
        resendCtrl.setDisabled(false);
        resendCtrl.setLabel('Thử gửi lại');
        if (isNetworkError(err)) offlineBanner.hidden = false;
        else showToast(err instanceof Error ? err.message : 'Gửi email thất bại', 'error');
      }
    }

    async function handleVerify(): Promise<void> {
      syncOtpValue();
      if (formData.otpCode.length !== 6) {
        showToast('Vui lòng nhập đủ 6 chữ số', 'error');
        otpInputs[0]?.focus();
        return;
      }

      verifyCtrl.setLoading(true, 'Đang xác thực...');
      try {
        if (demoPin) {
          if (formData.otpCode !== DEMO_OTP_PIN) throw new Error(`Mã demo là ${DEMO_OTP_PIN}`);
        } else {
          await verifyOtp(formData.email, formData.otpCode);
        }
        formData.emailVerified = true;
        if (cooldownInterval) clearInterval(cooldownInterval);
        triggerHaptic('confirm');
        showToast('Xác thực Email thành công!', 'success');
        currentStep = 4;
        renderCurrentStep();
      } catch (err) {
        verifyCtrl.setLoading(false);
        if (isNetworkError(err)) offlineBanner.hidden = false;
        else showToast(err instanceof Error ? err.message : 'Mã OTP chưa đúng', 'error');
      }
    }

    void handleSendOtp(false);
    requestAnimationFrame(() => otpInputs[0]?.focus());
  }

  // ── Step 5: Love Start Date (Animated 3-Column Wheel + Clickable Items + Calendar Popup) ──
  function renderStepDate(): void {
    const body = document.createElement('div');
    body.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

    const today = new Date();
    const todayStr = formatIsoDateLocal(today);

    if (!formData.loveStartDate) {
      const oneYearAgo = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
      formData.loveStartDate = formatIsoDateLocal(oneYearAgo);
    }

    // Animated Mini Calendar Sticker Emblem in Hero
    const calEmblem = document.createElement('div');
    calEmblem.className = 'p-date-cal-emblem';
    const calMonthEl = document.createElement('span');
    calMonthEl.className = 'p-date-cal-emblem__month';
    const calDayEl = document.createElement('span');
    calDayEl.className = 'p-date-cal-emblem__day';
    const calTagEl = document.createElement('span');
    calTagEl.className = 'p-date-cal-emblem__tag';
    calTagEl.textContent = 'LOVE';
    calEmblem.append(calMonthEl, calDayEl, calTagEl);

    // Hidden native date input for full month-grid popup fallback
    const nativeDateInput = document.createElement('input');
    nativeDateInput.type = 'date';
    nativeDateInput.max = todayStr;
    nativeDateInput.value = formData.loveStartDate;
    nativeDateInput.tabIndex = -1;
    nativeDateInput.setAttribute('aria-label', 'Chọn ngày từ bảng lịch');
    nativeDateInput.style.cssText = 'position:absolute;opacity:0;pointer-events:none;width:1px;height:1px;';
    body.appendChild(nativeDateInput);

    // 1. Presets Header + Native Calendar Trigger
    const presetsHead = document.createElement('div');
    presetsHead.className = 'p-date-presets-head';
    presetsHead.innerHTML = `<span class="p-date-presets-title">Chọn nhanh cột mốc</span>`;

    const openCalBtn = document.createElement('button');
    openCalBtn.type = 'button';
    openCalBtn.className = 'p-date-cal-btn';
    openCalBtn.innerHTML = `${iconMarkup('calendar', { size: 16 })}<span>Mở lịch tháng</span>`;
    openCalBtn.addEventListener('click', () => {
      const pickerInput = nativeDateInput as HTMLInputElement & { showPicker?: () => void };
      if (typeof pickerInput.showPicker === 'function') {
        try {
          pickerInput.showPicker();
          return;
        } catch {
          // Fall back to click
        }
      }
      nativeDateInput.click();
    });
    presetsHead.appendChild(openCalBtn);
    body.appendChild(presetsHead);

    const presetsList = document.createElement('div');
    presetsList.className = 'p-date-presets-list';
    const presets = [
      { label: 'Hôm nay', days: 0 },
      { label: '100 ngày', days: 100 },
      { label: '6 tháng', days: 180 },
      { label: '1 năm', days: 365 },
      { label: '2 năm', days: 730 },
      { label: '3 năm', days: 1095 },
    ];
    body.appendChild(presetsList);

    // 2. Shared Interactive Animated 3-Column Drum Wheel (Ngày / Tháng / Năm)
    let displayedDaysCount: number | null = null;
    let countRafId: number | null = null;

    const previewBox = document.createElement('div');
    previewBox.className = 'p-date-preview';
    const previewLabel = document.createElement('span');
    previewLabel.className = 'p-date-preview__label';
    previewLabel.textContent = 'Hai đứa đã đồng hành';
    const previewCount = document.createElement('strong');
    previewCount.className = 'p-date-preview__count';
    const previewSub = document.createElement('span');
    previewSub.className = 'p-date-preview__sub';
    const previewMilestone = document.createElement('span');
    previewMilestone.className = 'p-date-preview__milestone';
    previewBox.append(previewLabel, previewCount, previewSub, previewMilestone);

    function animateDaysCounter(nextDays: number, animate: boolean): void {
      if (countRafId !== null) {
        cancelAnimationFrame(countRafId);
        countRafId = null;
      }
      const prefersReducedMotion =
        typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!animate || prefersReducedMotion || displayedDaysCount === null || displayedDaysCount === nextDays) {
        displayedDaysCount = nextDays;
        previewCount.textContent = `${nextDays.toLocaleString('vi-VN')} ngày`;
        return;
      }

      const startVal = displayedDaysCount;
      const startTime = performance.now();
      const duration = 220;

      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const cur = Math.round(startVal + (nextDays - startVal) * eased);
        previewCount.textContent = `${cur.toLocaleString('vi-VN')} ngày`;
        if (t < 1) {
          countRafId = requestAnimationFrame(step);
        } else {
          displayedDaysCount = nextDays;
          countRafId = null;
        }
      };
      countRafId = requestAnimationFrame(step);
    }

    function updatePreviewAndBadge(animate: boolean): void {
      const days = calcDaysTogether(formData.loveStartDate);
      animateDaysCounter(days, animate);

      previewSub.textContent = formatDateVietnamese(formData.loveStartDate);

      let milestoneText: string;
      if (days === 0) milestoneText = 'Ngày đầu tiên bên nhau';
      else if (days < 30) milestoneText = 'Những ngày đầu rực rỡ';
      else if (days < 100) milestoneText = 'Sắp chạm mốc 100 ngày';
      else if (days < 365) milestoneText = 'Hành trình đang đơm hoa';
      else milestoneText = `Đã gắn bó ${(days / 365).toFixed(1)} năm ngọt ngào`;
      previewMilestone.textContent = milestoneText;

      const parts = formData.loveStartDate.split('-');
      if (parts.length === 3) {
        calMonthEl.textContent = `THÁNG ${parseInt(parts[1], 10)}`;
        calDayEl.textContent = parts[2];
        if (animate) {
          calEmblem.classList.remove('is-popping');
          void calEmblem.offsetWidth;
          calEmblem.classList.add('is-popping');
        }
      }

      presetsList.querySelectorAll<HTMLButtonElement>('.p-date-preset-chip').forEach((chip) => {
        const targetDays = parseInt(chip.dataset.days || '-1', 10);
        chip.classList.toggle('active', targetDays >= 0 && Math.abs(days - targetDays) <= 1);
      });
    }

    const wheel = createDateWheel({
      value: formData.loveStartDate,
      max: todayStr,
      minYear: 1990,
      maxYear: today.getFullYear(),
      columnIds: {
        day: 'wheel-day',
        month: 'wheel-month',
        year: 'wheel-year',
      },
      onClamp: (bound) => {
        if (bound === 'max') {
          showToast('Ngày bắt đầu yêu không thể ở tương lai nhé', 'info');
        }
      },
      onChange: (isoDate, { animate }) => {
        formData.loveStartDate = isoDate;
        nativeDateInput.value = isoDate;
        sessionStorage.setItem('dev_onboarding_loveStartDate', isoDate);
        updatePreviewAndBadge(animate);
      },
    });

    body.append(wheel.element, previewBox);

    // Build preset chips
    presets.forEach((p) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'p-date-preset-chip';
      chip.dataset.days = String(p.days);
      chip.textContent = p.label;
      chip.addEventListener('click', () => {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - p.days);
        triggerHaptic('select');
        wheel.setValue(formatIsoDateLocal(d), { animate: true });
      });
      presetsList.appendChild(chip);
    });

    nativeDateInput.addEventListener('change', () => {
      if (!nativeDateInput.value) return;
      if (nativeDateInput.value > todayStr) {
        showToast('Ngày kỷ niệm không thể ở tương lai nhé', 'info');
        wheel.setValue(todayStr, { animate: true });
        return;
      }
      triggerHaptic('select');
      wheel.setValue(nativeDateInput.value, { animate: true });
    });

    const consentWrap = document.createElement('label');
    consentWrap.className = 'p-auth-consent';
    consentWrap.htmlFor = 'onboarding-privacy-consent';

    const consentCheckbox = document.createElement('input');
    consentCheckbox.type = 'checkbox';
    consentCheckbox.id = 'onboarding-privacy-consent';
    consentCheckbox.className = 'p-auth-consent__input';
    consentCheckbox.checked = formData.privacyAccepted;
    consentCheckbox.addEventListener('change', () => {
      formData.privacyAccepted = consentCheckbox.checked;
      if (formData.privacyAccepted) {
        consentWrap.classList.remove('is-invalid');
      }
      triggerHaptic('select');
    });

    const consentText = document.createElement('span');
    consentText.className = 'p-auth-consent__text';
    consentText.innerHTML =
      'Tôi xác nhận từ đủ 16 tuổi (hoặc có sự đồng ý của người đại diện hợp pháp) và đồng ý với <a href="/privacy" id="onboarding-privacy-modal-link" class="p-auth-consent__link">Chính sách bảo mật</a> của Check IN Love.';

    const policyModalLink = consentText.querySelector<HTMLAnchorElement>('#onboarding-privacy-modal-link');
    policyModalLink?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const modalBody = document.createElement('div');
      modalBody.className = 'p-privacy-modal-scroll';
      modalBody.appendChild(createPrivacyPolicySections());
      showModal({
        title: 'Chính sách bảo mật',
        content: modalBody,
        confirmText: 'Đã hiểu',
        cancelText: '',
      });
    });

    consentWrap.append(consentCheckbox, consentText);

    const validateConsent = (): boolean => {
      if (formData.privacyAccepted) return true;
      consentWrap.classList.remove('is-invalid');
      void consentWrap.offsetWidth;
      consentWrap.classList.add('is-invalid');
      triggerHaptic('warning');
      showToast('Vui lòng đồng ý với Chính sách bảo mật trước khi tạo tài khoản', 'error');
      consentCheckbox.focus();
      return false;
    };

    const finishCtrl = createButton({
      label: 'Mở không gian hai đứa',
      variant: 'primary',
      size: 'lg',
      pill: true,
      block: true,
      leadingIcon: 'heart',
      onClick: () => {
        if (!validateConsent()) return;
        void handleSubmit(finishCtrl, false);
      },
    });

    const skipBtn = createButton({
      label: 'Thiết lập sau',
      variant: 'ghost',
      size: 'sm',
      pill: true,
      block: true,
      onClick: () => {
        if (!validateConsent()) return;
        void handleSubmit(finishCtrl, true);
      },
    });

    body.append(consentWrap, finishCtrl.element, skipBtn.element);

    // Sync initial state + re-align scrollTop after layout paint
    formData.loveStartDate = wheel.getValue();
    nativeDateInput.value = formData.loveStartDate;
    sessionStorage.setItem('dev_onboarding_loveStartDate', formData.loveStartDate);
    updatePreviewAndBadge(false);

    renderStepShell(
      calEmblem,
      'Ngày bắt đầu yêu nhau',
      'Cuộn hoặc chạm vào ngày bất kỳ để đếm từng cột mốc kỷ niệm của hai đứa.',
      body,
    );

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        wheel.refreshScroll();
      });
    });
  }

  async function handleSubmit(btnCtrl: ReturnType<typeof createButton>, skipLoveDate: boolean): Promise<void> {
    btnCtrl.setLoading(true, 'Đang khởi tạo...');

    try {
      if (isLocalDevHostname() && !isGoogleUser && formData.otpCode === DEMO_OTP_PIN) {
        throw new ApiError('Demo', 'NETWORK_ERROR', 0);
      }
      const payload: Parameters<typeof startOnboarding>[0] = {
        deviceId,
        displayName: formData.displayName,
        partnerName: formData.partnerName,
        coupleCode: formData.coupleCode.toUpperCase(),
        loveStartDate: skipLoveDate ? undefined : formData.loveStartDate || undefined,
        email: !isGoogleUser && formData.email ? formData.email : undefined,
        password: !isGoogleUser && formData.password ? formData.password : undefined,
        otpCode: !isGoogleUser && formData.otpCode ? formData.otpCode : undefined,
      };

      const result = await startOnboarding(payload);
      store.set({
        token: result.token,
        user: result.user,
        couple: result.couple,
      });
      store.setTokens(result.token, result.refreshToken ?? null);
      showSuccessAndNavigate();
    } catch (err) {
      const canFallbackToLocalPreview =
        isLocalDevHostname()
        && err instanceof ApiError
        && err.code === 'NETWORK_ERROR';

      if (canFallbackToLocalPreview) {
        showToast('Chế độ xem thử Local: Đang mở trang chính...', 'info');
        const preview = seedMockPreviewData({
          displayName: formData.displayName,
          partnerName: formData.partnerName,
          coupleCode: formData.coupleCode,
          loveStartDate: skipLoveDate ? undefined : formData.loveStartDate,
          email: !isGoogleUser ? formData.email : undefined,
        });

        store.set({
          token: MOCK_PREVIEW_TOKEN,
          user: preview.user,
          couple: preview.couple,
        });
        localStorage.setItem('lovecheck_token', MOCK_PREVIEW_TOKEN);
        showSuccessAndNavigate();
        return;
      }

      btnCtrl.setLoading(false);
      const msg = err instanceof Error ? err.message : 'Không thể khởi tạo tài khoản. Vui lòng thử lại.';
      showToast(msg, 'error');

      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_EXISTS' || err.code === 'COUPLE_FULL') {
          currentStep = 2;
          renderCurrentStep();
        } else if (err.code === 'INVALID_OTP') {
          currentStep = 3;
          renderCurrentStep();
        }
      }
    }
  }

  function clearOnboardingSessionKeys(): void {
    [
      'google_authenticated_user',
      'dev_onboarding_step',
      'dev_onboarding_displayName',
      'dev_onboarding_partnerName',
      'dev_onboarding_coupleCode',
      'dev_onboarding_loveStartDate',
      'dev_onboarding_email',
      'dev_onboarding_useAccount',
    ].forEach((k) => sessionStorage.removeItem(k));
  }

  function showSuccessAndNavigate(): void {
    clearOnboardingSessionKeys();

    triggerHaptic('confirm');
    root.replaceChildren();
    const welcome = document.createElement('div');
    welcome.className = 'p-auth-hero';
    welcome.style.margin = 'auto';
    welcome.appendChild(createBadge('Đã sẵn sàng', 'gold'));
    welcome.insertAdjacentHTML(
      'beforeend',
      `
      <div class="p-auth-emblem" style="margin-top:12px;">${iconMarkup('heart-burst', { size: 32, variant: 'filled' })}</div>
      <h1 class="p-auth-title"></h1>
      <p class="p-auth-sub"></p>
    `,
    );
    const titleEl = welcome.querySelector('.p-auth-title');
    if (titleEl) titleEl.textContent = `Chào mừng, ${formData.displayName}!`;
    const subEl = welcome.querySelector('.p-auth-sub');
    if (subEl) subEl.textContent = `Bắt đầu hành trình yêu thương cùng ${formData.partnerName} ngay thôi.`;
    root.appendChild(welcome);
    setTimeout(() => navigate('/app/home', true), 1200);
  }

  function renderCurrentStep(): void {
    sessionStorage.setItem('dev_onboarding_step', String(currentStep));
    sessionStorage.setItem('dev_onboarding_displayName', formData.displayName);
    sessionStorage.setItem('dev_onboarding_partnerName', formData.partnerName);
    sessionStorage.setItem('dev_onboarding_coupleCode', formData.coupleCode);
    sessionStorage.setItem('dev_onboarding_loveStartDate', formData.loveStartDate);
    sessionStorage.setItem('dev_onboarding_email', formData.email);
    sessionStorage.setItem('dev_onboarding_useAccount', String(formData.useAccount));

    switch (currentStep) {
      case 0:
        renderStep1();
        break;
      case 1:
        renderStep2();
        break;
      case 2:
        renderStep3();
        break;
      case 3:
        if (!isGoogleUser && !formData.emailVerified) renderStep4OTP();
        else renderStepDate();
        break;
      case 4:
        renderStepDate();
        break;
    }
  }

  renderCurrentStep();
  return root;
}
