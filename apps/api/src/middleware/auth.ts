import type { MiddlewareHandler } from 'hono';
import { findUserById } from '../db/d1';
import type { HonoAppEnv } from '../types/hono';
import { isSessionActive, LEGACY_TOKEN_CUTOFF_MS } from '../services/sessions';
import { verifyJwt } from '../utils/crypto';
import { AppError } from '../utils/errors';

interface UserTokenPayload {
  userId?: string;
  id?: string;
  sub?: string;
  coupleId?: string | null;
  role?: 'user' | 'admin';
  sid?: string;
  purpose?: string;
  [key: string]: unknown;
}

export const authenticate: MiddlewareHandler<HonoAppEnv> = async (c, next) => {
  const authHeader = c.req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Phiên đăng nhập không hợp lệ', 401, 'UNAUTHORIZED');
  }

  const token = authHeader.slice(7).trim();
  const config = c.get('config');
  const payload = await verifyJwt<UserTokenPayload>(token, config.JWT_SECRET);
  const userId = payload?.userId ?? payload?.id ?? (payload?.role !== 'admin' ? payload?.sub : undefined);

  if (!payload || !userId || payload.role === 'admin' || payload.purpose) {
    throw new AppError('Token hết hạn hoặc không hợp lệ', 401, 'UNAUTHORIZED');
  }

  if (payload.sid) {
    if (!(await isSessionActive(c.env.DB, payload.sid, String(userId)))) {
      throw new AppError('Phiên đăng nhập đã bị thu hồi', 401, 'UNAUTHORIZED');
    }
  } else if (config.NODE_ENV === 'production' && Date.now() >= LEGACY_TOKEN_CUTOFF_MS) {
    // Pre-session tokens (30-day, irrevocable) are retired after the migration window.
    throw new AppError('Phiên đăng nhập cũ đã hết hạn, vui lòng đăng nhập lại', 401, 'UNAUTHORIZED');
  }

  const userRow = await findUserById(c.env.DB, String(userId));
  if (!userRow) {
    throw new AppError('Tài khoản không tồn tại', 401, 'UNAUTHORIZED');
  }
  if (userRow.status === 'blocked') {
    throw new AppError('Tài khoản đã bị khóa bởi quản trị viên', 403, 'USER_BLOCKED');
  }

  c.set('user', {
    id: userRow.id,
    coupleId: userRow.couple_id,
    role: userRow.role,
    sessionId: payload.sid,
    displayName: userRow.display_name,
    avatarUrl: userRow.avatar_url,
  });

  await next();
};

export const authenticateAdmin: MiddlewareHandler<HonoAppEnv> = async (c, next) => {
  const authHeader = c.req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Chưa đăng nhập quản trị viên', 401, 'UNAUTHORIZED');
  }

  const token = authHeader.slice(7).trim();
  const config = c.get('config');
  const payload = await verifyJwt<{
    role?: string;
    sub?: string;
    email?: string;
    iss?: string;
    aud?: string;
    iat?: number;
    exp?: number;
  }>(token, config.ADMIN_JWT_SECRET);
  if (
    !payload ||
    payload.role !== 'admin' ||
    payload.sub !== 'admin' ||
    payload.iss !== 'admin.aiths.cloud' ||
    payload.aud !== 'check-in-love' ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number' ||
    payload.exp - payload.iat > 180
  ) {
    throw new AppError('Không có quyền truy cập quản trị', 403, 'FORBIDDEN');
  }

  c.set('admin', {
    email: payload.email || config.ADMIN_EMAIL,
    role: 'admin',
  });

  await next();
};
