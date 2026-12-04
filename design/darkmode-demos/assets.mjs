/* Asset Loader & Rich Inline SVG Artworks for Dark Mode Demos */
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_VN = join(HERE, '..', '..', 'apps', 'pwa', 'public', 'vn');

function readBrandDataUri(name) {
  try {
    const buf = readFileSync(join(PUBLIC_VN, 'brands', `${name}.webp`));
    return `data:image/webp;base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

function readSvgDataUri(subDir, name) {
  try {
    const raw = readFileSync(join(PUBLIC_VN, subDir, `${name}.svg`), 'utf8');
    return `data:image/svg+xml;base64,${Buffer.from(raw, 'utf8').toString('base64')}`;
  } catch {
    return '';
  }
}

function readInlineLineSvg(name) {
  try {
    const raw = readFileSync(join(PUBLIC_VN, 'lines', `${name}.svg`), 'utf8');
    return raw
      .replace(/<\?xml[^>]*\?>/g, '')
      .replace(/<svg\b/, '<svg class="vn-line-svg" aria-hidden="true"')
      .replace(/stroke="#[^"]*"/gi, 'stroke="currentColor"')
      .replace(/fill="(?!none)[^"]*"/gi, 'fill="currentColor"');
  } catch {
    return '<svg class="vn-line-svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  }
}

export function loadVnAssets() {
  return {
    brands: {
      highlands: readBrandDataUri('highlands'),
      congCaPhe: readBrandDataUri('cong-ca-phe'),
      katinat: readBrandDataUri('katinat'),
      phucLong: readBrandDataUri('phuc-long'),
      theCoffeeHouse: readBrandDataUri('the-coffee-house'),
      cgv: readBrandDataUri('cgv'),
    },
    dishes: {
      bunCha: readSvgDataUri('dishes', 'bun-cha'),
      phoBoSeal: readSvgDataUri('dishes', 'pho-bo-seal'),
      banhMiSeal: readSvgDataUri('dishes', 'banh-mi-hoi-an-seal'),
      caPheTrungSeal: readSvgDataUri('dishes', 'ca-phe-trung-seal'),
      bunBoHueSeal: readSvgDataUri('dishes', 'bun-bo-hue-seal'),
      comTamSeal: readSvgDataUri('dishes', 'com-tam-seal'),
      caPheSuaDaSeal: readSvgDataUri('dishes', 'ca-phe-sua-da-seal'),
    },
    lines: {
      daLat: readInlineLineSvg('ga-da-lat'),
      hoiAn: readInlineLineSvg('chua-cau-hoi-an'),
      trangAn: readInlineLineSvg('trang-an'),
      hoGuom: readInlineLineSvg('ho-guom'),
      haLong: readInlineLineSvg('hon-trong-mai-ha-long'),
    },
  };
}

/* ── Check IN Love Signature Icons (Flame C, Enamel, Liquid Glass) ── */
export const ICON_SPRITE = `<svg width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true"><defs>
  <linearGradient id="g-flame" x1="25%" y1="15%" x2="75%" y2="100%">
    <stop offset="0%" stop-color="#ff6a1f"/>
    <stop offset="100%" stop-color="#e3140f"/>
  </linearGradient>
  <linearGradient id="g-lg-mem" x1="0%" y1="0%" x2="100%" y2="100%">
    <stop offset="0%" stop-color="#ff80b3"/>
    <stop offset="100%" stop-color="#ef236f"/>
  </linearGradient>
  <linearGradient id="g-lg-send" x1="0%" y1="0%" x2="100%" y2="100%">
    <stop offset="0%" stop-color="#ff80b3"/>
    <stop offset="100%" stop-color="#ef236f"/>
  </linearGradient>

  <symbol id="ic-streak" viewBox="0 0 24 24">
    <path d="M12.2 2.4c.5 3.1-1.9 5.3-1.4 7.7.4 1.6 2.1 2.3 3.2 1.2.6-.6.9-1.5.9-2.5 2.7 1.7 4.4 4.4 4.4 7.3 0 3.7-3.1 6.5-7.3 6.5S4.7 19.8 4.7 16c0-3.5 2.2-6.4 4.4-8.7 1.3-1.4 2.5-2.9 3.1-4.9Z" fill="url(#g-flame)" stroke="none"/>
    <path d="M12 19.2s-2.7-1.7-2.7-3.6a1.55 1.55 0 0 1 2.7-1 1.55 1.55 0 0 1 2.7 1c0 1.9-2.7 3.6-2.7 3.6Z" fill="#ffe9a8" stroke="none"/>
  </symbol>

  <symbol id="ic-home" viewBox="0 0 24 24">
    <path class="en-rose" d="M4.2 10.6 12 3.8l7.8 6.8v8.2a2.2 2.2 0 0 1-2.2 2.2H6.4a2.2 2.2 0 0 1-2.2-2.2v-8.2Z"/>
    <path class="en-gold" d="M12 16.8s-2.8-1.7-2.8-3.5a1.6 1.6 0 0 1 2.8-1.05A1.6 1.6 0 0 1 14.8 13.3c0 1.8-2.8 3.5-2.8 3.5Z"/>
    <path class="en-gloss" d="M7.2 9.6 11.3 6"/>
  </symbol>

  <symbol id="ic-memories" viewBox="0 0 24 24">
    <rect x="7.5" y="3.2" width="13.2" height="14.5" rx="3" transform="rotate(6 14 10)" fill="rgba(255,71,136,0.34)" stroke="none"/>
    <rect x="3.2" y="5.2" width="14.6" height="15.2" rx="3.2" fill="url(#g-lg-mem)" stroke="rgba(255,255,255,0.45)" stroke-width="1"/>
    <circle cx="8" cy="10" r="1.55" fill="#fff" stroke="none"/>
    <path d="m5 17.3 3.7-3.8a1 1 0 0 1 1.44 0l1.96 2.02 1.44-1.38a1 1 0 0 1 1.4 0l1.46 1.52v1.64H5Z" fill="#fff" stroke="none"/>
  </symbol>

  <symbol id="ic-chat" viewBox="0 0 24 24">
    <path class="en-gold" d="M14.5 9.2h3.7a2.8 2.8 0 0 1 2.8 2.8v4.2a2.8 2.8 0 0 1-2.8 2.8h-.7l.8 2.2-2.6-1.4h-1.8a2.8 2.8 0 0 1-2.8-2.8v-1"/>
    <path class="en-rose" d="M6.2 4.2h8.2a3.2 3.2 0 0 1 3.2 3.2v4.6a3.2 3.2 0 0 1-3.2 3.2H9.6l-3.6 2 .9-2.4A3.2 3.2 0 0 1 3 12V7.4a3.2 3.2 0 0 1 3.2-3.2Z"/>
    <path class="en-gloss" d="M6 6.8h4.4"/>
  </symbol>

  <symbol id="ic-profile" viewBox="0 0 24 24">
    <circle class="en-gold" cx="12" cy="8" r="3.8"/>
    <path class="en-rose" d="M4.8 19c.8-3.2 3.6-5 7.2-5s6.4 1.8 7.2 5a1.2 1.2 0 0 1-1.2 1.4H6A1.2 1.2 0 0 1 4.8 19Z"/>
    <path class="en-gloss" d="M10.4 6.4a2 2 0 0 1 2.2-.3"/>
  </symbol>

  <symbol id="ic-plus" viewBox="0 0 24 24">
    <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-lens" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="8.8" fill="none" stroke="currentColor" stroke-width="1.9"/>
    <path d="M12 16s-3.3-2.1-3.3-4.5a1.9 1.9 0 0 1 3.3-1.25 1.9 1.9 0 0 1 3.3 1.25C15.3 13.9 12 16 12 16Z" fill="currentColor" stroke="none"/>
  </symbol>

  <symbol id="ic-send" viewBox="0 0 24 24">
    <path d="M21 3 9.8 14.2M21 3l-6.6 18-3.8-7.4L3 9.8 21 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-heart" viewBox="0 0 24 24">
    <path d="M12 20.4s-7.4-4.5-7.4-9.8A4.2 4.2 0 0 1 12 7.8a4.2 4.2 0 0 1 7.4 2.8c0 5.3-7.4 9.8-7.4 9.8Z" fill="currentColor" stroke="none"/>
  </symbol>

  <symbol id="ic-sun" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/>
    <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-moon" viewBox="0 0 24 24">
    <path d="M20.2 14.5A8.2 8.2 0 0 1 9.5 3.8a8.4 8.4 0 1 0 10.7 10.7Z" fill="currentColor" stroke="none"/>
  </symbol>

  <symbol id="ic-refresh" viewBox="0 0 24 24">
    <path d="M20 12a8 8 0 1 1-2.3-5.6L20 8.5M20 4v4.5h-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-back" viewBox="0 0 24 24">
    <path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-chevron" viewBox="0 0 24 24">
    <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-camera" viewBox="0 0 24 24">
    <path d="M4 8.5A2 2 0 0 1 6 6.5h2l1.2-2h5.6l1.2 2h2a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8.5Z" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <circle cx="12" cy="12.8" r="3.2" fill="none" stroke="currentColor" stroke-width="1.85"/>
  </symbol>

  <symbol id="ic-gallery" viewBox="0 0 24 24">
    <rect x="3.5" y="4.5" width="17" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <circle cx="8.5" cy="9.5" r="1.4" fill="currentColor" stroke="none"/>
    <path d="m4.5 16.5 4.4-4.2 3.2 3 2.5-2.2 4.8 4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-map" viewBox="0 0 24 24">
    <path d="M12 21s6.2-5.4 6.2-10.5a6.2 6.2 0 1 0-12.4 0C5.8 15.6 12 21 12 21Z" fill="none" stroke="currentColor" stroke-width="1.9"/>
    <circle cx="12" cy="10.4" r="2.3" fill="currentColor" stroke="none"/>
  </symbol>

  <symbol id="ic-bell" viewBox="0 0 24 24">
    <path d="M6.2 16V10.8a5.8 5.8 0 0 1 11.6 0V16l1.6 1.8H4.6L6.2 16Z" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>
    <path d="M9.8 20a2.3 2.3 0 0 0 4.4 0" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-attach" viewBox="0 0 24 24">
    <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-sticker" viewBox="0 0 24 24">
    <path d="M14.2 3.8H6A2.2 2.2 0 0 0 3.8 6v12A2.2 2.2 0 0 0 6 20.2h6.8a7.4 7.4 0 0 0 7.4-7.4V9.8l-6-6Z" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <path d="M13.6 20v-4a2.4 2.4 0 0 1 2.4-2.4h4" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <circle cx="9" cy="10.2" r="1" fill="currentColor" stroke="none"/>
    <circle cx="13.5" cy="10.2" r="1" fill="currentColor" stroke="none"/>
    <path d="M8.8 13.6c.9.9 2.2 1.2 3.4.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-smile-plus" viewBox="0 0 24 24">
    <circle cx="11.5" cy="12.5" r="7.8" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <circle cx="9" cy="11" r="1" fill="currentColor" stroke="none"/>
    <circle cx="14" cy="11" r="1" fill="currentColor" stroke="none"/>
    <path d="M8.8 14.5c.8 1.1 1.7 1.6 2.7 1.6s1.9-.5 2.7-1.6M18.5 3.5v4M16.5 5.5h4" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-check2" viewBox="0 0 24 24">
    <path d="M2.5 12.8 6.2 16.5 12.6 9M10.4 16l1.2 1.1 7.8-8.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-reply" viewBox="0 0 24 24">
    <path d="M9.8 7.5 4.5 12l5.3 4.5M5 12h8.6a5.6 5.6 0 0 1 5.6 5.6v.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-gift" viewBox="0 0 24 24">
    <rect x="3.5" y="9" width="17" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <path d="M12 9v11M3.5 13h17M12 9c0-2.6-2-4.2-3.6-4.2S6 6 6 7.3C6 8.3 7 9 8.5 9H12Zm0 0c0-2.6 2-4.2 3.6-4.2S18 6 18 7.3C18 8.3 17 9 15.5 9H12Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-dice" viewBox="0 0 24 24">
    <rect x="4" y="4" width="16" height="16" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.9"/>
    <circle cx="8.8" cy="8.8" r="1.2" fill="currentColor" stroke="none"/>
    <circle cx="15.2" cy="8.8" r="1.2" fill="currentColor" stroke="none"/>
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>
    <circle cx="8.8" cy="15.2" r="1.2" fill="currentColor" stroke="none"/>
    <circle cx="15.2" cy="15.2" r="1.2" fill="currentColor" stroke="none"/>
  </symbol>

  <symbol id="ic-sparkle" viewBox="0 0 24 24">
    <path d="m11 4 2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z" fill="currentColor" stroke="none"/>
    <circle cx="18.2" cy="6" r="1.8" fill="currentColor" stroke="none" opacity="0.65"/>
  </symbol>

  <symbol id="ic-calendar" viewBox="0 0 24 24">
    <rect x="3.5" y="5" width="17" height="15.5" rx="3" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <path d="M8 3.2v3.2M16 3.2v3.2M3.5 10h17" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-help" viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="8.8" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <path d="M9.6 9.3a2.6 2.6 0 0 1 4.9 1c0 1.6-2.5 2-2.5 3.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
    <circle cx="12" cy="16.8" r="1.1" fill="currentColor" stroke="none"/>
  </symbol>

  <symbol id="ic-edit" viewBox="0 0 24 24">
    <path d="M15.6 5.2 18.8 8.4 8.4 18.8H5.2v-3.2L15.6 5.2Z" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-copy" viewBox="0 0 24 24">
    <rect x="8.5" y="8.5" width="11" height="11" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <path d="M15.5 8.5V6.7A2.2 2.2 0 0 0 13.3 4.5H6.7A2.2 2.2 0 0 0 4.5 6.7v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" fill="none" stroke="currentColor" stroke-width="1.85"/>
  </symbol>

  <symbol id="ic-download" viewBox="0 0 24 24">
    <path d="M12 4.5v10.5m0 0-4-4m4 4 4-4M5 18.5h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-mail" viewBox="0 0 24 24">
    <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <path d="m4.5 7 7.5 5.4L19.5 7" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-lock" viewBox="0 0 24 24">
    <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-eye" viewBox="0 0 24 24">
    <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="1.85"/>
    <path d="M4.2 4.2 19.8 19.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-search" viewBox="0 0 24 24">
    <circle cx="11" cy="11" r="6.8" fill="none" stroke="currentColor" stroke-width="1.9"/>
    <path d="m16 16 4.2 4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-close" viewBox="0 0 24 24">
    <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  </symbol>

  <symbol id="ic-trash" viewBox="0 0 24 24">
    <path d="M4.5 7h15M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2M7 7l.8 12a2 2 0 0 0 2 1.8h4.4a2 2 0 0 0 2-1.8L17 7" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>
  </symbol>

  <symbol id="ic-palette" viewBox="0 0 24 24">
    <path d="M12 3.5a8.5 8.5 0 0 0 0 17h1.4a2.2 2.2 0 0 0 1.6-3.7 1.6 1.6 0 0 1 1.2-2.7H18a3.5 3.5 0 0 0 3.5-3.5C21.5 6.4 17.2 3.5 12 3.5Z" fill="none" stroke="currentColor" stroke-width="1.8"/>
    <circle cx="8" cy="10.2" r="1.2" fill="currentColor" stroke="none"/>
    <circle cx="11.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/>
    <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/>
  </symbol>

  <symbol id="ic-anniversary" viewBox="0 0 24 24">
    <path d="M5 19.5h14v-6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6ZM8 11.5v-2m4 2v-3m4 3v-2M5 15.2c1.5 1.2 2.8 1.2 4.3 0s2.8-1.2 4.4 0 2.8 1.2 5.3 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="12" cy="5.5" r="1.2" fill="currentColor" stroke="none"/>
  </symbol>

  <symbol id="ic-google" viewBox="0 0 24 24">
    <path d="M21.35 11.1H12v3.2h5.35c-.25 1.4-1.55 4.1-5.35 4.1a5.9 5.9 0 1 1 0-11.8c1.7 0 2.85.72 3.5 1.35l2.4-2.3A9.1 9.1 0 0 0 12 3a9.1 9.1 0 1 0 0 18.2c5.25 0 8.75-3.7 8.75-8.9 0-.6-.06-1.05-.15-1.2Z" fill="currentColor" stroke="none"/>
  </symbol>
</defs></svg>`;

export function ic(name, cls = '') {
  return `<svg class="ic ${cls}" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
}

/* ── Rich Self-Contained SVG Photo Illustrations (No broken external URLs!) ── */
function svgUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

export const PHOTOS = {
  cafeSunset: svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="s" x1="0" y1="0" x2="0.8" y2="1">
        <stop offset="0%" stop-color="#3b1f47"/>
        <stop offset="42%" stop-color="#a84367"/>
        <stop offset="76%" stop-color="#f28b66"/>
        <stop offset="100%" stop-color="#ffd59e"/>
      </linearGradient>
      <radialGradient id="sun" cx="68%" cy="32%" r="30%">
        <stop offset="0%" stop-color="#fff4c4" stop-opacity="0.95"/>
        <stop offset="45%" stop-color="#ffb877" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#ff8a65" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="400" height="400" fill="url(#s)"/>
    <rect width="400" height="400" fill="url(#sun)"/>
    <circle cx="272" cy="128" r="34" fill="#fff3c9" opacity="0.92"/>
    <path d="M0 245 Q90 212 180 236 T400 220 L400 400 L0 400 Z" fill="#2c1727" opacity="0.85"/>
    <path d="M0 288 L400 268 L400 400 L0 400 Z" fill="#1c0f18"/>
    <ellipse cx="145" cy="316" rx="52" ry="14" fill="#3a202d"/>
    <path d="M112 246 h66 l-7 66 a12 12 0 0 1-12 10 h-28 a12 12 0 0 1-12-10 Z" fill="#f7e6d4"/>
    <path d="M175 262 c18 0 18 28 0 28" fill="none" stroke="#f7e6d4" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="145" cy="248" rx="33" ry="8" fill="#6b3e2e"/>
    <path d="M135 232 q-8-14 4-24 M153 230 q8-14-3-26" fill="none" stroke="#ffe7cc" stroke-width="3" stroke-linecap="round" opacity="0.65"/>
    <ellipse cx="268" cy="328" rx="44" ry="11" fill="#3a202d"/>
    <rect x="242" y="252" width="52" height="72" rx="10" fill="#ffd9a8" opacity="0.86"/>
    <rect x="247" y="274" width="42" height="45" rx="6" fill="#593224"/>
    <line x1="274" y1="224" x2="262" y2="278" stroke="#ff5c97" stroke-width="5" stroke-linecap="round"/>
    <circle cx="72" cy="86" r="14" fill="#ffe7b3" opacity="0.22"/>
    <circle cx="122" cy="64" r="8" fill="#ffc4d6" opacity="0.26"/>
    <circle cx="332" cy="196" r="18" fill="#ffd4a8" opacity="0.24"/>
  </svg>`),

  hoiAnLanterns: svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#131730"/>
        <stop offset="55%" stop-color="#2a1f45"/>
        <stop offset="100%" stop-color="#141828"/>
      </linearGradient>
    </defs>
    <rect width="400" height="400" fill="url(#bg)"/>
    <path d="M0 95 Q200 148 400 84" fill="none" stroke="#75618f" stroke-width="2"/>
    <g>
      <ellipse cx="88" cy="148" rx="28" ry="36" fill="#ff5b7f"/>
      <ellipse cx="88" cy="148" rx="13" ry="36" fill="#ff9bb2" opacity="0.45"/>
      <rect x="78" y="109" width="20" height="7" rx="2" fill="#ffd46b"/>
      <rect x="78" y="182" width="20" height="6" rx="2" fill="#ffd46b"/>
      <line x1="88" y1="188" x2="88" y2="210" stroke="#ffd46b" stroke-width="2.5"/>
    </g>
    <g>
      <ellipse cx="204" cy="166" rx="34" ry="42" fill="#ffb84d"/>
      <ellipse cx="204" cy="166" rx="16" ry="42" fill="#fff0b8" opacity="0.5"/>
      <rect x="192" y="121" width="24" height="8" rx="2" fill="#d94545"/>
      <rect x="192" y="206" width="24" height="7" rx="2" fill="#d94545"/>
      <line x1="204" y1="213" x2="204" y2="238" stroke="#ff6b8b" stroke-width="3"/>
    </g>
    <g>
      <ellipse cx="314" cy="142" rx="27" ry="34" fill="#3cd3ad"/>
      <ellipse cx="314" cy="142" rx="12" ry="34" fill="#b4ffea" opacity="0.4"/>
      <rect x="305" y="105" width="18" height="7" rx="2" fill="#ffd46b"/>
      <rect x="305" y="174" width="18" height="6" rx="2" fill="#ffd46b"/>
      <line x1="314" y1="180" x2="314" y2="202" stroke="#ffd46b" stroke-width="2.5"/>
    </g>
    <rect x="0" y="278" width="400" height="122" fill="#0d1120"/>
    <ellipse cx="88" cy="322" rx="36" ry="7" fill="#ff5b7f" opacity="0.34"/>
    <ellipse cx="204" cy="338" rx="50" ry="9" fill="#ffb84d" opacity="0.4"/>
    <ellipse cx="314" cy="316" rx="34" ry="6" fill="#3cd3ad" opacity="0.3"/>
    <path d="M126 300 L274 300 L254 322 L146 322 Z" fill="#3b262e"/>
    <circle cx="176" cy="296" r="6" fill="#ffe18c"/>
    <circle cx="224" cy="296" r="6" fill="#ff94b8"/>
  </svg>`),

  daLatPine: svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1e2a4a"/>
        <stop offset="48%" stop-color="#6e5788"/>
        <stop offset="85%" stop-color="#e89a9d"/>
        <stop offset="100%" stop-color="#ffd7b5"/>
      </linearGradient>
    </defs>
    <rect width="400" height="400" fill="url(#sky)"/>
    <circle cx="308" cy="96" r="24" fill="#fff6d6" opacity="0.9"/>
    <path d="M0 240 Q105 175 210 220 T400 198 L400 400 L0 400 Z" fill="#352f52" opacity="0.78"/>
    <path d="M0 282 Q125 228 245 262 T400 245 L400 400 L0 400 Z" fill="#1d2438"/>
    <polygon points="56,360 84,230 112,360" fill="#111927"/>
    <polygon points="104,375 138,248 172,375" fill="#152030"/>
    <polygon points="274,370 308,225 342,370" fill="#111927"/>
    <polygon points="326,380 356,258 386,380" fill="#162233"/>
    <rect x="176" y="294" width="66" height="52" rx="4" fill="#2c2433"/>
    <polygon points="166,296 209,264 252,296" fill="#4f3548"/>
    <rect x="196" y="310" width="26" height="22" rx="3" fill="#ffcf77"/>
    <ellipse cx="209" cy="364" rx="54" ry="8" fill="#ffcf77" opacity="0.16"/>
  </svg>`),

  beachDusk: svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2b2d5c"/>
        <stop offset="45%" stop-color="#d45d79"/>
        <stop offset="72%" stop-color="#ffad76"/>
        <stop offset="100%" stop-color="#ffe2a8"/>
      </linearGradient>
    </defs>
    <rect width="400" height="250" fill="url(#g)"/>
    <circle cx="200" cy="216" r="46" fill="#fff1bd"/>
    <rect y="242" width="400" height="158" fill="#1f2745"/>
    <ellipse cx="200" cy="266" rx="76" ry="8" fill="#ffd996" opacity="0.72"/>
    <ellipse cx="200" cy="292" rx="52" ry="6" fill="#ff9e80" opacity="0.58"/>
    <ellipse cx="200" cy="316" rx="32" ry="5" fill="#ff7597" opacity="0.46"/>
    <path d="M0 338 Q120 318 230 342 T400 334 L400 400 L0 400 Z" fill="#322336"/>
    <path d="M0 340 Q120 322 230 345 T400 337" fill="none" stroke="#ffe5cc" stroke-width="3" opacity="0.5"/>
  </svg>`),

  cinemaNight: svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="c" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#17142b"/>
        <stop offset="55%" stop-color="#3a1c3f"/>
        <stop offset="100%" stop-color="#120e1e"/>
      </linearGradient>
    </defs>
    <rect width="400" height="400" fill="url(#c)"/>
    <rect x="46" y="48" width="308" height="156" rx="14" fill="#ffe6f0" opacity="0.14" stroke="#ff94b8" stroke-width="2"/>
    <rect x="64" y="64" width="272" height="124" rx="8" fill="#2b1938"/>
    <circle cx="152" cy="126" r="24" fill="#ff5c97" opacity="0.78"/>
    <circle cx="246" cy="126" r="24" fill="#ffd166" opacity="0.78"/>
    <path d="M128 242 h54 l-6 104 h-42 Z" fill="#e6396b"/>
    <rect x="134" y="242" width="12" height="104" fill="#fff5f8" opacity="0.88"/>
    <rect x="158" y="242" width="12" height="104" fill="#fff5f8" opacity="0.88"/>
    <circle cx="138" cy="234" r="14" fill="#ffe699"/>
    <circle cx="156" cy="226" r="16" fill="#fff1bd"/>
    <circle cx="174" cy="235" r="13" fill="#ffd97d"/>
    <rect x="220" y="254" width="52" height="92" rx="10" fill="#4f6ef7"/>
    <line x1="252" y1="214" x2="244" y2="258" stroke="#ffe699" stroke-width="5" stroke-linecap="round"/>
  </svg>`),

  cozyMatcha: svgUri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="m" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1e3128"/>
        <stop offset="55%" stop-color="#2f4d3f"/>
        <stop offset="100%" stop-color="#1a2621"/>
      </linearGradient>
    </defs>
    <rect width="400" height="400" fill="url(#m)"/>
    <circle cx="200" cy="212" r="118" fill="#f7efe3" opacity="0.1"/>
    <ellipse cx="200" cy="296" rx="112" ry="30" fill="#131c18" opacity="0.65"/>
    <circle cx="200" cy="204" r="88" fill="#f7f0e6"/>
    <circle cx="200" cy="204" r="72" fill="#6ca870"/>
    <path d="M200 176 c-14-18-38-6-32 14 5 18 32 34 32 34 s27-16 32-34 c6-20-18-32-32-14Z" fill="#f7f3eb" opacity="0.92"/>
    <circle cx="90" cy="96" r="18" fill="#ffe591" opacity="0.22"/>
    <circle cx="322" cy="108" r="24" fill="#ff94b8" opacity="0.18"/>
  </svg>`),
};
