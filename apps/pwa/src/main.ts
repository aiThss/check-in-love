import './styles/index.css';
import { store } from './store/index';
import { initUiThemeEngine } from './ui/theme/index';
import { initGlass } from './ui/glass';
import { initUiStyleTheme } from './ui/style-theme';
import { initSwrBar } from './ui/swr-bar';
import { initRouter, navigate } from './router';
import { clearPrivateClientState } from './session';
import { logger } from './utils/logger';
import { initKeyboardViewport } from './utils/keyboard';
import { initAuthFocusScroll } from './utils/auth-focus-scroll';
import { initMessageReplyGesture } from './utils/message-reply-gesture';
import { initMessageStickerInput } from './utils/message-sticker-input';
import { initMessageThreadEnhancements } from './utils/message-thread-enhancements';
import { initProfileCopyright } from './utils/profile-copyright';
import { ensurePushSubscription, setupAndroidFcm } from './api/push';
import { initRealtimeEvents } from './api/events';
import { icon } from './ui/icons/icons';
import { initInstallPrompt, showUpdateToast } from './ui/pwa-prompts';
import { initAppLock } from './ui/app-lock';

const devHost = window.location.hostname;
const isDemoHost = devHost === 'demo.couple.io.vn'
  || devHost === 'check-in-love-demo.pages.dev'
  || devHost.endsWith('.check-in-love-demo.pages.dev');

if (isDemoHost) {
  try {
    if (!localStorage.getItem('lovecheck_ui_v2_style')) {
      localStorage.setItem('lovecheck_ui_v2_style', 'liquid-glass');
    }
    if (!localStorage.getItem('lovecheck_ui_v2_glass')) {
      localStorage.setItem('lovecheck_ui_v2_glass', 'full');
    }
  } catch {
    /* ignore */
  }
}

store.initTheme();
initUiThemeEngine();
initGlass();
initUiStyleTheme();
initSwrBar();
initKeyboardViewport();
initAuthFocusScroll();
initMessageReplyGesture();
initMessageStickerInput();
initMessageThreadEnhancements();
initProfileCopyright();
initRealtimeEvents();
initAppLock();

const isPrivateDevHost = devHost === 'localhost'
  || devHost === '127.0.0.1'
  || devHost.startsWith('192.168.')
  || devHost.startsWith('10.')
  || /^172\.(1[6-9]|2\d|3[01])\./.test(devHost);
const isViteDev = Boolean((import.meta as any).env?.DEV);

const scheduleNonCriticalInit = (fn: () => void, delayMs = 900): void => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(fn, { timeout: delayMs + 800 });
  } else {
    globalThis.setTimeout(fn, delayMs);
  }
};

scheduleNonCriticalInit(() => {
  void import('./utils/anniversary-cards').then(({ initAnniversaryCards }) => initAnniversaryCards());
  void import('./pages/profile').then(({ restoreReminderOnLoad }) => restoreReminderOnLoad());
  if (isViteDev || isPrivateDevHost || isDemoHost || localStorage.getItem('lovecheck_dev_mode') === '1' || new URLSearchParams(window.location.search).get('dev') === '1') {
    void import('./components/dev-helper').then(({ initDevHelper }) => initDevHelper());
  }
}, 650);

if (navigator.userAgent.includes('LoveCheckAndroidWrapper')) {
  document.documentElement.classList.add('android-wrapper');
}

setupAndroidFcm();

if ('serviceWorker' in navigator && isViteDev) {
  // A production service worker can otherwise cache old Vite modules and make
  // local UI work appear unchanged after a source edit.
  navigator.serviceWorker.getRegistrations()
    .then((registrations) => registrations.forEach((registration) => registration.unregister()))
    .catch(() => {});
  if ('caches' in window) {
    caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))).catch(() => {});
  }
} else if ('serviceWorker' in navigator) {
  const isAndroidWrapper = navigator.userAgent.includes('LoveCheckAndroidWrapper')
    || navigator.userAgent.includes('LoveCheckDemoWrapper');
  if (isAndroidWrapper) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => reg.unregister());
    }).catch(() => {});
    if ('caches' in window) {
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))).catch(() => {});
    }
  } else {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((registration) => {
          watchForServiceWorkerUpdate(registration);
          if (store.isAuthenticated() && 'Notification' in window && Notification.permission === 'granted') {
            ensurePushSubscription(false).catch((err) => logger.warn('Push subscription refresh failed', err));
          }
        })
        .catch((err) => logger.warn('SW registration failed', err));
    });
  }
}

function watchForServiceWorkerUpdate(registration: ServiceWorkerRegistration): void {
  const offerUpdate = () => {
    const waitingWorker = registration.waiting;
    if (!waitingWorker || !navigator.serviceWorker.controller) return;
    showUpdateToast(() => {
      navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    });
  };
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed') offerUpdate();
    });
  });
  offerUpdate();
}

initInstallPrompt({ isAuthenticated: () => store.isAuthenticated() });

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as Window & { MSStream?: unknown }).MSStream;
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isCardPreviewHost = window.location.hostname === 'preview.couple.io.vn';

