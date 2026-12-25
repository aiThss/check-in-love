export const PENDING_MOMO_STORAGE_KEY = 'lovecheck_ui_v2_piggy_pending_momo';
const PENDING_MOMO_MAX_AGE_MS = 30 * 60 * 1000;
const MAX_MOMO_URL_LENGTH = 500;

const ALLOWED_EXACT_HOSTS = new Set(['momo.vn', 'momoapp.vn', 'momo.onelink.me', 'mservice.io']);
const ALLOWED_SUFFIXES = ['.momo.vn', '.momoapp.vn', '.mservice.io'];

const HTTP_URL_RE = /https?:\/\/[^\s<>'")]+/i;
const BARE_MOMO_URL_RE =
  /\b((?:[a-z0-9-]+\.)?(?:momo\.vn|momoapp\.vn|momo\.onelink\.me|mservice\.io)\/[^\s<>'")]+)/i;

const INVALID_MOMO_LINK_ERROR =
  'Link không thuộc hệ thống MoMo hợp lệ (hỗ trợ me.momo.vn, link.momo.vn, fund.momo.vn, nhantien.momo.vn, momo.vn...)';

export type MomoLinkKind = 'group-fund' | 'transfer' | 'profile' | 'share-link';

export type MomoParseResult =
  | {
      ok: true;
      url: string;
      host: string;
      kind: MomoLinkKind;
      kindLabel: string;
      suggestedTitle: string | null;
    }
  | {
      ok: false;
      empty: boolean;
      error: string | null;
    };

export interface PendingMomoTransfer {
  jarId: string;
  jarTitle: string;
  amount: number;
  contributor: 'me' | 'partner';
  note: string | null;
  momoUrl: string;
  openedAt: number;
}

function stripTrailingPunctuation(raw: string): string {
  return raw.replace(/[.,;:!?)\]}]+$/g, '');
}

export function isAllowedMomoHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!host) return false;
  if (ALLOWED_EXACT_HOSTS.has(host)) return true;
  return ALLOWED_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function detectMomoKind(host: string, pathname: string): { kind: MomoLinkKind; kindLabel: string } {
  const h = host.toLowerCase();
  const p = pathname.toLowerCase();
  if (h === 'fund.momo.vn' || /(?:quy|fund|group)/.test(p)) {
    return { kind: 'group-fund', kindLabel: 'Quỹ nhóm MoMo' };
  }
  if (h === 'nhantien.momo.vn') {
    return { kind: 'transfer', kindLabel: 'Nhận tiền MoMo' };
  }
  if (h === 'me.momo.vn') {
    return { kind: 'profile', kindLabel: 'Ví MoMo' };
  }
  return { kind: 'share-link', kindLabel: 'Link Quỹ MoMo' };
}

