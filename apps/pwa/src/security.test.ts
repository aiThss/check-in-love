// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disableAppLock, enablePinLock, isAppLockEnabled, verifyPin } from './ui/app-lock';
import { refreshSession } from './api/auth-tokens';
import { apiFetch, ApiError } from './api/client';
import { showToast } from './components/toast';
import { sanitizeCssColor, sanitizeCssUrl, sanitizeUrl } from './utils/html';
import { store } from './store';

describe('PWA security hardening', () => {
  beforeEach(() => {
    localStorage.clear();
    store.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps strict CSP script-src hashes aligned with inline scripts in PWA and Admin', () => {
    const root = resolve(process.cwd());

    // PWA: _headers and nginx.conf must ban unsafe-inline in script-src and include every inline script hash
    const pwaHeaders = readFileSync(resolve(root, 'apps/pwa/public/_headers'), 'utf8');
    const pwaNginx = readFileSync(resolve(root, 'apps/pwa/nginx.conf'), 'utf8');
    const pwaScriptSrcHeaders = pwaHeaders.match(/script-src[^;]+/)?.[0] ?? '';
    const pwaScriptSrcNginx = pwaNginx.match(/script-src[^;]+/)?.[0] ?? '';
    expect(pwaScriptSrcHeaders).not.toContain('unsafe-inline');
    expect(pwaScriptSrcNginx).not.toContain('unsafe-inline');

    for (const htmlFile of ['apps/pwa/index.html', 'apps/pwa/public/offline.html']) {
      const html = readFileSync(resolve(root, htmlFile), 'utf8');
      for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
        const hash = `'sha256-${createHash('sha256').update(match[1], 'utf8').digest('base64')}'`;
        expect(pwaScriptSrcHeaders).toContain(hash);
        expect(pwaScriptSrcNginx).toContain(hash);
      }
    }

    // Admin: _headers and nginx.conf must ban unsafe-inline in script-src and match admin index.html
    const adminHeaders = readFileSync(resolve(root, 'apps/admin/public/_headers'), 'utf8');
    const adminNginx = readFileSync(resolve(root, 'apps/admin/nginx.conf'), 'utf8');
    const adminHtml = readFileSync(resolve(root, 'apps/admin/index.html'), 'utf8');
    const adminScript = adminHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? '';
    const adminHash = `'sha256-${createHash('sha256').update(adminScript, 'utf8').digest('base64')}'`;
    expect(adminHeaders).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(adminHeaders).toContain(adminHash);
    expect(adminNginx).toContain(adminHash);
  });

  it('hashes app-lock PIN with PBKDF2 and backs off after 5 failed guesses', async () => {
    expect(isAppLockEnabled()).toBe(false);
    await expect(enablePinLock('12')).rejects.toThrow();

    await enablePinLock('2580');
    expect(isAppLockEnabled()).toBe(true);
    // Stored payload must never contain the plaintext PIN.
    expect(localStorage.getItem('lovecheck_app_lock_v1')).not.toContain('2580');

    expect((await verifyPin('2580')).ok).toBe(true);
    for (let i = 0; i < 4; i += 1) {
      const res = await verifyPin('0000');
      expect(res.ok).toBe(false);
      expect(res.waitSeconds).toBeUndefined();
    }
    const fifth = await verifyPin('0000');
    expect(fifth.ok).toBe(false);
    expect(fifth.waitSeconds).toBeGreaterThanOrEqual(25);

    // Even the right PIN is refused during cooldown.
    const duringLockout = await verifyPin('2580');
    expect(duringLockout.ok).toBe(false);
    expect(duringLockout.waitSeconds).toBeGreaterThan(0);

    disableAppLock();
    expect(isAppLockEnabled()).toBe(false);
  });

  it('coalesces concurrent token refreshes into a single network request', async () => {
    store.setTokens('expired-access', 'refresh-token-12345678901234567890');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ token: 'fresh-access', refreshToken: 'rotated-refresh-1234567890123456' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const [a, b, c] = await Promise.all([
      refreshSession('https://api.couple.io.vn/api'),
      refreshSession('https://api.couple.io.vn/api'),
      refreshSession('https://api.couple.io.vn/api'),
    ]);

    expect([a, b, c]).toEqual(['ok', 'ok', 'ok']);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(store.getToken()).toBe('fresh-access');
    expect(store.getRefreshToken()).toBe('rotated-refresh-1234567890123456');
  });

  it('sanitizes dangerous URLs, CSS colors, and toast HTML payloads', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(sanitizeUrl('//evil.example/a.png')).toBe('');
    expect(sanitizeUrl('https://couple.io.vn/x.png', { requireHttps: true })).toBe('https://couple.io.vn/x.png');
    expect(sanitizeUrl('http://couple.io.vn/x.png', { requireHttps: true })).toBe('');
    expect(sanitizeCssUrl("https://api.couple.io.vn/a') ;background:red")).not.toContain("'");
    expect(sanitizeCssColor('#ff5f8f')).toBe('#ff5f8f');
    expect(sanitizeCssColor('#fff" onload="alert(1)', '#000000')).toBe('#000000');

    showToast('<img src=x onerror=alert(1)>', 'info');
    const toastMsg = document.querySelector('.toast-message');
    expect(toastMsg?.querySelector('img')).toBeNull();
    expect(toastMsg?.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('uses Google-GSI-compatible Referrer-Policy and preserves /auth/* 401 server errors without redirecting', async () => {
    const pwaHeaders = readFileSync(resolve(process.cwd(), 'apps/pwa/public/_headers'), 'utf8');
    expect(pwaHeaders).toContain('Referrer-Policy: no-referrer-when-downgrade');
    expect(pwaHeaders).toContain('Cross-Origin-Opener-Policy: same-origin-allow-popups');

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Email hoặc mật khẩu không chính xác', code: 'INVALID_CREDENTIALS' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      apiFetch('/auth/login/send-otp', { method: 'POST', body: JSON.stringify({ email: 'a@b.c', password: 'x' }) }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      message: 'Email hoặc mật khẩu không chính xác',
      code: 'INVALID_CREDENTIALS',
      status: 401,
    } satisfies Partial<ApiError>);
  });
});
