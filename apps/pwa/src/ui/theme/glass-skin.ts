/**
 * ui/theme/glass-skin.ts — phần chỉ dùng cho kiểu 'glass' (tải lười từ skin.ts).
 *
 * - Khúc xạ viền thanh điều hướng: bản đồ dịch chuyển SVG trong `backdrop-filter`, chỉ Chromium vẽ
 *   được (Chrome, Edge, Android WebView). Nơi khác giữ kính mờ của CSS.
 * - Đốm sáng theo ngón tay trên các nút kính.
 * Công thức viền kính theo bilalgursen/liquid-glass (MIT).
 */
import '../../styles/30-skins/glass-base.css';
import '../../styles/30-skins/glass-pages.css';
import '../../styles/30-skins/glass-forms.css';
import '../../styles/30-skins/glass-chat.css';
import '../../styles/30-skins/glass-whats-new.css';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FILTER_ID = 'cil-glass-edge';
const NAV_HEIGHT = 66;
const NAV_MAX_WIDTH = 448;
const NAV_SIDE_GAP = 32;
/** Width of the bent edge and how far it shifts what is behind, in px. */
const BEZEL = 16;
const BEND = 20;

const LIT_SELECTOR = '.c-nav__bar, .c-icon-btn, .messages-header-action-btn';

/** Displacement map of a pill: only pixels near the edge are pushed, like the rim of a lens. */
function drawPillMap(width: number, height: number): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const map = ctx.createImageData(width, height);
  const radius = height / 2;
  const straight = width / 2 - radius;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = x + 0.5 - width / 2;
      const py = y + 0.5 - radius;
      const ox = Math.max(Math.abs(px) - straight, 0);
      const distance = Math.hypot(ox, py) || 1;
      const depth = radius - distance;
      const strength = depth < 0 ? 0 : Math.max(0, 1 - depth / BEZEL) ** 2;
      const at = (y * width + x) * 4;
      map.data[at] = 128 - ((Math.sign(px) * ox) / distance) * strength * 127;
      map.data[at + 1] = 128 - (py / distance) * strength * 127;
      map.data[at + 2] = 128;
      map.data[at + 3] = 255;
    }
  }
  ctx.putImageData(map, 0, 0);
  return canvas.toDataURL();
}

function installNavRefraction(): void {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.innerHTML = `
    <filter id="${FILTER_ID}" x="0" y="0" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feImage result="map" x="0" y="0" preserveAspectRatio="none"/>
      <feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="${BEND * 2}"/>
    </filter>`;
  document.body.appendChild(svg);
  const filter = svg.querySelector('filter');
  const image = svg.querySelector('feImage');

  let drawnWidth = 0;
  const redraw = (): void => {
    // Same size as .c-nav__bar in glass-base.css; the bar may not be mounted yet.
    const width = Math.min(document.documentElement.clientWidth - NAV_SIDE_GAP, NAV_MAX_WIDTH);
    if (width <= NAV_HEIGHT || width === drawnWidth) return;
    const map = drawPillMap(width, NAV_HEIGHT);
    if (!map) return;
    drawnWidth = width;
    for (const node of [filter, image]) {
      node?.setAttribute('width', String(width));
      node?.setAttribute('height', String(NAV_HEIGHT));
    }
    image?.setAttribute('href', map);
    document.documentElement.setAttribute('data-glass-edge', '');
  };
  redraw();
  window.addEventListener('resize', redraw, { passive: true });
}

function installTouchLight(): void {
  let lit: HTMLElement | null = null;
  const moveLight = (event: PointerEvent): void => {
    if (!lit) return;
    const rect = lit.getBoundingClientRect();
    lit.style.setProperty('--lq-x', `${event.clientX - rect.left}px`);
    lit.style.setProperty('--lq-y', `${event.clientY - rect.top}px`);
  };
  const release = (): void => {
    lit?.classList.remove('is-lit');
    lit = null;
  };
  document.addEventListener('pointerdown', (event) => {
    release();
    lit = (event.target as Element | null)?.closest?.<HTMLElement>(LIT_SELECTOR) ?? null;
    if (!lit) return;
    moveLight(event);
    lit.classList.add('is-lit');
  }, { passive: true });
  document.addEventListener('pointermove', moveLight, { passive: true });
  document.addEventListener('pointerup', release, { passive: true });
  document.addEventListener('pointercancel', release, { passive: true });
}

let started = false;

export function startGlassSkin(): void {
  if (started) return;
  started = true;
  if (/Chrome\//.test(navigator.userAgent)) installNavRefraction();
  installTouchLight();
}
