import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';
import { resolveRecapRange, type RecapDto } from './recap';

describe('Monthly & Yearly Polaroid Wrapped API (/api/recap)', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let tokenA1: string;
  let tokenB1: string;

  beforeEach(async () => {
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
    } as unknown as WorkerEnv;

    const now = '2026-12-10T10:00:00.000Z';
    await db
      .prepare('INSERT INTO couples (id, code, streak, love_start_date, created_at, updated_at) VALUES (?, ?, 16, ?, ?, ?)')
      .bind('couple_a', 'RCP001', '2025-12-10', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_a1', 'Thái', 'Hà', 'thai@example.com', 'couple_a', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_a2', 'Hà', 'Thái', 'ha@example.com', 'couple_a', now, now)
      .run();

    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 1, ?, ?)')
      .bind('couple_b', 'RCP002', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_b1', 'Nam', 'Mai', 'nam@example.com', 'couple_b', now, now)
      .run();

    // Seed checkins in Nov 2026 (VN) for couple A + 1 deleted + 1 for couple B
    await db
      .prepare(
        `INSERT INTO checkins (id, couple_id, owner_id, owner_name, type, image_url, caption, reactions_json, replies_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'photo', ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        'ck-1',
        'couple_a',
        'user_a1',
        'Thái',
        'https://api.couple.io.vn/uploads/checkins/2026-11/p1.jpg',
        'Chiều Đà Lạt',
        JSON.stringify([{ userId: 'user_a2', type: '❤️' }, { userId: 'user_a1', type: '🔥' }]),
        JSON.stringify([{ userId: 'user_a2', message: 'Đẹp quá!' }]),
        '2026-11-15T10:00:00.000Z',
        '2026-11-15T10:00:00.000Z',
      )
      .run();

    await db
      .prepare(
        `INSERT INTO checkins (id, couple_id, owner_id, owner_name, type, caption, reactions_json, replies_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'text', ?, ?, '[]', ?, ?)`,
      )
      .bind(
        'ck-2',
        'couple_a',
        'user_a2',
        'Hà',
        'Nhớ anh nhiều',
        JSON.stringify([{ userId: 'user_a1', type: '❤️' }]),
        '2026-11-15T12:00:00.000Z',
        '2026-11-15T12:00:00.000Z',
      )
      .run();

    // Soft-deleted checkin must be ignored
    await db
      .prepare(
        `INSERT INTO checkins (id, couple_id, owner_id, owner_name, type, caption, reactions_json, replies_json, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, 'text', 'deleted', '[]', '[]', ?, ?, ?)`,
      )
      .bind('ck-del', 'couple_a', 'user_a1', 'Thái', '2026-11-16T10:00:00.000Z', now, now)
      .run();

    // Chat messages in Nov 2026
    await db
      .prepare(
        `INSERT INTO chat_messages (id, couple_id, sender_id, sender_name, type, text, reactions_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'text', 'Hôm nay ăn phở nhé', ?, ?, ?)`,
      )
      .bind(
        'msg-1',
        'couple_a',
        'user_a1',
        'Thái',
        JSON.stringify([{ type: '❤️', userIds: ['user_a2', 'user_a1'] }]),
        '2026-11-18T05:00:00.000Z',
        '2026-11-18T05:00:00.000Z',
      )
      .run();

    tokenA1 = await signJwt({ sub: 'user_a1', role: 'user' }, secret, 3600);
    tokenB1 = await signJwt({ sub: 'user_b1', role: 'user' }, secret, 3600);
  });

  const get = (token: string, path: string) =>
    createApp().fetch(
      new Request(`https://api.couple.io.vn${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );

  it('computes accurate monthly & yearly Vietnam-timezone boundaries', () => {
    const m = resolveRecapRange('2026-11');
    expect(m.kind).toBe('month');
    expect(m.startUtc).toBe('2026-10-31T17:00:00.000Z');
    expect(m.endUtc).toBe('2026-11-30T17:00:00.000Z');

    const y = resolveRecapRange('2026');
    expect(y.kind).toBe('year');
    expect(y.label).toBe('Năm 2026');
  });

  it('aggregates couple check-ins, top emojis, signed top photos, and isolates couples cleanly', async () => {
    const periodsRes = await get(tokenA1, '/api/recap/periods');
    expect(periodsRes.status).toBe(200);
    const periods = (await periodsRes.json()) as { months: string[]; years: string[] };
    expect(periods.months).toContain('2026-11');
    expect(periods.years).toContain('2026');

    const res = await get(tokenA1, '/api/recap?period=2026-11');
    expect(res.status).toBe(200);
    const { recap } = (await res.json()) as { recap: RecapDto };

    expect(recap.period).toBe('2026-11');
    expect(recap.checkins.total).toBe(2);
    expect(recap.checkins.photos).toBe(1);
    expect(recap.checkins.texts).toBe(1);
    expect(recap.checkins.busiestDay).toEqual({ date: '2026-11-15', count: 2 });
    expect(recap.messages.total).toBe(1);
    expect(recap.topEmojis[0]).toEqual({ emoji: '❤️', count: 4 });
    expect(recap.topPhotos).toHaveLength(1);
    // Private R2 URL auto-signed by /api middleware
    expect(recap.topPhotos[0]!.photoUrl).toContain('/api/media/s/');

    // Couple B sees 0 records for Nov 2026
    const resB = await get(tokenB1, '/api/recap?period=2026-11');
    const { recap: recapB } = (await resB.json()) as { recap: RecapDto };
    expect(recapB.checkins.total).toBe(0);
    expect(recapB.messages.total).toBe(0);
  });

  it('returns 12-month breakdown for yearly recap and persists saved yearly recaps per user', async () => {
    const yearRes = await get(tokenA1, '/api/recap?period=2026');
    expect(yearRes.status).toBe(200);
    const { recap } = (await yearRes.json()) as { recap: RecapDto };
    expect(recap.kind).toBe('year');
    expect(recap.monthlyBreakdown).toHaveLength(12);
    expect(recap.peakMonth).toEqual({ month: 11, count: 2 });

    // Initially empty
    const emptySaved = await get(tokenA1, '/api/recap/saved');
    expect(emptySaved.status).toBe(200);
    expect(((await emptySaved.json()) as { saved: unknown[] }).saved).toEqual([]);

    // Save 2026 & 2027
    const postSaved = (token: string, body: Record<string, unknown>) =>
      createApp().fetch(
        new Request('https://api.couple.io.vn/api/recap/saved', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        env,
      );

    const save2026 = await postSaved(tokenA1, {
      year: '2026',
      awardEmoji: '🔥',
      awardTitle: 'Cặp đôi giữ lửa bền bỉ',
      totalCheckins: 2,
      totalMessages: 1,
    });
    expect(save2026.status).toBe(200);
    const save2026Json = (await save2026.json()) as { isNew: boolean; saved: Array<{ year: string }> };
    expect(save2026Json.isNew).toBe(true);
    expect(save2026Json.saved.map((i) => i.year)).toEqual(['2026']);

    const save2026Again = await postSaved(tokenA1, { year: '2026' });
    expect(((await save2026Again.json()) as { isNew: boolean }).isNew).toBe(false);

    await postSaved(tokenA1, { year: '2027' });
    const listA1 = await get(tokenA1, '/api/recap/saved');
    const savedA1 = ((await listA1.json()) as { saved: Array<{ year: string }> }).saved;
    expect(savedA1.map((i) => i.year)).toEqual(['2027', '2026']);

    // Isolated from Couple B
    const listB1 = await get(tokenB1, '/api/recap/saved');
    expect(((await listB1.json()) as { saved: unknown[] }).saved).toEqual([]);
  });
});
