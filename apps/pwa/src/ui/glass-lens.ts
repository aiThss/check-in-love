/**
 * ui/glass-lens.ts — Liquid Glass v3 · G4: khúc xạ thật ở mép kính.
 *
 * Cách làm: vẽ bản đồ dịch chuyển (displacement map) bằng canvas đúng kích thước
 * phần tử — kênh R/G mã hoá hướng pháp tuyến của mép bo góc, càng sát mép càng
 * "bẻ" nền mạnh (profile lồi t²) — rồi gắn vào SVG `feDisplacementMap` và dùng làm
 * `backdrop-filter: blur(...) url(#lens)`.
 *
 * Chỉ Chromium (Chrome / Android WebView / Edge) render được url() trong
 * backdrop-filter → trình duyệt khác bỏ qua hoàn toàn, vẫn giữ kính mờ thường.
 * CSS chỉ bật khi `<html data-glass="full">` (xem glass.css), nên máy yếu không tốn gì.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFS_ID = 'cil-glass-lens-defs';

export interface LensOptions {
  /** Độ dày vành khúc xạ tính từ mép vào trong (px) */
  bezel?: number;
  /** Độ lệch tối đa (px) — feDisplacementMap scale */
  strength?: number;
}

interface LensRecord {
  filterId: string;
  width: number;
  height: number;
  radius: number;
}

const records = new WeakMap<HTMLElement, LensRecord>();
const mapCache = new Map<string, Uint8ClampedArray>();
const dataUrlCache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 16;
const RESIZE_THRESHOLD_PX = 2;
let counter = 0;

function lensCacheKey(width: number, height: number, radius: number, bezel: number): string {
  return `${Math.round(width)}x${Math.round(height)}:${Math.round(radius)}:${Math.round(bezel)}`;
}

function setBounded<T>(cache: Map<string, T>, key: string, value: T): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

export function clearLensCache(): void {
  mapCache.clear();
  dataUrlCache.clear();
}

export function isFullGlassTier(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.documentElement.getAttribute('data-ui-style') === 'puzzle') return false;
  return document.documentElement.getAttribute('data-glass') === 'full';
}

export function supportsBackdropLens(): boolean {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return false;
  const ua = navigator.userAgent || '';
  // iOS: mọi trình duyệt đều là WebKit → không hỗ trợ url() trong backdrop-filter
  if (/iPhone|iPad|iPod/i.test(ua)) return false;
  const brands = (navigator as Navigator & { userAgentData?: { brands?: Array<{ brand: string }> } }).userAgentData?.brands;
  const isChromium = brands?.some((b) => /Chromium/i.test(b.brand)) ?? /Chrome\/\d+/.test(ua);
  if (!isChromium) return false;
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('backdrop-filter', 'url(#a)');
}

/**
 * Tính bản đồ dịch chuyển RGBA cho hình chữ nhật bo góc.
 * Xuất riêng để test được mà không cần canvas.
 */
