/**
 * ui/glass.ts — Liquid Glass v3 runtime.
 *
 * 1. Phân hạng máy → `<html data-glass="full|mid|lite">`.
 *    - lite: RAM <= 3GB, <= 2 nhân, (<= 4 nhân & RAM <= 4GB), Save-Data, prefers-reduced-transparency.
 *    - mid: RAM <= 6GB hoặc <= 6 nhân (blur nhẹ, không lens, không tilt).
 *    - full: máy mạnh (RAM > 6GB & > 6 nhân).
 *    - Tự hạ tầng: đo FPS lúc idle (≥2 mẫu), nếu p95 > 24ms → hạ 1 bậc, lưu `lovecheck_ui_v2_glass_auto` (hết hạn 7 ngày / đổi UA).
 *    - Ghi đè thủ công: localStorage `lovecheck_ui_v2_glass` = 'auto' | 'full' | 'mid' | 'lite' (luôn ưu tiên hơn tự đo).
 * 2. Vệt sáng theo ngón tay: phần tử `.glass-press` (và các nút .c-btn / .c-icon-btn /
 *    .c-nav__item) nhận --glass-lx/--glass-ly trong lúc nhấn, cập nhật qua rAF,
 *    một listener uỷ quyền duy nhất trên document (passive).
 */

import { measureFps, type FpsReport } from '../utils/fps-probe';

export type GlassPreference = 'auto' | 'full' | 'mid' | 'lite';
export type GlassTier = 'full' | 'mid' | 'lite';

export const GLASS_STORAGE_KEY = 'lovecheck_ui_v2_glass';
export const GLASS_AUTO_STORAGE_KEY = 'lovecheck_ui_v2_glass_auto';
export const GLASS_AUTO_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const AUTO_DOWNGRADE_P95_MS = 24;

const TIER_RANK: Record<GlassTier, number> = { lite: 0, mid: 1, full: 2 };

export interface AutoDowngradeRecord {
  tier: GlassTier;
  ts: number;
  ua: string;
}

const PRESS_SELECTOR = '.glass-press, .c-btn, .c-icon-btn, .c-nav__item';

interface DeviceHints {
  deviceMemory?: number;
  hardwareConcurrency?: number;
  saveData?: boolean;
  reducedTransparency?: boolean;
}

export function detectGlassTier(hints: DeviceHints): GlassTier {
  if (hints.reducedTransparency) return 'lite';
  if (hints.saveData) return 'lite';
  if (typeof hints.deviceMemory === 'number' && hints.deviceMemory <= 3) return 'lite';
  const cores = typeof hints.hardwareConcurrency === 'number' && hints.hardwareConcurrency > 0 ? hints.hardwareConcurrency : undefined;
  if (cores !== undefined && cores <= 2) return 'lite';
  if (cores !== undefined && cores <= 4 && typeof hints.deviceMemory === 'number' && hints.deviceMemory <= 4) return 'lite';
  // D1: RAM <= 6GB hoặc <= 6 nhân → mid; full chỉ cho máy mạnh
  if (typeof hints.deviceMemory === 'number' && hints.deviceMemory <= 6) return 'mid';
  if (cores !== undefined && cores <= 6) return 'mid';
  return 'full';
}

export function downgradeTier(tier: GlassTier): GlassTier {
  if (tier === 'full') return 'mid';
  return 'lite';
}

function currentUa(): string {
  return typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
}

