import type { AppConfig } from '../config/env';
import { queryOne } from '../db/d1';
import { base64UrlEncode } from '../utils/crypto';

const ALLOWED_MEDIA_FOLDERS = [
  'checkins/',
  'avatars/',
  'messages/',
  'chat-backgrounds/',
  'occasion-cards/',
  'stickers/',
  'backgrounds/',
  'voice-messages/',
  'checkin-audios/',
] as const;

const LEGACY_YEAR_MONTH_PREFIX = /^\d{4}\/\d{2}\//;

const MEDIA_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const EXPIRY_BUCKET_SECONDS = 6 * 60 * 60; // 6-hour aligned expiry for high browser cache hit rate

const encoder = new TextEncoder();

export function isAllowedStorageKey(key: string): boolean {
  if (!key || key.length > 512) return false;
  if (key.includes('..') || key.includes('\\') || key.startsWith('/')) return false;
  return (
    ALLOWED_MEDIA_FOLDERS.some((prefix) => key.startsWith(prefix))
    || LEGACY_YEAR_MONTH_PREFIX.test(key)
  );
}

export function extractStorageKeyFromUrl(
  rawUrlOrKey: string | null | undefined,
  config: Pick<AppConfig, 'PUBLIC_BASE_URL' | 'R2_PUBLIC_URL'>,
): { key: string; isSticker: boolean } | null {
  if (!rawUrlOrKey || typeof rawUrlOrKey !== 'string') return null;
  const trimmed = rawUrlOrKey.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return null;

  let isSticker: boolean;
  let candidatePath: string;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }
    isSticker = parsed.searchParams.get('lc-media') === 'sticker';
    const r2Base = (config.R2_PUBLIC_URL ?? '').replace(/\/+$/, '');
    const publicBase = (config.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
    const originAndPath = `${parsed.origin}${parsed.pathname}`;

    if (r2Base && originAndPath.startsWith(`${r2Base}/`)) {
      candidatePath = originAndPath.slice(r2Base.length + 1);
    } else if (/^https?:\/\/pub-[a-z0-9]+\.r2\.dev\//i.test(originAndPath)) {
      candidatePath = parsed.pathname.replace(/^\/+/, '');
    } else if (parsed.pathname.startsWith('/uploads/')) {
      if (publicBase && !originAndPath.startsWith(`${publicBase}/`) && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
        return null;
      }
      candidatePath = parsed.pathname.slice('/uploads/'.length);
    } else if (parsed.pathname.startsWith('/api/media/s/')) {
      const rest = parsed.pathname.slice('/api/media/s/'.length);
      const parts = rest.split('/');
      if (parts.length < 3) return null;
      candidatePath = parts.slice(2).join('/');
    } else {
      return null;
    }
  } else if (trimmed.startsWith('/uploads/')) {
    const [pathPart, queryPart] = trimmed.split('?');
    isSticker = Boolean(queryPart && queryPart.includes('lc-media=sticker'));
    candidatePath = pathPart.slice('/uploads/'.length);
  } else if (trimmed.startsWith('/api/media/s/')) {
    const [pathPart, queryPart] = trimmed.split('?');
    isSticker = Boolean(queryPart && queryPart.includes('lc-media=sticker'));
    const rest = pathPart.slice('/api/media/s/'.length);
    const parts = rest.split('/');
    if (parts.length < 3) return null;
    candidatePath = parts.slice(2).join('/');
  } else {
    const [pathPart, queryPart] = trimmed.split('?');
    isSticker = Boolean(queryPart && queryPart.includes('lc-media=sticker'));
    candidatePath = pathPart.replace(/^\/+/, '');
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(candidatePath);
  } catch {
    decoded = candidatePath;
  }

  if (!isAllowedStorageKey(decoded)) return null;
  return { key: decoded, isSticker };
}

function getSigningSecret(config: Pick<AppConfig, 'JWT_SECRET'>): string {
  return config.JWT_SECRET || 'dev-media-signing-secret-fallback';
}

async function computeSignature(secret: string, scope: string, exp: number, key: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const payload = `media-v1:${scope}:${exp}:${key}`;
  const rawSig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(payload));
  // 24-byte (192-bit) truncated HMAC -> 32 URL-safe chars, cryptographically unforgeable
  return base64UrlEncode(new Uint8Array(rawSig).slice(0, 24));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function buildMediaScope(coupleId?: string | null, userId?: string | null): string {
  if (coupleId) return `c:${coupleId}`;
  if (userId) return `u:${userId}`;
  return 'anon';
}

