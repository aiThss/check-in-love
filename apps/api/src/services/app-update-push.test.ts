import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { resolveConfig, type WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';
import { APK_UPDATE_KV_KEY, checkAndNotifyNewApkRelease } from './push';

describe('APK update FCM push broadcast & auto-release cron', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const fakeServiceAccount = JSON.stringify({
    project_id: 'check-in-love-test',
    client_email: 'fcm-test@check-in-love-test.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  });

  let db: D1Database;
  let env: WorkerEnv;
  const app = createApp();

  beforeEach(async () => {
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: 'test-jwt-secret-key-min-32-chars!!',
      ADMIN_JWT_SECRET: 'test-admin-jwt-secret-key-min-32-chars!',
      ADMIN_EMAIL: 'admin@couple.io.vn',
      ADMIN_PASSWORD: 'StrongAdminPassword123',
      FCM_SERVICE_ACCOUNT_JSON: fakeServiceAccount,
    } as unknown as WorkerEnv;

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, email_aliases_json, password_hash, avatar_url,
           trusted_devices_json, fcm_tokens_json, reminder_enabled, reminder_time, reminder_timezone, role, status,
           couple_id, created_at, updated_at)
         VALUES
           ('u1', 'Minh', 'Linh', 'm@test.vn', '[]', NULL, NULL, '[]', '["tok_ok_1","tok_dead"]', 0, '20:30', 'Asia/Ho_Chi_Minh', 'user', 'active', NULL, ?, ?),
           ('u2', 'Linh', 'Minh', 'l@test.vn', '[]', NULL, NULL, '[]', '["tok_ok_2"]', 0, '20:30', 'Asia/Ho_Chi_Minh', 'user', 'active', NULL, ?, ?),
           ('u_blocked', 'Bad', '', 'b@test.vn', '[]', NULL, NULL, '[]', '["tok_blocked"]', 0, '20:30', 'Asia/Ho_Chi_Minh', 'user', 'blocked', NULL, ?, ?)`,
      )
      .bind(now, now, now, now, now, now)
      .run();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockFcmAndGithub(latestTag = 'v0.0.2') {
    const sentPayloads: Array<{ token: string; data: Record<string, string> }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-access-token', expires_in: 3600 }), { status: 200 });
      }
      if (url.includes('fcm.googleapis.com/v1/projects/')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          message: { token: string; data: Record<string, string> };
        };
        sentPayloads.push(body.message);
        if (body.message.token === 'tok_dead') {
          return new Response(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'UNREGISTERED' } }), {
            status: 404,
          });
        }
        return new Response(JSON.stringify({ name: 'projects/check-in-love-test/messages/1' }), { status: 200 });
      }
      if (url.includes('api.github.com/repos/aiThss/check-in-love/releases/latest')) {
        return new Response(
          JSON.stringify({
            tag_name: latestTag,
            assets: [{ name: 'app-release.apk' }],
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected fetch URL in test: ${url}`);
    });
    return sentPayloads;
  }

  it('broadcasts app_update FCM push via admin route, skips blocked users, and prunes dead tokens', async () => {
    const sent = mockFcmAndGithub('v0.0.2');
    const adminToken = await signJwt(
      {
        sub: 'admin',
        role: 'admin',
        email: 'duongdanh245@gmail.com',
        iss: 'admin.aiths.cloud',
        aud: 'check-in-love',
      },
      'test-admin-jwt-secret-key-min-32-chars!',
      60,
    );

    const res = await app.request(
      'http://localhost/api/admin/app-update/notify',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          version: 'v0.0.2',
          body: 'Bản vá bảo mật mới, chạm để cập nhật ngay!',
        }),
      },
      env,
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      version: string;
      usersTargeted: number;
      tokensTargeted: number;
      fcmSent: number;
      fcmFailed: number;
      tokensPruned: number;
    };
    expect(json).toMatchObject({
      success: true,
      version: '0.0.2',
      usersTargeted: 2,
      tokensTargeted: 3,
      fcmSent: 2,
      fcmFailed: 1,
      tokensPruned: 1,
    });
    expect(sent.map((m) => m.token).sort()).toEqual(['tok_dead', 'tok_ok_1', 'tok_ok_2']);
    expect(sent[0].data.actionType).toBe('app_update');
    expect(sent[0].data.version).toBe('0.0.2');

    // Dead token must be pruned from u1.
    const u1 = await db.prepare('SELECT fcm_tokens_json FROM users WHERE id = ?').bind('u1').first<{ fcm_tokens_json: string }>();
    expect(JSON.parse(u1!.fcm_tokens_json)).toEqual(['tok_ok_1']);

    // Last notified version recorded in system_kv.
    const kv = await db.prepare('SELECT value FROM system_kv WHERE key = ?').bind(APK_UPDATE_KV_KEY).first<{ value: string }>();
    expect(kv?.value).toBe('0.0.2');
  });

  it('auto-cron seeds on first run without spamming, then notifies once when a newer release arrives', async () => {
    const config = resolveConfig(env);
    let sent = mockFcmAndGithub('v0.0.1');

    const first = await checkAndNotifyNewApkRelease(env, config);
    expect(first).toEqual({ action: 'seeded', version: '0.0.1' });
    expect(sent).toHaveLength(0);

    const second = await checkAndNotifyNewApkRelease(env, config);
    expect(second).toEqual({ action: 'noop', version: '0.0.1' });

    vi.restoreAllMocks();
    sent = mockFcmAndGithub('v0.0.2');
    const third = await checkAndNotifyNewApkRelease(env, config);
    expect(third.action).toBe('notified');
    expect(third.version).toBe('0.0.2');
    expect(third.result?.fcmSent).toBe(2);
    expect(sent).toHaveLength(3);

    const fourth = await checkAndNotifyNewApkRelease(env, config);
    expect(fourth).toEqual({ action: 'noop', version: '0.0.2' });
  });
});