export function computeLensMap(width: number, height: number, radius: number, bezel: number): Uint8ClampedArray {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const r = Math.max(1, Math.min(radius, w / 2, h / 2));
  const b = Math.max(1, Math.min(bezel, r));
  const key = lensCacheKey(w, h, r, b);
  const cached = mapCache.get(key);
  if (cached) return cached;

  const data = new Uint8ClampedArray(w * h * 4);
  const hw = w / 2;
  const hh = h / 2;

  for (let y = 0; y < h; y++) {
    const py = y + 0.5 - hh;
    const qy = Math.max(Math.abs(py) - (hh - r), 0);
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hw;
      const qx = Math.max(Math.abs(px) - (hw - r), 0);
      const len = Math.hypot(qx, qy);
      const dist = r - len; // khoảng cách từ mép vào trong
      let red = 128;
      let green = 128;
      if (len > 0 && dist < b) {
        const t = Math.min(1, Math.max(0, 1 - dist / b));
        const m = t * t;
        const nx = (qx / len) * Math.sign(px);
        const ny = (qy / len) * Math.sign(py);
        // Lấy mẫu nền lệch vào phía trong → mép kính phóng/bẻ ảnh nền như thấu kính
        red = 128 - nx * m * 127;
        green = 128 - ny * m * 127;
      }
      const i = (y * w + x) * 4;
      data[i] = red;
      data[i + 1] = green;
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  setBounded(mapCache, key, data);
  return data;
}

function ensureDefs(): SVGDefsElement {
  let svg = document.getElementById(DEFS_ID) as SVGSVGElement | null;
  if (!svg) {
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.id = DEFS_ID;
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    svg.appendChild(document.createElementNS(SVG_NS, 'defs'));
    document.body.appendChild(svg);
  }
  return svg.querySelector('defs') as SVGDefsElement;
}

function mapToDataUrl(width: number, height: number, radius: number, bezel: number): string | null {
  const key = lensCacheKey(width, height, radius, bezel);
  const cached = dataUrlCache.get(key);
  if (cached) return cached;

  const data = computeLensMap(width, height, radius, bezel);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const image = ctx.createImageData(width, height);
  image.data.set(data);
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL('image/png');
  setBounded(dataUrlCache, key, url);
  return url;
}

function buildFilter(el: HTMLElement, options: Required<LensOptions>): void {
  // Chỉ tạo canvas/SVG filter khi đang ở tier full — mid/lite không tốn công tính
  if (!isFullGlassTier()) {
    el.removeAttribute('data-glass-lens');
    return;
  }

  const rect = el.getBoundingClientRect();
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width < 8 || height < 8) return;
  const radius = Math.round(parseFloat(getComputedStyle(el).borderTopLeftRadius) || Math.min(width, height) / 2);

  const prev = records.get(el);
  if (
    prev &&
    Math.abs(prev.width - width) <= RESIZE_THRESHOLD_PX &&
    Math.abs(prev.height - height) <= RESIZE_THRESHOLD_PX &&
    Math.abs(prev.radius - radius) <= 1
  ) {
    el.setAttribute('data-glass-lens', '');
    return;
  }

  const url = mapToDataUrl(width, height, radius, options.bezel);
  if (!url) return;

  const defs = ensureDefs();
  const filterId = prev?.filterId ?? `cil-lens-${++counter}`;
  let filter = defs.querySelector<SVGFilterElement>(`#${filterId}`);
  if (!filter) {
    filter = document.createElementNS(SVG_NS, 'filter');
    filter.id = filterId;
    defs.appendChild(filter);
  }
  filter.setAttribute('x', '0');
  filter.setAttribute('y', '0');
  filter.setAttribute('width', String(width));
  filter.setAttribute('height', String(height));
  filter.setAttribute('filterUnits', 'userSpaceOnUse');
  filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
  // sRGB: để xám 128 đúng là "không dịch chuyển"
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  filter.innerHTML = `
    <feImage href="${url}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map"></feImage>
    <feDisplacementMap in="SourceGraphic" in2="map" scale="${options.strength * 2}" xChannelSelector="R" yChannelSelector="G"></feDisplacementMap>
  `;

  records.set(el, { filterId, width, height, radius });
  el.style.setProperty('--_lens', `url(#${filterId})`);
  el.setAttribute('data-glass-lens', '');
}

/**
 * Gắn khúc xạ cho một bề mặt kính. Tự dựng lại khi đổi kích thước.
 * Trả về hàm gỡ (dùng khi phần tử bị huỷ).
 */
export function attachGlassLens(el: HTMLElement, options: LensOptions = {}): () => void {
  if (!supportsBackdropLens()) return () => {};
  const opts: Required<LensOptions> = { bezel: options.bezel ?? 16, strength: options.strength ?? 10 };

  let timer = 0;
  const rebuild = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => buildFilter(el, opts), 150);
  };

  if (isFullGlassTier()) requestAnimationFrame(() => buildFilter(el, opts));
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    if (isFullGlassTier()) rebuild();
  }) : null;
  ro?.observe(el);

  // Khi người dùng đổi tier kính trong Settings → bật/tắt lens tương ứng
  const mo = typeof MutationObserver !== 'undefined'
    ? new MutationObserver(() => {
        if (isFullGlassTier()) rebuild();
        else el.removeAttribute('data-glass-lens');
      })
    : null;
  mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-glass', 'data-ui-style'] });

  return () => {
    window.clearTimeout(timer);
    ro?.disconnect();
    mo?.disconnect();
    const rec = records.get(el);
    if (rec) document.getElementById(rec.filterId)?.remove();
    records.delete(el);
    el.style.removeProperty('--_lens');
    el.removeAttribute('data-glass-lens');
  };
}
