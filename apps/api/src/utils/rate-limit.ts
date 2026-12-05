import { execute, queryOne } from '../db/d1';
import { AppError } from './errors';

interface WindowBucket {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, WindowBucket>();

export function enforceMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút',
): void {
  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    if (memoryBuckets.size > 2000) {
      for (const [k, v] of memoryBuckets.entries()) {
        if (v.resetAt <= now) memoryBuckets.delete(k);
      }
    }
    return;
  }
  if (existing.count >= limit) {
    throw new AppError(message, 429, 'RATE_LIMITED');
  }
  existing.count += 1;
}

export function resetMemoryRateLimits(): void {
  memoryBuckets.clear();
}

export function getVietnamDateKey(date = new Date()): string {
  const vnTime = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const y = vnTime.getUTCFullYear();
  const m = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnTime.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Read-only daily quota check stored in `system_kv` (does not increment counter).
 */
export async function checkDailyKvQuota(
  db: D1Database,
  quotaKey: string,
  limit: number,
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const existing = await queryOne<{ value: string }>(
    db,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [quotaKey],
  );
  const current = Number.parseInt(existing?.value ?? '0', 10) || 0;
  return { allowed: current < limit, used: current, limit };
}

/**
 * Persistent daily quota counter stored in `system_kv` (e.g. for @boi Gemini daily limits).
 */
export async function consumeDailyKvQuota(
  db: D1Database,
  quotaKey: string,
  limit: number,
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const existing = await queryOne<{ value: string }>(
    db,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [quotaKey],
  );
  const current = Number.parseInt(existing?.value ?? '0', 10) || 0;
  if (current >= limit) {
    return { allowed: false, used: current, limit };
  }
  const next = current + 1;
  const nowIso = new Date().toISOString();
  await execute(
    db,
    `INSERT INTO system_kv (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [quotaKey, String(next), nowIso],
  );
  return { allowed: true, used: next, limit };
}
