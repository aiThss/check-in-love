import '../styles/polaroid-cover.css';
import '../styles/20-pages/checkin-venue.css';
import { createVnVenueChip } from '../ui/vn-icon';
import { createVoicePlayer, stopActiveVoicePlayback } from '../ui/voice-player';
import { getCachedThumbObjectUrl } from '../utils/memory-image-loader';

export interface PolaroidCoverOptions {
  imageUrl: string;
  title?: string;
  dateText?: string;
  hasCustomCaption?: boolean;
  venue?: { id: string; name: string } | null;
  audio?: { url: string; durationMs?: number; waveform?: number[] } | null;
  /** Kept for backward compatibility with the previous cover API. */
  timerSeconds?: number;
  revealThreshold?: number;
  brushRadius?: number;
  /** Kept for backward compatibility with the previous cover API. */
  textColumns?: string[];
  forceScratch?: boolean;
  coverText?: string;
  /** Starts a fresh scratch session even if this image was opened before. */
  restartScratch?: boolean;
  onRevealed?: () => void;
}

const DEFAULT_REVEAL_THRESHOLD = 0.58;
const DEFAULT_COVER_TEXT = 'Chào ngày mới nhé';
const STAGE_CORNER_RADIUS = 28;
const STORAGE_PREFIX = 'lovecheck:daily-surprise:love-foil:v1:';
const GLOBAL_INSTALL_KEY = '__loveCheckLoveFoilInstalled';

