const ALLOWED_EXACT_HOSTS = new Set(['momo.vn', 'momoapp.vn', 'momo.onelink.me', 'mservice.io']);
const ALLOWED_SUFFIXES = ['.momo.vn', '.momoapp.vn', '.mservice.io'];
const MAX_MOMO_URL_LENGTH = 500;

const HTTP_URL_RE = /https?:\/\/[^\s<>'")]+/i;
const BARE_MOMO_URL_RE =
  /\b((?:[a-z0-9-]+\.)?(?:momo\.vn|momoapp\.vn|momo\.onelink\.me|mservice\.io)\/[^\s<>'")]+)/i;

const INVALID_MOMO_LINK_ERROR =
  'Link không thuộc hệ thống MoMo hợp lệ (hỗ trợ me.momo.vn, link.momo.vn, fund.momo.vn, nhantien.momo.vn, momo.vn...)';

function stripTrailingPunctuation(raw: string): string {
  return raw.replace(/[.,;:!?)\]}]+$/g, '');
}

export function isAllowedMomoHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!host) return false;
  if (ALLOWED_EXACT_HOSTS.has(host)) return true;
  return ALLOWED_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function normalizeMomoShareUrl(
  raw: string | null | undefined,
): { url: string | null; error?: string } {
  const text = (raw ?? '').trim();
  if (!text) return { url: null };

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
    return { url: null, error: INVALID_MOMO_LINK_ERROR };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { url: null, error: INVALID_MOMO_LINK_ERROR };
  }

  if (parsed.username || parsed.password) {
    return { url: null, error: INVALID_MOMO_LINK_ERROR };
  }

  if (!isAllowedMomoHost(parsed.hostname)) {
    return { url: null, error: INVALID_MOMO_LINK_ERROR };
  }

  parsed.protocol = 'https:';
  const normalized = parsed.href;
  if (normalized.length > MAX_MOMO_URL_LENGTH) {
    return { url: null, error: 'Đường dẫn MoMo quá dài (tối đa 500 ký tự)' };
  }

  return { url: normalized };
}
