/* Shared CSS for Check IN Love Dark Mode Demos (10 Pages + Control Bar + WCAG Inspector) */

export const FONT_FACES_CSS = `
@font-face {
  font-family: 'Be Vietnam Pro'; font-style: normal; font-weight: 400; font-display: swap;
  src: url('../../apps/pwa/public/fonts/be-vietnam-pro-vietnamese-400-normal.woff2') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro'; font-style: normal; font-weight: 500; font-display: swap;
  src: url('../../apps/pwa/public/fonts/be-vietnam-pro-vietnamese-500-normal.woff2') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro'; font-style: normal; font-weight: 600; font-display: swap;
  src: url('../../apps/pwa/public/fonts/be-vietnam-pro-vietnamese-600-normal.woff2') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro'; font-style: normal; font-weight: 700; font-display: swap;
  src: url('../../apps/pwa/public/fonts/be-vietnam-pro-vietnamese-700-normal.woff2') format('woff2');
}
@font-face {
  font-family: 'Fraunces Variable'; font-style: normal; font-weight: 300 900; font-display: swap;
  src: url('../../apps/pwa/public/fonts/fraunces-vietnamese-wght-normal.woff2') format('woff2');
}
@font-face {
  font-family: 'Fraunces Variable'; font-style: italic; font-weight: 300 900; font-display: swap;
  src: url('../../apps/pwa/public/fonts/fraunces-vietnamese-wght-italic.woff2') format('woff2');
}
`;

export function themeTokenCss(selector, t) {
  return `${selector} {
  --stage-bg: ${t.stageBg};
  --bezel: ${t.bezel};
  --bg-canvas: ${t.bgCanvas};
  --bg-canvas-gradient: ${t.bgCanvasGradient};
  --surface-sunken: ${t.surfaceSunken};
  --surface-subtle: ${t.surfaceSubtle};
  --surface-paper: ${t.surfacePaper};
  --surface-elevated: ${t.surfaceElevated};
  --overlay-scrim: ${t.overlayScrim};
  --ink-1: ${t.ink1};
  --ink-2: ${t.ink2};
  --ink-3: ${t.ink3};
  --ink-inverse: ${t.inkInverse};
  --border-subtle: ${t.borderSubtle};
  --border-strong: ${t.borderStrong};
  --ink-stroke: ${t.inkStroke};
  --sticker-shadow-color: ${t.stickerShadowColor};
  --sticker-shadow: 3px 3px 0 ${t.stickerShadowColor};
  --gold-bg: ${t.goldBg};
  --gold-ink: ${t.goldInk};
  --gold-border: ${t.goldBorder};
  --bubble-them-bg: ${t.bubbleThemBg};
  --bubble-them-ink: ${t.bubbleThemInk};
  --bubble-seen: ${t.bubbleSeen};
  --glass-nav-bg: ${t.glassNavBg};
  --glass-nav-border: ${t.glassNavBorder};
  --glass-sheet-bg: ${t.glassSheetBg};
  --glass-composer-bg: ${t.glassComposerBg};
  --map-land: ${t.mapLand};
  --map-sea: ${t.mapSea};
  --map-grid: ${t.mapGrid};
  --accent-500: #ff3b7f;
  --accent-600: ${t.accent600};
  --accent-700: ${t.accent700};
  --accent-on-solid: #ffffff;
  --accent-50: color-mix(in srgb, var(--accent-500) 18%, var(--surface-paper));
  --accent-100: color-mix(in srgb, var(--accent-500) 26%, var(--surface-paper));
  --accent-200: color-mix(in srgb, var(--accent-500) 38%, var(--surface-elevated));
  --enamel-stroke: ${t.enamelStroke};
}`;
}