function renderBlockedPage(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'page blocked-page animate-fade-in';
  el.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:32px;';
  el.innerHTML = `<div class="blocked-icon" style="margin-bottom:24px;color:var(--accent-500);"></div><h1 style="font-size:24px;font-weight:700;margin-bottom:12px;color:var(--text-primary);">Tài khoản bị tạm khóa</h1><p style="color:var(--text-secondary);margin-bottom:32px;line-height:1.6;">Vui lòng liên hệ để được hỗ trợ mở khóa tài khoản.</p><button id="blocked-logout" class="btn-primary">Đăng xuất</button>`;
  const lock = icon('lock', { size: 32 });
  lock.style.cssText = 'width:72px;height:72px;';
  el.querySelector('.blocked-icon')?.appendChild(lock);
  el.querySelector('#blocked-logout')?.addEventListener('click', () => {
    clearPrivateClientState();
    navigate('/onboarding', true);
  });
  return el;
}

initRouter({
  '/': () => {
    if (isCardPreviewHost) return import('./pages/card-preview').then(({ renderCardPreviewPage }) => renderCardPreviewPage());
    if (isDemoHost && !store.isAuthenticated()) {
      return import('./dev/mock-data').then(({ seedMockPreviewData, MOCK_PREVIEW_TOKEN }) => {
        const preview = seedMockPreviewData();
        store.set({ token: MOCK_PREVIEW_TOKEN, user: preview.user, couple: preview.couple });
        navigate('/app/home', true);
        return import('./pages/home').then(({ renderHomePage }) => renderHomePage());
      });
    }
    if (store.isAuthenticated()) return import('./pages/home').then(({ renderHomePage }) => renderHomePage());
    if (isIOS && !isStandalone) return import('./pages/install').then(({ renderInstallPage }) => renderInstallPage());
    return import('./pages/onboarding').then(({ renderOnboardingPage }) => renderOnboardingPage());
  },
  '/preview/ui': () => import('./pages/ui-preview').then(({ renderUiPreviewPage }) => renderUiPreviewPage()),
  '/preview/cards': () => {
    if (isViteDev || isCardPreviewHost || isPrivateDevHost || isDemoHost) {
      return import('./pages/card-preview').then(({ renderCardPreviewPage }) => renderCardPreviewPage());
    }
    navigate('/app/cards', true);
    return import('./pages/cards-studio').then(({ renderCardsStudioPage }) => renderCardsStudioPage());
  },
  '/app/cards': () => import('./pages/cards-studio').then(({ renderCardsStudioPage }) => renderCardsStudioPage()),
  '/test-mail': () => import('./pages/test-mail').then(({ renderTestMailPage }) => renderTestMailPage()),
  '/install': () => import('./pages/install').then(({ renderInstallPage }) => renderInstallPage()),
  '/privacy': () => import('./pages/privacy').then(({ renderPrivacyPage }) => renderPrivacyPage()),
  '/login': () => import('./pages/login').then(({ renderLoginPage }) => renderLoginPage()),
  '/onboarding': () => import('./pages/onboarding').then(({ renderOnboardingPage }) => renderOnboardingPage()),
  '/app/onboarding': () => import('./pages/onboarding').then(({ renderOnboardingPage }) => renderOnboardingPage()),
  '/app/google-onboarding': () => import('./pages/google-onboarding').then(({ renderGoogleOnboardingPage }) => renderGoogleOnboardingPage()),
  '/blocked': () => renderBlockedPage(),
  '/app/home': () => import('./pages/home').then(({ renderHomePage }) => renderHomePage()),
  '/app/checkin': () => import('./pages/checkin').then(({ renderCheckinPage }) => renderCheckinPage()),
  '/app/memories': () => import('./pages/memories').then(({ renderMemoriesPage }) => renderMemoriesPage()),
  '/app/replies': () => import('./pages/replies').then(({ renderRepliesPage }) => renderRepliesPage()),
  '/app/random': () => import('./pages/random').then(({ renderRandomPage }) => renderRandomPage()),
  '/app/profile': () => import('./pages/profile').then(({ renderProfilePage }) => renderProfilePage()),
  '/app/messages': () => import('./pages/messages').then(({ renderMessagesPage }) => renderMessagesPage()),
  '/app/journey': () => import('./pages/love-journey').then(({ renderLoveJourneyPage }) => renderLoveJourneyPage()),
  '/app/bucket-list': () => import('./pages/love-journey').then(({ renderLoveJourneyPage }) => renderLoveJourneyPage()),
  '/app/countdowns': () => import('./pages/countdowns').then(({ renderCountdownsPage }) => renderCountdownsPage()),
  '/app/recap': () => import('./pages/recap').then(({ renderRecapPage }) => renderRecapPage()),
});

const prefetchCommonRoutes = () => {
  void Promise.all([
    import('./pages/home'),
    import('./pages/memories'),
    import('./pages/checkin'),
    import('./pages/messages'),
    import('./pages/profile'),
  ]);
};
const idleWindow = window as Window & { requestIdleCallback?: (callback: () => void) => number };
const connection = navigator as Navigator & { connection?: { saveData?: boolean } };
if (!connection.connection?.saveData && !isCardPreviewHost) {
  if (typeof idleWindow.requestIdleCallback === 'function') idleWindow.requestIdleCallback(prefetchCommonRoutes);
  else globalThis.setTimeout(prefetchCommonRoutes, 700);
}
