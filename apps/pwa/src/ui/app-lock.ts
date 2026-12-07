import { navigate } from '../router';
import { clearPrivateClientState } from '../session';
import { store } from '../store';

const LOCK_STORAGE_KEY = 'lovecheck_app_lock_v1';
const LOCK_TIMEOUT_MS = 30_000;
const PBKDF2_ITERATIONS = 100_000;

interface StoredPinLock {
  salt: string;
  hash: string;
  failedAttempts: number;
  lockedUntil: number;
}

let initialized = false;
let hiddenSince: number | null = null;
let overlayEl: HTMLElement | null = null;
let unlockedInThisVisit = false;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function derivePinHash(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return new Uint8Array(bits);
}

function readPinLock(): StoredPinLock | null {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPinLock>;
    if (!parsed.salt || !parsed.hash) return null;
    return {
      salt: parsed.salt,
      hash: parsed.hash,
      failedAttempts: Number(parsed.failedAttempts) || 0,
      lockedUntil: Number(parsed.lockedUntil) || 0,
    };
  } catch {
    return null;
  }
}

function writePinLock(data: StoredPinLock | null): void {
  try {
    if (!data) localStorage.removeItem(LOCK_STORAGE_KEY);
    else localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function hasNativeAppLock(): boolean {
  return typeof window !== 'undefined' && typeof window.LoveCheckAndroid?.setAppLock === 'function';
}

export function isAppLockEnabled(): boolean {
  if (hasNativeAppLock()) {
    try {
      return Boolean(window.LoveCheckAndroid?.isAppLockEnabled?.());
    } catch {
      return false;
    }
  }
  return Boolean(readPinLock());
}

export function setNativeAppLock(enabled: boolean): void {
  try {
    window.LoveCheckAndroid?.setAppLock?.(enabled);
  } catch {
    // best-effort bridge call
  }
}

export async function enablePinLock(pin: string): Promise<void> {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('Mã PIN phải gồm 4 đến 6 chữ số');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinHash(pin, salt);
  writePinLock({
    salt: toBase64(salt),
    hash: toBase64(hash),
    failedAttempts: 0,
    lockedUntil: 0,
  });
  unlockedInThisVisit = true;
}

export async function verifyPin(pin: string): Promise<{ ok: boolean; waitSeconds?: number }> {
  const stored = readPinLock();
  if (!stored) return { ok: true };

  const now = Date.now();
  if (stored.lockedUntil > now) {
    return { ok: false, waitSeconds: Math.ceil((stored.lockedUntil - now) / 1000) };
  }

  const derived = await derivePinHash(pin, fromBase64(stored.salt));
  const expected = fromBase64(stored.hash);
  if (constantTimeEqual(derived, expected)) {
    writePinLock({ ...stored, failedAttempts: 0, lockedUntil: 0 });
    return { ok: true };
  }

  const nextAttempts = stored.failedAttempts + 1;
  // Back off after 5 wrong guesses: 30s, 60s, 120s, capped at 15 min.
  const penaltyMs = nextAttempts >= 5
    ? Math.min(15 * 60_000, 30_000 * Math.pow(2, nextAttempts - 5))
    : 0;
  writePinLock({
    ...stored,
    failedAttempts: nextAttempts,
    lockedUntil: penaltyMs > 0 ? now + penaltyMs : 0,
  });
  return {
    ok: false,
    waitSeconds: penaltyMs > 0 ? Math.ceil(penaltyMs / 1000) : undefined,
  };
}

export function disableAppLock(): void {
  writePinLock(null);
  setNativeAppLock(false);
  hideLockScreen();
}

export function clearAppLockOnSignOut(): void {
  writePinLock(null);
  setNativeAppLock(false);
  unlockedInThisVisit = false;
  hideLockScreen();
}

function hideLockScreen(): void {
  overlayEl?.remove();
  overlayEl = null;
}

export function showPinLockScreen(): void {
  if (hasNativeAppLock()) return;
  if (!store.isAuthenticated() || !readPinLock()) return;
  if (overlayEl) return;

  const overlay = document.createElement('div');
  overlay.id = 'lc-app-lock-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Mở khóa ứng dụng');
  overlay.style.cssText = [
    'position:fixed', 'inset:0', 'z-index:10000',
    'display:flex', 'align-items:center', 'justify-content:center', 'padding:24px',
    'background:var(--bg-canvas, #13141c)', 'color:var(--text-primary, #f4f0e8)',
  ].join(';');

  const card = document.createElement('form');
  card.style.cssText = [
    'width:100%', 'max-width:340px', 'padding:28px 24px', 'border-radius:24px',
    'background:var(--bg-surface, #1a1b25)', 'border:1px solid var(--border-subtle, rgba(255,255,255,0.1))',
    'display:flex', 'flex-direction:column', 'gap:14px', 'text-align:center',
  ].join(';');

  const title = document.createElement('h2');
  title.textContent = 'Nhập mã PIN để mở khóa';
  title.style.cssText = 'margin:0;font-size:18px;font-weight:700;';

  const subtitle = document.createElement('p');
  subtitle.textContent = 'Check IN Love đang được bảo vệ bằng khóa ứng dụng.';
  subtitle.style.cssText = 'margin:0;font-size:13px;color:var(--text-secondary, #a8a5b3);';

  const input = document.createElement('input');
  input.type = 'password';
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.maxLength = 6;
  input.placeholder = '••••';
  input.className = 'c-input';
  input.style.cssText = 'text-align:center;font-size:22px;letter-spacing:0.35em;';
  input.setAttribute('aria-label', 'Mã PIN');

  const errorEl = document.createElement('p');
  errorEl.style.cssText = 'margin:0;min-height:18px;font-size:12px;color:var(--danger-500, #ff5c7a);';

  const unlockBtn = document.createElement('button');
  unlockBtn.type = 'submit';
  unlockBtn.className = 'btn-primary';
  unlockBtn.textContent = 'Mở khóa';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Quên mã PIN? Đăng xuất';
  resetBtn.style.cssText = 'background:none;border:none;color:var(--text-secondary, #a8a5b3);font-size:12px;cursor:pointer;padding:6px;';
  resetBtn.addEventListener('click', () => {
    clearPrivateClientState();
    navigate('/onboarding', true);
  });

  card.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const pin = input.value.trim();
    if (!/^\d{4,6}$/.test(pin)) {
      errorEl.textContent = 'Nhập đủ 4–6 chữ số';
      return;
    }
    unlockBtn.disabled = true;
    try {
      const result = await verifyPin(pin);
      if (result.ok) {
        unlockedInThisVisit = true;
        hideLockScreen();
      } else {
        input.value = '';
        errorEl.textContent = result.waitSeconds
          ? `Nhập sai quá nhiều lần. Vui lòng thử lại sau ${result.waitSeconds} giây.`
          : 'Mã PIN không đúng.';
        input.focus();
      }
    } finally {
      unlockBtn.disabled = false;
    }
  });

  card.append(title, subtitle, input, errorEl, unlockBtn, resetBtn);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  overlayEl = overlay;
  window.setTimeout(() => input.focus(), 50);
}

export function initAppLock(): void {
  if (initialized || hasNativeAppLock()) return;
  initialized = true;

  if (store.isAuthenticated() && readPinLock() && !unlockedInThisVisit) {
    showPinLockScreen();
  }

  window.addEventListener('lovecheck:signed-out', clearAppLockOnSignOut);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenSince = Date.now();
    } else if (document.visibilityState === 'visible') {
      const awayMs = hiddenSince ? Date.now() - hiddenSince : 0;
      hiddenSince = null;
      if (awayMs >= LOCK_TIMEOUT_MS && store.isAuthenticated() && readPinLock()) {
        unlockedInThisVisit = false;
        showPinLockScreen();
      }
    }
  });
}
