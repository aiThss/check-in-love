import { Hono } from 'hono';
import { authenticate } from '../middleware/auth';
import {
  extractStorageKeyFromUrl,
  isAllowedStorageKey,
  verifySignedMediaParams,
  verifyUserOwnsStorageKey,
} from '../services/media-signing';
import type { HonoAppEnv } from '../types/hono';
import { runInBackground } from '../utils/background';
import { AppError } from '../utils/errors';

export const mediaRoutes = new Hono<HonoAppEnv>();

const MEDIA_BROWSER_CACHE_CONTROL = 'private, max-age=21600, immutable';
const EDGE_CACHE_CONTROL = 'public, max-age=604800, immutable';

function getEdgeCache(): Cache | null {
  try {
    const g = globalThis as unknown as { caches?: { default?: Cache } };
    return g.caches?.default ?? null;
  } catch {
    return null;
  }
}

function buildEdgeCacheRequest(cacheKeyPath: string): Request {
  return new Request(`https://media-cache.couple.internal/${cacheKeyPath}`, { method: 'GET' });
}

function matchesIfNoneMatch(ifNoneMatch: string | undefined, etag: string | null): boolean {
  if (!ifNoneMatch || !etag) return false;
  const cleanTarget = etag.replace(/^W\//, '').replace(/^"|"$/g, '');
  return ifNoneMatch
    .split(',')
    .map((part) => part.trim().replace(/^W\//, '').replace(/^"|"$/g, ''))
    .some((candidate) => candidate === '*' || candidate === cleanTarget);
}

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

  const rangeHeader = c.req.header('range');
  if (rangeHeader) {
    const headObj = await c.env.STORAGE.head(key);
    if (!headObj) {
      return c.json({ error: 'Không tìm thấy tệp', message: 'Không tìm thấy tệp', code: 'NOT_FOUND' }, 404);
    }
    const totalSize = headObj.size;
    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
    if (!match || totalSize <= 0) {
      return new Response(null, {
        status: 416,
        headers: { 'content-range': `bytes */${totalSize}` },
      });
    }

    const startRaw = match[1];
    const endRaw = match[2];
    let start: number;
    let end: number;
    if (startRaw === '' && endRaw !== '') {
      const suffixLen = Number.parseInt(endRaw, 10);
      start = Math.max(0, totalSize - suffixLen);
      end = totalSize - 1;
    } else {
      start = Number.parseInt(startRaw || '0', 10);
      end = endRaw ? Math.min(totalSize - 1, Number.parseInt(endRaw, 10)) : totalSize - 1;
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || start > end) {
      return new Response(null, {
        status: 416,
        headers: { 'content-range': `bytes */${totalSize}` },
      });
    }

    const length = end - start + 1;
    const rangedObj = await c.env.STORAGE.get(key, { range: { offset: start, length } });
    if (!rangedObj) {
      return c.json({ error: 'Không tìm thấy tệp', message: 'Không tìm thấy tệp', code: 'NOT_FOUND' }, 404);
    }

    const headers = new Headers();
    rangedObj.writeHttpMetadata(headers);
    if (!headers.has('content-type')) {
      headers.set('content-type', 'application/octet-stream');
    }
    headers.set('accept-ranges', 'bytes');
    headers.set('content-range', `bytes ${start}-${end}/${totalSize}`);
    headers.set('content-length', String(length));
    headers.set('cache-control', 'private, max-age=1800');
    if (rangedObj.httpEtag) headers.set('etag', rangedObj.httpEtag);
    headers.set('x-content-type-options', 'nosniff');
    headers.set('cross-origin-resource-policy', 'cross-origin');
    headers.set('x-robots-tag', 'noindex, nofollow, noimageindex');

    return new Response(rangedObj.body, { status: 206, headers });
  }

  const wantThumb = c.req.query('w') === '480';
  const ifNoneMatch = c.req.header('if-none-match');
  const edgeCache = getEdgeCache();
  const edgeCacheReq = edgeCache
    ? buildEdgeCacheRequest(`${wantThumb ? 'w480' : 'full'}/${encodeURIComponent(key)}`)
    : null;

  if (edgeCache && edgeCacheReq) {
    try {
      const cached = await edgeCache.match(edgeCacheReq);
      if (cached) {
        const cachedEtag = cached.headers.get('etag');
        if (matchesIfNoneMatch(ifNoneMatch, cachedEtag)) {
          return new Response(null, {
            status: 304,
            headers: {
              'cache-control': MEDIA_BROWSER_CACHE_CONTROL,
              ...(cachedEtag ? { etag: cachedEtag } : {}),
              'cross-origin-resource-policy': 'cross-origin',
            },
          });
        }
        const hitHeaders = new Headers(cached.headers);
        hitHeaders.set('cache-control', MEDIA_BROWSER_CACHE_CONTROL);
        hitHeaders.set('x-media-cache', 'HIT');
        return new Response(cached.body, { status: 200, headers: hitHeaders });
      }
    } catch {
      // Edge cache lookup failure is non-fatal; fall through to R2
    }
  }

  let obj = wantThumb ? await c.env.STORAGE.get(`thumbs/${key}`) : null;
  if (!obj) {
    obj = await c.env.STORAGE.get(key);
  }
  if (!obj) {
    return c.json({ error: 'Không tìm thấy ảnh', message: 'Không tìm thấy ảnh', code: 'NOT_FOUND' }, 404);
  }

  if (obj.httpEtag && matchesIfNoneMatch(ifNoneMatch, obj.httpEtag)) {
    return new Response(null, {
      status: 304,
      headers: {
        'cache-control': MEDIA_BROWSER_CACHE_CONTROL,
        etag: obj.httpEtag,
        'cross-origin-resource-policy': 'cross-origin',
      },
    });
  }

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'image/jpeg');
  }
  headers.set('accept-ranges', 'bytes');
  if (typeof obj.size === 'number') {
    headers.set('content-length', String(obj.size));
  }
  headers.set('cache-control', MEDIA_BROWSER_CACHE_CONTROL);
  if (obj.httpEtag) headers.set('etag', obj.httpEtag);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('cross-origin-resource-policy', 'cross-origin');
  headers.set('x-robots-tag', 'noindex, nofollow, noimageindex');

  const response = new Response(obj.body, { status: 200, headers });

  // Populate Cloudflare PoP Edge Cache asynchronously after HMAC verification
  if (edgeCache && edgeCacheReq && typeof obj.size === 'number' && obj.size > 0 && obj.size <= 5 * 1024 * 1024) {
    try {
      const cacheHeaders = new Headers(headers);
      cacheHeaders.set('cache-control', EDGE_CACHE_CONTROL);
      const cacheCopy = new Response(response.clone().body, { status: 200, headers: cacheHeaders });
      await runInBackground(c, edgeCache.put(edgeCacheReq, cacheCopy).catch(() => {}));
    } catch {
      // Ignore tee/cache errors in minimal runtimes
    }
  }

  return response;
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
