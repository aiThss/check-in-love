import { Hono } from 'hono';
import { authenticate } from '../middleware/auth';
import {
  extractStorageKeyFromUrl,
  isAllowedStorageKey,
  verifySignedMediaParams,
  verifyUserOwnsStorageKey,
} from '../services/media-signing';
import type { HonoAppEnv } from '../types/hono';
import { AppError } from '../utils/errors';

export const mediaRoutes = new Hono<HonoAppEnv>();

function sanitizeFilename(rawName: string | undefined, fallbackKey: string): string {
  const extMatch = fallbackKey.match(/\.([a-z0-9]{2,5})$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const cleaned = (rawName ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  if (cleaned && /\.[a-z0-9]{2,5}$/i.test(cleaned)) return cleaned;
  if (cleaned) return `${cleaned}.${ext}`;
  return `check-in-love-${Date.now()}.${ext}`;
}

/**
 * Signed media stream for `<img>` tags & native viewers.
 * URL format: `/api/media/s/:exp/:sig/<storage-key>?sc=<scope>`
 */
mediaRoutes.get('/media/s/:exp/:sig/*', async (c) => {
  const config = c.get('config');
  const exp = c.req.param('exp') ?? '';
  const sig = c.req.param('sig') ?? '';
  const scope = c.req.query('sc') ?? '';

  const prefix = `/api/media/s/${exp}/${sig}/`;
  const rawKey = c.req.path.startsWith(prefix) ? c.req.path.slice(prefix.length) : '';
  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    throw new AppError('Đường dẫn tệp không hợp lệ', 400, 'INVALID_MEDIA_KEY');
  }

  const valid = await verifySignedMediaParams(exp, sig, key, scope, config);
  if (!valid) {
    return c.json(
      {
        error: 'Liên kết ảnh đã hết hạn hoặc không hợp lệ',
        message: 'Liên kết ảnh đã hết hạn hoặc không hợp lệ',
        code: 'INVALID_MEDIA_SIGNATURE',
      },
      403,
    );
  }

  if (!c.env?.STORAGE) {
    throw new AppError('Kho lưu trữ chưa sẵn sàng', 503, 'STORAGE_UNAVAILABLE');
  }

  const obj = await c.env.STORAGE.get(key);
  if (!obj) {
    return c.json({ error: 'Không tìm thấy ảnh', message: 'Không tìm thấy ảnh', code: 'NOT_FOUND' }, 404);
  }

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'image/jpeg');
  }
  headers.set('cache-control', 'private, max-age=1800');
  headers.set('etag', obj.httpEtag);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('cross-origin-resource-policy', 'cross-origin');
  headers.set('x-robots-tag', 'noindex, nofollow, noimageindex');

  return new Response(obj.body, { status: 200, headers });
});

/**
 * Authenticated forced download endpoint.
 * Requires Bearer JWT and verifies couple ownership in D1 before streaming R2 bytes
 * with `Content-Disposition: attachment` so browsers never navigate away to an image URL.
 */
mediaRoutes.get('/media/download', authenticate, async (c) => {
  const auth = c.get('user')!;
  const config = c.get('config');

  const rawTarget = c.req.query('key') || c.req.query('url') || '';
  const extracted = extractStorageKeyFromUrl(rawTarget, config);
  const key = extracted?.key ?? (isAllowedStorageKey(rawTarget.trim()) ? rawTarget.trim() : null);

  if (!key) {
    throw new AppError('Đường dẫn ảnh tải về không hợp lệ', 400, 'INVALID_MEDIA_KEY');
  }

  const allowed = await verifyUserOwnsStorageKey(c.env.DB, auth.id, auth.coupleId, key);
  if (!allowed) {
    throw new AppError('Bạn không có quyền tải tệp ảnh này', 403, 'FORBIDDEN');
  }

  if (!c.env?.STORAGE) {
    throw new AppError('Kho lưu trữ chưa sẵn sàng', 503, 'STORAGE_UNAVAILABLE');
  }

  const obj = await c.env.STORAGE.get(key);
  if (!obj) {
    throw new AppError('Không tìm thấy tệp ảnh trên máy chủ', 404, 'NOT_FOUND');
  }

  const filename = sanitizeFilename(c.req.query('filename'), key);
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/octet-stream');
  }
  headers.set('content-disposition', `attachment; filename="${filename}"`);
  headers.set('cache-control', 'private, no-store');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('x-robots-tag', 'noindex, nofollow, noimageindex');

  return new Response(obj.body, { status: 200, headers });
});