export function readAutoDowngrade(now = Date.now(), ua = currentUa()): GlassTier | null {
  try {
    const raw = localStorage.getItem(GLASS_AUTO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AutoDowngradeRecord>;
    if (parsed.tier !== 'mid' && parsed.tier !== 'lite') return null;
    if (typeof parsed.ts !== 'number' || now - parsed.ts > GLASS_AUTO_TTL_MS || now < parsed.ts) return null;
    if (typeof parsed.ua !== 'string' || parsed.ua !== ua) return null;
    return parsed.tier;
  } catch {
    return null;
  }
}

export function saveAutoDowngrade(tier: GlassTier, now = Date.now(), ua = currentUa()): void {
  if (tier === 'full') return;
  try {
    const rec: AutoDowngradeRecord = { tier, ts: now, ua };
    localStorage.setItem(GLASS_AUTO_STORAGE_KEY, JSON.stringify(rec));
  } catch {
    /* storage bị chặn */
  }
}

/** Chỉ hạ tầng khi có ≥2 mẫu hợp lệ và tất cả đều có p95 > 24ms. */
export function evaluateAutoDowngrade(currentTier: GlassTier, samples: FpsReport[]): GlassTier | null {
  if (currentTier === 'lite' || samples.length < 2) return null;
  const allSlow = samples.every((s) => s.frames >= 10 && s.p95FrameMs > AUTO_DOWNGRADE_P95_MS);
  return allSlow ? downgradeTier(currentTier) : null;
}

function readDeviceHints(): DeviceHints {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  let reducedTransparency: boolean;
  try {
    reducedTransparency = window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches ?? false;
  } catch {
    reducedTransparency = false;
  }
  return {
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    saveData: Boolean(nav.connection?.saveData),
    reducedTransparency,
  };
}

export function getGlassPreference(): GlassPreference {
  try {
    const value = localStorage.getItem(GLASS_STORAGE_KEY);
    if (value === 'full' || value === 'mid' || value === 'lite' || value === 'auto') return value;
  } catch {
    /* storage bị chặn → auto */
  }
  return 'auto';
}

export function resolveGlassTier(pref: GlassPreference = getGlassPreference()): GlassTier {
  // Lựa chọn thủ công của người dùng luôn ưu tiên hơn kết quả tự đo
  if (pref === 'full' || pref === 'mid' || pref === 'lite') return pref;
  const base = detectGlassTier(readDeviceHints());
  const auto = readAutoDowngrade();
  if (auto && TIER_RANK[auto] < TIER_RANK[base]) return auto;
  return base;
}

export function applyGlassTier(tier: GlassTier = resolveGlassTier()): void {
  document.documentElement.setAttribute('data-glass', tier);
}

export function setGlassPreference(pref: GlassPreference): void {
  try {
    if (pref === 'auto') localStorage.removeItem(GLASS_STORAGE_KEY);
    else localStorage.setItem(GLASS_STORAGE_KEY, pref);
  } catch {
    /* bỏ qua */
  }
  applyGlassTier(resolveGlassTier(pref));
}

let pressTarget: HTMLElement | null = null;
let pendingPoint: { x: number; y: number } | null = null;
let rafId = 0;

function flushPoint(): void {
  rafId = 0;
  if (!pressTarget || !pendingPoint) return;
  const rect = pressTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const lx = ((pendingPoint.x - rect.left) / rect.width) * 100;
  const ly = ((pendingPoint.y - rect.top) / rect.height) * 100;
  pressTarget.style.setProperty('--glass-lx', `${lx.toFixed(1)}%`);
  pressTarget.style.setProperty('--glass-ly', `${ly.toFixed(1)}%`);
}

function schedule(x: number, y: number): void {
  pendingPoint = { x, y };
  if (!rafId) rafId = requestAnimationFrame(flushPoint);
}

function releasePress(): void {
  if (!pressTarget) return;
  const el = pressTarget;
  pressTarget = null;
  pendingPoint = null;
  el.classList.remove('is-glass-pressed');
  // Trả vệt sáng về vị trí mặc định (đỉnh trái) — không giữ inline style lâu dài
  el.style.removeProperty('--glass-lx');
  el.style.removeProperty('--glass-ly');
}

function onPointerDown(event: PointerEvent): void {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>(PRESS_SELECTOR) : null;
  if (!target || (target as HTMLButtonElement).disabled) return;
  releasePress();
  pressTarget = target;
  target.classList.add('is-glass-pressed');
  schedule(event.clientX, event.clientY);
}

function onPointerMove(event: PointerEvent): void {
  if (pressTarget) schedule(event.clientX, event.clientY);
}

// ── G4/P-E: vệt sáng trôi theo nghiêng máy (deviceorientation) ─────────────
const TILT_SELECTOR = '.c-nav__bar, .c-nav__checkin, .glass-tilt';
const TILT_MIN_INTERVAL_MS = 33; // ~30Hz
const tilt = {
  lx: 28,
  ly: -12,
  targetLx: 28,
  targetLy: -12,
  raf: 0,
  lastWritten: '',
  lastFrameTime: 0,
};
let cachedTiltElements: HTMLElement[] = [];
let tiltCacheDirty = true;

export function invalidateTiltCache(): void {
  tiltCacheDirty = true;
}

function getTiltElements(): HTMLElement[] {
  if (tiltCacheDirty || cachedTiltElements.some((el) => !el.isConnected)) {
    cachedTiltElements = Array.from(document.querySelectorAll<HTMLElement>(TILT_SELECTOR));
    tiltCacheDirty = false;
  }
  return cachedTiltElements;
}

function isInViewport(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const vw = window.innerWidth || document.documentElement.clientWidth;
  return rect.bottom >= 0 && rect.top <= vh && rect.right >= 0 && rect.left <= vw;
}

/** gamma (nghiêng trái/phải) & beta (ngả trước/sau, cầm máy ~45°) → toạ độ vệt sáng (%) */
export function tiltToSpecular(gamma: number, beta: number): { lx: number; ly: number } {
  const g = Math.max(-30, Math.min(30, gamma || 0)) / 30;
  const b = Math.max(-30, Math.min(30, (beta || 45) - 45)) / 30;
  return { lx: 28 + g * 32, ly: -12 + b * 26 };
}

function isMotionReduced(): boolean {
  const attr = document.documentElement.getAttribute('data-reduced-motion');
  if (attr === 'on') return true;
  if (attr === 'off') return false;
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

function tiltFrame(now: number): void {
  tilt.raf = 0;
  if (
    document.hidden ||
    document.documentElement.getAttribute('data-ui-style') === 'puzzle' ||
    document.documentElement.getAttribute('data-glass') !== 'full' ||
    isMotionReduced()
  ) {
    return;
  }
  if (now - tilt.lastFrameTime < TILT_MIN_INTERVAL_MS) {
    tilt.raf = requestAnimationFrame(tiltFrame);
    return;
  }
  tilt.lastFrameTime = now;

  // Lò xo mềm: tiến 28% mỗi nhịp 30Hz → mượt, không rung theo nhiễu cảm biến
  tilt.lx += (tilt.targetLx - tilt.lx) * 0.28;
  tilt.ly += (tilt.targetLy - tilt.ly) * 0.28;
  const value = `${tilt.lx.toFixed(1)}|${tilt.ly.toFixed(1)}`;
  if (value !== tilt.lastWritten) {
    tilt.lastWritten = value;
    const lxStr = `${tilt.lx.toFixed(1)}%`;
    const lyStr = `${tilt.ly.toFixed(1)}%`;
    // Dùng danh sách cache + chỉ cập nhật phần tử đang trong khung nhìn
    for (const el of getTiltElements()) {
      if (el.classList.contains('is-glass-pressed') || !isInViewport(el)) continue;
      el.style.setProperty('--glass-lx', lxStr);
      el.style.setProperty('--glass-ly', lyStr);
    }
  }
  if (Math.abs(tilt.targetLx - tilt.lx) > 0.2 || Math.abs(tilt.targetLy - tilt.ly) > 0.2) {
    tilt.raf = requestAnimationFrame(tiltFrame);
  }
}

function onDeviceOrientation(event: DeviceOrientationEvent): void {
  if (event.gamma === null || event.beta === null) return;
  if (
    document.hidden ||
    document.documentElement.getAttribute('data-ui-style') === 'puzzle' ||
    document.documentElement.getAttribute('data-glass') !== 'full' ||
    isMotionReduced()
  ) {
    return;
  }
  const next = tiltToSpecular(event.gamma, event.beta);
  tilt.targetLx = next.lx;
  tilt.targetLy = next.ly;
  if (!tilt.raf) tilt.raf = requestAnimationFrame(tiltFrame);
}

function onVisibilityChange(): void {
  if (document.hidden && tilt.raf) {
    cancelAnimationFrame(tilt.raf);
    tilt.raf = 0;
  }
}

function initGlassTilt(): void {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
  // iOS 13+ bắt xin quyền qua cử chỉ người dùng → bỏ qua, giữ vệt sáng tĩnh.
  // (Chromium mới cũng có requestPermission nhưng vẫn bắn sự kiện không cần hỏi → không dựa vào nó.)
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (isIOS) return;
  // Chỉ thiết bị cảm ứng (desktop có thể bắn event rỗng)
  if (!window.matchMedia?.('(pointer: coarse)').matches) return;

  window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange, { passive: true });
  window.addEventListener('popstate', invalidateTiltCache, { passive: true });
  if (typeof MutationObserver !== 'undefined' && document.body) {
    const mo = new MutationObserver(invalidateTiltCache);
    mo.observe(document.body, { childList: true, subtree: true });
  }
}

function scheduleAutoDowngradeProbe(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (getGlassPreference() !== 'auto') return;
  if (resolveGlassTier('auto') === 'lite') return;
  if (readAutoDowngrade() !== null) return;

  const runProbe = async (): Promise<void> => {
    if (document.hidden || getGlassPreference() !== 'auto') return;
    const current = resolveGlassTier('auto');
    if (current === 'lite') return;
    const sample1 = await measureFps(1200);
    if (document.hidden || getGlassPreference() !== 'auto') return;
    await new Promise((r) => window.setTimeout(r, 800));
    if (document.hidden || getGlassPreference() !== 'auto') return;
    const sample2 = await measureFps(1200);
    const next = evaluateAutoDowngrade(current, [sample1, sample2]);
    if (next) {
      saveAutoDowngrade(next);
      applyGlassTier(next);
    }
  };

  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
  window.setTimeout(() => {
    if (typeof ric === 'function') ric(() => void runProbe(), { timeout: 3000 });
    else void runProbe();
  }, 4500);
}

let initialized = false;

export function initGlass(): void {
  applyGlassTier();
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  try {
    window.matchMedia?.('(prefers-reduced-transparency: reduce)').addEventListener?.('change', () => applyGlassTier());
  } catch {
    /* trình duyệt cũ */
  }

  document.addEventListener('pointerdown', onPointerDown, { passive: true });
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerup', releasePress, { passive: true });
  document.addEventListener('pointercancel', releasePress, { passive: true });
  initGlassTilt();
  scheduleAutoDowngradeProbe();
}
