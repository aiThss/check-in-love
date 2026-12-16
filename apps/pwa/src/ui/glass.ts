/**
 * ui/glass.ts — Liquid Glass v3 runtime.
 *
 * 1. Phân hạng máy → `<html data-glass="full|lite">`.
 *    - lite: RAM <= 3GB, <= 4 nhân, Save-Data, prefers-reduced-transparency,
 *      hoặc người dùng chọn tay. Token blur = none (xem 00-tokens.css), giữ tint + rim.
 *    - Ghi đè thủ công: localStorage `lovecheck_ui_v2_glass` = 'auto' | 'full' | 'lite'.
 * 2. Vệt sáng theo ngón tay: phần tử `.glass-press` (và các nút .c-btn / .c-icon-btn /
 *    .c-nav__item) nhận --glass-lx/--glass-ly trong lúc nhấn, cập nhật qua rAF,
 *    một listener uỷ quyền duy nhất trên document (passive).
 */

export type GlassPreference = 'auto' | 'full' | 'lite';
export type GlassTier = 'full' | 'lite';

export const GLASS_STORAGE_KEY = 'lovecheck_ui_v2_glass';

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
  // Safari/iOS không có deviceMemory và hay báo số nhân thấp → chỉ hạ khi có cả 2 tín hiệu
  if (cores !== undefined && cores <= 4 && typeof hints.deviceMemory === 'number' && hints.deviceMemory <= 4) return 'lite';
  return 'full';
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
    if (value === 'full' || value === 'lite' || value === 'auto') return value;
  } catch {
    /* storage bị chặn → auto */
  }
  return 'auto';
}

export function resolveGlassTier(pref: GlassPreference = getGlassPreference()): GlassTier {
  if (pref === 'full' || pref === 'lite') return pref;
  return detectGlassTier(readDeviceHints());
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

// ── G4: vệt sáng trôi theo nghiêng máy (deviceorientation) ─────────────────
const TILT_SELECTOR = '.c-nav__bar, .c-nav__checkin, .glass-tilt';
const tilt = { lx: 28, ly: -12, targetLx: 28, targetLy: -12, raf: 0, lastWritten: '' };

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

function tiltFrame(): void {
  tilt.raf = 0;
  // Lò xo mềm: tiến 18% mỗi khung → mượt, không rung theo nhiễu cảm biến
  tilt.lx += (tilt.targetLx - tilt.lx) * 0.18;
  tilt.ly += (tilt.targetLy - tilt.ly) * 0.18;
  const value = `${tilt.lx.toFixed(1)}|${tilt.ly.toFixed(1)}`;
  if (value !== tilt.lastWritten) {
    tilt.lastWritten = value;
    // Chỉ ghi lên vài bề mặt kính (không ghi lên :root → tránh recalc style toàn cây)
    document.querySelectorAll<HTMLElement>(TILT_SELECTOR).forEach((el) => {
      if (el.classList.contains('is-glass-pressed')) return;
      el.style.setProperty('--glass-lx', `${tilt.lx.toFixed(1)}%`);
      el.style.setProperty('--glass-ly', `${tilt.ly.toFixed(1)}%`);
    });
  }
  if (Math.abs(tilt.targetLx - tilt.lx) > 0.2 || Math.abs(tilt.targetLy - tilt.ly) > 0.2) {
    tilt.raf = requestAnimationFrame(tiltFrame);
  }
}

function onDeviceOrientation(event: DeviceOrientationEvent): void {
  if (event.gamma === null || event.beta === null) return;
  if (document.documentElement.getAttribute('data-glass') !== 'full' || isMotionReduced()) return;
  const next = tiltToSpecular(event.gamma, event.beta);
  tilt.targetLx = next.lx;
  tilt.targetLy = next.ly;
  if (!tilt.raf) tilt.raf = requestAnimationFrame(tiltFrame);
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
}
