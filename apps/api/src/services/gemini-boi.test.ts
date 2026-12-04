import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { resolveConfig, type WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import type { ChatMessageRow, UserRow } from '../db/types';
import { signJwt } from '../utils/crypto';
import { BOI_BOT_USER_ID, handleBoiReply, shouldInvokeBoi } from './gemini-boi';

describe('@boi Gemini AI Assistant', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let token1: string;
  let token2: string;
  let user1: UserRow;
  let user2: UserRow;

  beforeEach(async () => {
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
      ADMIN_EMAIL: 'admin@couple.io.vn',
      ADMIN_PASSWORD: 'StrongAdminPassword123',
      GEMINI_API_KEY: 'test-gemini-key',
      GEMINI_MODEL: 'gemini-2.5-flash',
      GEMINI_FALLBACK_MODEL: 'gemini-2.5-flash-lite',
      GEMINI_DAILY_LIMIT: '3',
    } as unknown as WorkerEnv;

    const now = new Date().toISOString();
    await db
      .prepare('INSERT INTO couples (id, code, streak, love_start_date, created_at, updated_at) VALUES (?, ?, 7, ?, ?, ?)')
      .bind('couple_ai', 'BOI999', '2025-02-14', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('u_minh', 'Minh', 'Lan', 'minh@example.com', 'couple_ai', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('u_lan', 'Lan', 'Minh', 'lan@example.com', 'couple_ai', now, now)
      .run();

    user1 = (await db.prepare('SELECT * FROM users WHERE id = ?').bind('u_minh').first<UserRow>())!;
    user2 = (await db.prepare('SELECT * FROM users WHERE id = ?').bind('u_lan').first<UserRow>())!;
    token1 = await signJwt({ userId: 'u_minh', coupleId: 'couple_ai', role: 'user' }, secret);
    token2 = await signJwt({ userId: 'u_lan', coupleId: 'couple_ai', role: 'user' }, secret);
  });

  it('detects @boi mentions and direct replies to Boi accurately without false positives', () => {
    expect(shouldInvokeBoi('@boi tối nay ăn gì?')).toBe(true);
    expect(shouldInvokeBoi('Ê @BOI gợi ý quán cafe đi')).toBe(true);
    expect(shouldInvokeBoi('Gọi @boi!')).toBe(true);
    expect(shouldInvokeBoi('email@boil.com không phải bot')).toBe(false);
    expect(shouldInvokeBoi('Xin chào em yêu')).toBe(false);
    expect(shouldInvokeBoi('Còn món nào khác không?', BOI_BOT_USER_ID)).toBe(true);
    expect(shouldInvokeBoi('   ', BOI_BOT_USER_ID)).toBe(false);
  });

  it('sends recent conversation context + couple info to Gemini, falls back to flash-lite on 429, and saves reply deletable by both partners', async () => {
    const now = new Date().toISOString();
    const triggerMsg: ChatMessageRow = {
      id: 'msg_ask_1',
      couple_id: 'couple_ai',
      sender_id: 'u_minh',
      sender_name: 'Minh',
      type: 'text',
      text: '@boi tối nay hai đứa ăn gì ở Sài Gòn?',
      image_url: null,
      storage_path: null,
      attachments_json: '[]',
      reply_to_message_id: null,
      reply_to_json: null,
      referenced_checkin_id: null,
      referenced_checkin_json: null,
      system_event_json: null,
      reactions_json: '[]',
      read_by_json: '["u_minh"]',
      edited_at: null,
      edit_history_json: '[]',
      deleted_at: null,
      client_mutation_id: null,
      created_at: now,
      updated_at: now,
    };

    await db
      .prepare(
        `INSERT INTO chat_messages (id, couple_id, sender_id, sender_name, type, text, read_by_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'text', ?, '["u_minh"]', ?, ?)`,
      )
      .bind('msg_prev_1', 'couple_ai', 'u_lan', 'Lan', 'Hôm nay trời mưa mát quá', '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z')
      .run();
    await db
      .prepare(
        `INSERT INTO chat_messages (id, couple_id, sender_id, sender_name, type, text, read_by_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'text', ?, '["u_minh"]', ?, ?)`,
      )
      .bind(triggerMsg.id, 'couple_ai', 'u_minh', 'Minh', triggerMsg.text, now, now)
      .run();

    const calledUrls: string[] = [];
    let lastRequestBody: Record<string, unknown> = {};
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calledUrls.push(url);
      lastRequestBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (url.includes('gemini-2.5-flash:')) {
        return new Response('Rate limited', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Trời mưa mát thế này Minh với Lan đi ăn lẩu bò hoặc bánh tráng nướng là hết sảy nha!' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const reply = await handleBoiReply({
      env,
      config: resolveConfig(env),
      coupleId: 'couple_ai',
      triggerMessage: triggerMsg,
      triggerUser: user1,
      partner: user2,
      fetcher: mockFetch,
    });

    expect(reply).not.toBeNull();
    expect(reply!.sender_id).toBe(BOI_BOT_USER_ID);
    expect(reply!.text).toContain('lẩu bò');
    expect(calledUrls).toHaveLength(2);
    expect(calledUrls[0]).toContain('gemini-2.5-flash:generateContent');
    expect(calledUrls[1]).toContain('gemini-2.5-flash-lite:generateContent');
    expect(JSON.stringify(lastRequestBody)).toContain('Minh');
    expect(JSON.stringify(lastRequestBody)).toContain('Lan');
    expect(JSON.stringify(lastRequestBody)).toContain('trời mưa mát quá');

    // Partner (Lan, not the trigger user) MUST also be allowed to delete @boi's message
    const app = createApp();
    const delRes = await app.request(
      `http://localhost/api/messages/${reply!.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token2}` } },
      env,
    );
    expect(delRes.status).toBe(200);

    // Ensure system_bot_boi is excluded from admin user list & summary count
    const adminLoginRes = await app.request(
      'http://localhost/api/admin/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@couple.io.vn', password: 'StrongAdminPassword123' }),
      },
      env,
    );
    expect(adminLoginRes.status).toBe(200);
    const { token: adminToken } = (await adminLoginRes.json()) as { token: string };
    const adminRes = await app.request('http://localhost/api/admin/users', {
      headers: { Authorization: `Bearer ${adminToken}` },
    }, env);
    expect(adminRes.status).toBe(200);
    const adminJson = (await adminRes.json()) as { users: Array<{ id: string }> };
    expect(adminJson.users.map((u) => u.id)).not.toContain(BOI_BOT_USER_ID);
    expect(adminJson.users).toHaveLength(2);
  });

  it('replies gracefully when GEMINI_API_KEY is missing and enforces daily quota in system_kv', async () => {
    const now = new Date().toISOString();
    const makeTrigger = (id: string): ChatMessageRow => ({
      id,
      couple_id: 'couple_ai',
      sender_id: 'u_minh',
      sender_name: 'Minh',
      type: 'text',
      text: '@boi kể chuyện vui đi',
      image_url: null,
      storage_path: null,
      attachments_json: '[]',
      reply_to_message_id: null,
      reply_to_json: null,
      referenced_checkin_id: null,
      referenced_checkin_json: null,
      system_event_json: null,
      reactions_json: '[]',
      read_by_json: '["u_minh"]',
      edited_at: null,
      edit_history_json: '[]',
      deleted_at: null,
      client_mutation_id: null,
      created_at: now,
      updated_at: now,
    });

    // Missing API key -> graceful Vietnamese setup message
    const envNoKey = { ...env, GEMINI_API_KEY: '' };
    const noKeyReply = await handleBoiReply({
      env: envNoKey,
      config: resolveConfig(envNoKey),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_no_key'),
      triggerUser: user1,
      partner: user2,
    });
    expect(noKeyReply?.text).toContain('GEMINI_API_KEY');

    // Quota limit = 1
    const envLimit1 = { ...env, GEMINI_DAILY_LIMIT: '1' };
    const okFetch = vi.fn(async () => new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Chuyện vui số 1!' }] } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as unknown as typeof fetch;

    const first = await handleBoiReply({
      env: envLimit1,
      config: resolveConfig(envLimit1),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_q1'),
      triggerUser: user1,
      partner: user2,
      fetcher: okFetch,
    });
    expect(first?.text).toBe('Chuyện vui số 1!');

    const second = await handleBoiReply({
      env: envLimit1,
      config: resolveConfig(envLimit1),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_q2'),
      triggerUser: user1,
      partner: user2,
      fetcher: okFetch,
    });
    expect(second?.text).toContain('cạn pin');
    expect(okFetch).toHaveBeenCalledTimes(1);
    expect(token1).toBeTruthy();
  });
});