function isReducedMotionPreferred(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'on') {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

function isDarkThemeActive(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
}

type LoveFoilWindow = Window & {
  [GLOBAL_INSTALL_KEY]?: boolean;
};

function normalizeImageUrl(value: string): string {
  try {
    return new URL(value, window.location.href).href;
  } catch {
    return value;
  }
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function getRevealStorageKey(imageUrl: string): string {
  return `${STORAGE_PREFIX}${hashString(normalizeImageUrl(imageUrl))}`;
}

function readRevealState(imageUrl: string): boolean {
  try {
    return localStorage.getItem(getRevealStorageKey(imageUrl)) === 'opened';
  } catch {
    return false;
  }
}

function saveRevealState(imageUrl: string): void {
  try {
    localStorage.setItem(getRevealStorageKey(imageUrl), 'opened');
  } catch {
    // Storage may be unavailable in private mode. The reveal still works in-memory.
  }
}

function isElementVisible(element: Element): boolean {
  return !element.closest('[hidden], [aria-hidden="true"], [inert]');
}

function isMemorySearchActive(): boolean {
  const input = document.querySelector<HTMLInputElement>('.memories-search-input');
  return Boolean(input?.value.trim());
}

function getLatestImageCandidates(): HTMLImageElement[] {
  const candidates: Array<HTMLImageElement | null> = [
    document.querySelector<HTMLImageElement>('.checkin-card .checkin-card-image'),
    document.querySelector<HTMLImageElement>(
      '.recent-memories-list .recent-memory-item:first-child .rm-photo-wrap img',
    ),
  ];

  if (!isMemorySearchActive()) {
    candidates.push(
      document.querySelector<HTMLImageElement>(
        '.memory-grid .memory-tile:first-child .memory-item img',
      ),
    );
  }

  return candidates.filter(
    (candidate): candidate is HTMLImageElement => Boolean(candidate && isElementVisible(candidate)),
  );
}

function isLatestSurpriseImage(imageUrl: string): boolean {
  const normalizedTarget = normalizeImageUrl(imageUrl);
  return getLatestImageCandidates().some((image) => {
    const source = image.dataset.fullSrc || image.currentSrc || image.src;
    return normalizeImageUrl(source) === normalizedTarget;
  });
}

function getPillImage(pill: Element): HTMLImageElement | null {
  const surface = pill.closest('.checkin-card, .rm-photo-wrap, .memory-item');
  return surface?.querySelector<HTMLImageElement>('img:not(.c-vn-venue-chip__logo)') ?? null;
}

function isLatestPill(pill: Element): boolean {
  if (pill.closest('.checkin-card')) return true;

  const recentItem = pill.closest('.recent-memory-item');
  if (recentItem) return recentItem.parentElement?.firstElementChild === recentItem;

  const memoryTile = pill.closest('.memory-tile');
  if (memoryTile) {
    return !isMemorySearchActive() && memoryTile.parentElement?.firstElementChild === memoryTile;
  }

  return false;
}

function getSurfaceCopy(pill: Element): { title: string; dateText: string; hasCustomCaption: boolean } {
  const checkinCard = pill.closest('.checkin-card');
  if (checkinCard) {
    const custom = checkinCard.querySelector<HTMLElement>('.checkin-card-overlay-text')?.textContent?.trim() || '';
    return {
      title: custom || 'Bất ngờ mới dành cho bạn 💖',
      dateText:
        checkinCard.querySelector<HTMLElement>('.checkin-card-overlay-meta')?.textContent?.trim() ||
        'Check-in mới nhất',
      hasCustomCaption: Boolean(custom),
    };
  }

  const recentCard = pill.closest('.recent-memory-card');
  if (recentCard) {
    const custom = recentCard.querySelector<HTMLElement>('.rm-caption')?.textContent?.trim() || '';
    return {
      title: custom || 'Bất ngờ mới dành cho bạn 💖',
      dateText:
        recentCard.querySelector<HTMLElement>('.rm-time')?.textContent?.trim() ||
        'Check-in mới nhất',
      hasCustomCaption: Boolean(custom),
    };
  }

  const memoryItem = pill.closest('.memory-item');
  const custom = memoryItem?.querySelector<HTMLElement>('.memory-item-info-text')?.textContent?.trim() || '';
  const owner = memoryItem?.querySelector<HTMLElement>('.p-memory-item__owner')?.textContent?.trim() || '';
  const stamp = memoryItem?.querySelector<HTMLElement>('.p-memory-item__time')?.textContent?.trim() || '';
  return {
    title: custom || owner || 'Bất ngờ mới dành cho bạn 💖',
    dateText: custom ? [owner, stamp].filter(Boolean).join(' · ') : (stamp || 'Check-in mới nhất'),
    hasCustomCaption: Boolean(custom),
  };
}

function syncScratchPills(): void {
  const searchActive = isMemorySearchActive();
  document.documentElement.classList.toggle('love-foil-search-active', searchActive);

  document.querySelectorAll<HTMLElement>('.polaroid-scratch-pill').forEach((pill) => {
    const image = getPillImage(pill);
    const scratchEnabled = image?.dataset.scratchEnabled !== 'false';
    const latest = Boolean(image && scratchEnabled && isLatestPill(pill));

    const opened = Boolean(image && readRevealState(image.dataset.fullSrc || image.currentSrc || image.src));
    pill.hidden = !latest;
    pill.setAttribute('aria-hidden', latest ? 'false' : 'true');
    pill.classList.toggle('is-opened', opened);

    const labelSpan = pill.querySelector<HTMLElement>('.polaroid-scratch-pill__label');
    const nextText = opened ? 'Cào lại' : 'Cào mở';
    if (labelSpan) {
      if (labelSpan.textContent !== nextText) labelSpan.textContent = nextText;
    } else if (!pill.children.length) {
      pill.innerHTML = `<span class="polaroid-scratch-pill__star" aria-hidden="true">✦</span><span class="polaroid-scratch-pill__label">${nextText}</span>`;
    }

    if (latest) {
      pill.setAttribute('role', 'button');
      pill.setAttribute('aria-label', 'Mở bất ngờ Love Foil');
      pill.tabIndex = 0;
    } else {
      pill.removeAttribute('role');
      pill.tabIndex = -1;
    }
  });
}

function injectLatestCheckinPill(): void {
  document.querySelectorAll<HTMLElement>('.checkin-card').forEach((card) => {
    const image = card.querySelector<HTMLImageElement>('.checkin-card-image');
    if (!image || image.dataset.scratchEnabled === 'false' || card.querySelector('.polaroid-scratch-pill')) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'polaroid-scratch-pill polaroid-scratch-pill--latest';
    button.setAttribute('aria-label', 'Mở bất ngờ Love Foil');
    button.innerHTML =
      '<span class="polaroid-scratch-pill__star" aria-hidden="true">✦</span><span class="polaroid-scratch-pill__label">Cào mở</span>';
    button.addEventListener('pointerdown', (event) => event.stopPropagation());
    card.appendChild(button);
  });
}

let syncFrame: number | null = null;

function schedulePillSync(): void {
  if (typeof document === 'undefined') return;
  if (typeof requestAnimationFrame === 'undefined') {
    injectLatestCheckinPill();
    syncScratchPills();
    return;
  }
  if (syncFrame !== null) return;
  syncFrame = requestAnimationFrame(() => {
    syncFrame = null;
    injectLatestCheckinPill();
    syncScratchPills();
  });
}

function openPillSurprise(pill: Element): void {
  const image = getPillImage(pill);
  if (!image) return;

  const copy = getSurfaceCopy(pill);
  const venueId = (image.dataset.venueId || '').trim();
  const venueName = (image.dataset.venueName || '').trim();
  openPolaroidCoverModal({
    imageUrl: image.dataset.fullSrc || image.currentSrc || image.src,
    title: copy.title,
    dateText: copy.dateText,
    hasCustomCaption: copy.hasCustomCaption,
    venue: venueId ? { id: venueId, name: venueName || venueId } : null,
    forceScratch: true,
    coverText: image.dataset.surpriseText,
    restartScratch: true,
  });
}

function installLatestCheckinLoveFoil(): void {
  const appWindow = window as LoveFoilWindow;
  if (appWindow[GLOBAL_INSTALL_KEY]) return;
  appWindow[GLOBAL_INSTALL_KEY] = true;

  document.addEventListener(
    'click',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const pill = target.closest('.polaroid-scratch-pill');
      if (!pill || (pill as HTMLElement).hidden) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      openPillSurprise(pill);
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const pill = target.closest('.polaroid-scratch-pill');
      if (!pill || (pill as HTMLElement).hidden) return;

      event.preventDefault();
      openPillSurprise(pill);
    },
    true,
  );

  document.addEventListener('input', (event) => {
    if (event.target instanceof Element && event.target.matches('.memories-search-input')) {
      schedulePillSync();
    }
  });

  const observer = new MutationObserver(schedulePillSync);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  schedulePillSync();
}

interface FoilStampMeta {
  senderUpper: string;
  dateLabel: string;
  timeLabel: string;
}

function extractFoilStampMeta(dateText: string): FoilStampMeta {
  const now = new Date();
  const defaultDate = `${String(now.getDate()).padStart(2, '0')} THG ${now.getMonth() + 1}`;
  const timeMatch = dateText.match(/\b(\d{1,2}:\d{2})\b/);
  const timeLabel = timeMatch?.[1] ?? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const dmMatch = dateText.match(/\b(\d{1,2})\s*(?:thg|\/)\s*(\d{1,2})\b/i);
  const dateLabel = dmMatch
    ? `${String(Number(dmMatch[1])).padStart(2, '0')} THG ${Number(dmMatch[2])}`
    : defaultDate;

  const firstPart = (dateText.split('·')[0] ?? '').trim();
  const isGenericPart =
    !firstPart ||
    /^(ảnh đầu tiên|check-in|lúc\s|\d{1,2}:\d{2}|vừa xong|\d+\s*(phút|giờ))/i.test(firstPart);
  const senderUpper = isGenericPart ? '' : firstPart.toUpperCase();

  return { senderUpper, dateLabel, timeLabel };
}

function tryBuildUntaintedMistLayer(
  source: HTMLImageElement | null,
  width: number,
  height: number,
): HTMLCanvasElement | null {
  if (!source || !source.complete || source.naturalWidth <= 0 || width <= 0 || height <= 0) {
    return null;
  }
  try {
    const offscreen = document.createElement('canvas');
    offscreen.width = Math.max(1, Math.round(width));
    offscreen.height = Math.max(1, Math.round(height));
    const octx = offscreen.getContext('2d');
    if (!octx) return null;
    octx.save();
    if ('filter' in octx) {
      octx.filter = 'blur(20px) saturate(1.28) brightness(1.06)';
    }
    octx.drawImage(source, -24, -24, offscreen.width + 48, offscreen.height + 48);
    octx.restore();
    // Verify offscreen canvas is NOT cross-origin tainted before ever touching the main scratch canvas
    octx.getImageData(0, 0, 1, 1);
    return offscreen;
  } catch {
    return null;
  }
}

function drawLoveFoil(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  coverText: string,
  meta: FoilStampMeta,
  mistLayer: HTMLCanvasElement | null,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);

  const isDark = isDarkThemeActive();

  const roundedPath = (x: number, y: number, boxWidth: number, boxHeight: number, radius: number): void => {
    const r = Math.min(radius, boxWidth / 2, boxHeight / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + boxWidth - r, y);
    ctx.quadraticCurveTo(x + boxWidth, y, x + boxWidth, y + r);
    ctx.lineTo(x + boxWidth, y + boxHeight - r);
    ctx.quadraticCurveTo(x + boxWidth, y + boxHeight, x + boxWidth - r, y + boxHeight);
    ctx.lineTo(x + r, y + boxHeight);
    ctx.quadraticCurveTo(x, y + boxHeight, x, y + boxHeight - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  // 1. Nền Sương Kính Bình Minh (A): lấy mẫu ảnh mờ sương ấm (hoặc nền bokeh bình minh ấm áp)
  if (mistLayer) {
    ctx.drawImage(mistLayer, 0, 0, width, height);
  } else {
    const dawnBase = ctx.createLinearGradient(0, 0, width, height);
    if (isDark) {
      dawnBase.addColorStop(0, '#2a1622');
      dawnBase.addColorStop(0.45, '#59283e');
      dawnBase.addColorStop(1, '#3b202d');
    } else {
      dawnBase.addColorStop(0, '#e8a8bc');
      dawnBase.addColorStop(0.48, '#f4c2b8');
      dawnBase.addColorStop(1, '#fbe0c6');
    }
    ctx.fillStyle = dawnBase;
    ctx.fillRect(0, 0, width, height);
  }

  const mist = ctx.createLinearGradient(0, 0, width, height);
  if (isDark) {
    mist.addColorStop(0, 'rgba(34, 20, 30, 0.76)');
    mist.addColorStop(0.5, 'rgba(60, 27, 43, 0.66)');
    mist.addColorStop(1, 'rgba(38, 22, 32, 0.78)');
  } else {
    mist.addColorStop(0, 'rgba(255, 243, 246, 0.76)');
    mist.addColorStop(0.52, 'rgba(255, 228, 236, 0.64)');
    mist.addColorStop(1, 'rgba(255, 237, 222, 0.76)');
  }
  ctx.fillStyle = mist;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.78, height * 0.16, 4, width * 0.78, height * 0.16, width * 0.62);
  glow.addColorStop(0, isDark ? 'rgba(255, 132, 176, 0.32)' : 'rgba(255, 255, 255, 0.78)');
  glow.addColorStop(1, 'rgba(255, 180, 200, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const drops: ReadonlyArray<[number, number, number]> = [
    [0.13, 0.17, 3.1], [0.21, 0.12, 1.9], [0.11, 0.72, 2.9], [0.18, 0.81, 3.8],
    [0.86, 0.73, 3.0], [0.79, 0.82, 2.1], [0.29, 0.19, 1.7], [0.69, 0.78, 2.4],
  ];
  for (const [dx, dy, r] of drops) {
    const x = width * dx;
    const y = height * dy;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? 'rgba(255, 235, 242, 0.28)' : 'rgba(255, 255, 255, 0.64)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fill();
    ctx.restore();
  }

  // 2. Đường khâu bưu thiếp nét đứt & nếp phong bì hội tụ về dấu sáp (C)
  const cardW = width * 0.8;
  const cardH = height * 0.45;
  const cardX = (width - cardW) / 2;
  const cardY = height * 0.3;
  const sealX = width / 2;
  const sealY = cardY + 2;

  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(255, 230, 238, 0.18)' : 'rgba(155, 52, 84, 0.18)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(18, 18);
  ctx.lineTo(sealX, sealY);
  ctx.lineTo(width - 18, 18);
  ctx.stroke();

  roundedPath(14, 14, width - 28, height - 28, 20);
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([5, 4]);
  ctx.strokeStyle = isDark ? 'rgba(255, 235, 242, 0.22)' : 'rgba(155, 52, 84, 0.22)';
  ctx.stroke();
  ctx.restore();

  // 3. Con dấu bưu ấn ngày giờ gửi ở góc phải trên (C)
  ctx.save();
  ctx.translate(width - 56, 48);
  ctx.rotate(0.11);
  ctx.strokeStyle = isDark ? 'rgba(255, 214, 226, 0.62)' : 'rgba(165, 38, 74, 0.62)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 25, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.stroke();
  for (const wy of [-6, 0, 6]) {
    ctx.beginPath();
    ctx.moveTo(-44, wy);
    ctx.quadraticCurveTo(-38, wy - 2.5, -33, wy);
    ctx.quadraticCurveTo(-29, wy + 2.5, -25, wy);
    ctx.stroke();
  }
  ctx.fillStyle = isDark ? 'rgba(255, 228, 236, 0.88)' : 'rgba(150, 30, 66, 0.85)';
  ctx.font = "700 8px 'Be Vietnam Pro', system-ui, sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.dateLabel, 0, -4);
  ctx.font = "800 9px 'Be Vietnam Pro', system-ui, sans-serif";
  ctx.fillText(meta.timeLabel, 0, 7);
  ctx.restore();

  // 4. Thẻ kính mờ trong suốt đặt dưới dấu sáp (A + C)
  ctx.save();
  roundedPath(cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = isDark ? 'rgba(24, 14, 22, 0.6)' : 'rgba(255, 252, 250, 0.66)';
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.38)' : 'rgba(130, 32, 66, 0.15)';
  ctx.shadowBlur = 24;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.restore();

  // 5. Con dấu sáp trái tim đỏ hồng 3D niêm phong ngay đỉnh thẻ kính (C)
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.52)' : 'rgba(120, 14, 44, 0.32)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;

  const waxOuter = ctx.createRadialGradient(sealX - 9, sealY - 10, 3, sealX, sealY, 30);
  waxOuter.addColorStop(0, '#ff6a95');
  waxOuter.addColorStop(0.58, '#d41e58');
  waxOuter.addColorStop(1, '#8c0d36');
  ctx.fillStyle = waxOuter;

  ctx.beginPath();
  const lobes = 12;
  const baseR = 27.5;
  for (let i = 0; i <= 72; i += 1) {
    const a = (i / 72) * Math.PI * 2;
    const wobble = Math.sin(a * lobes) * 1.1 + Math.cos(a * 5) * 0.8;
    const r = baseR + wobble;
    const px = sealX + Math.cos(a) * r;
    const py = sealY + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const waxInner = ctx.createLinearGradient(sealX - 18, sealY - 18, sealX + 18, sealY + 18);
  waxInner.addColorStop(0, '#a81242');
  waxInner.addColorStop(1, '#e83e74');
  ctx.fillStyle = waxInner;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 19.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 226, 234, 0.52)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 19.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(sealX, sealY, 23.5, -Math.PI * 0.82, -Math.PI * 0.32);
  ctx.stroke();

  ctx.fillStyle = '#fff5f7';
  ctx.shadowColor = 'rgba(90, 6, 30, 0.45)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.font = '18px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♥', sealX, sealY + 1);
  ctx.restore();

  // 6. Tiêu đề nhỏ & lời nhắn viết tay nghiêng Fraunces bên trong thẻ kính (không có dòng nhắc chạm thừa)
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isDark ? 'rgba(255, 218, 230, 0.78)' : 'rgba(130, 38, 66, 0.78)';
  ctx.font = "700 10.5px 'Be Vietnam Pro', system-ui, sans-serif";
  const headerLine = meta.senderUpper
    ? `${meta.senderUpper} · NIÊM PHONG ĐẦU NGÀY`
    : 'NIÊM PHONG ĐẦU NGÀY';
  ctx.fillText(headerLine, width / 2, cardY + 44);

  const message = `“${(coverText.trim() || DEFAULT_COVER_TEXT)}”`;
  const words = message.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  const maxWidth = cardW - 34;
  ctx.fillStyle = isDark ? '#fff5f8' : '#3a1322';
  ctx.font = "italic 600 16.5px 'Fraunces Variable', 'Be Vietnam Pro', 'Times New Roman', serif";
  words.forEach((word) => {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth && lines.length < 2) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  });
  if (line) lines.push(line);
  const visibleLines = lines.slice(0, 3);
  const lineHeight = 23;
  const titleStart = cardY + cardH * 0.65 - ((visibleLines.length - 1) * lineHeight) / 2;
  visibleLines.forEach((text, index) => {
    ctx.fillText(text, width / 2, titleStart + index * lineHeight);
  });
  ctx.restore();

  ctx.restore();
}

