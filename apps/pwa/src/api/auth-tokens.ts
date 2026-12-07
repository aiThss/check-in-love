// ── Access-token refresh (single-flight) ──────────────────────────────────────

import { store } from '../store';

export type RefreshOutcome = 'ok' | 'invalid' | 'error';

let inflight: Promise<RefreshOutcome> | null = null;

async function performRefresh(apiUrl: string): Promise<RefreshOutcome> {
  const refreshToken = store.getRefreshToken();
  if (!refreshToken) return 'invalid';

  try {
    const response = await fetch(`${apiUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (response.ok) {
      const data = (await response.json()) as { token?: string; refreshToken?: string };
      if (!data.token) return 'error';
      store.setTokens(data.token, data.refreshToken);
      return 'ok';
    }
    // Another tab/app rotated the token at the same moment: use whatever it stored.
    if (response.status === 409 && store.getRefreshToken() !== refreshToken) return 'ok';
    // 5xx/409 are transient; only a definite 401/403 means the session is gone.
    return response.status === 401 || response.status === 403 ? 'invalid' : 'error';
  } catch {
    return 'error';
  }
}

/** Concurrent callers share one refresh request so the rotating token is only spent once. */
export function refreshSession(apiUrl: string): Promise<RefreshOutcome> {
  inflight ??= performRefresh(apiUrl).finally(() => {
    inflight = null;
  });
  return inflight;
}

/** Best-effort server-side revoke when the user signs out. */
export function revokeRefreshToken(apiUrl: string, refreshToken: string | null): void {
  if (!refreshToken) return;
  try {
    void fetch(`${apiUrl}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Logout must never throw.
  }
}
