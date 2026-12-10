import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { resolveConfig, type WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import * as pushMod from '../services/push';
import { signJwt } from '../utils/crypto';
import { computeVnDaysRemaining, runCountdownReminders, type CountdownDto } from './countdowns';

describe('Shared Countdown & Checklist API (/api/countdowns) + Cron reminders', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let tokenA1: string;
  let tokenA2: string;
  let tokenB1: string;

  beforeEach(async () => {
    vi.restoreAllMocks();
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
    } as unknown as WorkerEnv;

    const now = '2026-12-10T10:00:00.000Z';
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 5, ?, ?)')
      .bind('couple_a', 'CD0001', now, now)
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
      .bind('couple_b', 'CD0002', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_b1', 'Nam', 'Mai', 'nam@example.com', 'couple_b', now, now)
      .run();

    tokenA1 = await signJwt({ sub: 'user_a1', role: 'user' }, secret, 3600);
    tokenA2 = await signJwt({ sub: 'user_a2', role: 'user' }, secret, 3600);
    tokenB1 = await signJwt({ sub: 'user_b1', role: 'user' }, secret, 3600);
  });

  const authed = (token: string, method: string, path: string, body?: unknown) =>
    createApp().fetch(
      new Request(`https://api.couple.io.vn${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env,
    );

  it('supports full CRUD, checklist toggle/delete, and strict couple isolation', async () => {
    const createRes = await authed(tokenA1, 'POST', '/api/countdowns', {
      title: 'Đi Đà Lạt 3N2Đ',
      targetDate: '2026-12-25',
      targetTime: '06:30',
      iconEmoji: '⛰️',
      vnPlaceId: 'ga-da-lat',
      note: 'Mang áo khoác ấm nhé',
      checklist: ['Đặt vé xe', 'Mang máy ảnh'],
    });
    expect(createRes.status).toBe(201);
    const createdPayload = (await createRes.json()) as { countdown: CountdownDto };
    expect(createdPayload.countdown.title).toBe('Đi Đà Lạt 3N2Đ');
    expect(createdPayload.countdown.checklist).toHaveLength(2);
    const cdId = createdPayload.countdown.id;
    const firstItemId = createdPayload.countdown.checklist[0]!.id;

    // Partner A2 sees the exact same countdown and toggles a checklist item
    const listA2 = await authed(tokenA2, 'GET', '/api/countdowns');
    expect(listA2.status).toBe(200);
    const listData = (await listA2.json()) as { countdowns: CountdownDto[]; nextUpcoming: CountdownDto | null };
    expect(listData.countdowns).toHaveLength(1);
    expect(listData.nextUpcoming?.id).toBe(cdId);

    const toggleRes = await authed(tokenA2, 'PATCH', `/api/countdowns/${cdId}/checklist/${firstItemId}`, {
      done: true,
    });
    expect(toggleRes.status).toBe(200);

    // Couple B cannot view, edit, or delete Couple A's countdown
    const listB = await authed(tokenB1, 'GET', '/api/countdowns');
    const dataB = (await listB.json()) as { countdowns: CountdownDto[] };
    expect(dataB.countdowns).toHaveLength(0);

    const forbiddenPatch = await authed(tokenB1, 'PATCH', `/api/countdowns/${cdId}`, { title: 'Hack' });
    expect(forbiddenPatch.status).toBe(404);

    // Add 3rd checklist item & soft-delete countdown
    const addRes = await authed(tokenA1, 'POST', `/api/countdowns/${cdId}/checklist`, { title: 'Áo đôi' });
    expect(addRes.status).toBe(201);

    const delRes = await authed(tokenA1, 'DELETE', `/api/countdowns/${cdId}`);
    expect(delRes.status).toBe(200);

    const afterDel = (await (await authed(tokenA1, 'GET', '/api/countdowns')).json()) as {
      countdowns: CountdownDto[];
    };
    expect(afterDel.countdowns).toHaveLength(0);
  });

  it('sends D-1 and D-0 reminders via cron at 08:00 VN once each without duplicates', async () => {
    const pushSpy = vi.spyOn(pushMod, 'sendPushToUser').mockResolvedValue({ webSent: 1, fcmSent: 0 });
    // Create event on 2026-12-12
    await authed(tokenA1, 'POST', '/api/countdowns', {
      title: 'Kỷ niệm 1 năm',
      targetDate: '2026-12-12',
      targetTime: '19:00',
      iconEmoji: '🥂',
      checklist: ['Đặt bàn', 'Mua hoa'],
    });
    pushSpy.mockClear();

    const config = resolveConfig(env);
    // 2026-12-11 08:00 VN == 2026-12-11T01:00:00Z -> D-1
    const d1Date = new Date('2026-12-11T01:00:00.000Z');
    expect(computeVnDaysRemaining('2026-12-12', d1Date)).toBe(1);

    const firstRun = await runCountdownReminders(env, config, d1Date);
    expect(firstRun).toEqual({ sentD1: 1, sentD0: 0 });
    expect(pushSpy).toHaveBeenCalledTimes(2); // both user_a1 and user_a2

    // Re-running on D-1 must not send duplicates
    const secondRun = await runCountdownReminders(env, config, d1Date);
    expect(secondRun).toEqual({ sentD1: 0, sentD0: 0 });

    // 2026-12-12 08:00 VN -> D-0
    const d0Date = new Date('2026-12-12T01:00:00.000Z');
    const d0Run = await runCountdownReminders(env, config, d0Date);
    expect(d0Run).toEqual({ sentD1: 0, sentD0: 1 });
    expect(pushSpy).toHaveBeenCalledTimes(4);
  });
});
