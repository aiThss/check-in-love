import { Hono } from 'hono';
import { findPartnerUser, findUserById } from '../db/d1';
import type { HonoAppEnv } from '../types/hono';
import { authenticate } from '../middleware/auth';
import { isSessionActive, LEGACY_TOKEN_CUTOFF_MS } from '../services/sessions';
import { signJwt, verifyJwt } from '../utils/crypto';
import { AppError } from '../utils/errors';

export const eventRoutes = new Hono<HonoAppEnv>();

// EventSource cannot send headers, so the PWA exchanges its access token for a 30s one-purpose ticket
// and puts only that in the URL (the real access token never lands in logs or history).
eventRoutes.post('/events/ticket', authenticate, async (c) => {
  const auth = c.get('user')!;
  const ticket = await signJwt({ userId: auth.id, purpose: 'sse', sid: auth.sessionId }, c.get('config').JWT_SECRET, 30);
  return c.json({ ticket, expiresIn: 30 });
});

eventRoutes.get('/events', async (c) => {
  const config = c.get('config');
  const ticket = c.req.query('ticket')?.trim();
  const authHeader = c.req.header('authorization');
  const legacyToken = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : c.req.query('token')?.trim();

  if (!ticket && !legacyToken) {
    throw new AppError('Thiếu token xác thực SSE', 401, 'UNAUTHORIZED');
  }

  let payload: { userId?: string; id?: string; sub?: string; role?: string; sid?: string; purpose?: string } | null;
  if (ticket) {
    payload = await verifyJwt(ticket, config.JWT_SECRET);
    if (payload?.purpose !== 'sse') payload = null;
  } else {
    payload = await verifyJwt(legacyToken!, config.JWT_SECRET);
    if (payload?.purpose) payload = null;
    if (payload && !payload.sid && config.NODE_ENV === 'production' && Date.now() >= LEGACY_TOKEN_CUTOFF_MS) {
      payload = null;
    }
  }
  const userId = payload?.userId ?? payload?.id ?? (payload?.role !== 'admin' ? payload?.sub : undefined);
  if (!payload || !userId || payload.role === 'admin') {
    throw new AppError('Token SSE không hợp lệ', 401, 'UNAUTHORIZED');
  }
  if (payload.sid && !(await isSessionActive(c.env.DB, payload.sid, String(userId)))) {
    throw new AppError('Phiên đăng nhập đã bị thu hồi', 401, 'UNAUTHORIZED');
  }
  const user = await findUserById(c.env.DB, String(userId));
  if (!user || user.status === 'blocked') {
    throw new AppError('Tài khoản không khả dụng', 403, 'USER_BLOCKED');
  }

  if (!c.env.REALTIME_HUB) {
    // Graceful SSE fallback when Durable Object binding is absent in unit tests
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ type: 'connected' })}\n\n`));
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  }

  const partner = user.couple_id
    ? await findPartnerUser(c.env.DB, user.couple_id, user.id)
    : null;

  const connectUrl = new URL('https://realtime/connect');
  connectUrl.searchParams.set('userId', user.id);
  connectUrl.searchParams.set('userName', user.display_name);
  if (partner?.id) {
    connectUrl.searchParams.set('partnerId', partner.id);
  }

  const stub = c.env.REALTIME_HUB.get(c.env.REALTIME_HUB.idFromName(user.id));
  const upstream = await stub.fetch(
    new Request(connectUrl.toString(), {
      method: 'GET',
      signal: c.req.raw.signal,
    }),
  );
  // Responses returned by Durable Object stub.fetch() have immutable headers in Workers runtime.
  // Wrap in a fresh Response so the outer CORS / security-headers middleware can safely set headers.
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: new Headers(upstream.headers),
  });
});
