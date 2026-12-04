const FOOTER_CLASS = 'profile-copyright';
const STYLE_ID = 'profile-copyright-styles';

let initialized = false;
let frame: number | null = null;

function installStyles(): void {
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .${FOOTER_CLASS} {
      width: 100%;
      margin-top: 40px;
      padding-bottom: 4px;
      color: var(--text-tertiary, var(--text-secondary));
      font-family: "Inter", system-ui, sans-serif;
      font-size: 12px;
      line-height: 1.6;
      text-align: center;
      opacity: 0.7;
    }

    .${FOOTER_CLASS} .footer-brand {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
    }

    .${FOOTER_CLASS} .footer-signature {
      font-weight: 700;
    }

    .${FOOTER_CLASS} .footer-contact-label {
      margin-top: 5px;
      font-size: 12px;
      font-weight: 650;
      line-height: 1.3;
    }

    .${FOOTER_CLASS} .footer-contact-arrow {
      display: block;
      width: 18px;
      height: 18px;
      margin: 0 auto 4px;
      color: var(--accent-600, currentColor);
      animation: footer-arrow-bob 1.8s ease-in-out infinite;
    }

    .${FOOTER_CLASS} .footer-email {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 44px;
      padding: 6px 16px;
      border-radius: 999px;
      color: var(--ink-1, inherit);
      background: color-mix(in srgb, var(--accent-500, #ff3b7f) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--accent-500, #ff3b7f) 24%, transparent);
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: clamp(14px, 2.8vw, 16px);
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.3;
      text-decoration: none;
      text-wrap: nowrap;
      overflow: hidden;
      transition:
        transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1),
        background-color 220ms ease,
        border-color 220ms ease,
        color 220ms ease,
        box-shadow 220ms ease;
    }

    .${FOOTER_CLASS} .footer-email::after {
      content: '';
      position: absolute;
      left: 16px;
      right: 16px;
      bottom: 6px;
      height: 2px;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--accent-500, #ff3b7f), var(--gold-bg, #ffeaa7));
      transform: scaleX(0);
      transform-origin: left center;
      transition: transform 280ms cubic-bezier(0.2, 0, 0, 1);
    }

    .${FOOTER_CLASS} .footer-email:hover,
    .${FOOTER_CLASS} .footer-email:focus-visible {
      color: var(--accent-700, var(--accent-600));
      border-color: var(--accent-500, #ff3b7f);
      background: color-mix(in srgb, var(--accent-500, #ff3b7f) 16%, transparent);
      transform: translateY(-2px);
      box-shadow: 0 8px 18px -10px color-mix(in srgb, var(--accent-500, #ff3b7f) 65%, transparent);
      outline: none;
    }

    .${FOOTER_CLASS} .footer-email:hover::after,
    .${FOOTER_CLASS} .footer-email:focus-visible::after {
      transform: scaleX(1);
    }

    .${FOOTER_CLASS} .footer-email:active {
      transform: scale(0.97);
    }

    .${FOOTER_CLASS} .footer-email-icon {
      width: 17px;
      height: 17px;
      flex-shrink: 0;
      color: var(--accent-600, currentColor);
      transition: transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
    }

    .${FOOTER_CLASS} .footer-email:hover .footer-email-icon,
    .${FOOTER_CLASS} .footer-email:focus-visible .footer-email-icon {
      transform: translateY(-1px) rotate(-8deg) scale(1.1);
    }

    @keyframes footer-arrow-bob {
      0%, 100% { transform: translateY(0); opacity: 0.7; }
      50% { transform: translateY(4px); opacity: 1; }
    }

    [data-reduced-motion='on'] .${FOOTER_CLASS} .footer-contact-arrow,
    [data-reduced-motion='on'] .${FOOTER_CLASS} .footer-email,
    [data-reduced-motion='on'] .${FOOTER_CLASS} .footer-email::after,
    [data-reduced-motion='on'] .${FOOTER_CLASS} .footer-email-icon {
      animation: none;
      transition-duration: 0.01ms;
    }
  `;
  document.head.appendChild(style);
}

function createFooter(): HTMLElement {
  const footer = document.createElement('footer');
  footer.className = `${FOOTER_CLASS} footer site-footer`;
  footer.setAttribute('aria-label', 'Thông tin bản quyền và liên hệ');
  footer.innerHTML = `
    <div class="footer-brand">
      <span>© 2026 • Made by</span>
      <span class="footer-signature">aiThs</span>
    </div>
    <div class="footer-contact-label">Contact for work</div>
    <svg class="footer-contact-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
    <a
      class="footer-email"
      href="mailto:support@aiths.cloud?subject=Check%20IN%20Love%20%E2%80%94%20H%E1%BB%97%20tr%E1%BB%A3"
      aria-label="Gửi email tới support@aiths.cloud"
    >
      <svg class="footer-email-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <path d="m3.5 7 8.5 6 8.5-6" />
      </svg>
      <span>support@aiths.cloud</span>
    </a>
  `;
  return footer;
}

function ensureFooter(): void {
  installStyles();
  const page = document.querySelector<HTMLElement>('.profile-page');
  if (!page || page.querySelector(`:scope > .${FOOTER_CLASS}`)) return;
  page.appendChild(createFooter());
}

function scheduleFooter(): void {
  if (frame !== null) return;
  frame = window.requestAnimationFrame(() => {
    frame = null;
    ensureFooter();
  });
}

export function initProfileCopyright(): void {
  if (initialized) return;
  initialized = true;

  const observer = new MutationObserver((mutations) => {
    const profileChanged = mutations.some((mutation) =>
      Array.from(mutation.addedNodes).some((node) =>
        node instanceof Element
        && (node.matches('.profile-page') || Boolean(node.querySelector('.profile-page'))),
      ),
    );
    if (profileChanged) scheduleFooter();
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
  scheduleFooter();
}