export const SHARED_DEMO_CSS = `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
:root {
  color-scheme: dark;
  --font-sans: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  --font-display: 'Fraunces Variable', 'Iowan Old Style', Georgia, serif;
  --color-success: #4ade80;
  --color-success-soft: rgba(34, 197, 94, 0.22);
  --color-warning: #fbbf24;
  --color-warning-soft: rgba(245, 158, 11, 0.24);
  --color-danger: #ff8a93;
  --color-danger-soft: rgba(244, 63, 94, 0.24);
  --color-info: #93c5fd;
  --color-info-soft: rgba(59, 130, 246, 0.24);
  --glass-blur: blur(18px) saturate(165%);
  --elev-1: 0 4px 12px rgba(0, 0, 0, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  --elev-2: 0 12px 28px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.09);
  --elev-3: 0 18px 42px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.11);
}
html { scroll-behavior: smooth; }
body {
  font-family: var(--font-sans);
  background: var(--stage-bg);
  color: var(--ink-1);
  line-height: 1.45;
  min-height: 100vh;
  transition: background-color 220ms ease, color 220ms ease;
}

/* ── Sticky Top Control Bar ───────────────────────────────────── */
.demo-topbar {
  position: sticky; top: 0; z-index: 90;
  background: color-mix(in srgb, var(--surface-sunken) 88%, transparent);
  backdrop-filter: blur(18px) saturate(150%);
  -webkit-backdrop-filter: blur(18px) saturate(150%);
  border-bottom: 1px solid var(--border-subtle);
  padding: 10px 18px;
}
.demo-topbar__inner {
  max-width: 1680px; margin: 0 auto;
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px;
}
.demo-brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--ink-1); }
.demo-brand__dot {
  width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center;
  background: var(--accent-600); color: var(--accent-on-solid); font-weight: 800; font-size: 13px;
}
.demo-brand__text strong { font-size: 14px; display: block; line-height: 1.15; }
.demo-brand__text span { font-size: 11px; color: var(--ink-3); }

.demo-nav-links { display: flex; flex-wrap: wrap; gap: 6px; margin-left: 4px; }
.demo-pill-link {
  padding: 6px 11px; border-radius: 999px; font-size: 12px; font-weight: 600;
  text-decoration: none; color: var(--ink-2); background: var(--surface-paper);
  border: 1px solid var(--border-subtle); transition: 140ms ease;
}
.demo-pill-link:hover { border-color: var(--border-strong); color: var(--ink-1); }
.demo-pill-link.is-current {
  background: var(--accent-600); color: var(--accent-on-solid); border-color: transparent;
}

.demo-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-left: auto; }
.demo-ctrl-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px; border-radius: 999px; font: 600 12px var(--font-sans);
  background: var(--surface-elevated); color: var(--ink-1);
  border: 1px solid var(--border-strong); cursor: pointer; transition: 150ms ease;
}
.demo-ctrl-btn:hover { filter: brightness(1.08); }
.demo-ctrl-btn.is-active { background: var(--gold-bg); color: var(--gold-ink); border-color: var(--gold-border); }

.demo-accents { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border-radius: 999px; background: var(--surface-paper); border: 1px solid var(--border-subtle); }
.demo-acc-dot {
  width: 18px; height: 18px; border-radius: 50%; border: 2px solid transparent; cursor: pointer;
  transition: transform 140ms ease;
}
.demo-acc-dot:hover { transform: scale(1.16); }
.demo-acc-dot.is-on { border-color: #fff; box-shadow: 0 0 0 2px var(--surface-paper), 0 0 0 4px rgba(255,255,255,0.55); }

/* ── Hero Intro + Palette Inspector ──────────────────────────── */
.demo-header {
  max-width: 1680px; margin: 22px auto 14px; padding: 0 20px;
}
.demo-hero-card {
  border-radius: 24px; padding: 22px 24px;
  background: var(--surface-paper); border: 1px solid var(--border-subtle);
  box-shadow: var(--elev-2);
  display: grid; grid-template-columns: minmax(280px, 1.15fr) minmax(300px, 1fr); gap: 22px;
}
@media (max-width: 980px) { .demo-hero-card { grid-template-columns: 1fr; } }
.demo-hero-kicker {
  display: inline-flex; align-items: center; gap: 8px;
  font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
  color: var(--accent-700); margin-bottom: 6px;
}
.demo-hero-title {
  font-family: var(--font-display); font-size: clamp(24px, 3vw, 34px);
  font-weight: 600; line-height: 1.15; letter-spacing: -0.02em; color: var(--ink-1);
}
.demo-hero-title em { font-style: italic; color: var(--accent-700); }
.demo-hero-sub { font-size: 14px; color: var(--ink-2); margin-top: 8px; max-width: 64ch; }
.demo-hero-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.demo-tag {
  font-size: 11.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
  background: var(--surface-elevated); color: var(--ink-2); border: 1px solid var(--border-subtle);
}
.demo-tag.is-gold { background: var(--gold-bg); color: var(--gold-ink); border-color: var(--gold-border); }

.demo-compare-banner {
  display: none; margin-top: 12px; padding: 10px 14px; border-radius: 14px;
  background: var(--gold-bg); color: var(--gold-ink); border: 1.5px solid var(--gold-border);
  font-size: 12.5px; font-weight: 600;
}
body.is-comparing-current .demo-compare-banner { display: flex; align-items: center; justify-content: space-between; gap: 10px; }

.palette-box { display: flex; flex-direction: column; gap: 10px; }
.palette-ladder { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.swatch-card {
  border-radius: 14px; padding: 10px 8px; border: 1px solid var(--border-strong);
  display: flex; flex-direction: column; gap: 4px; min-height: 74px; justify-content: flex-end;
}
.swatch-card b { font-size: 11px; color: var(--ink-1); }
.swatch-card code { font-size: 10.5px; color: var(--ink-3); font-family: ui-monospace, Consolas, monospace; }

.wcag-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.wcag-pill {
  border-radius: 12px; padding: 8px 10px; background: var(--surface-subtle);
  border: 1px solid var(--border-subtle); font-size: 11px;
  display: flex; flex-direction: column; gap: 2px;
}
.wcag-pill strong { font-size: 13px; color: var(--color-success); font-variant-numeric: tabular-nums; }
.wcag-pill span { color: var(--ink-3); }

/* ── Filter & TOC Strip ───────────────────────────────────────── */
.demo-toc {
  max-width: 1680px; margin: 14px auto 18px; padding: 0 20px;
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
}
.toc-chip {
  padding: 6px 12px; border-radius: 999px; font: 600 12px var(--font-sans);
  background: var(--surface-paper); color: var(--ink-2); text-decoration: none;
  border: 1px solid var(--border-subtle); cursor: pointer; transition: 140ms ease;
}
.toc-chip:hover { color: var(--ink-1); border-color: var(--border-strong); }
.toc-chip.is-active { background: var(--accent-100); color: var(--accent-700); border-color: var(--accent-600); }

/* ── Stage Grid of 10 Phone Viewports ─────────────────────────── */
.screens-grid {
  max-width: 1680px; margin: 0 auto 60px; padding: 0 20px;
  display: grid; grid-template-columns: repeat(auto-fit, minmax(390px, 1fr));
  gap: 32px 26px; justify-items: center;
}
.screen-card {
  width: 390px; display: flex; flex-direction: column; gap: 10px;
  scroll-margin-top: 84px;
}
.screen-card[hidden] { display: none; }
.screen-meta {
  display: flex; flex-direction: column; gap: 2px; padding: 0 4px;
}
.screen-meta__top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.screen-meta h2 { font-size: 15px; font-weight: 700; color: var(--ink-1); }
.screen-meta code {
  font-size: 11px; padding: 2px 8px; border-radius: 999px;
  background: var(--surface-paper); color: var(--accent-700);
  border: 1px solid var(--border-subtle); font-family: ui-monospace, Consolas, monospace;
}
.screen-meta p { font-size: 12px; color: var(--ink-3); }

/* ── Phone Viewport Shell (390x844 or Expanded) ───────────────── */
.phone-shell {
  width: 390px; height: 844px; border-radius: 42px; overflow: hidden;
  position: relative; background: var(--bg-canvas-gradient);
  box-shadow: 0 28px 66px rgba(0, 0, 0, 0.56), 0 0 0 8px var(--bezel), 0 0 0 9px var(--border-subtle);
  isolation: isolate; display: flex; flex-direction: column;
  transition: background 240ms ease, box-shadow 240ms ease;
}
body.is-expanded .phone-shell { height: auto; min-height: 844px; }
body.is-expanded .m-scroll { overflow: visible; height: auto; }
body.is-expanded .c-nav { position: sticky; }

.m-status {
  flex: none; height: 42px; padding: 12px 24px 4px;
  display: flex; align-items: center; justify-content: space-between;
  font-size: 13px; font-weight: 700; color: var(--ink-1); z-index: 6;
}
.m-status__right { font-size: 11.5px; color: var(--ink-2); font-weight: 600; }

.m-scroll {
  flex: 1; overflow-y: auto; overflow-x: hidden;
  padding: 6px 16px 24px;
  scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent;
}
.m-scroll.has-nav { padding-bottom: 102px; }

/* ── Icon System ──────────────────────────────────────────────── */
.ic { width: 20px; height: 20px; flex: none; display: inline-block; vertical-align: middle; }
.ic-12 { width: 12px; height: 12px; }
.ic-13 { width: 13px; height: 13px; }
.ic-14 { width: 14px; height: 14px; }
.ic-15 { width: 15px; height: 15px; }
.ic-16 { width: 16px; height: 16px; }
.ic-17 { width: 17px; height: 17px; }
.ic-18 { width: 18px; height: 18px; }
.ic-20 { width: 20px; height: 20px; }
.ic-22 { width: 22px; height: 22px; }
.ic-24 { width: 24px; height: 24px; }
.ic-28 { width: 28px; height: 28px; }
.en-rose { fill: color-mix(in srgb, var(--accent-500) 48%, transparent); stroke: var(--enamel-stroke); stroke-width: 1.65; stroke-linejoin: round; }
.en-gold { fill: #ffd479; stroke: var(--enamel-stroke); stroke-width: 1.65; stroke-linejoin: round; }
.en-gloss { fill: none; stroke: #ffffff; stroke-width: 1.5; stroke-linecap: round; opacity: 0.78; }
.vn-line-svg { width: 18px; height: 18px; flex: none; color: var(--accent-700); }

/* ── Shared App Primitives ────────────────────────────────────── */
.eyebrow { display: block; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-3); }
.eyebrow-accent { display: block; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent-700); }
.acc-txt { color: var(--accent-700); font-weight: 600; }

.c-icon-btn {
  width: 38px; height: 38px; border-radius: 50%; border: 1.5px solid var(--border-subtle);
  background: var(--surface-paper); color: var(--ink-1); display: grid; place-items: center;
  cursor: pointer; flex: none; box-shadow: var(--elev-1);
}
.c-icon-btn--sm { width: 34px; height: 34px; }

.c-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  min-height: 40px; padding: 0 16px; border-radius: 999px;
  font: 700 13.5px var(--font-sans); border: 1.5px solid transparent; cursor: pointer;
  transition: transform 120ms ease, filter 140ms ease; white-space: nowrap;
}
.c-btn:active { transform: scale(0.97); }
.c-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.c-btn--xs { min-height: 32px; padding: 0 12px; font-size: 12px; }
.c-btn--sm { min-height: 38px; padding: 0 14px; font-size: 13px; }
.c-btn--lg { min-height: 46px; padding: 0 20px; font-size: 14.5px; }
.c-btn--block { width: 100%; }
.c-btn--primary { background: var(--accent-600); color: var(--accent-on-solid); box-shadow: 0 6px 16px color-mix(in srgb, var(--accent-600) 34%, transparent); }
.c-btn--secondary { background: var(--accent-100); color: var(--accent-700); border-color: color-mix(in srgb, var(--accent-500) 28%, transparent); }
.c-btn--ghost { background: transparent; color: var(--ink-2); border-color: var(--border-subtle); }
.c-btn--sticker { background: var(--gold-bg); color: var(--gold-ink); border: 2px solid var(--ink-stroke); box-shadow: var(--sticker-shadow); }
.c-btn--danger { background: var(--color-danger-soft); color: var(--color-danger); border-color: color-mix(in srgb, var(--color-danger) 40%, transparent); }

.c-seg {
  display: flex; padding: 4px; gap: 4px; border-radius: 999px; margin-bottom: 12px;
  background: var(--surface-subtle); border: 1px solid var(--border-subtle);
}
.c-seg__btn {
  flex: 1; min-height: 34px; border: 0; border-radius: 999px; background: transparent;
  color: var(--ink-2); font: 600 12.5px var(--font-sans); cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 5px; white-space: nowrap;
}
.c-seg__btn.is-active { background: var(--accent-600); color: var(--accent-on-solid); box-shadow: 0 3px 10px color-mix(in srgb, var(--accent-600) 34%, transparent); }
.c-seg--mini { margin: 0; }
.c-seg--mini .c-seg__btn { min-height: 28px; padding: 0 10px; font-size: 11.5px; flex: none; }

.c-field { display: flex; flex-direction: column; gap: 5px; }
.c-field__label { font-size: 12px; font-weight: 600; color: var(--ink-2); }
.c-input {
  width: 100%; min-height: 42px; padding: 9px 12px; border-radius: 14px;
  border: 1.5px solid var(--border-strong); background: var(--surface-elevated);
  color: var(--ink-1); font: 500 13.5px var(--font-sans); outline: none;
}
.c-input--sm { min-height: 36px; font-size: 12.5px; }

.c-badge {
  display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px;
  font-size: 11px; font-weight: 700;
}
.c-badge--ok { background: var(--color-success-soft); color: var(--color-success); }
.c-badge--warn { background: var(--color-warning-soft); color: var(--color-warning); }
.c-badge--err { background: var(--color-danger-soft); color: var(--color-danger); }
.c-badge--info { background: var(--color-info-soft); color: var(--color-info); }
.c-badge--gold { background: var(--gold-bg); color: var(--gold-ink); border: 1.5px solid var(--gold-border); }

.c-switch { background: transparent; border: 0; cursor: pointer; padding: 4px 0; display: inline-flex; }
.c-switch__track {
  position: relative; width: 52px; height: 30px; border-radius: 999px;
  background: var(--surface-sunken); border: 2px solid var(--border-strong);
  transition: 200ms ease;
}
.c-switch__thumb {
  position: absolute; top: 2px; left: 2px; width: 22px; height: 22px; border-radius: 50%;
  background: #fff; color: #8c8497; display: grid; place-items: center;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.3); transition: transform 240ms cubic-bezier(0.34,1.56,0.64,1), color 160ms;
}
.c-switch[aria-checked="true"] .c-switch__track { background: var(--accent-600); border-color: var(--accent-600); }
.c-switch[aria-checked="true"] .c-switch__thumb { transform: translateX(22px); color: var(--accent-600); }

.c-dl-pill {
  display: inline-flex; align-items: center; gap: 10px; height: 44px; padding: 4px 16px 4px 4px;
  border-radius: 999px; border: 2px solid var(--accent-600);
  background: var(--surface-elevated); color: var(--ink-1); font: 700 13px var(--font-sans); cursor: pointer;
}
.c-dl-pill.is-compact { height: 36px; font-size: 12px; padding-right: 12px; gap: 8px; }
.c-dl-pill__circle {
  width: 34px; height: 34px; border-radius: 50%; background: var(--accent-600); color: var(--accent-on-solid);
  display: grid; place-items: center;
}
.c-dl-pill.is-compact .c-dl-pill__circle { width: 26px; height: 26px; }
.c-dl-pill.is-done { border-color: var(--color-success); color: var(--color-success); }
.c-dl-pill.is-done .c-dl-pill__circle { background: var(--color-success); color: #052e16; }

.vn-venue {
  display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px 3px 4px;
  border-radius: 999px; background: var(--surface-subtle); border: 1px solid var(--border-subtle);
  font-size: 11.5px; font-weight: 600; color: var(--ink-2); max-width: 100%;
}
.vn-venue__img { width: 20px; height: 20px; border-radius: 50%; object-fit: cover; background: #fff; flex: none; }
.vn-venue__fallback { width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; font-size: 9px; font-weight: 800; color: #fff; }

.av-pair { display: flex; }
.av {
  width: 40px; height: 40px; aspect-ratio: 1; border-radius: 50%; position: relative;
  display: grid; place-items: center; font-weight: 800; font-size: 15px; color: #fff;
  border: 2.5px solid var(--surface-paper); flex: none;
}
.av--sm { width: 36px; height: 36px; font-size: 14px; }
.av + .av { margin-left: -10px; }
.av-l { background: linear-gradient(135deg, #ff6b9d, #c2185b); }
.av-m { background: linear-gradient(135deg, #8e6bff, #4a2fb0); }
.av-online { position: absolute; right: -1px; bottom: -1px; width: 11px; height: 11px; border-radius: 50%; background: #22c55e; border: 2px solid var(--surface-paper); }

.p-card {
  padding: 14px; border-radius: 22px; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); box-shadow: var(--elev-2);
}
.p-card--tight { padding: 12px 14px; }

.c-list-group {
  border-radius: 20px; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); overflow: hidden; box-shadow: var(--elev-1);
}
.c-list-row {
  display: flex; align-items: center; gap: 11px; padding: 11px 13px; color: var(--ink-2);
}
.c-list-row + .c-list-row { border-top: 1px solid var(--border-subtle); }
.c-list-ic {
  width: 34px; height: 34px; border-radius: 11px; flex: none;
  background: var(--surface-elevated); color: var(--accent-700);
  display: grid; place-items: center; border: 1px solid var(--border-subtle);
}
.c-list-row__body { flex: 1; min-width: 0; }
.c-list-row__body strong { display: block; font-size: 13.5px; color: var(--ink-1); }
.c-list-row__body span { display: block; font-size: 11.5px; color: var(--ink-3); }

/* ── Bottom Nav v2 (Selective Glass) ──────────────────────────── */
.c-nav {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 20;
  padding: 8px 12px 12px; pointer-events: none;
}
.c-nav__bar {
  pointer-events: auto; display: grid; grid-template-columns: 1fr 1fr 62px 1fr 1fr;
  align-items: center; height: 64px; padding: 0 6px; border-radius: 24px;
  background: var(--glass-nav-bg); backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-nav-border); box-shadow: var(--elev-3);
}
.c-nav__item {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px;
  border: 0; background: transparent; color: var(--ink-2); cursor: pointer;
  font: 600 10.5px var(--font-sans); padding: 6px 2px; border-radius: 16px;
}
.c-nav__item.is-active { background: var(--accent-100); color: var(--accent-700); }
.c-nav__badge {
  position: absolute; top: 2px; right: 12px; min-width: 17px; height: 17px; padding: 0 4px;
  border-radius: 999px; background: var(--accent-600); color: var(--accent-on-solid);
  font: 700 10px var(--font-sans); display: grid; place-items: center; font-style: normal;
  border: 2px solid var(--surface-paper);
}
.c-nav__fab {
  width: 52px; height: 52px; border-radius: 50%; margin: -18px auto 0;
  background: var(--accent-600); color: var(--accent-on-solid);
  border: 3px solid var(--surface-paper); display: grid; place-items: center;
  box-shadow: 0 8px 20px color-mix(in srgb, var(--accent-600) 48%, transparent); cursor: pointer;
}

/* ── Page 1: Home ─────────────────────────────────────────────── */
.p-home-topbar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.p-home-brand { display: flex; flex-direction: column; gap: 4px; }
.p-home-streak {
  display: inline-flex; align-items: center; gap: 6px; width: fit-content;
  padding: 4px 11px; border-radius: 999px; background: var(--gold-bg); color: var(--gold-ink);
  border: 2px solid var(--ink-stroke); box-shadow: 2px 2px 0 var(--sticker-shadow-color);
  font-size: 12px; font-weight: 700;
}
.p-home-days-sub { font-family: var(--font-display); font-style: italic; font-size: 13px; color: var(--ink-2); }
.p-home-actions { display: flex; gap: 8px; }

.p-home-hero {
  padding: 15px; border-radius: 26px; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); box-shadow: var(--elev-2);
  display: flex; flex-direction: column; gap: 12px; margin-bottom: 12px;
}
.p-home-hero__row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.p-home-hero__title { font-family: var(--font-display); font-size: 26px; font-weight: 600; line-height: 1.12; color: var(--ink-1); }
.p-home-hero__title em { color: var(--accent-700); font-style: italic; }
.p-home-hero__ctas { display: flex; gap: 8px; }
.p-home-hero__ctas .c-btn { flex: 1; }

.p-home-push {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 12px; border-radius: 18px; background: var(--surface-paper);
  border: 1.5px solid var(--accent-200); margin-bottom: 14px;
}
.p-home-push__lead { display: flex; align-items: center; gap: 10px; }
.p-home-push__ic { width: 36px; height: 36px; border-radius: 12px; background: var(--accent-100); color: var(--accent-700); display: grid; place-items: center; flex: none; }
.p-home-push strong { display: block; font-size: 12.5px; color: var(--ink-1); }
.p-home-push span { display: block; font-size: 11px; color: var(--ink-3); }

.sec-head { display: flex; align-items: baseline; justify-content: space-between; margin: 4px 2px 8px; }
.sec-head h3 { font-family: var(--font-display); font-size: 19px; font-weight: 600; color: var(--ink-1); }
.sec-head h3 em { color: var(--accent-700); font-style: italic; }
.sec-sub { font-size: 11.5px; color: var(--ink-3); }

.p-polaroid {
  border-radius: 24px; padding: 10px 10px 12px; background: var(--surface-paper);
  border: 2px solid var(--ink-stroke); box-shadow: var(--sticker-shadow), var(--elev-2);
}
.p-polaroid__media { position: relative; aspect-ratio: 1; border-radius: 16px; overflow: hidden; background: var(--surface-sunken); }
.p-polaroid__media img { width: 100%; height: 100%; object-fit: cover; display: block; }
.p-polaroid__foil-tag {
  position: absolute; top: 10px; right: 10px; display: inline-flex; align-items: center; gap: 4px;
  padding: 4px 9px; border-radius: 999px; background: rgba(12, 10, 14, 0.64);
  backdrop-filter: blur(8px); color: var(--gold-ink); font-size: 11px; font-weight: 600;
}
.p-polaroid__bar { padding: 10px 4px 2px; display: flex; flex-direction: column; gap: 7px; }
.p-polaroid__cap { font-size: 14px; font-weight: 500; color: var(--ink-1); line-height: 1.4; }
.p-polaroid__meta-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.p-polaroid__meta { font-size: 11.5px; color: var(--ink-3); }

.p-inline-composer {
  margin-top: 10px; display: flex; align-items: center; gap: 6px; padding: 5px 5px 5px 14px;
  border-radius: 999px; background: var(--surface-elevated); border: 1.5px solid var(--border-strong);
}
.p-inline-composer input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--ink-1); font: 500 13px var(--font-sans); outline: none; }
.p-inline-composer input::placeholder { color: var(--ink-3); }
.p-inline-btn { width: 32px; height: 32px; border-radius: 50%; border: 0; background: transparent; color: var(--ink-2); display: grid; place-items: center; cursor: pointer; }
.p-send-plane {
  width: 34px; height: 34px; border-radius: 50%; border: 0; background: var(--accent-600);
  color: var(--accent-on-solid); display: grid; place-items: center; cursor: pointer; flex: none;
}

.c-reaction-tray { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.c-react-pill {
  display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border-radius: 999px;
  background: var(--surface-paper); border: 1px solid var(--border-subtle);
  color: var(--ink-2); font-size: 12px; font-weight: 700; cursor: pointer;
}
.c-react-pill.is-mine { background: var(--accent-100); border-color: var(--accent-600); color: var(--accent-700); }

.p-journey-banner {
  margin-top: 14px; padding: 12px 14px; border-radius: 20px; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between;
  color: var(--ink-2); box-shadow: var(--elev-1);
}
.p-journey-banner__lead { display: flex; align-items: center; gap: 10px; }
.p-journey-banner__ic { width: 38px; height: 38px; border-radius: 13px; background: var(--accent-100); color: var(--accent-700); display: grid; place-items: center; }
.p-journey-banner strong { display: block; font-size: 13.5px; color: var(--ink-1); }
.p-journey-banner span { display: block; font-size: 11.5px; color: var(--ink-3); }

.p-recent-card {
  display: flex; gap: 11px; padding: 10px; border-radius: 18px; background: var(--surface-paper);
  border: 1px solid var(--border-subtle);
}
.p-recent-card__thumb { width: 68px; height: 68px; border-radius: 12px; object-fit: cover; flex: none; }
.p-recent-card__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.p-recent-card__top { display: flex; justify-content: space-between; font-size: 12px; color: var(--ink-3); }
.p-recent-card__top strong { color: var(--ink-1); }
.p-recent-card__body p { font-size: 12.5px; color: var(--ink-2); }

/* ── Page 2: Memories ─────────────────────────────────────────── */
.p-page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.p-page-head h1 { font-family: var(--font-display); font-size: 23px; font-weight: 600; line-height: 1.15; color: var(--ink-1); }
.p-page-head p { font-size: 12px; color: var(--ink-3); margin-top: 2px; }
.p-page-head__acts { display: flex; align-items: center; gap: 6px; }

.p-album-strip { display: flex; gap: 7px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 8px; scrollbar-width: none; }
.p-album-chip {
  flex: none; display: inline-flex; align-items: center; gap: 5px; padding: 6px 11px;
  border-radius: 999px; background: var(--surface-paper); border: 1px solid var(--border-subtle);
  color: var(--ink-2); font: 600 12px var(--font-sans); cursor: pointer;
}
.p-album-chip em { font-style: normal; font-size: 10.5px; color: var(--ink-3); }
.p-album-chip.is-active { background: var(--accent-100); color: var(--accent-700); border-color: var(--accent-600); }
.p-album-chip--add { border-style: dashed; color: var(--accent-700); }

.p-mem-month { font-size: 11.5px; font-weight: 700; color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.06em; margin: 6px 2px 8px; }
.p-mem-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.p-mem-tile {
  border-radius: 18px; overflow: hidden; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); box-shadow: var(--elev-1);
}
.p-mem-tile__img { position: relative; aspect-ratio: 1; background: var(--surface-sunken); }
.p-mem-tile__img img { width: 100%; height: 100%; object-fit: cover; display: block; }
.p-mem-tile__stamp {
  position: absolute; top: 7px; left: 7px; padding: 2px 7px; border-radius: 999px;
  background: rgba(10, 10, 14, 0.62); color: #fff; font-size: 10px; font-weight: 600;
}
.p-mem-tile__reacts {
  position: absolute; right: 7px; bottom: 7px; padding: 2px 7px; border-radius: 999px;
  background: rgba(10, 10, 14, 0.68); color: #fff; font-size: 10.5px; font-weight: 700;
}
.p-mem-tile__foot { padding: 8px 9px 9px; display: flex; flex-direction: column; gap: 6px; }
.p-mem-tile__foot p { font-size: 12px; color: var(--ink-1); line-height: 1.32; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.p-mem-tile__owner { font-size: 11px; color: var(--ink-3); }

.p-mem-viewer-mini {
  margin-top: 12px; padding: 12px; border-radius: 20px; background: var(--surface-elevated);
  border: 1.5px solid var(--border-strong);
}
.p-mem-viewer-mini__top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.p-mem-viewer-mini__btn {
  display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px;
  background: var(--surface-paper); border: 1px solid var(--border-subtle); color: var(--accent-700);
  font: 600 11px var(--font-sans); cursor: pointer;
}
.p-mem-viewer-mini__row { display: flex; gap: 10px; align-items: center; }
.p-mem-viewer-mini__row img { width: 74px; height: 74px; border-radius: 14px; object-fit: cover; flex: none; }
.p-mem-viewer-mini__row strong { display: block; font-size: 13px; color: var(--ink-1); }
.p-mem-viewer-mini__row span { display: block; font-size: 11px; color: var(--ink-3); margin-top: 2px; }

/* ── Page 3: Check-in ─────────────────────────────────────────── */
.p-checkin-photo { position: relative; aspect-ratio: 4 / 3; border-radius: 16px; overflow: hidden; border: 2px solid var(--ink-stroke); }
.p-checkin-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.p-checkin-photo__acts { position: absolute; right: 10px; bottom: 10px; display: flex; gap: 6px; }
.c-pill-glass {
  display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; border-radius: 999px;
  background: rgba(14, 12, 18, 0.72); backdrop-filter: blur(8px); color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.22); font: 600 11.5px var(--font-sans); cursor: pointer;
}
.p-quick-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 9px; }
.p-qchip {
  padding: 5px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 600;
  background: var(--surface-subtle); color: var(--ink-2); border: 1px solid var(--border-subtle);
}
.p-qchip.is-on { background: var(--accent-100); color: var(--accent-700); border-color: var(--accent-600); }

.p-venue-box {
  margin-top: 12px; padding: 11px; border-radius: 16px; background: var(--surface-subtle);
  border: 1px solid var(--border-subtle); display: flex; flex-direction: column; gap: 8px;
}
.p-venue-box__head { display: flex; align-items: center; justify-content: space-between; }
.p-venue-box__title { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: var(--ink-1); }
.p-venue-box__badge { font-size: 10.5px; font-weight: 700; color: var(--gold-ink); background: var(--gold-bg); padding: 2px 8px; border-radius: 999px; }
.p-venue-suggest { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 8px; border-radius: 12px; background: var(--surface-paper); border: 1px solid var(--border-subtle); }
.p-venue-cats { display: flex; gap: 5px; flex-wrap: wrap; }
.p-vcat { font-size: 11px; font-weight: 600; padding: 3px 9px; border-radius: 999px; background: var(--surface-paper); color: var(--ink-3); }
.p-vcat.is-active { background: var(--accent-600); color: var(--accent-on-solid); }
.p-venue-list { display: flex; flex-wrap: wrap; gap: 6px; }
.p-vitem.is-picked .vn-venue { border-color: var(--accent-600); background: var(--accent-100); color: var(--ink-1); }

.p-foil-box {
  margin-top: 12px; padding: 11px; border-radius: 16px; background: var(--surface-subtle);
  border: 1.5px solid var(--accent-200); display: flex; flex-direction: column; gap: 9px;
}
.p-foil-box__row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.p-foil-box strong { display: block; font-size: 13px; color: var(--ink-1); }
.p-foil-box span { display: block; font-size: 11px; color: var(--ink-3); }

/* ── Page 4: Chat MIX ─────────────────────────────────────────── */
.p-chat-head {
  flex: none; display: flex; align-items: center; gap: 9px; padding: 8px 14px 10px;
  background: var(--glass-nav-bg); backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
  border-bottom: 1px solid var(--glass-nav-border); z-index: 6;
}
.p-chat-head__info { flex: 1; min-width: 0; }
.p-chat-head__info strong { display: block; font-size: 14.5px; color: var(--ink-1); line-height: 1.15; }
.p-chat-online { font-size: 11.5px; color: var(--color-success); font-weight: 600; }

.p-chat-thread { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px 86px; }
.p-day-chip {
  align-self: center; padding: 4px 11px; border-radius: 999px; font-size: 11px; font-weight: 600;
  background: var(--surface-paper); color: var(--ink-3); border: 1px solid var(--border-subtle); margin-bottom: 4px;
}
.b-row { display: flex; flex-direction: column; align-items: flex-start; }
.b-row.is-me { align-items: flex-end; }
.b-bubble {
  max-width: 82%; padding: 9px 13px; font-size: 13.5px; line-height: 1.42;
  border: 2px solid var(--ink-stroke); box-shadow: var(--sticker-shadow);
}
.b-them { background: var(--bubble-them-bg); color: var(--bubble-them-ink); border-radius: 18px 18px 18px 6px; }
.b-them.b-last { border-radius: 6px 18px 18px 18px; }
.b-me { background: var(--accent-600); color: var(--accent-on-solid); border-radius: 18px 18px 6px 18px; }
.b-me.b-last { border-radius: 18px 6px 18px 18px; }
.b-quote {
  display: flex; align-items: center; gap: 5px; font-size: 11px; opacity: 0.92;
  padding: 4px 8px; border-left: 3px solid rgba(255,255,255,0.75); border-radius: 6px;
  background: rgba(0, 0, 0, 0.2); margin-bottom: 6px;
}
.b-meta { display: flex; align-items: center; justify-content: flex-end; gap: 4px; font-size: 10.5px; opacity: 0.85; margin-top: 3px; }
.b-seen { color: var(--bubble-seen); }

.b-sticker-wrap { position: relative; padding: 4px; }
.b-react-badge {
  position: absolute; right: 2px; bottom: 2px; width: 26px; height: 26px; border-radius: 50%;
  background: var(--surface-paper); border: 2px solid var(--ink-stroke); display: grid; place-items: center; font-size: 13px;
}
.b-photo-bubble {
  max-width: 220px; padding: 5px; border-radius: 18px 18px 6px 18px;
  background: var(--accent-600); color: var(--accent-on-solid);
  border: 2px solid var(--ink-stroke); box-shadow: var(--sticker-shadow);
}
.b-photo-bubble img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 13px; display: block; }
.b-photo-bubble p { font-size: 12px; padding: 6px 6px 2px; line-height: 1.35; }
.b-typing {
  align-self: flex-start; display: flex; gap: 4px; padding: 9px 12px; border-radius: 16px;
  background: var(--bubble-them-bg); border: 2px solid var(--ink-stroke);
}
.b-typing i { width: 6px; height: 6px; border-radius: 50%; background: var(--ink-3); }

.p-sticker-drawer {
  margin-top: 8px; padding: 10px; border-radius: 18px; background: var(--surface-paper);
  border: 1.5px solid var(--border-strong); box-shadow: var(--elev-2);
}
.p-sticker-drawer__tabs { display: flex; gap: 6px; margin-bottom: 7px; }
.p-stab { font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; color: var(--ink-3); background: var(--surface-subtle); }
.p-stab.is-active { background: var(--accent-600); color: var(--accent-on-solid); }
.p-sticker-drawer__filters { display: flex; gap: 5px; margin-bottom: 8px; }
.p-sfilt { font-size: 10.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px; color: var(--ink-3); border: 1px solid var(--border-subtle); }
.p-sfilt.is-active { background: var(--gold-bg); color: var(--gold-ink); border-color: var(--gold-border); }
.p-sticker-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.p-sticker-cell {
  display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 6px 4px;
  border-radius: 12px; background: var(--surface-subtle);
}
.p-sticker-cell img { width: 52px; height: 52px; object-fit: contain; }
.p-sticker-cell span { font-size: 10px; color: var(--ink-2); font-weight: 600; }

.p-chat-composer {
  position: absolute; left: 10px; right: 10px; bottom: 12px; z-index: 12;
  display: flex; align-items: center; gap: 6px; padding: 6px 7px; border-radius: 999px;
  background: var(--glass-composer-bg); backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-nav-border); box-shadow: var(--elev-3);
}
.p-comp-ic {
  width: 34px; height: 34px; border-radius: 50%; border: 0; background: transparent;
  color: var(--ink-2); display: grid; place-items: center; cursor: pointer;
}
.p-comp-ic.is-active { background: var(--accent-100); color: var(--accent-700); }
.p-comp-field { flex: 1; font-size: 13.5px; color: var(--ink-3); padding: 0 4px; }

/* ── Page 5: Love Journey ─────────────────────────────────────── */
.p-jstats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
.p-jstat {
  padding: 10px 8px; border-radius: 16px; background: var(--surface-paper);
  border: 1px solid var(--border-subtle); text-align: center;
}
.p-jstat strong { display: block; font-family: var(--font-display); font-size: 20px; color: var(--ink-1); }
.p-jstat span { font-size: 11px; color: var(--ink-3); font-weight: 600; }
.p-jstat.is-gold { background: var(--gold-bg); border-color: var(--gold-border); }
.p-jstat.is-gold strong, .p-jstat.is-gold span { color: var(--gold-ink); }

.p-map-box {
  border-radius: 20px; overflow: hidden; border: 1.5px solid var(--border-strong);
  margin-bottom: 12px; box-shadow: var(--elev-2); background: var(--map-sea);
}
.p-map-svg { width: 100%; height: auto; display: block; }
.p-map-legend {
  display: flex; justify-content: center; gap: 14px; padding: 7px 10px;
  background: var(--surface-paper); border-top: 1px solid var(--border-subtle);
  font-size: 11px; color: var(--ink-2); font-weight: 600;
}
.p-map-legend i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; }

.p-place-list { display: flex; flex-direction: column; gap: 9px; }
.p-place-card {
  display: flex; gap: 11px; padding: 11px 12px; border-radius: 18px;
  background: var(--surface-paper); border: 1.5px solid var(--border-subtle);
}
.p-place-card__ic {
  width: 42px; height: 42px; border-radius: 14px; background: var(--surface-elevated);
  border: 1px solid var(--border-subtle); display: grid; place-items: center; flex: none;
}
.p-place-card__ic .vn-line-svg { width: 26px; height: 26px; }
.p-place-card__body { flex: 1; min-width: 0; }
.p-place-card__top { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 3px; }
.p-place-card__top strong { font-size: 14px; color: var(--ink-1); }
.p-place-card__body p { font-size: 12px; color: var(--ink-2); line-height: 1.38; }
.p-place-card__meta { display: flex; gap: 5px; flex-wrap: wrap; font-size: 11px; color: var(--ink-3); margin-top: 5px; }

/* ── Page 6: Random ───────────────────────────────────────────── */
.p-sec-head { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 12px; }
.p-sec-head h1 { font-family: var(--font-display); font-size: 22px; font-weight: 600; line-height: 1.15; color: var(--ink-1); }
.p-sec-head p { font-size: 12px; color: var(--ink-3); margin-top: 2px; }

.p-rand-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.p-rand-tile {
  aspect-ratio: 1; padding: 8px 6px; border-radius: 18px; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); color: var(--ink-1);
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
  text-align: center; cursor: pointer;
}
.p-rand-tile span { font-size: 11.5px; font-weight: 700; line-height: 1.2; }
.p-rand-tile small { font-size: 10px; color: var(--ink-3); }
.p-rand-tile.is-selected {
  background: var(--accent-100); border-color: var(--accent-600); color: var(--accent-700);
  box-shadow: 0 6px 16px color-mix(in srgb, var(--accent-600) 24%, transparent);
}

.p-rand-result {
  padding: 16px 14px; border-radius: 24px; background: var(--surface-paper);
  border: 2px solid var(--ink-stroke); box-shadow: var(--sticker-shadow), var(--elev-2);
  display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px;
}
.p-rand-dish {
  width: 114px; height: 114px; border-radius: 26px; display: grid; place-items: center;
  background: color-mix(in srgb, var(--gold-bg) 52%, var(--surface-elevated));
  border: 1.5px solid var(--border-strong); margin-top: 4px;
}
.p-rand-origin {
  display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px;
  background: var(--surface-elevated); color: var(--ink-2); font-size: 11.5px; font-weight: 600;
}
.p-rand-result h2 { font-family: var(--font-display); font-size: 21px; color: var(--ink-1); }
.p-rand-result p { font-size: 12.5px; color: var(--ink-2); line-height: 1.45; }
.p-rand-acts { display: flex; gap: 8px; margin-top: 4px; }
.p-hist-dish { width: 34px; height: 34px; border-radius: 10px; object-fit: contain; background: var(--surface-elevated); padding: 3px; }

/* ── Page 7: Secret Cards Studio ──────────────────────────────── */
.p-countdown {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 12px 14px; border-radius: 18px; background: var(--surface-paper);
  border: 1.5px solid var(--accent-200); margin-bottom: 12px;
}
.p-countdown strong { display: block; font-size: 14px; color: var(--ink-1); margin-top: 2px; }
.p-countdown__pill {
  padding: 5px 11px; border-radius: 999px; background: var(--gold-bg); color: var(--gold-ink);
  border: 1.5px solid var(--gold-border); font-size: 11.5px; font-weight: 700; white-space: nowrap;
}

.p-fan-stage {
  padding: 14px 12px; border-radius: 22px; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); box-shadow: var(--elev-2);
}
.p-fan-head strong { display: block; font-size: 14px; color: var(--ink-1); }
.p-fan-head span { display: block; font-size: 11.5px; color: var(--ink-3); margin-top: 2px; }
.p-fan-tabs { display: flex; gap: 6px; margin: 10px 0 14px; }
.p-ftab { font-size: 11.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: var(--surface-subtle); color: var(--ink-2); }
.p-ftab.is-active { background: var(--accent-600); color: var(--accent-on-solid); }

.p-fan-hand { position: relative; height: 186px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: 12px; }
.p-fcard {
  position: absolute; width: 122px; height: 158px; border-radius: 18px; padding: 11px;
  border: 2px solid rgba(255, 255, 255, 0.34); color: #fff; text-align: left; cursor: pointer;
  display: flex; flex-direction: column; justify-content: space-between;
  box-shadow: 0 14px 28px rgba(0, 0, 0, 0.44); transition: transform 220ms cubic-bezier(0.34,1.56,0.64,1);
}
.p-fcard.slot-0 { transform: translateX(-84px) rotate(-11deg); z-index: 1; }
.p-fcard.slot-1 { transform: translateY(-4px); z-index: 2; }
.p-fcard.slot-2 { transform: translateX(84px) rotate(11deg); z-index: 1; }
.p-fcard.is-lifted { transform: translateY(-20px) scale(1.06); z-index: 4; border-color: var(--gold-ink); }
.p-fcard__b { align-self: flex-start; font-size: 9.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(0, 0, 0, 0.34); }
.p-fcard b { display: block; font-family: var(--font-display); font-size: 14px; line-height: 1.15; }
.p-fcard small { display: block; font-size: 10px; opacity: 0.88; margin-top: 2px; }
.p-fan-confirm { display: flex; justify-content: center; }

.p-album-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.p-acard {
  padding: 12px; min-height: 112px; border-radius: 18px; color: #fff;
  display: flex; flex-direction: column; justify-content: space-between;
  border: 1.5px solid rgba(255, 255, 255, 0.24); box-shadow: var(--elev-1);
}
.p-acard__d { font-size: 10px; font-weight: 700; opacity: 0.9; }
.p-acard strong { display: block; font-family: var(--font-display); font-size: 15px; line-height: 1.2; }
.p-acard small { font-size: 10.5px; opacity: 0.85; }
.p-dl-row { display: flex; justify-content: center; margin-top: 12px; }

/* ── Page 8: Profile ──────────────────────────────────────────── */
.p-prof-hero {
  padding: 18px 14px; border-radius: 26px; background: var(--surface-paper);
  border: 2px solid var(--ink-stroke); box-shadow: var(--sticker-shadow), var(--elev-2);
  display: flex; flex-direction: column; align-items: center; gap: 11px; margin-bottom: 14px;
}
.p-prof-avs { display: flex; align-items: center; gap: 12px; }
.p-prof-av {
  position: relative; width: 64px; height: 64px; aspect-ratio: 1; border-radius: 50%;
  background: linear-gradient(135deg, #ff6b9d, #c2185b); color: #fff;
  border: 2.5px solid var(--ink-stroke); display: grid; place-items: center;
  font-family: var(--font-display); font-size: 24px; font-weight: 700;
}
.p-prof-av.is-p { background: linear-gradient(135deg, #8e6bff, #4a2fb0); }
.p-prof-av i {
  position: absolute; right: -2px; bottom: -2px; width: 23px; height: 23px; border-radius: 50%;
  background: var(--accent-600); color: var(--accent-on-solid); border: 2px solid var(--surface-paper);
  display: grid; place-items: center; font-style: normal;
}
.p-prof-heart { color: var(--accent-500); }
.p-prof-names { font-family: var(--font-display); font-size: 22px; color: var(--ink-1); }
.p-prof-pills { display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 7px; width: 100%; }
.p-stat-pill {
  padding: 7px 5px; border-radius: 14px; background: var(--surface-subtle);
  border: 1px solid var(--border-subtle); display: flex; flex-direction: column; align-items: center; gap: 2px;
  font-size: 11px; color: var(--ink-2);
}
.p-stat-pill strong { color: var(--ink-1); font-size: 12.5px; }
.p-stat-pill.is-gold { background: var(--gold-bg); border-color: var(--ink-stroke); color: var(--gold-ink); }
.p-stat-pill.is-gold strong { color: var(--gold-ink); }
.p-prof-days { text-align: center; }
.p-prof-days strong { display: block; font-family: var(--font-display); font-size: 32px; color: var(--accent-700); line-height: 1.05; }
.p-prof-days span { font-size: 12.5px; color: var(--ink-2); font-weight: 600; display: block; }
.p-prof-days small { font-size: 11px; color: var(--ink-3); }
.p-code-bar {
  display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 999px;
  background: var(--surface-elevated); border: 1px solid var(--border-strong); color: var(--ink-2);
  font-size: 12px; cursor: pointer;
}
.p-code-bar code { font-family: ui-monospace, Consolas, monospace; font-weight: 800; color: var(--ink-1); letter-spacing: 0.06em; }

.p-sec-label { display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--ink-3); margin: 12px 4px 6px; }
.p-pref-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 0; }
.p-pref-row + .p-pref-row { border-top: 1px solid var(--border-subtle); }
.p-pref-row strong { font-size: 13px; color: var(--ink-1); display: block; }
.p-pref-row small { font-size: 11px; color: var(--ink-3); }
.p-pref-row.is-col { flex-direction: column; align-items: stretch; gap: 8px; }
.p-pref-row__top { display: flex; align-items: center; justify-content: space-between; }
.p-custom-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; color: var(--accent-700); padding: 3px 9px; border-radius: 999px; background: var(--accent-100); }
.p-swatches { display: flex; justify-content: space-between; gap: 6px; }
.sw { width: 26px; height: 26px; border-radius: 50%; display: block; border: 2px solid transparent; }
.sw.is-on { border-color: #fff; box-shadow: 0 0 0 2px var(--surface-paper), 0 0 0 4px var(--accent-500); }
.p-apk-top { display: flex; align-items: center; gap: 10px; }
.p-apk-top strong { display: block; font-size: 13px; color: var(--ink-1); }
.p-apk-top small { display: block; font-size: 11px; color: var(--ink-3); }
.p-support-row { text-align: center; font-size: 12px; color: var(--ink-3); margin: 12px 0 10px; }
.p-support-row a { color: var(--accent-700); font-weight: 600; text-decoration: none; }

/* ── Page 9: Auth & Onboarding Wheel ──────────────────────────── */
.p-auth-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; }
.p-auth-prog { flex: 1; text-align: center; }
.p-auth-prog__track { height: 5px; border-radius: 999px; background: var(--surface-elevated); overflow: hidden; margin-bottom: 4px; }
.p-auth-prog__track i { display: block; height: 100%; background: var(--accent-600); border-radius: 999px; }
.p-auth-prog span { font-size: 11px; color: var(--ink-3); font-weight: 600; }

.p-auth-hero { text-align: center; margin-bottom: 14px; }
.p-auth-emblem {
  width: 56px; height: 56px; margin: 0 auto 10px; border-radius: 18px;
  background: var(--accent-100); color: var(--accent-700); border: 2px solid var(--ink-stroke);
  box-shadow: var(--sticker-shadow); display: grid; place-items: center;
}
.p-auth-hero h1 { font-family: var(--font-display); font-size: 25px; color: var(--ink-1); }
.p-auth-hero p { font-size: 12.5px; color: var(--ink-2); margin-top: 4px; }

.p-auth-card { border: 2px solid var(--ink-stroke); box-shadow: var(--sticker-shadow), var(--elev-2); }
.p-in-wrap { position: relative; display: flex; align-items: center; }
.p-in-wrap > .ic { position: absolute; left: 12px; color: var(--ink-3); pointer-events: none; }
.p-in-wrap .c-input { padding-left: 38px; padding-right: 38px; }
.p-in-wrap.is-focused .c-input { border-color: var(--accent-600); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-500) 26%, transparent); }
.p-label-row { display: flex; align-items: center; gap: 6px; }
.p-label-row .c-field__label { flex: 1; }
.p-caps { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 6px; background: var(--color-warning-soft); color: var(--color-warning); }
.p-link { font-size: 11.5px; font-weight: 600; color: var(--accent-700); }
.p-eye { position: absolute; right: 12px; color: var(--ink-3); display: grid; place-items: center; }

.p-wheel-card {
  margin-top: 14px; padding: 14px; border-radius: 22px; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); box-shadow: var(--elev-2);
}
.p-wheel-card__head { margin-bottom: 10px; }
.p-wheel-card__head strong { font-size: 14.5px; color: var(--ink-1); }
.p-wheel {
  position: relative; display: grid; grid-template-columns: 1fr 1.2fr 1fr; gap: 4px;
  padding: 8px 6px; border-radius: 16px; background: var(--surface-sunken); border: 1px solid var(--border-subtle);
}
.p-wheel__hl {
  position: absolute; left: 8px; right: 8px; top: 50%; height: 34px; transform: translateY(-50%);
  border-radius: 10px; background: var(--accent-100); border: 1.5px solid var(--accent-600); pointer-events: none;
}
.p-wheel__col { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.p-wheel__col span { font-size: 13px; line-height: 24px; font-variant-numeric: tabular-nums; }
.p-wheel__col .dim { color: var(--ink-3); opacity: 0.55; }
.p-wheel__col .sel { color: var(--ink-1); font-weight: 800; font-size: 15px; }
.p-wheel-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; font-size: 12.5px; font-weight: 600; color: var(--ink-2); }

/* ── Page 10: Replies & Bottom Sheet ──────────────────────────── */
.p-overlay-bg { padding-bottom: 290px; }
.p-reply-src {
  display: flex; gap: 11px; padding: 10px; border-radius: 18px; background: var(--surface-paper);
  border: 1.5px solid var(--border-subtle); margin-bottom: 10px;
}
.p-reply-src img { width: 64px; height: 64px; border-radius: 12px; object-fit: cover; flex: none; }
.p-reply-src strong { display: block; font-size: 13.5px; color: var(--ink-1); margin: 2px 0; }
.p-reply-src span { display: block; font-size: 11px; color: var(--ink-3); }

.p-reply-list { display: flex; flex-direction: column; gap: 7px; margin-bottom: 12px; }
.p-rbub {
  max-width: 86%; padding: 9px 12px; border-radius: 16px; background: var(--surface-paper);
  border: 1px solid var(--border-subtle);
}
.p-rbub strong { display: block; font-size: 11px; color: var(--ink-3); margin-bottom: 2px; }
.p-rbub p { font-size: 13px; color: var(--ink-1); }
.p-rbub.is-own { align-self: flex-end; background: var(--accent-600); color: var(--accent-on-solid); border-color: transparent; }
.p-rbub.is-own strong, .p-rbub.is-own p { color: var(--accent-on-solid); }

.p-tokens-mini {
  padding: 12px; border-radius: 18px; background: var(--surface-paper);
  border: 1px solid var(--border-subtle); display: flex; flex-direction: column; gap: 9px;
}
.p-badges-row, .p-btns-row { display: flex; flex-wrap: wrap; gap: 6px; }
.p-toast-sample {
  display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 14px;
  background: var(--surface-elevated); border: 1px solid var(--border-strong);
  font-size: 12px; font-weight: 600; color: var(--ink-1);
}
.p-toast-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--color-success); }

.p-scrim { position: absolute; inset: 0; background: var(--overlay-scrim); z-index: 14; pointer-events: none; }
.p-sheet {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 16;
  padding: 10px 16px 20px; border-radius: 28px 28px 0 0;
  background: var(--glass-sheet-bg); backdrop-filter: var(--glass-blur); -webkit-backdrop-filter: var(--glass-blur);
  border-top: 1px solid var(--glass-nav-border); box-shadow: 0 -14px 40px rgba(0, 0, 0, 0.45);
}
.p-sheet__grab { display: block; width: 42px; height: 4px; border-radius: 999px; background: var(--border-strong); margin: 0 auto 12px; }
.p-sheet__reacts {
  display: flex; justify-content: space-around; padding: 8px; border-radius: 999px;
  background: var(--surface-elevated); border: 2px solid var(--ink-stroke);
  box-shadow: var(--sticker-shadow); margin-bottom: 10px;
}
.p-sheet__reacts button {
  width: 36px; height: 36px; border-radius: 50%; border: 0; background: transparent; font-size: 19px; cursor: pointer;
}
.p-sheet__reacts button.is-on { background: var(--accent-100); }
.p-sheet__row {
  display: flex; align-items: center; gap: 11px; padding: 11px 6px; font-size: 13.5px; font-weight: 600; color: var(--ink-1);
}
.p-sheet__row + .p-sheet__row { border-top: 1px solid var(--border-subtle); }
.p-sheet__row.is-del { color: var(--color-danger); }
`;