function getStageCornerRadius(width: number, height: number): number {
  return Math.min(STAGE_CORNER_RADIUS, width / 2, height / 2);
}

function clipToStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  radius = getStageCornerRadius(width, height),
): void {
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(width - radius, 0);
  ctx.quadraticCurveTo(width, 0, width, radius);
  ctx.lineTo(width, height - radius);
  ctx.quadraticCurveTo(width, height, width - radius, height);
  ctx.lineTo(radius, height);
  ctx.quadraticCurveTo(0, height, 0, height - radius);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();
  ctx.clip();
}

function isInsideRoundedStage(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): boolean {
  if (x < 0 || y < 0 || x > width || y > height) return false;
  if (x >= radius && x <= width - radius) return true;
  if (y >= radius && y <= height - radius) return true;

  const cornerX = x < radius ? radius : width - radius;
  const cornerY = y < radius ? radius : height - radius;
  return (x - cornerX) ** 2 + (y - cornerY) ** 2 <= radius ** 2;
}

export function openPolaroidCoverModal(options: PolaroidCoverOptions): { close: () => void } {
  const {
    imageUrl,
    title = 'Bất ngờ mới dành cho bạn 💖',
    dateText = 'Check-in mới nhất',
    hasCustomCaption = false,
    venue,
    audio,
    revealThreshold = DEFAULT_REVEAL_THRESHOLD,
    brushRadius,
    forceScratch,
    coverText = DEFAULT_COVER_TEXT,
    restartScratch = false,
    onRevealed,
  } = options;

  let resolvedVenue = venue ?? null;
  if (venue === undefined && typeof document !== 'undefined') {
    const normalizedTarget = normalizeImageUrl(imageUrl);
    const taggedImg = Array.from(document.querySelectorAll<HTMLImageElement>('img[data-venue-id]')).find(
      (candidate) => normalizeImageUrl(candidate.dataset.fullSrc || candidate.currentSrc || candidate.src) === normalizedTarget,
    );
    const taggedId = (taggedImg?.dataset.venueId || '').trim();
    if (taggedId) {
      resolvedVenue = {
        id: taggedId,
        name: (taggedImg?.dataset.venueName || '').trim() || taggedId,
      };
    }
  }

  const latestImage = isLatestSurpriseImage(imageUrl);
  const scratchEligible = forceScratch ?? latestImage;
  const alreadyOpened = readRevealState(imageUrl);
  let revealed = !scratchEligible || (alreadyOpened && !restartScratch);
  let scratching = false;
  let ratioFrame: number | null = null;
  let ratioTimer: number | null = null;
  let lastRatioCheckAt = 0;
  let width = 0;
  let height = 0;
  let stageRadius = STAGE_CORNER_RADIUS;
  let successTimer: number | null = null;
  let destroyed = false;

  const stampMeta = extractFoilStampMeta(dateText);
  const backdrop = document.createElement('div');
  backdrop.className = 'polaroid-modal-backdrop love-foil-modal';

  const modal = document.createElement('div');
  modal.className = 'polaroid-modal-container polaroid-daily-card';

  const topbar = document.createElement('div');
  topbar.className = `polaroid-topbar${scratchEligible ? '' : ' is-viewer-only'}`;
  if (scratchEligible) {
    const morningChip = document.createElement('span');
    morningChip.className = 'polaroid-morning-chip';
    morningChip.innerHTML = `<i class="polaroid-morning-dot" aria-hidden="true"></i><span>Ảnh đầu ngày · ${stampMeta.timeLabel}</span>`;
    topbar.appendChild(morningChip);
  }
  const topActions = document.createElement('div');
  topActions.className = 'polaroid-top-actions';
  let replayBtn: HTMLButtonElement | null = null;
  if (scratchEligible) {
    replayBtn = document.createElement('button');
    replayBtn.type = 'button';
    replayBtn.className = 'polaroid-top-btn';
    replayBtn.setAttribute('aria-label', 'Phủ lại lớp cào để cào lại');
    replayBtn.textContent = '↺ Cào lại';
    topActions.appendChild(replayBtn);
  }
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'polaroid-top-btn polaroid-top-btn--icon';
  closeBtn.setAttribute('aria-label', 'Đóng khung ảnh');
  closeBtn.textContent = '✕';
  topActions.appendChild(closeBtn);
  topbar.appendChild(topActions);

  const stage = document.createElement('div');
  stage.className = 'polaroid-stage-view';
  stage.classList.toggle('is-revealed', revealed);

  const image = document.createElement('img');
  image.className = 'polaroid-stage-photo';
  const cachedThumb = getCachedThumbObjectUrl(imageUrl);
  let thumbMistSource: HTMLImageElement | null = null;
  if (cachedThumb) {
    stage.style.backgroundImage = `url("${cachedThumb}")`;
    stage.style.backgroundSize = 'cover';
    stage.style.backgroundPosition = 'center';
    if (typeof Image !== 'undefined') {
      thumbMistSource = new Image();
      thumbMistSource.src = cachedThumb;
    }
  }
  image.decoding = 'async';
  image.src = imageUrl;
  image.alt = title;

  const canvas = document.createElement('canvas');
  canvas.className = 'polaroid-stage-canvas';
  canvas.setAttribute('aria-label', 'Cào lớp Love Foil để mở ảnh');

  const sparkleCanvas = document.createElement('canvas');
  sparkleCanvas.className = 'polaroid-sparkle-canvas';
  sparkleCanvas.setAttribute('aria-hidden', 'true');

  const hud = document.createElement('div');
  hud.className = `polaroid-hud${revealed ? ' hidden' : ''}`;
  hud.innerHTML = `
    <div class="polaroid-hud-progress" role="progressbar" aria-label="Tiến độ cào ảnh" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="polaroid-hud-bar"></div></div>
    <span class="polaroid-hud-pct">0%</span>
    <button type="button" class="polaroid-hud-quick" aria-label="Mở ngay ảnh đầu ngày">Mở ngay</button>
  `;

  const success = document.createElement('div');
  success.className = 'polaroid-success hidden';
  success.innerHTML = '<span>♥</span><strong>Đã mở ngày mới!</strong>';

  const footer = document.createElement('div');
  footer.className = 'polaroid-love-foil-footer';

  const copy = document.createElement('div');
  const heading = document.createElement('strong');
  if (hasCustomCaption) heading.className = 'polaroid-custom-caption';
  heading.textContent = title;
  const meta = document.createElement('span');
  meta.textContent = dateText;
  copy.append(heading, meta);
  if (resolvedVenue && resolvedVenue.id) {
    const venueRow = document.createElement('div');
    venueRow.className = 'polaroid-venue-row';
    venueRow.appendChild(createVnVenueChip(resolvedVenue, { size: 22, compact: true }));
    copy.appendChild(venueRow);
  }
  if (audio?.url) {
    const audioRow = document.createElement('div');
    audioRow.className = 'p-polaroid-audio-row';
    audioRow.appendChild(
      createVoicePlayer({
        audioUrl: audio.url,
        durationMs: audio.durationMs,
        waveform: audio.waveform,
        compact: true,
        variant: 'polaroid',
      }),
    );
    copy.appendChild(audioRow);
  }

  const status = document.createElement('span');
  status.className = `polaroid-love-foil-status${alreadyOpened && !restartScratch ? ' is-opened' : ''}`;
  status.textContent = restartScratch ? 'Cào lại' : alreadyOpened ? 'Đã mở' : scratchEligible ? 'Mở ngày mới' : 'Kỷ niệm';

  footer.append(copy, status);
  stage.append(image, canvas, sparkleCanvas, hud, success);
  modal.append(topbar, stage, footer);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  let mistLayerCache: HTMLCanvasElement | null = null;
  let hasScratchedCurrentSession = false;

  const refreshMistAndRepaint = (): void => {
    if (destroyed || revealed || hasScratchedCurrentSession) return;
    mistLayerCache = null;
    resize();
  };
  image.addEventListener('load', refreshMistAndRepaint);
  thumbMistSource?.addEventListener('load', refreshMistAndRepaint);

  const context = canvas.getContext('2d', { willReadFrequently: true });
  const sparkleCtx = sparkleCanvas.getContext('2d');
  if (!context) {
    canvas.remove();
    sparkleCanvas.remove();
    revealed = true;
    stage.classList.add('is-revealed');
  }

  const ctx = context;
  const progressBar = hud.querySelector<HTMLElement>('.polaroid-hud-bar');
  const progressTrack = hud.querySelector<HTMLElement>('.polaroid-hud-progress');
  const progressPct = hud.querySelector<HTMLElement>('.polaroid-hud-pct');
  const quickOpenBtn = hud.querySelector<HTMLButtonElement>('.polaroid-hud-quick');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pointer = { lastX: 0, lastY: 0 };

  interface MistParticle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    alpha: number;
    color: string;
  }
  const particles: MistParticle[] = [];
  let particleRaf: number | null = null;

  function stepParticles(): void {
    if (!sparkleCtx || destroyed) {
      particleRaf = null;
      return;
    }
    sparkleCtx.clearRect(0, 0, width, height);
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i]!;
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= 0.04;
      if (p.alpha <= 0) {
        particles.splice(i, 1);
        continue;
      }
      sparkleCtx.save();
      sparkleCtx.globalAlpha = p.alpha;
      sparkleCtx.fillStyle = p.color;
      sparkleCtx.beginPath();
      sparkleCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      sparkleCtx.fill();
      sparkleCtx.restore();
    }
    particleRaf = particles.length > 0 ? requestAnimationFrame(stepParticles) : null;
  }

  function spawnParticles(x: number, y: number): void {
    if (!sparkleCtx || isReducedMotionPreferred()) return;
    const palette = ['#ffffff', '#ffd6e6', '#ff85a9'] as const;
    for (let i = 0; i < 3; i += 1) {
      particles.push({
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 1.4,
        vy: -0.4 - Math.random() * 1.2,
        r: 1.5 + Math.random() * 2.3,
        alpha: 0.94,
        color: palette[i % palette.length]!,
      });
    }
    if (particleRaf === null) {
      particleRaf = requestAnimationFrame(stepParticles);
    }
  }

  function updateProgress(ratio: number): void {
    const normalized = revealThreshold > 0 ? Math.min(1, ratio / revealThreshold) : ratio;
    const percentage = Math.min(100, Math.round(normalized * 100));
    if (progressBar) progressBar.style.width = `${percentage}%`;
    if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(percentage));
    if (progressPct) progressPct.textContent = `${percentage}%`;
  }

  function resize(): void {
    if (!ctx) return;
    // offset dimensions intentionally ignore the modal's entrance transform.
    // getBoundingClientRect() is smaller while the scale animation runs, which
    // previously left a visible strip of the photo along the canvas edge.
    const stageWidth = stage.offsetWidth;
    const stageHeight = stage.offsetHeight;
    if (stageWidth <= 0 || stageHeight <= 0) return;

    width = stageWidth;
    height = stageHeight;
    const cssRadius = Number.parseFloat(window.getComputedStyle(stage).borderTopLeftRadius);
    stageRadius = Number.isFinite(cssRadius)
      ? Math.min(cssRadius, width / 2, height / 2)
      : getStageCornerRadius(width, height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    sparkleCanvas.width = Math.round(width * dpr);
    sparkleCanvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sparkleCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!revealed) {
      if (!mistLayerCache) {
        mistLayerCache =
          tryBuildUntaintedMistLayer(thumbMistSource, width, height) ??
          tryBuildUntaintedMistLayer(image, width, height);
      }
      ctx.save();
      clipToStage(ctx, width, height, stageRadius);
      drawLoveFoil(ctx, width, height, coverText, stampMeta, mistLayerCache);
      ctx.restore();
      updateProgress(0);
    }
  }

  function getClearedRatio(): number {
    if (!ctx || canvas.width === 0 || canvas.height === 0) return 0;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const stride = 4 * 24;
    let cleared = 0;
    let sampled = 0;

    const radius = Math.min(stageRadius * dpr, canvas.width / 2, canvas.height / 2);
    for (let index = 3; index < pixels.length; index += stride) {
      const pixel = (index - 3) / 4;
      const x = pixel % canvas.width;
      const y = Math.floor(pixel / canvas.width);
      if (!isInsideRoundedStage(x, y, canvas.width, canvas.height, radius)) continue;
      sampled += 1;
      if (pixels[index] < 32) cleared += 1;
    }

    return sampled > 0 ? cleared / sampled : 0;
  }

  function reveal(): void {
    if (revealed) return;
    revealed = true;
    scratching = false;
    updateProgress(1);
    saveRevealState(imageUrl);
    stage.classList.add('is-revealed');
    hud.classList.add('hidden');
    success.classList.remove('hidden');
    successTimer = window.setTimeout(() => {
      success.classList.add('hidden');
      successTimer = null;
    }, 2000);
    status.classList.add('is-opened');
    status.textContent = 'Đã mở';
    syncScratchPills();
    onRevealed?.();
  }

  function scheduleRatioCheck(immediate = false): void {
    if (!ctx || revealed || ratioFrame !== null) return;
    if (immediate && ratioTimer !== null) {
      clearTimeout(ratioTimer);
      ratioTimer = null;
    }
    if (ratioTimer !== null) return;
    const delay = immediate ? 0 : Math.max(0, 90 - (performance.now() - lastRatioCheckAt));
    ratioTimer = window.setTimeout(() => {
      ratioTimer = null;
      ratioFrame = requestAnimationFrame(() => {
        ratioFrame = null;
        lastRatioCheckAt = performance.now();
        const ratio = getClearedRatio();
        updateProgress(ratio);
        if (ratio >= revealThreshold) reveal();
      });
    }, delay);
  }

  function getPoint(event: PointerEvent): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function restartSession(): void {
    if (!ctx) return;
    if (successTimer !== null) {
      clearTimeout(successTimer);
      successTimer = null;
    }
    revealed = false;
    scratching = false;
    hasScratchedCurrentSession = false;
    canvas.classList.remove('fading');
    stage.classList.remove('is-revealed');
    hud.classList.remove('hidden');
    success.classList.add('hidden');
    status.classList.remove('is-opened');
    status.textContent = 'Cào lại';
    resize();
  }

  function scratchAt(x: number, y: number): void {
    if (!ctx || revealed || width <= 0 || height <= 0) return;
    hasScratchedCurrentSession = true;

    const radius = brushRadius ?? Math.max(26, Math.min(width, height) * 0.105);
    ctx.save();
    clipToStage(ctx, width, height, stageRadius);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = radius * 1.85;
    ctx.beginPath();
    ctx.moveTo(pointer.lastX, pointer.lastY);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    pointer.lastX = x;
    pointer.lastY = y;
    spawnParticles(x, y);
    scheduleRatioCheck();
  }

  const onPointerDown = (event: PointerEvent): void => {
    if (revealed || !ctx) return;
    event.preventDefault();
    const point = getPoint(event);
    scratching = true;
    pointer.lastX = point.x;
    pointer.lastY = point.y;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional in older WebViews.
    }
    scratchAt(point.x, point.y);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!scratching || revealed) return;
    event.preventDefault();
    const point = getPoint(event);
    scratchAt(point.x, point.y);
  };

  let lastSealTapAt = 0;

  const onPointerUp = (event: PointerEvent): void => {
    scratching = false;
    try {
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional in older WebViews.
    }
    if (!revealed && width > 0 && height > 0) {
      const pt = getPoint(event);
      const nearSeal = Math.hypot(pt.x - width / 2, pt.y - height * 0.305) <= 46;
      const now = Date.now();
      if (nearSeal && now - lastSealTapAt < 320) {
        reveal();
        return;
      }
      lastSealTapAt = nearSeal ? now : 0;
    }
    scheduleRatioCheck(true);
  };

  const onDoubleClick = (): void => {
    if (!revealed) reveal();
  };

  closeBtn.addEventListener('click', () => destroy());
  replayBtn?.addEventListener('click', () => restartSession());
  quickOpenBtn?.addEventListener('click', () => reveal());

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerUp);
  canvas.addEventListener('dblclick', onDoubleClick);

  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(stage);
  window.addEventListener('resize', resize);

  const onEscape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') destroy();
  };

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    stopActiveVoicePlayback();
    if (ratioFrame !== null) cancelAnimationFrame(ratioFrame);
    if (particleRaf !== null) cancelAnimationFrame(particleRaf);
    if (ratioTimer !== null) clearTimeout(ratioTimer);
    if (successTimer !== null) clearTimeout(successTimer);
    resizeObserver?.disconnect();
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onEscape);
    image.removeEventListener('load', refreshMistAndRepaint);
    thumbMistSource?.removeEventListener('load', refreshMistAndRepaint);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('pointerleave', onPointerUp);
    canvas.removeEventListener('dblclick', onDoubleClick);
    backdrop.remove();
    window.dispatchEvent(new Event('lovecheck:special-modal-closed'));
  }

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) destroy();
  });
  window.addEventListener('keydown', onEscape);

  if (revealed) {
    canvas.classList.add('fading');
  } else {
    requestAnimationFrame(resize);
  }

  return { close: destroy };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  installLatestCheckinLoveFoil();
}