function extractSuggestedTitle(text: string): string | null {
  const quoted = text.match(/["“]([^"”]{2,80})["”]/);
  if (quoted?.[1]) {
    const cleaned = quoted[1].trim().replace(/\s+/g, ' ');
    if (cleaned.length >= 2) return cleaned.slice(0, 80);
  }

  const withoutUrl = text
    .replace(HTTP_URL_RE, ' ')
    .replace(BARE_MOMO_URL_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const fundPhrase = withoutUrl.match(
    /(?:quỹ\s+nhóm|quỹ\s+chung|quỹ)\s*[:-]?\s*([^.,;\n]+?)(?:\s+(?:trên|qua|tại|ở)\s+momo\b|\s*[-–|].*|$)/i,
  );
  if (fundPhrase?.[1]) {
    const cleaned = fundPhrase[1].trim().replace(/^["“'']|["”'']$/g, '').trim();
    if (cleaned.length >= 2 && cleaned.toLowerCase() !== 'momo') {
      return cleaned.slice(0, 80);
    }
  }
  return null;
}

export function parseMomoShareInput(raw: string | null | undefined): MomoParseResult {
  const text = (raw ?? '').trim();
  if (!text) {
    return { ok: false, empty: true, error: null };
  }

  const httpMatch = text.match(HTTP_URL_RE);
  const bareMatch = !httpMatch ? text.match(BARE_MOMO_URL_RE) : null;
  const candidate = httpMatch
    ? stripTrailingPunctuation(httpMatch[0])
    : bareMatch
      ? `https://${stripTrailingPunctuation(bareMatch[1])}`
      : stripTrailingPunctuation(text);

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, empty: false, error: INVALID_MOMO_LINK_ERROR };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, empty: false, error: INVALID_MOMO_LINK_ERROR };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, empty: false, error: INVALID_MOMO_LINK_ERROR };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (!isAllowedMomoHost(host)) {
    return { ok: false, empty: false, error: INVALID_MOMO_LINK_ERROR };
  }

  parsed.protocol = 'https:';
  const normalizedUrl = parsed.href;
  if (normalizedUrl.length > MAX_MOMO_URL_LENGTH) {
    return { ok: false, empty: false, error: 'Đường dẫn MoMo quá dài (tối đa 500 ký tự)' };
  }

  const { kind, kindLabel } = detectMomoKind(host, parsed.pathname);
  return {
    ok: true,
    url: normalizedUrl,
    host,
    kind,
    kindLabel,
    suggestedTitle: extractSuggestedTitle(text),
  };
}

function isAndroidNativeWrapper(): boolean {
  const win = window as unknown as { LoveCheckAndroid?: unknown };
  return Boolean(win.LoveCheckAndroid) || /LoveCheckAndroidWrapper/i.test(navigator.userAgent);
}

/**
 * Safely opens a validated MoMo share link.
 * Inside Android WebView we omit target="_blank" so shouldOverrideUrlLoading
 * routes it straight to Intent.ACTION_VIEW (MoMo app) while keeping the PWA open.
 */
export function openExternalMomoLink(url: string): boolean {
  const parsed = parseMomoShareInput(url);
  if (!parsed.ok) return false;

  const anchor = document.createElement('a');
  anchor.href = parsed.url;
  anchor.rel = 'noopener noreferrer';
  if (!isAndroidNativeWrapper()) {
    anchor.target = '_blank';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return true;
}

export function savePendingMomoTransfer(transfer: PendingMomoTransfer): void {
  try {
    sessionStorage.setItem(PENDING_MOMO_STORAGE_KEY, JSON.stringify(transfer));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function readPendingMomoTransfer(): PendingMomoTransfer | null {
  try {
    const raw = sessionStorage.getItem(PENDING_MOMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingMomoTransfer>;
    if (
      !parsed ||
      typeof parsed.jarId !== 'string' ||
      typeof parsed.jarTitle !== 'string' ||
      typeof parsed.amount !== 'number' ||
      !Number.isFinite(parsed.amount) ||
      parsed.amount < 1000 ||
      typeof parsed.momoUrl !== 'string' ||
      typeof parsed.openedAt !== 'number'
    ) {
      sessionStorage.removeItem(PENDING_MOMO_STORAGE_KEY);
      return null;
    }
    if (Date.now() - parsed.openedAt > PENDING_MOMO_MAX_AGE_MS) {
      sessionStorage.removeItem(PENDING_MOMO_STORAGE_KEY);
      return null;
    }
    return {
      jarId: parsed.jarId,
      jarTitle: parsed.jarTitle,
      amount: parsed.amount,
      contributor: parsed.contributor === 'partner' ? 'partner' : 'me',
      note: typeof parsed.note === 'string' ? parsed.note : null,
      momoUrl: parsed.momoUrl,
      openedAt: parsed.openedAt,
    };
  } catch {
    return null;
  }
}

export function clearPendingMomoTransfer(): void {
  try {
    sessionStorage.removeItem(PENDING_MOMO_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
