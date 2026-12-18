import { clearQueryCache } from './api/query-cache';
import { clearPageCache } from './router';
import { store } from './store/index';
import { clearMockNewUserData } from './dev/mock-data';
import { getApiUrl } from './api/client';
import { revokeRefreshToken } from './api/auth-tokens';
import { clearPrivateThumbCache } from './utils/memory-image-loader';
import { clearSavedYearlyRecapsCache } from './utils/yearly-recap';

/** Clear all data that belongs to the signed-in couple without reloading the app. */
export function clearPrivateClientState(): void {
  // Revoke the session server-side too, otherwise a copied refresh token would outlive the sign-out.
  revokeRefreshToken(getApiUrl(), store.getRefreshToken?.() ?? null);
  try {
    localStorage.removeItem('lovecheck_app_lock_v1');
    window.LoveCheckAndroid?.setAppLock?.(false);
    window.dispatchEvent(new CustomEvent('lovecheck:signed-out'));
  } catch {
    // ignore storage/bridge errors on sign-out
  }
  store.clear();
  clearMockNewUserData();
  clearPageCache();
  clearQueryCache();
  void clearPrivateThumbCache();
  clearSavedYearlyRecapsCache();

  navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_PRIVATE_CACHE' });
  if ('caches' in window) {
    void clearLegacyPrivateResponses();
  }
}

async function clearLegacyPrivateResponses(): Promise<void> {
  const cacheNames = await caches.keys();
  await Promise.all(cacheNames.map(async (cacheName) => {
    if (!cacheName.startsWith('lovecheck-')) return;
    const cache = await caches.open(cacheName);
    const requests = await cache.keys();
    await Promise.all(requests
      .filter((request) => new URL(request.url).pathname.startsWith('/api/'))
      .map((request) => cache.delete(request)));
  }));
}
