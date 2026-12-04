/* global console */
// Sinh 5 HTML demo Dark Mode chi tiết (10 pages/demo) + trang index so sánh.
// Chạy: node design/darkmode-demos/build-demos.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCENT_PRESETS, CURRENT_DARK, DARK_THEMES } from './themes.mjs';
import { ICON_SPRITE, loadVnAssets, PHOTOS } from './assets.mjs';
import { buildAllScreens } from './screens.mjs';
import { FONT_FACES_CSS, SHARED_DEMO_CSS, themeTokenCss } from './styles.mjs';

const OUT = dirname(fileURLToPath(import.meta.url));

function hexToRgb(hex) {
  const clean = hex.replace('#', '').trim();
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relLum(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relLum(hexA);
  const l2 = relLum(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function fmtRatio(ratio) {
  return `${ratio.toFixed(2)}:1`;
}

function buildDemoInteractiveScript() {
  const presetsJson = JSON.stringify(ACCENT_PRESETS);
  return `<script>
(() => {
  const PRESETS = ${presetsJson};
  const root = document.documentElement;
  const body = document.body;

  // 1. Toggle Compare with Current Dark Mode (#07080D / #262A3A)
  const cmpBtn = document.getElementById('btn-compare-current');
  const exitCmpBtn = document.getElementById('btn-exit-compare');
  const setComparing = (on) => {
    body.classList.toggle('is-comparing-current', on);
    if (cmpBtn) {
      cmpBtn.classList.toggle('is-active', on);
      cmpBtn.setAttribute('aria-pressed', String(on));
      cmpBtn.textContent = on ? 'Đang xem: Nền cũ (#07080D)' : 'So sánh nền cũ';
    }
  };
  cmpBtn?.addEventListener('click', () => setComparing(!body.classList.contains('is-comparing-current')));
  exitCmpBtn?.addEventListener('click', () => setComparing(false));

  // 2. Toggle Expand Full Height vs 390x844 Phone Frame
  const expBtn = document.getElementById('btn-expand-phones');
  expBtn?.addEventListener('click', () => {
    const next = !body.classList.contains('is-expanded');
    body.classList.toggle('is-expanded', next);
    expBtn.classList.toggle('is-active', next);
    expBtn.textContent = next ? 'Thu gọn 390×844' : 'Mở rộng full trang';
  });

  // 3. Live 8-Accent Switcher
  document.querySelectorAll('[data-accent-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-accent-pick');
      const preset = PRESETS.find((p) => p.id === id);
      if (!preset) return;
      root.style.setProperty('--accent-500', preset.a500);
      root.style.setProperty('--accent-600', preset.a600);
      root.style.setProperty('--accent-700', preset.a700);
      root.style.setProperty('--accent-on-solid', preset.onSolid);
      document.querySelectorAll('[data-accent-pick]').forEach((b) => b.classList.toggle('is-on', b === btn));
    });
  });

  // 4. Screen Group Filter (All / Core 5 / Extended 5)
  document.querySelectorAll('[data-filter-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const grp = btn.getAttribute('data-filter-group');
      document.querySelectorAll('[data-filter-group]').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.querySelectorAll('.screen-card').forEach((card) => {
        card.hidden = grp !== 'all' && card.getAttribute('data-group') !== grp;
      });
    });
  });

  // 5. Interactive Controls inside Phones (Heart Switch, Segmented, Fan Deck, Reactions, Download Pill)
  document.querySelectorAll('[data-toggle-switch]').forEach((sw) => {
    sw.addEventListener('click', () => {
      sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
    });
  });

  document.querySelectorAll('[data-seg-group]').forEach((grp) => {
    grp.querySelectorAll('.c-seg__btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        grp.querySelectorAll('.c-seg__btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });
  });

  document.querySelectorAll('[data-fan-card]').forEach((card) => {
    card.addEventListener('click', () => {
      const hand = card.closest('.p-fan-hand');
      hand?.querySelectorAll('[data-fan-card]').forEach((c) => c.classList.toggle('is-lifted', c === card));
      const title = card.querySelector('b')?.textContent || '';
      const confirmBtn = card.closest('.p-fan-stage')?.querySelector('.p-fan-confirm .c-btn');
      if (confirmBtn && title) confirmBtn.textContent = 'Xác nhận chọn "' + title + '"';
    });
  });

  document.querySelectorAll('[data-react-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const span = chip.querySelector('span');
      const on = chip.classList.toggle('is-mine');
      if (span) span.textContent = String(Math.max(1, Number(span.textContent || '1') + (on ? 1 : -1)));
    });
  });

  document.querySelectorAll('[data-dl-demo]').forEach((pill) => {
    pill.addEventListener('click', () => {
      const title = pill.querySelector('.c-dl-pill__title');
      if (!title || pill.classList.contains('is-done')) return;
      const orig = title.textContent;
      pill.classList.add('is-done');
      title.textContent = 'Đã tải xong ✓';
      window.setTimeout(() => {
        pill.classList.remove('is-done');
        title.textContent = orig;
      }, 2200);
    });
  });
})();
</script>`;
}

function buildThemeDemoHtml(theme, screens) {
  const t = theme.tokens;
  const rInk1 = contrastRatio(t.ink1, t.surfacePaper);
  const rInk2 = contrastRatio(t.ink2, t.surfacePaper);
  const rInk3 = contrastRatio(t.ink3, t.surfacePaper);
  const rAccent = contrastRatio(t.accent700, t.surfacePaper);
  const rGold = contrastRatio(t.goldInk, t.goldBg);
  const rStroke = contrastRatio(t.inkStroke, t.bgCanvas);

  const navLinks = [
    '<a class="demo-pill-link" href="index.html">← So sánh 5 mẫu</a>',
    ...DARK_THEMES.map(
      (d) => `<a class="demo-pill-link${d.id === theme.id ? ' is-current' : ''}" href="${d.file}">${d.num}. ${d.name}</a>`,
    ),
  ].join('');

  const accentDots = ACCENT_PRESETS.map(
    (p, idx) =>
      `<button type="button" class="demo-acc-dot${idx === 0 ? ' is-on' : ''}" data-accent-pick="${p.id}" style="background:${p.a500}" title="Thử màu nhấn: ${p.label}" aria-label="Màu nhấn ${p.label}"></button>`,
  ).join('');

  const tocLinks = screens
    .map((s) => `<a class="toc-chip" href="#screen-${s.id}">${s.title}</a>`)
    .join('');

  const screenCards = screens
    .map(
      (s) => `<article class="screen-card" id="screen-${s.id}" data-group="${s.group}">
        <div class="screen-meta">
          <div class="screen-meta__top">
            <h2>${s.title}</h2>
            <code>${s.route}</code>
          </div>
          <p>${s.desc}</p>
        </div>
        ${s.html}
      </article>`,
    )
    .join('\n');

  const ladder = [
    { label: '1. Canvas', hex: t.bgCanvas },
    { label: '2. Sunken', hex: t.surfaceSunken },
    { label: '3. Subtle', hex: t.surfaceSubtle },
    { label: '4. Paper', hex: t.surfacePaper },
    { label: '5. Elevated', hex: t.surfaceElevated },
  ]
    .map(
      (sw) => `<div class="swatch-card" style="background:${sw.hex}">
        <b>${sw.label}</b>
        <code>${sw.hex}</code>
      </div>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Demo ${theme.num}: ${theme.name} (${theme.viName}) — Check IN Love Dark Mode</title>
<style>
${FONT_FACES_CSS}
${themeTokenCss(':root', t)}
${themeTokenCss('body.is-comparing-current', CURRENT_DARK.tokens)}
${SHARED_DEMO_CSS}
</style>
</head>
<body>
${ICON_SPRITE}

<div class="demo-topbar">
  <div class="demo-topbar__inner">
    <a class="demo-brand" href="index.html">
      <span class="demo-brand__dot">${theme.num}</span>
      <span class="demo-brand__text">
        <strong>${theme.name} · ${theme.viName}</strong>
        <span>Check IN Love · 10 Pages Dark Mode Demo</span>
      </span>
    </a>

    <nav class="demo-nav-links" aria-label="Chuyển đổi 5 demo">${navLinks}</nav>

    <div class="demo-controls">
      <div class="demo-accents" title="Đổi thử 8 màu nhấn trên nền tối này">${accentDots}</div>
      <button type="button" class="demo-ctrl-btn" id="btn-compare-current" aria-pressed="false">So sánh nền cũ</button>
      <button type="button" class="demo-ctrl-btn" id="btn-expand-phones">Mở rộng full trang</button>
    </div>
  </div>
</div>

<section class="demo-header">
  <div class="demo-hero-card">
    <div>
      <span class="demo-hero-kicker">Dark Mode Option 0${theme.num} / 05 · ${theme.mood}</span>
      <h1 class="demo-hero-title">${theme.name} — <em>${theme.viName}</em></h1>
      <p class="demo-hero-sub">${theme.tagline}</p>
      <div class="demo-hero-tags">
        <span class="demo-tag is-gold">Đề xuất cho: ${theme.bestFor}</span>
        <span class="demo-tag">Viền Sticker: ${t.inkStroke}</span>
        <span class="demo-tag">Chữ chính: ${t.ink1}</span>
      </div>
      <div class="demo-compare-banner">
        <span>Đang bật chế độ ĐỐI CHIẾU nền tối hiện tại (#07080D canvas / #262A3A card) trên cả 10 trang.</span>
        <button type="button" class="demo-ctrl-btn" id="btn-exit-compare">Quay lại ${theme.name}</button>
      </div>
    </div>

    <div class="palette-box">
      <div class="palette-ladder">${ladder}</div>
      <div class="wcag-grid">
        <div class="wcag-pill"><strong>${fmtRatio(rInk1)}</strong><span>Chữ chính / Paper (AAA)</span></div>
        <div class="wcag-pill"><strong>${fmtRatio(rInk2)}</strong><span>Chữ phụ / Paper (AAA)</span></div>
        <div class="wcag-pill"><strong>${fmtRatio(rInk3)}</strong><span>Chữ mờ / Paper (AA ≥ 4.5)</span></div>
        <div class="wcag-pill"><strong>${fmtRatio(rAccent)}</strong><span>Accent Ink / Paper (AA)</span></div>
        <div class="wcag-pill"><strong>${fmtRatio(rGold)}</strong><span>Gold Chip / Badge (AAA)</span></div>
        <div class="wcag-pill"><strong>${fmtRatio(rStroke)}</strong><span>Sticker Border / Canvas</span></div>
      </div>
    </div>
  </div>
</section>

<div class="demo-toc" role="navigation" aria-label="Lọc và đi nhanh đến từng trang">
  <button type="button" class="toc-chip is-active" data-filter-group="all">Tất cả 10 trang</button>
  <button type="button" class="toc-chip" data-filter-group="core">5 trang chính</button>
  <button type="button" class="toc-chip" data-filter-group="extended">5 trang mở rộng</button>
  <span style="width:1px;height:18px;background:var(--border-strong);margin:0 4px"></span>
  ${tocLinks}
</div>

<main class="screens-grid">
${screenCards}
</main>

${buildDemoInteractiveScript()}
</body>
</html>`;
}

function buildIndexHubHtml() {
  const allThemes = [CURRENT_DARK, ...DARK_THEMES];

  const cardsHtml = allThemes
    .map((th) => {
      const t = th.tokens;
      const isCurrent = th.id === 'current';
      const rInk3 = fmtRatio(contrastRatio(t.ink3, t.surfacePaper));
      const rInk1 = fmtRatio(contrastRatio(t.ink1, t.surfacePaper));
      const ladder = [t.bgCanvas, t.surfaceSunken, t.surfaceSubtle, t.surfacePaper, t.surfaceElevated]
        .map((c) => `<i style="background:${c}" title="${c}"></i>`)
        .join('');

      return `<article class="hub-card${isCurrent ? ' is-current-ref' : ''}" style="
        --c-canvas:${t.bgCanvas};--c-grad:${t.bgCanvasGradient};--c-sunken:${t.surfaceSunken};
        --c-subtle:${t.surfaceSubtle};--c-paper:${t.surfacePaper};--c-elev:${t.surfaceElevated};
        --c-ink1:${t.ink1};--c-ink2:${t.ink2};--c-ink3:${t.ink3};--c-border:${t.borderSubtle};
        --c-bstrong:${t.borderStrong};--c-stroke:${t.inkStroke};--c-sh:${t.stickerShadowColor};
        --c-gold-bg:${t.goldBg};--c-gold-ink:${t.goldInk};--c-nav:${t.glassNavBg};--c-them:${t.bubbleThemBg};
        --c-acc6:${t.accent600};--c-acc7:${t.accent700};
      ">
        <div class="hub-card__top">
          <div>
            <span class="hub-badge${isCurrent ? ' is-ref' : ''}">${isCurrent ? 'ĐANG DÙNG (V0.0.52)' : `DEMO 0${th.num}`}</span>
            <h2>${th.name}${th.viName ? ` · <em>${th.viName}</em>` : ''}</h2>
            <p class="hub-sub">${th.subtitle}</p>
          </div>
          ${th.file ? `<a class="hub-open" href="${th.file}">Mở 10 trang →</a>` : '<span class="hub-ref-pill">Đối chiếu</span>'}
        </div>

        <div class="hub-preview">
          <div class="mini-phone">
            <div class="mini-top">
              <span class="mini-streak">🔥 14 ngày</span>
              <span class="mini-days">428 ngày</span>
            </div>
            <div class="mini-hero">
              <div>
                <small>Không gian hai đứa</small>
                <strong>Ngày thứ <em>428</em></strong>
              </div>
              <span class="mini-cta">Check-in</span>
            </div>
            <div class="mini-polaroid">
              <img src="${PHOTOS.cafeSunset}" alt=""/>
              <div>
                <b>Chiều nay trời đẹp quá ☕✨</b>
                <span>Minh · 12 phút trước</span>
              </div>
            </div>
            <div class="mini-chat">
              <span class="mc-them">Tối nay đi ăn phở không?</span>
              <span class="mc-me">Đi liền anh ơi 🥹</span>
            </div>
            <div class="mini-nav">
              <i class="on"></i><i></i><b class="fab">+</b><i></i><i></i>
            </div>
          </div>

          <div class="hub-meta">
            <p class="hub-desc">${th.tagline}</p>
            <div class="hub-strip">${ladder}</div>
            <div class="hub-codes">
              <span>Canvas <code>${t.bgCanvas}</code></span>
              <span>Card <code>${t.surfacePaper}</code></span>
              <span>Elevated <code>${t.surfaceElevated}</code></span>
              <span>Stroke <code>${t.inkStroke}</code></span>
            </div>
            <div class="hub-wcag">
              <span>Chữ chính: <b>${rInk1}</b></span>
              <span>Chữ mờ: <b>${rInk3}</b></span>
              <span>Phong cách: <b>${th.mood}</b></span>
            </div>
          </div>
        </div>
      </article>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Check IN Love — 5 Demo Dark Mode Mới (10 Pages Chi Tiết)</title>
<style>
${FONT_FACES_CSS}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Be Vietnam Pro',system-ui,sans-serif;background:#0a0a0d;color:#f5f5f7;padding:28px 20px 64px;line-height:1.45}
.wrap{max-width:1380px;margin:0 auto}
.hero{margin-bottom:26px;padding:26px 28px;border-radius:26px;background:linear-gradient(135deg,#17151b,#1e1924);border:1px solid rgba(255,255,255,0.12)}
.hero span{font-size:11.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#ff94b8}
.hero h1{font-family:'Fraunces Variable',Georgia,serif;font-size:clamp(26px,3.2vw,38px);font-weight:600;margin:6px 0 8px}
.hero h1 em{font-style:italic;color:#ff94b8}
.hero p{color:#cfc9d6;max-width:78ch;font-size:14.5px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(560px,1fr));gap:20px}
@media(max-width:640px){.grid{grid-template-columns:1fr}}
.hub-card{border-radius:24px;padding:18px;background:var(--c-paper);border:1.5px solid var(--c-bstrong);box-shadow:0 18px 40px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:14px}
.hub-card.is-current-ref{border-style:dashed;opacity:.92}
.hub-card__top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.hub-badge{display:inline-block;font-size:10.5px;font-weight:800;letter-spacing:.06em;padding:3px 9px;border-radius:999px;background:var(--c-gold-bg);color:var(--c-gold-ink);margin-bottom:5px}
.hub-badge.is-ref{background:rgba(255,255,255,.12);color:#d8dce8}
.hub-card h2{font-family:'Fraunces Variable',Georgia,serif;font-size:21px;color:var(--c-ink1);line-height:1.2}
.hub-card h2 em{font-style:italic;color:var(--c-acc7)}
.hub-sub{font-size:12.5px;color:var(--c-ink3);margin-top:3px}
.hub-open{flex:none;text-decoration:none;padding:9px 15px;border-radius:999px;background:var(--c-acc6);color:#fff;font-size:12.5px;font-weight:700;white-space:nowrap}
.hub-open:hover{filter:brightness(1.1)}
.hub-ref-pill{flex:none;padding:7px 12px;border-radius:999px;background:var(--c-elev);color:var(--c-ink3);font-size:11.5px;font-weight:700}
.hub-preview{display:grid;grid-template-columns:228px 1fr;gap:16px;align-items:stretch}
@media(max-width:560px){.hub-preview{grid-template-columns:1fr}}
.mini-phone{border-radius:22px;padding:11px;background:var(--c-grad);border:1.5px solid var(--c-bstrong);display:flex;flex-direction:column;gap:8px}
.mini-top{display:flex;justify-content:space-between;align-items:center}
.mini-streak{font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--c-gold-bg);color:var(--c-gold-ink);border:1.5px solid var(--c-stroke)}
.mini-days{font-size:10px;color:var(--c-ink2);font-style:italic}
.mini-hero{padding:9px;border-radius:14px;background:var(--c-paper);border:1px solid var(--c-border);display:flex;justify-content:space-between;align-items:center}
.mini-hero small{display:block;font-size:8.5px;text-transform:uppercase;color:var(--c-acc7);font-weight:700}
.mini-hero strong{font-family:'Fraunces Variable',Georgia,serif;font-size:15px;color:var(--c-ink1)}
.mini-hero em{color:var(--c-acc7);font-style:italic}
.mini-cta{padding:4px 9px;border-radius:999px;background:var(--c-acc6);color:#fff;font-size:9.5px;font-weight:700}
.mini-polaroid{display:flex;gap:8px;padding:7px;border-radius:14px;background:var(--c-paper);border:1.5px solid var(--c-stroke);box-shadow:2px 2px 0 var(--c-sh);align-items:center}
.mini-polaroid img{width:46px;height:46px;border-radius:9px;object-fit:cover;flex:none}
.mini-polaroid b{display:block;font-size:10.5px;color:var(--c-ink1);line-height:1.25}
.mini-polaroid span{display:block;font-size:9px;color:var(--c-ink3);margin-top:2px}
.mini-chat{display:flex;flex-direction:column;gap:5px}
.mc-them{align-self:flex-start;padding:5px 9px;border-radius:12px 12px 12px 4px;background:var(--c-them);color:var(--c-ink1);border:1.5px solid var(--c-stroke);font-size:10px}
.mc-me{align-self:flex-end;padding:5px 9px;border-radius:12px 12px 4px 12px;background:var(--c-acc6);color:#fff;border:1.5px solid var(--c-stroke);font-size:10px}
.mini-nav{margin-top:auto;display:grid;grid-template-columns:1fr 1fr 28px 1fr 1fr;align-items:center;padding:5px 8px;border-radius:14px;background:var(--c-nav);border:1px solid var(--c-border)}
.mini-nav i{height:6px;width:18px;border-radius:99px;background:var(--c-ink3);opacity:.45;margin:0 auto;display:block}
.mini-nav i.on{background:var(--c-acc7);opacity:1}
.mini-nav .fab{width:24px;height:24px;border-radius:50%;background:var(--c-acc6);color:#fff;display:grid;place-items:center;font-size:14px;margin:0 auto}
.hub-meta{display:flex;flex-direction:column;justify-content:space-between;gap:10px}
.hub-desc{font-size:12.5px;color:var(--c-ink2);line-height:1.48}
.hub-strip{display:grid;grid-template-columns:repeat(5,1fr);height:32px;border-radius:11px;overflow:hidden;border:1px solid var(--c-bstrong)}
.hub-codes{display:flex;flex-wrap:wrap;gap:6px}
.hub-codes span{font-size:11px;color:var(--c-ink3);padding:3px 8px;border-radius:8px;background:var(--c-subtle);border:1px solid var(--c-border)}
.hub-codes code{color:var(--c-ink1);font-family:ui-monospace,Consolas,monospace;font-weight:700;margin-left:3px}
.hub-wcag{display:flex;flex-wrap:wrap;gap:10px;font-size:11.5px;color:var(--c-ink3)}
.hub-wcag b{color:#4ade80}
</style>
</head>
<body>
<div class="wrap">
  <header class="hero">
    <span>Check IN Love · Dark Mode Exploration</span>
    <h1>5 Phương án Nền Tối Mới — <em>Chi tiết đủ 10 Pages</em></h1>
    <p>Mỗi bản demo bên dưới dựng đầy đủ cả 10 màn hình thực tế của Check IN Love (Home, Kỷ niệm &amp; Album, Check-in, Tin nhắn MIX, Hành trình yêu, Hộp bất ngờ, Hộp thiệp bí mật, Hồ sơ, Đăng nhập/Date Wheel, Phản hồi &amp; Bottom Sheet). Bên trong từng demo đều có nút <strong>So sánh nền cũ (#07080D)</strong> và bộ đổi <strong>8 màu nhấn</strong> trực tiếp để bạn thẩm định kỹ trước khi chốt triển khai.</p>
  </header>

  <main class="grid">
    ${cardsHtml}
  </main>
</div>
</body>
</html>`;
}

function main() {
  const vn = loadVnAssets();
  const screens = buildAllScreens(vn);

  for (const theme of DARK_THEMES) {
    const html = buildThemeDemoHtml(theme, screens);
    writeFileSync(join(OUT, theme.file), html, 'utf8');
    const r1 = fmtRatio(contrastRatio(theme.tokens.ink1, theme.tokens.surfacePaper));
    const r3 = fmtRatio(contrastRatio(theme.tokens.ink3, theme.tokens.surfacePaper));
    const ra = fmtRatio(contrastRatio(theme.tokens.accent700, theme.tokens.surfacePaper));
    console.log(
      `[OK] ${theme.file} | Canvas ${theme.tokens.bgCanvas} -> Paper ${theme.tokens.surfacePaper} | Ink1 ${r1} | Ink3 ${r3} | Accent ${ra}`,
    );
  }

  writeFileSync(join(OUT, 'index.html'), buildIndexHubHtml(), 'utf8');
  console.log('[OK] index.html (Comparison Hub + 5 Dark Mode Demos)');
}

main();
