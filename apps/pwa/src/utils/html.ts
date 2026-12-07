// ── HTML & URL Sanitization Utilities ─────────────────────────────────────────

/**
 * Escape user-supplied text before inserting it into innerHTML.
 * Prevents XSS when rendering data from the API or user input.
 */
export function escapeHtml(value: string | undefined | null): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Allow only safe navigation/media URL schemes (`https:`, `http:`, relative `/`, or optionally `blob:`).
 * Rejects `javascript:`, `data:`, protocol-relative `//`, and malformed URLs.
 */
export function sanitizeUrl(
  raw: string | undefined | null,
  options: { allowBlob?: boolean; requireHttps?: boolean } = {},
): string {
  const value = (raw ?? '').trim();
  if (!value) return '';

  if (value.startsWith('/') && !value.startsWith('//')) {
    return options.requireHttps ? '' : value;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return parsed.href;
    if (!options.requireHttps && parsed.protocol === 'http:') return parsed.href;
    if (options.allowBlob && parsed.protocol === 'blob:') return parsed.href;
  } catch {
    return '';
  }
  return '';
}

/** Formats a validated URL for safe placement inside CSS `url("...")`. */
export function sanitizeCssUrl(raw: string | undefined | null): string {
  const safe = sanitizeUrl(raw);
  if (!safe) return '';
  return safe.replace(/['"()\\\r\n]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Restricts user/API-supplied color tokens to hex values so they cannot break out of CSS attributes. */
export function sanitizeCssColor(value: string | undefined | null, fallback = '#ff5f8f'): string {
  const trimmed = (value ?? '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : fallback;
}
