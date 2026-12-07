import { execute, queryAll, queryOne } from '../db/d1';
import { base64UrlEncode } from '../utils/crypto';
import { AppError } from '../utils/errors';
import { generateId } from '../utils/id';

/** Short-lived access token; the refresh token (rotated on use) keeps the session alive. */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;
/** A just-rotated refresh token may be replayed briefly (PWA and native app can refresh concurrently). */
export const REFRESH_GRACE_MS = 30_000;
/** Legacy 30-day tokens (no `sid` claim) stop working after this instant in production. */
export const LEGACY_TOKEN_CUTOFF_MS = Date.parse('2026-12-21T00:00:00Z');

export interface SessionRow {
  id: string;
  user_id: string;
  refresh_hash: string;
  prev_refresh_hash: string | null;
  rotated_at: string | null;
  device_label: string | null;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateRefreshToken(): string {
  return base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
}

export function labelDevice(userAgent: string | undefined): string | null {
  const ua = (userAgent ?? '').trim();
  if (!ua) return null;
  const wrapper = /LoveCheckAndroidWrapper\/([\w.]+)/.exec(ua);
  if (wrapper) return `Ứng dụng Android ${wrapper[1]}`;
  const os = /(Android|iPhone|iPad|Windows|Mac OS X|Linux)/.exec(ua)?.[1] ?? 'Thiết bị';
  const browser = /(Edg|Chrome|Firefox|Safari)\//.exec(ua)?.[1];
  return `${browser === 'Edg' ? 'Edge' : (browser ?? 'Trình duyệt')} · ${os}`.slice(0, 80);
}

export async function createSession(
  db: D1Database,
  userId: string,
  deviceLabel: string | null,
): Promise<{ sessionId: string; refreshToken: string }> {
  const now = new Date();
  const sessionId = generateId();
  const refreshToken = generateRefreshToken();
  await execute(
    db,
    `INSERT INTO sessions (id, user_id, refresh_hash, device_label, created_at, last_used_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      sessionId,
      userId,
      await sha256Hex(refreshToken),
      deviceLabel,
      now.toISOString(),
      now.toISOString(),
      new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString(),
    ],
  );
  return { sessionId, refreshToken };
}

async function rotateRow(
  db: D1Database,
  row: SessionRow,
  matchedHash: string,
  column: 'refresh_hash' | 'prev_refresh_hash',
): Promise<{ userId: string; sessionId: string; refreshToken: string }> {
  const now = new Date();
  const refreshToken = generateRefreshToken();
  // Compare-and-swap on the matched hash so two parallel refreshes cannot both rotate the same token.
  const result = await execute(
    db,
    `UPDATE sessions
     SET prev_refresh_hash = refresh_hash, refresh_hash = ?, rotated_at = ?, last_used_at = ?, expires_at = ?
     WHERE id = ? AND ${column} = ? AND revoked_at IS NULL`,
    [
      await sha256Hex(refreshToken),
      now.toISOString(),
      now.toISOString(),
      new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString(),
      row.id,
      matchedHash,
    ],
  );
  if ((result.meta?.changes ?? 1) === 0) {
    throw new AppError('Phiên đăng nhập đã thay đổi, vui lòng thử lại', 409, 'REFRESH_CONFLICT');
  }
  return { userId: row.user_id, sessionId: row.id, refreshToken };
}

/**
 * Exchanges a refresh token for a new one. Replaying an already-rotated token outside the grace
 * window means it was probably stolen, so the whole session is revoked.
 */
export async function rotateRefreshToken(
  db: D1Database,
  presentedToken: string,
): Promise<{ userId: string; sessionId: string; refreshToken: string }> {
  const invalid = () => new AppError('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại', 401, 'INVALID_REFRESH');
  if (!presentedToken || presentedToken.length > 200) throw invalid();

  const hash = await sha256Hex(presentedToken);
  const nowMs = Date.now();

  const current = await queryOne<SessionRow>(db, 'SELECT * FROM sessions WHERE refresh_hash = ? LIMIT 1', [hash]);
  if (current) {
    if (current.revoked_at || Date.parse(current.expires_at) <= nowMs) throw invalid();
    return rotateRow(db, current, hash, 'refresh_hash');
  }

  const previous = await queryOne<SessionRow>(
    db,
    'SELECT * FROM sessions WHERE prev_refresh_hash = ? LIMIT 1',
    [hash],
  );
  if (!previous || previous.revoked_at) throw invalid();

  const rotatedAt = previous.rotated_at ? Date.parse(previous.rotated_at) : 0;
  if (nowMs - rotatedAt <= REFRESH_GRACE_MS && Date.parse(previous.expires_at) > nowMs) {
    return rotateRow(db, previous, hash, 'prev_refresh_hash');
  }

  await revokeSession(db, previous.id);
  throw invalid();
}

export async function isSessionActive(db: D1Database, sessionId: string, userId: string): Promise<boolean> {
  const row = await queryOne<Pick<SessionRow, 'revoked_at' | 'expires_at'>>(
    db,
    'SELECT revoked_at, expires_at FROM sessions WHERE id = ? AND user_id = ? LIMIT 1',
    [sessionId, userId],
  );
  return Boolean(row && !row.revoked_at && Date.parse(row.expires_at) > Date.now());
}

export async function revokeSession(db: D1Database, sessionId: string): Promise<void> {
  await execute(db, 'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [
    new Date().toISOString(),
    sessionId,
  ]);
}

export async function revokeSessionByRefreshToken(db: D1Database, refreshToken: string): Promise<void> {
  if (!refreshToken || refreshToken.length > 200) return;
  const hash = await sha256Hex(refreshToken);
  await execute(
    db,
    'UPDATE sessions SET revoked_at = ? WHERE (refresh_hash = ? OR prev_refresh_hash = ?) AND revoked_at IS NULL',
    [new Date().toISOString(), hash, hash],
  );
}

export async function revokeAllUserSessions(db: D1Database, userId: string, exceptSessionId?: string): Promise<void> {
  await execute(
    db,
    'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id != ?',
    [new Date().toISOString(), userId, exceptSessionId ?? ''],
  );
}

export async function listUserSessions(
  db: D1Database,
  userId: string,
): Promise<Array<Pick<SessionRow, 'id' | 'device_label' | 'created_at' | 'last_used_at'>>> {
  return queryAll(
    db,
    `SELECT id, device_label, created_at, last_used_at FROM sessions
     WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
     ORDER BY last_used_at DESC LIMIT 50`,
    [userId, new Date().toISOString()],
  );
}
