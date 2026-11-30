import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { RANDOM_PROMPTS } from '../constants';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';

const EXPECTED_36_VN_DISH_IDS = [
  'pho-bo',
  'bun-cha',
  'bun-thang',
  'cha-ca-la-vong',
  'banh-cuon',
  'bun-dau-mam-tom',
  'banh-chung',
  'nem-ran',
  'xoi-xeo',
  'ca-phe-trung',
  'banh-da-cua',
  'cha-muc',
  'bun-bo-hue',
  'mi-quang',
  'cao-lau',
  'banh-beo',
  'banh-bot-loc',
  'com-hen',
  'nem-lui',
  'banh-mi-hoi-an',
  'banh-can',
  'bun-cha-ca',
  'com-ga',
  'banh-trang-cuon-thit-heo',
  'com-tam',
  'banh-xeo',
  'goi-cuon',
  'hu-tieu-nam-vang',
  'banh-khot',
  'lau-mam',
  'ca-loc-nuong-trui',
  'ca-kho-to',
  'banh-canh-cua',
  'che-ba-mau',
  'banh-tet',
  'ca-phe-sua-da',
] as const;

describe('Random box "Ăn gì hôm nay?" 36 Vietnamese dishes & backward compatibility', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let token: string;

  beforeEach(async () => {
    vi.restoreAllMocks();
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
    } as unknown as WorkerEnv;

    const now = '2026-11-30T00:00:00.000Z';
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 2, ?, ?)')
      .bind('couple_rnd', 'FOOD36', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_rnd', 'Thái', 'Hà', 'thai-food@example.com', 'couple_rnd', now, now)
      .run();

    token = await signJwt({ userId: 'user_rnd', coupleId: 'couple_rnd', role: 'user' }, secret);
  });

  it('includes all 36 vnlogos dishId entries with dishPlace + fresh copy while keeping non-VN food prompts without dishId', () => {
    const foodPool = RANDOM_PROMPTS.food;
    const vnDishItems = foodPool.filter((item) => Boolean(item.dishId));
    const nonVnItems = foodPool.filter((item) => !item.dishId);

    expect(vnDishItems).toHaveLength(36);
    expect(vnDishItems.map((item) => item.dishId).sort()).toEqual([...EXPECTED_36_VN_DISH_IDS].sort());

    const uniquePrompts = new Set(vnDishItems.map((item) => item.prompt));
    expect(uniquePrompts.size).toBe(36);

    for (const item of vnDishItems) {
      expect(item.prompt.trim().length).toBeGreaterThan(5);
      expect(item.detail?.trim().length).toBeGreaterThan(10);
      expect(item.dishPlace?.trim().length).toBeGreaterThan(1);
    }

    expect(nonVnItems.length).toBeGreaterThanOrEqual(5);
    expect(nonVnItems.some((item) => item.prompt.includes('Mì Ý'))).toBe(true);
    expect(nonVnItems.some((item) => item.prompt.includes('pizza'))).toBe(true);
  });

  it('returns optional dishId and dishPlace on /random/draw and /random/history for VN dishes and omits them for legacy/non-VN prompts', async () => {
    const app = createApp();
    const foodPool = RANDOM_PROMPTS.food;
    const phoIdx = foodPool.findIndex((item) => item.dishId === 'pho-bo');
    const pastaIdx = foodPool.findIndex((item) => !item.dishId && item.prompt.includes('Mì Ý'));
    expect(phoIdx).toBeGreaterThanOrEqual(0);
    expect(pastaIdx).toBeGreaterThanOrEqual(0);

    // 1) Draw a Vietnamese dish (pho-bo)
    vi.spyOn(Math, 'random').mockReturnValue(phoIdx / foodPool.length);
    const vnDrawRes = await app.request(
      'http://localhost/api/random/draw',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ category: 'food' }),
      },
      env,
    );
    expect(vnDrawRes.status).toBe(201);
    const vnDrawBody = (await vnDrawRes.json()) as {
      category: string;
      prompt: string;
      detail?: string;
      dishId?: string;
      dishPlace?: string;
      event: { dishId?: string; dishPlace?: string };
    };
    expect(vnDrawBody.category).toBe('food');
    expect(vnDrawBody.dishId).toBe('pho-bo');
    expect(vnDrawBody.dishPlace).toBe('Hà Nội');
    expect(vnDrawBody.event.dishId).toBe('pho-bo');
    expect(vnDrawBody.event.dishPlace).toBe('Hà Nội');

    // 2) Draw a non-VN food prompt (Mì Ý — no dishId)
    vi.spyOn(Math, 'random').mockReturnValue(pastaIdx / foodPool.length);
    const nonVnDrawRes = await app.request(
      'http://localhost/api/random/draw',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ category: 'food' }),
      },
      env,
    );
    expect(nonVnDrawRes.status).toBe(201);
    const nonVnDrawBody = (await nonVnDrawRes.json()) as {
      dishId?: string;
      dishPlace?: string;
      event: { dishId?: string; dishPlace?: string };
    };
    expect(nonVnDrawBody.dishId).toBeUndefined();
    expect(nonVnDrawBody.dishPlace).toBeUndefined();
    expect(nonVnDrawBody.event.dishId).toBeUndefined();

    // 3) History preserves dishId/dishPlace for pho-bo and leaves Mì Ý without dishId
    const historyRes = await app.request(
      'http://localhost/api/random/history?limit=10',
      {
        headers: { Authorization: `Bearer ${token}` },
      },
      env,
    );
    expect(historyRes.status).toBe(200);
    const historyBody = (await historyRes.json()) as {
      events: Array<{ prompt: string; dishId?: string; dishPlace?: string }>;
    };
    expect(historyBody.events).toHaveLength(2);
    const phoHistory = historyBody.events.find((e) => e.dishId === 'pho-bo');
    const pastaHistory = historyBody.events.find((e) => e.prompt.includes('Mì Ý'));
    expect(phoHistory?.dishPlace).toBe('Hà Nội');
    expect(pastaHistory).toBeDefined();
    expect(pastaHistory?.dishId).toBeUndefined();
  });
});
