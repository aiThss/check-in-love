import { Hono } from 'hono';
import { resolveConfig } from './config/env';
import { adminRoutes } from './routes/admin';
import { albumRoutes } from './routes/albums';
import { appUpdateRoutes } from './routes/app-update';
import { authRoutes } from './routes/auth';
import { chatBackgroundRoutes } from './routes/chat-background';
import { checkinRoutes } from './routes/checkins';
import { countdownRoutes } from './routes/countdowns';
import { eventRoutes } from './routes/events';
import { healthRoutes } from './routes/health';
import { journeyRoutes } from './routes/journey';
import { meRoutes } from './routes/me';
import { mediaRoutes } from './routes/media';
import { messageStickerRoutes } from './routes/message-stickers';
import { messageRoutes } from './routes/messages';
import { occasionCardRoutes } from './routes/occasion-cards';
import { passwordResetRoutes } from './routes/password-reset';
import { piggyBankRoutes } from './routes/piggy-bank';
import { pushRoutes } from './routes/push';
import { randomRoutes } from './routes/random';
import { recapRoutes } from './routes/recap';
import { buildMediaScope, signMediaUrlsInValue } from './services/media-signing';
import type { HonoAppEnv } from './types/hono';
import { AppError } from './utils/errors';
import { logger } from './utils/logger';
import { isAllowedOrigin } from './utils/origin';

export function createApp(): Hono<HonoAppEnv> {
  const app = new Hono<HonoAppEnv>();

  // Resolve runtime config from Worker env per request
  app.use('*', async (c, next) => {
    c.set('config', resolveConfig(c.env));
    await next();
  });

  // Security headers + dynamic CORS matching ALLOWED_ORIGINS + *.couple.io.vn
  app.use('*', async (c, next) => {
    const config = c.get('config');
    const origin = c.req.header('origin');
    const allowedOrigin = isAllowedOrigin(origin, config);

    if (c.req.method === 'OPTIONS') {
      const headers = new Headers();
      if (allowedOrigin) {
        headers.set('Access-Control-Allow-Origin', allowedOrigin);
        headers.set('Access-Control-Allow-Credentials', 'true');
        headers.set('Vary', 'Origin');
      }
      headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      headers.set('Access-Control-Max-Age', '86400');
      return new Response(null, { status: 204, headers });
    }

    await next();

    if (allowedOrigin) {
      c.res.headers.set('Access-Control-Allow-Origin', allowedOrigin);
      c.res.headers.set('Access-Control-Allow-Credentials', 'true');
      c.res.headers.append('Vary', 'Origin');
    }
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('X-Frame-Options', 'DENY');
    c.res.headers.set('Referrer-Policy', 'no-referrer');
    c.res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    c.res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    c.res.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    c.res.headers.set('Cross-Origin-Resource-Policy', 'same-site');
    if (/^\/api\/(auth|me)(\/|$)/.test(c.req.path) && !c.res.headers.has('Cache-Control')) {
      c.res.headers.set('Cache-Control', 'no-store');
    }
  });

  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json(
        {
          error: err.message,
          message: err.message,
          code: err.code,
        },
        err.statusCode as 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503,
      );
    }

    logger.error('Unhandled API error', err, { path: c.req.path, method: c.req.method });
    return c.json(
      {
        error: 'Đã xảy ra lỗi máy chủ nội bộ',
        message: 'Đã xảy ra lỗi máy chủ nội bộ',
        code: 'INTERNAL_ERROR',
      },
      500,
    );
  });

  // Health & locked-down legacy /uploads/* (all private media must go through signed /api/media/s/* or authenticated /api/media/download)
  app.route('/', healthRoutes);
  app.get('/uploads/*', (c) =>
    c.json(
      {
        error: 'Ảnh riêng tư yêu cầu liên kết đã xác thực',
        message: 'Ảnh riêng tư yêu cầu liên kết đã xác thực',
        code: 'FORBIDDEN',
      },
      403,
    ),
  );

  // Core /api routes
  const api = new Hono<HonoAppEnv>();

  // Automatically rewrite private R2 / /uploads/ URLs in JSON responses to scoped signed URLs
  api.use('*', async (c, next) => {
    await next();
    const contentType = c.res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return;

    const rawText = await c.res.text();
    if (!rawText.includes('/uploads/') && !rawText.includes('.r2.dev/')) {
      c.res = new Response(rawText, { status: c.res.status, headers: c.res.headers });
      return;
    }

    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const authUser = c.get('user');
      const bodyUser = parsed?.user as { id?: string; coupleId?: string } | undefined;
      const bodyCouple = parsed?.couple as { id?: string } | undefined;
      const scopeCoupleId = authUser?.coupleId ?? bodyCouple?.id ?? bodyUser?.coupleId ?? null;
      const scopeUserId = authUser?.id ?? bodyUser?.id ?? null;
      if (!scopeCoupleId && !scopeUserId) {
        c.res = new Response(rawText, { status: c.res.status, headers: c.res.headers });
        return;
      }

      const scope = buildMediaScope(scopeCoupleId, scopeUserId);
      const signed = await signMediaUrlsInValue(parsed, scope, c.get('config'));
      const headers = new Headers(c.res.headers);
      headers.delete('content-length');
      c.res = new Response(JSON.stringify(signed), { status: c.res.status, headers });
    } catch {
      c.res = new Response(rawText, { status: c.res.status, headers: c.res.headers });
    }
  });

  api.route('/', healthRoutes);
  api.route('/', mediaRoutes);
  api.route('/', authRoutes);
  api.route('/', passwordResetRoutes);
  api.route('/', meRoutes);
  api.route('/', checkinRoutes);
  api.route('/', albumRoutes);
  api.route('/', countdownRoutes);
  api.route('/', piggyBankRoutes);
  api.route('/', messageRoutes);
  api.route('/', messageStickerRoutes);
  api.route('/', chatBackgroundRoutes);
  api.route('/', occasionCardRoutes);
  api.route('/', journeyRoutes);
  api.route('/', randomRoutes);
  api.route('/', recapRoutes);
  api.route('/', pushRoutes);
  api.route('/', appUpdateRoutes);
  api.route('/', eventRoutes);
  api.route('/admin', adminRoutes);

  app.route('/api', api);

  app.notFound((c) =>
    c.json(
      {
        error: 'Đường dẫn API không tồn tại',
        message: 'Đường dẫn API không tồn tại',
        code: 'NOT_FOUND',
      },
      404,
    ),
  );

  return app;
}
