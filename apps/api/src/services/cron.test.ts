import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';
import * as pushService from './push';
import * as realtimeService from './realtime';
import {
  DAILY_REMINDER_POOLS,
  pickDailyReminderMessage,
  pickReminderVariantIndex,
  runScheduledTasks,
  type DailyScheduleTag,
} from './cron';

function formatDateKeyUTC(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

describe('Daily cron reminders & deterministic message picker', () => {
  const tags: DailyScheduleTag[] = [
    'daily-checkin-07',
    'daily-checkin-12',
    'daily-checkin-18',
    'daily-checkin-23',
  ];

  it('provides 6-8 natural Vietnamese variants per fixed slot and interpolates partner name', () => {
    for (const tag of tags) {
      const pool = DAILY_REMINDER_POOLS[tag];
      expect(pool.length).toBeGreaterThanOrEqual(6);
      expect(pool.length).toBeLessThanOrEqual(8);

      for (const item of pool) {
        expect(item.title.trim().length).toBeGreaterThan(0);
        const rendered = item.body('Minh');
        expect(rendered.trim().length).toBeGreaterThan(0);
        expect(rendered).toContain('Minh');
      }

      const fallbackMsg = pickDailyReminderMessage(tag, 'user_1', '2026-11-30', '');
      expect(fallbackMsg.body).toContain('người ấy');
      expect(fallbackMsg.url).toBe('/app/checkin');
    }
  });

  it('picks deterministically per user+date and never repeats the same variant two days in a row', () => {
    const users = ['user_alpha', 'user_beta', 'user_gamma', 'couple-member-999'];

    for (const tag of tags) {
      for (const userId of users) {
        let prevIndex: number | null = null;
        const seenIndices = new Set<number>();

        // 400 consecutive calendar days across month ends, year end, and leap year
        for (let offset = 0; offset < 400; offset += 1) {
          const dateKey = formatDateKeyUTC(2027, 11, 1 + offset);
          const firstCall = pickDailyReminderMessage(tag, userId, dateKey, 'Hà');
          const secondCall = pickDailyReminderMessage(tag, userId, dateKey, 'Hà');

          expect(secondCall).toEqual(firstCall);
          expect(firstCall.index).toBe(
            pickReminderVariantIndex(DAILY_REMINDER_POOLS[tag].length, userId, dateKey, tag),
          );

          if (prevIndex !== null) {
            expect(firstCall.index).not.toBe(prevIndex);
          }
          prevIndex = firstCall.index;
          seenIndices.add(firstCall.index);
        }

        // Every variant in the pool is used
        expect(seenIndices.size).toBe(DAILY_REMINDER_POOLS[tag].length);
      }
    }
  });

  describe('runScheduledTasks execution', () => {
    const secret = 'test-jwt-secret-key-min-32-chars!!';
    let db: D1Database;
    let env: WorkerEnv;

    beforeEach(async () => {
      vi.restoreAllMocks();
      db = createTestD1Database();
      env = {
        DB: db,
        STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
        NODE_ENV: 'test',
        JWT_SECRET: secret,
      } as unknown as WorkerEnv;

      const now = '2026-11-29T00:00:00.000Z';
      await db
        .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 3, ?, ?)')
        .bind('couple_cron', 'CRON01', now, now)
        .run();

      await db
        .prepare(
          `INSERT INTO users (
            id, display_name, partner_name, email, fcm_tokens_json,
            reminder_enabled, reminder_time, reminder_timezone,
            role, status, couple_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 1, '20:30', 'Asia/Ho_Chi_Minh', 'user', 'active', ?, ?, ?)`,
        )
        .bind(
          'user_cron_a',
          'Thái',
          'Hà',
          'thai@example.com',
          JSON.stringify(['fcm-token-a']),
          'couple_cron',
          now,
          now,
        )
        .run();

      await db
        .prepare(
          `INSERT INTO users (
            id, display_name, partner_name, email, fcm_tokens_json,
            reminder_enabled, reminder_time, reminder_timezone,
            role, status, couple_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 1, '20:30', 'Asia/Ho_Chi_Minh', 'user', 'active', ?, ?, ?)`,
        )
        .bind(
          'user_cron_b',
          'Hà',
          'Thái',
          'ha@example.com',
          JSON.stringify(['fcm-token-b']),
          'couple_cron',
          now,
          now,
        )
        .run();
    });

    it('no longer sends notifications on the per-user custom reminder branch while keeping /me/reminder working', async () => {
      const pushSpy = vi
        .spyOn(pushService, 'sendPushToUser')
        .mockResolvedValue({ webSent: 0, fcmSent: 0 });
      const realtimeSpy = vi.spyOn(realtimeService, 'emitRealtimeEvent').mockResolvedValue();

      // 20:30 Vietnam time = 13:30 UTC (matches user reminder_time = '20:30', reminder_enabled = 1)
      await runScheduledTasks(env, new Date('2026-11-30T13:30:00.000Z'));

      expect(pushSpy).not.toHaveBeenCalled();
      expect(realtimeSpy).not.toHaveBeenCalled();

      // Legacy /api/me/reminder route remains intact for cached clients
      const token = await signJwt({ userId: 'user_cron_a', coupleId: 'couple_cron', role: 'user' }, secret);
      const app = createApp();
      const res = await app.request(
        'http://localhost/api/me/reminder',
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ enabled: false, time: '21:15', timezone: 'Asia/Ho_Chi_Minh' }),
        },
        env,
      );
      expect(res.status).toBe(200);
    });

    it('sends fixed VN slot reminders only to users who have not checked in today', async () => {
      const pushSpy = vi
        .spyOn(pushService, 'sendPushToUser')
        .mockResolvedValue({ webSent: 0, fcmSent: 0 });

      // user_cron_b already checked in on 2026-11-30 VN time
      await db
        .prepare(
          `INSERT INTO checkins (
            id, couple_id, owner_id, owner_name, type, caption, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'photo', 'Sáng sớm', ?, ?)`,
        )
        .bind(
          'ci_today_b',
          'couple_cron',
          'user_cron_b',
          'Hà',
          '2026-11-29T23:30:00.000Z', // 06:30 VN on 2026-11-30
          '2026-11-29T23:30:00.000Z',
        )
        .run();

      // 07:00 Vietnam time on 2026-11-30 = 00:00 UTC on 2026-11-30
      await runScheduledTasks(env, new Date('2026-11-30T00:00:00.000Z'));

      expect(pushSpy).toHaveBeenCalledTimes(1);
      const expected = pickDailyReminderMessage('daily-checkin-07', 'user_cron_a', '2026-11-30', 'Hà');
      expect(pushSpy).toHaveBeenCalledWith(
        env,
        expect.anything(),
        'user_cron_a',
        expect.objectContaining({
          title: expected.title,
          body: expected.body,
          url: '/app/checkin',
          targetUrl: '/app/checkin',
          tag: 'daily-checkin-07',
          kind: 'reminder',
          actionType: 'reminder',
          type: 'reminder',
        }),
      );
    });
  });
});
