import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { hashPassword, signJwt } from '../utils/crypto';

const secret = 'test-jwt-secret-key-min-32-chars!!';

describe('Sessions, refresh rotation, OTP attempts & admin hardening', () => {
  let db: D1Database;
  let env: WorkerEnv;
  const app = createApp();

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(
      `http://localhost${path}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) },
      env,
    );
  const get = (path: string, token: string) =>
    app.request(`http://localhost${path}`, { headers: { Authorization: `Bearer ${token}` } }, env);

  async function login() {
    const res = await post('/api/auth/login', { email: 'a@couple.test', password: 'Password123!', deviceId: 'dev-1' });
    expect(res.status).toBe(200);
    return (await res.json()) as { token: string; refreshToken: string; expiresIn: number };
  }

  beforeEach(async () => {
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      MOCK_EMAIL: 'true',
      JWT_SECRET: secret,
      ADMIN_JWT_SECRET: 'test-admin-hub-secret-key-min-32-chars!',
      ADMIN_EMAIL: 'admin@couple.io.vn',
      ADMIN_PASSWORD: 'StrongAdminPassword123',
    } as unknown as WorkerEnv;

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, email_aliases_json, password_hash, avatar_url,
           trusted_devices_json, fcm_tokens_json, reminder_enabled, reminder_time, reminder_timezone, role, status,
           couple_id, created_at, updated_at)
         VALUES (?, 'A', '', 'a@couple.test', '[]', ?, NULL, '["dev-1"]', '[]', 0, '20:30', 'Asia/Ho_Chi_Minh',
           'user', 'active', NULL, ?, ?)`,
      )
      .bind('user_a', await hashPassword('Password123!'), now, now)
      .run();
  });

  it('issues a short-lived access token with a session and rotates the refresh token', async () => {
    const first = await login();
    expect(first.expiresIn).toBe(900);
    expect((await get('/api/me', first.token)).status).toBe(200);

    const refreshed = await post('/api/auth/refresh', { refreshToken: first.refreshToken });
    expect(refreshed.status).toBe(200);
    const second = (await refreshed.json()) as { token: string; refreshToken: string };
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect((await get('/api/me', second.token)).status).toBe(200);
  });

  it('tolerates a replay inside the grace window but revokes the session on a late replay', async () => {
    const first = await login();
    const second = (await (await post('/api/auth/refresh', { refreshToken: first.refreshToken })).json()) as {
      token: string;
      refreshToken: string;
    };

    // Concurrent refresh from another client holding the old token still works (grace window).
    const graceReplay = await post('/api/auth/refresh', { refreshToken: first.refreshToken });
    expect(graceReplay.status).toBe(200);

    // After the grace window the old token is considered stolen -> whole session revoked.
    await db.prepare('UPDATE sessions SET rotated_at = ?').bind(new Date(Date.now() - 120_000).toISOString()).run();
    const latest = (await graceReplay.json()) as { refreshToken: string };
    expect(latest.refreshToken).toBeTruthy();
    const lateReplay = await post('/api/auth/refresh', { refreshToken: second.refreshToken });
    expect(lateReplay.status).toBe(401);
    expect((await get('/api/me', second.token)).status).toBe(401);
    expect((await post('/api/auth/refresh', { refreshToken: latest.refreshToken })).status).toBe(401);
  });

  it('logout revokes the session immediately and rejects the refresh token', async () => {
    const session = await login();
    const out = await post('/api/auth/logout', { refreshToken: session.refreshToken }, {
      Authorization: `Bearer ${session.token}`,
    });
    expect(out.status).toBe(200);
    expect((await get('/api/me', session.token)).status).toBe(401);
    expect((await post('/api/auth/refresh', { refreshToken: session.refreshToken })).status).toBe(401);
  });

  it('lists sessions and lets the user sign out other devices', async () => {
    const phone = await login();
    const laptop = await login();
    const listRes = await get('/api/me/sessions', laptop.token);
    const list = (await listRes.json()) as { sessions: Array<{ id: string; current: boolean }> };
    expect(list.sessions).toHaveLength(2);
    expect(list.sessions.filter((s) => s.current)).toHaveLength(1);

    const other = list.sessions.find((s) => !s.current)!;
    const del = await app.request(
      `http://localhost/api/me/sessions/${other.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${laptop.token}` } },
      env,
    );
    expect(del.status).toBe(200);
    expect((await get('/api/me', phone.token)).status).toBe(401);
    expect((await get('/api/me', laptop.token)).status).toBe(200);
  });

  it('does not accept an SSE ticket as an API bearer token', async () => {
    const session = await login();
    const ticketRes = await post('/api/events/ticket', {}, { Authorization: `Bearer ${session.token}` });
    expect(ticketRes.status).toBe(200);
    const { ticket } = (await ticketRes.json()) as { ticket: string };
    expect((await get('/api/me', ticket)).status).toBe(401);
    const sse = await app.request(`http://localhost/api/events?ticket=${ticket}`, {}, env);
    expect(sse.status).toBe(200);
  });

  it('clones immutable Durable Object SSE responses so security/CORS middleware never throws 500', async () => {
    const session = await login();
    const ticketRes = await post('/api/events/ticket', {}, { Authorization: `Bearer ${session.token}` });
    const { ticket } = (await ticketRes.json()) as { ticket: string };

    const immutableResponse = new Response('data: {"type":"connected"}\n\n', {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
    });
    immutableResponse.headers.set = () => {
      throw new TypeError("Can't modify immutable headers.");
    };
    immutableResponse.headers.append = () => {
      throw new TypeError("Can't modify immutable headers.");
    };

    const envWithHub = {
      ...env,
      REALTIME_HUB: {
        idFromName: (name: string) => name as unknown as DurableObjectId,
        get: () => ({ fetch: async () => immutableResponse }),
      },
    } as unknown as WorkerEnv;

    const sse = await app.request(
      `http://localhost/api/events?ticket=${ticket}`,
      { headers: { Origin: 'https://couple.io.vn' } },
      envWithHub,
    );
    expect(sse.status).toBe(200);
    expect(sse.headers.get('content-type')).toContain('text/event-stream');
    expect(sse.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('destroys an OTP after 5 wrong guesses even when the right code is then supplied', async () => {
    await post('/api/auth/send-otp', { email: 'new@couple.test' });
    const row = await db
      .prepare('SELECT code FROM otp_codes WHERE email = ?')
      .bind('new@couple.test')
      .first<{ code: string }>();
    const wrong = row!.code === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i += 1) {
      expect((await post('/api/auth/verify-otp', { email: 'new@couple.test', code: wrong })).status).toBe(400);
    }
    expect((await post('/api/auth/verify-otp', { email: 'new@couple.test', code: row!.code })).status).toBe(400);
  });

  it('disables password admin login (404) and enforces short-lived admin.aiths.cloud Hub JWTs', async () => {
    const legacy = await post('/api/admin/login', { email: 'admin@couple.io.vn', password: 'StrongAdminPassword123' });
    expect(legacy.status).toBe(404);

    const validHubToken = await signJwt(
      {
        sub: 'admin',
        role: 'admin',
        email: 'duongdanh245@gmail.com',
        iss: 'admin.aiths.cloud',
        aud: 'check-in-love',
      },
      env.ADMIN_JWT_SECRET!,
      60,
    );
    expect((await get('/api/admin/summary', validHubToken)).status).toBe(200);

    const longLived = await signJwt(
      { sub: 'admin', role: 'admin', iss: 'admin.aiths.cloud', aud: 'check-in-love' },
      env.ADMIN_JWT_SECRET!,
      3600,
    );
    expect((await get('/api/admin/summary', longLived)).status).toBe(403);

    const forged = await signJwt(
      { sub: 'admin', role: 'admin', iss: 'admin.aiths.cloud', aud: 'check-in-love' },
      secret,
      60,
    );
    expect((await get('/api/admin/summary', forged)).status).toBe(403);
  });
});