export async function signMediaKey(
  key: string,
  scope: string,
  config: Pick<AppConfig, 'JWT_SECRET' | 'PUBLIC_BASE_URL'>,
  options?: { isSticker?: boolean; ttlSeconds?: number; nowSeconds?: number },
): Promise<string> {
  const nowSec = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? MEDIA_TTL_SECONDS;
  const rawExp = nowSec + ttl;
  // Bucket expiry upward so repeated loads within 30 minutes produce identical cacheable URLs
  const exp = options?.ttlSeconds
    ? rawExp
    : Math.ceil(rawExp / EXPIRY_BUCKET_SECONDS) * EXPIRY_BUCKET_SECONDS;

  const sig = await computeSignature(getSigningSecret(config), scope, exp, key);
  const encodedKey = key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  const params = new URLSearchParams({ sc: scope });
  if (options?.isSticker) {
    params.set('lc-media', 'sticker');
  }
  const base = (config.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  return `${base}/api/media/s/${exp}/${sig}/${encodedKey}?${params.toString()}`;
}

export async function signMediaUrl(
  rawUrlOrKey: string | null | undefined,
  scope: string,
  config: Pick<AppConfig, 'JWT_SECRET' | 'PUBLIC_BASE_URL' | 'R2_PUBLIC_URL'>,
): Promise<string | undefined> {
  if (!rawUrlOrKey) return undefined;
  const extracted = extractStorageKeyFromUrl(rawUrlOrKey, config);
  if (!extracted) return rawUrlOrKey;
  return signMediaKey(extracted.key, scope, config, { isSticker: extracted.isSticker });
}

export async function verifySignedMediaParams(
  expStr: string,
  sig: string,
  key: string,
  scope: string,
  config: Pick<AppConfig, 'JWT_SECRET'>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!expStr || !sig || !key || !scope) return false;
  if (!isAllowedStorageKey(key)) return false;

  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || exp <= nowSeconds) return false;

  const expected = await computeSignature(getSigningSecret(config), scope, exp, key);
  return constantTimeEqual(sig, expected);
}

/**
 * Recursively rewrites any private R2 / `/uploads/` URLs inside a JSON payload into
 * scoped HMAC-signed `/api/media/s/...` URLs. External URLs (Google avatars, CDNs) are untouched.
 */
export async function signMediaUrlsInValue<T>(
  value: T,
  scope: string,
  config: Pick<AppConfig, 'JWT_SECRET' | 'PUBLIC_BASE_URL' | 'R2_PUBLIC_URL'>,
  cache = new Map<string, string>(),
): Promise<T> {
  if (typeof value === 'string') {
    if (cache.has(value)) return cache.get(value) as T;
    const extracted = extractStorageKeyFromUrl(value, config);
    if (!extracted) return value;
    const signed = await signMediaKey(extracted.key, scope, config, { isSticker: extracted.isSticker });
    cache.set(value, signed);
    return signed as T;
  }

  if (Array.isArray(value)) {
    const out = await Promise.all(value.map((item) => signMediaUrlsInValue(item, scope, config, cache)));
    return out as T;
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const entries = await Promise.all(
      Object.entries(record).map(async ([k, v]) => [k, await signMediaUrlsInValue(v, scope, config, cache)] as const),
    );
    return Object.fromEntries(entries) as T;
  }

  return value;
}

/**
 * Verifies in D1 that the requested R2 storage key belongs to the authenticated user or their couple.
 * Used by the forced-download endpoint `/api/media/download`.
 */
export async function verifyUserOwnsStorageKey(
  db: D1Database,
  userId: string,
  coupleId: string | null | undefined,
  key: string,
): Promise<boolean> {
  if (!isAllowedStorageKey(key)) return false;
  const suffixLike = `%/${key}`;
  const stickerLike = `%/${key}?%`;

  if (coupleId) {
    const checkin = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM checkins
       WHERE couple_id = ? AND deleted_at IS NULL
         AND (storage_path = ? OR image_url LIKE ? OR image_url LIKE ?
              OR audio_storage_path = ? OR audio_url LIKE ?)
       LIMIT 1`,
      [coupleId, key, suffixLike, stickerLike, key, suffixLike],
    );
    if (checkin) return true;

    const msg = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL
         AND (storage_path = ? OR image_url LIKE ? OR image_url LIKE ?
              OR audio_storage_path = ? OR audio_url LIKE ?)
       LIMIT 1`,
      [coupleId, key, suffixLike, stickerLike, key, suffixLike],
    );
    if (msg) return true;

    const coupleBg = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM couples
       WHERE id = ? AND chat_background_json LIKE ?
       LIMIT 1`,
      [coupleId, `%${key}%`],
    );
    if (coupleBg) return true;

    try {
      const card = await queryOne<{ id: string }>(
        db,
        `SELECT id FROM occasion_cards
         WHERE couple_id = ?
           AND (foil_image_url LIKE ? OR background_image_url LIKE ?)
         LIMIT 1`,
        [coupleId, suffixLike, suffixLike],
      );
      if (card) return true;
    } catch {
      // occasion_cards table might not be migrated in minimal unit-test DBs
    }

    const memberAvatar = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM users
       WHERE couple_id = ?
         AND (avatar_url LIKE ? OR partner_avatar_url LIKE ?)
       LIMIT 1`,
      [coupleId, suffixLike, suffixLike],
    );
    if (memberAvatar) return true;
  }

  const selfAvatar = await queryOne<{ id: string }>(
    db,
    `SELECT id FROM users
     WHERE id = ?
       AND (avatar_url LIKE ? OR partner_avatar_url LIKE ?)
     LIMIT 1`,
    [userId, suffixLike, suffixLike],
  );
  return Boolean(selfAvatar);
}
